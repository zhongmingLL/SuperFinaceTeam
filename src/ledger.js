/**
 * summarize(entries) —— 把账目条目 [{category, amount}] 聚合为分类小计与总计。
 * 契约（docs/features/F007-ledger-summary.md 钉定向量表 A1–A11 / R1–R12）：
 *   数组门 → entry 形状门 → category 非空 string 门（不 trim）→ amount 有限 number 门；
 *   内部 Map 按输入顺序累加（浮点加法不满足结合律 → 累加顺序确定）；
 *   byCategory = Object.fromEntries(sortedMap)，键序 = 默认 UTF-16 排序，
 *   且原型污染安全（Object.fromEntries 使 "__proto__" 等成为 own 键）。
 */
export function summarize(entries) {
  if (!Array.isArray(entries)) {
    throw new TypeError(`summarize: entries must be an array, got ${typeof entries}`);
  }

  const totals = new Map();
  let total = 0;

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new TypeError(`summarize: entries[${i}] must be a non-null object (not array), got ${typeof entry}`);
    }
    const { category, amount } = entry;
    if (typeof category !== 'string' || category.length === 0) {
      throw new TypeError(`summarize: entries[${i}].category must be a non-empty string`);
    }
    if (typeof amount !== 'number' || !Number.isFinite(amount)) {
      throw new TypeError(`summarize: entries[${i}].amount must be a finite number`);
    }
    totals.set(category, (totals.get(category) ?? 0) + amount);
    total += amount;
  }

  const sortedKeys = [...totals.keys()].sort();
  const byCategory = Object.fromEntries(sortedKeys.map((key) => [key, totals.get(key)]));
  return { byCategory, total };
}
