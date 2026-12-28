/**
 * formatPercent(value, digits = 2) —— 把比例数格式化为百分比字符串。
 * 契约（docs/features/F002-percent-format.md）：
 *   (value * 100).toFixed(digits) + '%' —— IEEE-754 双精度下的原生最近舍入；
 *   二进制不可精确表示的边界值以钉定向量表为准，不声称十进制精确四舍五入。
 * 校验顺序 value 先于 digits（双非法 → TypeError）。
 */
export function formatPercent(value, digits = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`formatPercent: value must be a finite number, got ${String(value)}`);
  }
  if (!Number.isInteger(digits) || digits < 0 || digits > 6) {
    throw new RangeError(`formatPercent: digits must be an integer between 0 and 6, got ${String(digits)}`);
  }
  return (value * 100).toFixed(digits) + '%';
}
