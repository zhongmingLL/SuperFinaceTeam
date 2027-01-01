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
  sortLedgerCurrency,
} from '../src/ledger-currency.js';
import { filterLedger } from '../src/ledger-filter.js';

// 钉定契约向量表（docs/features/F019-multi-currency-filter-sort.md，@ f405e04 +
// impl fresh 实测 errata 见 doc）——唯一对表基准。
// S-A1–A12（12）+ S-T1–T8（8）+ S-R1–R10（10）
// + SA-A1–A5（5）+ SA-R1–R5（5）+ RA-A1–A3（3）+ K-A1–A4（4）
// + CLI C1–C13（13，spawnSync 真进程） = 60 向量，逐字断言。
// 自产错误消息 = MT1–MT15 逐字；委托错误（summarize / convertCurrency / filterLedger）
// 逐字传播；CLI 再统一加 `ledger-currency-report: ` 前缀内嵌（不 re-prefix）。

const R = { USD: { CNY: 7 }, EUR: { CNY: 8 }, JPY: { CNY: 0.5 } };

function assertThrowsExact(call, Ctor, message) {
  assert.throws(call, (err) => {
    assert.ok(err instanceof Ctor, `应为 ${Ctor.name}，实得 ${err?.constructor?.name}: ${err?.message}`);
    assert.equal(err.message, message);
    return true;
  });
}

// ===== sortLedgerCurrency 接受 S-A1–A12（12 条） =====
const SORT_MIX = [
  { category: 'u', amount: 1, currency: 'USD' }, // 7
  { category: 'e', amount: 2, currency: 'EUR' }, // 16
  { category: 'j', amount: 10, currency: 'JPY' }, // 5
  { category: 'c', amount: 9, currency: 'CNY' }, // 9
];

const STABLE = [
  { category: 'first', amount: 1, currency: 'USD' }, // 7
  { category: 'second', amount: 7, currency: 'CNY' }, // 7
  { category: 'third', amount: 14, currency: 'JPY' }, // 7
  { category: 'big', amount: 3, currency: 'USD' }, // 21
];

const S_ACCEPT = [
  ['S-A1', '混币种 asc：按 base 折算额升序（手算值 5/7/9/16）', () => {
    const result = sortLedgerCurrency(SORT_MIX, { base: 'CNY', rates: R });
    assert.deepEqual(result.map((entry) => entry.category), ['j', 'u', 'c', 'e']);
    assert.equal(result[0], SORT_MIX[2]);
    assert.equal(result[1], SORT_MIX[0]);
    assert.equal(result[2], SORT_MIX[3]);
    assert.equal(result[3], SORT_MIX[1]);
  }],
  ['S-A2', '同数据 desc：精确逆序', () => {
    const result = sortLedgerCurrency(SORT_MIX, { base: 'CNY', rates: R, sort: 'desc' });
    assert.deepEqual(result.map((entry) => entry.category), ['e', 'c', 'u', 'j']);
    assert.equal(result[0], SORT_MIX[1]);
    assert.equal(result[3], SORT_MIX[2]);
  }],
  ['S-A3', '稳定性 asc：等折算额保持输入序', () => {
    const result = sortLedgerCurrency(STABLE, { base: 'CNY', rates: R, sort: 'asc' });
    assert.deepEqual(result.map((entry) => entry.category), ['first', 'second', 'third', 'big']);
    assert.deepEqual(
      result,
      [STABLE[0], STABLE[1], STABLE[2], STABLE[3]],
    );
  }],
  ['S-A4', '稳定性 desc：tie 仍保持输入序（不反转）', () => {
    const result = sortLedgerCurrency(STABLE, { base: 'CNY', rates: R, sort: 'desc' });
    assert.deepEqual(result.map((entry) => entry.category), ['big', 'first', 'second', 'third']);
    assert.equal(result[1], STABLE[0]);
    assert.equal(result[2], STABLE[1]);
    assert.equal(result[3], STABLE[2]);
  }],
  ['S-A5', '-0 vs +0 tie → 输入序（asc/desc 各验，Object.is 保留 -0）', () => {
    const negFirst = [
      { category: 'neg', amount: -0, currency: 'CNY' },
      { category: 'pos', amount: 0, currency: 'CNY' },
    ];
    for (const sort of ['asc', 'desc']) {
      const result = sortLedgerCurrency(negFirst, { base: 'CNY', sort });
      assert.equal(result[0], negFirst[0]);
      assert.equal(result[1], negFirst[1]);
      assert.ok(Object.is(result[0].amount, -0));
    }
    const posFirst = [
      { category: 'pos', amount: 0, currency: 'CNY' },
      { category: 'neg', amount: -0, currency: 'CNY' },
    ];
    for (const sort of ['asc', 'desc']) {
      const result = sortLedgerCurrency(posFirst, { base: 'CNY', sort });
      assert.equal(result[0], posFirst[0]);
      assert.equal(result[1], posFirst[1]);
    }
  }],
  ['S-A6', '-Infinity 对（F014 负侧字面语义）→ tie → 输入序，关系比较无 NaN', () => {
    const negInfEntries = [
      { category: 'a', amount: -100, currency: 'USD' }, // -Infinity
      { category: 'b', amount: -200, currency: 'USD' }, // -Infinity
      { category: 'c', amount: 1, currency: 'CNY' }, // 1
    ];
    const rates = { USD: { CNY: 1e308 } };
    const asc = sortLedgerCurrency(negInfEntries, { base: 'CNY', rates });
    assert.equal(asc[0], negInfEntries[0]);
    assert.equal(asc[1], negInfEntries[1]);
    assert.equal(asc[2], negInfEntries[2]);
    const desc = sortLedgerCurrency(negInfEntries, { base: 'CNY', rates, sort: 'desc' });
    assert.equal(desc[0], negInfEntries[2]);
    assert.equal(desc[1], negInfEntries[0]);
    assert.equal(desc[2], negInfEntries[1]);
  }],
  ['S-A7', '缺 currency → 视为 base（恒等短路，无需 rates）', () => {
    const entries = [
      { category: 'a', amount: 5 },
      { category: 'b', amount: 3, currency: 'CNY' },
      { category: 'c', amount: 10 },
    ];
    const result = sortLedgerCurrency(entries, { base: 'CNY' });
    assert.equal(result[0], entries[1]);
    assert.equal(result[1], entries[0]);
    assert.equal(result[2], entries[2]);
  }],
  ['S-A8', '同币种恒等短路：rates 缺失仍可排', () => {
    const entries = [
      { category: 'a', amount: 3, currency: 'CNY' },
      { category: 'b', amount: 1, currency: 'CNY' },
      { category: 'c', amount: 2, currency: 'CNY' },
    ];
    const result = sortLedgerCurrency(entries, { base: 'CNY' });
    assert.deepEqual(result.map((entry) => entry.category), ['b', 'c', 'a']);
  }],
  ['S-A9', '空数组 → []', () => {
    assert.deepEqual(sortLedgerCurrency([], { base: 'CNY' }), []);
  }],
  ['S-A10', '单元素恒等（同引用）', () => {
    const entries = [{ category: 'x', amount: 1, currency: 'CNY' }];
    const result = sortLedgerCurrency(entries, { base: 'CNY' });
    assert.deepEqual(result, entries);
    assert.equal(result[0], entries[0]);
  }],
  ['S-A11', '纯度：新数组 + 同引用 + 输入 deep 快照不变', () => {
    const entries = SORT_MIX.map((entry) => ({ ...entry }));
    const snapshot = JSON.stringify(entries);
    const result = sortLedgerCurrency(entries, { base: 'CNY', rates: R });
    assert.notEqual(result, entries);
    assert.deepEqual(result.map((entry) => entry.category), ['j', 'u', 'c', 'e']);
    assert.equal(result[0], entries[2]);
    assert.equal(result[3], entries[1]);
    assert.deepEqual(entries, JSON.parse(snapshot));
    assert.deepEqual(entries.map((entry) => entry.category), ['u', 'e', 'j', 'c']);
  }],
  ['S-A12', '默认 sort 缺省 = 显式 asc（含 sort: undefined 同结果）', () => {
    const implicit = sortLedgerCurrency(SORT_MIX, { base: 'CNY', rates: R });
    const explicit = sortLedgerCurrency(SORT_MIX, { base: 'CNY', rates: R, sort: 'asc' });
    const undefinedSort = sortLedgerCurrency(SORT_MIX, { base: 'CNY', rates: R, sort: undefined });
    assert.deepEqual(implicit, explicit);
    assert.deepEqual(undefinedSort, explicit);
    assert.deepEqual(implicit.map((entry) => entry.category), ['j', 'u', 'c', 'e']);
  }],
];

describe('sortLedgerCurrency — 接受向量 S-A1–A12（12 条）逐字', () => {
  for (const [id, label, fn] of S_ACCEPT) it(`${id}: ${label}`, fn);
});

// ===== sortLedgerCurrency 拒绝 S-T1–T8（8 条，TypeError） =====
const S_REJECT_TYPE = [
  ['S-T1', 'entries 非数组（委托 summarize 逐字）', () =>
    assertThrowsExact(
      () => sortLedgerCurrency('x', { base: 'CNY' }),
      TypeError,
      'summarize: entries must be an array, got string',
    )],
  ['S-T2', 'entry 非 object（委托 summarize 逐字）', () =>
    assertThrowsExact(
      () => sortLedgerCurrency([null], { base: 'CNY' }),
      TypeError,
      'summarize: entries[0] must be a non-null object (not array), got object',
    )],
  ['S-T3', 'category 非法（委托 summarize 逐字）', () =>
    assertThrowsExact(
      () => sortLedgerCurrency([{ category: '', amount: 1 }], { base: 'CNY' }),
      TypeError,
      'summarize: entries[0].category must be a non-empty string',
    )],
  ['S-T4', 'amount 非有限（委托 summarize 逐字，NaN/Infinity）', () => {
    assertThrowsExact(
      () => sortLedgerCurrency([{ category: 'a', amount: NaN }], { base: 'CNY' }),
      TypeError,
      'summarize: entries[0].amount must be a finite number',
    );
    assertThrowsExact(
      () => sortLedgerCurrency([{ category: 'a', amount: Infinity }], { base: 'CNY' }),
      TypeError,
      'summarize: entries[0].amount must be a finite number',
    );
  }],
  ['S-T5', 'options null（MT1）', () =>
    assertThrowsExact(
      () => sortLedgerCurrency([], null),
      TypeError,
      'sortLedgerCurrency: options must be an object (if provided), got null',
    )],
  ['S-T6', 'options 非对象 string/number（MT1）', () => {
    assertThrowsExact(
      () => sortLedgerCurrency([], 'x'),
      TypeError,
      'sortLedgerCurrency: options must be an object (if provided), got string',
    );
    assertThrowsExact(
      () => sortLedgerCurrency([], 123),
      TypeError,
      'sortLedgerCurrency: options must be an object (if provided), got number',
    );
  }],
  ['S-T7', 'base 非 string（MT3，含缺省 undefined）', () => {
    assertThrowsExact(
      () => sortLedgerCurrency([], { base: 123 }),
      TypeError,
      'sortLedgerCurrency: options.base must be a string',
    );
    assertThrowsExact(
      () => sortLedgerCurrency([], {}),
      TypeError,
      'sortLedgerCurrency: options.base must be a string',
    );
  }],
  ['S-T8', 'sort 非 string（MT6，null/数字/布尔）', () => {
    for (const sort of [null, 1, true]) {
      assertThrowsExact(
        () => sortLedgerCurrency([], { base: 'CNY', sort }),
        TypeError,
        'sortLedgerCurrency: options.sort must be a string',
      );
    }
  }],
];

describe('sortLedgerCurrency — 拒绝向量 S-T1–T8（8 条，TypeError）', () => {
  for (const [id, label, fn] of S_REJECT_TYPE) it(`${id}: ${label}`, fn);
});

// ===== sortLedgerCurrency 拒绝 S-R1–R10（10 条，RangeError/TypeError） =====
const S_REJECT_RANGE = [
  ['S-R1', '未知键（单/多、插入序列出；MT2）', () => {
    assertThrowsExact(
      () => sortLedgerCurrency([], { base: 'CNY', ratse: {} }),
      RangeError,
      'sortLedgerCurrency: unknown option key(s): "ratse"',
    );
    assertThrowsExact(
      () => sortLedgerCurrency([], { base: 'CNY', z: 1, a: 2 }),
      RangeError,
      'sortLedgerCurrency: unknown option key(s): "z", "a"',
    );
  }],
  ['S-R2', 'base 空串（MT4）', () =>
    assertThrowsExact(
      () => sortLedgerCurrency([], { base: '' }),
      RangeError,
      'sortLedgerCurrency: options.base must be a non-empty string',
    )],
  ['S-R3', 'rates null（MT5）', () =>
    assertThrowsExact(
      () => sortLedgerCurrency([], { base: 'CNY', rates: null }),
      TypeError,
      'sortLedgerCurrency: options.rates must be an object',
    )],
  ['S-R4', 'rates 非对象 string/number（MT5）', () => {
    assertThrowsExact(
      () => sortLedgerCurrency([], { base: 'CNY', rates: 'x' }),
      TypeError,
      'sortLedgerCurrency: options.rates must be an object',
    );
    assertThrowsExact(
      () => sortLedgerCurrency([], { base: 'CNY', rates: 123 }),
      TypeError,
      'sortLedgerCurrency: options.rates must be an object',
    );
  }],
  ['S-R5', 'sort 非法值（MT7："ASC" / "ascending" / "desc " / "" 精确无 trim）', () => {
    for (const [bad, got] of [['ASC', '"ASC"'], ['ascending', '"ascending"'], ['desc ', '"desc "'], ['', '""']]) {
      assertThrowsExact(
        () => sortLedgerCurrency([], { base: 'CNY', sort: bad }),
        RangeError,
        `sortLedgerCurrency: options.sort must be "asc" or "desc", got ${got}`,
      );
    }
  }],
  ['S-R6', 'currency 非 string（MT8，含索引）', () => {
    assertThrowsExact(
      () => sortLedgerCurrency(
        [{ category: 'a', amount: 1, currency: 'CNY' }, { category: 'b', amount: 1, currency: 123 }],
        { base: 'CNY' },
      ),
      TypeError,
      'sortLedgerCurrency: entries[1].currency must be a string (got 123)',
    );
    assertThrowsExact(
      () => sortLedgerCurrency([{ category: 'a', amount: 1, currency: null }], { base: 'CNY' }),
      TypeError,
      'sortLedgerCurrency: entries[0].currency must be a string (got null)',
    );
  }],
  ['S-R7', 'currency 空串（MT9，含索引）', () =>
    assertThrowsExact(
      () => sortLedgerCurrency(
        [{ category: 'a', amount: 1, currency: 'CNY' }, { category: 'b', amount: 1, currency: '' }],
        { base: 'CNY' },
      ),
      RangeError,
      'sortLedgerCurrency: entries[1].currency must be a non-empty string',
    )],
  ['S-R8', '缺失汇率逐字（convertCurrency: 前缀不 re-prefix）', () =>
    assertThrowsExact(
      () => sortLedgerCurrency([{ category: 'a', amount: 1, currency: 'USD' }], { base: 'CNY' }),
      RangeError,
      'convertCurrency: missing exchange rate "USD" -> "CNY"',
    )],
  ['S-R9', '非法 rate 逐字（convertCurrency 前缀）', () =>
    assertThrowsExact(
      () => sortLedgerCurrency(
        [{ category: 'a', amount: 1, currency: 'USD' }],
        { base: 'CNY', rates: { USD: { CNY: 'x' } } },
      ),
      TypeError,
      'convertCurrency: rate "USD" -> "CNY" must be a finite number (got x)',
    )],
  ['S-R10', '门序守卫：①→②（entries 先于 options）/ ③→⑧（未知键先于 currency）/ ⑦→⑧（sort 先于 currency）', () => {
    assertThrowsExact(
      () => sortLedgerCurrency([{ category: '' }], null),
      TypeError,
      'summarize: entries[0].category must be a non-empty string',
    );
    assertThrowsExact(
      () => sortLedgerCurrency(
        [{ category: 'a', amount: 1, currency: '' }],
        { base: 'CNY', ratse: 1 },
      ),
      RangeError,
      'sortLedgerCurrency: unknown option key(s): "ratse"',
    );
    assertThrowsExact(
      () => sortLedgerCurrency(
        [{ category: 'a', amount: 1, currency: 123 }],
        { base: 'CNY', sort: 'ASC' },
      ),
      RangeError,
      'sortLedgerCurrency: options.sort must be "asc" or "desc", got "ASC"',
    );
  }],
];

describe('sortLedgerCurrency — 拒绝向量 S-R1–R10（10 条）', () => {
  for (const [id, label, fn] of S_REJECT_RANGE) it(`${id}: ${label}`, fn);
});

// ===== summarize/render sort 选项接受 SA-A1–A5（5 条） =====
const MIX = [
  { category: 'b', amount: 1, currency: 'USD' }, // 7
  { category: 'a', amount: 2, currency: 'USD' }, // 14
  { category: 'c', amount: 1, currency: 'EUR' }, // 8
  { category: 'd', amount: 8, currency: 'CNY' }, // 8
];

const SA_ACCEPT = [
  ['SA-A1', 'byCategory asc 值序（含并列 tie → UTF-16 升序）', () => {
    const result = summarizeLedgerCurrency(MIX, { base: 'CNY', rates: R, sort: 'asc' });
    assert.deepEqual(Object.keys(result.byCategory), ['b', 'c', 'd', 'a']);
    assert.equal(result.total, 37);
  }],
  ['SA-A2', 'byCategory desc 主序反转 + tie 不反转（UTF-16 升序）', () => {
    const result = summarizeLedgerCurrency(MIX, { base: 'CNY', rates: R, sort: 'desc' });
    assert.deepEqual(Object.keys(result.byCategory), ['a', 'c', 'd', 'b']);
    assert.equal(result.total, 37);
  }],
  ['SA-A3', 'byCurrency 按 baseAmount 同规则（Q3=A）+ tie 币种码 UTF-16（asc/desc）', () => {
    const asc = summarizeLedgerCurrency(MIX, { base: 'CNY', rates: R, sort: 'asc' });
    assert.deepEqual(Object.keys(asc.byCurrency), ['CNY', 'EUR', 'USD']);
    const desc = summarizeLedgerCurrency(MIX, { base: 'CNY', rates: R, sort: 'desc' });
    assert.deepEqual(Object.keys(desc.byCurrency), ['USD', 'CNY', 'EUR']);
  }],
  ['SA-A4', 'total 与全部数值不变（仅键序变化，deep 对照）', () => {
    const base = summarizeLedgerCurrency(MIX, { base: 'CNY', rates: R });
    const asc = summarizeLedgerCurrency(MIX, { base: 'CNY', rates: R, sort: 'asc' });
    const desc = summarizeLedgerCurrency(MIX, { base: 'CNY', rates: R, sort: 'desc' });
    assert.deepEqual(asc, base);
    assert.deepEqual(desc, base);
    assert.equal(base.total, 37);
    assert.deepEqual(base.byCategory, { a: 14, b: 7, c: 8, d: 8 });
    assert.deepEqual(base.byCurrency, {
      CNY: { amount: 8, baseAmount: 8 },
      EUR: { amount: 1, baseAmount: 8 },
      USD: { amount: 3, baseAmount: 21 },
    });
  }],
  ['SA-A5', '整数样键 JS 前置专钉（category "123" + sort desc/asc → 恒前置）', () => {
    const entries = [
      { category: '123', amount: 1, currency: 'CNY' }, // 1
      { category: 'a', amount: 100, currency: 'CNY' }, // 100
      { category: 'b', amount: 50, currency: 'CNY' }, // 50
    ];
    const desc = summarizeLedgerCurrency(entries, { base: 'CNY', sort: 'desc' });
    assert.deepEqual(Object.keys(desc.byCategory), ['123', 'a', 'b']);
    const asc = summarizeLedgerCurrency(entries, { base: 'CNY', sort: 'asc' });
    assert.deepEqual(Object.keys(asc.byCategory), ['123', 'b', 'a']);
  }],
];

describe('summarizeLedgerCurrency sort — 接受向量 SA-A1–A5（5 条）', () => {
  for (const [id, label, fn] of SA_ACCEPT) it(`${id}: ${label}`, fn);
});

// ===== summarize/render sort 选项拒绝 SA-R1–R5（5 条） =====
const SA_REJECT = [
  ['SA-R1', 'sort 类型门（MT10，null/数字/布尔）', () => {
    for (const sort of [null, 1, true]) {
      assertThrowsExact(
        () => summarizeLedgerCurrency([], { base: 'CNY', sort }),
        TypeError,
        'summarizeLedgerCurrency: options.sort must be a string',
      );
    }
  }],
  ['SA-R2', 'sort 非法值（MT11："ASC" / "desc " / ""）', () => {
    for (const [bad, got] of [['ASC', '"ASC"'], ['desc ', '"desc "'], ['', '""']]) {
      assertThrowsExact(
        () => summarizeLedgerCurrency([], { base: 'CNY', sort: bad }),
        RangeError,
        `summarizeLedgerCurrency: options.sort must be "asc" or "desc", got ${got}`,
      );
    }
  }],
  ['SA-R3', 'render 携带 summarizeLedgerCurrency 前缀（不 re-prefix，类型/值两门）', () => {
    assertThrowsExact(
      () => renderLedgerCurrencyReport([], { base: 'CNY', sort: null }),
      TypeError,
      'summarizeLedgerCurrency: options.sort must be a string',
    );
    assertThrowsExact(
      () => renderLedgerCurrencyReport([], { base: 'CNY', sort: 'ASC' }),
      RangeError,
      'summarizeLedgerCurrency: options.sort must be "asc" or "desc", got "ASC"',
    );
  }],
  ['SA-R4', '未知键门仍列出非 {base,rates,sort} 键（summarize 与 render）', () => {
    assertThrowsExact(
      () => summarizeLedgerCurrency([], { base: 'CNY', sort: 'asc', z: 1, a: 2 }),
      RangeError,
      'summarizeLedgerCurrency: unknown option key(s): "z", "a"',
    );
    assertThrowsExact(
      () => renderLedgerCurrencyReport([], { base: 'CNY', sort: 'asc', shares: true }),
      RangeError,
      'summarizeLedgerCurrency: unknown option key(s): "shares"',
    );
  }],
  ['SA-R5', '默认路径字节兼容（无 sort / sort: undefined = F018 RA1 逐字节 + UTF-16 键序）', () => {
    const mixed = [
      { category: 'a', amount: 1, currency: 'USD' },
      { category: 'b', amount: 2, currency: 'CNY' },
      { category: 'a', amount: 3, currency: 'USD' },
    ];
    const rates = { USD: { CNY: 7.0 } };
    const expectedReport = 'Ledger Currency Report\n  a: ¥28.00\n  b: ¥2.00\n  Total: ¥30.00\nBy Currency\n  CNY: 2.00 (¥2.00)\n  USD: 4.00 (¥28.00)\n';
    assert.equal(renderLedgerCurrencyReport(mixed, { base: 'CNY', rates }), expectedReport);
    assert.equal(renderLedgerCurrencyReport(mixed, { base: 'CNY', rates, sort: undefined }), expectedReport);
    const summary = summarizeLedgerCurrency(mixed, { base: 'CNY', rates });
    assert.deepEqual(Object.keys(summary.byCategory), ['a', 'b']);
    assert.deepEqual(Object.keys(summary.byCurrency), ['CNY', 'USD']);
    const summaryUndefined = summarizeLedgerCurrency(mixed, { base: 'CNY', rates, sort: undefined });
    assert.deepEqual(Object.keys(summaryUndefined.byCategory), ['a', 'b']);
    assert.deepEqual(Object.keys(summaryUndefined.byCurrency), ['CNY', 'USD']);
  }],
];

describe('summarize/render sort — 拒绝向量 SA-R1–R5（5 条）', () => {
  for (const [id, label, fn] of SA_REJECT) it(`${id}: ${label}`, fn);
});

// ===== render 行序接受 RA-A1–A3（3 条） =====
const RA_ACCEPT = [
  ['RA-A1', 'render sort asc/desc 行序（分类区 + 币种区，字节钉定）', () => {
    assert.equal(
      renderLedgerCurrencyReport(MIX, { base: 'CNY', rates: R, sort: 'asc' }),
      'Ledger Currency Report\n  b: ¥7.00\n  c: ¥8.00\n  d: ¥8.00\n  a: ¥14.00\n  Total: ¥37.00\nBy Currency\n  CNY: 8.00 (¥8.00)\n  EUR: 1.00 (¥8.00)\n  USD: 3.00 (¥21.00)\n',
    );
    assert.equal(
      renderLedgerCurrencyReport(MIX, { base: 'CNY', rates: R, sort: 'desc' }),
      'Ledger Currency Report\n  a: ¥14.00\n  c: ¥8.00\n  d: ¥8.00\n  b: ¥7.00\n  Total: ¥37.00\nBy Currency\n  USD: 3.00 (¥21.00)\n  CNY: 8.00 (¥8.00)\n  EUR: 1.00 (¥8.00)\n',
    );
  }],
  ['RA-A2', 'render + 整数样键前置（category "123" 与 currency "123" 字节钉定）', () => {
    const entries = [
      { category: '123', amount: 1, currency: 'CNY' }, // 1
      { category: 'a', amount: 100, currency: 'CNY' }, // 100
      { category: 'b', amount: 50, currency: '123' }, // 50
    ];
    const rates = { 123: { CNY: 1 } };
    assert.equal(
      renderLedgerCurrencyReport(entries, { base: 'CNY', rates, sort: 'desc' }),
      'Ledger Currency Report\n  123: ¥1.00\n  a: ¥100.00\n  b: ¥50.00\n  Total: ¥151.00\nBy Currency\n  123: 50.00 (¥50.00)\n  CNY: 101.00 (¥101.00)\n',
    );
  }],
  ['RA-A3', 'render + symbol/digits 与 sort 正交组合字节钉定', () => {
    const mixed = [
      { category: 'a', amount: 1, currency: 'USD' },
      { category: 'b', amount: 2, currency: 'CNY' },
      { category: 'a', amount: 3, currency: 'USD' },
    ];
    const rates = { USD: { CNY: 7.0 } };
    assert.equal(
      renderLedgerCurrencyReport(mixed, { base: 'CNY', rates, sort: 'asc', symbol: false, digits: 0 }),
      'Ledger Currency Report\n  b: 2\n  a: 28\n  Total: 30\nBy Currency\n  CNY: 2 (2)\n  USD: 4 (28)\n',
    );
  }],
];

describe('renderLedgerCurrencyReport sort — 接受向量 RA-A1–A3（3 条）', () => {
  for (const [id, label, fn] of RA_ACCEPT) it(`${id}: ${label}`, fn);
});

// ===== 组合面 K-A1–A4（4 条：filterLedger → sortLedgerCurrency → summarize/render） =====
const K_RATES = { USD: { CNY: 7 }, JPY: { CNY: 0.5 } };
const K_ENTRIES = [
  { category: 'food', amount: 1, currency: 'USD' }, // 7 (e0)
  { category: 'travel', amount: 2, currency: 'CNY' }, // 2 (e1)
  { category: 'food', amount: 7, currency: 'CNY' }, // 7 (e2)
  { category: 'food', amount: 3, currency: 'USD' }, // 21 (e3)
  { category: 'food', amount: 2, currency: 'JPY' }, // 1 (e4)
];

const K_PIPELINE = [
  ['K-A1', 'filterLedger(entries,{category}) → summarizeLedgerCurrency（过滤集聚合正确）', () => {
    const filtered = filterLedger(K_ENTRIES, { category: 'food' });
    const summary = summarizeLedgerCurrency(filtered, { base: 'CNY', rates: K_RATES });
    assert.deepEqual(summary, {
      byCategory: { food: 36 },
      total: 36,
      byCurrency: {
        USD: { amount: 4, baseAmount: 28 },
        CNY: { amount: 7, baseAmount: 7 },
        JPY: { amount: 2, baseAmount: 1 },
      },
    });
    assert.deepEqual(Object.keys(summary.byCurrency), ['CNY', 'JPY', 'USD']);
  }],
  ['K-A2', 'filterLedger → sortLedgerCurrency（稳定性以过滤后序为准）', () => {
    const filtered = filterLedger(K_ENTRIES, { category: 'food' });
    const sorted = sortLedgerCurrency(filtered, { base: 'CNY', rates: K_RATES, sort: 'asc' });
    assert.equal(sorted[0], K_ENTRIES[4]); // 1
    assert.equal(sorted[1], K_ENTRIES[0]); // 7 (tie, 过滤后输入序在前)
    assert.equal(sorted[2], K_ENTRIES[2]); // 7
    assert.equal(sorted[3], K_ENTRIES[3]); // 21
    assert.deepEqual(filtered.map((entry) => entry.amount), [1, 7, 3, 2]);
  }],
  ['K-A3', 'filterLedger → renderLedgerCurrencyReport（报表 = 过滤集）', () => {
    const filtered = filterLedger(K_ENTRIES, { category: 'food' });
    assert.equal(
      renderLedgerCurrencyReport(filtered, { base: 'CNY', rates: K_RATES }),
      'Ledger Currency Report\n  food: ¥36.00\n  Total: ¥36.00\nBy Currency\n  CNY: 7.00 (¥7.00)\n  JPY: 2.00 (¥1.00)\n  USD: 4.00 (¥28.00)\n',
    );
  }],
  ['K-A4', 'filterLedger → sortLedgerCurrency → renderLedgerCurrencyReport 全管道（README/guide 同源）', () => {
    const filtered = filterLedger(K_ENTRIES, { category: 'food' });
    const sorted = sortLedgerCurrency(filtered, { base: 'CNY', rates: K_RATES, sort: 'desc' });
    assert.equal(sorted[0], K_ENTRIES[3]); // 21
    assert.equal(sorted[1], K_ENTRIES[0]); // 7
    assert.equal(sorted[2], K_ENTRIES[2]); // 7 (tie 不反转)
    assert.equal(sorted[3], K_ENTRIES[4]); // 1
    assert.equal(
      renderLedgerCurrencyReport(sorted, { base: 'CNY', rates: K_RATES, sort: 'desc' }),
      'Ledger Currency Report\n  food: ¥36.00\n  Total: ¥36.00\nBy Currency\n  USD: 4.00 (¥28.00)\n  CNY: 7.00 (¥7.00)\n  JPY: 2.00 (¥1.00)\n',
    );
  }],
];

describe('组合面 filterLedger → sortLedgerCurrency/summarize/render — K-A1–A4（4 条）', () => {
  for (const [id, label, fn] of K_PIPELINE) it(`${id}: ${label}`, fn);
});

// ===== 层级 2：CLI 向量 C1–C13（spawnSync 真进程 = 真实入口 E2E） =====
const cliPath = fileURLToPath(new URL('../scripts/ledger-currency-report.mjs', import.meta.url));
const tmpDir = mkdtempSync(join(tmpdir(), 'ledger-currency-sort-'));
after(() => rmSync(tmpDir, { recursive: true, force: true }));

let fileSeq = 0;
function writeFixture(content, ext = 'csv') {
  fileSeq += 1;
  const filePath = join(tmpDir, `fixture-${fileSeq}.${ext}`);
  writeFileSync(filePath, content, 'utf8');
  return filePath;
}

function runCli(args) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });
}

const USAGE = 'usage: node scripts/ledger-currency-report.mjs <file.csv> <base> [rates.json]\n';
const REPORT_F018_RA1 = 'Ledger Currency Report\n  a: ¥28.00\n  b: ¥2.00\n  Total: ¥30.00\nBy Currency\n  CNY: 2.00 (¥2.00)\n  USD: 4.00 (¥28.00)\n';
const REPORT_EMPTY = 'Ledger Currency Report\n  Total: ¥0.00\nBy Currency\n';
const REPORT_SORT_ASC = 'Ledger Currency Report\n  b: ¥2.00\n  c: ¥3.00\n  a: ¥21.00\n  Total: ¥26.00\nBy Currency\n  CNY: 5.00 (¥5.00)\n  USD: 3.00 (¥21.00)\n';
const REPORT_SORT_DESC = 'Ledger Currency Report\n  a: ¥21.00\n  c: ¥3.00\n  b: ¥2.00\n  Total: ¥26.00\nBy Currency\n  USD: 3.00 (¥21.00)\n  CNY: 5.00 (¥5.00)\n';

const CLI_TESTS = [
  ['C1: 无 flag 默认路径 = F018 输出逐字节（兼容锚）', () => {
    const csv = writeFixture('a,1,USD\nb,2,CNY\na,3,USD\n');
    const rates = writeFixture('{"USD":{"CNY":7.0}}', 'json');
    const result = runCli([csv, 'CNY', rates]);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, REPORT_F018_RA1);
  }],
  ['C2: --category 过滤生效（报表 = 过滤集，exit 0）', () => {
    const csv = writeFixture('b,2,CNY\na,1,USD\nc,3,CNY\na,2,USD\n');
    const rates = writeFixture('{"USD":{"CNY":7.0}}', 'json');
    const result = runCli([csv, 'CNY', rates, '--category', 'a']);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(
      result.stdout,
      'Ledger Currency Report\n  a: ¥21.00\n  Total: ¥21.00\nBy Currency\n  USD: 3.00 (¥21.00)\n',
    );
  }],
  ['C3: --category "" 空查询 → 空分类区报表逐字节 exit 0', () => {
    const csv = writeFixture('b,2,CNY\na,1,USD\nc,3,CNY\na,2,USD\n');
    const rates = writeFixture('{"USD":{"CNY":7.0}}', 'json');
    const result = runCli([csv, 'CNY', rates, '--category', '']);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, REPORT_EMPTY);
  }],
  ['C4: --sort asc 报表字节钉定', () => {
    const csv = writeFixture('b,2,CNY\na,1,USD\nc,3,CNY\na,2,USD\n');
    const rates = writeFixture('{"USD":{"CNY":7.0}}', 'json');
    const result = runCli([csv, 'CNY', rates, '--sort', 'asc']);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, REPORT_SORT_ASC);
  }],
  ['C5: --sort desc 报表字节钉定', () => {
    const csv = writeFixture('b,2,CNY\na,1,USD\nc,3,CNY\na,2,USD\n');
    const rates = writeFixture('{"USD":{"CNY":7.0}}', 'json');
    const result = runCli([csv, 'CNY', rates, '--sort', 'desc']);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, REPORT_SORT_DESC);
  }],
  ['C6: --category X --sort desc + rates.json 组合 exit 0 字节钉定', () => {
    const csv = writeFixture('a,1,USD\na,2,CNY\na,1,EUR\nb,5,CNY\n');
    const rates = writeFixture('{"USD":{"CNY":7},"EUR":{"CNY":8}}', 'json');
    const result = runCli([csv, 'CNY', rates, '--category', 'a', '--sort', 'desc']);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(
      result.stdout,
      'Ledger Currency Report\n  a: ¥17.00\n  Total: ¥17.00\nBy Currency\n  EUR: 1.00 (¥8.00)\n  USD: 1.00 (¥7.00)\n  CNY: 2.00 (¥2.00)\n',
    );
  }],
  ['C7: 未知 flag --foo → MT12 exit 2', () => {
    const csv = writeFixture('a,1,CNY\n');
    const result = runCli([csv, 'CNY', '--foo']);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, 'ledger-currency-report: unknown option: --foo\n');
  }],
  ['C8: --sort=desc 整体视为未知 option → MT12 exit 2', () => {
    const csv = writeFixture('a,1,CNY\n');
    const result = runCli([csv, 'CNY', '--sort=desc']);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, 'ledger-currency-report: unknown option: --sort=desc\n');
  }],
  ['C9: --category / --sort 缺值 → MT13 exit 2', () => {
    const csv = writeFixture('a,1,CNY\n');
    for (const [flag, message] of [
      ['--category', 'ledger-currency-report: option --category requires a value\n'],
      ['--sort', 'ledger-currency-report: option --sort requires a value\n'],
    ]) {
      const result = runCli([csv, 'CNY', flag]);
      assert.equal(result.status, 2);
      assert.equal(result.stdout, '');
      assert.equal(result.stderr, message);
    }
  }],
  ['C10: 重复 flag → MT14 exit 2', () => {
    const csv = writeFixture('a,1,CNY\n');
    const categoryDup = runCli([csv, 'CNY', '--category', 'a', '--category', 'b']);
    assert.equal(categoryDup.status, 2);
    assert.equal(categoryDup.stdout, '');
    assert.equal(categoryDup.stderr, 'ledger-currency-report: duplicate option: --category\n');
    const sortDup = runCli([csv, 'CNY', '--sort', 'asc', '--sort', 'desc']);
    assert.equal(sortDup.status, 2);
    assert.equal(sortDup.stdout, '');
    assert.equal(sortDup.stderr, 'ledger-currency-report: duplicate option: --sort\n');
  }],
  ['C11: flag 前置（--sort desc file base）→ usage 行逐字节 exit 2', () => {
    const csv = writeFixture('a,1,CNY\n');
    const result = runCli(['--sort', 'desc', csv, 'CNY']);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, USAGE);
  }],
  ['C12: flag 区杂散 token（file base --sort desc extra）→ usage 行逐字节 exit 2', () => {
    const csv = writeFixture('a,1,CNY\n');
    const result = runCli([csv, 'CNY', '--sort', 'desc', 'extra']);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, USAGE);
  }],
  ['C13: --sort ASC 值语义 → exit 1 + summarizeLedgerCurrency 前缀逐字', () => {
    const csv = writeFixture('a,1,CNY\n');
    const result = runCli([csv, 'CNY', '--sort', 'ASC']);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(
      result.stderr,
      'ledger-currency-report: summarizeLedgerCurrency: options.sort must be "asc" or "desc", got "ASC"\n',
    );
  }],
];

describe('scripts/ledger-currency-report.mjs — CLI 向量 C1–C13（13 条，spawnSync 真进程）', () => {
  for (const [name, fn] of CLI_TESTS) it(name, fn);
});

// ===== 非钉定向量补充守卫（不计入 60 向量计数） =====
describe('F019 补充守卫（非钉定向量）', () => {
  it('D6 flag 值可为 -- 开头：--sort --category → 值 "--category"（exit 1 值语义）', () => {
    const csv = writeFixture('a,1,CNY\n');
    const result = runCli([csv, 'CNY', '--sort', '--category']);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(
      result.stderr,
      'ledger-currency-report: summarizeLedgerCurrency: options.sort must be "asc" or "desc", got "--category"\n',
    );
  });

  it('D6 flag 值可为 -- 开头：--category --sort → 值 "--sort" 过滤空集 exit 0', () => {
    const csv = writeFixture('a,1,CNY\n');
    const result = runCli([csv, 'CNY', '--category', '--sort']);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, REPORT_EMPTY);
  });

  it('D2-② 数组按 object 合法（sortLedgerCurrency options=[] → MT3 base 门，非 MT1）', () => {
    assertThrowsExact(
      () => sortLedgerCurrency([], []),
      TypeError,
      'sortLedgerCurrency: options.base must be a string',
    );
  });

  it('D2-⑥ rates: [] 按 object 合法 → 缺汇率落 convertCurrency MT7', () => {
    assertThrowsExact(
      () => sortLedgerCurrency(
        [{ category: 'a', amount: 1, currency: 'USD' }],
        { base: 'CNY', rates: [] },
      ),
      RangeError,
      'convertCurrency: missing exchange rate "USD" -> "CNY"',
    );
  });

  it('D3 关系比较器：-Infinity 与有限值混合 desc 不产生 NaN（非相邻顺序稳定）', () => {
    const entries = [
      { category: 'finite', amount: 2, currency: 'CNY' },
      { category: 'negInf', amount: -100, currency: 'USD' },
      { category: 'zero', amount: 0, currency: 'CNY' },
    ];
    const rates = { USD: { CNY: 1e308 } };
    const desc = sortLedgerCurrency(entries, { base: 'CNY', rates, sort: 'desc' });
    assert.deepEqual(desc.map((entry) => entry.category), ['finite', 'zero', 'negInf']);
  });
});

// ===== 计数锁：12 + 8 + 10 + 5 + 5 + 3 + 4 + 13 = 60 =====
describe('钉定向量计数四处一致（F004 P2#1 / F007 / F018 教训）', () => {
  it('S-A 12 / S-T 8 / S-R 10 / SA-A 5 / SA-R 5 / RA-A 3 / K-A 4 / CLI 13 = 60', () => {
    assert.equal(S_ACCEPT.length, 12);
    assert.equal(S_REJECT_TYPE.length, 8);
    assert.equal(S_REJECT_RANGE.length, 10);
    assert.equal(SA_ACCEPT.length, 5);
    assert.equal(SA_REJECT.length, 5);
    assert.equal(RA_ACCEPT.length, 3);
    assert.equal(K_PIPELINE.length, 4);
    assert.equal(CLI_TESTS.length, 13);
    const total = S_ACCEPT.length + S_REJECT_TYPE.length + S_REJECT_RANGE.length
      + SA_ACCEPT.length + SA_REJECT.length + RA_ACCEPT.length
      + K_PIPELINE.length + CLI_TESTS.length;
    assert.equal(total, 60);
  });
});
