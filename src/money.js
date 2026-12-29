/**
 * parseMoney(text) —— 把金额文本解析为数值（单位元）。
 * 契约（docs/features/F003-money-parse.md 钉定向量表）：
 *   类型门 → trim（内部空白拒绝）→ 括号负数 → 前缀（币种≤1 + 正负号≤1，顺序不限）
 *   → 整数（纯数字或严格千分位 \d{1,3}(,\d{3})+）→ 小数（≥1 位，原样保留不舍入）
 *   → Number 转换 → 有限防线 → 安全整数门（F013：非负幅值 > MAX_SAFE_INTEGER → RangeError）。
 * 错误二分（Q4）：非字符串 TypeError；其余一切校验失败（含溢出 / 超安全整数范围）RangeError。
 */
export function parseMoney(text) {
  if (typeof text !== 'string') {
    throw new TypeError(`parseMoney: text must be a string, got ${String(text)}`);
  }
  const s = text.trim();
  if (s.length === 0) {
    throw new RangeError('parseMoney: text is empty or whitespace-only');
  }
  if (/\s/.test(s)) {
    throw new RangeError('parseMoney: internal whitespace is not allowed');
  }

  let negative = false;
  let rest = s;

  // 括号负数：整体被 ASCII () 包裹；括号前只允许至多一个币种符号（"¥(5)" 合法），
  // 括号内若再带 +/- 则与括号互斥（"(-5)" / "-(5)" 非法）。
  if (rest.includes('(') || rest.includes(')')) {
    const open = rest.indexOf('(');
    const close = rest.lastIndexOf(')');
    const before = rest.slice(0, open);
    const inner = rest.slice(open + 1, close);
    const after = rest.slice(close + 1);
    if (open === -1 || close === -1 || close <= open || after.length > 0 || inner.length === 0) {
      throw new RangeError(`parseMoney: unbalanced parentheses in ${JSON.stringify(text)}`);
    }
    if (before.length > 0 && !/^[¥￥$]$/.test(before)) {
      throw new RangeError(`parseMoney: only a single currency symbol may precede parentheses in ${JSON.stringify(text)}`);
    }
    negative = true;
    rest = inner;
  }

  // 前缀：币种 {¥, ￥, $} 至多 1 个，正负号至多 1 个，顺序不限（D2）。
  let currencyCount = 0;
  let sign = 1;
  let signSeen = false;
  let i = 0;
  while (i < rest.length && '¥￥$+-'.includes(rest[i])) {
    const c = rest[i];
    if (c === '+' || c === '-') {
      if (signSeen) {
        throw new RangeError(`parseMoney: multiple sign symbols in ${JSON.stringify(text)}`);
      }
      signSeen = true;
      if (c === '-') sign = -1;
    } else {
      currencyCount += 1;
      if (currencyCount > 1) {
        throw new RangeError(`parseMoney: multiple currency symbols in ${JSON.stringify(text)}`);
      }
    }
    i += 1;
  }
  if (signSeen && negative) {
    throw new RangeError(`parseMoney: sign and parentheses are mutually exclusive in ${JSON.stringify(text)}`);
  }

  const digits = rest.slice(i);
  const m = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/.exec(digits);
  if (!m) {
    throw new RangeError(`parseMoney: invalid numeric format in ${JSON.stringify(text)}`);
  }
  const plain = m[1].replace(/,/g, '') + (m[2] !== undefined ? `.${m[2]}` : '');
  const value = Number(plain);
  if (!Number.isFinite(value)) {
    throw new RangeError(`parseMoney: number overflow in ${JSON.stringify(text)}`);
  }
  // F013 安全整数门（D1）：有限防线之后、符号应用之前——value 为剥离符号/逗号后的
  // 非负幅值，覆盖正负两侧（负号在 return 时才应用）；> MAX_SAFE_INTEGER 拒绝，
  // 避免 Number() 静默舍入成另一个数与输入不符（消息 HM1）。
  if (value > Number.MAX_SAFE_INTEGER) {
    throw new RangeError(`parseMoney: amount exceeds safe integer range in ${JSON.stringify(text)}`);
  }
  return negative || sign === -1 ? -value : value;
}
