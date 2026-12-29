import { test } from 'node:test';
import assert from 'node:assert/strict';

import { convertCurrency } from '../src/currency.js';

// 钉定契约向量表（docs/features/F014-currency-convert.md @ c629b92）逐字断言：
// 接受 16（A1–A16）/ TypeError 24（T1–T24）/ RangeError 21（R1–R21）= 61。
// （复审修订 @ 9c1096b changes_requested：补 A15–A16 / T14–T24 / R19–R21 守卫，45 → 61，行为零改动）
// 向量表是 coder / reviewer / acceptor 三方唯一对表基准，勿自创期望值。

const MAX = Number.MAX_SAFE_INTEGER;
const R = { USD: { EUR: 0.9, JPY: 149.5 } };
const OPTS = { from: 'USD', to: 'EUR', rates: R };

// 消息钉定表 MT1–MT10（逐字）
const MT1 = 'convertCurrency: amount must be a finite number';
const MT2 = (amount) =>
  `convertCurrency: amount exceeds safe integer range (|amount| > 9007199254740991), got ${String(amount)}`;
const MT3 = 'convertCurrency: options must be an object';
const MT4 = (code, value) => `convertCurrency: ${code} must be a string (got ${String(value)})`;
const MT5 = (code) => `convertCurrency: ${code} must be a non-empty string`;
const MT6 = 'convertCurrency: rates must be an object';
const MT7 = (from, to) => `convertCurrency: missing exchange rate ${JSON.stringify(from)} -> ${JSON.stringify(to)}`;
const MT8 = (from, to, rate) =>
  `convertCurrency: rate ${JSON.stringify(from)} -> ${JSON.stringify(to)} must be a finite number (got ${String(rate)})`;
const MT9 = (result) =>
  `convertCurrency: converted amount exceeds safe integer range (result > 9007199254740991), got ${String(result)}`;
const MT10 = (from) => `convertCurrency: rates[${JSON.stringify(from)}] must be an object`;

// 接受 A1–A16（A3/A5/A9/A10/A16 零值符号按 Object.is 断言；A7/A8/A12/A14 按 IEEE 表达式逐位钉定）
const ACCEPT = [
  ['A1', () => convertCurrency(100, OPTS), 100 * 0.9],
  ['A2', () => convertCurrency(-50, OPTS), -50 * 0.9],
  ['A3', () => convertCurrency(0, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 2.5 } } }), +0],
  ['A4', () => convertCurrency(123.45, { from: 'USD', to: 'USD', rates: {} }), 123.45],
  ['A5', () => convertCurrency(-0, { from: 'USD', to: 'USD', rates: {} }), -0],
  ['A6', () => convertCurrency(MAX, { from: 'USD', to: 'USD', rates: {} }), MAX],
  ['A7', () => convertCurrency(0.1, { from: 'USD', to: 'JPY', rates: { USD: { JPY: 3 } } }), 0.1 * 3],
  ['A8', () => convertCurrency(MAX, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 1 } } }), MAX],
  ['A9', () => convertCurrency(-0, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 2 } } }), -0],
  ['A10', () => convertCurrency(-0, { from: 'USD', to: 'EUR', rates: { USD: { EUR: -2 } } }), +0],
  ['A11', () => convertCurrency(7, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 0.5 } } }), 3.5],
  ['A12', () => convertCurrency(1e15, { from: 'USD', to: 'JPY', rates: { USD: { JPY: 2 } } }), 1e15 * 2],
  ['A13', () => convertCurrency(1, { from: 'USD', to: 'JPY', rates: { USD: { JPY: 149.5 } } }), 149.5],
  ['A14', () => convertCurrency(-MAX, { from: 'USD', to: 'JPY', rates: { USD: { JPY: 3 } } }), -MAX * 3],
  ['A15', () => convertCurrency(100, { from: 'USD', to: 'USD', rates: null }), 100],
  ['A16', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 0 } } }), +0],
];

// TypeError T1–T24（消息 = MT1/MT3/MT4/MT6/MT8/MT10 逐字）
const REJECT_TYPE = [
  ['T1', () => convertCurrency('100', OPTS), MT1],
  ['T2', () => convertCurrency(NaN, OPTS), MT1],
  ['T3', () => convertCurrency(Infinity, OPTS), MT1],
  ['T4', () => convertCurrency(100, null), MT3],
  ['T5', () => convertCurrency(100, 42), MT3],
  ['T6', () => convertCurrency(100, { from: 1, to: 'EUR', rates: R }), MT4('from', 1)],
  ['T7', () => convertCurrency(100, { from: 'USD', to: undefined, rates: R }), MT4('to', undefined)],
  ['T8', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: 'x' }), MT6],
  ['T9', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: { EUR: '0.9' } } }), MT8('USD', 'EUR', '0.9')],
  ['T10', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: { EUR: NaN } } }), MT8('USD', 'EUR', NaN)],
  ['T11', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: { EUR: Infinity } } }), MT8('USD', 'EUR', Infinity)],
  ['T12', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: null } }), MT10('USD')],
  ['T13', () => convertCurrency('abc', null), MT1],
  ['T14', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: null }), MT6],
  ['T15', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: 'x' } }), MT10('USD')],
  ['T16', () => convertCurrency(100, 'x'), MT3],
  ['T17', () => convertCurrency(100, true), MT3],
  ['T18', () => convertCurrency(100, undefined), MT3],
  ['T19', () => convertCurrency(100, []), MT4('from', undefined)],
  ['T20', () => convertCurrency(100, { from: 'USD', to: 1, rates: R }), MT4('to', 1)],
  ['T21', () => convertCurrency(100, { from: undefined, to: 'EUR', rates: R }), MT4('from', undefined)],
  ['T22', () => convertCurrency(100, { from: '', to: 1, rates: R }), MT4('to', 1)],
  ['T23', () => convertCurrency(-Infinity, OPTS), MT1],
  ['T24', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: { EUR: -Infinity } } }), MT8('USD', 'EUR', -Infinity)],
];

// RangeError R1–R21（消息 = MT2/MT5/MT7/MT9 逐字）
const REJECT_RANGE = [
  ['R1', () => convertCurrency(1e16, OPTS), MT2(1e16)],
  ['R2', () => convertCurrency(-1e16, OPTS), MT2(-1e16)],
  ['R3', () => convertCurrency(100, { from: '', to: 'EUR', rates: R }), MT5('from')],
  ['R4', () => convertCurrency(100, { from: 'USD', to: '', rates: R }), MT5('to')],
  ['R5', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: {} }), MT7('USD', 'EUR')],
  ['R6', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: { JPY: 149.5 } } }), MT7('USD', 'EUR')],
  ['R7', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: Object.create({ USD: { EUR: 0.9 } }) }), MT7('USD', 'EUR')],
  ['R8', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: Object.create({ EUR: 0.9 }) } }), MT7('USD', 'EUR')],
  ['R9', () => convertCurrency(100, { from: 'usd', to: 'EUR', rates: R }), MT7('usd', 'EUR')],
  ['R10', () => convertCurrency(100, { from: 'USD', to: 'eur', rates: R }), MT7('USD', 'eur')],
  ['R11', () => convertCurrency(100, { from: 'EUR', to: 'USD', rates: { USD: { EUR: 0.9 } } }), MT7('EUR', 'USD')],
  ['R12', () => convertCurrency(MAX, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 1.0000000000000002 } } }), MT9(9007199254740992)],
  ['R13', () => convertCurrency(MAX, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 1e308 } } }), MT9(Infinity)],
  ['R14', () => convertCurrency(MAX, { from: 'USD', to: 'JPY', rates: { USD: { JPY: 3 } } }), MT9(27021597764222972)],
  ['R15', () => convertCurrency(1e16, null), MT2(1e16)],
  ['R16', () => convertCurrency(1e16, { from: 1, to: 'EUR', rates: R }), MT2(1e16)],
  // R17 属拒绝向量 R 组（count-lock 计入 RangeError 18 组），但按期望列消息为 MT1 → TypeError
  ['R17', () => convertCurrency(NaN, { from: 'USD', to: 'USD', rates: {} }), MT1, TypeError],
  ['R18', () => convertCurrency(1e16, { from: 'USD', to: 'USD', rates: {} }), MT2(1e16)],
  ['R19', () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: [] }), MT7('USD', 'EUR')],
  ['R20', () => convertCurrency(100, { from: '', to: '', rates: {} }), MT5('from')],
  ['R21', () => convertCurrency(100, { from: 'usd', to: 'USD', rates: R }), MT7('usd', 'USD')],
];

for (const [id, call, expected] of ACCEPT) {
  test(`接受向量 ${id}`, () => {
    const actual = call();
    if (expected === 0) {
      assert.ok(Object.is(actual, expected), `${id} 期望 Object.is(${expected})，实际 ${actual}`);
    } else {
      assert.equal(actual, expected, `${id} 期望 ${expected}，实际 ${actual}`);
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

for (const [id, call, message, Ctor = RangeError] of REJECT_RANGE) {
  test(`RangeError 向量 ${id} → 消息逐字`, () => {
    assert.throws(
      call,
      (err) => err instanceof Ctor && err.message === message,
      `${id} 应抛 ${Ctor.name}(${message})`,
    );
  });
}

test('消息钉定表 MT1–MT10 逐字', () => {
  assert.throws(() => convertCurrency(NaN, OPTS), (err) => err.message === MT1);
  assert.throws(() => convertCurrency(1e16, OPTS), (err) => err.message === MT2(1e16));
  assert.throws(() => convertCurrency(100, null), (err) => err.message === MT3);
  assert.throws(() => convertCurrency(100, { from: 1, to: 'EUR', rates: R }), (err) => err.message === MT4('from', 1));
  assert.throws(() => convertCurrency(100, { from: '', to: 'EUR', rates: R }), (err) => err.message === MT5('from'));
  assert.throws(() => convertCurrency(100, { from: 'USD', to: 'EUR', rates: 'x' }), (err) => err.message === MT6);
  assert.throws(() => convertCurrency(100, { from: 'USD', to: 'EUR', rates: {} }), (err) => err.message === MT7('USD', 'EUR'));
  assert.throws(
    () => convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: { EUR: '0.9' } } }),
    (err) => err.message === MT8('USD', 'EUR', '0.9'),
  );
  assert.throws(
    () => convertCurrency(MAX, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 3 } } }),
    (err) => err.message === MT9(27021597764222972),
  );
  assert.throws(() => convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: null } }), (err) => err.message === MT10('USD'));
});

test('count-lock 61 = 接受 16 + TypeError 24 + RangeError 21', () => {
  assert.equal(ACCEPT.length, 16);
  assert.equal(REJECT_TYPE.length, 24);
  assert.equal(REJECT_RANGE.length, 21);
  assert.equal(ACCEPT.length + REJECT_TYPE.length + REJECT_RANGE.length, 61);
});
