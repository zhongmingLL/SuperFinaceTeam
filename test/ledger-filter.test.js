import { test } from 'node:test';
import assert from 'node:assert/strict';

import { filterLedger } from '../src/ledger-filter.js';
import { summarize } from '../src/ledger.js';

// 钉定契约向量表（docs/features/F015-ledger-filter.md @ 617707e 含 errata 1；复审修订 1 后合计 65）逐字断言：
// 接受 22（A1–A22）/ TypeError 36（T1–T36）/ RangeError 7（R1–R7）= 65。
// 向量表是 coder / reviewer / acceptor 三方唯一对表基准，勿自创期望值。

// 夹具：E1 为非排序序（b,a,b），判别 re-sort 变异。
const E1 = [
  { category: 'b', amount: 1 },
  { category: 'a', amount: 2 },
  { category: 'b', amount: 3 },
];

const AMOUNTS = [
  { category: 'c1', amount: 1 },
  { category: 'c2', amount: 2 },
  { category: 'c3', amount: 3 },
];

const X5 = [
  { category: ' a ', amount: 1 },
  { category: 'a', amount: 2 },
];

const X12 = [{ category: 'a', amount: 1 }];

const X13 = [
  { category: 'c1', amount: -10 },
  { category: 'c2', amount: -3 },
  { category: 'c3', amount: 0 },
];

const X14a = [
  { category: 'a', amount: -0 },
  { category: 'b', amount: 0 },
];

const X14b = [
  { category: 'a', amount: -0 },
  { category: 'b', amount: 0 },
  { category: 'c', amount: 5 },
];

const X15 = [
  { category: '  ', amount: 1 },
  { category: 'a', amount: 2 },
];

const X16 = [
  { category: 'x', amount: -4, extra: true },
  { category: 'y', amount: 9 },
];

const FIXTURES = { E1, AMOUNTS, X5, X12, X13, X14a, X14b, X15, X16 };

// 消息钉定表 MT1–MT6（自产，逐字）
const MT1 = (options) =>
  `filterLedger: options must be an object (if provided), got ${options === null ? 'null' : typeof options}`;
const MT2 = (unknowns) =>
  `filterLedger: unknown option key(s): ${unknowns.map((key) => JSON.stringify(key)).join(', ')}`;
const MT3 = 'filterLedger: options.category must be a string';
const MT4 = 'filterLedger: options.min must be a finite number';
const MT5 = 'filterLedger: options.max must be a finite number';
const MT6 = (min, max) =>
  `filterLedger: options.min must be <= options.max, got min=${String(min)}, max=${String(max)}`;

// 委托消息 MT-D1–MT-D4（summarize 逐字继承，不包装）
const MT_D1 = (got) => `summarize: entries must be an array, got ${got}`;
const MT_D2 = (i, got) => `summarize: entries[${i}] must be a non-null object (not array), got ${got}`;
const MT_D3 = (i) => `summarize: entries[${i}].category must be a non-empty string`;
const MT_D4 = (i) => `summarize: entries[${i}].amount must be a finite number`;

// 接受向量 A1–A22（逐字；每项内嵌输入不变快照断言由 ACCEPT 循环统一施加）
const ACCEPT = [
  [
    'A1',
    () => {
      const result = filterLedger(E1);
      assert.notEqual(result, E1);
      assert.deepEqual(result, E1);
      assert.equal(result[0], E1[0]);
      assert.equal(result[1], E1[1]);
      assert.equal(result[2], E1[2]);
    },
  ],
  [
    'A2',
    () => {
      const result = filterLedger(E1, {});
      assert.notEqual(result, E1);
      assert.deepEqual(result, E1);
    },
  ],
  [
    'A3',
    () => {
      const result = filterLedger(E1, undefined);
      assert.deepEqual(result, E1);
    },
  ],
  [
    'A4',
    () => {
      const result = filterLedger(E1, { category: 'b' });
      assert.deepEqual(result, [E1[0], E1[2]]);
      assert.equal(result.length, 2);
      assert.equal(result[0], E1[0]);
      assert.equal(result[1], E1[2]);
    },
  ],
  [
    'A5',
    () => {
      assert.deepEqual(filterLedger(X5, { category: ' a ' }), [X5[0]]);
      assert.deepEqual(filterLedger(X5, { category: 'a' }), [X5[1]]);
    },
  ],
  [
    'A6',
    () => {
      assert.deepEqual(filterLedger(AMOUNTS, { min: 2 }), [AMOUNTS[1], AMOUNTS[2]]);
    },
  ],
  [
    'A7',
    () => {
      assert.deepEqual(filterLedger(AMOUNTS, { max: 2 }), [AMOUNTS[0], AMOUNTS[1]]);
    },
  ],
  [
    'A8',
    () => {
      assert.deepEqual(filterLedger(AMOUNTS, { min: 2, max: 2 }), [AMOUNTS[1]]);
    },
  ],
  [
    'A9',
    () => {
      assert.deepEqual(filterLedger(E1, { category: 'b', min: 2, max: 5 }), [E1[2]]);
    },
  ],
  [
    'A10',
    () => {
      assert.deepEqual(filterLedger(E1, { category: 'zzz' }), []);
    },
  ],
  [
    'A11',
    () => {
      assert.deepEqual(filterLedger([], { min: 0 }), []);
    },
  ],
  [
    'A12',
    () => {
      assert.deepEqual(filterLedger(X12, { category: '' }), []);
    },
  ],
  [
    'A13',
    () => {
      assert.deepEqual(filterLedger(X13, { min: -5, max: -1 }), [X13[1]]);
    },
  ],
  [
    'A14',
    () => {
      // ① min:-0（IEEE：0 >= -0、-0 >= -0 均 true）
      const r1 = filterLedger(X14a, { min: -0 });
      assert.deepEqual(r1, [X14a[0], X14a[1]]);
      assert.equal(r1.length, 2);
      assert.equal(r1[0], X14a[0]);
      assert.equal(r1[1], X14a[1]);
      // ② max:0（双端含边界 + truthy 门判别锚点）
      const r2 = filterLedger(X14b, { max: 0 });
      assert.deepEqual(r2, [X14b[0], X14b[1]]);
      assert.equal(r2.length, 2);
      assert.equal(r2[0], X14b[0]);
      assert.equal(r2[1], X14b[1]);
    },
  ],
  [
    'A15',
    () => {
      assert.deepEqual(filterLedger(X15, { category: '  ' }), [X15[0]]);
    },
  ],
  [
    'A16',
    () => {
      assert.deepEqual(filterLedger(X16, { min: -5, max: 0 }), [X16[0]]);
    },
  ],
  [
    'A17',
    () => {
      const before = E1.map((entry) => ({ ...entry }));
      filterLedger(E1, { category: 'b', min: 2 });
      assert.deepEqual(E1, before);
      assert.equal(E1.length, 3);
    },
  ],
  [
    'A18',
    () => {
      assert.deepEqual(filterLedger(E1, []), E1);
    },
  ],
  [
    'A19',
    () => {
      const result = filterLedger(E1, { category: undefined });
      assert.notEqual(result, E1);
      assert.deepEqual(result, E1);
    },
  ],
  [
    'A20',
    () => {
      const result = filterLedger(E1, { min: undefined });
      assert.notEqual(result, E1);
      assert.deepEqual(result, E1);
    },
  ],
  [
    'A21',
    () => {
      const result = filterLedger(E1, { max: undefined });
      assert.notEqual(result, E1);
      assert.deepEqual(result, E1);
    },
  ],
  [
    'A22',
    () => {
      assert.deepEqual(filterLedger(AMOUNTS, { min: undefined, max: 2 }), [AMOUNTS[0], AMOUNTS[1]]);
    },
  ],
];

// TypeError T1–T36（entries 委托 summarize 逐字；options 自产 MT1/MT3/MT4/MT5 逐字）
const REJECT_TYPE = [
  ['T1', () => filterLedger(42), MT_D1('number')],
  ['T2', () => filterLedger(null), MT_D1('object')],
  ['T3', () => filterLedger([{ category: 'a', amount: 1 }, null]), MT_D2(1, 'object')],
  ['T4', () => filterLedger([{ category: 'a', amount: 1 }, { category: 'b', amount: 2 }, [1]]), MT_D2(2, 'object')],
  ['T5', () => filterLedger([{ category: '', amount: 1 }]), MT_D3(0)],
  ['T6', () => filterLedger([{ category: 'a', amount: 1 }, { category: 'b', amount: NaN }]), MT_D4(1)],
  ['T7', () => filterLedger([{ category: 'a', amount: Infinity }]), MT_D4(0)],
  ['T8', () => filterLedger(E1, null), MT1(null)],
  ['T9', () => filterLedger(E1, 42), MT1(42)],
  ['T10', () => filterLedger(E1, 'x'), MT1('x')],
  ['T11', () => filterLedger(E1, () => {}), MT1(() => {})],
  ['T12', () => filterLedger(E1, true), MT1(true)],
  ['T13', () => filterLedger(E1, { category: 5 }), MT3],
  ['T14', () => filterLedger(E1, { category: null }), MT3],
  ['T15', () => filterLedger(E1, { min: '5' }), MT4],
  ['T16', () => filterLedger(E1, { min: NaN }), MT4],
  ['T17', () => filterLedger(E1, { min: Infinity }), MT4],
  ['T18', () => filterLedger(E1, { max: NaN }), MT5],
  ['T19', () => filterLedger(42, { min: 'x' }), MT_D1('number')],
  ['T20', () => filterLedger(E1, { category: 5, min: 'x', max: NaN }), MT3],
  ['T21', () => filterLedger(E1, { min: 'x', max: NaN }), MT4],
  ['T22', () => filterLedger(), MT_D1('undefined')],
  ['T23', () => filterLedger('x'), MT_D1('string')],
  ['T24', () => filterLedger(42, null), MT_D1('number')],
  ['T25', () => filterLedger(42, { foo: 1 }), MT_D1('number')],
  ['T26', () => filterLedger(42, { category: 5 }), MT_D1('number')],
  ['T27', () => filterLedger(E1, { min: Infinity, max: 1 }), MT4],
  ['T28', () => filterLedger(E1, { min: 5, max: -Infinity }), MT5],
  ['T29', () => filterLedger(E1, { min: -Infinity }), MT4],
  ['T30', () => filterLedger(E1, { max: Infinity }), MT5],
  ['T31', () => filterLedger(E1, { max: -Infinity }), MT5],
  ['T32', () => filterLedger(E1, { category: true }), MT3],
  ['T33', () => filterLedger(E1, { min: null }), MT4],
  ['T34', () => filterLedger(E1, { min: true }), MT4],
  ['T35', () => filterLedger(E1, { max: null }), MT5],
  ['T36', () => filterLedger(E1, { max: true }), MT5],
];

// RangeError R1–R7（消息 MT2 / MT6 逐字）
const REJECT_RANGE = [
  ['R1', () => filterLedger(E1, { foo: 1 }), MT2(['foo'])],
  ['R2', () => filterLedger(E1, { z: 1, a: 2, min: 3 }), MT2(['z', 'a'])],
  ['R3', () => filterLedger(E1, [1]), MT2(['0'])],
  ['R4', () => filterLedger(E1, { min: 3, max: 1 }), MT6(3, 1)],
  ['R5', () => filterLedger(E1, { min: 0.5, max: -0.5 }), MT6(0.5, -0.5)],
  ['R6', () => filterLedger(E1, { foo: 1, category: 5 }), MT2(['foo'])],
  ['R7', () => filterLedger(E1, { '2': 1, foo: 1 }), MT2(['2', 'foo'])],
];

for (const [id, run] of ACCEPT) {
  test(`接受向量 ${id}`, () => {
    const snapshots = Object.fromEntries(
      Object.entries(FIXTURES).map(([name, entries]) => [
        name,
        entries.map((entry) => ({ ...entry })),
      ]),
    );
    run();
    for (const [name, entries] of Object.entries(FIXTURES)) {
      assert.deepEqual(entries, snapshots[name], `${id}: 输入夹具 ${name} 被修改`);
    }
  });
}

for (const [id, call, message] of REJECT_TYPE) {
  test(`TypeError 向量 ${id} → 消息逐字`, () => {
    assert.throws(
      call,
      (err) => err instanceof TypeError && err.message === message,
      `${id} 应抛 TypeError(${message})`,
    );
  });
}

for (const [id, call, message] of REJECT_RANGE) {
  test(`RangeError 向量 ${id} → 消息逐字`, () => {
    assert.throws(
      call,
      (err) => err instanceof RangeError && err.message === message,
      `${id} 应抛 RangeError(${message})`,
    );
  });
}

test('消息钉定表 MT1–MT6 逐字', () => {
  assert.throws(() => filterLedger(E1, null), (err) => err.message === MT1(null));
  assert.throws(() => filterLedger(E1, 42), (err) => err.message === MT1(42));
  assert.throws(() => filterLedger(E1, 'x'), (err) => err.message === MT1('x'));
  assert.throws(() => filterLedger(E1, () => {}), (err) => err.message === MT1(() => {}));
  assert.throws(() => filterLedger(E1, true), (err) => err.message === MT1(true));
  assert.throws(() => filterLedger(E1, { foo: 1 }), (err) => err.message === MT2(['foo']));
  assert.throws(() => filterLedger(E1, { category: 5 }), (err) => err.message === MT3);
  assert.throws(() => filterLedger(E1, { min: '5' }), (err) => err.message === MT4);
  assert.throws(() => filterLedger(E1, { max: '5' }), (err) => err.message === MT5);
  assert.throws(() => filterLedger(E1, { min: 3, max: 1 }), (err) => err.message === MT6(3, 1));
});

test('entries 委托：filterLedger 消息与 summarize 本体逐字一致（不包装）', () => {
  const badInputs = [
    42,
    null,
    [{ category: 'a', amount: 1 }, null],
    [{ category: 'a', amount: 1 }, { category: 'b', amount: 2 }, [1]],
    [{ category: '', amount: 1 }],
    [{ category: 'a', amount: 1 }, { category: 'b', amount: NaN }],
    [{ category: 'a', amount: Infinity }],
  ];
  for (const bad of badInputs) {
    let expected = null;
    try {
      summarize(bad);
    } catch (err) {
      expected = err.message;
    }
    assert.equal(typeof expected, 'string');
    assert.throws(
      () => filterLedger(bad),
      (err) => err instanceof TypeError && err.message === expected,
    );
  }
});

test('补充守卫：symbol 键 options 静默忽略（Object.keys 不枚举 symbol → 行为同无该键）', () => {
  const sym = Symbol('x');
  assert.deepEqual(filterLedger(E1, { [sym]: 1 }), E1);
  assert.deepEqual(filterLedger(AMOUNTS, { [sym]: 1, min: 2 }), filterLedger(AMOUNTS, { min: 2 }));
  assert.deepEqual(filterLedger(AMOUNTS, { [sym]: 1, min: 2 }), [AMOUNTS[1], AMOUNTS[2]]);
});

test('count-lock 65 = 接受 22 + TypeError 36 + RangeError 7', () => {
  assert.equal(ACCEPT.length, 22);
  assert.equal(REJECT_TYPE.length, 36);
  assert.equal(REJECT_RANGE.length, 7);
  assert.equal(ACCEPT.length + REJECT_TYPE.length + REJECT_RANGE.length, 65);
});
