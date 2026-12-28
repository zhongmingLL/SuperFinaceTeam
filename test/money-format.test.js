import { test } from 'node:test';
import assert from 'node:assert/strict';

import { formatMoney } from '../src/money-format.js';

// 钉定契约向量表（docs/features/F008-money-format.md @ fc891ea）逐字断言：
// 接受 19（A1–A19）/ 拒绝 21（T×6 + R×3 + O×3 + D×5 + X×4）/ 消息 4（M1–M4）。
// 向量表是 coder / reviewer / acceptor 三方唯一对表基准，勿自创期望值。

const M1 = 'formatMoney: amount must be a finite number';
const M2 = (amount) =>
  `formatMoney: amount exceeds supported precision range (|amount| >= 1e19), got ${String(amount)}`;
const M3 = 'formatMoney: options must be an object';
const M4 = 'formatMoney: digits must be an integer between 0 and 6';

const ACCEPT = [
  ['A1', () => formatMoney(1234.5), '¥1,234.50'],
  ['A2', () => formatMoney(-1234.5), '-¥1,234.50'],
  ['A3', () => formatMoney(0), '¥0.00'],
  ['A4', () => formatMoney(-0), '¥0.00'],
  ['A5', () => formatMoney(1234.5, { symbol: false }), '1,234.50'],
  ['A6', () => formatMoney(-1234.5, { symbol: false }), '-1,234.50'],
  ['A7', () => formatMoney(1234.5, { digits: 0 }), '¥1,235'],
  ['A8', () => formatMoney(1234.5, { digits: 1 }), '¥1,234.5'],
  ['A9', () => formatMoney(1234.5, { digits: 6 }), '¥1,234.500000'],
  ['A10', () => formatMoney(1234.5, { digits: -0 }), '¥1,235'],
  ['A11', () => formatMoney(1234.5, { symbol: 0 }), '¥1,234.50'],
  ['A12', () => formatMoney(1e18), '¥1,000,000,000,000,000,000.00'],
  ['A13', () => formatMoney(9.99e18, { symbol: false }), '9,990,000,000,000,000,000.00'],
  ['A14', () => formatMoney(1.005), '¥1.00'],
  ['A15', () => formatMoney(2.675), '¥2.67'],
  ['A16', () => formatMoney(-0.001, { digits: 0 }), '-¥0'],
  ['A17', () => formatMoney(-0.001), '-¥0.00'],
  ['A18', () => formatMoney(5, undefined), '¥5.00'],
  ['A19', () => formatMoney(1234.5, { digits: undefined }), '¥1,234.50'],
];

const REJECT = [
  ['T1', () => formatMoney(), TypeError, M1],
  ['T2', () => formatMoney('1234.5'), TypeError, M1],
  ['T3', () => formatMoney(NaN), TypeError, M1],
  ['T4', () => formatMoney(Infinity), TypeError, M1],
  ['T5', () => formatMoney(null), TypeError, M1],
  ['T6', () => formatMoney(true), TypeError, M1],
  ['R1', () => formatMoney(1e19), RangeError, M2(1e19)],
  ['R2', () => formatMoney(-1e19), RangeError, M2(-1e19)],
  ['R3', () => formatMoney(1e21), RangeError, M2(1e21)],
  ['O1', () => formatMoney(1, null), TypeError, M3],
  ['O2', () => formatMoney(1, 'x'), TypeError, M3],
  ['O3', () => formatMoney(1, 42), TypeError, M3],
  ['D1', () => formatMoney(1234.5, { digits: 2.5 }), RangeError, M4],
  ['D2', () => formatMoney(1234.5, { digits: -1 }), RangeError, M4],
  ['D3', () => formatMoney(1234.5, { digits: 7 }), RangeError, M4],
  ['D4', () => formatMoney(1234.5, { digits: '2' }), RangeError, M4],
  ['D5', () => formatMoney(1234.5, { digits: null }), RangeError, M4],
  ['X1', () => formatMoney(NaN, { digits: 9 }), TypeError, M1],
  ['X2', () => formatMoney(1e19, { digits: 9 }), RangeError, M2(1e19)],
  ['X3', () => formatMoney(1e19, 'x'), RangeError, M2(1e19)],
  ['X4', () => formatMoney(NaN, 'x'), TypeError, M1],
];

for (const [id, call, expected] of ACCEPT) {
  test(`接受向量 ${id}`, () => {
    assert.equal(call(), expected);
  });
}

for (const [id, call, Ctor, message] of REJECT) {
  test(`拒绝向量 ${id} → ${Ctor.name} 消息逐字`, () => {
    assert.throws(
      call,
      (err) => err instanceof Ctor && err.message === message,
      `${id} 应抛 ${Ctor.name}(${message})`,
    );
  });
}

test('消息钉定表 M1–M4 逐字', () => {
  assert.throws(() => formatMoney(NaN), (err) => err.message === M1);
  assert.throws(() => formatMoney(1e19), (err) => err.message === M2(1e19));
  assert.throws(() => formatMoney(1, 'x'), (err) => err.message === M3);
  assert.throws(() => formatMoney(1, { digits: 9 }), (err) => err.message === M4);
});
