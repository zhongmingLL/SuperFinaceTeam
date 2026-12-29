/**
 * F012: 账目报表渲染 —— renderLedgerReport(entries, options = {})。
 * 契约基准（docs/features/F012-ledger-report.md @ 8c2238b + errata 1 @ 69044fe + 复审修订）：
 * D1–D9 + 消息 MT1–MT4 + 接受向量 A1–A18 / TypeError T1–T11 / RangeError R1–R4（函数级 33）
 * + CLI 冒烟 C1–C10（见 scripts/ledger-report.mjs）。
 *
 * 复用既有原语（不重写聚合 / 格式化逻辑）：
 *   - F007 summarize：entries 校验 / UTF-16 键序 / 输入序累加 / 原型污染安全
 *   - F008 formatMoney：金额渲染（symbol/digits 透传）
 *   - F002 formatPercent：占比渲染（固定 2 位，不受 digits 透传影响）
 *
 * 校验顺序（D6）：entries（summarize 先）→ options 对象门（自产 MT1）→ 渲染期委托错误。
 * 分类行序 = Object.keys(byCategory)（D3，不得自行 re-sort——整数样键按 JS 对象枚举规则前置）。
 */
import { summarize } from './ledger.js';
import { formatMoney } from './money-format.js';
import { formatPercent } from './percent.js';

export function renderLedgerReport(entries, options = {}) {
  // D2/D6: 先委托 summarize（校验 + 聚合 + 键序 + 污染安全逐字继承）
  const { byCategory, total } = summarize(entries);

  // D6/D8: options 对象门（数组按 F008 先例合法；null 的 typeof 是 object，须特判）
  if (options === null || typeof options !== 'object') {
    throw new TypeError(
      `renderLedgerReport: options must be an object (if provided), got ${options === null ? 'null' : typeof options}`,
    );
  }

  // D5: moneyOptions 条件透传（仅 symbol === false / digits 已定义时写入）
  const moneyOptions = {};
  if (options.symbol === false) moneyOptions.symbol = false;
  if (options.digits !== undefined) moneyOptions.digits = options.digits;

  // D1: 首行 + 分类行* + 末行，每行以 \n 结尾（含末行）
  let report = 'Ledger Report\n';
  for (const category of Object.keys(byCategory)) {
    const amount = byCategory[category];
    let line = `  ${category}: ${formatMoney(amount, moneyOptions)}`;
    if (options.shares === true) {
      // D4: 仅 === true 启用；total === 0（含 ±0）→ share 传字面量 0
      const share = total === 0 ? 0 : amount / total;
      line += ` (${formatPercent(share, 2)})`;
    }
    report += `${line}\n`;
  }
  // D1/D4: 末行 Total 永不带占比；空 entries 时 digits 仍由此行 formatMoney(0) 触发校验
  report += `  Total: ${formatMoney(total, moneyOptions)}\n`;
  return report;
}
