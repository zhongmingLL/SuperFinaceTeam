import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { handle, createLedgerWebServer } from '../src/ledger-web.js';
import {
  parseLedgerCurrencyCsv,
  summarizeLedgerCurrency,
  sortLedgerCurrency,
} from '../src/ledger-currency.js';

// F021 契约向量（docs/features/F021-web-panel-add-entry.md @ d75e4e1）：
// H1–H17（handler 直测 POST /api/entries）/ N1–N6（真 HTTP listen(0) + fetch）/
// S1–S4（静态与守卫）。B1–B7（E2E）与 M1–M5（变异）证据见 docs/evidence/F021/。
// 唯一对表基准 = doc 测试设计向量清单；夹具 = F020 D10 示例数据 + R rates，base=CNY。

const ROOT = fileURLToPath(new URL('../', import.meta.url));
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
const R = { USD: { CNY: 7.2 }, JPY: { CNY: 0.05 } };
const POST_PREFIX = 'POST /api/entries: ';

const BASELINE_SUMMARY_BODY =
  '{"byCategory":{"交通":145.04000000000002,"娱乐":191.928,"工资":30000,"餐饮":140.3},"total":30477.268,"byCurrency":{"CNY":{"amount":12110.5,"baseAmount":12110.5},"JPY":{"amount":4500,"baseAmount":225},"USD":{"amount":2519.6899999999996,"baseAmount":18141.768}}}\n';
const BASELINE_META_BODY =
  '{"base":"CNY","entryCount":12,"categories":["交通","娱乐","工资","餐饮"],"currencies":["CNY","JPY","USD"]}\n';

function makeConfig() {
  return { entries: parseLedgerCurrencyCsv(SAMPLE_CSV), base: 'CNY', rates: R };
}

function post(cfg, body) {
  return handle('POST', '/api/entries', '', cfg, body);
}

function get(path, query = '', cfg = makeConfig()) {
  return handle('GET', path, query, cfg);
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

async function withServer(config, fn) {
  const server = createLedgerWebServer(config);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    return await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const EXACT_HEAD = '{"category":"交通","amount":"1","currency":"CNY","note":"';
const EXACT_TAIL = '"}';

function exactSizeBody(totalBytes) {
  const padding =
    totalBytes - Buffer.byteLength(EXACT_HEAD, 'utf8') - Buffer.byteLength(EXACT_TAIL, 'utf8');
  return EXACT_HEAD + 'x'.repeat(padding) + EXACT_TAIL;
}

describe('H — handler 直测 POST /api/entries', () => {
  it('H1: happy（含 note）→ 201 精确响应体 + cfg.entries +1 + 末位条目键序', () => {
    const cfg = makeConfig();
    const res = post(
      cfg,
      JSON.stringify({ category: '交通', amount: '45.5', currency: 'CNY', note: '打车' }),
    );
    assertJsonSuccess(
      res,
      { entry: { category: '交通', amount: 45.5, currency: 'CNY', note: '打车' } },
      201,
    );
    assert.equal(
      res.body,
      '{"entry":{"category":"交通","amount":45.5,"currency":"CNY","note":"打车"}}\n',
    );
    assert.equal(cfg.entries.length, 13);
    assert.deepEqual(Object.keys(cfg.entries[12]), ['category', 'amount', 'currency', 'note']);
  });

  it('H2: happy（无 note / note 空串）→ 201，条目恰 3 键', () => {
    const cfgNoNote = makeConfig();
    const noNote = post(
      cfgNoNote,
      JSON.stringify({ category: '餐饮', amount: '18', currency: 'CNY' }),
    );
    assertJsonSuccess(noNote, { entry: { category: '餐饮', amount: 18, currency: 'CNY' } }, 201);
    assert.equal(noNote.body, '{"entry":{"category":"餐饮","amount":18,"currency":"CNY"}}\n');
    assert.deepEqual(Object.keys(cfgNoNote.entries[12]), ['category', 'amount', 'currency']);

    const cfgEmptyNote = makeConfig();
    const emptyNote = post(
      cfgEmptyNote,
      JSON.stringify({ category: '餐饮', amount: '18', currency: 'CNY', note: '' }),
    );
    assertJsonSuccess(emptyNote, { entry: { category: '餐饮', amount: 18, currency: 'CNY' } }, 201);
    assert.equal(emptyNote.body, '{"entry":{"category":"餐饮","amount":18,"currency":"CNY"}}\n');
    assert.deepEqual(Object.keys(cfgEmptyNote.entries[12]), ['category', 'amount', 'currency']);
  });

  it('H3: 金额文本全语义（千分位 / 币种符号 / 括号负 / 内部 trim）', () => {
    const cases = [
      ['1,234.56', 1234.56],
      ['¥35', 35],
      ['(5)', -5],
      [' 12 ', 12],
    ];
    const cfg = makeConfig();
    for (const [text, expected] of cases) {
      const res = post(
        cfg,
        JSON.stringify({ category: '交通', amount: text, currency: 'CNY' }),
      );
      assertJsonSuccess(res, { entry: { category: '交通', amount: expected, currency: 'CNY' } }, 201);
    }
    assert.equal(cfg.entries.length, 16);
    assert.deepEqual(
      cfg.entries.slice(12).map((entry) => entry.amount),
      cases.map(([, expected]) => expected),
    );
  });

  it('H4: POST 后 GET /api/entries 含新条目（sort 管道，note 键透传保留）', () => {
    const cfg = makeConfig();
    assert.equal(
      post(cfg, JSON.stringify({ category: '交通', amount: '45.5', currency: 'CNY', note: '打车' }))
        .status,
      201,
    );
    const res = get('/api/entries', '', cfg);
    assertJsonSuccess(res, {
      entries: sortLedgerCurrency(cfg.entries, { base: 'CNY', rates: R }),
    });
    const parsed = JSON.parse(res.body);
    const matched = parsed.entries.filter(
      (entry) => entry.category === '交通' && entry.amount === 45.5 && entry.currency === 'CNY',
    );
    assert.equal(matched.length, 1);
    assert.equal(matched[0].note, '打车');
    assert.deepEqual(Object.keys(matched[0]), ['category', 'amount', 'currency', 'note']);
  });

  it('H5: POST 后 GET /api/summary 数字反映新条目（与库直调组合逐字节全等）', () => {
    const cfg = makeConfig();
    assert.equal(
      post(cfg, JSON.stringify({ category: '交通', amount: '45.5', currency: 'CNY', note: '打车' }))
        .status,
      201,
    );
    const res = get('/api/summary', '', cfg);
    assertJsonSuccess(res, summarizeLedgerCurrency(cfg.entries, { base: 'CNY', rates: R }));
    const parsed = JSON.parse(res.body);
    assert.equal(parsed.total, 30477.268 + 45.5);
    assert.equal(parsed.byCategory['交通'], 145.04000000000002 + 45.5);
  });

  it('H6: POST 后 GET /api/meta entryCount/categories/currencies 更新', () => {
    const cfg = makeConfig();
    assertJsonSuccess(get('/api/meta', '', cfg), {
      base: 'CNY',
      entryCount: 12,
      categories: ['交通', '娱乐', '工资', '餐饮'],
      currencies: ['CNY', 'JPY', 'USD'],
    });
    assert.equal(
      post(cfg, JSON.stringify({ category: '医疗', amount: '9.9', currency: 'EUR', note: '药' }))
        .status,
      201,
    );
    assertJsonSuccess(get('/api/meta', '', cfg), {
      base: 'CNY',
      entryCount: 13,
      categories: ['交通', '医疗', '娱乐', '工资', '餐饮'],
      currencies: ['CNY', 'EUR', 'JPY', 'USD'],
    });
  });

  it('H7: body 非法 JSON（{、空串、缺失）→ 400 body must be valid JSON', () => {
    for (const body of ['{', '', undefined, '   ']) {
      const cfg = makeConfig();
      const res = post(cfg, body);
      assertJsonError(res, 400, 'bad_request', `${POST_PREFIX}body must be valid JSON`);
      assert.equal(cfg.entries.length, 12);
    }
  });

  it('H8: JSON 非普通对象（数组 / 字符串 / null / 标量）→ 400 body must be a JSON object', () => {
    for (const body of ['[]', '"x"', 'null', '42', 'true']) {
      const cfg = makeConfig();
      const res = post(cfg, body);
      assertJsonError(res, 400, 'bad_request', `${POST_PREFIX}body must be a JSON object`);
      assert.equal(cfg.entries.length, 12);
    }
  });

  it('H9: 未知键 → 400 unknown field(s) 逐字；多未知键按出现序', () => {
    const cfg = makeConfig();
    const one = post(
      cfg,
      JSON.stringify({ category: '交通', amount: '1', currency: 'CNY', x: '1' }),
    );
    assertJsonError(one, 400, 'bad_request', `${POST_PREFIX}unknown field(s): "x"`);

    const two = post(
      cfg,
      '{"category":"交通","amount":"1","currency":"CNY","x":1,"y":2,"z":3}',
    );
    assertJsonError(two, 400, 'bad_request', `${POST_PREFIX}unknown field(s): "x", "y", "z"`);
    assert.equal(cfg.entries.length, 12);
  });

  it('H10: category 门（缺失 / 数字 / 空串）→ 400 逐字', () => {
    const cases = [
      { amount: '1', currency: 'CNY' },
      { category: 123, amount: '1', currency: 'CNY' },
      { category: '', amount: '1', currency: 'CNY' },
      { category: null, amount: '1', currency: 'CNY' },
    ];
    for (const payload of cases) {
      const cfg = makeConfig();
      const res = post(cfg, JSON.stringify(payload));
      assertJsonError(
        res,
        400,
        'bad_request',
        `${POST_PREFIX}category must be a non-empty string`,
      );
      assert.equal(cfg.entries.length, 12);
    }
  });

  it('H11: currency 门（缺失 / 空串 / 非 string）→ 400 逐字', () => {
    const cases = [
      { category: '交通', amount: '1' },
      { category: '交通', amount: '1', currency: '' },
      { category: '交通', amount: '1', currency: 900 },
    ];
    for (const payload of cases) {
      const cfg = makeConfig();
      const res = post(cfg, JSON.stringify(payload));
      assertJsonError(
        res,
        400,
        'bad_request',
        `${POST_PREFIX}currency must be a non-empty string`,
      );
      assert.equal(cfg.entries.length, 12);
    }
  });

  it('H12: note 非 string（数字 / null）→ 400 逐字', () => {
    for (const note of [123, null]) {
      const cfg = makeConfig();
      const res = post(
        cfg,
        JSON.stringify({ category: '交通', amount: '1', currency: 'CNY', note }),
      );
      assertJsonError(
        res,
        400,
        'bad_request',
        `${POST_PREFIX}note must be a string when provided`,
      );
      assert.equal(cfg.entries.length, 12);
    }
  });

  it('H13: amount 门（缺失 / 数字 35.5 / 空串）→ 400 逐字', () => {
    const cases = [
      { category: '交通', currency: 'CNY' },
      { category: '交通', amount: 35.5, currency: 'CNY' },
      { category: '交通', amount: '', currency: 'CNY' },
    ];
    for (const payload of cases) {
      const cfg = makeConfig();
      const res = post(cfg, JSON.stringify(payload));
      assertJsonError(res, 400, 'bad_request', `${POST_PREFIX}amount must be a non-empty string`);
      assert.equal(cfg.entries.length, 12);
    }
  });

  it('H14: 非法金额文本（"abc"、"1.2.3"、""）→ 400 逐字消息', () => {
    const cases = [
      ['abc', 'parseMoney: invalid numeric format in "abc"'],
      ['1.2.3', 'parseMoney: invalid numeric format in "1.2.3"'],
      // D3 #8（先于 #9 parseMoney）：空串命中 amount 字段门（与 H13 一致；见设计稿 Errata E1）
      ['', `${POST_PREFIX}amount must be a non-empty string`],
      ['   ', 'parseMoney: text is empty or whitespace-only'],
    ];
    for (const [amount, message] of cases) {
      const cfg = makeConfig();
      const res = post(
        cfg,
        JSON.stringify({ category: '交通', amount, currency: 'CNY' }),
      );
      assertJsonError(res, 400, 'bad_request', message);
      assert.equal(cfg.entries.length, 12);
    }
  });

  it('H15: 校验顺序（D3 先到先判：413 → JSON → 对象 → 未知键 → category → currency → note → amount → parseMoney）', () => {
    const cfg = makeConfig();
    assertJsonError(
      post(cfg, 'x'.repeat(65537)),
      413,
      'payload_too_large',
      `${POST_PREFIX}body too large (limit 65536 bytes)`,
    );
    assertJsonError(
      post(cfg, '{'),
      400,
      'bad_request',
      `${POST_PREFIX}body must be valid JSON`,
    );
    assertJsonError(
      post(cfg, '[]'),
      400,
      'bad_request',
      `${POST_PREFIX}body must be a JSON object`,
    );
    assertJsonError(
      post(cfg, JSON.stringify({ category: '', amount: '', currency: '', z: 1 })),
      400,
      'bad_request',
      `${POST_PREFIX}unknown field(s): "z"`,
    );
    assertJsonError(
      post(cfg, JSON.stringify({ category: '', amount: 'abc', currency: '' })),
      400,
      'bad_request',
      `${POST_PREFIX}category must be a non-empty string`,
    );
    assertJsonError(
      post(cfg, JSON.stringify({ category: '交通', currency: '', note: 5, amount: 'abc' })),
      400,
      'bad_request',
      `${POST_PREFIX}currency must be a non-empty string`,
    );
    assertJsonError(
      post(cfg, JSON.stringify({ category: '交通', amount: 'abc', currency: 'CNY', note: 5 })),
      400,
      'bad_request',
      `${POST_PREFIX}note must be a string when provided`,
    );
    assertJsonError(
      post(cfg, JSON.stringify({ category: '交通', amount: 'abc', currency: 'CNY' })),
      400,
      'bad_request',
      'parseMoney: invalid numeric format in "abc"',
    );
    assert.equal(cfg.entries.length, 12);
  });

  it('H16: 连续多次 POST → 追加顺序保持、GET 全可见', () => {
    const cfg = makeConfig();
    const adds = [
      { category: '交通', amount: '45.5', currency: 'CNY', note: '打车' },
      { category: '餐饮', amount: '20', currency: 'CNY' },
      { category: '娱乐', amount: '1,000', currency: 'JPY', note: '电影' },
    ];
    for (const add of adds) {
      assert.equal(post(cfg, JSON.stringify(add)).status, 201);
    }
    assert.equal(cfg.entries.length, 15);
    assert.deepEqual(
      cfg.entries.slice(12).map((entry) => [entry.category, entry.amount, entry.currency, entry.note]),
      [
        ['交通', 45.5, 'CNY', '打车'],
        ['餐饮', 20, 'CNY', undefined],
        ['娱乐', 1000, 'JPY', '电影'],
      ],
    );
    const res = get('/api/entries', '', cfg);
    assertJsonSuccess(res, {
      entries: sortLedgerCurrency(cfg.entries, { base: 'CNY', rates: R }),
    });
    const parsed = JSON.parse(res.body);
    assert.equal(parsed.entries.length, 15);
    assert.ok(
      parsed.entries.some(
        (entry) =>
          entry.category === '交通' &&
          entry.amount === 45.5 &&
          entry.currency === 'CNY' &&
          entry.note === '打车',
      ),
    );
    assert.ok(
      parsed.entries.some(
        (entry) => entry.category === '餐饮' && entry.amount === 20 && entry.currency === 'CNY',
      ),
    );
    assert.ok(
      parsed.entries.some(
        (entry) =>
          entry.category === '娱乐' &&
          entry.amount === 1000 &&
          entry.currency === 'JPY' &&
          entry.note === '电影',
      ),
    );
  });

  it('H17: 既有数据零污染对照：未 POST 的同形状 config GET 与 F020 基线逐字节一致', () => {
    const cfg = makeConfig();
    const baselineEntriesBody = `${JSON.stringify({
      entries: sortLedgerCurrency(cfg.entries, { base: 'CNY', rates: R }),
    })}\n`;

    assert.equal(get('/api/entries', '', cfg).body, baselineEntriesBody);
    assert.equal(get('/api/summary', '', cfg).body, BASELINE_SUMMARY_BODY);
    assert.equal(get('/api/meta', '', cfg).body, BASELINE_META_BODY);

    const other = makeConfig();
    assert.equal(
      post(
        other,
        JSON.stringify({ category: '交通', amount: '45.5', currency: 'CNY', note: '打车' }),
      ).status,
      201,
    );

    assert.equal(get('/api/entries', '', cfg).body, baselineEntriesBody);
    assert.equal(get('/api/summary', '', cfg).body, BASELINE_SUMMARY_BODY);
    assert.equal(get('/api/meta', '', cfg).body, BASELINE_META_BODY);
    assert.equal(cfg.entries.length, 12);
    assert.equal(other.entries.length, 13);
  });
});

describe('N — 真 HTTP（listen(0) + fetch）', () => {
  it('N1: happy POST（fetch + JSON body）→ 201；随后 GET 复读一致', async () => {
    const cfg = makeConfig();
    await withServer(cfg, async (base) => {
      const resp = await fetch(`${base}/api/entries`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ category: '交通', amount: '45.5', currency: 'CNY', note: '打车' }),
      });
      assert.equal(resp.status, 201);
      assert.equal(resp.headers.get('content-type'), 'application/json; charset=utf-8');
      assert.equal(resp.headers.get('cache-control'), 'no-store');
      assert.equal(
        await resp.text(),
        '{"entry":{"category":"交通","amount":45.5,"currency":"CNY","note":"打车"}}\n',
      );

      const entriesText = await (await fetch(`${base}/api/entries`)).text();
      assert.equal(entriesText, get('/api/entries', '', cfg).body);
      const parsed = JSON.parse(entriesText);
      assert.equal(parsed.entries.length, 13);
      assert.ok(
        parsed.entries.some(
          (entry) => entry.category === '交通' && entry.amount === 45.5 && entry.note === '打车',
        ),
      );

      const summaryText = await (await fetch(`${base}/api/summary`)).text();
      assert.equal(summaryText, get('/api/summary', '', cfg).body);
    });
  });

  it('N2: > 64 KiB body → 413 payload_too_large（65536 边界允许）', async () => {
    const cfg = makeConfig();
    await withServer(cfg, async (base) => {
      const over = `${'{"category":"交通","amount":"1","currency":"CNY","note":"'}${'x'.repeat(70000)}"}`;
      const tooLarge = await fetch(`${base}/api/entries`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: over,
      });
      assert.equal(tooLarge.status, 413);
      assert.equal(tooLarge.headers.get('content-type'), 'application/json; charset=utf-8');
      assert.equal(
        await tooLarge.text(),
        `{"error":{"message":"${POST_PREFIX}body too large (limit 65536 bytes)","code":"payload_too_large"}}\n`,
      );
      assert.equal(cfg.entries.length, 12);

      const boundary = exactSizeBody(65536);
      assert.equal(Buffer.byteLength(boundary, 'utf8'), 65536);
      const boundaryResp = await fetch(`${base}/api/entries`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: boundary,
      });
      assert.equal(boundaryResp.status, 201);
      const boundaryText = await boundaryResp.text();
      assert.ok(boundaryText.startsWith('{"entry":'));
      assert.equal(cfg.entries.length, 13);
      assert.equal(
        cfg.entries[12].note.length,
        65536 - Buffer.byteLength(EXACT_HEAD, 'utf8') - Buffer.byteLength(EXACT_TAIL, 'utf8'),
      );
    });
  });

  it('N3: 405 矩阵（POST /api/summary → Allow: GET；PUT/DELETE /api/entries → Allow: GET, POST；POST /api/meta → Allow: GET）', async () => {
    await withServer(makeConfig(), async (base) => {
      const cases = [
        ['POST', '/api/summary', 'GET'],
        ['POST', '/api/meta', 'GET'],
        ['POST', '/', 'GET'],
        ['PUT', '/api/entries', 'GET, POST'],
        ['DELETE', '/api/entries', 'GET, POST'],
        ['PATCH', '/api/entries', 'GET, POST'],
      ];
      for (const [method, path, allow] of cases) {
        const resp = await fetch(`${base}${path}`, { method });
        assert.equal(resp.status, 405, `${method} ${path}`);
        assert.equal(resp.headers.get('allow'), allow, `${method} ${path}`);
        assert.equal(
          await resp.text(),
          '{"error":{"message":"method not allowed","code":"method_not_allowed"}}\n',
        );
      }
    });
  });

  it('N4: POST /nope → 404（未知路径方法无关）', async () => {
    await withServer(makeConfig(), async (base) => {
      for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
        const resp = await fetch(`${base}/nope`, { method });
        assert.equal(resp.status, 404, `${method} /nope`);
        assert.equal(
          await resp.text(),
          '{"error":{"message":"not found","code":"not_found"}}\n',
        );
      }
    });
  });

  it('N5: 畸形 body fuzz ≥ 10 组 → 4xx、合法 JSON 响应、进程存活', async () => {
    const cfg = makeConfig();
    const fuzzBodies = [
      '{',
      '',
      '[]',
      'null',
      '"x"',
      '123',
      'tru',
      `{"category":"${'x'.repeat(70000)}","amount":"1","currency":"CNY"}`,
      `${'['.repeat(5000)}${']'.repeat(5000)}`,
      `${'{"a":'.repeat(2000)}1${'}'.repeat(2000)}`,
      Buffer.from([0xff, 0xfe, 0x00, 0x01, 0x02, 0x80]),
      '\u0000\u0001\u0002{"category":"交通"}',
      '\uFEFF{"category":"交通","amount":"1","currency":"CNY"}',
      '{"category":"交通","amount":"1","currency":"CNY","unknown":1}',
    ];
    assert.ok(fuzzBodies.length >= 10);
    await withServer(cfg, async (base) => {
      for (const body of fuzzBodies) {
        const resp = await fetch(`${base}/api/entries`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
        });
        assert.ok(resp.status >= 400 && resp.status < 500, `status=${resp.status}`);
        assert.equal(resp.headers.get('content-type'), 'application/json; charset=utf-8');
        const text = await resp.text();
        assert.ok(text.endsWith('\n'));
        const parsed = JSON.parse(text);
        assert.equal(typeof parsed.error.message, 'string');
        assert.equal(typeof parsed.error.code, 'string');
      }
      const alive = await fetch(`${base}/api/meta`);
      assert.equal(alive.status, 200);
      assert.equal(await alive.text(), BASELINE_META_BODY);
      assert.equal(cfg.entries.length, 12);
    });
  });

  it('N6: Content-Type: text/plain 发合法 JSON body → 201（不强校验头）', async () => {
    const cfg = makeConfig();
    await withServer(cfg, async (base) => {
      const resp = await fetch(`${base}/api/entries`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: JSON.stringify({ category: '交通', amount: '45.5', currency: 'CNY', note: '打车' }),
      });
      assert.equal(resp.status, 201);
      assert.equal(
        await resp.text(),
        '{"entry":{"category":"交通","amount":45.5,"currency":"CNY","note":"打车"}}\n',
      );
      assert.equal(cfg.entries.length, 13);
    });
  });
});

describe('S — 静态与守卫（新增）', () => {
  it('S1: GET /money.js → 200 text/javascript; charset=utf-8，与磁盘 src/money.js byte-equal', async () => {
    const disk = readFileSync(new URL('../src/money.js', import.meta.url));
    const res = get('/money.js');
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(Buffer.compare(Buffer.from(res.body, 'utf8'), disk), 0);

    await withServer(makeConfig(), async (base) => {
      const resp = await fetch(`${base}/money.js`);
      assert.equal(resp.status, 200);
      assert.equal(resp.headers.get('content-type'), 'text/javascript; charset=utf-8');
      assert.equal(resp.headers.get('cache-control'), 'no-store');
      const fetched = Buffer.from(await resp.arrayBuffer());
      assert.equal(Buffer.compare(fetched, disk), 0);
    });
  });

  it('S2: src/money.js 源码无 node: 导入（浏览器可加载性守卫）', () => {
    const source = readFileSync(new URL('../src/money.js', import.meta.url), 'utf8');
    assert.ok(!source.includes('node:'));
    assert.ok(!/^\s*import\s/m.test(source));
    assert.ok(!/\brequire\s*\(/.test(source));
  });

  it('S3: 静态白名单外路径仍 404（/ledger.js、/money.js.map 等）', () => {
    for (const path of ['/ledger.js', '/money.js.map', '/src/money.js', '/public/money.js', '/money']) {
      const res = get(path);
      assertJsonError(res, 404, 'not_found', 'not found');
      assert.equal(res.body, '{"error":{"message":"not found","code":"not_found"}}\n');
    }
  });

  it('S4: 页面 HTML 含表单挂载标记与 <datalist> 引用', () => {
    const res = get('/');
    assert.equal(res.status, 200);
    const html = res.body;
    const markers = [
      'id="add-entry-card"',
      'id="add-entry-title"',
      'id="add-form"',
      'id="add-category"',
      'id="add-amount"',
      'id="add-currency"',
      'id="add-note"',
      'id="add-submit"',
      'id="add-status"',
      'id="err-category"',
      'id="err-amount"',
      'id="err-currency"',
      'id="err-note"',
      'list="add-category-list"',
      'list="add-currency-list"',
      '<datalist id="add-category-list"></datalist>',
      '<datalist id="add-currency-list"></datalist>',
    ];
    for (const marker of markers) {
      assert.ok(html.includes(marker), `HTML 缺少 ${marker}`);
    }
    assert.ok(html.includes('新增账目'));
    assert.ok(html.includes('仅保存在当前服务进程内'));
  });
});
