import { summarize } from './ledger.js';

/**
 * filterLedger(entries, options = {}) —— 按条件过滤账目条目（纯函数、保序、浅拷贝、不修改输入）。
 * 契约（docs/features/F015-ledger-filter.md；kickoff @ 617707e，含 errata 1 + 复审修订 1；
 * 向量 65 = 接受 22（A1–A22）/ TypeError 36（T1–T36）/ RangeError 7（R1–R7））：
 *   校验顺序（D7，7 步）：
 *   ① entries 校验委托 summarize 逐字继承（summarize: 前缀不包装、1-based 索引、首错即抛）
 *   ② options 对象门（null / 非 object → TypeError MT1；数组按 F008 先例合法）
 *   ③ 未知键门（允许 {category, min, max}；Object.keys 不在集合 → RangeError MT2，按枚举序列出全部）
 *   ④ category 值门（已定义但非 string → TypeError MT3；不 trim 精确 ===；空串 "" 合法 = 空查询）
 *   ⑤ min 值门（已定义但非有限 number → TypeError MT4）
 *   ⑥ max 值门（同 → TypeError MT5）
 *   ⑦ min > max 门（RangeError MT6，got min=${String(min)}, max=${String(max)}）
 *   过滤（D8）：三条件 AND、双端含边界（amount >= min / amount <= max）、条件缺省 undefined 即跳过；
 *   -0 边界按 IEEE；返回新数组（命中的 entry 为同一对象引用）。
 */
const ALLOWED_OPTION_KEYS = new Set(['category', 'min', 'max']);

export function filterLedger(entries, options = {}) {
  // ① D2：entries 校验逐字委托 summarize（聚合结果丢弃）
  summarize(entries);

  // ② D3：options 对象门（数组按 F008 先例合法）
  if (options === null || typeof options !== 'object') {
    throw new TypeError(
      `filterLedger: options must be an object (if provided), got ${options === null ? 'null' : typeof options}`,
    );
  }

  // ③ D4：未知键门（Object.keys 插入序 / 整数样键 JS 枚举序；symbol 键不枚举 → 静默忽略）
  const unknownKeys = Object.keys(options).filter((key) => !ALLOWED_OPTION_KEYS.has(key));
  if (unknownKeys.length > 0) {
    throw new RangeError(
      `filterLedger: unknown option key(s): ${unknownKeys.map((key) => JSON.stringify(key)).join(', ')}`,
    );
  }

  const { category, min, max } = options;

  // ④ D5：category 值门（不 trim；空串 "" 合法）
  if (category !== undefined && typeof category !== 'string') {
    throw new TypeError('filterLedger: options.category must be a string');
  }
  // ⑤ D6：min 值门
  if (min !== undefined && (typeof min !== 'number' || !Number.isFinite(min))) {
    throw new TypeError('filterLedger: options.min must be a finite number');
  }
  // ⑥ D6：max 值门
  if (max !== undefined && (typeof max !== 'number' || !Number.isFinite(max))) {
    throw new TypeError('filterLedger: options.max must be a finite number');
  }
  // ⑦ D9：min > max 门（缺省 undefined 与数字比较恒 false）
  if (min > max) {
    throw new RangeError(
      `filterLedger: options.min must be <= options.max, got min=${String(min)}, max=${String(max)}`,
    );
  }

  // D8：三条件 AND、双端含边界、条件缺省 undefined 即跳过；filter 返回新数组（保序、同引用）
  return entries.filter((entry) => {
    if (category !== undefined && entry.category !== category) return false;
    if (min !== undefined && !(entry.amount >= min)) return false;
    if (max !== undefined && !(entry.amount <= max)) return false;
    return true;
  });
}
