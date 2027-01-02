import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { handle, createLedgerWebServer } from '../src/ledger-web.js';
import {
  parseLedgerCurrencyCsv,
  summarizeLedgerCurrency,
  sortLedgerCurrency,
} from '../src/ledger-currency.js';
import { filterLedger } from '../src/ledger-filter.js';

// F022 契约向量（docs/features/F022-web-panel-edit-delete.md @ 8b4a354b）：
// HP1–HP17（PATCH handler 直测）/ HD1–HD6（DELETE handler 直测）/
// HI1–HI7（index opt-in 与零破坏）/ N1–N6（真 HTTP listen(0) + fetch）/
// S1–S3（静态与守卫）/ B 支撑（前端静态守卫）。
// BF1–BF3（app.js + 真实 HTTP，最小 DOM shim：409 重对齐重试 / 404 退出编辑 / 极小金额预填）。
// 唯一对表基准 = doc 测试设计向量清单；夹具 = F021 示例数据 + R rates，base=CNY。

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
const PATCH_PREFIX = 'PATCH /api/entries: ';
const DELETE_PREFIX = 'DELETE /api/entries: ';

const BASELINE_SUMMARY_BODY =
  '{"byCategory":{"交通":145.04000000000002,"娱乐":191.928,"工资":30000,"餐饮":140.3},"total":30477.268,"byCurrency":{"CNY":{"amount":12110.5,"baseAmount":12110.5},"JPY":{"amount":4500,"baseAmount":225},"USD":{"amount":2519.6899999999996,"baseAmount":18141.768}}}\n';
const BASELINE_META_BODY =
  '{"base":"CNY","entryCount":12,"categories":["交通","娱乐","工资","餐饮"],"currencies":["CNY","JPY","USD"]}\n';

function makeConfig() {
  return { entries: parseLedgerCurrencyCsv(SAMPLE_CSV), base: 'CNY', rates: R };
}

function patch(cfg, id, body) {
  return handle('PATCH', `/api/entries/${id}`, '', cfg, body);
}

function del(cfg, id, body) {
  return handle('DELETE', `/api/entries/${id}`, '', cfg, body);
}

function get(path, query = '', cfg = makeConfig()) {
  return handle('GET', path, query, cfg);
}

function snapshot(cfg) {
  return structuredClone(cfg.entries);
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

function expectedIndexedEntries(entries, options = { base: 'CNY', rates: R }) {
  return sortLedgerCurrency(entries, options).map((entry) => ({
    index: entries.indexOf(entry),
    ...entry,
  }));
}

// ===== HP 系列 — PATCH handler 直测 =====

describe('HP — handler 直测 PATCH /api/entries/:id', () => {
  it('HP1: happy 全字段（含 note）→ 200 精确响应体 + 原地替换 + 其余条目零变化', () => {
    const cfg = makeConfig();
    const before = snapshot(cfg);
    const ref = cfg.entries[0];
    const res = patch(
      cfg,
      0,
      JSON.stringify({ category: '交通', amount: '45.5', currency: 'USD', note: '打车' }),
    );
    assertJsonSuccess(res, {
      entry: { category: '交通', amount: 45.5, currency: 'USD', note: '打车' },
    });
    assert.equal(
      res.body,
      '{"entry":{"category":"交通","amount":45.5,"currency":"USD","note":"打车"}}\n',
    );
    assert.equal(cfg.entries.length, 12);
    assert.equal(cfg.entries[0], ref, '原地替换：对象引用不变');
    assert.deepEqual(cfg.entries[0], {
      category: '交通',
      amount: 45.5,
      currency: 'USD',
      note: '打车',
    });
    assert.deepEqual(Object.keys(cfg.entries[0]), ['category', 'amount', 'currency', 'note']);
    assert.deepEqual(cfg.entries.slice(1), before.slice(1), '其余条目零变化');
  });

  it('HP2: 部分更新（仅 amount）→ 其余字段含 note 保留', () => {
    const cfg = makeConfig();
    cfg.entries[0].note = '打车';
    const res = patch(cfg, 0, JSON.stringify({ amount: '55' }));
    assertJsonSuccess(res, {
      entry: { category: '餐饮', amount: 55, currency: 'CNY', note: '打车' },
    });
    assert.deepEqual(Object.keys(cfg.entries[0]), ['category', 'amount', 'currency', 'note']);
    assert.equal(cfg.entries[0].amount, 55);
    assert.equal(cfg.entries[0].note, '打车');
  });

  it('HP3: note 空串 → note 键删除，响应条目恰 3 键', () => {
    const cfg = makeConfig();
    cfg.entries[0].note = '打车';
    const res = patch(cfg, 0, JSON.stringify({ note: '' }));
    assertJsonSuccess(res, {
      entry: { category: '餐饮', amount: 35.5, currency: 'CNY' },
    });
    assert.equal(res.body, '{"entry":{"category":"餐饮","amount":35.5,"currency":"CNY"}}\n');
    assert.equal(Object.hasOwn(cfg.entries[0], 'note'), false);
    assert.deepEqual(Object.keys(cfg.entries[0]), ['category', 'amount', 'currency']);
  });

  it('HP4: note 省略 → 既有 note 保留', () => {
    const cfg = makeConfig();
    cfg.entries[0].note = '午餐';
    const res = patch(cfg, 0, JSON.stringify({ category: '交通' }));
    assertJsonSuccess(res, {
      entry: { category: '交通', amount: 35.5, currency: 'CNY', note: '午餐' },
    });
    assert.equal(cfg.entries[0].category, '交通');
    assert.equal(cfg.entries[0].note, '午餐');
  });

  it('HP5: 无 note 条目补 note → 4 键', () => {
    const cfg = makeConfig();
    assert.equal(Object.hasOwn(cfg.entries[0], 'note'), false);
    const res = patch(cfg, 0, JSON.stringify({ note: '早餐' }));
    assertJsonSuccess(res, {
      entry: { category: '餐饮', amount: 35.5, currency: 'CNY', note: '早餐' },
    });
    assert.deepEqual(Object.keys(cfg.entries[0]), ['category', 'amount', 'currency', 'note']);
  });

  it('HP6: 金额文本全语义（千分位 / 币种符号 / 括号负）→ 存储数正确', () => {
    const cases = [
      ['1,234.56', 1234.56],
      ['¥35', 35],
      ['(5)', -5],
    ];
    for (const [text, expected] of cases) {
      const cfg = makeConfig();
      const res = patch(cfg, 0, JSON.stringify({ amount: text }));
      assertJsonSuccess(res, {
        entry: { category: '餐饮', amount: expected, currency: 'CNY' },
      });
      assert.equal(cfg.entries[0].amount, expected);
    }
  });

  it('HP7: 未知键 → 400 unknown field(s) 逐字；多未知键按出现序', () => {
    const cfg = makeConfig();
    const before = snapshot(cfg);
    assertJsonError(
      patch(cfg, 0, JSON.stringify({ x: 1 })),
      400,
      'bad_request',
      `${PATCH_PREFIX}unknown field(s): "x"`,
    );
    assertJsonError(
      patch(cfg, 0, '{"category":"交通","x":1,"y":2,"z":3}'),
      400,
      'bad_request',
      `${PATCH_PREFIX}unknown field(s): "x", "y", "z"`,
    );
    assert.deepEqual(cfg.entries, before);
  });

  it('HP8: 字段门逐字（category / currency / note / amount 各门，PATCH 前缀）', () => {
    const cases = [
      [{ category: '' }, 'category must be a non-empty string'],
      [{ category: 123 }, 'category must be a non-empty string'],
      [{ category: null }, 'category must be a non-empty string'],
      [{ currency: '' }, 'currency must be a non-empty string'],
      [{ currency: 900 }, 'currency must be a non-empty string'],
      [{ currency: null }, 'currency must be a non-empty string'],
      [{ note: 123 }, 'note must be a string when provided'],
      [{ note: null }, 'note must be a string when provided'],
      [{ note: true }, 'note must be a string when provided'],
      [{ amount: '' }, 'amount must be a non-empty string'],
      [{ amount: 35.5 }, 'amount must be a non-empty string'],
      [{ amount: null }, 'amount must be a non-empty string'],
    ];
    for (const [payload, message] of cases) {
      const cfg = makeConfig();
      const before = snapshot(cfg);
      const res = patch(cfg, 0, JSON.stringify(payload));
      assertJsonError(res, 400, 'bad_request', `${PATCH_PREFIX}${message}`);
      assert.deepEqual(cfg.entries, before);
    }
  });

  it('HP9: parseMoney 非法（"abc" / "1.2.3" / "   "）→ 400 库逐字（无前缀）', () => {
    const cases = [
      ['abc', 'parseMoney: invalid numeric format in "abc"'],
      ['1.2.3', 'parseMoney: invalid numeric format in "1.2.3"'],
      ['   ', 'parseMoney: text is empty or whitespace-only'],
    ];
    for (const [amount, message] of cases) {
      const cfg = makeConfig();
      const before = snapshot(cfg);
      const res = patch(cfg, 0, JSON.stringify({ amount }));
      assertJsonError(res, 400, 'bad_request', message);
      assert.deepEqual(cfg.entries, before);
    }
  });

  it('HP10: 校验顺序（坏 category + 坏 amount → 先 category；坏 expect + 坏 category → 先 expect 键门）', () => {
    const cfg = makeConfig();
    assertJsonError(
      patch(cfg, 0, JSON.stringify({ category: '', amount: 'abc' })),
      400,
      'bad_request',
      `${PATCH_PREFIX}category must be a non-empty string`,
    );
    assertJsonError(
      patch(cfg, 0, JSON.stringify({ expect: { amount: 'x' }, category: '' })),
      400,
      'bad_request',
      `${PATCH_PREFIX}expect.amount must be a number`,
    );
    assertJsonError(
      patch(cfg, 0, JSON.stringify({ expect: { amount: 999 }, category: '' })),
      400,
      'bad_request',
      `${PATCH_PREFIX}category must be a non-empty string`,
    );
    assertJsonError(
      patch(cfg, 0, JSON.stringify({ x: 1, category: '' })),
      400,
      'bad_request',
      `${PATCH_PREFIX}unknown field(s): "x"`,
    );
    assertJsonError(
      patch(cfg, 0, JSON.stringify({ x: 1, expect: 5 })),
      400,
      'bad_request',
      `${PATCH_PREFIX}unknown field(s): "x"`,
    );
  });

  it('HP11: id 门（"abc" / "1.5" / "-1" / "1e2"）→ 400 逐字；前导零允许', () => {
    for (const id of ['abc', '1.5', '-1', '1e2']) {
      const cfg = makeConfig();
      const before = snapshot(cfg);
      const res = patch(cfg, id, JSON.stringify({ amount: '1' }));
      assertJsonError(
        res,
        400,
        'bad_request',
        `${PATCH_PREFIX}entry id must be a non-negative integer`,
      );
      assert.deepEqual(cfg.entries, before);
    }
    const cfg = makeConfig();
    const res = patch(cfg, '00', JSON.stringify({ amount: '20' }));
    assertJsonSuccess(res, {
      entry: { category: '餐饮', amount: 20, currency: 'CNY' },
    });
    assert.equal(cfg.entries[0].amount, 20);
  });

  it('HP12: id 越界 / 非安全整数大数 → 404 entry not found（先于 body 校验）', () => {
    for (const id of ['12', '999', '9007199254740993', '999999999999999999999999']) {
      const cfg = makeConfig();
      const before = snapshot(cfg);
      const res = patch(cfg, id, JSON.stringify({ amount: '1' }));
      assertJsonError(res, 404, 'not_found', 'entry not found');
      assert.deepEqual(cfg.entries, before);
    }
    const cfg = makeConfig();
    assertJsonError(patch(cfg, '12', '{'), 404, 'not_found', 'entry not found');
  });

  it('HP13: expect 全键匹配 → 200 应用；缺 note 视为 "" 匹配', () => {
    const cfg = makeConfig();
    cfg.entries[0].note = '午餐';
    const res = patch(
      cfg,
      0,
      JSON.stringify({
        amount: '40',
        expect: { category: '餐饮', amount: 35.5, currency: 'CNY', note: '午餐' },
      }),
    );
    assertJsonSuccess(res, {
      entry: { category: '餐饮', amount: 40, currency: 'CNY', note: '午餐' },
    });

    const subset = patch(cfg, 0, JSON.stringify({ note: '晚餐', expect: { amount: 40 } }));
    assertJsonSuccess(subset, {
      entry: { category: '餐饮', amount: 40, currency: 'CNY', note: '晚餐' },
    });

    const cfg2 = makeConfig();
    const absentNote = patch(
      cfg2,
      1,
      JSON.stringify({ amount: '15', expect: { note: '' } }),
    );
    assertJsonSuccess(absentNote, {
      entry: { category: '交通', amount: 15, currency: 'CNY' },
    });
  });

  it('HP14: expect 单键不匹配（amount 差 0.01 等）→ 409 entry changed since last read，条目零变化', () => {
    const cfg = makeConfig();
    cfg.entries[0].note = '午餐';
    const before = snapshot(cfg);
    const mismatches = [
      { amount: 35.51 },
      { category: '交通' },
      { currency: 'USD' },
      { note: '晚餐' },
      { amount: 35.5, category: '交通' },
    ];
    for (const expect of mismatches) {
      const res = patch(cfg, 0, JSON.stringify({ amount: '40', expect }));
      assertJsonError(res, 409, 'conflict', 'entry changed since last read');
      assert.deepEqual(cfg.entries, before);
    }
  });

  it('HP15: expect 键门逐字（非 object / 未知键 / amount 非 number / category / currency / note）', () => {
    const nonObjects = [null, [], 'x', 1, true];
    for (const expect of nonObjects) {
      const cfg = makeConfig();
      assertJsonError(
        patch(cfg, 0, JSON.stringify({ expect })),
        400,
        'bad_request',
        `${PATCH_PREFIX}expect must be an object when provided`,
      );
    }
    const cases = [
      [{ expect: { x: 1 } }, 'unknown field(s) in expect: "x"'],
      [{ expect: { x: 1, y: 2 } }, 'unknown field(s) in expect: "x", "y"'],
      [{ expect: { amount: '35.5' } }, 'expect.amount must be a number'],
      [{ expect: { amount: null } }, 'expect.amount must be a number'],
      [{ expect: { category: '' } }, 'expect.category must be a non-empty string'],
      [{ expect: { category: 5 } }, 'expect.category must be a non-empty string'],
      [{ expect: { currency: '' } }, 'expect.currency must be a non-empty string'],
      [{ expect: { currency: 5 } }, 'expect.currency must be a non-empty string'],
      [{ expect: { note: 5 } }, 'expect.note must be a string'],
      [{ expect: { note: null } }, 'expect.note must be a string'],
    ];
    for (const [payload, message] of cases) {
      const cfg = makeConfig();
      const before = snapshot(cfg);
      const res = patch(cfg, 0, JSON.stringify(payload));
      assertJsonError(res, 400, 'bad_request', `${PATCH_PREFIX}${message}`);
      assert.deepEqual(cfg.entries, before);
    }
    const cfg = makeConfig();
    assertJsonError(
      patch(cfg, 0, '{"expect":{"amount":1e999}}'),
      400,
      'bad_request',
      `${PATCH_PREFIX}expect.amount must be a number`,
    );
  });

  it('HP16: 空 body / 非法 JSON → 400 body must be valid JSON；非普通对象 → body must be a JSON object', () => {
    for (const body of [undefined, '', '   ', '{']) {
      const cfg = makeConfig();
      assertJsonError(
        patch(cfg, 0, body),
        400,
        'bad_request',
        `${PATCH_PREFIX}body must be valid JSON`,
      );
    }
    for (const body of ['[]', '"x"', 'null', '42', 'true']) {
      const cfg = makeConfig();
      assertJsonError(
        patch(cfg, 0, body),
        400,
        'bad_request',
        `${PATCH_PREFIX}body must be a JSON object`,
      );
    }
  });

  it('HP17: POST 新增后按 length-1 PATCH → 成功（新增条目 canonical index 钉定）', () => {
    const cfg = makeConfig();
    const added = handle(
      'POST',
      '/api/entries',
      '',
      cfg,
      JSON.stringify({ category: '交通', amount: '45.5', currency: 'CNY', note: '打车' }),
    );
    assert.equal(added.status, 201);
    assert.equal(cfg.entries.length, 13);
    const res = patch(cfg, 12, JSON.stringify({ amount: '55', note: '' }));
    assertJsonSuccess(res, {
      entry: { category: '交通', amount: 55, currency: 'CNY' },
    });
    assert.equal(cfg.entries.length, 13);
    assert.equal(cfg.entries[12].amount, 55);
    assert.equal(Object.hasOwn(cfg.entries[12], 'note'), false);
  });
});

// ===== HD 系列 — DELETE handler 直测 =====

describe('HD — handler 直测 DELETE /api/entries/:id', () => {
  it('HD1: happy 无 expect → 200 removed + length-1 + 后续条目前移（原末位 = length-1）', () => {
    const cfg = makeConfig();
    const before = snapshot(cfg);
    const removedRef = cfg.entries[1];
    const res = del(cfg, 1);
    assertJsonSuccess(res, { removed: { category: '交通', amount: 12, currency: 'CNY' } });
    assert.equal(
      res.body,
      '{"removed":{"category":"交通","amount":12,"currency":"CNY"}}\n',
    );
    assert.equal(cfg.entries.length, 11);
    assert.equal(cfg.entries.indexOf(removedRef), -1, '被删条目不在数组中');
    assert.deepEqual(cfg.entries[0], before[0]);
    assert.deepEqual(cfg.entries[1], before[2], '后续条目前移');
    assert.deepEqual(cfg.entries[10], before[11], '原末位现在 index=length-1');

    const cfgNote = makeConfig();
    cfgNote.entries[0].note = '午餐';
    const resNote = del(cfgNote, 0);
    assertJsonSuccess(resNote, {
      removed: { category: '餐饮', amount: 35.5, currency: 'CNY', note: '午餐' },
    });
  });

  it('HD2: expect 匹配 → 200；expect 不匹配 → 409、条目仍在', () => {
    const cfg = makeConfig();
    cfg.entries[0].note = '午餐';
    const match = del(
      cfg,
      0,
      JSON.stringify({
        expect: { category: '餐饮', amount: 35.5, currency: 'CNY', note: '午餐' },
      }),
    );
    assertJsonSuccess(match, {
      removed: { category: '餐饮', amount: 35.5, currency: 'CNY', note: '午餐' },
    });
    assert.equal(cfg.entries.length, 11);

    const cfg2 = makeConfig();
    const before = snapshot(cfg2);
    for (const expect of [{ amount: 35.51 }, { category: '交通' }, { note: 'x' }]) {
      const res = del(cfg2, 0, JSON.stringify({ expect }));
      assertJsonError(res, 409, 'conflict', 'entry changed since last read');
      assert.deepEqual(cfg2.entries, before);
    }

    const cfg3 = makeConfig();
    const absentNote = del(cfg3, 1, JSON.stringify({ expect: { note: '' } }));
    assertJsonSuccess(absentNote, { removed: { category: '交通', amount: 12, currency: 'CNY' } });
  });

  it('HD3: id 门 / 越界 → 400 / 404 逐字（DELETE 前缀）', () => {
    for (const id of ['abc', '1.5', '-1', '1e2']) {
      const cfg = makeConfig();
      const res = del(cfg, id);
      assertJsonError(
        res,
        400,
        'bad_request',
        `${DELETE_PREFIX}entry id must be a non-negative integer`,
      );
    }
    for (const id of ['12', '999', '9007199254740993', '999999999999999999999999']) {
      const cfg = makeConfig();
      const before = snapshot(cfg);
      const res = del(cfg, id);
      assertJsonError(res, 404, 'not_found', 'entry not found');
      assert.deepEqual(cfg.entries, before);
    }
  });

  it('HD4: 非法 JSON body / 非对象 / 未知键 / expect 键门 → 400 逐字', () => {
    const invalidJson = ['{', '   '];
    for (const body of invalidJson) {
      const cfg = makeConfig();
      assertJsonError(
        del(cfg, 0, body),
        400,
        'bad_request',
        `${DELETE_PREFIX}body must be valid JSON`,
      );
    }
    for (const body of ['[]', 'null', '"x"', '42', 'true']) {
      const cfg = makeConfig();
      assertJsonError(
        del(cfg, 0, body),
        400,
        'bad_request',
        `${DELETE_PREFIX}body must be a JSON object`,
      );
    }
    const cases = [
      ['{"x":1}', 'unknown field(s): "x"'],
      ['{"x":1,"y":2}', 'unknown field(s): "x", "y"'],
      ['{"expect":5}', 'expect must be an object when provided'],
      ['{"expect":null}', 'expect must be an object when provided'],
      ['{"expect":[]}', 'expect must be an object when provided'],
      ['{"expect":{"x":1}}', 'unknown field(s) in expect: "x"'],
      ['{"expect":{"amount":"1"}}', 'expect.amount must be a number'],
      ['{"expect":{"category":""}}', 'expect.category must be a non-empty string'],
      ['{"expect":{"currency":""}}', 'expect.currency must be a non-empty string'],
      ['{"expect":{"note":1}}', 'expect.note must be a string'],
    ];
    for (const [body, message] of cases) {
      const cfg = makeConfig();
      const before = snapshot(cfg);
      const res = del(cfg, 0, body);
      assertJsonError(res, 400, 'bad_request', `${DELETE_PREFIX}${message}`);
      assert.deepEqual(cfg.entries, before);
    }
  });

  it('HD5: 空 body（undefined / ""）→ 200（无守卫）；{} 亦无守卫', () => {
    for (const body of [undefined, '', '{}']) {
      const cfg = makeConfig();
      const res = del(cfg, 0, body);
      assertJsonSuccess(res, { removed: { category: '餐饮', amount: 35.5, currency: 'CNY' } });
      assert.equal(cfg.entries.length, 11);
    }
  });

  it('HD6: 删首 / 中 / 末 + 其后 POST → 组合索引确定性（?index=1 核对）', () => {
    const cfg = makeConfig();
    assert.equal(del(cfg, 0).status, 200);
    assert.equal(cfg.entries.length, 11);
    assert.equal(del(cfg, 5).status, 200);
    assert.equal(cfg.entries.length, 10);
    assert.equal(del(cfg, 9).status, 200);
    assert.equal(cfg.entries.length, 9);
    const posted = handle(
      'POST',
      '/api/entries',
      '',
      cfg,
      JSON.stringify({ category: '医疗', amount: '9.9', currency: 'CNY', note: '药' }),
    );
    assert.equal(posted.status, 201);
    assert.equal(cfg.entries.length, 10);

    const res = get('/api/entries', 'index=1', cfg);
    assertJsonSuccess(res, { entries: expectedIndexedEntries(cfg.entries) });
    const parsed = JSON.parse(res.body);
    assert.equal(parsed.entries.length, 10);
    assert.ok(parsed.entries.every((entry) => entry.index >= 0 && entry.index <= 9));
    const postedEntry = parsed.entries.find((entry) => entry.category === '医疗');
    assert.equal(postedEntry.index, 9, '新增条目 canonical index = length-1');
    const usdEntry = parsed.entries.find(
      (entry) => entry.category === '餐饮' && entry.amount === 6.5 && entry.currency === 'USD',
    );
    assert.equal(usdEntry.index, 1, '原 index 2 前移到 1');
    assertJsonSuccess(get('/api/meta', '', cfg), {
      base: 'CNY',
      entryCount: 10,
      categories: ['交通', '医疗', '娱乐', '工资', '餐饮'],
      currencies: ['CNY', 'JPY', 'USD'],
    });
  });
});

// ===== HI 系列 — index opt-in 与零破坏 =====

describe('HI — GET /api/entries?index=1 与零破坏', () => {
  it('HI1: ?index=1 → 每条目首键 index = canonical 下标（排序视图顺序不变、零变异）', () => {
    const cfg = makeConfig();
    const sorted = sortLedgerCurrency(cfg.entries, { base: 'CNY', rates: R });
    const baseline = get('/api/entries', '', cfg);
    const res = get('/api/entries', 'index=1', cfg);
    assertJsonSuccess(res, { entries: expectedIndexedEntries(cfg.entries) });
    const parsed = JSON.parse(res.body);
    assert.deepEqual(
      parsed.entries.map((entry) => Object.keys(entry)[0]),
      parsed.entries.map(() => 'index'),
      'index 为首键',
    );
    const baselineEntries = JSON.parse(baseline.body).entries;
    assert.deepEqual(
      parsed.entries.map(({ index, ...rest }) => rest),
      baselineEntries,
      '排序视图顺序与缺省一致',
    );
    parsed.entries.forEach((entry, i) => {
      assert.equal(entry.index, cfg.entries.indexOf(sorted[i]));
    });
    assert.equal(parsed.entries[0].index, 1, '缺省 asc 首项 canonical index=1');
    assert.deepEqual(Object.keys(parsed.entries[0]), [
      'index',
      'category',
      'amount',
      'currency',
    ]);
    assert.ok(
      cfg.entries.every((entry) => !Object.hasOwn(entry, 'index')),
      'GET 路径零变异：存储条目不附加 index',
    );
  });

  it('HI2: 缺省 GET 输出与 F021 基线逐字节一致（零破坏门）', () => {
    const cfg = makeConfig();
    const entriesBody = `${JSON.stringify({
      entries: sortLedgerCurrency(cfg.entries, { base: 'CNY', rates: R }),
    })}\n`;
    const res = get('/api/entries', '', cfg);
    assert.equal(res.status, 200);
    assert.equal(res.body, entriesBody);
    assert.ok(!res.body.includes('"index"'), '缺省 GET 不得泄漏 index 键');
    const desc = get('/api/entries', 'sort=desc', cfg);
    assert.equal(
      desc.body,
      `${JSON.stringify({
        entries: sortLedgerCurrency(cfg.entries, { base: 'CNY', rates: R, sort: 'desc' }),
      })}\n`,
    );
    assert.equal(get('/api/summary', '', cfg).body, BASELINE_SUMMARY_BODY);
    assert.equal(get('/api/meta', '', cfg).body, BASELINE_META_BODY);
    assertJsonSuccess(get('/api/summary', '', cfg), JSON.parse(BASELINE_SUMMARY_BODY));
  });

  it('HI3: ?index=1&category=餐饮 → 过滤子集携带正确 canonical index', () => {
    const cfg = makeConfig();
    const filtered = filterLedger(cfg.entries, { category: '餐饮' });
    const expected = sortLedgerCurrency(filtered, { base: 'CNY', rates: R }).map((entry) => ({
      index: cfg.entries.indexOf(entry),
      ...entry,
    }));
    const res = get('/api/entries', `index=1&category=${encodeURIComponent('餐饮')}`, cfg);
    assertJsonSuccess(res, { entries: expected });
    const parsed = JSON.parse(res.body);
    assert.deepEqual(
      parsed.entries.map((entry) => entry.index),
      [10, 0, 6, 2],
    );
  });

  it('HI4: ?index=（空值）→ 缺省行为（非空才启用）', () => {
    const cfg = makeConfig();
    const baseline = get('/api/entries', '', cfg).body;
    assert.equal(get('/api/entries', 'index=', cfg).body, baseline);
    assert.equal(get('/api/entries', 'index', cfg).body, baseline);
    const filtered = get('/api/entries', `category=${encodeURIComponent('餐饮')}&index=`, cfg).body;
    assert.ok(!filtered.includes('"index"'));
  });

  it('HI5: PATCH 后 ?index=1 反映新值、index 不变', () => {
    const cfg = makeConfig();
    assert.equal(patch(cfg, 0, JSON.stringify({ amount: '50', category: '交通' })).status, 200);
    const res = get('/api/entries', 'index=1', cfg);
    assertJsonSuccess(res, { entries: expectedIndexedEntries(cfg.entries) });
    const parsed = JSON.parse(res.body);
    const updated = parsed.entries.find((entry) => entry.amount === 50);
    assert.equal(updated.index, 0, 'PATCH 后 canonical index 不变');
    assert.equal(updated.category, '交通');
    assert.ok(
      cfg.entries.every((entry) => !Object.hasOwn(entry, 'index')),
      '存储条目零污染',
    );
  });

  it('HI6: DELETE 后 ?index=1 重新编号', () => {
    const cfg = makeConfig();
    assert.equal(del(cfg, 0).status, 200);
    const res = get('/api/entries', 'index=1', cfg);
    assertJsonSuccess(res, { entries: expectedIndexedEntries(cfg.entries) });
    const parsed = JSON.parse(res.body);
    assert.equal(parsed.entries.length, 11);
    const usdEntry = parsed.entries.find(
      (entry) => entry.category === '餐饮' && entry.amount === 6.5 && entry.currency === 'USD',
    );
    assert.equal(usdEntry.index, 1);
    assert.equal(Math.max(...parsed.entries.map((entry) => entry.index)), 10);
  });

  it('HI7: ?index=1&sort=desc → 降序视图 + 正确 canonical index', () => {
    const cfg = makeConfig();
    const expected = sortLedgerCurrency(cfg.entries, {
      base: 'CNY',
      rates: R,
      sort: 'desc',
    }).map((entry) => ({ index: cfg.entries.indexOf(entry), ...entry }));
    const res = get('/api/entries', 'index=1&sort=desc', cfg);
    assertJsonSuccess(res, { entries: expected });
    const parsed = JSON.parse(res.body);
    assert.equal(parsed.entries[0].index, 8, '最大额 2500 USD canonical index=8');
    const descBaseline = JSON.parse(get('/api/entries', 'sort=desc', cfg).body).entries;
    assert.deepEqual(
      parsed.entries.map(({ index, ...rest }) => rest),
      descBaseline,
    );
  });
});

// ===== N 系列 — 真 HTTP（listen(0) + fetch） =====

describe('N — 真 HTTP PATCH / DELETE', () => {
  it('N1: PATCH / DELETE happy（fetch + JSON body）→ 200；GET 复读一致', async () => {
    const cfg = makeConfig();
    await withServer(cfg, async (base) => {
      const patchResp = await fetch(`${base}/api/entries/0`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          category: '交通',
          amount: '45.5',
          currency: 'CNY',
          note: '打车',
        }),
      });
      assert.equal(patchResp.status, 200);
      assert.equal(patchResp.headers.get('content-type'), 'application/json; charset=utf-8');
      assert.equal(patchResp.headers.get('cache-control'), 'no-store');
      assert.equal(
        await patchResp.text(),
        '{"entry":{"category":"交通","amount":45.5,"currency":"CNY","note":"打车"}}\n',
      );
      const entriesText = await (await fetch(`${base}/api/entries?index=1`)).text();
      assert.equal(entriesText, get('/api/entries', 'index=1', cfg).body);
      const parsedEntries = JSON.parse(entriesText).entries;
      const edited = parsedEntries.find((entry) => entry.index === 0);
      assert.equal(edited.category, '交通');
      assert.equal(edited.amount, 45.5);
      assert.equal(edited.note, '打车');

      const deleteResp = await fetch(`${base}/api/entries/2`, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expect: { category: '餐饮', amount: 6.5, currency: 'USD', note: '' },
        }),
      });
      assert.equal(deleteResp.status, 200);
      assert.equal(
        await deleteResp.text(),
        '{"removed":{"category":"餐饮","amount":6.5,"currency":"USD"}}\n',
      );
      assert.equal(cfg.entries.length, 11);
      assert.equal(
        await (await fetch(`${base}/api/meta`)).text(),
        get('/api/meta', '', cfg).body,
      );
      assert.equal(
        await (await fetch(`${base}/api/entries?index=1`)).text(),
        get('/api/entries', 'index=1', cfg).body,
      );
    });
  });

  it('N2: > 64 KiB PATCH / DELETE body → 413 payload_too_large（65536 边界允许）', async () => {
    const cfg = makeConfig();
    await withServer(cfg, async (base) => {
      const overPatch = JSON.stringify({ note: 'x'.repeat(70000) });
      const tooLargePatch = await fetch(`${base}/api/entries/0`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: overPatch,
      });
      assert.equal(tooLargePatch.status, 413);
      assert.equal(tooLargePatch.headers.get('content-type'), 'application/json; charset=utf-8');
      assert.equal(
        await tooLargePatch.text(),
        `{"error":{"message":"${PATCH_PREFIX}body too large (limit 65536 bytes)","code":"payload_too_large"}}\n`,
      );
      assert.equal(cfg.entries.length, 12);
      assert.equal(cfg.entries[0].category, '餐饮');

      const overDelete = JSON.stringify({ expect: { note: 'x'.repeat(70000) } });
      const tooLargeDelete = await fetch(`${base}/api/entries/0`, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: overDelete,
      });
      assert.equal(tooLargeDelete.status, 413);
      assert.equal(
        await tooLargeDelete.text(),
        `{"error":{"message":"${DELETE_PREFIX}body too large (limit 65536 bytes)","code":"payload_too_large"}}\n`,
      );
      assert.equal(cfg.entries.length, 12);

      const head = '{"note":"';
      const tail = '"}';
      const padding = 65536 - Buffer.byteLength(head, 'utf8') - Buffer.byteLength(tail, 'utf8');
      const boundary = head + 'y'.repeat(padding) + tail;
      assert.equal(Buffer.byteLength(boundary, 'utf8'), 65536);
      const boundaryResp = await fetch(`${base}/api/entries/0`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: boundary,
      });
      assert.equal(boundaryResp.status, 200);
      const boundaryBody = await boundaryResp.text();
      assert.ok(boundaryBody.startsWith('{"entry":'));
      assert.equal(cfg.entries[0].note.length, padding);
    });
  });

  it('N3: 405 矩阵（/api/entries/:id Allow: PATCH, DELETE；集合仍 GET, POST；summary Allow: GET）', async () => {
    await withServer(makeConfig(), async (base) => {
      const cases = [
        ['GET', '/api/entries/0', 'PATCH, DELETE'],
        ['POST', '/api/entries/0', 'PATCH, DELETE'],
        ['PUT', '/api/entries/0', 'PATCH, DELETE'],
        ['PATCH', '/api/entries', 'GET, POST'],
        ['DELETE', '/api/entries', 'GET, POST'],
        ['PATCH', '/api/summary', 'GET'],
        ['DELETE', '/api/meta', 'GET'],
        ['PATCH', '/', 'GET'],
        ['DELETE', '/app.js', 'GET'],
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

  it('N4: PATCH/DELETE /api/entries/0/extra → 404（更深子路径方法无关）', async () => {
    const cfg = makeConfig();
    const before = snapshot(cfg);
    await withServer(cfg, async (base) => {
      for (const method of ['GET', 'POST', 'PATCH', 'DELETE', 'PUT']) {
        const resp = await fetch(`${base}/api/entries/0/extra`, { method });
        assert.equal(resp.status, 404, `${method} /api/entries/0/extra`);
        assert.equal(
          await resp.text(),
          '{"error":{"message":"not found","code":"not_found"}}\n',
        );
      }
      assert.deepEqual(cfg.entries, before);
    });
  });

  it('N5: 畸形 body fuzz ≥ 10 组 → 4xx、合法 JSON 响应、进程存活', async () => {
    const cfg = makeConfig();
    const patchFuzz = [
      '{',
      '',
      '[]',
      'null',
      '"x"',
      '123',
      'tru',
      `{"note":"${'x'.repeat(70000)}"}`,
      `${'['.repeat(5000)}${']'.repeat(5000)}`,
      `${'{"a":'.repeat(2000)}1${'}'.repeat(2000)}`,
      Buffer.from([0xff, 0xfe, 0x00, 0x01, 0x02, 0x80]),
      '\u0000\u0001\u0002{"category":"交通"}',
      '\uFEFF{"category":"交通","amount":"1","currency":"CNY"}',
      '{"category":"交通","amount":"1","currency":"CNY","unknown":1}',
      '{"expect":{"amount":1e999}}',
    ];
    assert.ok(patchFuzz.length >= 10);
    const deleteFuzz = [
      '{',
      '[]',
      'null',
      '"x"',
      '123',
      'tru',
      '{"x":1}',
      '{"expect":{"amount":"x"}}',
      `{"expect":{"note":"${'x'.repeat(70000)}"}}`,
      `${'{"a":'.repeat(2000)}1${'}'.repeat(2000)}`,
      '\uFEFF{"expect":{}}',
    ];
    assert.ok(deleteFuzz.length >= 10);
    await withServer(cfg, async (base) => {
      for (const body of patchFuzz) {
        const resp = await fetch(`${base}/api/entries/0`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body,
        });
        assert.ok(resp.status >= 400 && resp.status < 500, `PATCH status=${resp.status}`);
        assert.equal(resp.headers.get('content-type'), 'application/json; charset=utf-8');
        const text = await resp.text();
        assert.ok(text.endsWith('\n'));
        const parsed = JSON.parse(text);
        assert.equal(typeof parsed.error.message, 'string');
        assert.equal(typeof parsed.error.code, 'string');
      }
      for (const body of deleteFuzz) {
        const resp = await fetch(`${base}/api/entries/0`, {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body,
        });
        assert.ok(resp.status >= 400 && resp.status < 500, `DELETE status=${resp.status}`);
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
      assert.equal(cfg.entries[0].category, '餐饮');
    });
  });

  it('N6: fetch DELETE + JSON body → 200（DELETE body 通道可用）；不匹配 → 409', async () => {
    const cfg = makeConfig();
    await withServer(cfg, async (base) => {
      const stale = await fetch(`${base}/api/entries/0`, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expect: { amount: 35.51 } }),
      });
      assert.equal(stale.status, 409);
      assert.equal(
        await stale.text(),
        '{"error":{"message":"entry changed since last read","code":"conflict"}}\n',
      );
      assert.equal(cfg.entries.length, 12);

      const ok = await fetch(`${base}/api/entries/0`, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expect: { category: '餐饮', amount: 35.5, currency: 'CNY', note: '' },
        }),
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.headers.get('content-type'), 'application/json; charset=utf-8');
      assert.equal(
        await ok.text(),
        '{"removed":{"category":"餐饮","amount":35.5,"currency":"CNY"}}\n',
      );
      assert.equal(cfg.entries.length, 11);
      assert.equal(cfg.entries[0].category, '交通');
    });
  });
});

// ===== S 系列 — 静态与守卫（新增） =====

describe('S — 静态与守卫（F022）', () => {
  it('S1: 页面 HTML 含操作列挂载标记、双模式卡片标记、entries 操作状态行', () => {
    const res = get('/');
    assert.equal(res.status, 200);
    const html = res.body;
    const markers = [
      'id="add-entry-card"',
      'id="add-entry-title"',
      'id="add-form"',
      'id="add-cancel"',
      'id="entries-action-status"',
      '<th>备注</th>',
      '<th class="td-actions">操作</th>',
      'class="table-scroll"',
      '新增 / 编辑 / 删除仅保存在当前服务进程内',
    ];
    for (const marker of markers) {
      assert.ok(html.includes(marker), `HTML 缺少 ${marker}`);
    }
  });

  it('S2: entries 表格含横向滚动容器（窄屏溢出约束）', () => {
    const html = get('/').body;
    assert.ok(html.includes('<div class="table-scroll">'), 'HTML 缺少 .table-scroll 容器');
    const css = get('/styles.css').body;
    assert.match(css, /\.table-scroll\s*\{[^}]*overflow-x:\s*auto/);
    assert.match(css, /\.entries-card\s+table\s+th[^{]*\{[^}]*white-space:\s*nowrap/);
  });

  it('S3: src/money.js 无 node: 导入守卫延续（既有 S2 不回归）', () => {
    const source = readFileSync(new URL('../src/money.js', import.meta.url), 'utf8');
    assert.ok(!source.includes('node:'));
    assert.ok(!/^\s*import\s/m.test(source));
    assert.ok(!/\brequire\s*\(/.test(source));
    assert.ok(get('/app.js').body.includes("from '/money.js'"), 'app.js 必须经 /money.js 复用 parseMoney');
  });

  it('S4: README 的 F022 证据链接均指向真实存在的文件', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const links = [...readme.matchAll(/\]\((docs\/evidence\/F022\/[^)]+)\)/g)].map((m) => m[1]);
    assert.ok(links.length >= 2, 'README 应包含 F022 证据链接');
    for (const link of links) {
      assert.ok(
        statSync(new URL(`../${link}`, import.meta.url)).isFile(),
        `README 链接目标必须存在：${link}`,
      );
    }
  });
});

// ===== B 支撑 — E2E 前端静态守卫 =====

describe('B 支撑 — 前端静态守卫', () => {
  it('B-support: app.js 使用 ?index=1 取数、PATCH/DELETE + expect、行内确认与双模式、空态文案', () => {
    const js = get('/app.js').body;
    assert.ok(js.includes('index=1'), '取数带 index=1');
    assert.ok(js.includes("'PATCH'"), 'PATCH 提交');
    assert.ok(js.includes("'DELETE'"), 'DELETE 提交');
    assert.ok(js.includes('expect:'), 'expect 快照回传');
    assert.ok(js.includes('确认删除'));
    assert.ok(js.includes('取消'));
    assert.ok(js.includes('编辑'));
    assert.ok(js.includes('row-confirm'));
    assert.ok(js.includes('可通过下方表单新增'), '空态文案更新');
    assert.ok(!/\bconfirm\s*\(/.test(js), '不得使用原生 confirm()（Q2=2A）');
    const html = get('/').body;
    assert.ok(html.includes('新增 / 编辑 / 删除仅保存在当前服务进程内'), 'Q1=1A 常驻提示');
  });
});

// ===== BF 系列 — app.js 真实行为（真实 HTTP + 最小 DOM shim） =====

const NATIVE_FETCH = globalThis.fetch;
let appModuleSeq = 0;

class FakeClassList {
  constructor() {
    this.set = new Set();
  }
  add(...names) {
    for (const name of names) this.set.add(name);
  }
  remove(...names) {
    for (const name of names) this.set.delete(name);
  }
  contains(name) {
    return this.set.has(name);
  }
}

class FakeElement {
  constructor(tagName, id = '') {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.children = [];
    this.parentNode = null;
    this.dataset = {};
    this.attributes = {};
    this.listeners = new Map();
    this.classList = new FakeClassList();
    this._className = '';
    this.textContent = '';
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.type = '';
  }
  get className() {
    return this._className;
  }
  set className(value) {
    this._className = String(value);
    this.classList.set = new Set(this._className.split(/\s+/).filter(Boolean));
  }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  append(...nodes) {
    for (const node of nodes) this.appendChild(node);
  }
  removeChild(child) {
    const position = this.children.indexOf(child);
    if (position >= 0) this.children.splice(position, 1);
    child.parentNode = null;
    return child;
  }
  get firstChild() {
    return this.children[0] ?? null;
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  removeAttribute(name) {
    delete this.attributes[name];
  }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }
  async dispatch(type, event = {}) {
    const payload = { preventDefault() {}, target: this, currentTarget: this, ...event };
    for (const listener of this.listeners.get(type) ?? []) {
      await listener(payload);
    }
  }
  click() {
    return this.dispatch('click');
  }
  querySelectorAll(selector) {
    const wanted = selector.toUpperCase();
    const found = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (child.tagName === wanted) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }
  scrollIntoView() {}
  focus() {}
  reset() {}
}

function createAppHarness(baseUrl) {
  const byId = new Map();
  const document = {
    getElementById(id) {
      if (!byId.has(id)) byId.set(id, new FakeElement('div', id));
      return byId.get(id);
    },
    createElement(tagName) {
      return new FakeElement(tagName);
    },
  };
  const addForm = document.getElementById('add-form');
  addForm.reset = () => {
    for (const id of ['add-category', 'add-amount', 'add-currency', 'add-note']) {
      document.getElementById(id).value = '';
    }
  };
  const location = { hash: '', pathname: '/', search: '' };
  const windowListeners = new Map();
  const window = {
    location,
    history: {
      replaceState(_state, _title, url) {
        const text = String(url);
        const hashIndex = text.indexOf('#');
        location.hash = hashIndex >= 0 ? text.slice(hashIndex) : '';
      },
    },
    addEventListener(type, listener) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(listener);
    },
  };
  const calls = [];
  const fetchImpl = async (input, init) => {
    const raw = typeof input === 'string' ? input : String(input);
    const absolute = raw.startsWith('/') ? `${baseUrl}${raw}` : raw;
    calls.push({ url: raw, method: (init && init.method) || 'GET', body: init && init.body });
    return NATIVE_FETCH(absolute, init);
  };
  return { document, window, location, calls, fetchImpl };
}

async function withAppHarness(baseUrl, fn) {
  const harness = createAppHarness(baseUrl);
  const savedDocument = globalThis.document;
  const savedWindow = globalThis.window;
  const savedFetch = globalThis.fetch;
  globalThis.document = harness.document;
  globalThis.window = harness.window;
  globalThis.fetch = harness.fetchImpl;
  try {
    const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    const moneySource = readFileSync(new URL('../src/money.js', import.meta.url), 'utf8');
    const inlineMoney = moneySource.replace(/^export\s+function\s+parseMoney/m, 'function parseMoney');
    assert.notEqual(inlineMoney, moneySource, 'money.js 应含 `export function parseMoney` 供内联');
    const importLine = "import { parseMoney } from '/money.js';";
    assert.ok(appSource.includes(importLine), 'app.js 应经 /money.js 导入 parseMoney');
    const rewritten = `${appSource.replace(importLine, inlineMoney)}\n// harness-instance-${(appModuleSeq += 1)}\n`;
    const dataUrl = `data:text/javascript;base64,${Buffer.from(rewritten, 'utf8').toString('base64')}`;
    await import(dataUrl);
    return await fn(harness);
  } finally {
    if (savedDocument === undefined) delete globalThis.document;
    else globalThis.document = savedDocument;
    if (savedWindow === undefined) delete globalThis.window;
    else globalThis.window = savedWindow;
    globalThis.fetch = savedFetch;
  }
}

async function waitFor(predicate, label, timeoutMs = 3000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`waitFor timeout: ${label}`);
}

function harnessRows(document) {
  return document.getElementById('entries-body').children;
}

function rowByIndex(document, index) {
  return harnessRows(document).find((row) => row.dataset.index === String(index));
}

function rowButton(row, text) {
  return row.querySelectorAll('button').find((button) => button.textContent === text);
}

describe('BF — app.js 恢复路径与预填（真实 HTTP + 最小 DOM shim）', () => {
  it('BF1: 编辑 409 → 静默刷新重对齐 expect、保留表单草稿 → 重试成功（P2 恢复路径）', async () => {
    const cfg = makeConfig();
    await withServer(cfg, async (base) => {
      await withAppHarness(base, async (harness) => {
        const { document } = harness;
        await waitFor(() => harnessRows(document).length === 12, 'BF1 initial rows');
        await rowButton(rowByIndex(document, 0), '编辑').click();
        assert.equal(document.getElementById('add-amount').value, '35.5');

        // 外部并发修改 index 0：35.5 → 40（模拟另一标签页）
        const external = await NATIVE_FETCH(`${base}/api/entries/0`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ amount: '40' }),
        });
        assert.equal(external.status, 200);

        // 页面草稿改 46 提交 → 409，自动刷新对齐 + 保留草稿 + 停留编辑态
        document.getElementById('add-amount').value = '46';
        await document.getElementById('add-form').dispatch('submit');
        assert.equal(document.getElementById('add-status').textContent, 'entry changed since last read');
        assert.equal(document.getElementById('add-status').className, 'status-line bad');
        assert.equal(rowByIndex(document, 0).dataset.amount, '40', '刷新后行显示最新值 40');
        assert.equal(document.getElementById('add-entry-title').textContent, '编辑账目（#0）');
        assert.equal(document.getElementById('add-entry-card').classList.contains('editing'), true);
        assert.equal(document.getElementById('add-amount').value, '46', '409 后保留用户表单草稿');
        assert.equal(cfg.entries[0].amount, 40, '409 状态下服务端零变化');

        // 直接重试 → 使用重对齐后的 expect，本次成功
        await document.getElementById('add-form').dispatch('submit');
        assert.equal(document.getElementById('add-status').textContent, '已更新：餐饮 46 CNY');
        assert.equal(document.getElementById('add-status').className, 'status-line ok');
        assert.equal(cfg.entries[0].amount, 46);
        assert.equal(rowByIndex(document, 0).dataset.amount, '46');
        assert.equal(document.getElementById('add-entry-title').textContent, '新增账目');
        assert.equal(document.getElementById('add-amount').value, '');
        assert.equal(
          harness.calls.filter((call) => call.method === 'PATCH').length,
          2,
          '恰好两次 PATCH：首次 409 + 重试 200',
        );
      });
    });
  });

  it('BF2: 编辑 404（目标越界/被外部删除）→ 红色消息保留 + 退出编辑态回新增模式', async () => {
    const cfg = makeConfig();
    await withServer(cfg, async (base) => {
      await withAppHarness(base, async (harness) => {
        const { document } = harness;
        await waitFor(() => harnessRows(document).length === 12, 'BF2 initial rows');
        await rowButton(rowByIndex(document, 11), '编辑').click();
        assert.equal(document.getElementById('add-entry-title').textContent, '编辑账目（#11）');

        // 外部删除 canonical index 11（末位）→ 页面陈旧下标 11 指向越界
        const external = await NATIVE_FETCH(`${base}/api/entries/11`, { method: 'DELETE' });
        assert.equal(external.status, 200);
        assert.equal(cfg.entries.length, 11);

        document.getElementById('add-amount').value = '12.5';
        await document.getElementById('add-form').dispatch('submit');
        assert.equal(document.getElementById('add-status').textContent, 'entry not found');
        assert.equal(document.getElementById('add-status').className, 'status-line bad');
        assert.equal(document.getElementById('add-status').hidden, false);
        assert.equal(document.getElementById('add-entry-title').textContent, '新增账目');
        assert.equal(document.getElementById('add-submit').textContent, '提交');
        assert.equal(document.getElementById('add-cancel').hidden, true);
        assert.equal(document.getElementById('add-entry-card').classList.contains('editing'), false);
        assert.equal(document.getElementById('add-amount').value, '', '目标不存在时退出编辑态并重置表单');
        assert.equal(harnessRows(document).length, 11);
        assert.equal(rowByIndex(document, 11), undefined);
        assert.equal(cfg.entries.length, 11);
      });
    });
  });

  it('BF3: 极小金额编辑预填为纯十进制 0.0000001（非 1e-7），未修改直接保存成功（P3）', async () => {
    const cfg = makeConfig();
    assert.equal(patch(cfg, 0, JSON.stringify({ amount: '0.0000001' })).status, 200);
    assert.equal(cfg.entries[0].amount, 1e-7);
    await withServer(cfg, async (base) => {
      await withAppHarness(base, async (harness) => {
        const { document } = harness;
        await waitFor(() => harnessRows(document).length === 12, 'BF3 initial rows');
        await rowButton(rowByIndex(document, 0), '编辑').click();
        assert.equal(document.getElementById('add-amount').value, '0.0000001');
        assert.notEqual(document.getElementById('add-amount').value, '1e-7');
        await document.getElementById('add-form').dispatch('submit');
        assert.ok(document.getElementById('add-status').textContent.startsWith('已更新：餐饮'));
        assert.equal(document.getElementById('add-status').className, 'status-line ok');
        assert.equal(cfg.entries[0].amount, 1e-7);
        assert.equal(document.getElementById('add-entry-title').textContent, '新增账目');
      });
    });
  });
});
