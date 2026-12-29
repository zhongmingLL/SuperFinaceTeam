# 百分比与金额工具使用指南

> 本文是 `formatPercent`（[F002](../features/F002-percent-format.md)）与 `parseMoney`（[F003](../features/F003-money-parse.md)）的使用入口：输入 → 输出示例、抛错规则与边界注记。契约基准为两份 feature doc 的钉定向量表；本文全部示例均经 `node` 直跑真实函数核验（Node v24.19.0）。
> 金额展示 `formatMoney`（[F008](../features/F008-money-format.md)）见下文 `formatMoney` 小节；账目过滤 `filterLedger`（[F015](../features/F015-ledger-filter.md)）见下文 `filterLedger` 小节。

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
- [F015：账目过滤 filterLedger](../features/F015-ledger-filter.md)
- [README](../../README.md)
