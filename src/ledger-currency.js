/**
 * F018: 多币种账目汇总 —— parseLedgerCurrencyCsv / summarizeLedgerCurrency /
 * renderLedgerCurrencyReport。
 * 契约基准（docs/features/F018-multi-currency-ledger-summary.md @ 69bce2c + impl errata）：
 * D1–D12 + 消息表 SLC-MT1–7 / PLC-MT1–4 + 向量 69（A/T/R + 顺序守卫 + PA/PT/PR + RA/RT/RR
 * + CLI C1–C9）+ 变异 M1–M10 + AC×12。
 *
 * 复用既有原语（不重写解析 / 校验 / 换算 / 格式化逻辑）：
 *   - F007 summarize：entries 校验（category/amount，1-based 索引，逐字消息）
 *   - F014 convertCurrency：单条折算（缺失汇率 / 非法 rate / 乘积范围门逐字传播；恒等短路）
 *   - F004 parseCsvLine：CSV 行字段解析
 *   - F003 parseMoney：金额文本解析
 *   - F008 formatMoney：金额渲染（symbol/digits 透传；本模块不解自己渲染金额）
 *
 * 校验顺序（D2，7 步）：
 *   ① summarize(entries) 委托校验 → ② options 对象门（SLC-MT1）
 *   → ③ 未知键门（SLC-MT2，Object.keys 插入序全部列出）
 *   → ④ base 类型门（SLC-MT3）→ ⑤ base 空串门（SLC-MT4）
 *   → ⑥ rates 门（undefined → {}；null/非 object → SLC-MT5）
 *   → ⑦ 逐条 currency 门（undefined/缺失 → base；非 string → SLC-MT6；"" → SLC-MT7）
 *   → 委托 convertCurrency 逐条折算 → 输入序聚合（D4，无舍入）。
 * 聚合（D4/D5）：byCategory/total 为 base 口径；byCurrency[CUR] = { amount 原币小计,
 *   baseAmount base 口径小计 }；累加按输入序，首值直接写入（-0 按 IEEE 传播）；
 *   键序 = Map 累加后 UTF-16 排序 + Object.fromEntries（整数样键由 JS 枚举规则前置，
 *   "__proto__" 等成为 own 键，污染安全）。
 */

import { summarize } from './ledger.js';
import { convertCurrency } from './currency.js';
import { parseCsvLine } from './csv.js';
import { parseMoney } from './money.js';
import { formatMoney } from './money-format.js';

const SUMMARIZE_OPTION_KEYS = new Set(['base', 'rates']);
const RENDER_OPTION_KEYS = new Set(['base', 'rates', 'symbol', 'digits']);

// D2 步骤 ②–⑥：options 门（summarize 与 render 共用，错误消息按 SLC-MT 逐字）
function validateCurrencyOptions(options, allowedKeys) {
  if (options === null || typeof options !== 'object') {
    throw new TypeError(
      `summarizeLedgerCurrency: options must be an object (if provided), got ${options === null ? 'null' : typeof options}`,
    );
  }

  const unknownKeys = Object.keys(options).filter((key) => !allowedKeys.has(key));
  if (unknownKeys.length > 0) {
    throw new RangeError(
      `summarizeLedgerCurrency: unknown option key(s): ${unknownKeys.map((key) => JSON.stringify(key)).join(', ')}`,
    );
  }

  const { base } = options;
  if (typeof base !== 'string') {
    throw new TypeError('summarizeLedgerCurrency: options.base must be a string');
  }
  if (base.length === 0) {
    throw new RangeError('summarizeLedgerCurrency: options.base must be a non-empty string');
  }

  const { rates: rawRates } = options;
  let rates;
  if (rawRates === undefined) {
    rates = {}; // D2-6: undefined → {}（缺失汇率由 F014 委托报错，不豁免恒等路径）
  } else if (rawRates === null || typeof rawRates !== 'object') {
    throw new TypeError('summarizeLedgerCurrency: options.rates must be an object');
  } else {
    rates = rawRates;
  }

  return { base, rates };
}

// D2 全 7 步 + D3 转换委托 + D4/D5 聚合（summarize 公开 API 与 render 共用）
function summarizeLedgerCurrencyCore(entries, options, allowedKeys) {
  // ① D2-1：entries 校验逐字委托 summarize（聚合结果丢弃，仅为校验与错误顺序）
  summarize(entries);

  // ②–⑥ D2-2..6：options 门
  const { base, rates } = validateCurrencyOptions(options, allowedKeys);

  // ⑦ D2-7：逐条 currency 门（首个非法索引即抛；缺失/undefined 视为 base —— Q1=1A）
  const fromCurrencies = new Array(entries.length);
  for (let i = 0; i < entries.length; i += 1) {
    const currency = entries[i].currency;
    if (currency === undefined) {
      fromCurrencies[i] = base;
      continue;
    }
    if (typeof currency !== 'string') {
      throw new TypeError(
        `summarizeLedgerCurrency: entries[${i}].currency must be a string (got ${String(currency)})`,
      );
    }
    if (currency.length === 0) {
      throw new RangeError(
        `summarizeLedgerCurrency: entries[${i}].currency must be a non-empty string`,
      );
    }
    fromCurrencies[i] = currency;
  }

  // D3/D4：逐条委托 convertCurrency（逐字传播 F014 错误），按输入序累加（无舍入）
  const categoryTotals = new Map();
  const currencyTotals = new Map();
  let total;
  for (let i = 0; i < entries.length; i += 1) {
    const { category, amount } = entries[i];
    const from = fromCurrencies[i];
    const converted = convertCurrency(amount, { from, to: base, rates });

    if (categoryTotals.has(category)) {
      categoryTotals.set(category, categoryTotals.get(category) + converted);
    } else {
      categoryTotals.set(category, converted); // 首值直接写入：保留 -0（A8）
    }

    total = total === undefined ? converted : total + converted;

    const bucket = currencyTotals.get(from);
    if (bucket === undefined) {
      currencyTotals.set(from, { amount, baseAmount: converted });
    } else {
      bucket.amount += amount;
      bucket.baseAmount += converted;
    }
  }
  if (total === undefined) total = 0; // D6 空输入

  // D5：键序 UTF-16 排序 + Object.fromEntries（整数样键 JS 枚举前置；own "__proto__"）
  const byCategory = Object.fromEntries(
    [...categoryTotals.keys()].sort().map((key) => [key, categoryTotals.get(key)]),
  );
  const byCurrency = Object.fromEntries(
    [...currencyTotals.keys()].sort().map((key) => [key, currencyTotals.get(key)]),
  );
  return { byCategory, total, byCurrency };
}

export function summarizeLedgerCurrency(entries, options) {
  return summarizeLedgerCurrencyCore(entries, options, SUMMARIZE_OPTION_KEYS);
}

export function parseLedgerCurrencyCsv(text) {
  if (typeof text !== 'string') {
    throw new TypeError(`parseLedgerCurrencyCsv: text must be a string, got ${String(text)}`);
  }

  const entries = [];
  const segments = text.split('\n'); // D7/F010 D1: 行切分（\r 由 parseCsvLine 拒绝）

  for (let i = 0; i < segments.length; i += 1) {
    const line = segments[i];
    if (line === '') continue; // 空行 / 尾随换行产生的尾空段跳过（空行仍占行号）

    const lineNumber = i + 1; // 1-based 原文行号（空行亦占行）
    const fields = parseCsvLine(line); // 委托错误逐字传播，不包装行号（D8）

    if (fields.length !== 3) {
      throw new RangeError(
        `parseLedgerCurrencyCsv: line ${lineNumber} expects exactly 3 columns (category,amount,currency), got ${fields.length}`,
      );
    }

    const category = fields[0];
    if (category === '') {
      throw new RangeError(`parseLedgerCurrencyCsv: line ${lineNumber} category must be a non-empty string`);
    }

    // D7 行内序：列数 → category 空串门 → currency 空串门 → parseMoney 委托
    const currency = fields[2];
    if (currency === '') {
      throw new RangeError(`parseLedgerCurrencyCsv: line ${lineNumber} currency must be a non-empty string`);
    }

    const amount = parseMoney(fields[1]); // 委托错误逐字传播（D8）
    entries.push({ category, amount, currency }); // D9 精确三键
  }

  return entries;
}

export function renderLedgerCurrencyReport(entries, options = {}) {
  // D10：委托多币种汇总（entries/options/currency/convert 错误逐字，SLC-MT 前缀不 re-prefix）
  const { byCategory, total, byCurrency } = summarizeLedgerCurrencyCore(
    entries,
    options,
    RENDER_OPTION_KEYS,
  );

  // D11：moneyOptions 透传 symbol/digits（仅 symbol === false / digits 已定义）
  const moneyOptions = {};
  if (options.symbol === false) moneyOptions.symbol = false;
  if (options.digits !== undefined) moneyOptions.digits = options.digits;

  // D11：原币金额固定 symbol:false；digits 仍透传（币种码已在行首标注）
  const originalMoneyOptions = { symbol: false };
  if (options.digits !== undefined) originalMoneyOptions.digits = options.digits;

  let report = 'Ledger Currency Report\n';
  for (const category of Object.keys(byCategory)) {
    report += `  ${category}: ${formatMoney(byCategory[category], moneyOptions)}\n`;
  }
  report += `  Total: ${formatMoney(total, moneyOptions)}\n`;
  report += 'By Currency\n';
  for (const currency of Object.keys(byCurrency)) {
    const { amount, baseAmount } = byCurrency[currency];
    report += `  ${currency}: ${formatMoney(amount, originalMoneyOptions)} (${formatMoney(baseAmount, moneyOptions)})\n`;
  }
  return report;
}
