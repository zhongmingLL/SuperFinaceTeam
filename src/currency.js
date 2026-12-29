/**
 * convertCurrency(amount, options) —— 多币种换算（单跳直连，原始 IEEE-754 乘积）。
 * 契约（docs/features/F014-currency-convert.md 钉定向量表，45 = 接受 14 / TypeError 13 / RangeError 18）：
 *   校验顺序（D2）：amount 类型/有限门 → amount 范围门（|amount| > MAX_SAFE_INTEGER）
 *   → options 门 → from/to 类型门 → from/to 空串门 → 恒等短路（from === to，不查表）
 *   → rates 门 → own-key 查找（Object.hasOwn 两级；继承键视为缺失）
 *   → row 形状门（own from 行非 null object）→ rate 值门（有限 number）
 *   → 乘法 result = amount * rate → 乘积范围门（result > MAX_SAFE_INTEGER，含 Infinity）
 *   → 返回 result（无舍入，无 digits；-0 按 IEEE 传播）。
 * 错误二分（D3）：类型/形状错 TypeError（MT1/MT3/MT4/MT6/MT8/MT10）；
 *   范围/缺失/内容非法 RangeError（MT2/MT5/MT7/MT9）。
 * 负侧乘积不在乘积门内（Risks R2：operator seq 330 拍板字面语义，A14 钉定）。
 */
export function convertCurrency(amount, options) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    throw new TypeError('convertCurrency: amount must be a finite number');
  }
  if (Math.abs(amount) > Number.MAX_SAFE_INTEGER) {
    throw new RangeError(
      `convertCurrency: amount exceeds safe integer range (|amount| > 9007199254740991), got ${String(amount)}`,
    );
  }
  if (options === null || typeof options !== 'object') {
    throw new TypeError('convertCurrency: options must be an object');
  }
  const { from, to, rates } = options;
  if (typeof from !== 'string') {
    throw new TypeError(`convertCurrency: from must be a string (got ${String(from)})`);
  }
  if (typeof to !== 'string') {
    throw new TypeError(`convertCurrency: to must be a string (got ${String(to)})`);
  }
  if (from.length === 0) {
    throw new RangeError('convertCurrency: from must be a non-empty string');
  }
  if (to.length === 0) {
    throw new RangeError('convertCurrency: to must be a non-empty string');
  }
  if (from === to) {
    return amount;
  }
  if (rates === null || typeof rates !== 'object') {
    throw new TypeError('convertCurrency: rates must be an object');
  }
  if (!Object.hasOwn(rates, from)) {
    throw new RangeError(
      `convertCurrency: missing exchange rate ${JSON.stringify(from)} -> ${JSON.stringify(to)}`,
    );
  }
  const row = rates[from];
  if (row === null || typeof row !== 'object') {
    throw new TypeError(`convertCurrency: rates[${JSON.stringify(from)}] must be an object`);
  }
  if (!Object.hasOwn(row, to)) {
    throw new RangeError(
      `convertCurrency: missing exchange rate ${JSON.stringify(from)} -> ${JSON.stringify(to)}`,
    );
  }
  const rate = row[to];
  if (typeof rate !== 'number' || !Number.isFinite(rate)) {
    throw new TypeError(
      `convertCurrency: rate ${JSON.stringify(from)} -> ${JSON.stringify(to)} must be a finite number (got ${String(rate)})`,
    );
  }
  const result = amount * rate;
  if (result > Number.MAX_SAFE_INTEGER) {
    throw new RangeError(
      `convertCurrency: converted amount exceeds safe integer range (result > 9007199254740991), got ${String(result)}`,
    );
  }
  return result;
}
