// F020 前端：零构建 vanilla ES module。API 数字永不加工，展示层最多 2 位小数。
// hash 深链：#category=<v>&min=<v>&max=<v>&sort=<asc|desc> 作为初始过滤状态，Apply 后
// history.replaceState 同步。

const numberFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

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
};

let currentState = readHashState();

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

function renderMeta(meta) {
  els.metaLine.textContent = `基准币种 ${meta.base} · 共 ${meta.entryCount} 条账目 · ${meta.currencies.length} 种币种`;
  clearChildren(els.categoryList);
  for (const category of meta.categories) {
    const option = document.createElement('option');
    option.value = category;
    els.categoryList.appendChild(option);
  }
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

function renderEntryRows(entries) {
  clearChildren(els.entriesBody);
  for (const entry of entries) {
    els.entriesBody.appendChild(
      makeRow([entry.category, formatNumber(entry.amount), entry.currency], {
        category: entry.category,
        currency: entry.currency,
      }),
    );
  }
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

async function load() {
  showOnly('loading');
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
  writeHashState(currentState);
  load();
}

els.form.addEventListener('submit', (event) => {
  event.preventDefault();
  applyFromInputs();
});

els.reset.addEventListener('click', () => {
  currentState = { category: '', min: '', max: '', sort: '' };
  syncInputs(currentState);
  writeHashState(currentState);
  load();
});

els.retry.addEventListener('click', () => {
  load();
});

window.addEventListener('hashchange', () => {
  currentState = readHashState();
  syncInputs(currentState);
  load();
});

syncInputs(currentState);
load();
