// F020/F021/F022 前端：零构建 vanilla ES module。API 数字永不加工，展示层最多 2 位小数。
// hash 深链：#category=<v>&min=<v>&max=<v>&sort=<asc|desc> 作为初始过滤状态，Apply 后
// history.replaceState 同步。
// F021 additive：新增账目常驻卡片（Q2=2A）——即时内联校验复用 /money.js 的 parseMoney
// （单一真相，错误消息与服务端逐字一致）、防重提交、成功/失败反馈、成功后静默刷新；
// 写入语义 Q1=1A（仅当前服务进程内存，不落盘）。
// F022 additive：编辑/删除账目 —— 取数一律 GET /api/entries?index=1（canonical index +
// 内容快照）；编辑复用表单卡片（Q3=3A，编辑模式预填 + PATCH + expect 快照 + 取消）；
// 删除为页面内行内二次确认（Q2=2A，[确认删除][取消] 原位切换，全页至多一行确认态）；
// 成功后静默刷新全部汇总并高亮；409/404 状态行红字 + 自动静默刷新对齐。

import { parseMoney } from '/money.js';

const numberFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const POST_ERROR_PREFIX = 'POST /api/entries: ';
const PATCH_ERROR_PREFIX = 'PATCH /api/entries: ';

const els = {
  form: document.getElementById('filter-form'),
  category: document.getElementById('category-input'),
  categoryList: document.getElementById('category-list'),
  min: document.getElementById('min-input'),
  max: document.getElementById('max-input'),
  sort: document.getElementById('sort-select'),
  reset: document.getElementById('reset-button'),
  metaLine: document.getElementById('meta-line'),
  errorBanner: document.getElementById('error-banner'),
  errorMessage: document.getElementById('error-message'),
  retry: document.getElementById('retry-button'),
  loading: document.getElementById('loading-state'),
  empty: document.getElementById('empty-state'),
  emptyMessage: document.getElementById('empty-message'),
  content: document.getElementById('content'),
  totalValue: document.getElementById('total-value'),
  totalBase: document.getElementById('total-base'),
  byCurrencyBody: document.getElementById('by-currency-body'),
  byCategoryBody: document.getElementById('by-category-body'),
  entriesBody: document.getElementById('entries-body'),
  entriesStatus: document.getElementById('entries-action-status'),
  // F021 新增账目表单（F022 起兼作 新增/编辑 双模式卡片）
  entryCard: document.getElementById('add-entry-card'),
  addTitle: document.getElementById('add-entry-title'),
  addForm: document.getElementById('add-form'),
  addCategory: document.getElementById('add-category'),
  addCategoryList: document.getElementById('add-category-list'),
  addAmount: document.getElementById('add-amount'),
  addCurrency: document.getElementById('add-currency'),
  addCurrencyList: document.getElementById('add-currency-list'),
  addNote: document.getElementById('add-note'),
  addSubmit: document.getElementById('add-submit'),
  addCancel: document.getElementById('add-cancel'),
  addStatus: document.getElementById('add-status'),
  addErrors: {
    category: document.getElementById('err-category'),
    amount: document.getElementById('err-amount'),
    currency: document.getElementById('err-currency'),
    note: document.getElementById('err-note'),
  },
  addInputs: {
    category: document.getElementById('add-category'),
    amount: document.getElementById('add-amount'),
    currency: document.getElementById('add-currency'),
    note: document.getElementById('add-note'),
  },
};

let currentState = readHashState();
let addAttempted = false;
let addSubmitting = false;
let highlightEntry = null;
let lastEntries = [];
// F022 状态：editTarget = { index, expect } 或 null；confirmIndex = 删除确认态的 canonical index。
let editTarget = null;
let confirmIndex = null;
let deleting = false;

function readHashState() {
  const raw = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const params = new URLSearchParams(raw);
  const state = {
    category: params.get('category') ?? '',
    min: params.get('min') ?? '',
    max: params.get('max') ?? '',
    sort: params.get('sort') ?? '',
  };
  if (state.sort !== 'asc' && state.sort !== 'desc') state.sort = '';
  return state;
}

function toQueryString(state) {
  const params = new URLSearchParams();
  if (state.category !== '') params.set('category', state.category);
  if (state.min !== '') params.set('min', state.min);
  if (state.max !== '') params.set('max', state.max);
  if (state.sort === 'asc' || state.sort === 'desc') params.set('sort', state.sort);
  return params.toString();
}

// F022 D8: 取数一律 GET /api/entries?index=1&<filter>（行携带 canonical index）。
function entriesQueryString(state) {
  const filterQuery = toQueryString(state);
  return filterQuery === '' ? 'index=1' : `index=1&${filterQuery}`;
}

function writeHashState(state) {
  const query = toQueryString(state);
  const base = window.location.pathname + window.location.search;
  window.history.replaceState(null, '', query === '' ? base : `#${query}`);
}

function syncInputs(state) {
  els.category.value = state.category;
  els.min.value = state.min;
  els.max.value = state.max;
  els.sort.value = state.sort;
}

function showOnly(view) {
  els.loading.hidden = view !== 'loading';
  els.errorBanner.hidden = view !== 'error';
  els.empty.hidden = view !== 'empty';
  els.content.hidden = view !== 'content';
}

function clearChildren(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function formatNumber(value) {
  return numberFormatter.format(value);
}

function makeRow(cells, dataset = {}) {
  const row = document.createElement('tr');
  for (const [key, value] of Object.entries(dataset)) row.dataset[key] = value;
  for (const text of cells) {
    const td = document.createElement('td');
    td.textContent = text;
    row.appendChild(td);
  }
  return row;
}

function fillDatalist(node, values) {
  clearChildren(node);
  for (const value of values) {
    const option = document.createElement('option');
    option.value = value;
    node.appendChild(option);
  }
}

function renderMeta(meta) {
  els.metaLine.textContent = `基准币种 ${meta.base} · 共 ${meta.entryCount} 条账目 · ${meta.currencies.length} 种币种`;
  fillDatalist(els.categoryList, meta.categories);
  fillDatalist(els.addCategoryList, meta.categories);
  fillDatalist(els.addCurrencyList, meta.currencies);
}

function renderCurrencyRows(byCurrency) {
  clearChildren(els.byCurrencyBody);
  for (const [currency, bucket] of Object.entries(byCurrency)) {
    els.byCurrencyBody.appendChild(
      makeRow([currency, formatNumber(bucket.amount), formatNumber(bucket.baseAmount)], {
        currency,
      }),
    );
  }
}

function renderCategoryRows(byCategory) {
  clearChildren(els.byCategoryBody);
  for (const [category, subtotal] of Object.entries(byCategory)) {
    els.byCategoryBody.appendChild(
      makeRow([category, formatNumber(subtotal)], { category }),
    );
  }
}

function findHighlightIndex(entries) {
  if (highlightEntry === null) return -1;
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i];
    if (
      entry.category === highlightEntry.category &&
      entry.amount === highlightEntry.amount &&
      entry.currency === highlightEntry.currency &&
      (entry.note ?? '') === (highlightEntry.note ?? '')
    ) {
      return i;
    }
  }
  return -1;
}

function isBusy() {
  return addSubmitting || deleting;
}

function snapshotOf(entry) {
  return {
    category: entry.category,
    amount: entry.amount,
    currency: entry.currency,
    note: entry.note ?? '',
  };
}

// F022: 编辑预填金额文本必须是 parseMoney 可接受的纯十进制（如 0.0000001），
// 不能是 String(1e-7) 的科学计数法 `1e-7`（parseMoney 拒绝指数格式）。
function amountInputText(amount) {
  const text = String(amount);
  if (!/e/i.test(text)) return text;
  const match = /^(-?)(\d+)(?:\.(\d+))?e([+-]?\d+)$/i.exec(text);
  if (match === null) return text;
  const sign = match[1];
  const intPart = match[2];
  const fracPart = match[3] ?? '';
  const exponent = Number(match[4]);
  const digits = intPart + fracPart;
  const pointPos = intPart.length + exponent;
  let plain;
  if (pointPos <= 0) {
    plain = `0.${'0'.repeat(-pointPos)}${digits}`;
  } else if (pointPos >= digits.length) {
    plain = `${digits}${'0'.repeat(pointPos - digits.length)}`;
  } else {
    plain = `${digits.slice(0, pointPos)}.${digits.slice(pointPos)}`;
  }
  return `${sign}${plain}`;
}

function makeButton(text, className = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  if (className !== '') button.className = className;
  return button;
}

function setRowButtonsDisabled(disabled) {
  for (const button of els.entriesBody.querySelectorAll('button')) {
    button.disabled = disabled;
  }
}

function makeActionCell(entry) {
  const td = document.createElement('td');
  td.className = 'td-actions';
  const wrap = document.createElement('div');
  wrap.className = 'row-actions';
  if (confirmIndex === entry.index) {
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', '删除确认');
    const confirmButton = makeButton('确认删除', 'danger');
    confirmButton.disabled = isBusy();
    confirmButton.addEventListener('click', () => {
      onConfirmDelete(entry);
    });
    const cancelButton = makeButton('取消');
    cancelButton.disabled = isBusy();
    cancelButton.addEventListener('click', () => {
      if (isBusy()) return;
      confirmIndex = null;
      renderCurrentEntries();
    });
    wrap.append(confirmButton, cancelButton);
  } else {
    const editButton = makeButton('编辑');
    editButton.disabled = isBusy();
    editButton.addEventListener('click', () => {
      onStartEdit(entry);
    });
    const deleteButton = makeButton('删除');
    deleteButton.disabled = isBusy();
    deleteButton.addEventListener('click', () => {
      onRequestDelete(entry);
    });
    wrap.append(editButton, deleteButton);
  }
  td.appendChild(wrap);
  return td;
}

function renderEntryRows(entries) {
  clearChildren(els.entriesBody);
  const highlightIndex = findHighlightIndex(entries);
  entries.forEach((entry, position) => {
    const row = document.createElement('tr');
    row.dataset.index = String(entry.index);
    row.dataset.category = entry.category;
    row.dataset.amount = String(entry.amount);
    row.dataset.currency = entry.currency;
    row.dataset.note = entry.note ?? '';
    if (confirmIndex === entry.index) {
      row.classList.add('row-confirm');
      row.dataset.confirming = 'true';
    }
    if (position === highlightIndex) row.classList.add('row-new');

    const categoryCell = document.createElement('td');
    categoryCell.textContent = entry.category;
    const amountCell = document.createElement('td');
    amountCell.textContent = formatNumber(entry.amount);
    const currencyCell = document.createElement('td');
    currencyCell.textContent = entry.currency;
    const noteCell = document.createElement('td');
    noteCell.className = 'td-note';
    noteCell.textContent = entry.note ?? '—';
    row.append(categoryCell, amountCell, currencyCell, noteCell, makeActionCell(entry));
    els.entriesBody.appendChild(row);
  });
}

function renderCurrentEntries() {
  renderEntryRows(lastEntries);
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: 'no-store' });
  const text = await response.text();
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const message =
      payload && payload.error && payload.error.message
        ? payload.error.message
        : `HTTP ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  if (payload === null) throw new Error('响应不是合法 JSON');
  return payload;
}

async function load(options = {}) {
  const silent = options.silent === true;
  if (!silent) showOnly('loading');
  els.errorMessage.textContent = '';
  const query = toQueryString(currentState);
  const suffix = query === '' ? '' : `?${query}`;
  const entriesQuery = entriesQueryString(currentState);
  try {
    const [meta, summary, entriesPayload] = await Promise.all([
      fetchJson('/api/meta'),
      fetchJson(`/api/summary${suffix}`),
      fetchJson(`/api/entries?${entriesQuery}`),
    ]);
    renderMeta(meta);
    const entries = entriesPayload.entries;
    if (entries.length === 0) {
      lastEntries = [];
      clearChildren(els.entriesBody);
      els.emptyMessage.textContent =
        meta.entryCount === 0
          ? '数据集为空（0 条账目）。可通过下方表单新增，或用 --data 提供账目 CSV 后重启服务。'
          : '没有符合当前过滤条件的账目条目。';
      showOnly('empty');
      return;
    }
    els.totalValue.textContent = formatNumber(summary.total);
    els.totalBase.textContent = `基准币种：${meta.base}`;
    renderCurrencyRows(summary.byCurrency);
    renderCategoryRows(summary.byCategory);
    lastEntries = entries;
    renderEntryRows(entries);
    showOnly('content');
  } catch (error) {
    els.errorMessage.textContent = error instanceof Error ? error.message : String(error);
    showOnly('error');
  }
}

function applyFromInputs() {
  currentState = {
    category: els.category.value,
    min: els.min.value,
    max: els.max.value,
    sort: els.sort.value === 'asc' || els.sort.value === 'desc' ? els.sort.value : '',
  };
  highlightEntry = null;
  confirmIndex = null;
  clearEntriesStatus();
  writeHashState(currentState);
  load();
}

// ===== F021/F022 新增/编辑双模式表单 =====

function readAddForm() {
  return {
    category: els.addCategory.value.trim(),
    amount: els.addAmount.value.trim(),
    currency: els.addCurrency.value.trim(),
    note: els.addNote.value.trim(),
  };
}

// 内联校验消息与服务端 D3/D5 逐字一致：字段门带端点前缀（编辑模式 PATCH / 新增模式 POST），
// 金额非法时直接复用 parseMoney 的库消息（同一模块 /money.js，零复制）。
function validateForm(values) {
  const prefix = editTarget === null ? POST_ERROR_PREFIX : PATCH_ERROR_PREFIX;
  const errors = { category: '', amount: '', currency: '', note: '' };
  if (values.category === '') {
    errors.category = `${prefix}category must be a non-empty string`;
  }
  if (values.currency === '') {
    errors.currency = `${prefix}currency must be a non-empty string`;
  }
  if (values.amount === '') {
    errors.amount = `${prefix}amount must be a non-empty string`;
  } else {
    try {
      parseMoney(values.amount);
    } catch (error) {
      errors.amount = error instanceof Error ? error.message : String(error);
    }
  }
  return errors;
}

function setFieldError(field, message) {
  const input = els.addInputs[field];
  const errorEl = els.addErrors[field];
  if (message !== '') {
    input.classList.add('invalid');
    input.setAttribute('aria-invalid', 'true');
    errorEl.textContent = message;
    errorEl.hidden = false;
  } else {
    input.classList.remove('invalid');
    input.removeAttribute('aria-invalid');
    errorEl.textContent = '';
    errorEl.hidden = true;
  }
}

function refreshAddValidation(values) {
  const errors = validateForm(values);
  setFieldError('category', errors.category);
  setFieldError('amount', errors.amount);
  setFieldError('currency', errors.currency);
  setFieldError('note', errors.note);
  return errors;
}

function clearAllFieldErrors() {
  for (const field of ['category', 'amount', 'currency', 'note']) setFieldError(field, '');
}

function hasFieldErrors(errors) {
  return Object.values(errors).some((message) => message !== '');
}

function setAddStatus(kind, message) {
  els.addStatus.hidden = false;
  els.addStatus.className = `status-line ${kind === 'ok' ? 'ok' : 'bad'}`;
  els.addStatus.textContent = message;
}

function clearAddStatus() {
  els.addStatus.hidden = true;
  els.addStatus.className = 'status-line';
  els.addStatus.textContent = '';
}

function setEntriesStatus(kind, message) {
  els.entriesStatus.hidden = false;
  els.entriesStatus.className = `action-status ${kind === 'ok' ? 'ok' : 'bad'}`;
  els.entriesStatus.textContent = message;
}

function clearEntriesStatus() {
  els.entriesStatus.hidden = true;
  els.entriesStatus.className = 'action-status';
  els.entriesStatus.textContent = '';
}

function entryMatchesCurrentView(entry) {
  if (currentState.category !== '' && entry.category !== currentState.category) return false;
  if (currentState.min !== '' && entry.amount < Number(currentState.min)) return false;
  if (currentState.max !== '' && entry.amount > Number(currentState.max)) return false;
  return true;
}

function onAddInput() {
  if (!addAttempted) return;
  refreshAddValidation(readAddForm());
}

for (const input of Object.values(els.addInputs)) {
  input.addEventListener('input', onAddInput);
}

// F022 D8（Q3=3A）：回新增模式（重置表单/卡片标题/按钮/错误）；preserveStatus 用于成功提示保留。
function enterAddMode(options = {}) {
  const preserveStatus = options.preserveStatus === true;
  editTarget = null;
  els.entryCard.classList.remove('editing');
  els.addTitle.textContent = '新增账目';
  els.addSubmit.textContent = '提交';
  els.addCancel.hidden = true;
  els.addForm.reset();
  addAttempted = false;
  clearAllFieldErrors();
  if (!preserveStatus) clearAddStatus();
}

// F022 D8：点行内「编辑」→ 复用表单卡片编辑模式（预填 + 聚焦 + 滚动）。
function onStartEdit(entry) {
  if (isBusy()) return;
  confirmIndex = null;
  editTarget = { index: entry.index, expect: snapshotOf(entry) };
  els.entryCard.classList.add('editing');
  els.addTitle.textContent = `编辑账目（#${entry.index}）`;
  els.addCategory.value = entry.category;
  els.addAmount.value = amountInputText(entry.amount);
  els.addCurrency.value = entry.currency;
  els.addNote.value = entry.note ?? '';
  els.addSubmit.textContent = '保存修改';
  els.addCancel.hidden = false;
  addAttempted = false;
  clearAllFieldErrors();
  clearAddStatus();
  renderCurrentEntries();
  els.entryCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
  els.addCategory.focus();
}

els.addCancel.addEventListener('click', () => {
  if (isBusy()) return;
  enterAddMode();
});

els.addForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (isBusy()) return;

  const isEdit = editTarget !== null;
  clearAddStatus();
  addAttempted = true;
  const values = readAddForm();
  const errors = refreshAddValidation(values);
  if (hasFieldErrors(errors)) return;

  let url;
  let method;
  let payload;
  if (isEdit) {
    url = `/api/entries/${editTarget.index}`;
    method = 'PATCH';
    payload = {
      category: values.category,
      amount: values.amount,
      currency: values.currency,
      note: values.note,
      expect: editTarget.expect,
    };
  } else {
    url = '/api/entries';
    method = 'POST';
    payload = { category: values.category, amount: values.amount, currency: values.currency };
    if (values.note !== '') payload.note = values.note;
  }

  addSubmitting = true;
  els.addSubmit.disabled = true;
  els.addSubmit.textContent = isEdit ? '保存中…' : '提交中…';
  els.addCancel.disabled = true;
  setRowButtonsDisabled(true);
  try {
    const response = await fetch(url, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    const text = await response.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    if (!response.ok) {
      const message =
        body && body.error && body.error.message
          ? body.error.message
          : `HTTP ${response.status}`;
      setAddStatus('bad', message);
      // F022 D8: 409 / 404 自动静默刷新（重新对齐 index 与内容，用户重试即可）。
      if (isEdit && (response.status === 409 || response.status === 404)) {
        await load({ silent: true });
        await realignEditTargetAfterConflict();
      }
      return;
    }
    const entry = body && body.entry ? body.entry : null;
    if (entry === null) {
      setAddStatus('bad', '响应不是合法 JSON');
      return;
    }
    const noteSuffix = entry.note ? `（备注：${entry.note}）` : '';
    if (isEdit) {
      let statusText = `已更新：${entry.category} ${entry.amount} ${entry.currency}${noteSuffix}`;
      if (!entryMatchesCurrentView(entry)) statusText += '（不在当前过滤视图内）';
      enterAddMode({ preserveStatus: true });
      highlightEntry = entry;
      setAddStatus('ok', statusText);
    } else {
      let statusText = `已新增：${entry.category} ${entry.amount} ${entry.currency}${noteSuffix}`;
      if (!entryMatchesCurrentView(entry)) statusText += '（不在当前过滤视图内）';
      els.addForm.reset();
      addAttempted = false;
      clearAllFieldErrors();
      highlightEntry = entry;
      setAddStatus('ok', statusText);
    }
    // 静默刷新：不闪 loading skeleton；出错则回落既有错误横幅（load 内处理）。
    await load({ silent: true });
  } catch (error) {
    setAddStatus('bad', error instanceof Error ? error.message : String(error));
  } finally {
    addSubmitting = false;
    els.addSubmit.disabled = false;
    els.addSubmit.textContent = editTarget === null ? '提交' : '保存修改';
    els.addCancel.disabled = false;
    setRowButtonsDisabled(false);
  }
});

// F022 D8: 编辑 409 / 404 静默刷新后按最新 canonical 条目重对齐 editTarget.expect
// （取全量 ?index=1，不受当前过滤视图影响）；保留用户表单草稿以便直接重试。
// 若目标下标已不存在（被他处删除 / 越界）则退出编辑态，红色状态行消息保留。
// 取数失败时保持现状（下次重试再次触发刷新与重对齐）。
async function realignEditTargetAfterConflict() {
  if (editTarget === null) return;
  const targetIndex = editTarget.index;
  let entries;
  try {
    const payload = await fetchJson('/api/entries?index=1');
    entries = Array.isArray(payload.entries) ? payload.entries : [];
  } catch {
    return;
  }
  const refreshed = entries.find((entry) => entry.index === targetIndex);
  if (refreshed === undefined) {
    enterAddMode({ preserveStatus: true });
    return;
  }
  editTarget = { index: refreshed.index, expect: snapshotOf(refreshed) };
}

// ===== F022 行内删除确认（Q2=2A：全页至多一行确认态，无原生对话框） =====

function onRequestDelete(entry) {
  if (isBusy()) return;
  confirmIndex = entry.index;
  clearEntriesStatus();
  renderCurrentEntries();
}

async function onConfirmDelete(entry) {
  if (isBusy() || confirmIndex !== entry.index) return;
  deleting = true;
  setRowButtonsDisabled(true);
  clearEntriesStatus();
  try {
    const response = await fetch(`/api/entries/${entry.index}`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expect: snapshotOf(entry) }),
      cache: 'no-store',
    });
    const text = await response.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    if (!response.ok) {
      const message =
        body && body.error && body.error.message
          ? body.error.message
          : `HTTP ${response.status}`;
      setEntriesStatus('bad', message);
      confirmIndex = null;
      if (response.status === 409 || response.status === 404) {
        await load({ silent: true });
        await realignEditTargetAfterConflict();
      } else {
        renderCurrentEntries();
      }
      return;
    }
    const removed = body && body.removed ? body.removed : null;
    if (removed === null) {
      setEntriesStatus('bad', '响应不是合法 JSON');
      confirmIndex = null;
      renderCurrentEntries();
      return;
    }
    // 删除后 canonical index 前移：编辑目标若在被删行之后同步前移；若被删即编辑目标则退回新增模式。
    if (editTarget !== null) {
      if (editTarget.index === entry.index) {
        enterAddMode({ preserveStatus: true });
      } else if (editTarget.index > entry.index) {
        editTarget.index -= 1;
        els.addTitle.textContent = `编辑账目（#${editTarget.index}）`;
      }
    }
    confirmIndex = null;
    highlightEntry = null;
    setEntriesStatus('ok', `已删除：${removed.category} ${removed.amount} ${removed.currency}`);
    await load({ silent: true });
  } catch (error) {
    setEntriesStatus('bad', error instanceof Error ? error.message : String(error));
    confirmIndex = null;
    renderCurrentEntries();
  } finally {
    deleting = false;
    setRowButtonsDisabled(false);
  }
}

els.form.addEventListener('submit', (event) => {
  event.preventDefault();
  applyFromInputs();
});

els.reset.addEventListener('click', () => {
  currentState = { category: '', min: '', max: '', sort: '' };
  highlightEntry = null;
  confirmIndex = null;
  clearEntriesStatus();
  syncInputs(currentState);
  writeHashState(currentState);
  load();
});

els.retry.addEventListener('click', () => {
  load();
});

window.addEventListener('hashchange', () => {
  currentState = readHashState();
  highlightEntry = null;
  confirmIndex = null;
  clearEntriesStatus();
  syncInputs(currentState);
  load();
});

syncInputs(currentState);
load();
