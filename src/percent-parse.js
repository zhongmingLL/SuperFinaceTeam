/**
 * parsePercent(text) —— 把百分比字符串解析为比例数（formatPercent 的逆操作）。
 * 契约（docs/features/F011-percent-parse.md）：
 *   "12.34%" → 0.1234 —— Number(num) / 100，IEEE-754 双精度原生，无舍入。
 * 校验顺序（D2）：类型 → trim → 空串 → 内部空白 → 括号形态 → 括号×符号互斥
 *   → '%' 后缀 → 数字形态 /^\d+(\.\d+)?$/ → 计算 → 有限门 → 取负。
 * 错误二分（D1）：非 string → TypeError（MT1）；其余一切校验失败（含溢出）→ RangeError（MT2–MT8）。
 * 向量表：接受 13（A1–A13）+ 互逆 3（RT1–RT3）+ 拒绝 24（T1–T3 + R1–R21）= 40。
 */
export function parsePercent(text) {
  if (typeof text !== 'string') {
    throw new TypeError(`parsePercent: text must be a string, got ${String(text)}`);
  }
  const trimmed = text.trim();
  if (trimmed === '') {
    throw new RangeError('parsePercent: text is empty or whitespace-only');
  }
  if (/\s/.test(trimmed)) {
    throw new RangeError('parsePercent: internal whitespace is not allowed');
  }

  let body = trimmed;
  let negate = false;

  const hasParen = body.includes('(') || body.includes(')');
  if (hasParen) {
    if (!(body.startsWith('(') && body.endsWith(')'))) {
      throw new RangeError(`parsePercent: unbalanced parentheses in ${JSON.stringify(text)}`);
    }
    body = body.slice(1, -1);
    if (body.includes('+') || body.includes('-')) {
      throw new RangeError(
        `parsePercent: sign and parentheses are mutually exclusive in ${JSON.stringify(text)}`,
      );
    }
    negate = true;
  } else if (body.startsWith('+') || body.startsWith('-')) {
    negate = body.startsWith('-');
    body = body.slice(1);
  }

  if (!body.endsWith('%')) {
    throw new RangeError("parsePercent: text must end with '%'");
  }
  const numText = body.slice(0, -1);
  if (!/^\d+(\.\d+)?$/.test(numText)) {
    throw new RangeError(`parsePercent: invalid percent number format in ${JSON.stringify(text)}`);
  }

  const value = Number(numText) / 100;
  if (!Number.isFinite(value)) {
    throw new RangeError(`parsePercent: number overflow in ${JSON.stringify(text)}`);
  }
  return negate ? -value : value;
}
