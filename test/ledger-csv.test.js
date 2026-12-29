import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseLedgerCsv, summarizeLedgerCsv } from '../src/ledger-csv.js';

// 钉定契约向量表（docs/features/F010-ledger-csv-import.md @ 32f0698）——唯一对表基准。
// 接受 A1–A13（13）+ summarize S1–S3（3）+ 拒绝 T1–T3 / R1–R14（17）= 33 向量，逐字断言。
// 自产错误消息 = MT1–MT3 逐字；委托错误（parseCsvLine / parseMoney）逐字传播。

// ===== 接受向量 A1–A13 =====
const ACCEPT = [
  ['A1', 'a,1', [{ category: 'a', amount: 1 }]],
  ['A2', 'a,1\nb,2', [{ category: 'a', amount: 1 }, { category: 'b', amount: 2 }]],
  ['A3', 'a,1\n', [{ category: 'a', amount: 1 }]],
  ['A4', 'a,1\n\nb,2', [{ category: 'a', amount: 1 }, { category: 'b', amount: 2 }]],
  ['A5', '"a,b",1', [{ category: 'a,b', amount: 1 }]],
  ['A6', '文具,"¥1,234.50"', [{ category: '文具', amount: 1234.5 }]], // errata 2：amount 字段 CSV 引号包裹（含千分位逗号）
  ['A7', '退款,"-1,000"', [{ category: '退款', amount: -1000 }]], // errata 2：同上
  ['A8', 'x,(2)', [{ category: 'x', amount: -2 }]],
  ['A9', 'x, 5 ', [{ category: 'x', amount: 5 }]],
  ['A10', ' a ,1', [{ category: ' a ', amount: 1 }]],
  ['A11', 'x,1.234', [{ category: 'x', amount: 1.234 }]],
  ['A12', '', []],
  ['A13', '\n\n', []],
];

describe('parseLedgerCsv — 接受向量 A1–A13（13 条）逐字', () => {
  for (const [id, input, expected] of ACCEPT) {
    it(`${id}: ${JSON.stringify(input)}`, () => {
      assert.deepEqual(parseLedgerCsv(input), expected);
    });
  }

  it('D7 返回 shape：每行精确 { category, amount } 无额外键，整体为 Array', () => {
    const result = parseLedgerCsv('a,1\nb,2');
    assert.equal(Array.isArray(result), true);
    for (const entry of result) {
      assert.deepEqual(Object.keys(entry), ['category', 'amount']);
    }
  });

  it('D1 空行跳过：中间空行 / 尾随换行 / 仅空行（A4 / A3 / A13 组合）', () => {
    assert.deepEqual(parseLedgerCsv('a,1\n\n\nb,2\n\n'), [
      { category: 'a', amount: 1 },
      { category: 'b', amount: 2 },
    ]);
  });
});

// ===== summarize 向量 S1–S3 =====
describe('summarizeLedgerCsv — S1–S3（3 条）逐字', () => {
  it('S1: 分类聚合 + 键序 UTF-16（a < b）', () => {
    const r = summarizeLedgerCsv('a,1\nb,2\na,3');
    assert.deepEqual(Object.keys(r.byCategory), ['a', 'b']);
    assert.deepEqual(r, { byCategory: { a: 4, b: 2 }, total: 6 });
  });

  it('S2: 空输入 → 空 byCategory + total 0', () => {
    assert.deepEqual(summarizeLedgerCsv(''), { byCategory: {}, total: 0 });
  });

  it('S3: 浮点确定性（F007 A5 语义，原生 IEEE-754）', () => {
    const r = summarizeLedgerCsv('a,0.1\na,0.2');
    assert.equal(r.byCategory.a, 0.30000000000000004);
    assert.equal(r.total, 0.30000000000000004);
  });
});

// ===== 拒绝向量：类型门 T1–T3（MT1 逐字） =====
const REJECT_TYPE = [
  ['T1', 123, 'parseLedgerCsv: text must be a string, got 123'],
  ['T2', null, 'parseLedgerCsv: text must be a string, got null'],
  ['T3', undefined, 'parseLedgerCsv: text must be a string, got undefined'],
];

describe('parseLedgerCsv — 拒绝向量 T1–T3（非字符串 → TypeError，MT1 逐字）', () => {
  for (const [id, input, message] of REJECT_TYPE) {
    it(`${id}: ${String(input)} → TypeError`, () => {
      assert.throws(
        () => parseLedgerCsv(input),
        (err) => {
          assert.ok(err instanceof TypeError, `${id} 应为 TypeError，实得 ${err?.constructor?.name}`);
          assert.equal(err.message, message);
          return true;
        },
      );
    });
  }
});

// ===== 拒绝向量：内容错误 R1–R14（RangeError，消息逐字） =====
const REJECT_RANGE = [
  ['R1', 'a', 'parseLedgerCsv: line 1 expects exactly 2 columns (category,amount), got 1'],
  ['R2', 'a,1,b', 'parseLedgerCsv: line 1 expects exactly 2 columns (category,amount), got 3'],
  ['R3', 'a,1\nb', 'parseLedgerCsv: line 2 expects exactly 2 columns (category,amount), got 1'],
  ['R4', 'a,1\nb,2,3\nc,4', 'parseLedgerCsv: line 2 expects exactly 2 columns (category,amount), got 3'],
  ['R5', ',1', 'parseLedgerCsv: line 1 category must be a non-empty string'],
  ['R6', 'a,1\n,2', 'parseLedgerCsv: line 2 category must be a non-empty string'],
  // R7 引号空类目：输入 '"",1' → category "" → MT3 line 1（architect errata 9f29333；原稿 x,"" 为设计期误读）
  ['R7', '"",1', 'parseLedgerCsv: line 1 category must be a non-empty string'],
  ['R8', 'a,', 'parseMoney: text is empty or whitespace-only'],
  ['R9', 'a,abc', 'parseMoney: invalid numeric format in "abc"'],
  ['R10', 'a,--5', 'parseMoney: multiple sign symbols in "--5"'],
  ['R11', 'a,"x', 'parseCsvLine: unclosed quoted field'],
  ['R12', 'a,1\r\nb,2', 'parseCsvLine: line must be a single line (no \\n or \\r)'],
  ['R13', ' ', 'parseLedgerCsv: line 1 expects exactly 2 columns (category,amount), got 1'],
  // R14 原文行号守卫：中间空行亦占行 → line 3（D3；P2 修复 @ reviewer 80a24f8）
  ['R14', 'a,1\n\nb', 'parseLedgerCsv: line 3 expects exactly 2 columns (category,amount), got 1'],
];

describe('parseLedgerCsv — 拒绝向量 R1–R14（RangeError，消息逐字）', () => {
  for (const [id, input, message] of REJECT_RANGE) {
    it(`${id}: ${JSON.stringify(input)} → RangeError`, () => {
      assert.throws(
        () => parseLedgerCsv(input),
        (err) => {
          assert.ok(err instanceof RangeError, `${id} 应为 RangeError，实得 ${err?.constructor?.name}`);
          assert.equal(err.message, message);
          return true;
        },
      );
    });
  }

  it('R4 首个非法行即抛（line 2，不继续到 line 3）', () => {
    assert.throws(() => parseLedgerCsv('a,1\nb,2,3\nc,4'), /line 2 /);
  });

  it('R12 无 CRLF 支持：\\r 由 parseCsvLine 按 F004 D4 拒绝（委托逐字）', () => {
    assert.throws(() => parseLedgerCsv('a,1\r\nb,2'), /parseCsvLine: line must be a single line/);
  });
});

// ===== 计数锁：13 + 3 + 17 = 33 =====
describe('钉定向量计数四处一致（F004 P2#1 教训）', () => {
  it('接受 13 / summarize 3 / 拒绝 17 = 33', () => {
    assert.equal(ACCEPT.length, 13);
    assert.equal(REJECT_TYPE.length + REJECT_RANGE.length, 17);
    assert.equal(REJECT_TYPE.length, 3);
    assert.equal(REJECT_RANGE.length, 14);
    assert.equal(ACCEPT.length + 3 + REJECT_TYPE.length + REJECT_RANGE.length, 33);
  });
});
