import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseMoney } from '../src/money.js';

// 钉定向量表（docs/features/F003-money-parse.md）逐字断言；
// 接受 15 条 + 拒绝逐项（类型断言按 Q4：非字符串 TypeError，其余 RangeError）。

test('接受向量：常规与小数', () => {
  assert.equal(parseMoney('1234.56'), 1234.56);
  assert.equal(parseMoney('1,234.56'), 1234.56);
});

test('接受向量：币种剥离（返回 number，Q3）', () => {
  assert.equal(parseMoney('¥1,234.50'), 1234.5);
  assert.equal(parseMoney('$99'), 99);
});

test('接受向量：正负号', () => {
  assert.equal(parseMoney('-1,000'), -1000);
  assert.equal(parseMoney('+12.5'), 12.5);
});

test('接受向量：零', () => {
  assert.equal(parseMoney('0'), 0);
  assert.equal(parseMoney('0.00'), 0);
});

test('接受向量：多组千分位', () => {
  assert.equal(parseMoney('1,234,567,890'), 1234567890);
});

test('接受向量：D1 trim 首尾空白', () => {
  assert.equal(parseMoney('  ¥1,234.50  '), 1234.5);
});

test('接受向量：D2 符号双序', () => {
  assert.equal(parseMoney('-$5'), -5);
  assert.equal(parseMoney('$-5'), -5);
});

test('接受向量：Q1 括号负数', () => {
  assert.equal(parseMoney('(1,234.50)'), -1234.5);
  assert.equal(parseMoney('¥(5)'), -5);
});

test('接受向量：Q2 小数位 >2 原样保留（不舍入）', () => {
  assert.equal(parseMoney('1.234'), 1.234);
});

test('边界：R4 "-0" 原生返回', () => {
  assert.ok(Object.is(parseMoney('-0'), -0));
  assert.ok(Object.is(parseMoney('0'), 0));
});

test('拒绝向量：非字符串 → TypeError（Q4）', () => {
  for (const bad of [1234.56, null, undefined]) {
    assert.throws(
      () => parseMoney(bad),
      (err) => err instanceof TypeError && /text/.test(err.message),
      `parseMoney(${String(bad)}) 应抛含 text 的 TypeError`,
    );
  }
});

test('拒绝向量：空串 / 纯空白 → RangeError', () => {
  for (const bad of ['', '   ']) {
    assert.throws(() => parseMoney(bad), RangeError);
  }
});

test('拒绝向量：字母 / 科学计数法 → RangeError', () => {
  for (const bad of ['abc', '1e5']) {
    assert.throws(() => parseMoney(bad), RangeError);
  }
});

test('拒绝向量：前缀外 / 集合外符号 → RangeError', () => {
  for (const bad of ['US$5', '5元', '€5', '£5']) {
    assert.throws(() => parseMoney(bad), RangeError);
  }
});

test('拒绝向量：多个小数点 → RangeError', () => {
  for (const bad of ['12.3.4', '1.2.3']) {
    assert.throws(() => parseMoney(bad), RangeError);
  }
});

test('拒绝向量：千分位位置非法 → RangeError', () => {
  for (const bad of ['1,23', '12,34,567', '1,2,3']) {
    assert.throws(() => parseMoney(bad), RangeError);
  }
});

test('拒绝向量：分组边界非法 → RangeError', () => {
  for (const bad of [',123', '123,', ',,']) {
    assert.throws(() => parseMoney(bad), RangeError);
  }
});

test('拒绝向量：小数点格式非法（D4）→ RangeError', () => {
  for (const bad of ['123.', '.5']) {
    assert.throws(() => parseMoney(bad), RangeError);
  }
});

test('拒绝向量：内部空白（D1）→ RangeError', () => {
  assert.throws(() => parseMoney('12 34'), RangeError);
});

test('拒绝向量：符号后空隙（D3）→ RangeError', () => {
  assert.throws(() => parseMoney('¥ 1,234'), RangeError);
});

test('拒绝向量：重复符号 → RangeError', () => {
  for (const bad of ['--5', '+-5', '¥$5']) {
    assert.throws(() => parseMoney(bad), RangeError);
  }
});

test('拒绝向量：括号非法（D6 / 不闭合）→ RangeError', () => {
  for (const bad of ['（123）', '(5', '5)']) {
    assert.throws(() => parseMoney(bad), RangeError);
  }
});

test('拒绝向量：括号与符号互斥（Q1）→ RangeError', () => {
  for (const bad of ['(-5)', '-(5)']) {
    assert.throws(() => parseMoney(bad), RangeError);
  }
});

test('拒绝向量：溢出防线（D5）→ RangeError', () => {
  assert.throws(() => parseMoney('9'.repeat(309)), RangeError);
});
