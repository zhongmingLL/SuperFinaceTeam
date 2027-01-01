import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseLedgerCurrencyCsv,
  summarizeLedgerCurrency,
  renderLedgerCurrencyReport,
} from '../src/ledger-currency.js';

// 钉定契约向量表（docs/features/F018-multi-currency-ledger-summary.md @ 69bce2c，
// impl fresh 实测 errata 见 doc）——唯一对表基准。
// summarize A1–A14（14）+ T1–T10（10）+ R1–R6（6）+ 顺序守卫 3
// + parse PA1–PA8（8）+ PT1–PT2（2）+ PR1–PR7（7）
// + render RA1–RA6（6）+ RT1–RT2（2）+ RR1–RR2（2）
// + CLI 冒烟 C1–C9（9，spawnSync 真进程） = 69 向量，逐字断言。
// 自产错误消息 = SLC-MT1–MT7 / PLC-MT1–MT4 逐字；委托错误（summarize / convertCurrency /
// parseCsvLine / parseMoney / formatMoney）逐字传播；CLI 再统一加 `ledger-currency-report: `
// 前缀内嵌（委托消息不 re-prefix，三层前缀规则见 Risks R4）。

const MAX = Number.MAX_SAFE_INTEGER;
const R = { USD: { CNY: 7.0, EUR: 0.9 } };

function assertThrowsExact(call, Ctor, message) {
  assert.throws(call, (err) => {
    assert.ok(err instanceof Ctor, `应为 ${Ctor.name}，实得 ${err?.constructor?.name}: ${err?.message}`);
    assert.equal(err.message, message);
    return true;
  });
}

// ===== summarizeLedgerCurrency 接受 A1–A14（14 条） =====
const ACCEPT_SUM = [
  ['A1', '空 entries', () => {
    assert.deepEqual(
      summarizeLedgerCurrency([], { base: 'CNY' }),
      { byCategory: {}, total: 0, byCurrency: {} },
    );
  }],
  ['A2', '单条 base 恒等短路', () => {
    assert.deepEqual(
      summarizeLedgerCurrency([{ category: 'a', amount: 100, currency: 'CNY' }], { base: 'CNY' }),
      { byCategory: { a: 100 }, total: 100, byCurrency: { CNY: { amount: 100, baseAmount: 100 } } },
    );
  }],
  ['A3', '单条外币换算 ×7.0', () => {
    assert.deepEqual(
      summarizeLedgerCurrency([{ category: 'a', amount: 100, currency: 'USD' }], { base: 'CNY', rates: R }),
      { byCategory: { a: 700 }, total: 700, byCurrency: { USD: { amount: 100, baseAmount: 700 } } },
    );
  }],
  ['A4', '缺 currency 视为 base（Q1=1A）', () => {
    assert.deepEqual(
      summarizeLedgerCurrency(
        [{ category: 'a', amount: 100 }, { category: 'a', amount: 7, currency: 'CNY' }],
        { base: 'CNY' },
      ),
      { byCategory: { a: 107 }, total: 107, byCurrency: { CNY: { amount: 107, baseAmount: 107 } } },
    );
  }],
  ['A5', '混币种聚合', () => {
    assert.deepEqual(
      summarizeLedgerCurrency(
        [
          { category: 'a', amount: 1, currency: 'USD' },
          { category: 'b', amount: 2, currency: 'CNY' },
          { category: 'a', amount: 3, currency: 'USD' },
        ],
        { base: 'CNY', rates: R },
      ),
      {
        byCategory: { a: 28, b: 2 },
        total: 30,
        byCurrency: {
          CNY: { amount: 2, baseAmount: 2 },
          USD: { amount: 4, baseAmount: 28 },
        },
      },
    );
  }],
  ['A6', '浮点确定性：逐笔换算后按输入序累加（fresh 实测字面值）', () => {
    // fresh: 0.1*7.0 = 0.7000000000000001；0.2*7.0 = 1.4000000000000001；
    // 和 = 2.1（vs 先聚合再换算 (0.1+0.2)*7.0 = 2.1000000000000005，判别 D4 委托顺序）。
    assert.deepEqual(
      summarizeLedgerCurrency(
        [
          { category: 'a', amount: 0.1, currency: 'USD' },
          { category: 'a', amount: 0.2, currency: 'USD' },
        ],
        { base: 'CNY', rates: R },
      ),
      {
        byCategory: { a: 2.1 },
        total: 2.1,
        byCurrency: { USD: { amount: 0.30000000000000004, baseAmount: 2.1 } },
      },
    );
  }],
  ['A7', '负数金额（负侧乘积合法）', () => {
    assert.deepEqual(
      summarizeLedgerCurrency([{ category: 'a', amount: -5, currency: 'USD' }], { base: 'CNY', rates: R }),
      { byCategory: { a: -35 }, total: -35, byCurrency: { USD: { amount: -5, baseAmount: -35 } } },
    );
  }],
  ['A8', '-0 恒等传播（Object.is）', () => {
    const result = summarizeLedgerCurrency(
      [{ category: 'a', amount: -0, currency: 'CNY' }],
      { base: 'CNY' },
    );
    assert.ok(Object.is(result.byCurrency.CNY.amount, -0), 'byCurrency.CNY.amount 应为 -0');
    assert.ok(Object.is(result.byCurrency.CNY.baseAmount, -0), 'byCurrency.CNY.baseAmount 应为 -0');
  }],
  ['A9', '键序 UTF-16（A < a）', () => {
    const result = summarizeLedgerCurrency(
      [
        { category: 'b', amount: 1, currency: 'USD' },
        { category: 'a', amount: 1, currency: 'USD' },
        { category: 'A', amount: 1, currency: 'A' },
        { category: 'a2', amount: 1, currency: 'a' },
      ],
      { base: 'CNY', rates: { USD: { CNY: 1 }, A: { CNY: 1 }, a: { CNY: 1 } } },
    );
    assert.deepEqual(Object.keys(result.byCategory), ['A', 'a', 'a2', 'b']);
    assert.deepEqual(Object.keys(result.byCurrency), ['A', 'USD', 'a']);
  }],
  ['A10', '污染安全：currency __proto__ 成为 own 键', () => {
    const rates = JSON.parse('{"__proto__":{"CNY":1}}');
    const result = summarizeLedgerCurrency(
      [{ category: 'a', amount: 1, currency: '__proto__' }],
      { base: 'CNY', rates },
    );
    assert.equal(Object.hasOwn(result.byCurrency, '__proto__'), true);
    assert.deepEqual(
      Object.getOwnPropertyDescriptor(result.byCurrency, '__proto__').value,
      { amount: 1, baseAmount: 1 },
    );
    assert.equal(Object.getPrototypeOf(result.byCurrency), Object.prototype);
    assert.equal({}.CNY, undefined);
  }],
  ['A11', '整数样 currency 键前置', () => {
    const result = summarizeLedgerCurrency(
      [
        { category: 'a', amount: 1, currency: 'USD' },
        { category: 'b', amount: 2, currency: '123' },
      ],
      { base: 'CNY', rates: { USD: { CNY: 1 }, 123: { CNY: 1 } } },
    );
    assert.deepEqual(Object.keys(result.byCurrency), ['123', 'USD']);
    assert.deepEqual(result.byCurrency, {
      123: { amount: 2, baseAmount: 2 },
      USD: { amount: 1, baseAmount: 1 },
    });
  }],
  ['A12', 'rates 缺省 + 全 base/缺 currency 正常返回', () => {
    assert.deepEqual(
      summarizeLedgerCurrency(
        [{ category: 'a', amount: 1 }, { category: 'b', amount: 2, currency: 'CNY' }],
        { base: 'CNY' },
      ),
      { byCategory: { a: 1, b: 2 }, total: 3, byCurrency: { CNY: { amount: 3, baseAmount: 3 } } },
    );
  }],
  ['A13', 'rates 缺省 + 外币条目 → F014 MT7 逐字', () => {
    assertThrowsExact(
      () => summarizeLedgerCurrency([{ category: 'a', amount: 1, currency: 'USD' }], { base: 'CNY' }),
      RangeError,
      'convertCurrency: missing exchange rate "USD" -> "CNY"',
    );
  }],
  ['A14', '恰 MAX 恒等接受', () => {
    assert.deepEqual(
      summarizeLedgerCurrency([{ category: 'a', amount: MAX, currency: 'CNY' }], { base: 'CNY' }),
      { byCategory: { a: MAX }, total: MAX, byCurrency: { CNY: { amount: MAX, baseAmount: MAX } } },
    );
  }],
];

describe('summarizeLedgerCurrency — 接受向量 A1–A14（14 条）逐字', () => {
  for (const [id, label, fn] of ACCEPT_SUM) it(`${id}: ${label}`, fn);
});

// ===== summarizeLedgerCurrency 拒绝 T1–T10（10 条，TypeError） =====
const REJECT_SUM_TYPE = [
  ['T1', 'entries 非数组（委托 summarize）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency('x', { base: 'CNY' }),
      TypeError,
      'summarize: entries must be an array, got string',
    )],
  ['T2', 'entry 非 object（委托 summarize）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency([null], { base: 'CNY' }),
      TypeError,
      'summarize: entries[0] must be a non-null object (not array), got object',
    )],
  ['T3', 'category 空串（委托 summarize）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency([{ category: '', amount: 1 }], { base: 'CNY' }),
      TypeError,
      'summarize: entries[0].category must be a non-empty string',
    )],
  ['T4', 'amount 缺（委托 summarize）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency([{ category: 'a' }], { base: 'CNY' }),
      TypeError,
      'summarize: entries[0].amount must be a finite number',
    )],
  ['T5', 'options null（SLC-MT1）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency([], null),
      TypeError,
      'summarizeLedgerCurrency: options must be an object (if provided), got null',
    )],
  ['T6', 'options string（SLC-MT1）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency([], 'x'),
      TypeError,
      'summarizeLedgerCurrency: options must be an object (if provided), got string',
    )],
  ['T7', 'base 非 string / undefined（SLC-MT3）', () => {
    assertThrowsExact(
      () => summarizeLedgerCurrency([], { base: 123 }),
      TypeError,
      'summarizeLedgerCurrency: options.base must be a string',
    );
    assertThrowsExact(
      () => summarizeLedgerCurrency([], {}),
      TypeError,
      'summarizeLedgerCurrency: options.base must be a string',
    );
  }],
  ['T8', 'rates 非 object（SLC-MT5）', () => {
    assertThrowsExact(
      () => summarizeLedgerCurrency([], { base: 'CNY', rates: 'x' }),
      TypeError,
      'summarizeLedgerCurrency: options.rates must be an object',
    );
    assertThrowsExact(
      () => summarizeLedgerCurrency([], { base: 'CNY', rates: null }),
      TypeError,
      'summarizeLedgerCurrency: options.rates must be an object',
    );
  }],
  ['T9', 'currency 非 string（SLC-MT6）', () => {
    assertThrowsExact(
      () => summarizeLedgerCurrency([{ category: 'a', amount: 1, currency: 123 }], { base: 'CNY' }),
      TypeError,
      'summarizeLedgerCurrency: entries[0].currency must be a string (got 123)',
    );
    assertThrowsExact(
      () => summarizeLedgerCurrency([{ category: 'a', amount: 1, currency: null }], { base: 'CNY' }),
      TypeError,
      'summarizeLedgerCurrency: entries[0].currency must be a string (got null)',
    );
  }],
  ['T10', 'rate 非有限（F014 MT8 逐字）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency(
        [{ category: 'a', amount: 1, currency: 'USD' }],
        { base: 'CNY', rates: { USD: { CNY: 'x' } } },
      ),
      TypeError,
      'convertCurrency: rate "USD" -> "CNY" must be a finite number (got x)',
    )],
];

describe('summarizeLedgerCurrency — 拒绝向量 T1–T10（10 条，TypeError）', () => {
  for (const [id, label, fn] of REJECT_SUM_TYPE) it(`${id}: ${label}`, fn);
});

// ===== summarizeLedgerCurrency 拒绝 R1–R6（6 条，RangeError） =====
const REJECT_SUM_RANGE = [
  ['R1', 'base 空串（SLC-MT4）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency([], { base: '' }),
      RangeError,
      'summarizeLedgerCurrency: options.base must be a non-empty string',
    )],
  ['R2', '未知键 ratse（SLC-MT2）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency([], { base: 'CNY', ratse: {} }),
      RangeError,
      'summarizeLedgerCurrency: unknown option key(s): "ratse"',
    )],
  ['R3', '多未知键按插入序（SLC-MT2）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency([], { base: 'CNY', z: 1, a: 2 }),
      RangeError,
      'summarizeLedgerCurrency: unknown option key(s): "z", "a"',
    )],
  ['R4', 'currency 空串（SLC-MT7）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency([{ category: 'a', amount: 1, currency: '' }], { base: 'CNY' }),
      RangeError,
      'summarizeLedgerCurrency: entries[0].currency must be a non-empty string',
    )],
  ['R5', '缺失汇率三形态（F014 MT7 逐字）', () => {
    const entries = [{ category: 'a', amount: 1, currency: 'USD' }];
    const forms = [
      { USD: { EUR: 0.9 } },
      { EUR: { CNY: 7 } },
      Object.create({ USD: { CNY: 7 } }),
    ];
    for (const rates of forms) {
      assertThrowsExact(
        () => summarizeLedgerCurrency(entries, { base: 'CNY', rates }),
        RangeError,
        'convertCurrency: missing exchange rate "USD" -> "CNY"',
      );
    }
  }],
  ['R6', '乘积超界（F014 MT9 逐字）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency(
        [{ category: 'a', amount: MAX, currency: 'USD' }],
        { base: 'CNY', rates: R },
      ),
      RangeError,
      'convertCurrency: converted amount exceeds safe integer range (result > 9007199254740991), got 63050394783186936',
    )],
];

describe('summarizeLedgerCurrency — 拒绝向量 R1–R6（6 条，RangeError）', () => {
  for (const [id, label, fn] of REJECT_SUM_RANGE) it(`${id}: ${label}`, fn);
});

// ===== summarizeLedgerCurrency 顺序守卫（3 条） =====
const ORDER_GUARDS = [
  ['OG1', 'T-order：entries 委托（步骤1）先于 options base 门（步骤4）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency([{ category: '' }], {}),
      TypeError,
      'summarize: entries[0].category must be a non-empty string',
    )],
  ['OG2', 'R-order：未知键门（步骤3）先于 currency 门（步骤7）', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency(
        [{ category: 'a', amount: 1, currency: '' }],
        { base: 'CNY', ratse: 1 },
      ),
      RangeError,
      'summarizeLedgerCurrency: unknown option key(s): "ratse"',
    )],
  ['OG3', '跨条目：全数组 summarize 校验（步骤1）先于 currency 门', () =>
    assertThrowsExact(
      () => summarizeLedgerCurrency(
        [{ category: 'a', amount: 1, currency: 123 }, { category: '', amount: 1 }],
        { base: 'CNY' },
      ),
      TypeError,
      'summarize: entries[1].category must be a non-empty string',
    )],
];

describe('summarizeLedgerCurrency — 顺序守卫（3 条）', () => {
  for (const [id, label, fn] of ORDER_GUARDS) it(`${id}: ${label}`, fn);
});

// ===== parseLedgerCurrencyCsv 接受 PA1–PA8（8 条） =====
const PARSE_ACCEPT = [
  ['PA1', '单行基础', () => {
    const entries = parseLedgerCurrencyCsv('a,1,CNY');
    assert.deepEqual(entries, [{ category: 'a', amount: 1, currency: 'CNY' }]);
    assert.deepEqual(Object.keys(entries[0]), ['category', 'amount', 'currency']);
  }],
  ['PA2', '多行', () => {
    assert.deepEqual(parseLedgerCurrencyCsv('a,1,CNY\nb,2,USD\na,3,CNY'), [
      { category: 'a', amount: 1, currency: 'CNY' },
      { category: 'b', amount: 2, currency: 'USD' },
      { category: 'a', amount: 3, currency: 'CNY' },
    ]);
  }],
  ['PA3', '尾随换行', () => {
    assert.deepEqual(parseLedgerCurrencyCsv('a,1,CNY\n'), [
      { category: 'a', amount: 1, currency: 'CNY' },
    ]);
  }],
  ['PA4', '引号逗号 category（parseCsvLine 复用）', () => {
    assert.deepEqual(parseLedgerCurrencyCsv('"a,b",1,CNY'), [
      { category: 'a,b', amount: 1, currency: 'CNY' },
    ]);
  }],
  ['PA5', '含币符千分位金额（parseMoney 复用）', () => {
    assert.deepEqual(parseLedgerCurrencyCsv('x,"¥1,234.50",CNY'), [
      { category: 'x', amount: 1234.5, currency: 'CNY' },
    ]);
  }],
  ['PA6', '括号负数金额', () => {
    assert.deepEqual(parseLedgerCurrencyCsv('x,(2),USD'), [
      { category: 'x', amount: -2, currency: 'USD' },
    ]);
  }],
  ['PA7', 'category / currency 不 trim', () => {
    assert.deepEqual(parseLedgerCurrencyCsv(' a ,1, USD '), [
      { category: ' a ', amount: 1, currency: ' USD ' },
    ]);
  }],
  ['PA8', '空串 / 仅空行 → []', () => {
    assert.deepEqual(parseLedgerCurrencyCsv(''), []);
    assert.deepEqual(parseLedgerCurrencyCsv('\n\n'), []);
  }],
];

describe('parseLedgerCurrencyCsv — 接受向量 PA1–PA8（8 条）', () => {
  for (const [id, label, fn] of PARSE_ACCEPT) it(`${id}: ${label}`, fn);
});

// ===== parseLedgerCurrencyCsv 拒绝 PT1–PT2（2 条，TypeError） =====
const PARSE_REJECT_TYPE = [
  ['PT1', 'text 非 string（PLC-MT1）', () => {
    assertThrowsExact(
      () => parseLedgerCurrencyCsv(123),
      TypeError,
      'parseLedgerCurrencyCsv: text must be a string, got 123',
    );
    assertThrowsExact(
      () => parseLedgerCurrencyCsv(null),
      TypeError,
      'parseLedgerCurrencyCsv: text must be a string, got null',
    );
    assertThrowsExact(
      () => parseLedgerCurrencyCsv(undefined),
      TypeError,
      'parseLedgerCurrencyCsv: text must be a string, got undefined',
    );
  }],
  ['PT2', '委托 parseCsvLine 错误逐字（未闭合引号）', () =>
    assertThrowsExact(
      () => parseLedgerCurrencyCsv('a,"1,2'),
      RangeError,
      'parseCsvLine: unclosed quoted field',
    )],
];

describe('parseLedgerCurrencyCsv — 拒绝向量 PT1–PT2（2 条）', () => {
  for (const [id, label, fn] of PARSE_REJECT_TYPE) it(`${id}: ${label}`, fn);
});

// ===== parseLedgerCurrencyCsv 拒绝 PR1–PR7（7 条，RangeError） =====
const PARSE_REJECT_RANGE = [
  ['PR1', '2 列（PLC-MT2）', () =>
    assertThrowsExact(
      () => parseLedgerCurrencyCsv('a,1'),
      RangeError,
      'parseLedgerCurrencyCsv: line 1 expects exactly 3 columns (category,amount,currency), got 2',
    )],
  ['PR2', '4 列（PLC-MT2）', () =>
    assertThrowsExact(
      () => parseLedgerCurrencyCsv('a,1,CNY,extra'),
      RangeError,
      'parseLedgerCurrencyCsv: line 1 expects exactly 3 columns (category,amount,currency), got 4',
    )],
  ['PR3', '第 2 行 2 列（1-based 行号）', () =>
    assertThrowsExact(
      () => parseLedgerCurrencyCsv('a,1,CNY\nb,2'),
      RangeError,
      'parseLedgerCurrencyCsv: line 2 expects exactly 3 columns (category,amount,currency), got 2',
    )],
  ['PR4', 'category 空串（PLC-MT3）', () =>
    assertThrowsExact(
      () => parseLedgerCurrencyCsv(',1,CNY'),
      RangeError,
      'parseLedgerCurrencyCsv: line 1 category must be a non-empty string',
    )],
  ['PR5', 'currency 空串 / 引号空串（PLC-MT4）', () => {
    assertThrowsExact(
      () => parseLedgerCurrencyCsv('a,1,'),
      RangeError,
      'parseLedgerCurrencyCsv: line 1 currency must be a non-empty string',
    );
    assertThrowsExact(
      () => parseLedgerCurrencyCsv('a,1,""'),
      RangeError,
      'parseLedgerCurrencyCsv: line 1 currency must be a non-empty string',
    );
  }],
  // PR6 errata：spec 原文示例 `"a,\"\",USD"` 的 currency 列 = USD 非空，无法判别门序；
  // 按 D7 规范语义（currency 门先于 parseMoney）改用金额非法 + currency 空的判别输入。
  ['PR6', 'currency 门先于 parseMoney（PLC-MT4）', () =>
    assertThrowsExact(
      () => parseLedgerCurrencyCsv('a,"",'),
      RangeError,
      'parseLedgerCurrencyCsv: line 1 currency must be a non-empty string',
    )],
  ['PR7', 'parseMoney 委托错误逐字（无行号包装）', () =>
    assertThrowsExact(
      () => parseLedgerCurrencyCsv('a,x,notaamount'),
      RangeError,
      'parseMoney: invalid numeric format in "x"',
    )],
];

describe('parseLedgerCurrencyCsv — 拒绝向量 PR1–PR7（7 条，RangeError）', () => {
  for (const [id, label, fn] of PARSE_REJECT_RANGE) it(`${id}: ${label}`, fn);
});

// ===== renderLedgerCurrencyReport 接受 RA1–RA6（6 条） =====
const MIXED_ENTRIES = [
  { category: 'a', amount: 1, currency: 'USD' },
  { category: 'b', amount: 2, currency: 'CNY' },
  { category: 'a', amount: 3, currency: 'USD' },
];

const RENDER_ACCEPT = [
  ['RA1', 'A5 输入默认 options 字节钉定', () => {
    assert.equal(
      renderLedgerCurrencyReport(MIXED_ENTRIES, { base: 'CNY', rates: R }),
      'Ledger Currency Report\n  a: ¥28.00\n  b: ¥2.00\n  Total: ¥30.00\nBy Currency\n  CNY: 2.00 (¥2.00)\n  USD: 4.00 (¥28.00)\n',
    );
  }],
  ['RA2', '空 entries 最小报表', () => {
    assert.equal(
      renderLedgerCurrencyReport([], { base: 'CNY' }),
      'Ledger Currency Report\n  Total: ¥0.00\nBy Currency\n',
    );
  }],
  ['RA3', 'symbol:false → ¥ 全消失', () => {
    assert.equal(
      renderLedgerCurrencyReport(MIXED_ENTRIES, { base: 'CNY', rates: R, symbol: false }),
      'Ledger Currency Report\n  a: 28.00\n  b: 2.00\n  Total: 30.00\nBy Currency\n  CNY: 2.00 (2.00)\n  USD: 4.00 (28.00)\n',
    );
  }],
  ['RA4', 'digits:0 → 无小数（A3 输入，¥700 / 100）', () => {
    assert.equal(
      renderLedgerCurrencyReport(
        [{ category: 'a', amount: 100, currency: 'USD' }],
        { base: 'CNY', rates: R, digits: 0 },
      ),
      'Ledger Currency Report\n  a: ¥700\n  Total: ¥700\nBy Currency\n  USD: 100 (¥700)\n',
    );
  }],
  ['RA5', 'A4 输入（无 currency 视为 base）', () => {
    assert.equal(
      renderLedgerCurrencyReport(
        [{ category: 'a', amount: 100 }, { category: 'a', amount: 7, currency: 'CNY' }],
        { base: 'CNY' },
      ),
      'Ledger Currency Report\n  a: ¥107.00\n  Total: ¥107.00\nBy Currency\n  CNY: 107.00 (¥107.00)\n',
    );
  }],
  ['RA6', 'shares 不存在：输出不含 %', () => {
    const report = renderLedgerCurrencyReport(MIXED_ENTRIES, { base: 'CNY', rates: R });
    assert.equal(report.includes('%'), false);
  }],
];

describe('renderLedgerCurrencyReport — 接受向量 RA1–RA6（6 条）', () => {
  for (const [id, label, fn] of RENDER_ACCEPT) it(`${id}: ${label}`, fn);
});

// ===== renderLedgerCurrencyReport 拒绝 RT1–RT2（2 条） =====
const RENDER_REJECT_RT = [
  ['RT1', 'options null → SLC-MT1 逐字委托', () =>
    assertThrowsExact(
      () => renderLedgerCurrencyReport([], null),
      TypeError,
      'summarizeLedgerCurrency: options must be an object (if provided), got null',
    )],
  ['RT2', 'digits 非整数（非空 entries，formatMoney MT 逐字）', () =>
    assertThrowsExact(
      () => renderLedgerCurrencyReport([{ category: 'a', amount: 1 }], { base: 'CNY', digits: 'x' }),
      RangeError,
      'formatMoney: digits must be an integer between 0 and 6',
    )],
];

describe('renderLedgerCurrencyReport — 拒绝向量 RT1–RT2（2 条）', () => {
  for (const [id, label, fn] of RENDER_REJECT_RT) it(`${id}: ${label}`, fn);
});

// ===== renderLedgerCurrencyReport 拒绝 RR1–RR2（2 条） =====
const RENDER_REJECT_RR = [
  ['RR1', '未知键 shares（SLC-MT2）', () =>
    assertThrowsExact(
      () => renderLedgerCurrencyReport([], { base: 'CNY', shares: true }),
      RangeError,
      'summarizeLedgerCurrency: unknown option key(s): "shares"',
    )],
  ['RR2', '空 entries + digits 非法（Total 行触发，同 RT2）', () =>
    assertThrowsExact(
      () => renderLedgerCurrencyReport([], { base: 'CNY', digits: 'x' }),
      RangeError,
      'formatMoney: digits must be an integer between 0 and 6',
    )],
];

describe('renderLedgerCurrencyReport — 拒绝向量 RR1–RR2（2 条）', () => {
  for (const [id, label, fn] of RENDER_REJECT_RR) it(`${id}: ${label}`, fn);
});

// ===== 非钉定向量补充守卫（D2–D11 语义细节，不计入 69 向量计数） =====
describe('D2–D11 补充守卫（非钉定向量）', () => {
  it('D2-6 rates: [] 按 object 合法 → 缺汇率落 F014 MT7（非 SLC-MT5）', () => {
    assertThrowsExact(
      () => summarizeLedgerCurrency(
        [{ category: 'a', amount: 1, currency: 'USD' }],
        { base: 'CNY', rates: [] },
      ),
      RangeError,
      'convertCurrency: missing exchange rate "USD" -> "CNY"',
    );
  });

  it('D5 整数样键按 JS 枚举规则升序前置（Object.fromEntries 后枚举顺序）', () => {
    const result = summarizeLedgerCurrency(
      [
        { category: 'a', amount: 1, currency: '10' },
        { category: 'a', amount: 1, currency: '2' },
      ],
      { base: 'CNY', rates: { 10: { CNY: 1 }, 2: { CNY: 1 } } },
    );
    assert.deepEqual(Object.keys(result.byCurrency), ['2', '10']);
  });

  it('D3 currency 门后置不会掩盖更早条目的 currency 错误（首个非法索引即抛）', () => {
    assertThrowsExact(
      () => summarizeLedgerCurrency(
        [{ category: 'a', amount: 1, currency: 123 }, { category: 'b', amount: 1, currency: 456 }],
        { base: 'CNY' },
      ),
      TypeError,
      'summarizeLedgerCurrency: entries[0].currency must be a string (got 123)',
    );
  });

  it('D9 parseLedgerCurrencyCsv 中间空行跳过但占行号', () => {
    assertThrowsExact(
      () => parseLedgerCurrencyCsv('a,1,CNY\n\nb,2'),
      RangeError,
      'parseLedgerCurrencyCsv: line 3 expects exactly 3 columns (category,amount,currency), got 2',
    );
    assert.deepEqual(parseLedgerCurrencyCsv('a,1,CNY\n\nb,2,USD'), [
      { category: 'a', amount: 1, currency: 'CNY' },
      { category: 'b', amount: 2, currency: 'USD' },
    ]);
  });

  it('D11 分类/币种行缩进与 By Currency 恒存在', () => {
    assert.equal(
      renderLedgerCurrencyReport([{ category: 'x', amount: 1 }], { base: 'CNY' }),
      'Ledger Currency Report\n  x: ¥1.00\n  Total: ¥1.00\nBy Currency\n  CNY: 1.00 (¥1.00)\n',
    );
  });
});

// ===== 层级 2：CLI 冒烟向量 C1–C9（spawnSync 真进程 = 真实入口 E2E） =====
const cliPath = fileURLToPath(new URL('../scripts/ledger-currency-report.mjs', import.meta.url));
const tmpDir = mkdtempSync(join(tmpdir(), 'ledger-currency-'));
after(() => rmSync(tmpDir, { recursive: true, force: true }));

let fileSeq = 0;
function writeFixture(content, ext = 'csv') {
  fileSeq += 1;
  const filePath = join(tmpDir, `fixture-${fileSeq}.${ext}`);
  writeFileSync(filePath, content, 'utf8');
  return filePath;
}

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8', ...options });
}

const USAGE = 'usage: node scripts/ledger-currency-report.mjs <file.csv> <base> [rates.json]\n';
const REPORT_RA1 = 'Ledger Currency Report\n  a: ¥28.00\n  b: ¥2.00\n  Total: ¥30.00\nBy Currency\n  CNY: 2.00 (¥2.00)\n  USD: 4.00 (¥28.00)\n';
const REPORT_EMPTY = 'Ledger Currency Report\n  Total: ¥0.00\nBy Currency\n';

const CLI_TESTS = [
  ['C1: 参数数 0/1/4 → usage 单行 stderr + exit 2', () => {
    for (const args of [[], ['data.csv'], ['a.csv', 'CNY', 'r.json', 'extra']]) {
      const result = runCli(args);
      assert.equal(result.status, 2);
      assert.equal(result.stdout, '');
      assert.equal(result.stderr, USAGE);
    }
  }],
  ['C2: CSV 文件不存在 → cannot read file + exit 1', () => {
    const result = runCli(['/nonexistent/f018-nope.csv', 'CNY']);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^ledger-currency-report: cannot read file: .+\n$/);
  }],
  ['C3: rates 文件不存在 → cannot read rates + exit 1', () => {
    const file = writeFixture('a,1,CNY\n');
    const result = runCli([file, 'CNY', '/nonexistent/f018-rates.json']);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^ledger-currency-report: cannot read rates: .+\n$/);
  }],
  ['C4: rates JSON 非法 → invalid rates JSON: ... + exit 1', () => {
    const csv = writeFixture('a,1,CNY\n');
    const rates = writeFixture('{bad', 'json');
    const result = runCli([csv, 'CNY', rates]);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^ledger-currency-report: invalid rates JSON: .+\n$/);
  }],
  ['C5: 快乐路径 混币种 CSV + rates.json → stdout 逐字节报表 + exit 0', () => {
    const csv = writeFixture('a,1,USD\nb,2,CNY\na,3,USD\n');
    const rates = writeFixture('{"USD":{"CNY":7.0}}', 'json');
    const result = runCli([csv, 'CNY', rates]);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, REPORT_RA1);
  }],
  ['C6: 无 rates.json + 全 base currency → 成功（恒等不查表）', () => {
    const csv = writeFixture('a,1,CNY\nb,2,CNY\n');
    const result = runCli([csv, 'CNY']);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(
      result.stdout,
      'Ledger Currency Report\n  a: ¥1.00\n  b: ¥2.00\n  Total: ¥3.00\nBy Currency\n  CNY: 3.00 (¥3.00)\n',
    );
  }],
  ['C7: 外币 + 无 rates.json → exit 1，stderr 含 F014 MT7 逐字', () => {
    const csv = writeFixture('a,1,USD\n');
    const result = runCli([csv, 'CNY']);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, 'ledger-currency-report: convertCurrency: missing exchange rate "USD" -> "CNY"\n');
  }],
  ['C8: 空 CSV 文件 → 最小报表 exit 0', () => {
    const csv = writeFixture('');
    const result = runCli([csv, 'CNY']);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, REPORT_EMPTY);
  }],
  ['C9: CSV 非法（空 currency）→ exit 1，stderr 含 PLC-MT4 逐字', () => {
    const csv = writeFixture('a,1,\n');
    const result = runCli([csv, 'CNY']);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(
      result.stderr,
      'ledger-currency-report: parseLedgerCurrencyCsv: line 1 currency must be a non-empty string\n',
    );
  }],
];

describe('scripts/ledger-currency-report.mjs — CLI 冒烟向量 C1–C9（9 条，spawnSync 真进程）', () => {
  for (const [name, fn] of CLI_TESTS) it(name, fn);
});

// ===== 计数锁：14 + 10 + 6 + 3 + 8 + 2 + 7 + 6 + 2 + 2 + 9 = 69 =====
describe('钉定向量计数四处一致（F004 P2#1 / F007 教训）', () => {
  it('A 14 / T 10 / R 6 / 顺序守卫 3 / PA 8 / PT 2 / PR 7 / RA 6 / RT 2 / RR 2 / CLI 9 = 69', () => {
    assert.equal(ACCEPT_SUM.length, 14);
    assert.equal(REJECT_SUM_TYPE.length, 10);
    assert.equal(REJECT_SUM_RANGE.length, 6);
    assert.equal(ORDER_GUARDS.length, 3);
    assert.equal(PARSE_ACCEPT.length, 8);
    assert.equal(PARSE_REJECT_TYPE.length, 2);
    assert.equal(PARSE_REJECT_RANGE.length, 7);
    assert.equal(RENDER_ACCEPT.length, 6);
    assert.equal(RENDER_REJECT_RT.length, 2);
    assert.equal(RENDER_REJECT_RR.length, 2);
    assert.equal(CLI_TESTS.length, 9);
    const total = ACCEPT_SUM.length + REJECT_SUM_TYPE.length + REJECT_SUM_RANGE.length
      + ORDER_GUARDS.length + PARSE_ACCEPT.length + PARSE_REJECT_TYPE.length
      + PARSE_REJECT_RANGE.length + RENDER_ACCEPT.length + RENDER_REJECT_RT.length
      + RENDER_REJECT_RR.length + CLI_TESTS.length;
    assert.equal(total, 69);
  });
});
