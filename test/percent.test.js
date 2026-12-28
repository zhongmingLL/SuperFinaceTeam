import { test } from 'node:test';
import assert from 'node:assert/strict';

import { formatPercent } from '../src/percent.js';

// 钉定契约向量表（docs/features/F002-percent-format.md）逐字断言；
// 舍入边界为 Node v24.19.0 实测的二进制浮点真实行为，勿"修正"。

test('常规：默认 2 位', () => {
  assert.equal(formatPercent(0.1234), '12.34%');
});

test('digits=0：无小数点', () => {
  assert.equal(formatPercent(0.1234, 0), '12%');
});

test('digits=6：补齐尾零', () => {
  assert.equal(formatPercent(0.1234, 6), '12.340000%');
});

test('零值', () => {
  assert.equal(formatPercent(0), '0.00%');
});

test('负数保留负号', () => {
  assert.equal(formatPercent(-0.05), '-5.00%');
});

test('大于 100%', () => {
  assert.equal(formatPercent(1.234), '123.40%');
});

test('跨 1 边界', () => {
  assert.equal(formatPercent(1), '100.00%');
  assert.equal(formatPercent(0.9999), '99.99%');
});

test('舍入边界：0.12345 二进制偏上，向上进位', () => {
  assert.equal(formatPercent(0.12345), '12.35%');
});

test('舍入边界：0.01005 经典 1.005 陷阱，向下截断', () => {
  assert.equal(formatPercent(0.01005), '1.00%');
});

test('负数舍入边界', () => {
  assert.equal(formatPercent(-0.1235), '-12.35%');
});

test('digits=1 边界', () => {
  assert.equal(formatPercent(0.125, 1), '12.5%');
});

test('显式 undefined 实参走默认 2', () => {
  assert.equal(formatPercent(0.1234, undefined), '12.34%');
});

test('非法 value → TypeError（消息含参数名）', () => {
  for (const bad of [NaN, Infinity, -Infinity, '0.5', null, undefined]) {
    assert.throws(
      () => formatPercent(bad),
      (err) => err instanceof TypeError && /value/.test(err.message),
      `formatPercent(${String(bad)}) 应抛含 value 的 TypeError`,
    );
  }
});

test('非法 digits → RangeError（消息含参数名）', () => {
  // 注：显式 undefined 在实参层面触发默认 digits=2（钉定向量表），不在此列；
  // doc 非法输入段的 undefined 与此矛盾，以向量表为准。
  for (const bad of [2.5, -1, 7, '2', null]) {
    assert.throws(
      () => formatPercent(0.5, bad),
      (err) => err instanceof RangeError && /digits/.test(err.message),
      `formatPercent(0.5, ${String(bad)}) 应抛含 digits 的 RangeError`,
    );
  }
});

test('校验顺序：value 先于 digits（双非法 → TypeError）', () => {
  assert.throws(
    () => formatPercent(NaN, 7),
    (err) => err instanceof TypeError && /value/.test(err.message),
  );
});

test('digits=-0 合法，视为 0', () => {
  assert.equal(formatPercent(0.1234, -0), '12%');
});
