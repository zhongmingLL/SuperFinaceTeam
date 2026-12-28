import { test } from 'node:test';
import assert from 'node:assert/strict';

import { summarize } from '../src/ledger.js';

// 钉定契约向量表（docs/features/F007-ledger-summary.md A1–A11 / R1–R12）逐字断言。
// 消息模板逐字（含参数名与索引）；键序断言用 Object.keys 显式核对。

test('A1: 空数组 → 空 byCategory + total 0', () => {
  const r = summarize([]);
  assert.deepEqual(r, { byCategory: {}, total: 0 });
  assert.deepEqual(Object.keys(r.byCategory), []);
  assert.equal(Object.is(r.total, 0), true);
});

test('A2: 单条目', () => {
  const r = summarize([{ category: 'food', amount: 10.5 }]);
  assert.deepEqual(r, { byCategory: { food: 10.5 }, total: 10.5 });
});

test('A3: 同类累加 + 键按 category 排序', () => {
  const r = summarize([
    { category: 'b', amount: 1 },
    { category: 'a', amount: 2 },
    { category: 'b', amount: 3 },
  ]);
  assert.deepEqual(Object.keys(r.byCategory), ['a', 'b']);
  assert.deepEqual(r.byCategory, { a: 2, b: 4 });
  assert.equal(r.total, 6);
});

test('A4: 负数累加', () => {
  const r = summarize([
    { category: 'x', amount: -5 },
    { category: 'x', amount: 2 },
  ]);
  assert.deepEqual(r.byCategory, { x: -3 });
  assert.equal(r.total, -3);
});

test('A5: 原生 IEEE-754 累加（不取整）', () => {
  const r = summarize([
    { category: 'a', amount: 0.1 },
    { category: 'a', amount: 0.2 },
  ]);
  assert.equal(r.byCategory.a, 0.30000000000000004);
  assert.equal(r.total, 0.30000000000000004);
});

test('A6: -0 在聚合中塌缩为 +0', () => {
  const r = summarize([{ category: 'z', amount: -0 }]);
  assert.equal(Object.is(r.byCategory.z, 0), true);
  assert.equal(Object.is(r.total, 0), true);
});

test('A7: 键序 = 默认 UTF-16 排序', () => {
  const r = summarize([
    { category: 'b', amount: 1 },
    { category: 'A', amount: 1 },
    { category: '中', amount: 1 },
    { category: '1', amount: 1 },
  ]);
  assert.deepEqual(Object.keys(r.byCategory), ['1', 'A', 'b', '中']);
  assert.deepEqual(r.byCategory, { 1: 1, A: 1, b: 1, 中: 1 });
  assert.equal(r.total, 4);
});

test('A8: 原型污染安全（__proto__ / constructor / hasOwnProperty 为 own 键）', () => {
  const r = summarize([
    { category: '__proto__', amount: 1 },
    { category: 'constructor', amount: 1 },
    { category: 'hasOwnProperty', amount: 1 },
  ]);
  const keys = ['__proto__', 'constructor', 'hasOwnProperty'];
  assert.deepEqual(Object.keys(r.byCategory), keys);
  for (const key of keys) {
    assert.equal(Object.hasOwn(r.byCategory, key), true, `${key} 必须是 own 键`);
    assert.equal(r.byCategory[key], 1);
  }
  assert.equal(Object.getPrototypeOf(r.byCategory), Object.prototype);
  assert.equal(r.total, 3);

  const roundTrip = JSON.parse(JSON.stringify(r.byCategory));
  assert.deepEqual(Object.keys(roundTrip), keys);
  for (const key of keys) {
    assert.equal(Object.hasOwn(roundTrip, key), true);
    assert.equal(roundTrip[key], 1);
  }
  // Object.prototype 未被污染
  assert.equal({}.polluted, undefined);
  assert.equal(Object.hasOwn(Object.prototype, 'polluted'), false);
});

test('A9: entry 额外键忽略', () => {
  const r = summarize([{ category: 'a', amount: 1, note: 'x' }]);
  assert.deepEqual(r, { byCategory: { a: 1 }, total: 1 });
});

test('A10: category 不 trim（" a " 与 "a" 是两个桶）', () => {
  const r = summarize([
    { category: ' a ', amount: 1 },
    { category: 'a', amount: 1 },
  ]);
  assert.deepEqual(Object.keys(r.byCategory), [' a ', 'a']);
  assert.deepEqual(r.byCategory, { ' a ': 1, a: 1 });
  assert.equal(r.total, 2);
});

test('A11: total 与 bucket 按输入序累加（判别性向量：排序 bucket 求和会得 1）', () => {
  const r = summarize([
    { category: 'a', amount: 1e16 },
    { category: 'b', amount: 1 },
    { category: 'a', amount: -1e16 },
  ]);
  assert.deepEqual(Object.keys(r.byCategory), ['a', 'b']);
  assert.deepEqual(r.byCategory, { a: 0, b: 1 });
  assert.equal(r.total, 0);
});

test('R1: entries 非数组 → TypeError（消息含 entries）', () => {
  const cases = [
    [null, 'object'],
    [{}, 'object'],
    ['x', 'string'],
    [42, 'number'],
  ];
  for (const [input, typeName] of cases) {
    assert.throws(() => summarize(input), {
      name: 'TypeError',
      message: `summarize: entries must be an array, got ${typeName}`,
    });
  }
});

test('R2: entry 必须非 null 对象且非数组 → TypeError（消息含 entries[0]）', () => {
  const cases = [
    [null, 'object'],
    [42, 'number'],
    [['a'], 'object'],
  ];
  for (const [entry, typeName] of cases) {
    assert.throws(() => summarize([entry]), {
      name: 'TypeError',
      message: `summarize: entries[0] must be a non-null object (not array), got ${typeName}`,
    });
  }
});

test('R3: 缺 category → TypeError（消息含 category）', () => {
  assert.throws(() => summarize([{}]), {
    name: 'TypeError',
    message: 'summarize: entries[0].category must be a non-empty string',
  });
});

test('R4: 空串 category → TypeError', () => {
  assert.throws(() => summarize([{ category: '', amount: 1 }]), {
    name: 'TypeError',
    message: 'summarize: entries[0].category must be a non-empty string',
  });
});

test('R5: 非字符串 category → TypeError', () => {
  assert.throws(() => summarize([{ category: 1, amount: 1 }]), {
    name: 'TypeError',
    message: 'summarize: entries[0].category must be a non-empty string',
  });
});

test('R6: 缺 amount → TypeError（消息含 amount）', () => {
  assert.throws(() => summarize([{ category: 'a' }]), {
    name: 'TypeError',
    message: 'summarize: entries[0].amount must be a finite number',
  });
});

test('R7: 非有限 amount → TypeError', () => {
  for (const amount of [NaN, Infinity, -Infinity]) {
    assert.throws(() => summarize([{ category: 'a', amount }]), {
      name: 'TypeError',
      message: 'summarize: entries[0].amount must be a finite number',
    });
  }
});

test('R8: 非数值 amount → TypeError', () => {
  for (const amount of ['1', null, undefined]) {
    assert.throws(() => summarize([{ category: 'a', amount }]), {
      name: 'TypeError',
      message: 'summarize: entries[0].amount must be a finite number',
    });
  }
});

test('R9: 首个非法 entry 优先（引用 index 0）', () => {
  assert.throws(
    () =>
      summarize([
        { category: 1, amount: 1 },
        { category: 'a', amount: NaN },
      ]),
    {
      name: 'TypeError',
      message: 'summarize: entries[0].category must be a non-empty string',
    },
  );
});

test('R10: index>0 amount 非法 → 消息引用 index 1（<i> 非 0 守卫）', () => {
  assert.throws(
    () =>
      summarize([
        { category: 'a', amount: 1 },
        { category: 'b', amount: NaN },
      ]),
    {
      name: 'TypeError',
      message: 'summarize: entries[1].amount must be a finite number',
    },
  );
});

test('R11: index>0 entry 形状非法 → 消息引用 index 1（形状门 <i> 非 0 守卫）', () => {
  assert.throws(
    () => summarize([{ category: 'a', amount: 1 }, null]),
    {
      name: 'TypeError',
      message: 'summarize: entries[1] must be a non-null object (not array), got object',
    },
  );
});

test('R12: index>0 category 非法 → 消息引用 index 1（category 门 <i> 非 0 守卫）', () => {
  assert.throws(
    () =>
      summarize([
        { category: 'a', amount: 1 },
        { category: '', amount: 1 },
      ]),
    {
      name: 'TypeError',
      message: 'summarize: entries[1].category must be a non-empty string',
    },
  );
});
