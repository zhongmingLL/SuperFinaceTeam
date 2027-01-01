// F020/F021 前端：零构建 vanilla ES module。API 数字永不加工，展示层最多 2 位小数。
// hash 深链：#category=<v>&min=<v>&max=<v>&sort=<asc|desc> 作为初始过滤状态，Apply 后
// history.replaceState 同步。
// F021 additive：新增账目常驻卡片（Q2=2A）——即时内联校验复用 /money.js 的 parseMoney
// （单一真相，错误消息与服务端逐字一致）、防重提交、成功/失败反馈、成功后静默刷新；
// 写入语义 Q1=1A（仅当前服务进程内存，不落盘）。

import { parseMoney } from '/money.js';

const numberFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const POST_ERROR_PREFIX = 'POST /api/entries: ';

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
  // F021 新增账目表单
  addForm: document.getElementById('add-form'),
  addCategory: document.getElementById('add-category'),
  addCategoryList: document.getElementById('add-category-list'),
  addAmount: document.getElementById('add-amount'),
  addCurrency: document.getElementById('add-currency'),
  addCurrencyList: document.getElementById('add-currency-list'),
  addNote: document.getElementById('add-note'),
  addSubmit: document.getElementById('add-submit'),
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

function renderEntryRows(entries) {
  clearChildren(els.entriesBody);
  const highlightIndex = findHighlightIndex(entries);
  entries.forEach((entry, index) => {
    const row = makeRow([entry.category, formatNumber(entry.amount), entry.currency], {
      category: entry.category,
      currency: entry.currency,
    });
    if (index === highlightIndex) row.classList.add('row-new');
    els.entriesBody.appendChild(row);
  });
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
  try {
    const [meta, summary, entriesPayload] = await Promise.all([
      fetchJson('/api/meta'),
      fetchJson(`/api/summary${suffix}`),
      fetchJson(`/api/entries${suffix}`),
    ]);
    renderMeta(meta);
    const entries = entriesPayload.entries;
    if (entries.length === 0) {
      els.emptyMessage.textContent =
        meta.entryCount === 0
          ? '数据集为空（0 条账目）。请用 --data 提供账目 CSV 后重启服务。'
          : '没有符合当前过滤条件的账目条目。';
      showOnly('empty');
      return;
    }
    els.totalValue.textContent = formatNumber(summary.total);
    els.totalBase.textContent = `基准币种：${meta.base}`;
    renderCurrencyRows(summary.byCurrency);
    renderCategoryRows(summary.byCategory);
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
  writeHashState(currentState);
  load();
}

// ===== F021 新增账目表单 =====

function readAddForm() {
  return {
    category: els.addCategory.value.trim(),
    amount: els.addAmount.value.trim(),
    currency: els.addCurrency.value.trim(),
    note: els.addNote.value.trim(),
  };
}

// 内联校验消息与服务端 D3 逐字一致：字段门带 POST /api/entries: 前缀，
// 金额非法时直接复用 parseMoney 的库消息（同一模块 /money.js，零复制）。
function validateAddForm(values) {
  const errors = { category: '', amount: '', currency: '', note: '' };
  if (values.category === '') {
    errors.category = `${POST_ERROR_PREFIX}category must be a non-empty string`;
  }
  if (values.currency === '') {
    errors.currency = `${POST_ERROR_PREFIX}currency must be a non-empty string`;
  }
  if (values.amount === '') {
    errors.amount = `${POST_ERROR_PREFIX}amount must be a non-empty string`;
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
  const errors = validateAddForm(values);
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

els.addForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (addSubmitting) return;

  clearAddStatus();
  addAttempted = true;
  const values = readAddForm();
  const errors = refreshAddValidation(values);
  if (hasFieldErrors(errors)) return;

  const payload = {
    category: values.category,
    amount: values.amount,
    currency: values.currency,
  };
  if (values.note !== '') payload.note = values.note;

  addSubmitting = true;
  els.addSubmit.disabled = true;
  els.addSubmit.textContent = '提交中…';
  try {
    const response = await fetch('/api/entries', {
      method: 'POST',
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
      return;
    }
    const entry = body && body.entry ? body.entry : null;
    if (entry === null) {
      setAddStatus('bad', '响应不是合法 JSON');
      return;
    }

    const noteSuffix = entry.note ? `（备注：${entry.note}）` : '';
    let statusText = `已新增：${entry.category} ${entry.amount} ${entry.currency}${noteSuffix}`;
    if (!entryMatchesCurrentView(entry)) statusText += '（不在当前过滤视图内）';

    els.addForm.reset();
    addAttempted = false;
    clearAllFieldErrors();
    highlightEntry = entry;
    setAddStatus('ok', statusText);

    // 静默刷新：不闪 loading skeleton；出错则回落既有错误横幅（load 内处理）。
    await load({ silent: true });
  } catch (error) {
    setAddStatus('bad', error instanceof Error ? error.message : String(error));
  } finally {
    addSubmitting = false;
    els.addSubmit.disabled = false;
    els.addSubmit.textContent = '提交';
  }
});

els.form.addEventListener('submit', (event) => {
  event.preventDefault();
  applyFromInputs();
});

els.reset.addEventListener('click', () => {
  currentState = { category: '', min: '', max: '', sort: '' };
  highlightEntry = null;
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
  syncInputs(currentState);
  load();
});

syncInputs(currentState);
load();
