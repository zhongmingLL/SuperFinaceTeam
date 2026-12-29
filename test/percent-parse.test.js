import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parsePercent } from '../src/percent-parse.js';
import { formatPercent } from '../src/percent.js';

// 钉定向量表（docs/features/F011-percent-parse.md）逐字断言；
// 接受 17（A1–A17）+ 互逆 3（RT1–RT3）+ 拒绝 31（T1–T3 + R1–R28）= 51。

const MT = {
  MT1: (text) => `parsePercent: text must be a string, got ${String(text)}`,
  MT2: 'parsePercent: text is empty or whitespace-only',
  MT3: 'parsePercent: internal whitespace is not allowed',
  MT4: (text) => `parsePercent: unbalanced parentheses in ${JSON.stringify(text)}`,
  MT5: (text) => `parsePercent: sign and parentheses are mutually exclusive in ${JSON.stringify(text)}`,
  MT6: "parsePercent: text must end with '%'",
  MT7: (text) => `parsePercent: invalid percent number format in ${JSON.stringify(text)}`,
  MT8: (text) => `parsePercent: number overflow in ${JSON.stringify(text)}`,
};

// 接受向量 A1–A17（17 条）；期望按 doc 逐位表达式。
const ACCEPT = [
  { id: 'A1', input: '12.34%', check: (v) => assert.equal(v, 12.34 / 100) },
  { id: 'A2', input: '12%', check: (v) => assert.equal(v, 12 / 100) },
  { id: 'A3', input: '0%', check: (v) => assert.equal(v, 0) },
  { id: 'A4', input: '100%', check: (v) => assert.equal(v, 1) },
  { id: 'A5', input: '120%', check: (v) => assert.equal(v, 120 / 100) },
  { id: 'A6', input: '0.5%', check: (v) => assert.equal(v, 0.5 / 100) },
  { id: 'A7', input: '-12.34%', check: (v) => assert.equal(v, -(12.34 / 100)) },
  { id: 'A8', input: '+12.34%', check: (v) => assert.equal(v, 12.34 / 100) },
  { id: 'A9', input: '(3.5%)', check: (v) => assert.equal(v, -(3.5 / 100)) },
  { id: 'A10', input: ' 12.34% ', check: (v) => assert.equal(v, 12.34 / 100) },
  { id: 'A11', input: '-0%', check: (v) => assert.ok(Object.is(v, -0)) },
  {
    id: 'A12',
    input: '12.345%',
    check: (v) => {
      assert.equal(v, 12.345 / 100);
      assert.equal(String(v), '0.12345');
    },
  },
  { id: 'A13', input: '007%', check: (v) => assert.equal(v, 7 / 100) },
  { id: 'A14', input: '\t12.34%\n', check: (v) => assert.equal(v, 12.34 / 100) },
  {
    id: 'A15',
    input: '1' + '0'.repeat(308) + '%',
    check: (v) => {
      assert.ok(Number.isFinite(v));
      assert.equal(v, Number('1' + '0'.repeat(308)) / 100);
    },
  },
  {
    id: 'A16',
    input: '9'.repeat(308) + '%',
    check: (v) => {
      assert.ok(Number.isFinite(v));
      assert.equal(v, Number('9'.repeat(308)) / 100);
    },
  },
  {
    id: 'A17',
    input: '1' + '0'.repeat(21) + '%',
    check: (v) => assert.equal(v, 1e19),
  },
];

// 互逆组合向量 RT1–RT3（3 条，与 F002 formatPercent 真实组合）。
const INVERSE = [
  { id: 'RT1', check: () => assert.equal(formatPercent(parsePercent('12.34%')), '12.34%') },
  { id: 'RT2', check: () => assert.equal(parsePercent(formatPercent(0.456)), 0.456) },
  { id: 'RT3', check: () => assert.equal(formatPercent(parsePercent('12.345%')), '12.35%') },
];

// 拒绝向量 T1–T3（TypeError = MT1）+ R1–R28（RangeError = MT2–MT8）。
const REJECT_TYPE = [
  { id: 'T1', input: 123, message: MT.MT1(123) },
  { id: 'T2', input: null, message: MT.MT1(null) },
  { id: 'T3', input: undefined, message: MT.MT1(undefined) },
];

const REJECT_RANGE = [
  { id: 'R1', input: '', message: MT.MT2 },
  { id: 'R2', input: '   ', message: MT.MT2 },
  { id: 'R3', input: '12.34', message: MT.MT6 },
  { id: 'R4', input: '%', message: MT.MT7('%') },
  { id: 'R5', input: '12.34 %', message: MT.MT3 },
  { id: 'R6', input: '1 2%', message: MT.MT3 },
  { id: 'R7', input: '12.3.4%', message: MT.MT7('12.3.4%') },
  { id: 'R8', input: '1,234.5%', message: MT.MT7('1,234.5%') },
  { id: 'R9', input: '12%%', message: MT.MT7('12%%') },
  { id: 'R10', input: '12%3', message: MT.MT6 },
  { id: 'R11', input: '(3.5%', message: MT.MT4('(3.5%') },
  { id: 'R12', input: '(-3.5%)', message: MT.MT5('(-3.5%)') },
  { id: 'R13', input: '-(3.5%)', message: MT.MT4('-(3.5%)') },
  { id: 'R14', input: '.5%', message: MT.MT7('.5%') },
  { id: 'R15', input: '5.%', message: MT.MT7('5.%') },
  { id: 'R16', input: '--12%', message: MT.MT7('--12%') },
  { id: 'R17', input: 'abc%', message: MT.MT7('abc%') },
  { id: 'R18', input: '1e3%', message: MT.MT7('1e3%') },
  { id: 'R19', input: '１２%', message: MT.MT7('１２%') },
  { id: 'R20', input: '¥12%', message: MT.MT7('¥12%') },
  { id: 'R21', input: '9'.repeat(309) + '%', message: MT.MT8('9'.repeat(309) + '%') },
  { id: 'R22', input: '12.34)%', message: MT.MT4('12.34)%') },
  { id: 'R23', input: '(+3.5%)', message: MT.MT5('(+3.5%)') },
  { id: 'R24', input: '(12+3%)', message: MT.MT5('(12+3%)') },
  { id: 'R25', input: '12\t34%', message: MT.MT3 },
  { id: 'R26', input: ' (3.5% ', message: MT.MT4(' (3.5% ') },
  { id: 'R27', input: '(3.5 %)', message: MT.MT3 },
  { id: 'R28', input: '(-3.5%', message: MT.MT4('(-3.5%') },
];

test('接受向量 A1–A17（逐字）', () => {
  for (const v of ACCEPT) {
    v.check(parsePercent(v.input));
  }
});

test('互逆组合向量 RT1–RT3（与 F002 formatPercent 真实组合）', () => {
  for (const v of INVERSE) v.check();
});

test('拒绝向量 T1–T3：非字符串 → TypeError（MT1 逐字）', () => {
  for (const v of REJECT_TYPE) {
    assert.throws(
      () => parsePercent(v.input),
      (err) => err instanceof TypeError && err.message === v.message,
      `${v.id} 输入 ${String(v.input)}`,
    );
  }
});

test('拒绝向量 R1–R28：内容非法 → RangeError（MT2–MT8 逐字）', () => {
  for (const v of REJECT_RANGE) {
    assert.throws(
      () => parsePercent(v.input),
      (err) => err instanceof RangeError && err.message === v.message,
      `${v.id} 输入 ${JSON.stringify(v.input)}`,
    );
  }
});

test('计数锁：17 + 3 + 31 = 51', () => {
  assert.equal(ACCEPT.length, 17);
  assert.equal(INVERSE.length, 3);
  assert.equal(REJECT_TYPE.length, 3);
  assert.equal(REJECT_RANGE.length, 28);
  assert.equal(ACCEPT.length + INVERSE.length + REJECT_TYPE.length + REJECT_RANGE.length, 51);
});
