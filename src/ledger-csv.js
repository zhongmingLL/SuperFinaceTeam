/**
 * F010: 财务账目 CSV 导入 —— parseLedgerCsv / summarizeLedgerCsv。
 * 契约基准（docs/features/F010-ledger-csv-import.md）：D1–D9 + 消息钉定表 MT1–MT3
 * + 接受 A1–A13 / summarize S1–S3 / 拒绝 T1–T3 + R1–R14（共 33 向量）。
 *
 * 复用三原语（不重写解析逻辑）：
 *   - F004 parseCsvLine：逐行 CSV 字段解析（引号 / "" 转义 / 闭合后检查 / \r 拒绝）
 *   - F003 parseMoney：金额文本解析（币种 / 符号 / 括号负数 / 千分位 / 溢出防线）
 *   - F007 summarize：分类聚合（键序 UTF-16 + 原型污染安全）
 *
 * 错误契约：
 *   - 自产：text 非 string → TypeError（MT1）；列数 ≠ 2 → RangeError（MT2，1-based 行号）；
 *     category === "" → RangeError（MT3，1-based 行号）
 *   - 委托：parseCsvLine / parseMoney 的错误原样传播，不包装行号（D5/D6，Risks R2）
 */
import { parseCsvLine } from './csv.js';
import { parseMoney } from './money.js';
import { summarize } from './ledger.js';

export function parseLedgerCsv(text) {
  if (typeof text !== 'string') {
    throw new TypeError(`parseLedgerCsv: text must be a string, got ${String(text)}`);
  }

  const entries = [];
  const segments = text.split('\n'); // D1: 行切分；\r 不特殊处理（由 parseCsvLine 按 F004 D4 拒绝）

  for (let i = 0; i < segments.length; i += 1) {
    const line = segments[i];
    // D1: 段 === "" 跳过（中间空行 / 尾随换行产生的尾空段）；纯空白段不跳过（R13）
    if (line === '') continue;

    const lineNumber = i + 1; // D3: 1-based 行号（原文行号，空行亦占行）
    const fields = parseCsvLine(line);

    if (fields.length !== 2) {
      throw new RangeError(
        `parseLedgerCsv: line ${lineNumber} expects exactly 2 columns (category,amount), got ${fields.length}`,
      );
    }

    const category = fields[0];
    // D4: 仅拒绝空串；不 trim（" " 合法，与 F007 summarize 不 trim 一致）
    if (category === '') {
      throw new RangeError(`parseLedgerCsv: line ${lineNumber} category must be a non-empty string`);
    }

    // D5: parseMoney 错误原样传播（不包装行号）
    const amount = parseMoney(fields[1]);
    entries.push({ category, amount }); // D7: 精确 { category, amount }，无额外键
  }

  return entries;
}

export function summarizeLedgerCsv(text) {
  // D8: 直通组合（空输入 → [] → { byCategory: {}, total: 0 }）
  return summarize(parseLedgerCsv(text));
}
