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
  // 注：显式 undefined 在实参层面触发默认 digits=2（钉定向量表），不在此列。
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

// ── F006 hotfix 钉定向量（docs/features/F006-hotfix-percent-range-guard.md）──

test('F006 范围守卫：|value| >= 1e19 → RangeError', () => {
  for (const v of [1e21, 1e20, 1e19, -1e19]) {
    assert.throws(
      () => formatPercent(v),
      (err) =>
        err instanceof RangeError &&
        /value/.test(err.message) &&
        /exceeds supported precision range/.test(err.message),
      `formatPercent(${String(v)}) 应抛范围 RangeError`,
    );
  }
});

test('F006 范围守卫：显式 digits 仍按 value 优先（1e21, 2）', () => {
  assert.throws(
    () => formatPercent(1e21, 2),
    (err) =>
      err instanceof RangeError &&
      /value/.test(err.message) &&
      /exceeds supported precision range/.test(err.message),
  );
});

test('F006 范围守卫：消息逐字钉定', () => {
  assert.throws(
    () => formatPercent(1e19),
    (err) =>
      err instanceof RangeError &&
      err.message ===
        'formatPercent: value exceeds supported precision range (|value| >= 1e19), got 10000000000000000000',
  );
});

test('F006 校验顺序：范围门先于 digits 门（(1e19, 7) → value 范围消息）', () => {
  assert.throws(
    () => formatPercent(1e19, 7),
    (err) =>
      err instanceof RangeError &&
      /value/.test(err.message) &&
      /exceeds supported precision range/.test(err.message) &&
      !/digits/.test(err.message),
  );
});

test('F006 校验顺序：类型门最前（(NaN, 7) → TypeError，回归确认）', () => {
  assert.throws(
    () => formatPercent(NaN, 7),
    (err) => err instanceof TypeError && /value/.test(err.message),
  );
});

test('F006 阈值下接受向量：仍返回固定小数（行为不变）', () => {
  assert.equal(formatPercent(9.99e18), '999000000000000000000.00%');
  assert.equal(formatPercent(1e18), '100000000000000000000.00%');
});
