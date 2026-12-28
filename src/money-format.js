/**
 * formatMoney(amount, options = {}) —— 把数值格式化为人类可读金额字符串。
 * 契约（docs/features/F008-money-format.md 钉定向量表）：
 *   校验顺序 amount 类型/有限 → 范围（|amount| >= 1e19）→ options → digits；
 *   组装 = 负号 + ¥（仅 options.symbol === false 关闭）+ 千分位分组幅值。
 *   负号判定 amount < 0（-0 无负号；真负数舍入到零仍带负号）；
 *   幅值直接 magnitude.toFixed(digits)（无 ×10^digits 缩放），仅整数部分分组。
 */
export function formatMoney(amount, options = {}) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    throw new TypeError('formatMoney: amount must be a finite number');
  }
  if (Math.abs(amount) >= 1e19) {
    throw new RangeError(
      `formatMoney: amount exceeds supported precision range (|amount| >= 1e19), got ${String(amount)}`,
    );
  }
  if (options === null || typeof options !== 'object') {
    throw new TypeError('formatMoney: options must be an object');
  }
  let digits = options.digits;
  if (digits === undefined) digits = 2;
  if (!Number.isInteger(digits) || digits < 0 || digits > 6) {
    throw new RangeError('formatMoney: digits must be an integer between 0 and 6');
  }
  const negative = amount < 0;
  const magnitude = negative ? -amount : amount;
  const fixed = magnitude.toFixed(digits);
  const [intPart, fracPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const rendered = fracPart === undefined ? grouped : `${grouped}.${fracPart}`;
  const sign = negative ? '-' : '';
  const symbol = options.symbol === false ? '' : '¥';
  return `${sign}${symbol}${rendered}`;
}
