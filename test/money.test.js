import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseMoney } from '../src/money.js';

// 钉定向量表（docs/features/F003-money-parse.md）逐字断言；
// 接受 21 条（原 15 + F013 HA1–HA6）+ 拒绝 40 条（原 32 + F013 HR1–HR8）
// （类型断言按 Q4：非字符串 TypeError，其余 RangeError；F013 新消息 HM1 逐字）。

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

// --- F013 fix/hotfix：安全整数范围门（HM1 逐字 / HA1–HA6 / HR1–HR8 / D2 顺序守卫）---

const HM1 = (text) => `parseMoney: amount exceeds safe integer range in ${JSON.stringify(text)}`;

const expectSafeIntRangeError = (input) => {
  assert.throws(
    () => parseMoney(input),
    (err) => err instanceof RangeError && err.message === HM1(input),
    `parseMoney(${JSON.stringify(input)}) 应抛 HM1 RangeError`,
  );
};

// 接受追加 HA1–HA6（D3 恰 MAX_SAFE_INTEGER 接受；D4 分数就近下取仍 ≤ MAX）
test('F013 HA1 接受：千分位路径恰 MAX_SAFE_INTEGER', () => {
  assert.equal(parseMoney('9,007,199,254,740,991'), 9007199254740991);
});

test('F013 HA2 接受：无分组恰 MAX_SAFE_INTEGER', () => {
  assert.equal(parseMoney('9007199254740991'), 9007199254740991);
});

test('F013 HA3 接受：负侧恰 MAX_SAFE_INTEGER', () => {
  assert.equal(parseMoney('-9007199254740991'), -9007199254740991);
});

test('F013 HA4 接受：括号负数恰 MAX_SAFE_INTEGER', () => {
  assert.equal(parseMoney('(9,007,199,254,740,991)'), -9007199254740991);
});

test('F013 HA5 接受：币种前缀恰 MAX_SAFE_INTEGER', () => {
  assert.equal(parseMoney('¥9007199254740991'), 9007199254740991);
});

test('F013 HA6 接受：分数 < 0.5 就近下取仍 ≤ MAX（D4）', () => {
  assert.equal(parseMoney('9007199254740991.2'), 9007199254740991);
});

// 拒绝追加 HR1–HR8（全部 RangeError = HM1 逐字；D1 守卫在有限防线之后、符号应用之前）
test('F013 HR1 拒绝：operator 复现 1（…993 静默丢精度）', () => {
  expectSafeIntRangeError('9,007,199,254,740,993');
});

test('F013 HR2 拒绝：无分组 …993', () => {
  expectSafeIntRangeError('9007199254740993');
});

test('F013 HR3 拒绝：2^53 第一个不可安全表示的整数（> MAX）', () => {
  expectSafeIntRangeError('9007199254740992');
});

test('F013 HR4 拒绝：operator 复现 2（tie-to-even 上取 → …992 > MAX）', () => {
  expectSafeIntRangeError('9007199254740991.5');
});

test('F013 HR5 拒绝：负侧超界（幅值语义，符号应用前判定）', () => {
  expectSafeIntRangeError('-9007199254740993');
});

test('F013 HR6 拒绝：括号负侧超界（幅值语义）', () => {
  expectSafeIntRangeError('(9007199254740992)');
});

test('F013 HR7 拒绝：分数 ≥ .5 上取越界（D4）', () => {
  expectSafeIntRangeError('9007199254740991.99');
});

test('F013 HR8 拒绝：1e16（守卫前静默返回大数的代表性向量，D5）', () => {
  expectSafeIntRangeError('10000000000000000');
});

// 顺序守卫（D2 / M5）：309 位 → Infinity 必须先命中既有有限防线消息，不得命中 HM1
test('F013 顺序守卫（D2）：309 位 Infinity 仍走 number overflow 消息（非 HM1）', () => {
  const big = '9'.repeat(309);
  assert.throws(
    () => parseMoney(big),
    (err) => err instanceof RangeError && err.message === `parseMoney: number overflow in ${JSON.stringify(big)}`,
    '有限防线必须位于安全整数门之前（M5 顺序守卫）',
  );
});
