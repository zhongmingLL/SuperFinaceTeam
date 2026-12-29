# 百分比与金额工具使用指南

> 本文是 `formatPercent`（[F002](../features/F002-percent-format.md)）与 `parseMoney`（[F003](../features/F003-money-parse.md)）的使用入口：输入 → 输出示例、抛错规则与边界注记。契约基准为两份 feature doc 的钉定向量表；本文全部示例均经 `node` 直跑真实函数核验（Node v24.19.0）。
> 金额展示 `formatMoney`（[F008](../features/F008-money-format.md)）见下文 `formatMoney` 小节。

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

## 配合使用：展示 / 解析闭环

```js
import { parseMoney } from '../../src/money.js';
import { formatPercent } from '../../src/percent.js';

const cost = parseMoney('¥1,234.50');    // 1234.5
const revenue = parseMoney('$9,876.54'); // 9876.54
formatPercent(cost / revenue);           // "12.50%"
```

## 相关文档

- [F002：百分比格式化工具 formatPercent](../features/F002-percent-format.md)
- [F003：金额字符串解析 parseMoney](../features/F003-money-parse.md)
- [F008：金额格式化 formatMoney](../features/F008-money-format.md)
- [README](../../README.md)
