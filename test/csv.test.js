import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsvLine } from '../src/csv.js';

// 钉定向量表（docs/features/F004-csv-parse.md 定稿）——唯一对表基准
const ACCEPT = [
  ['a,b,c', ['a', 'b', 'c']],
  ['"a,b",c', ['a,b', 'c']],
  ['"a""b",c', ['a"b', 'c']],
  [',', ['', '']],
  ['a,', ['a', '']],
  [',b', ['', 'b']],
  ['a,,b', ['a', '', 'b']],
  [',,', ['', '', '']],
  ['', ['']],
  ['a', ['a']],
  ['"a"', ['a']],
  ['""""', ['"']],
  ['"a,"', ['a,']],
  ['"",', ['', '']],
  [',""', ['', '']],
  [' a , b ', [' a ', ' b ']],
  ['"a""b"', ['a"b']],
  ['¥1,234,"x"', ['¥1', '234', 'x']],
  ['"multi, ""q"" text",end', ['multi, "q" text', 'end']],
  ['x,"y,z",', ['x', 'y,z', '']],
  ['" "', [' ']],
];

const REJECT_TYPE = [123, null, undefined, ['a']];
const REJECT_RANGE = [
  '"unclosed',
  '"a"b',
  '""a',
  '"a""',
  'a"b',
  '"a\nb"',
  'a\nb',
  ' "a"',
  // review P2 补钉定：D4 \r 守卫（与 \n 对称），拒绝表 #10/#11
  '"a\rb"',
  'a\rb',
];

describe('parseCsvLine — 接受向量 21 条逐字', () => {
  for (const [input, expected] of ACCEPT) {
    it(`${JSON.stringify(input)} → ${JSON.stringify(expected)}`, () => {
      assert.deepEqual(parseCsvLine(input), expected);
    });
  }
});

describe('parseCsvLine — 拒绝向量含错误类型', () => {
  it('非字符串 → TypeError（消息含 line）', () => {
    for (const input of REJECT_TYPE) {
      assert.throws(() => parseCsvLine(input), TypeError);
      assert.throws(() => parseCsvLine(input), /line/);
    }
  });
  it('解析失败 → RangeError', () => {
    for (const input of REJECT_RANGE) {
      assert.throws(() => parseCsvLine(input), RangeError);
    }
  });
});
