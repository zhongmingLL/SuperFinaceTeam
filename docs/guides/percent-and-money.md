# 百分比与金额工具使用指南

> 本文是 SuperFinaceTeam 金融工具原语的使用入口：输入 → 输出示例、抛错规则与边界注记。契约基准为各 feature doc 的钉定向量表；本文全部示例均经 `node` 直跑真实函数核验（Node v24.19.0）。
> 覆盖原语：`formatPercent`（[F002](../features/F002-percent-format.md)）、`parseMoney`（[F003](../features/F003-money-parse.md)）、`formatMoney`（[F008](../features/F008-money-format.md)）、`parseLedgerCsv` / `summarizeLedgerCsv`（[F010](../features/F010-ledger-csv-import.md)）、`parsePercent`（[F011](../features/F011-percent-parse.md)）、`renderLedgerReport` + `ledger-report` CLI（[F012](../features/F012-ledger-report.md)）、`convertCurrency`（[F014](../features/F014-currency-convert.md)）、`filterLedger`（[F015](../features/F015-ledger-filter.md)）、`parseLedgerCurrencyCsv` / `summarizeLedgerCurrency` / `renderLedgerCurrencyReport` + `ledger-currency-report` CLI（[F018](../features/F018-multi-currency-ledger-summary.md)）与 `sortLedgerCurrency` + sort 选项 + CLI `--category`/`--sort`（[F019](../features/F019-multi-currency-filter-sort.md)）——各组原语见下文对应小节。

## `formatPercent(value, digits = 2)` — 百分比格式化

`src/percent.js`：把比例数格式化为百分比字符串，实现为 `(value * 100).toFixed(digits) + '%'`。

```js
import { formatPercent } from '../../src/percent.js';

formatPercent(0.1234);            // "12.34%"   常规（默认 2 位）
formatPercent(0.1234, 0);         // "12%"      digits = 0
formatPercent(0.1234, 6);         // "12.340000%"
formatPercent(0);                 // "0.00%"
formatPercent(-0.05);             // "-5.00%"   负数保留负号
formatPercent(1.234);             // "123.40%"  > 100%
formatPercent(1);                 // "100.00%"  跨 1
formatPercent(0.12345);           // "12.35%"   舍入边界·向上进位
formatPercent(0.01005);           // "1.00%"    舍入边界·向下截断
formatPercent(0.1234, undefined); // "12.34%"   显式 undefined 走默认 2
```

### 抛错规则

| 条件 | 错误类型 | 说明 |
|---|---|---|
| `value` 非 number 或非有限数（`NaN` / `±Infinity` / `"0.5"` / `null` / `undefined`） | `TypeError` | 错误消息含 `value` |
| `\|value\|` ≥ 1e19（缩放后 ≥ 1e21，如 `1e19` / `1e20` / `1e21` / `-1e19`） | `RangeError` | 范围守卫（F006 hotfix），不再返回指数形式；错误消息含 `value` |
| `digits` 非 0–6 整数（`2.5` / `-1` / `7` / `"2"` / `null`） | `RangeError` | 错误消息含 `digits` |

- 校验顺序：`value` 类型/有限（`TypeError`）→ `value` 范围（`RangeError`）→ `digits`（`RangeError`）：`formatPercent(NaN, 7)` 抛 `TypeError`；`formatPercent(1e19, 7)` 抛 value 范围 `RangeError`（不会落到 `digits`）
- `digits = -0` 合法，视为 0；`digits` 省略或显式传入 `undefined` 走默认值 2

### 边界注记

- 舍入为 `Number.prototype.toFixed` 的 IEEE-754 双精度原生最近舍入，**不是十进制精确四舍五入**：`formatPercent(0.12345) → "12.35%"`（二进制偏上，进位）与 `formatPercent(0.01005) → "1.00%"`（经典 1.005 陷阱，二进制偏下，截断）并存。边界值以 [F002 钉定向量表](../features/F002-percent-format.md) 为契约；十进制精确舍入不在本工具范围，需要时另立 feature。
- 原生边界（超出常规展示范围）：`formatPercent(-0) → "0.00%"`（无负号）；负数微小值舍入到零保留负号（`formatPercent(-0.00001) → "-0.00%"`、`formatPercent(-0.0001, 0) → "-0%"`）；**范围守卫**（F006 hotfix 修订）：`|value| ≥ 1e19`（缩放后 ≥ 1e21）→ `RangeError`（如 `formatPercent(1e19)` / `formatPercent(1e21, 2)`），不再返回指数形式；阈值下（`formatPercent(9.99e18) → "999000000000000000000.00%"`）仍为固定小数

## `parseMoney(text)` — 金额字符串解析

`src/money.js`：把常见金额文本（千分位 / 币种 / 正负号 / 括号负数）解析为数值（单位元），返回 `number`。

```js
import { parseMoney } from '../../src/money.js';

parseMoney('1,234.56');      // 1234.56    常规（严格千分位）
parseMoney('¥1,234.50');     // 1234.5     币种只剥离，不返回币种
parseMoney('-1,000');        // -1000
parseMoney('+12.5');         // 12.5
parseMoney('  ¥1,234.50  '); // 1234.5     首尾空白 trim
parseMoney('-$5');           // -5         币种与正负号顺序不限
parseMoney('$-5');           // -5
parseMoney('(1,234.50)');    // -1234.5    会计括号负数
parseMoney('¥(5)');          // -5         括号前允许至多一个币种符号
parseMoney('1.234');         // 1.234      小数位原样保留，不四舍五入
parseMoney('1,234,567,890'); // 1234567890 多组千分位
parseMoney('0');             // 0
parseMoney('9,007,199,254,740,991'); // 9007199254740991 恰 MAX_SAFE_INTEGER 仍接受（F013）
parseMoney('9007199254740991.2');    // 9007199254740991 分数 < 0.5 就近下取仍 ≤ MAX（F013）
```

### 抛错规则

错误二分：**非字符串 → `TypeError`**（消息含 `text`）；**其余一切校验失败（含溢出 / 超安全整数范围）→ `RangeError`**。

| 条件 | 错误类型 | 示例输入 |
|---|---|---|
| 非字符串 | `TypeError` | `1234.56` / `null` / `undefined` |
| 空串 / 纯空白 | `RangeError` | `""` / `"   "` |
| 字母 / 科学计数法 / 内部空白 | `RangeError` | `"abc"` / `"1e5"` / `"12 34"` |
| 集合外或位置错误的币种符号 | `RangeError` | `"US$5"` / `"5元"` / `"€5"` / `"£5"` |
| 千分位非法 | `RangeError` | `"1,23"` / `"12,34,567"` / `"1,2,3"` |
| 小数格式非法 | `RangeError` | `"123."` / `".5"` / `"1.2.3"` |
| 括号非法 / 与符号互斥 | `RangeError` | `"（123）"` / `"(5"` / `"5)"` / `"(-5)"` / `"-(5)"` |
| 重复符号 / 符号后空隙 | `RangeError` | `"--5"` / `"¥$5"` / `"¥ 1,234"` |
| 溢出（非有限） | `RangeError` | 309 位 `9`（`"9".repeat(309)`）→ `number overflow` |
| 超出安全整数范围（有限但 > `MAX_SAFE_INTEGER`） | `RangeError` | `"9,007,199,254,740,993"` / `"9007199254740991.5"` / `"10000000000000000"` → 消息 `parseMoney: amount exceeds safe integer range in "…"`（F013 hotfix） |

### 语法与边界注记

- 解析顺序：类型门 → trim（首尾空白剥离；内部空白拒绝）→ 括号负数 → 前缀（币种 `{¥, ￥, $}` 至多 1 个 + `+`/`-` 至多 1 个，顺序不限）→ 整数（纯数字或严格千分位 `\d{1,3}(,\d{3})+`）→ 小数（`.` 后至少 1 位）→ `Number()` 转换 → 有限防线（`Number.isFinite`，溢出 throw）→ 安全整数门（F013：非负幅值 > `Number.MAX_SAFE_INTEGER` → throw）
- 币种符号仅 `{¥, ￥, $}`；`€` / `£` / `US$` / 后缀 `"元"` 均拒绝。返回值只有 `number`，不返回币种
- 括号负数（Q1）：`(...)` 包裹整体表示负数；括号前允许至多一个币种符号（`"¥(5)" → -5`）；括号内按前缀规则允许币种（`"(¥5)" → -5`）；`+`/`-` 与括号互斥（`"(-5)"` / `"-(5)"` 非法）；括号必须 ASCII `()`
- 小数位不限、原样保留（Q2）：`"1.234" → 1.234`；本工具不做任何舍入，也不做入账级小数位限制
- 全角拒绝（D6）：全角数字 / 括号 / 逗号一律非法，不做全角归一化；不接受科学计数法（`"1e5"` 拒绝）
- `-0`（R4）：`parseMoney('-0')` 返回原生 `-0`（需 `Object.is` 才能区分），`"(0)"` / `"$(0)"` 同样返回 `-0`；`parseMoney('0')` 返回 `0`
- 溢出防线（D5）：转换结果必须有限，309 位 `9` → `Infinity` → `RangeError`（消息 `number overflow`）
- 安全整数范围门（F013 hotfix）：有限防线**之后**、符号应用**之前**，非负幅值 > `Number.MAX_SAFE_INTEGER`（9007199254740991）→ `RangeError`（消息 `parseMoney: amount exceeds safe integer range in "…"`）——避免 `Number()` 将超安全整数的有限大数静默舍入成另一个数（如 `parseMoney('9,007,199,254,740,993')` 不再返回 `9007199254740992`）。恰 MAX 仍接受（`parseMoney('9,007,199,254,740,991') → 9007199254740991`）；分数按 IEEE-754 就近舍入后判定（`parseMoney('9007199254740991.2') → 9007199254740991` 接受，`parseMoney('9007199254740991.5')` / `parseMoney('9007199254740991.99')` → `RangeError`）；309 位 `9`（`Infinity`）仍走既有 `number overflow` 消息（有限防线在前）

## `formatMoney(amount, options = {})` — 金额格式化

`src/money-format.js`：把数值格式化为人类可读金额字符串（¥ 前缀 + 千分位 + 固定小数），是 F003 `parseMoney` 的逆操作。钉定契约见 [F008 金额格式化 formatMoney](../features/F008-money-format.md)。

```js
import { formatMoney } from '../../src/money-format.js';

formatMoney(1234.5);                        // "¥1,234.50"                        默认（2 位小数 + ¥ + 千分位）
formatMoney(-1234.5);                       // "-¥1,234.50"                       负号在币符外
formatMoney(0);                             // "¥0.00"
formatMoney(-0);                            // "¥0.00"                            -0 无负号
formatMoney(1234.5, { symbol: false });     // "1,234.50"                         仅 === false 关闭 ¥
formatMoney(1234.5, { digits: 0 });         // "¥1,235"                           tie 取较大
formatMoney(1234.5, { digits: 6 });         // "¥1,234.500000"                    分组只作用于整数部分
formatMoney(-0.001, { digits: 0 });         // "-¥0"                             真负数舍入到零仍带负号
formatMoney(-0.001);                        // "-¥0.00"                           同上（默认 2 位）
formatMoney(1234.5, { digits: undefined }); // "¥1,234.50"                        显式 undefined 走默认 2
formatMoney(1234.5, { symbol: 0 });         // "¥1,234.50"                        仅 === false 关闭（0 仍保留 ¥）
formatMoney(1.005);                         // "¥1.00"                            toFixed 原生舍入·下截陷阱
formatMoney(2.675);                         // "¥2.67"                            下截陷阱
formatMoney(1e18);                          // "¥1,000,000,000,000,000,000.00"    大数定点（无 ×10^digits 缩放）
```

### 抛错规则

| 条件 | 错误类型 | 消息 / 说明 |
|---|---|---|
| `amount` 非 number 或非有限数（`NaN` / `±Infinity` / `"1234.5"` / `null` / `undefined`） | `TypeError` | `formatMoney: amount must be a finite number` |
| `\|amount\|` ≥ 1e19（如 `1e19` / `-1e19` / `1e21`） | `RangeError` | `formatMoney: amount exceeds supported precision range (\|amount\| >= 1e19), got <String(amount)>`（范围守卫，阈值语义同 F006） |
| `options` 非 null 对象（`null` / `"x"` / `42`） | `TypeError` | `formatMoney: options must be an object` |
| `options.digits` 非 0–6 整数（`2.5` / `-1` / `7` / `"2"` / `null`） | `RangeError` | `formatMoney: digits must be an integer between 0 and 6` |

- 校验顺序：`amount` 类型/有限（`TypeError`）→ `amount` 范围（`RangeError`）→ `options`（`TypeError`）→ `digits`（`RangeError`）：`formatMoney(NaN, { digits: 9 })` 抛 `TypeError`；`formatMoney(1e19, { digits: 9 })` 抛 amount 范围 `RangeError`（不会落到 digits）；`formatMoney(1e19, "x")` 抛范围 `RangeError`；`formatMoney(NaN, "x")` 抛 `TypeError`
- `digits` 省略或显式传入 `undefined` 走默认值 2；`digits: -0` 合法，视为 0；`options` 传 `undefined` 走默认（数组亦合法，额外键忽略）

### 边界注记

- 负号判定 `amount < 0`：`-0` 无负号（`formatMoney(-0) → "¥0.00"`）；真负数即使幅值舍入渲染为 0 仍带负号（`formatMoney(-0.001, { digits: 0 }) → "-¥0"`、`formatMoney(-0.001) → "-¥0.00"`）
- 舍入为 `Number.prototype.toFixed` 的 IEEE-754 双精度原生最近舍入，**不是十进制精确四舍五入**（同 F002）：`formatMoney(1.005) → "¥1.00"`（下截）、`formatMoney(2.675) → "¥2.67"`、tie 取较大（`1234.5, digits 0 → "¥1,235"`）。边界值以 [F008 钉定向量表](../features/F008-money-format.md) 为契约；十进制精确格式化不在本工具范围
- 千分位分组只作用于整数部分，小数部分原样拼接：`formatMoney(1234.5, { digits: 6 }) → "¥1,234.500000"`
- 大数定点：幅值路径为 `magnitude.toFixed(digits)`（无 `×10^digits` 缩放，F006 教训）；`|amount| < 1e19` 恒为定点输出（`formatMoney(1e18) → "¥1,000,000,000,000,000,000.00"`、`formatMoney(9.99e18, { symbol: false }) → "9,990,000,000,000,000,000.00"`）；`|amount| ≥ 1e19` → `RangeError`
- `symbol` 开关仅 `options.symbol === false` 关闭 ¥；`undefined` / `null` / `0` / `""` / `true` 均保留（`formatMoney(1234.5, { symbol: 0 }) → "¥1,234.50"`）
- 币种固定为 `¥`；多币种符号 / Intl locale / 括号会计格式 / CLI 均不在本工具范围，需要时另立 feature

## `parsePercent(text)` — 百分比解析

`src/percent-parse.js`：把百分比文本解析为比例数（`formatPercent` 的逆操作），返回 `number`。钉定契约见 [F011 百分比解析 parsePercent](../features/F011-percent-parse.md)。

```js
import { parsePercent } from '../../src/percent-parse.js';
import { formatPercent } from '../../src/percent.js';

parsePercent('12.34%');   // 0.1234         常规
parsePercent('12%');      // 0.12           整数
parsePercent('0%');       // 0
parsePercent('100%');     // 1
parsePercent('-12.34%');  // -0.1234        负号
parsePercent('+12.34%');  // 0.1234         正号
parsePercent('(3.5%)');   // -0.035         括号负数（与 +/- 互斥）
parsePercent(' 12.34% '); // 0.1234         首尾 trim（内部空白拒绝）
parsePercent('007%');     // 0.07           前导零允许
parsePercent('-0%');      // -0             负零原生保留（Object.is 才可区分）
parsePercent('12.345%');  // 0.12345        IEEE-754 原生，无舍入
formatPercent(parsePercent('12.34%'));  // "12.34%"  互逆闭环（百分数字符串小数位 ≤2）
formatPercent(parsePercent('12.345%')); // "12.35%"  互逆不对称：format 原生舍入上偏（钉定真相）
```

### 抛错规则

错误二分：**非字符串 → `TypeError`**（消息含 `text`）；**其余一切校验失败（含溢出）→ `RangeError`**。

| 条件（消息 ID） | 错误类型 | 消息（逐字） / 示例输入 |
|---|---|---|
| 非字符串（MT1） | `TypeError` | `parsePercent: text must be a string, got ${String(text)}`（`123` → `got 123` / `null` → `got null` / `undefined` → `got undefined`） |
| trim 后为空（MT2） | `RangeError` | `parsePercent: text is empty or whitespace-only`（`""` / `"   "`） |
| trim 后含内部空白（MT3） | `RangeError` | `parsePercent: internal whitespace is not allowed`（`"12.34 %"` / `"1 2%"` / `"12\t34%"`） |
| 含括号但非整体合法包裹（MT4） | `RangeError` | `parsePercent: unbalanced parentheses in ${JSON.stringify(text)}`（`"(3.5%"` / `"-(3.5%)"` / 孤立 `"12.34)%"` / `" (3.5% "` 含原始首尾空格） |
| `(...)` 内带 `+` / `-`（MT5） | `RangeError` | `parsePercent: sign and parentheses are mutually exclusive in ${JSON.stringify(text)}`（`"(-3.5%)"` / `"(+3.5%)"` / `"(12+3%)"`） |
| 剥离括号 / 符号后不以 `%` 结尾（MT6） | `RangeError` | `parsePercent: text must end with '%'`（`"12.34"` / `"12%3"`） |
| 数字部分不匹配 `/^\d+(\.\d+)?$/`（MT7） | `RangeError` | `parsePercent: invalid percent number format in ${JSON.stringify(text)}`（`"%"` / `"12.3.4%"` / `"1,234.5%"` / `"1e3%"` / `"１２%"` / `"¥12%"` / `".5%"` / `"5.%"`） |
| 计算结果非有限（MT8） | `RangeError` | `parsePercent: number overflow in ${JSON.stringify(text)}`（`"9".repeat(309) + "%"`） |

- 校验顺序（D2）：**type → trim → 空串 → 内部空白 → 括号形态 → 括号×符号互斥 → `%` 后缀 → 数字形态 → 计算 → 有限门 → 取负**
  - `parsePercent("(3.5 %)")` → `parsePercent: internal whitespace is not allowed`（内部空白先于括号检查）
  - `parsePercent("(-3.5%")` → `parsePercent: unbalanced parentheses in "(-3.5%"`（括号形态先于括号×符号互斥）

### 边界注记

- trim 为原生 `text.trim()`：首尾空格 / tab / newline 均可（`parsePercent("\t12.34%\n") → 0.1234`）；内部空白独立拒绝（MT3）
- 括号负数 `(...)` 必须整体合法包裹且与 `+` / `-` 互斥；`%` 必须在结尾；数字部分 `/^\d+(\.\d+)?$/`（≥1 位整数 + 可选 ≥1 位小数）：前导零允许（`"007%"` → `0.07`），不接受千分位逗号、指数 `e`、全角数字、币种符号、`.5%` / `5.%`
- `-0` 原生保留：`parsePercent("-0%")` / `parsePercent("(0%)")` → `-0`（`Object.is` 可区分）；`parsePercent("0%")` / `parsePercent("+0%")` → `+0`
- 与 `formatPercent` 互逆仅在「百分数字符串小数位 ≤2 且 `|value| < 1e19`」内保证：`"12.345%"` → `0.12345` → `formatPercent` → `"12.35%"`（原生舍入上偏，钉定真相非缺陷）
- 解析层不做展示层 `≥1e19` 范围守卫（F006）：可返回 `|value| ≥ 1e19` 的有限值（如 `"1" + "0".repeat(21) + "%"` → `1e19`），此时再交 `formatPercent` 会抛 `RangeError`
- 溢出防线只针对计算结果非有限：309 位数字 + `%` → `Infinity` → MT8；308 位（`1e306` 有限）不触发
- 自产消息中的 `${JSON.stringify(text)}` 使用**原始入参**（未 trim）：`parsePercent(" (3.5% ")` 的消息为 `parsePercent: unbalanced parentheses in " (3.5% "`

## `convertCurrency(amount, options)` — 多币种换算

`src/currency.js`：按嵌套汇率表 `rates[from][to]` 做单跳直连换算，返回 `number`（原始 IEEE-754 乘积，无舍入）。钉定契约见 [F014 多币种换算 convertCurrency](../features/F014-currency-convert.md)。

```js
import { convertCurrency } from '../../src/currency.js';

const rates = { USD: { EUR: 0.9, JPY: 149.5 } };

convertCurrency(100, { from: 'USD', to: 'EUR', rates });            // 90                 基础直连（100 × 0.9）
convertCurrency(-50, { from: 'USD', to: 'EUR', rates });            // -45                负金额
convertCurrency(123.45, { from: 'USD', to: 'USD', rates: {} });     // 123.45             恒等短路：不查表，空表合法
convertCurrency(0.1, { from: 'USD', to: 'JPY', rates: { USD: { JPY: 3 } } }); // 0.30000000000000004  原始 IEEE 乘积，无舍入
convertCurrency(1, { from: 'USD', to: 'JPY', rates });              // 149.5              现实汇率
convertCurrency(7, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 0.5 } } }); // 3.5
convertCurrency(-0, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 2 } } });  // -0                 IEEE -0 × 正 → -0（Object.is）
convertCurrency(-0, { from: 'USD', to: 'EUR', rates: { USD: { EUR: -2 } } }); // 0                  IEEE -0 × 负 → +0（Object.is）
convertCurrency(9007199254740991, { from: 'USD', to: 'USD', rates: {} }); // 9007199254740991  恰 MAX_SAFE_INTEGER 接受
convertCurrency(-9007199254740991, { from: 'USD', to: 'JPY', rates: { USD: { JPY: 3 } } }); // -27021597764222972  负侧乘积按拍板字面语义返回
```

### 抛错规则

错误二分：**类型 / 形状错 → `TypeError`**（MT1 / MT3 / MT4 / MT6 / MT8 / MT10）；**范围 / 缺失 / 内容非法 → `RangeError`**（MT2 / MT5 / MT7 / MT9）。

| 条件（消息 ID） | 错误类型 | 消息（逐字） / 示例输入 |
|---|---|---|
| amount 非 number 或非有限（MT1） | `TypeError` | `convertCurrency: amount must be a finite number`（`"100"` / `NaN` / `±Infinity`） |
| `\|amount\| > Number.MAX_SAFE_INTEGER`（MT2） | `RangeError` | `convertCurrency: amount exceeds safe integer range (\|amount\| > 9007199254740991), got ${String(amount)}`（`1e16` → `got 10000000000000000` / `-1e16` → `got -10000000000000000`） |
| `options` 非对象（MT3） | `TypeError` | `convertCurrency: options must be an object`（`null` / `42` / `"x"` / `true` / `undefined`；数组按 object 合法） |
| `from` / `to` 非 string（MT4） | `TypeError` | `convertCurrency: ${code} must be a string (got ${String(value)})`（`${code}` ∈ `from` / `to`；`from: 1` → `convertCurrency: from must be a string (got 1)` / `to: undefined` → `convertCurrency: to must be a string (got undefined)`） |
| `from` / `to` 为空串（MT5） | `RangeError` | `convertCurrency: ${code} must be a non-empty string`（`from: ""` → `convertCurrency: from must be a non-empty string`） |
| `rates` 非对象（MT6） | `TypeError` | `convertCurrency: rates must be an object`（`rates: null` / `rates: "x"`；数组按 object 合法） |
| 缺失汇率（MT7） | `RangeError` | `convertCurrency: missing exchange rate ${JSON.stringify(from)} -> ${JSON.stringify(to)}`（缺 from 行 / 缺 to 列 / 大小写不匹配 / 继承键 / 无自动倒数；如 `convertCurrency: missing exchange rate "USD" -> "EUR"`） |
| rate 非 number 或非有限（MT8） | `TypeError` | `convertCurrency: rate ${JSON.stringify(from)} -> ${JSON.stringify(to)} must be a finite number (got ${String(rate)})`（`"0.9"` → `got 0.9` / `NaN` → `got NaN` / `±Infinity`） |
| 乘积 `result > Number.MAX_SAFE_INTEGER`（MT9） | `RangeError` | `convertCurrency: converted amount exceeds safe integer range (result > 9007199254740991), got ${String(result)}`（含 `Infinity`；如 `got 9007199254740992` / `got 27021597764222972` / `got Infinity`） |
| `rates[from]` 为 own 但非 object / `null`（MT10） | `TypeError` | `convertCurrency: rates[${JSON.stringify(from)}] must be an object`（如 `convertCurrency: rates["USD"] must be an object`） |

- 校验顺序（D2）：**amount 类型/有限（MT1）→ amount 范围（MT2）→ options 对象门（MT3）→ from/to 类型门（MT4）→ from/to 空串门（MT5）→ 恒等短路 `from === to`（直接返回 amount，不读 rates）→ rates 对象门（MT6）→ `Object.hasOwn(rates, from)` 失败（MT7）→ row 形状门（MT10）→ `Object.hasOwn(row, to)` 失败（MT7）→ rate 值门（MT8）→ 乘法 → 乘积门 `result > MAX_SAFE_INTEGER`（MT9，含 Infinity）→ 返回 result**
  - `convertCurrency("abc", null)` → MT1 `amount must be a finite number`（amount 门先于 options 门）
  - `convertCurrency(1e16, null)` → MT2（范围门先于 options 门）
  - `convertCurrency(100, { from: "", to: 1, rates })` → MT4（类型门先于空串门）
  - `convertCurrency(100, [])` → MT4 `from must be a string (got undefined)`（数组按 object 合法 → 缺 from）
  - `convertCurrency(100, { from: "", to: "", rates: {} })` → MT5 `from must be a non-empty string`（空串门先于恒等短路）

### 边界注记

- **严格直连（Q2）**：只查 `rates[from][to]` 单跳；缺失 → MT7；**不做自动倒数**（`USD→EUR` 存在不代表 `EUR→USD` 可换）也不做中转
- **own-key 查找（Q1）**：两级均 `Object.hasOwn`，原型链继承键视为缺失（`Object.create({ USD: ... })` 或内层继承 → MT7）
- **大小写敏感 + 不 trim（Q4）**：`'usd'` ≠ `'USD'`（查找与恒等判定均不做归一化 → `'usd'→'USD'` 走缺失 MT7）；币种串不 trim（`' '` 为非空合法串，查找走 MT7；恒等 `' '→' '` 直接返回 amount）
- **恒等短路**：`from === to` 直接返回 amount，不读、不校验 `rates`（`rates: null` 也返回 amount，钉定 A15）；空表合法；但**不豁免** amount 的类型 / 范围门（同币种 `NaN` → MT1、`1e16` → MT2）
- **精度门双防线（Q3）**：输入 `|amount| > MAX_SAFE_INTEGER` → MT2；乘积 `result > MAX_SAFE_INTEGER`（正侧 + `Infinity`，`MAX × 1e308 = Infinity` 也被捕获）→ MT9；恰 `MAX` / 乘积恰 `== MAX` 仍接受。**负侧乘积不在乘积门内**：`-MAX × 3 → -27021597764222972` 按拍板字面语义返回（Risks R2，非缺陷）
- **无 digits / 无舍入（Q5）**：无任何输出选项，原始 IEEE 乘积直接返回：`0.1 × 3 → 0.30000000000000004`；展示舍入交 `formatMoney`
- **`-0` 按 IEEE 传播（Q3）**：`-0 × 正 → -0`、`-0 × 负 → +0`、`0 × 正 → +0`、恒等短路透传 `-0`；断言需 `Object.is`
- **rate 合法值**：有限 number（含 `0` 与负数：`rate: 0 → +0`，`-2` 合法）；非 number / 非有限 → MT8
- 数组 `options` / 数组 `rates` 按 object 合法（`[]` options → 缺 from 落 MT4；`rates: []` → 查表缺失落 MT7）

## `parseLedgerCsv(text)` / `summarizeLedgerCsv(text)` — 财务账目 CSV 导入

`src/ledger-csv.js`：把多行 CSV 文本（每行 `category,amount` 两列）解析为条目数组 `[{ category, amount }]`；`summarizeLedgerCsv(text)` 返回其 `summarize` 聚合 `{ byCategory, total }`。复用 `parseCsvLine`（F004）/ `parseMoney`（F003）/ `summarize`（F007）三个原语。钉定契约见 [F010 财务账目 CSV 导入](../features/F010-ledger-csv-import.md)。

```js
import { parseLedgerCsv, summarizeLedgerCsv } from '../../src/ledger-csv.js';

parseLedgerCsv('a,1');              // [{ category: 'a', amount: 1 }]
parseLedgerCsv('a,1\nb,2');         // [{ category: 'a', amount: 1 }, { category: 'b', amount: 2 }]
parseLedgerCsv('a,1\n');            // [{ category: 'a', amount: 1 }]（尾随换行 / 空行跳过）
parseLedgerCsv('a,1\n\nb,2');       // [{ category: 'a', amount: 1 }, { category: 'b', amount: 2 }]（中间空行跳过）
parseLedgerCsv('"a,b",1');         // [{ category: 'a,b', amount: 1 }]（引号字段）
parseLedgerCsv('文具,"¥1,234.50"'); // [{ category: '文具', amount: 1234.5 }]（含千分位逗号的金额字段需 CSV 引号包裹）
parseLedgerCsv('退款,"-1,000"');    // [{ category: '退款', amount: -1000 }]
parseLedgerCsv('x,(2)');            // [{ category: 'x', amount: -2 }]（括号负数）
parseLedgerCsv('x, 5 ');            // [{ category: 'x', amount: 5 }]（金额字段 trim 由 parseMoney 处理）
parseLedgerCsv(' a ,1');            // [{ category: ' a ', amount: 1 }]（类目保真不 trim）
parseLedgerCsv('');                 // []（空文本）
parseLedgerCsv('\n\n');             // []（仅空行）
summarizeLedgerCsv('a,1\nb,2\na,3'); // { byCategory: { a: 4, b: 2 }, total: 6 }
summarizeLedgerCsv('');              // { byCategory: {}, total: 0 }
summarizeLedgerCsv('a,0.1\na,0.2');  // { byCategory: { a: 0.30000000000000004 }, total: 0.30000000000000004 }（浮点确定性，F007）
```

### 抛错规则

错误二分：**text 非 string → `TypeError`**（自产 MT1）；**自产内容错误 → `RangeError`**（MT2 / MT3，带 1-based 原文行号）；**委托错误（`parseCsvLine` / `parseMoney`）原样传播、不包装行号**。

| 条件（消息 ID） | 错误类型 | 消息（逐字） / 示例输入 |
|---|---|---|
| text 非 string（MT1） | `TypeError` | `parseLedgerCsv: text must be a string, got ${String(text)}`（`123` → `got 123` / `null` → `got null` / `undefined` → `got undefined`） |
| 列数 ≠ 2（MT2） | `RangeError` | `parseLedgerCsv: line ${n} expects exactly 2 columns (category,amount), got ${fields.length}`（`n` = 原文 1-based 行号，空行亦占行；`"a,1\nb"` → `line 2 …, got 1`；`"a,1\n\nb"` → `line 3 …, got 1`；`"a,1,b"` → `line 1 …, got 3`；纯空白行 `" "` → `line 1 …, got 1`） |
| 类目为空串（MT3） | `RangeError` | `parseLedgerCsv: line ${n} category must be a non-empty string`（仅拒绝 `""`；`"",1` → `line 1`；`"a,1\n,2"` → `line 2`；引号空类目 `"\"\",1"` 同命中） |
| 委托错误（逐字传播、不包装行号） | `RangeError` | `"a,"` → `parseMoney: text is empty or whitespace-only`；`"a,abc"` → `parseMoney: invalid numeric format in "abc"`；`"a,--5"` → `parseMoney: multiple sign symbols in "--5"`；`"a,\"x"` → `parseCsvLine: unclosed quoted field`；`"a,1\r\nb,2"` → `parseCsvLine: line must be a single line (no \n or \r)`；`"a,10000000000000000000"` → `parseMoney: amount exceeds safe integer range in "10000000000000000000"`（F013 HM1 逐字传播） |

- `summarizeLedgerCsv` 的抛错 = `parseLedgerCsv` 逐字传播（自身不新增错误形态）

### 边界注记

- **行切分**：`text.split("\n")`；空段（`=== ""`）跳过——中间空行与尾随换行产生的尾空段都不产生条目；纯空白段 `" "` 不是空行 → 按 1 列拒绝（MT2）
- **原文行号**：1-based，空行亦占行（`text.split("\n")` 的段索引 `i + 1`）；首个非法行即抛（不收集继续）；行号只出现在自产错误（MT2 / MT3）
- **委托错误无行号**（Risks R2）：`parseCsvLine` / `parseMoney` 的错误原样传播、不包装——行定位便利让位于「复用语义逐字」
- **类目不 trim**：`" a "` 保真；纯空白类目 `" "` 合法（仅空串拒绝），与 F007 summarize 不 trim 一致
- **金额经 `parseMoney`**：支持币种 / 负号 / 括号负数 / 千分位；**含逗号的金额字段需 CSV 引号包裹**（`文具,"¥1,234.50"`；未引号会被 `parseCsvLine` 切成 3 列 → MT2）；小数原样保留（`"x,1.234"` → `1.234`）；超安全整数范围（F013）等委托消息逐字传播
- **无 CRLF 支持**：`\r` 由 `parseCsvLine` 拒绝；BOM 不剥离、无表头行语义（均范围外）
- **`summarizeLedgerCsv`** = `summarize(parseLedgerCsv(text))` 直通：空输入 / 仅空行 → `{ byCategory: {}, total: 0 }`；键序、输入序浮点累加、原型污染安全（`__proto__` 为 own 键）逐字继承 F007

## `renderLedgerReport(entries, options = {})` + `scripts/ledger-report.mjs` CLI — 账目报表渲染

`src/ledger-report.js`：把账目条目 `[{ category, amount }]` 渲染为多行文本报表；`scripts/ledger-report.mjs` 提供 CSV 文件 / stdin → 报表的真实 CLI 入口。聚合复用 `summarize`、金额复用 `formatMoney`、占比复用 `formatPercent`。钉定契约见 [F012 账目报表渲染 renderLedgerReport + ledger-report CLI](../features/F012-ledger-report.md)。

```js
import { renderLedgerReport } from '../../src/ledger-report.js';

renderLedgerReport([{ category: 'b', amount: 2 }, { category: 'a', amount: 1 }]); // "Ledger Report\n  a: ¥1.00\n  b: ¥2.00\n  Total: ¥3.00\n"（分类行按 F007 键序）
renderLedgerReport([]); // "Ledger Report\n  Total: ¥0.00\n"（空 entries → 最小报表）
renderLedgerReport([{ category: 'a', amount: 1 }, { category: 'a', amount: 2 }]); // "Ledger Report\n  a: ¥3.00\n  Total: ¥3.00\n"（同类目聚合复用 summarize）
renderLedgerReport([{ category: 'a', amount: 1 }, { category: 'b', amount: 3 }], { shares: true }); // "Ledger Report\n  a: ¥1.00 (25.00%)\n  b: ¥3.00 (75.00%)\n  Total: ¥4.00\n"（占比只加分类行）
renderLedgerReport([{ category: 'a', amount: 1.5 }], { digits: 0 }); // "Ledger Report\n  a: ¥2\n  Total: ¥2\n"（digits 透传 formatMoney）
renderLedgerReport([{ category: 'a', amount: 1 }], { symbol: false }); // "Ledger Report\n  a: 1.00\n  Total: 1.00\n"（symbol 仅 === false 关闭 ¥）
renderLedgerReport([{ category: 'a', amount: 1 }, { category: 'b', amount: 3 }], { shares: true, symbol: false, digits: 0 }); // "Ledger Report\n  a: 1 (25.00%)\n  b: 3 (75.00%)\n  Total: 4\n"（占比固定 2 位，不受 digits 影响）
renderLedgerReport([{ category: 'a', amount: 0 }], { shares: true }); // "Ledger Report\n  a: ¥0.00 (0.00%)\n  Total: ¥0.00\n"（total === 0 → 占比 0.00%）
renderLedgerReport([{ category: 'a', amount: -1 }, { category: 'b', amount: 3 }], { shares: true }); // "Ledger Report\n  a: -¥1.00 (-50.00%)\n  b: ¥3.00 (150.00%)\n  Total: ¥2.00\n"
renderLedgerReport([{ category: '10', amount: 100 }, { category: '2', amount: 20 }, { category: 'a', amount: 1 }]); // "Ledger Report\n  2: ¥20.00\n  10: ¥100.00\n  a: ¥1.00\n  Total: ¥121.00\n"（整数样键按 JS 枚举规则前置，行序 = Object.keys(byCategory)）
```

CLI 真实运行（file / stdin 两形态 + exit 0 / 1 / 2）：

```bash
# ① file 输入（exit 0）：data.csv 内容 = "b,2\na,1\n"
node scripts/ledger-report.mjs data.csv
# stdout（逐字节）：
# Ledger Report
#   a: ¥1.00
#   b: ¥2.00
#   Total: ¥3.00

# ② stdin 输入（exit 0）：省略参数时同步读 stdin（管道 / 重定向为准）
printf 'b,2\na,1\n' | node scripts/ledger-report.mjs
# stdout 同 ①（逐字节一致）；stderr 空

# ③ 解析失败（exit 1）：stderr 逐字内嵌委托消息（MT4）
node scripts/ledger-report.mjs bad.csv
# bad.csv 内容 = "a\n" → stderr: ledger-report: parseLedgerCsv: line 1 expects exactly 2 columns (category,amount), got 1

# ④ 读失败（exit 1）：stderr MT3
node scripts/ledger-report.mjs missing.csv
# stderr 形如: ledger-report: cannot read input: ENOENT: no such file or directory, open 'missing.csv'（随 error.message）

# ⑤ 参数过多（exit 2）：stderr 单行 usage（MT2，无前缀）
node scripts/ledger-report.mjs a.csv b.csv
# stderr: usage: node scripts/ledger-report.mjs [file.csv]
```

### 抛错规则

错误二分：**entries 非法 → 委托 `summarize` 的 `TypeError` 逐字继承**；**options 显式提供且非对象 → 自产 `TypeError`（MT1）**；**渲染期 `formatMoney` / `formatPercent` 错误逐字传播**。

| 条件（消息 ID） | 错误类型 | 消息（逐字） / 示例输入 |
|---|---|---|
| entries 非数组（委托 summarize） | `TypeError` | `summarize: entries must be an array, got ${typeof entries}`（`renderLedgerReport("x")` → `got string`） |
| entries[i] 非 object / `null` / 数组（委托 summarize） | `TypeError` | `summarize: entries[${i}] must be a non-null object (not array), got ${typeof entry}`（1-based 索引；`[null]` → `entries[0] …, got object`） |
| entries[i].category 空串 / 非 string（委托 summarize） | `TypeError` | `summarize: entries[${i}].category must be a non-empty string` |
| entries[i].amount 非有限 number（委托 summarize） | `TypeError` | `summarize: entries[${i}].amount must be a finite number` |
| `options` 显式提供且为 `null` 或非对象（MT1） | `TypeError` | `renderLedgerReport: options must be an object (if provided), got ${options === null ? "null" : typeof options}`（`got null` / `got number` / `got string` / `got function` / `got boolean`；数组按 object 合法；`options` 省略或实参 `undefined` 走默认 `{}`） |
| 渲染期 digits 非法（委托 formatMoney） | `RangeError` | `formatMoney: digits must be an integer between 0 and 6`（无 got 后缀；`{ digits: 9 }` / `{ digits: 2.5 }` / `{ digits: null }`；空 entries 仍由末行 `formatMoney(0, moneyOptions)` 触发） |
| 渲染期金额超精度范围（委托 formatMoney） | `RangeError` | `formatMoney: amount exceeds supported precision range (\|amount\| >= 1e19), got ${String(amount)}`（`[{ category: "a", amount: 1e19 }]` → `got 10000000000000000000`；total 求和 ≥ 1e19 如 `[{a:6e18},{b:6e18}]` → `got 12000000000000000000`） |
| 渲染期占比错误（委托 formatPercent） | `TypeError` / `RangeError` | F002 / F006 契约逐字（如 `formatPercent: value must be a finite number, got NaN`）；`total === 0` 时 share 传 `0` 不触发 |

- CLI 错误（stderr，exit code）：**MT2** `usage: node scripts/ledger-report.mjs [file.csv]`（>1 参 → exit 2，单行无前缀）；**MT3** `ledger-report: cannot read input: ${error.message}`（读失败 → exit 1）；**MT4** `ledger-report: ${error.message}`（parseLedgerCsv / renderLedgerReport 抛错 → exit 1，委托消息逐字内嵌）
- 校验顺序（D6）：**entries（summarize 先）→ options 对象门 → 渲染期委托（formatMoney / formatPercent）**
  - `renderLedgerReport("x", null)` → `summarize: entries must be an array, got string`（entries 先于 options 门，非 MT1）
  - `renderLedgerReport([{ category: "a", amount: 1e19 }], null)` → MT1 `… got null`（options 门先于渲染期 formatMoney 范围门）

### 边界注记

- **输出形态（D1）**：首行 `Ledger Report`；分类行 `  {category}: {money}`（两空格缩进）；末行 `  Total: {money}`；**每行以 `\n` 结尾（含末行）**；空 entries → 恰两行（首行 + 末行）
- **聚合复用 summarize（D2）**：entries 校验 / 键序 / 输入序浮点累加 / 原型污染安全（`__proto__` 为 own 键）逐字继承 F007；同类目先合并再逐类目渲染（`{a:1},{a:2}` → 单行 `a: ¥3.00`）
- **分类行序（D3）= `Object.keys(byCategory)`**：非整数样键 UTF-16 升序（`B`、`_x`、`a`、`中`）；整数样键按 JS 对象枚举规则前置（`"2"` 在 `"10"` 前 → `["2","10","a"]`）；实现不自行 re-sort（Risks R1）
- **shares（D4）**：仅 `options.shares === true` 启用；`share = 分类小计 / total`（`total === 0` 含 ±0 → 传 `0` → `"0.00%"`）；后缀 `" ({share})"` 只加分类行、**末行 Total 永不带占比**；占比固定 `formatPercent(share, 2)`，不受 `digits` 影响
- **options 透传（D5）**：`symbol` 仅 `=== false` 关闭 ¥；`digits` 仅 `!== undefined` 透传（`{ digits: null }` 不静默默认 2，交 `formatMoney` 抛 `RangeError`；0–6 默认 2）；其余键忽略；数组 options 合法；`options` 显式 `undefined` 走默认 `{}`
- **大数与范围**：函数级条目金额为有限 number 且 `|amount| < 1e19` 时正常定点（如 `9.99e18` → `¥9,990,000,000,000,000,000.00`）；`|amount| ≥ 1e19` 或 total 求和 ≥ 1e19（如 `[{a:6e18},{b:6e18}]`）→ `formatMoney` `RangeError` 逐字传播；经 CLI 时金额先过 `parseMoney` 安全整数门（F013，≤ MAX_SAFE_INTEGER），超界在 parse 期即经 MT4 内嵌 exit 1（如 `a,10000000000000000000` → `ledger-report: parseMoney: amount exceeds safe integer range in "10000000000000000000"`）
- **CLI（D7）**：`node scripts/ledger-report.mjs [file.csv]`；无参读 stdin（`readFileSync(0)`，管道 / 重定向为准，TTY 交互非目标）；空输入（空文件 / 空 stdin）→ 最小报表 `Ledger Report\n  Total: ¥0.00\n` + exit 0；成功 stdout 报表逐字节 + stderr 空

## `filterLedger(entries, options = {})` — 账目过滤

`src/ledger-filter.js`：按分类与金额区间过滤账目条目 `[{ category, amount }]`，返回**保序的新数组**（浅拷贝：命中的 entry 为同一对象引用，不修改输入）。钉定契约见 [F015 账目过滤 filterLedger](../features/F015-ledger-filter.md)。

```js
import { filterLedger } from '../../src/ledger-filter.js';

const entries = [
  { category: 'b', amount: 1 },
  { category: 'a', amount: 2 },
  { category: 'b', amount: 3 },
];

filterLedger(entries, {});                                // [{ category: 'b', amount: 1 }, { category: 'a', amount: 2 }, { category: 'b', amount: 3 }]（无选项 → 全量浅拷贝、新数组）
filterLedger(entries, { category: 'b' });                 // [{ category: 'b', amount: 1 }, { category: 'b', amount: 3 }]（基本过滤，保序不 re-sort）
filterLedger(entries, { min: 2 });                        // [{ category: 'a', amount: 2 }, { category: 'b', amount: 3 }]（min 含边界）
filterLedger(entries, { max: 2 });                        // [{ category: 'b', amount: 1 }, { category: 'a', amount: 2 }]（max 含边界）
filterLedger(entries, { min: 2, max: 2 });                // [{ category: 'a', amount: 2 }]（双端含边界，单值区间）
filterLedger(entries, { category: 'b', min: 2, max: 5 }); // [{ category: 'b', amount: 3 }]（多条件 AND）
filterLedger(entries, { category: '' });                  // []（空串 category 合法 = 空查询恒 []）
filterLedger(entries, { category: 'zzz' });               // []（无匹配分类）
filterLedger(entries, { max: undefined });                // [{ category: 'b', amount: 1 }, { category: 'a', amount: 2 }, { category: 'b', amount: 3 }]（显式 undefined 值键 = 条件缺省 → 全量浅拷贝）
filterLedger(entries, []);                                // [{ category: 'b', amount: 1 }, { category: 'a', amount: 2 }, { category: 'b', amount: 3 }]（数组 options 合法 → 全量浅拷贝）
filterLedger([{ category: ' a ', amount: 1 }, { category: 'a', amount: 2 }], { category: ' a ' }); // [{ category: ' a ', amount: 1 }]（category 精确匹配、不 trim）
const subset = filterLedger(entries, { category: 'b' });
subset === entries;                                       // false（新数组）
subset[0] === entries[0];                                 // true（浅拷贝：同 entry 引用）
entries.length;                                           // 3（输入不被修改）
```

### 抛错规则

错误二分：**entries 校验委托 `summarize` 逐字继承**（`summarize:` 前缀不包装、1-based 索引）；**options 校验失败 → 自产错误**（`filterLedger:` 前缀）。

| 条件（消息 ID） | 错误类型 | 消息（逐字） / 说明 |
|---|---|---|
| entries 非数组（MT-D1） | `TypeError` | `summarize: entries must be an array, got …`（`got` 取 `typeof`：`got number` / `got object`（`null` 实测）/ `got undefined` / `got string`） |
| entries[i] 非 object / `null` / 数组（MT-D2） | `TypeError` | `summarize: entries[i] must be a non-null object (not array), got …`（1-based 索引；`null` / 数组实测 `got object`） |
| entries[i].category 空串 / 非 string（MT-D3） | `TypeError` | `summarize: entries[i].category must be a non-empty string`（1-based 索引） |
| entries[i].amount 非有限 number（MT-D4） | `TypeError` | `summarize: entries[i].amount must be a finite number`（1-based 索引） |
| `options` 为 `null` 或非对象（MT1） | `TypeError` | `filterLedger: options must be an object (if provided), got …`（`got` 取 `null` 或 `typeof`：`got null` / `got number` / `got string` / `got boolean` / `got function`；数组按 object 合法；`options` 省略或实参 `undefined` 走默认 `{}`） |
| `options` 含未知键（MT2） | `RangeError` | `filterLedger: unknown option key(s): …`（未知键按 `Object.keys` 序列出全部，`JSON.stringify` 包裹、`, ` 连接；如 `filterLedger: unknown option key(s): "foo"`；仅允许键 `category` / `min` / `max`） |
| `options.category` 已定义但非 string（MT3） | `TypeError` | `filterLedger: options.category must be a string` |
| `options.min` 已定义但非有限 number（MT4） | `TypeError` | `filterLedger: options.min must be a finite number`（消息无 got 后缀） |
| `options.max` 已定义但非有限 number（MT5） | `TypeError` | `filterLedger: options.max must be a finite number`（消息无 got 后缀） |
| `options.min > options.max`（MT6） | `RangeError` | `filterLedger: options.min must be <= options.max, got min=…, max=…`（`got` 为 `String()` 形态：如 `got min=3, max=1`、`got min=0.5, max=-0.5`） |

- 校验顺序（D7 七步）：**entries 委托校验（`summarize`）→ options 对象门 → 未知键门 → category 值门 → min 值门 → max 值门 → min > max 门**
  - `filterLedger(42, null)` → `summarize: entries must be an array, got number`（entries 先于 options 对象门）
  - `filterLedger(entries, { foo: 1, category: 5 })` → `filterLedger: unknown option key(s): "foo"`（未知键门先于 category 值门）
  - `filterLedger(entries, { category: 5, min: "x", max: NaN })` → `filterLedger: options.category must be a string`（category 先于 min / max）
  - `filterLedger(entries, { min: "x", max: NaN })` → `filterLedger: options.min must be a finite number`（min 先于 max）
  - `filterLedger(entries, { min: Infinity, max: 1 })` → `filterLedger: options.min must be a finite number`（min 值门先于 min > max 门）
  - `filterLedger(entries, { min: 5, max: -Infinity })` → `filterLedger: options.max must be a finite number`（max 值门先于 min > max 门）

### 边界注记

- 不 trim：`category` 与 entry.category 精确 `===` 匹配（`{ category: ' a ' }` 只命中 `' a '` 条目；纯空白类目 `'  '` 在 `summarize` 合法，可被精确命中）；空串 `""` 合法 = 空查询恒 `[]`
- 未知键 `RangeError`：按 `Object.keys(options)` 插入序列出全部未知键（`{ z: 1, a: 2, min: 3 }` → `unknown option key(s): "z", "a"`，合法键 `min` 不列出）；**整数样键按 JS 对象枚举规则升序前置**（`{ "2": 1, foo: 1 }` → `"2", "foo"`）；**symbol 键不在 `Object.keys` 枚举内 → 静默忽略**（行为 = 无该键）；数组 options 的索引键为字符串（`[1]` → `unknown option key(s): "0"`）
- `min` / `max` 必须为有限 number（`"5"` / `NaN` / `±Infinity` / `null` / `true` 均拒绝）；错误消息**无 got 后缀**
- `min > max` 拒绝（`RangeError`，`got` 为 `String()` 形态）；`min === max` 合法（单值区间）
- `-0` 按 IEEE 比较：`0 >= -0` 与 `-0 >= -0` 均 `true`（`{ min: -0 }` 保留 `0` 与 `-0` 条目；`{ max: 0 }` 保留 `-0` / `0` 条目）
- 显式 `undefined` 值键 = 条件缺省（`{ category: undefined }` / `{ min: undefined }` / `{ max: undefined }` → 全量浅拷贝，混合如 `{ min: undefined, max: 2 }` 仅 `max` 生效）；`options` 省略 / `undefined` / `{}` / `[]` 均全量浅拷贝
- 返回新数组（保序、不 re-sort、浅拷贝同 entry 引用）；entry 额外键被谓词忽略；输入不被修改

## `parseLedgerCurrencyCsv` / `summarizeLedgerCurrency` / `renderLedgerCurrencyReport` / `sortLedgerCurrency` + `ledger-currency-report` CLI — 多币种账目汇总、过滤与排序

`src/ledger-currency.js`：把带币种的账目条目 `[{ category, amount, currency }]`（3 列 CSV）按 base 币种折算汇总为 `{ byCategory, total, byCurrency }`，并渲染字节钉定的多币种报表；`scripts/ledger-currency-report.mjs` 提供 CSV + base + 可选 rates.json 的真实 CLI 入口。折算逐字委托 `convertCurrency`（F014），entries 校验委托 `summarize`（F007），金额渲染复用 `formatMoney`（F008）；F019 新增条目级稳定排序 `sortLedgerCurrency`、`summarize`/`render` 的 `sort` 选项与 CLI `--category`/`--sort`。钉定契约见 [F018 多币种账目汇总](../features/F018-multi-currency-ledger-summary.md) 与 [F019 多币种账目汇总的过滤与排序](../features/F019-multi-currency-filter-sort.md)。

```js
import {
  parseLedgerCurrencyCsv,
  summarizeLedgerCurrency,
  renderLedgerCurrencyReport,
  sortLedgerCurrency,
} from '../../src/ledger-currency.js';
import { filterLedger } from '../../src/ledger-filter.js';

const rates = { USD: { CNY: 7.0 } };

parseLedgerCurrencyCsv('a,1,USD\nb,2,CNY'); // [{ category: 'a', amount: 1, currency: 'USD' }, { category: 'b', amount: 2, currency: 'CNY' }]
parseLedgerCurrencyCsv('x,"¥1,234.50",CNY'); // [{ category: 'x', amount: 1234.5, currency: 'CNY' }]（parseMoney 复用）
parseLedgerCurrencyCsv('');                 // []（空输入）

summarizeLedgerCurrency([{ category: 'a', amount: 100, currency: 'USD' }], { base: 'CNY', rates });
// { byCategory: { a: 700 }, total: 700, byCurrency: { USD: { amount: 100, baseAmount: 700 } } }
summarizeLedgerCurrency([{ category: 'a', amount: 10 }], { base: 'CNY' });
// { byCategory: { a: 10 }, total: 10, byCurrency: { CNY: { amount: 10, baseAmount: 10 } } }（缺 currency 视为 base）
summarizeLedgerCurrency([{ category: 'a', amount: 1, currency: 'USD' }, { category: 'b', amount: 2, currency: 'CNY' }], { base: 'CNY', rates });
// { byCategory: { a: 7, b: 2 }, total: 9, byCurrency: { CNY: { amount: 2, baseAmount: 2 }, USD: { amount: 1, baseAmount: 7 } } }

renderLedgerCurrencyReport([{ category: 'a', amount: 100, currency: 'USD' }], { base: 'CNY', rates });
// "Ledger Currency Report\n  a: ¥700.00\n  Total: ¥700.00\nBy Currency\n  USD: 100.00 (¥700.00)\n"
renderLedgerCurrencyReport([], { base: 'CNY' });
// "Ledger Currency Report\n  Total: ¥0.00\nBy Currency\n"（空 entries 最小报表）
renderLedgerCurrencyReport([{ category: 'a', amount: 100, currency: 'USD' }], { base: 'CNY', rates, symbol: false, digits: 0 });
// "Ledger Currency Report\n  a: 700\n  Total: 700\nBy Currency\n  USD: 100 (700)\n"

// F019：条目级稳定排序（按 base 折算额；返回新数组、同引用、不改输入）
sortLedgerCurrency(
  [
    { category: 'u', amount: 1, currency: 'USD' }, // 7
    { category: 'e', amount: 2, currency: 'EUR' }, // 16
    { category: 'j', amount: 10, currency: 'JPY' }, // 5
    { category: 'c', amount: 9, currency: 'CNY' }, // 9
  ],
  { base: 'CNY', rates: { USD: { CNY: 7 }, EUR: { CNY: 8 }, JPY: { CNY: 0.5 } } },
); // 默认 asc → [j(5), u(7), c(9), e(16)]；同币种/等折算额 tie 保持输入序（asc/desc 都不反转）

const sortRates = { USD: { CNY: 7 }, EUR: { CNY: 8 } };
const sortEntries = [
  { category: 'b', amount: 1, currency: 'USD' }, // 7
  { category: 'a', amount: 2, currency: 'USD' }, // 14
  { category: 'c', amount: 1, currency: 'EUR' }, // 8
  { category: 'd', amount: 8, currency: 'CNY' }, // 8
];
summarizeLedgerCurrency(sortEntries, { base: 'CNY', rates: sortRates, sort: 'desc' });
// byCategory 键序 ['a','c','d','b']（a 14 > c 8 = d 8 tie UTF-16 升序 > b 7）；byCurrency 键序 ['USD','CNY','EUR']（USD 21 > CNY 8 = EUR 8 tie UTF-16 升序）；total 37
renderLedgerCurrencyReport(sortEntries, { base: 'CNY', rates: sortRates, sort: 'asc' });
// "Ledger Currency Report\n  b: ¥7.00\n  c: ¥8.00\n  d: ¥8.00\n  a: ¥14.00\n  Total: ¥37.00\nBy Currency\n  CNY: 8.00 (¥8.00)\n  EUR: 1.00 (¥8.00)\n  USD: 3.00 (¥21.00)\n"

// F019：过滤 → 排序 → 汇总/报表 管道（filterLedger 保序浅拷贝；稳定性以过滤后序为准）
const pipelineRates = { USD: { CNY: 7 }, JPY: { CNY: 0.5 } };
const pipelineEntries = [
  { category: 'food', amount: 1, currency: 'USD' },   // 7
  { category: 'travel', amount: 2, currency: 'CNY' }, // 2（被过滤）
  { category: 'food', amount: 7, currency: 'CNY' },   // 7
  { category: 'food', amount: 3, currency: 'USD' },   // 21
  { category: 'food', amount: 2, currency: 'JPY' },   // 1
];
const food = filterLedger(pipelineEntries, { category: 'food' });
const sortedFood = sortLedgerCurrency(food, { base: 'CNY', rates: pipelineRates, sort: 'desc' });
renderLedgerCurrencyReport(sortedFood, { base: 'CNY', rates: pipelineRates, sort: 'desc' });
// "Ledger Currency Report\n  food: ¥36.00\n  Total: ¥36.00\nBy Currency\n  USD: 4.00 (¥28.00)\n  CNY: 7.00 (¥7.00)\n  JPY: 2.00 (¥1.00)\n"
```

CLI 真实运行（2 / 3 参数 + exit 0 / 1 / 2）：

```bash
# data.csv = "a,1,USD\nb,2,CNY\na,3,USD\n"；rates.json = {"USD":{"CNY":7.0}}
node scripts/ledger-currency-report.mjs data.csv CNY rates.json
# stdout（逐字节）：
# Ledger Currency Report
#   a: ¥28.00
#   b: ¥2.00
#   Total: ¥30.00
# By Currency
#   CNY: 2.00 (¥2.00)
#   USD: 4.00 (¥28.00)

# 无 rates.json：全 base 币种成功（恒等不查表）；含外币则 exit 1：
# ledger-currency-report: convertCurrency: missing exchange rate "USD" -> "CNY"
node scripts/ledger-currency-report.mjs data.csv CNY

# 参数数非 2 且非 3（exit 2，usage 单行 stderr）：
node scripts/ledger-currency-report.mjs data.csv
# usage: node scripts/ledger-currency-report.mjs <file.csv> <base> [rates.json]

# F019 flags（位置参数整体前置；flag 值 = 下一 token 原样，可为 -- 开头）：
# data2.csv = "b,2,CNY\na,1,USD\nc,3,CNY\na,2,USD\n"；rates.json = {"USD":{"CNY":7.0}}
node scripts/ledger-currency-report.mjs data2.csv CNY rates.json --category a
# stdout（逐字节）：
# Ledger Currency Report
#   a: ¥21.00
#   Total: ¥21.00
# By Currency
#   USD: 3.00 (¥21.00)
node scripts/ledger-currency-report.mjs data2.csv CNY rates.json --sort desc
# stdout（逐字节）：
# Ledger Currency Report
#   a: ¥21.00
#   c: ¥3.00
#   b: ¥2.00
#   Total: ¥26.00
# By Currency
#   USD: 3.00 (¥21.00)
#   CNY: 5.00 (¥5.00)

# 语法错（exit 2，stderr 逐字）：
node scripts/ledger-currency-report.mjs data2.csv CNY --foo
# ledger-currency-report: unknown option: --foo
node scripts/ledger-currency-report.mjs data2.csv CNY --sort=desc
# ledger-currency-report: unknown option: --sort=desc
node scripts/ledger-currency-report.mjs data2.csv CNY --category
# ledger-currency-report: option --category requires a value
node scripts/ledger-currency-report.mjs data2.csv CNY --category a --category b
# ledger-currency-report: duplicate option: --category
node scripts/ledger-currency-report.mjs --sort desc data2.csv CNY
# usage: node scripts/ledger-currency-report.mjs <file.csv> <base> [rates.json]

# 值语义错（exit 1，库门包装逐字）：
node scripts/ledger-currency-report.mjs data2.csv CNY --sort ASC
# ledger-currency-report: summarizeLedgerCurrency: options.sort must be "asc" or "desc", got "ASC"
```

### 抛错规则

错误三分：**entries 形状 / category / amount 非法 → 委托 `summarize` 逐字继承**；**options / sort / currency 门 → 自产 `summarizeLedgerCurrency:`（SLC-MT1–MT7 + F019 MT10/MT11）或 `sortLedgerCurrency:`（MT1–MT9）或 `parseLedgerCurrencyCsv:`（PLC-MT1–MT4）**；**换算 / CSV 行 / 金额解析 / 格式化 / 过滤错误 → 对应委托消息逐字传播（不 re-prefix）**。

| 条件（消息 ID） | 错误类型 | 消息（逐字） / 示例输入 |
|---|---|---|
| entries 非法（委托 summarize） | `TypeError` | `summarize: entries must be an array, got …` / `summarize: entries[i] must be a non-null object …` / `summarize: entries[i].category must be a non-empty string` / `summarize: entries[i].amount must be a finite number` |
| options null / 非对象（SLC-MT1） | `TypeError` | `summarizeLedgerCurrency: options must be an object (if provided), got ${options === null ? 'null' : typeof options}`（`got null` / `got string`） |
| options 含未知键（SLC-MT2） | `RangeError` | `summarizeLedgerCurrency: unknown option key(s): ${keys.map(JSON.stringify).join(', ')}`（允许键 summarize = `base` / `rates`；render 额外 `symbol` / `digits`；按 `Object.keys` 插入序列出全部） |
| base 非 string（SLC-MT3） | `TypeError` | `summarizeLedgerCurrency: options.base must be a string`（含缺省 `undefined`） |
| base 空串（SLC-MT4） | `RangeError` | `summarizeLedgerCurrency: options.base must be a non-empty string` |
| rates 非 object（SLC-MT5） | `TypeError` | `summarizeLedgerCurrency: options.rates must be an object`（`null` / `'x'`；数组按 object 合法；`undefined` 按 `{}`） |
| currency 非 string（SLC-MT6） | `TypeError` | `summarizeLedgerCurrency: entries[${i}].currency must be a string (got ${String(currency)})`（`got 123` / `got null`） |
| currency 空串（SLC-MT7） | `RangeError` | `summarizeLedgerCurrency: entries[${i}].currency must be a non-empty string` |
| 汇率缺失 / 非法 / 乘积超界（委托 F014） | `RangeError` / `TypeError` | `convertCurrency: missing exchange rate "USD" -> "CNY"` / `convertCurrency: rate … must be a finite number (got …)` / `convertCurrency: converted amount exceeds safe integer range (result > 9007199254740991), got …` |
| text 非 string（PLC-MT1） | `TypeError` | `parseLedgerCurrencyCsv: text must be a string, got ${String(text)}` |
| 列数 ≠ 3（PLC-MT2） | `RangeError` | `parseLedgerCurrencyCsv: line ${n} expects exactly 3 columns (category,amount,currency), got ${fields.length}`（`n` = 1-based 原文行号，空行占行） |
| category 空串（PLC-MT3） | `RangeError` | `parseLedgerCurrencyCsv: line ${n} category must be a non-empty string` |
| currency 空串（PLC-MT4） | `RangeError` | `parseLedgerCurrencyCsv: line ${n} currency must be a non-empty string`（currency 门先于 `parseMoney`） |
| 委托 parseCsvLine / parseMoney | 原类型 | 逐字传播、不包装行号（如 `parseCsvLine: unclosed quoted field` / `parseMoney: invalid numeric format in "x"`） |
| 渲染期 digits / 金额范围（委托 formatMoney） | `RangeError` | `formatMoney: digits must be an integer between 0 and 6` / `formatMoney: amount exceeds supported precision range …`（空 entries 仍由 Total 行触发 digits 校验） |
| F019 sortLedgerCurrency options null / 非对象（MT1） | `TypeError` | `sortLedgerCurrency: options must be an object (if provided), got ${options === null ? 'null' : typeof options}`（数组按 object 合法） |
| F019 sortLedgerCurrency 未知键（MT2） | `RangeError` | `sortLedgerCurrency: unknown option key(s): ${keys.map(JSON.stringify).join(', ')}`（允许键 = `base`/`rates`/`sort`；按 `Object.keys` 插入序列出全部） |
| F019 base 非 string / 空串（MT3/MT4） | `TypeError` / `RangeError` | `sortLedgerCurrency: options.base must be a string` / `sortLedgerCurrency: options.base must be a non-empty string` |
| F019 rates 非 object（MT5） | `TypeError` | `sortLedgerCurrency: options.rates must be an object`（`undefined` 按 `{}`；数组按 object 合法） |
| F019 sort 非 string / 非法值（MT6/MT7） | `TypeError` / `RangeError` | `sortLedgerCurrency: options.sort must be a string` / `sortLedgerCurrency: options.sort must be "asc" or "desc", got ${JSON.stringify(sort)}`（精确匹配无 trim：`"ASC"`/`"desc "` 拒绝） |
| F019 currency 非 string / 空串（MT8/MT9） | `TypeError` / `RangeError` | `sortLedgerCurrency: entries[${i}].currency must be a string (got ${String(currency)})` / `sortLedgerCurrency: entries[${i}].currency must be a non-empty string` |
| F019 summarize/render sort 门（MT10/MT11） | `TypeError` / `RangeError` | `summarizeLedgerCurrency: options.sort must be a string` / `summarizeLedgerCurrency: options.sort must be "asc" or "desc", got ${JSON.stringify(sort)}`（render 同样携带 `summarizeLedgerCurrency:` 前缀，不 re-prefix） |
| F019 CLI flag 文法错（MT12–MT15） | exit 2 | 未知/等号形态：`ledger-currency-report: unknown option: <token>`；缺值：`ledger-currency-report: option --category requires a value` / `--sort`；重复：`ledger-currency-report: duplicate option: --category` / `--sort`；位置参数数 ≠2/≠3、flag 区杂散 token、flag 前置：F018 usage 单行逐字节不变 |
| F019 CLI 值语义错（D7） | exit 1 | `ledger-currency-report: summarizeLedgerCurrency: options.sort must be "asc" or "desc", got "ASC"`（库门包装前缀 `ledger-currency-report: ` 一层） |

- 校验顺序（D2 七步）：**`summarize(entries)` 委托校验（步骤 1）→ options 对象门 → 未知键门 → base 类型门 → base 空串门 → rates 门 → 逐条 currency 门**；F019 的 sort 门位于 rates 门之后、currency 门之前；跨条目 `summarize` 校验先于 currency 门（`[{category:'a',amount:1,currency:123},{category:'',amount:1}]` → `summarize: entries[1].category …`）；未知键门先于 currency 门
- F019 `sortLedgerCurrency` 九步门序：**`summarize` 委托 → options 对象门 → 未知键门（`base`/`rates`/`sort`）→ base 类型 → base 空串 → rates → sort 值门 → 逐条 currency 门 → `convertCurrency` 委托**（错误逐字传播）
- `parseLedgerCurrencyCsv` 行内序（D7）：**列数 → category 空串门 → currency 空串门 → `parseMoney` 委托**（`a,"",` → PLC-MT4，非 parseMoney 错误）

### 边界注记

- **Q1 = 1A 缺 currency 视为 base**：`{ category, amount }` 旧数据与 `parseLedgerCsv` 输出可直接进 `summarizeLedgerCurrency`（`base` 仍由调用方显式传入）；`currency` 不 trim、大小写敏感（`' USD '` 与 `'usd'` 均按字面查找汇率）
- **Q2 = 2A 汇率调用方传入**：`rates` 为 F014 嵌套 map `rates[from][to]`（严格直连、无自动倒数；own-key 查找）；缺省 `{}` 时恒等短路条目正常、外币条目报 F014 MT7
- **Q3 = 3A 聚合无舍入**：逐笔 `convertCurrency` 原始 IEEE 乘积后按输入序累加（`0.1*7.0 + 0.2*7.0 = 2.1`，非 `(0.1+0.2)*7.0 = 2.1000000000000005`）；负数合法；`-0` 按 IEEE 传播（`Object.is` 才能区分）
- **Q5 = 5A `byCurrency` 形状**：`byCurrency[CUR] = { amount: 原币小计, baseAmount: base 口径小计 }`（含 base 币种自身）；`byCategory` / `byCurrency` 键序 UTF-16 + `Object.fromEntries`（整数样键按 JS 枚举规则前置；`__proto__` 成为 own 键，污染安全）
- **报表字节钉定（D11）**：`Ledger Currency Report` / 分类行 `  <category>: ¥<金额>` / `  Total: ¥<总额>`（永不带占比）/ `By Currency`（恒存在，空 entries 也输出）/ 币种行 `  <CUR>: <原币金额无 ¥> (¥<base 口径>)`；`symbol: false` 关闭全部 ¥（含括号内）；`digits` 0–6 透传两类金额；shares 占比不在本报表（未知键 `shares` 被 SLC-MT2 拒绝）
- **旧 API 零改动**：`summarize` / `parseLedgerCsv` / `renderLedgerReport` / `convertCurrency` / `filterLedger` / `formatMoney` 行为不变；2 列 CSV 仍由 `parseLedgerCsv` 处理；多币种能力全部走 `src/ledger-currency.js` 新模块 + 新 CLI
- **F019 排序口径（Q1 = 1A）**：`sortLedgerCurrency` 与 `sort` 选项一律按 **base 折算额** 排序（逐条委托 `convertCurrency`；同币种恒等短路退化为原币序；缺 currency 视为 base）；返回新数组、同引用、不改输入、稳定排序；`-0`/`+0`、`-Infinity` 对均按关系比较器（非减法）判 tie → 输入序
- **F019 行序与 tie（Q3 = 3A / Q4 = 4A）**：`sort` 缺省时输出与键序逐字节等于 F018；`sort` 已定义时 byCategory 按 base 小计、byCurrency 按 `baseAmount`（参与排序）排序，tie 恒回 UTF-16 键序升序且 **desc 不反转**；`total` 与数值不变
- **F019 整数样键（R1）**：category / currency 形如 `'123'` 受 JS 对象枚举规则约束，恒前置且数值升序枚举（sort 无法重排；专钉向量 SA-A5 / RA-A2）——显式契约非 bug
- **F019 过滤组合（Q5 = 5A）**：`filterLedger(entries, { category })` 直接前置于 F018/F019 函数（保序、同引用浅拷贝）；F015 `min`/`max` 仍按**原币金额**口径，混币种下跨币种比较需先自行折算（CLI 不暴露 min/max，不静默换算）
- **F019 CLI 分层（D6/D7）**：位置参数必须整体前置于全部 flag；`--category`/`--sort` 值 = 下一 token 原样（可为 `--` 开头）；文法错 exit 2（专属消息或 F018 usage 行逐字节不变），值语义错交库门包装 exit 1；无 flag 时不调用 `filterLedger`（纯 F018 路径逐字节不变）

## 配合使用：展示 / 解析闭环

```js
import { parseMoney } from '../../src/money.js';
import { formatPercent } from '../../src/percent.js';

const cost = parseMoney('¥1,234.50');    // 1234.5
const revenue = parseMoney('$9,876.54'); // 9876.54
formatPercent(cost / revenue);           // "12.50%"
```

组合管线：CSV 导入 → 过滤 → 报表渲染（`parseLedgerCsv` → `filterLedger` → `renderLedgerReport`）：

```js
import { parseLedgerCsv } from '../../src/ledger-csv.js';
import { filterLedger } from '../../src/ledger-filter.js';
import { renderLedgerReport } from '../../src/ledger-report.js';

const entries = parseLedgerCsv('food,10\nfood,30\ntravel,20\n');
filterLedger(entries, { category: 'food' }); // [{ category: 'food', amount: 10 }, { category: 'food', amount: 30 }]（保序浅拷贝）
renderLedgerReport(filterLedger(entries, { category: 'food' }), { shares: true }); // "Ledger Report\n  food: ¥40.00 (100.00%)\n  Total: ¥40.00\n"
```

## 相关文档

- [F002：百分比格式化工具 formatPercent](../features/F002-percent-format.md)
- [F003：金额字符串解析 parseMoney](../features/F003-money-parse.md)
- [F008：金额格式化 formatMoney](../features/F008-money-format.md)
- [F010：财务账目 CSV 导入 parseLedgerCsv + summarizeLedgerCsv](../features/F010-ledger-csv-import.md)
- [F011：百分比解析 parsePercent](../features/F011-percent-parse.md)
- [F012：账目报表渲染 renderLedgerReport + ledger-report CLI](../features/F012-ledger-report.md)
- [F014：多币种换算 convertCurrency](../features/F014-currency-convert.md)
- [F015：账目过滤 filterLedger](../features/F015-ledger-filter.md)
- [F018：多币种账目汇总 parseLedgerCurrencyCsv + summarizeLedgerCurrency + renderLedgerCurrencyReport + ledger-currency-report CLI](../features/F018-multi-currency-ledger-summary.md)
- [F019：多币种账目汇总的过滤与排序 sortLedgerCurrency + sort 选项 + CLI --category/--sort](../features/F019-multi-currency-filter-sort.md)
- [README](../../README.md)
