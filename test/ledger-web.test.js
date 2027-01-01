import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import {
  handle,
  createLedgerWebServer,
  DEFAULT_HOST,
  DEFAULT_PORT,
} from '../src/ledger-web.js';
import {
  parseLedgerCurrencyCsv,
  summarizeLedgerCurrency,
  sortLedgerCurrency,
} from '../src/ledger-currency.js';
import { filterLedger } from '../src/ledger-filter.js';

// F020 契约向量（docs/features/F020-web-panel.md @ 133da5c + impl errata）：
// W1–W19（API）/ S1–S5（静态与安全）/ C1–C7（CLI 生命周期）+ D10 夹具逐字节 + 真 HTTP 集成。
// 唯一对表基准 = doc 测试设计向量清单；API 响应 = 库组合输出的逐字节 JSON。

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const CLI_PATH = fileURLToPath(new URL('../scripts/ledger-web.mjs', import.meta.url));
const SAMPLE_DATA_PATH = join(ROOT, 'examples/web-sample-ledger.csv');
const SAMPLE_RATES_PATH = join(ROOT, 'examples/web-sample-rates.json');

// D10 逐字节夹具
const SAMPLE_CSV = [
  '餐饮,35.5,CNY',
  '交通,12,CNY',
  '餐饮,6.5,USD',
  '娱乐,1500,JPY',
  '工资,12000,CNY',
  '交通,3.2,USD',
  '餐饮,800,JPY',
  '娱乐,45,CNY',
  '工资,2500,USD',
  '交通,2200,JPY',
  '餐饮,18,CNY',
  '娱乐,9.99,USD',
].join('\n') + '\n';
const SAMPLE_RATES_JSON = '{"USD":{"CNY":7.2},"JPY":{"CNY":0.05}}\n';

const R = { USD: { CNY: 7.2 }, JPY: { CNY: 0.05 } };
const entries = parseLedgerCurrencyCsv(SAMPLE_CSV);
const config = { entries, base: 'CNY', rates: R };

function apiGet(path, query = '', cfg = config) {
  return handle('GET', path, query, cfg);
}

function bodyOf(res) {
  return JSON.parse(res.body);
}

function assertJsonSuccess(res, expected, status = 200) {
  assert.equal(res.status, status, `status 应为 ${status}，body=${res.body}`);
  assert.equal(res.headers['content-type'], 'application/json; charset=utf-8');
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(res.body, `${JSON.stringify(expected)}\n`);
}

function assertJsonError(res, status, code, message, extraHeaders = {}) {
  assert.equal(res.status, status, `status 应为 ${status}，body=${res.body}`);
  assert.equal(res.headers['content-type'], 'application/json; charset=utf-8');
  assert.equal(res.headers['cache-control'], 'no-store');
  for (const [key, value] of Object.entries(extraHeaders)) {
    assert.equal(res.headers[key], value, `header ${key}`);
  }
  const parsed = JSON.parse(res.body);
  assert.deepEqual(parsed, { error: { message, code } });
  assert.ok(res.body.endsWith('\n'), 'JSON 响应以 \\n 结尾');
}

describe('D10 夹具与 package.json 边界', () => {
  it('D10: examples 两文件逐字节等于契约钉定内容，示例 CSV 解析为 12 条', () => {
    assert.equal(readFileSync(SAMPLE_DATA_PATH, 'utf8'), SAMPLE_CSV);
    assert.equal(readFileSync(SAMPLE_RATES_PATH, 'utf8'), SAMPLE_RATES_JSON);
    assert.equal(entries.length, 12);
    assert.deepEqual(entries[0], { category: '餐饮', amount: 35.5, currency: 'CNY' });
    assert.deepEqual(JSON.parse(SAMPLE_RATES_JSON), R);
  });

  it('package.json: 仅新增 web script，零 dependencies/devDependencies', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    assert.equal(pkg.scripts.web, 'node scripts/ledger-web.mjs');
    assert.equal(pkg.scripts.build, 'node scripts/build.mjs');
    assert.equal(pkg.scripts.check, 'node scripts/check.mjs');
    assert.equal(pkg.scripts.test, 'node --test');
    assert.equal(pkg.dependencies, undefined);
    assert.equal(pkg.devDependencies, undefined);
  });
});

describe('W — API 行为', () => {
  it('W1: GET /api/summary（无参）→ summarizeLedgerCurrency 逐字节', () => {
    const res = apiGet('/api/summary');
    const expected = summarizeLedgerCurrency(entries, { base: 'CNY', rates: R });
    assertJsonSuccess(res, expected);
  });

  it('W2: ?category=餐饮 → filter+summarize 组合逐字节', () => {
    const res = apiGet('/api/summary', 'category=餐饮');
    const expected = summarizeLedgerCurrency(
      filterLedger(entries, { category: '餐饮' }),
      { base: 'CNY', rates: R },
    );
    assertJsonSuccess(res, expected);
  });

  it('W3: ?min=10&max=100 → filter+summarize 组合（min/max 原币语义）', () => {
    const res = apiGet('/api/summary', 'min=10&max=100');
    const expected = summarizeLedgerCurrency(
      filterLedger(entries, { min: 10, max: 100 }),
      { base: 'CNY', rates: R },
    );
    assertJsonSuccess(res, expected);
  });

  it('W4: ?sort=desc → summarize 组合（含 sort）', () => {
    const res = apiGet('/api/summary', 'sort=desc');
    const expected = summarizeLedgerCurrency(entries, { base: 'CNY', rates: R, sort: 'desc' });
    assertJsonSuccess(res, expected);
  });

  it('W5: ?category=餐饮&min=10&max=100&sort=asc 全参组合', () => {
    const res = apiGet('/api/summary', 'category=餐饮&min=10&max=100&sort=asc');
    const expected = summarizeLedgerCurrency(
      filterLedger(entries, { category: '餐饮', min: 10, max: 100 }),
      { base: 'CNY', rates: R, sort: 'asc' },
    );
    assertJsonSuccess(res, expected);
  });

  it('W6: GET /api/entries（无参）→ 库默认路径 sortLedgerCurrency（默认 asc）逐字节', () => {
    // D4 管道：sortLedgerCurrency(filterLedger(entries, q), { base, rates })，无 sort 时 sort 键省略
    // = F019 库默认路径（S-A12: 缺省 = 'asc'）。W6 期望按 doc Errata E1（architect 2027-01-01）修正。
    const res = apiGet('/api/entries');
    const expected = { entries: sortLedgerCurrency(entries, { base: 'CNY', rates: R }) };
    assertJsonSuccess(res, expected);
  });

  it('W7: GET /api/entries?sort=desc → sortLedgerCurrency 组合', () => {
    const res = apiGet('/api/entries', 'sort=desc');
    const expected = {
      entries: sortLedgerCurrency(entries, { base: 'CNY', rates: R, sort: 'desc' }),
    };
    assertJsonSuccess(res, expected);
  });

  it('W8: GET /api/entries?category=交通&sort=asc → filter+sort 组合', () => {
    const res = apiGet('/api/entries', 'category=交通&sort=asc');
    const expected = {
      entries: sortLedgerCurrency(
        filterLedger(entries, { category: '交通' }),
        { base: 'CNY', rates: R, sort: 'asc' },
      ),
    };
    assertJsonSuccess(res, expected);
  });

  it('W9: GET /api/meta → base/entryCount/categories/currencies 逐字节', () => {
    const res = apiGet('/api/meta');
    const expected = {
      base: 'CNY',
      entryCount: 12,
      categories: ['交通', '娱乐', '工资', '餐饮'],
      currencies: ['CNY', 'JPY', 'USD'],
    };
    assertJsonSuccess(res, expected);
  });

  it('W10: ?min=abc → 400 filterLedger 逐字消息', () => {
    const res = apiGet('/api/summary', 'min=abc');
    assertJsonError(
      res,
      400,
      'bad_request',
      'filterLedger: options.min must be a finite number',
    );
  });

  it('W11: ?min=Infinity → 400 同 W10 消息', () => {
    const res = apiGet('/api/summary', 'min=Infinity');
    assertJsonError(
      res,
      400,
      'bad_request',
      'filterLedger: options.min must be a finite number',
    );
  });

  it('W12: ?min=100&max=1 → 400 min<=max 逐字消息', () => {
    const res = apiGet('/api/summary', 'min=100&max=1');
    assertJsonError(
      res,
      400,
      'bad_request',
      'filterLedger: options.min must be <= options.max, got min=100, max=1',
    );
  });

  it('W13: ?sort=xyz → 400 summarize sort 枚举逐字消息', () => {
    const res = apiGet('/api/summary', 'sort=xyz');
    assertJsonError(
      res,
      400,
      'bad_request',
      'summarizeLedgerCurrency: options.sort must be "asc" or "desc", got "xyz"',
    );
  });

  it('W14: GET /api/entries?min=abc → 400 同 W10（entries 路径同门）', () => {
    const res = apiGet('/api/entries', 'min=abc');
    assertJsonError(
      res,
      400,
      'bad_request',
      'filterLedger: options.min must be a finite number',
    );
  });

  it('W15: ?min=1&min=2 → 同名键取首值（=== ?min=1）', () => {
    const dup = apiGet('/api/summary', 'min=1&min=2');
    const first = apiGet('/api/summary', 'min=1');
    assert.equal(first.status, 200);
    assert.equal(dup.status, 200);
    assert.equal(dup.body, first.body);
  });

  it('W16: ?category=（空值）→ 视为缺省 === W1', () => {
    const empty = apiGet('/api/summary', 'category=');
    const plain = apiGet('/api/summary');
    assert.equal(empty.status, 200);
    assert.equal(empty.body, plain.body);
  });

  it('W17: 缺汇率配置（base USD + rates {}）summary → 500；meta 仍 200', () => {
    const missingRatesConfig = { entries, base: 'USD', rates: {} };
    const summary = apiGet('/api/summary', '', missingRatesConfig);
    assertJsonError(
      summary,
      500,
      'server_error',
      'convertCurrency: missing exchange rate "CNY" -> "USD"',
    );
    const meta = apiGet('/api/meta', '', missingRatesConfig);
    assertJsonSuccess(meta, {
      base: 'USD',
      entryCount: 12,
      categories: ['交通', '娱乐', '工资', '餐饮'],
      currencies: ['CNY', 'JPY', 'USD'],
    });
  });

  it('W18: 畸形查询 fuzz ≥ 20 组 → 每组 2xx/4xx + 合法 JSON + 服务存活', () => {
    const longX = 'x'.repeat(5000);
    const longDigits = '9'.repeat(5000);
    const fuzzQueries = [
      'min=%',
      'min=%zz',
      'max=%',
      'category=%',
      'category=%zz',
      'sort=%',
      'min=%E0%A4%A',
      'max=%FF%FE',
      '&&&',
      '&&&&&&',
      'min=&max=',
      'min=--',
      'max=--',
      'sort=--',
      'sort=--desc',
      'category=--&min=1',
      'min=1.5.5',
      'min=1e309',
      'max=-Infinity',
      `category=${longX}`,
      `min=${longDigits}`,
      'category=a&category=b&min=1&min=2',
      '=',
      '==',
      '&=&=',
      'min=0x10',
      'min=+1',
      'min=%20',
    ];
    assert.ok(fuzzQueries.length >= 20);
    for (const query of fuzzQueries) {
      for (const path of ['/api/summary', '/api/entries']) {
        const res = apiGet(path, query);
        assert.ok(
          res.status >= 200 && res.status < 500,
          `${path}?${query.slice(0, 40)} status=${res.status} body=${res.body}`,
        );
        const parsed = JSON.parse(res.body); // 必须恒为合法 JSON
        assert.equal(typeof parsed, 'object');
        assert.ok(res.body.endsWith('\n'));
      }
    }
    // 服务/进程仍存活且正常工作
    const alive = apiGet('/api/summary');
    assertJsonSuccess(alive, summarizeLedgerCurrency(entries, { base: 'CNY', rates: R }));
  });

  it('W19: 空数据集（0 条 + 显式 base）→ summary 逐字节空汇总；meta entryCount=0', () => {
    const emptyConfig = { entries: [], base: 'CNY', rates: R };
    const summary = apiGet('/api/summary', '', emptyConfig);
    assertJsonSuccess(summary, { byCategory: {}, total: 0, byCurrency: {} });
    const meta = apiGet('/api/meta', '', emptyConfig);
    assertJsonSuccess(meta, {
      base: 'CNY',
      entryCount: 0,
      categories: [],
      currencies: ['CNY'],
    });
    const entriesRes = apiGet('/api/entries', '', emptyConfig);
    assertJsonSuccess(entriesRes, { entries: [] });
  });

  it('W-extra: 405 非 GET（Allow: GET）与 404 未知路径统一 JSON 错误体', () => {
    const post = handle('POST', '/api/summary', '', config);
    assertJsonError(
      post,
      405,
      'method_not_allowed',
      'method not allowed',
      { allow: 'GET' },
    );
    const put = handle('PUT', '/api/summary', '', config);
    assert.equal(put.status, 405);
    assert.equal(put.headers.allow, 'GET');
    const del = handle('DELETE', '/', '', config);
    assert.equal(del.status, 405);
    const notFound = apiGet('/api/unknown');
    assertJsonError(notFound, 404, 'not_found', 'not found');
  });

  it('W-extra: 真 HTTP 集成（listen(0) + fetch）与 handler 逐字节一致、错误/静态头正确', async () => {
    const server = createLedgerWebServer(config);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;
    try {
      const summary = await fetch(`${base}/api/summary`);
      assert.equal(summary.status, 200);
      assert.equal(summary.headers.get('content-type'), 'application/json; charset=utf-8');
      assert.equal(summary.headers.get('cache-control'), 'no-store');
      const summaryText = await summary.text();
      assert.equal(summaryText, apiGet('/api/summary').body);

      const entriesResp = await fetch(`${base}/api/entries?category=${encodeURIComponent('餐饮')}&sort=desc`);
      assert.equal(entriesResp.status, 200);
      assert.equal(
        await entriesResp.text(),
        apiGet('/api/entries', `category=${encodeURIComponent('餐饮')}&sort=desc`).body,
      );

      const bad = await fetch(`${base}/api/summary?min=abc`);
      assert.equal(bad.status, 400);
      assert.deepEqual(await bad.json(), {
        error: {
          message: 'filterLedger: options.min must be a finite number',
          code: 'bad_request',
        },
      });

      const post = await fetch(`${base}/api/summary`, { method: 'POST' });
      assert.equal(post.status, 405);
      assert.equal(post.headers.get('allow'), 'GET');
      assert.deepEqual(await post.json(), {
        error: { message: 'method not allowed', code: 'method_not_allowed' },
      });

      const html = await fetch(`${base}/`);
      assert.equal(html.status, 200);
      assert.equal(html.headers.get('content-type'), 'text/html; charset=utf-8');
      const htmlText = await html.text();
      assert.ok(htmlText.includes('id="app"'));

      const traversal = await fetch(`${base}/..%2F..%2Fetc%2Fpasswd`);
      assert.equal(traversal.status, 404);
      assert.deepEqual(await traversal.json(), {
        error: { message: 'not found', code: 'not_found' },
      });

      // 畸形查询不崩服务
      const fuzz = await fetch(`${base}/api/summary?min=%&sort=--`);
      assert.ok(fuzz.status >= 200 && fuzz.status < 500);
      await fuzz.json();
      const after = await fetch(`${base}/api/meta`);
      assert.equal(after.status, 200);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

describe('S — 静态与安全面', () => {
  it('S1: GET / → 200 text/html; charset=utf-8 + 挂载标记 + 零外部引用', () => {
    const res = apiGet('/');
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.ok(res.body.includes('id="app"'));
    assert.ok(res.body.includes('<script type="module" src="/app.js">'));
    assert.ok(!/https?:\/\//.test(res.body), 'HTML 不得含外部 URL');
  });

  it('S2: GET /app.js → 200 text/javascript; charset=utf-8', () => {
    const res = apiGet('/app.js');
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.ok(res.body.includes('/api/summary'));
    assert.ok(!/https?:\/\//.test(res.body), 'app.js 不得含外部 URL');
  });

  it('S3: GET /styles.css → 200 text/css; charset=utf-8', () => {
    const res = apiGet('/styles.css');
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'text/css; charset=utf-8');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.ok(res.body.length > 0);
    assert.ok(!/https?:\/\//.test(res.body), 'styles.css 不得含外部 URL');
    assert.ok(!/@import/.test(res.body));
  });

  it('S4: 白名单外路径（含穿越形态）→ 一律 404 JSON', () => {
    const paths = [
      '/nope',
      '/../etc/passwd',
      '/../package.json',
      '/index.html.bak',
      '/app.js.map',
      '/public/index.html',
      '/api',
      '/api/meta/extra',
    ];
    for (const path of paths) {
      const res = apiGet(path);
      assertJsonError(res, 404, 'not_found', 'not found');
      assert.equal(res.body, '{"error":{"message":"not found","code":"not_found"}}\n');
    }
  });

  it('S5: 缺省绑定常量 host=127.0.0.1 / port=3000', () => {
    assert.equal(DEFAULT_HOST, '127.0.0.1');
    assert.equal(DEFAULT_PORT, 3000);
  });
});

// ===== CLI 真进程辅助 =====

const tmpDir = mkdtempSync(join(tmpdir(), 'ledger-web-'));
after(() => rmSync(tmpDir, { recursive: true, force: true }));

let fixtureSeq = 0;
function writeFixture(name, content) {
  fixtureSeq += 1;
  const filePath = join(tmpDir, `${fixtureSeq}-${name}`);
  writeFileSync(filePath, content, 'utf8');
  return filePath;
}

function runCliSync(args, options = {}) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 10000,
    ...options,
  });
}

function spawnWeb(args) {
  const child = spawn(process.execPath, [CLI_PATH, ...args], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const exited = new Promise((resolve) => {
    child.on('exit', (code, signal) => resolve({ code, signal }));
  });
  return {
    child,
    exited,
    get stdout() {
      return stdout;
    },
    get stderr() {
      return stderr;
    },
  };
}

async function waitFor(predicate, timeoutMs = 5000, label = 'condition') {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`timeout waiting for ${label}`);
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function stopChild(proc, signal = 'SIGINT') {
  if (proc.child.exitCode === null && proc.child.signalCode === null) {
    proc.child.kill(signal);
  }
  const result = await proc.exited;
  return result;
}

describe('C — CLI / 生命周期（spawnSync / spawn 真进程）', () => {
  it('C1: 未知 option → exit 2 + stderr 逐字', () => {
    const result = runCliSync(['--foo']);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, 'ledger-web: unknown option: --foo\n');
  });

  it('C2: 重复 option → exit 2 + duplicate 逐字', () => {
    const result = runCliSync(['--base', 'CNY', '--base', 'USD']);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, 'ledger-web: duplicate option: --base\n');
  });

  it('C3: 缺值 → exit 2 + requires a value 逐字', () => {
    const result = runCliSync(['--data']);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, 'ledger-web: option --data requires a value\n');
  });

  it('C4: --port 0 / --port notanumber → invalid port exit 2', () => {
    const zero = runCliSync(['--port', '0']);
    assert.equal(zero.status, 2);
    assert.equal(zero.stdout, '');
    assert.equal(zero.stderr, 'ledger-web: invalid port: 0\n');

    const nan = runCliSync(['--port', 'notanumber']);
    assert.equal(nan.status, 2);
    assert.equal(nan.stdout, '');
    assert.equal(nan.stderr, 'ledger-web: invalid port: notanumber\n');

    const tooBig = runCliSync(['--port', '65536']);
    assert.equal(tooBig.status, 2);
    assert.equal(tooBig.stderr, 'ledger-web: invalid port: 65536\n');

    const float = runCliSync(['--port', '3000.5']);
    assert.equal(float.status, 2);
    assert.equal(float.stderr, 'ledger-web: invalid port: 3000.5\n');
  });

  it('C5: 数据/rates/CSV 启动错误 → exit 1 对应消息，fail-fast 不监听', () => {
    const missingData = runCliSync(['--data', join(tmpDir, 'does-not-exist.csv')]);
    assert.equal(missingData.status, 1);
    assert.equal(missingData.stdout, '');
    assert.match(missingData.stderr, /^ledger-web: cannot read data: .+\n$/);

    const missingRates = runCliSync([
      '--data', SAMPLE_DATA_PATH,
      '--rates', join(tmpDir, 'does-not-exist.json'),
    ]);
    assert.equal(missingRates.status, 1);
    assert.equal(missingRates.stdout, '');
    assert.match(missingRates.stderr, /^ledger-web: cannot read rates: .+\n$/);

    const badRatesPath = writeFixture('bad-rates.json', '{not json');
    const badRates = runCliSync(['--data', SAMPLE_DATA_PATH, '--rates', badRatesPath]);
    assert.equal(badRates.status, 1);
    assert.equal(badRates.stdout, '');
    assert.match(badRates.stderr, /^ledger-web: invalid rates JSON: .+\n$/);

    const badCsvPath = writeFixture('bad.csv', 'a,1\n');
    const badCsv = runCliSync(['--data', badCsvPath]);
    assert.equal(badCsv.status, 1);
    assert.equal(badCsv.stdout, '');
    assert.equal(
      badCsv.stderr,
      'ledger-web: parseLedgerCurrencyCsv: line 1 expects exactly 3 columns (category,amount,currency), got 2\n',
    );
  });

  it('C6: 缺省启动 stdout 逐字节 + 同端口二次启动 exit 1 + SIGINT exit 0', async () => {
    const first = spawnWeb([]);
    try {
      await waitFor(() => first.stdout.includes('\n'), 5000, 'first stdout line');
      assert.equal(
        first.stdout,
        'ledger-web: serving http://127.0.0.1:3000 (entries=12, base=CNY)\n',
      );
      assert.equal(first.stderr, '');

      const second = runCliSync([]);
      assert.equal(second.status, 1);
      assert.equal(second.stdout, '');
      assert.match(second.stderr, /^ledger-web: cannot listen on 127\.0\.0\.1:3000: .+\n$/);

      const exited = await stopChild(first, 'SIGINT');
      assert.deepEqual(exited, { code: 0, signal: null });
    } finally {
      if (first.child.exitCode === null && first.child.signalCode === null) {
        first.child.kill('SIGKILL');
      }
    }
  });

  it('C7: SIGINT → exit 0（非缺省端口）', async () => {
    const port = await getFreePort();
    const proc = spawnWeb(['--port', String(port)]);
    try {
      await waitFor(() => proc.stdout.includes('\n'), 5000, 'serving line');
      assert.equal(
        proc.stdout,
        `ledger-web: serving http://127.0.0.1:${port} (entries=12, base=CNY)\n`,
      );
      const exited = await stopChild(proc, 'SIGINT');
      assert.deepEqual(exited, { code: 0, signal: null });
    } finally {
      if (proc.child.exitCode === null && proc.child.signalCode === null) {
        proc.child.kill('SIGKILL');
      }
    }
  });

  it('C-extra: 全 flags 真进程 → fetch /api/summary 逐字节一致 → SIGTERM exit 0', async () => {
    const port = await getFreePort();
    const proc = spawnWeb([
      '--data', SAMPLE_DATA_PATH,
      '--rates', SAMPLE_RATES_PATH,
      '--base', 'CNY',
      '--host', '127.0.0.1',
      '--port', String(port),
    ]);
    try {
      await waitFor(() => proc.stdout.includes('\n'), 5000, 'serving line');
      assert.equal(
        proc.stdout,
        `ledger-web: serving http://127.0.0.1:${port} (entries=12, base=CNY)\n`,
      );
      const resp = await fetch(`http://127.0.0.1:${port}/api/summary`);
      assert.equal(resp.status, 200);
      const text = await resp.text();
      const expected = summarizeLedgerCurrency(entries, { base: 'CNY', rates: R });
      assert.equal(text, `${JSON.stringify(expected)}\n`);

      const metaResp = await fetch(`http://127.0.0.1:${port}/api/meta`);
      assert.equal(metaResp.status, 200);
      assert.equal((await metaResp.json()).entryCount, 12);

      const exited = await stopChild(proc, 'SIGTERM');
      assert.deepEqual(exited, { code: 0, signal: null });
    } finally {
      if (proc.child.exitCode === null && proc.child.signalCode === null) {
        proc.child.kill('SIGKILL');
      }
    }
  });
});
