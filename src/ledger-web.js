/**
 * F020: 账目汇总 Web 面板 —— 零依赖 HTTP 适配层。
 * 契约基准（docs/features/F020-web-panel.md @ 133da5c + impl errata）：
 * D1–D10 + W1–W19 / S1–S5 / C1–C7 + M1–M5。
 *
 * 职责边界（D4/D5）：路由 + query 解析 + 错误映射；全部业务语义委托既有库：
 *   filterLedger（F015）→ summarizeLedgerCurrency / sortLedgerCurrency（F018/F019）。
 * API 响应 = 库组合输出的逐字节 JSON（JSON.stringify(body) + "\n"）；API 层零业务校验，
 * 库错误逐字传播（请求方可修正 → 400；配置类 → 500）。
 *
 * 导出：
 *   - handle(method, path, query, config) → { status, headers, body }（纯函数，可直测）
 *   - createLedgerWebServer(config) → node:http Server
 *   - DEFAULT_HOST = '127.0.0.1' / DEFAULT_PORT = 3000（D8）
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { filterLedger } from './ledger-filter.js';
import { summarizeLedgerCurrency, sortLedgerCurrency } from './ledger-currency.js';

export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 3000;

// D7: 固定映射表（三个字面量资产；不做 fs 路径拼接 / 目录枚举 → 无穿越面）。
const STATIC_ASSETS = new Map([
  [
    '/',
    {
      contentType: 'text/html; charset=utf-8',
      body: readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'),
    },
  ],
  [
    '/app.js',
    {
      contentType: 'text/javascript; charset=utf-8',
      body: readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'),
    },
  ],
  [
    '/styles.css',
    {
      contentType: 'text/css; charset=utf-8',
      body: readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8'),
    },
  ],
]);

function messageOf(error) {
  return error && typeof error.message === 'string' ? error.message : String(error);
}

function jsonResponse(status, payload, extraHeaders = {}) {
  return {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
    body: `${JSON.stringify(payload)}\n`,
  };
}

function errorResponse(status, code, message, extraHeaders = {}) {
  return jsonResponse(status, { error: { message, code } }, extraHeaders);
}

// D5: query 解析门 —— 空值/缺省不传库；同名键取首值（URLSearchParams.get 语义）；
// min/max → Number(value)（NaN/Infinity 原样传库，由库门逐字抛 TypeError）。
function parseQuery(query) {
  const params = new URLSearchParams(typeof query === 'string' ? query : '');

  const filter = {};
  const category = params.get('category');
  if (category !== null && category !== '') filter.category = category;

  const min = params.get('min');
  if (min !== null && min !== '') filter.min = Number(min);

  const max = params.get('max');
  if (max !== null && max !== '') filter.max = Number(max);

  const sortValue = params.get('sort');
  const sort = sortValue !== null && sortValue !== '' ? sortValue : undefined;

  return { filter, sort };
}

// D4 GET /api/meta
function buildMeta(config) {
  const { entries, base } = config;
  const categories = [...new Set(entries.map((entry) => entry.category))].sort();
  const currencies = [
    ...new Set([
      base,
      ...entries.map((entry) => (entry.currency === undefined ? base : entry.currency)),
    ]),
  ].sort();
  return { base, entryCount: entries.length, categories, currencies };
}

// D5/D6: sort 值门委托库本体（空 entries + 中性合法 options → 只可能触发 sort 枚举门，
// 消息前缀与真实路径一致），API 层不重复实现校验逻辑。
function assertSortAcceptedByLibrary(path, sort) {
  const probeOptions = { base: '__sort_probe__', rates: {}, sort };
  if (path === '/api/summary') {
    summarizeLedgerCurrency([], probeOptions);
  } else {
    sortLedgerCurrency([], probeOptions);
  }
}

// D4 管道：filterLedger → summarizeLedgerCurrency / sortLedgerCurrency
function handleReportApi(path, query, config) {
  const { filter, sort } = parseQuery(query);

  // 阶段 ①：过滤（请求方可修正 → 400）
  let filtered;
  try {
    filtered = filterLedger(config.entries, filter);
  } catch (error) {
    return errorResponse(400, 'bad_request', messageOf(error));
  }

  // 阶段 ②：sort 枚举（请求方可修正 → 400；委托库门）
  if (sort !== undefined) {
    try {
      assertSortAcceptedByLibrary(path, sort);
    } catch (error) {
      return errorResponse(400, 'bad_request', messageOf(error));
    }
  }

  // 阶段 ③：汇总 / 排序（此处错误只可能来自 base/rates/entries 配置 → 500）
  const options = { base: config.base, rates: config.rates };
  if (sort !== undefined) options.sort = sort;
  try {
    const payload = path === '/api/summary'
      ? summarizeLedgerCurrency(filtered, options)
      : { entries: sortLedgerCurrency(filtered, options) };
    return jsonResponse(200, payload);
  } catch (error) {
    return errorResponse(500, 'server_error', messageOf(error));
  }
}

export function handle(method, path, query = '', config) {
  try {
    if (method !== 'GET') {
      return errorResponse(405, 'method_not_allowed', 'method not allowed', { allow: 'GET' });
    }

    if (STATIC_ASSETS.has(path)) {
      const asset = STATIC_ASSETS.get(path);
      return {
        status: 200,
        headers: {
          'content-type': asset.contentType,
          'cache-control': 'no-store',
        },
        body: asset.body,
      };
    }

    if (path === '/api/meta') {
      return jsonResponse(200, buildMeta(config));
    }

    if (path === '/api/summary' || path === '/api/entries') {
      return handleReportApi(path, query, config);
    }

    return errorResponse(404, 'not_found', 'not found');
  } catch (error) {
    return errorResponse(500, 'server_error', messageOf(error));
  }
}

export function createLedgerWebServer(config) {
  return createServer((req, res) => {
    let result;
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const query = url.search.startsWith('?') ? url.search.slice(1) : '';
      result = handle(req.method ?? 'GET', url.pathname, query, config);
    } catch (error) {
      // D6: handler 顶层兜底 —— 服务进程绝不因单个请求崩溃
      result = errorResponse(500, 'server_error', messageOf(error));
    }
    const body = Buffer.from(result.body, 'utf8');
    res.writeHead(result.status, {
      ...result.headers,
      'content-length': String(body.length),
    });
    res.end(body);
  });
}
