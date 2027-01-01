/**
 * F020/F021: 账目汇总 Web 面板 —— 零依赖 HTTP 适配层。
 * 契约基准：
 *   - F020（docs/features/F020-web-panel.md @ 133da5c + impl errata）：
 *     D1–D10 + W1–W19 / S1–S5 / C1–C7 + M1–M5（GET 只读面板，行为逐字节不变）。
 *   - F021（docs/features/F021-web-panel-add-entry.md @ d75e4e1）：
 *     D1–D8 + H1–H17 / N1–N6 / S1–S4（POST /api/entries 内存写入 + /money.js 白名单）。
 *
 * 职责边界（F020 D4/D5 + F021 D1–D3）：路由 + query 解析 + 错误映射；全部业务语义
 * 委托既有库：filterLedger（F015）→ summarizeLedgerCurrency / sortLedgerCurrency
 * （F018/F019）；POST /api/entries 金额唯一真相 = parseMoney（F003）。
 * API 响应 = JSON.stringify(body) + "\n"；GET 路径零业务校验，库错误逐字传播
 * （请求方可修正 → 400；配置类 → 500）。POST /api/entries 原地追加 config.entries
 * （Q1=1A 内存写入，不落盘；服务进程重启即失）。
 *
 * 导出：
 *   - handle(method, path, query, config, body?) → { status, headers, body }（可直测；
 *     既有 4 参 GET 调用形状不变，body 为 POST 路径可选第 5 参）
 *   - createLedgerWebServer(config) → node:http Server（POST 请求体读取 + 64 KiB 上限）
 *   - DEFAULT_HOST = '127.0.0.1' / DEFAULT_PORT = 3000（F020 D8）
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { filterLedger } from './ledger-filter.js';
import { summarizeLedgerCurrency, sortLedgerCurrency } from './ledger-currency.js';
import { parseMoney } from './money.js';

export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 3000;

// F021 D2/D3: 请求体上限 64 KiB + 字段白名单（严格拒绝未知键）。
const MAX_BODY_BYTES = 65536;
const POST_ENTRY_FIELDS = new Set(['category', 'amount', 'currency', 'note']);
const POST_ERROR_PREFIX = 'POST /api/entries: ';

// D7: 固定映射表（字面量资产；不做 fs 路径拼接 / 目录枚举 → 无穿越面）。
// F021 D6: `/money.js` 逐字节 serve src/money.js（浏览器端 parseMoney 单一真相）。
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
  [
    '/money.js',
    {
      contentType: 'text/javascript; charset=utf-8',
      body: readFileSync(new URL('../src/money.js', import.meta.url), 'utf8'),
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

function postError(status, code, message) {
  return errorResponse(status, code, `${POST_ERROR_PREFIX}${message}`);
}

function bodyTooLargeResponse() {
  return postError(413, 'payload_too_large', `body too large (limit ${MAX_BODY_BYTES} bytes)`);
}

// F021 D1/D2: body 可为 string / Buffer / Uint8Array / 缺省（缺失 → 空文本 → 非法 JSON）。
function toBodyBytes(body) {
  if (body === undefined || body === null) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (typeof body === 'string') return Buffer.from(body, 'utf8');
  return Buffer.from(String(body), 'utf8');
}

// F021 D3: POST /api/entries 校验顺序（先到先判，消息逐字钉定）。
// 413 → 非法 JSON → 非对象 → 未知键 → category → currency → note → amount → parseMoney。
// 端点自身门错误带 `POST /api/entries: ` 前缀；parseMoney 库错误逐字传播（D3 #9）。
function handlePostEntry(config, body) {
  const bytes = toBodyBytes(body);
  if (bytes.length > MAX_BODY_BYTES) return bodyTooLargeResponse();

  let payload;
  try {
    payload = JSON.parse(bytes.toString('utf8'));
  } catch {
    return postError(400, 'bad_request', 'body must be valid JSON');
  }

  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return postError(400, 'bad_request', 'body must be a JSON object');
  }

  const unknownKeys = Object.keys(payload).filter((key) => !POST_ENTRY_FIELDS.has(key));
  if (unknownKeys.length > 0) {
    return postError(
      400,
      'bad_request',
      `unknown field(s): ${unknownKeys.map((key) => JSON.stringify(key)).join(', ')}`,
    );
  }

  const { category, amount, currency, note } = payload;
  if (typeof category !== 'string' || category.length === 0) {
    return postError(400, 'bad_request', 'category must be a non-empty string');
  }
  if (typeof currency !== 'string' || currency.length === 0) {
    return postError(400, 'bad_request', 'currency must be a non-empty string');
  }
  if (note !== undefined && typeof note !== 'string') {
    return postError(400, 'bad_request', 'note must be a string when provided');
  }
  if (typeof amount !== 'string' || amount.length === 0) {
    return postError(400, 'bad_request', 'amount must be a non-empty string');
  }

  let parsedAmount;
  try {
    parsedAmount = parseMoney(amount);
  } catch (error) {
    return errorResponse(400, 'bad_request', messageOf(error));
  }

  // D2: 存储条目精确键序 category, amount(number), currency + note（提供且非空时第四键）。
  const entry = { category, amount: parsedAmount, currency };
  if (note !== undefined && note !== '') entry.note = note;
  // D1/D5 (Q1=1A): 原地追加进程内 entries，不落盘。
  config.entries.push(entry);
  return jsonResponse(201, { entry });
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

function isKnownPath(path) {
  return (
    STATIC_ASSETS.has(path) ||
    path === '/api/meta' ||
    path === '/api/summary' ||
    path === '/api/entries'
  );
}

export function handle(method, path, query = '', config, body) {
  try {
    // F021 D4: 未知路径方法无关 → 404（先判路径，再判方法）。
    if (!isKnownPath(path)) {
      return errorResponse(404, 'not_found', 'not found');
    }

    // F021 D4: /api/entries 允许 GET（不变）+ POST（新增）；其他方法 405 + Allow: GET, POST。
    if (path === '/api/entries') {
      if (method === 'GET') return handleReportApi(path, query, config);
      if (method === 'POST') return handlePostEntry(config, body);
      return errorResponse(405, 'method_not_allowed', 'method not allowed', {
        allow: 'GET, POST',
      });
    }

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

    if (path === '/api/summary') {
      return handleReportApi(path, query, config);
    }

    return errorResponse(404, 'not_found', 'not found');
  } catch (error) {
    return errorResponse(500, 'server_error', messageOf(error));
  }
}

// F021 D8: 读取 POST body；超过 limit 立即停止缓冲并返回 tooLarge（剩余数据丢弃直到流结束）。
function readRequestBody(req, limit) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    req.on('data', (chunk) => {
      if (tooLarge || settled) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buffer.length;
      if (total > limit) {
        tooLarge = true;
        chunks.length = 0;
        finish({ tooLarge: true });
        return;
      }
      chunks.push(buffer);
    });
    req.on('end', () => {
      if (tooLarge) return;
      finish({ tooLarge: false, body: Buffer.concat(chunks, total) });
    });
    req.on('error', () => {
      if (tooLarge) return;
      finish({ tooLarge: false, body: Buffer.concat(chunks, total) });
    });
    req.on('aborted', () => {
      if (tooLarge) return;
      finish({ tooLarge: false, body: Buffer.concat(chunks, total) });
    });
  });
}

export function createLedgerWebServer(config) {
  return createServer((req, res) => {
    const respond = (result) => {
      if (res.destroyed || res.writableEnded) return;
      const body = Buffer.from(result.body, 'utf8');
      res.writeHead(result.status, {
        ...result.headers,
        'content-length': String(body.length),
      });
      res.end(body);
    };

    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const query = url.search.startsWith('?') ? url.search.slice(1) : '';
      const method = req.method ?? 'GET';

      // F021 D2/D8: POST /api/entries 才读取请求体（64 KiB 上限）；GET 路径不读 body。
      if (method === 'POST' && url.pathname === '/api/entries') {
        readRequestBody(req, MAX_BODY_BYTES).then(({ tooLarge, body }) => {
          try {
            const result = tooLarge
              ? bodyTooLargeResponse()
              : handle(method, url.pathname, query, config, body);
            respond(result);
          } catch (error) {
            respond(errorResponse(500, 'server_error', messageOf(error)));
          }
        });
        return;
      }

      respond(handle(method, url.pathname, query, config));
    } catch (error) {
      // D6: handler 顶层兜底 —— 服务进程绝不因单个请求崩溃
      respond(errorResponse(500, 'server_error', messageOf(error)));
    }
  });
}
