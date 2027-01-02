# SuperFinaceTeam

SuperFinaceTeam 项目仓库。当前为最小可运行骨架（F001）：零运行时依赖，只用 Node 内置能力提供统一的 test / check / build 验证入口，为后续 feature 建立命令基线。

## 环境要求

- Node.js >= 20（本机实测 v24.19.0）
- 零 npm 依赖：不需要 `npm install` 即可运行全部命令

## 命令

```bash
npm test        # node --test —— 运行 node:test 测试（test/ 目录自动发现）
npm run check   # 全仓 JS 语法门：遍历 src/ test/ scripts/ 逐个 node --check
npm run build   # 包完整性验证：package.json 可解析 + main 入口文件存在
npm run web     # 启动账目汇总 Web 面板（默认 127.0.0.1:3000；flags 见「Web 面板（F020 / F021）」）
```

> `npm run build` 是**完整性验证**而非产物构建：本项目是纯 JS（无编译步骤），不产出构建物。

## 模块

### `src/percent.js` — 百分比格式化

`formatPercent(value, digits = 2)`：把比例数格式化为百分比字符串，返回 `(value * 100).toFixed(digits) + '%'`。

```js
import { formatPercent } from './src/percent.js';

formatPercent(0.1234);        // "12.34%"
formatPercent(0.1234, 0);     // "12%"
formatPercent(-0.05);         // "-5.00%"
formatPercent(0.12345);       // "12.35%"（IEEE-754 二进制边界，向上进位）
formatPercent(0.01005);       // "1.00%"（经典 1.005 陷阱，向下截断）
```

- `value` 必须是有穷数（NaN / ±Infinity / 非 number → `TypeError`）
- `digits` 必须是 0–6 的整数（否则 `RangeError`）；显式 `undefined` 走默认 2
- 范围守卫（F006 hotfix）：`|value| ≥ 1e19`（即缩放后 `≥ 1e21`，如 `1e19` / `1e20` / `1e21` / `-1e19`）→ `RangeError`，不再返回指数形式；阈值下（如 `formatPercent(9.99e18)` → `"999000000000000000000.00%"`）仍为固定小数。校验顺序：类型/有限 → 范围 → digits
- 舍入为 `Number.prototype.toFixed` 原生语义（IEEE-754 双精度），非十进制精确四舍五入；契约向量见 [docs/features/F002-percent-format.md](docs/features/F002-percent-format.md)

### `src/percent-parse.js` — 百分比解析

`parsePercent(text)`：把百分比文本解析为比例数（`formatPercent` 的逆操作），返回 `number`。

```js
import { parsePercent } from './src/percent-parse.js';

parsePercent('12.34%');   // 0.1234
parsePercent('-12.34%');  // -0.1234
parsePercent('+12.34%');  // 0.1234
parsePercent('(3.5%)');   // -0.035（括号负数，与 +/- 互斥）
parsePercent(' 12.34% '); // 0.1234（首尾 trim，内部空白拒绝）
parsePercent('-0%');      // -0（负零原生保留）
parsePercent('12.345%');  // 0.12345（IEEE-754 原生，无舍入）
```

- 语法：类型门 → trim → 空串门 → 内部空白门 → 括号负数 `(...)`（与 `+`/`-` 互斥）→ 可选 `+`/`-` → 必须以 `%` 结尾 → 数字部分 `/^\d+(\.\d+)?$/`（≥1 位整数 + 可选小数；不接受千分位逗号 / 指数 / 全角数字）→ `Number(num) / 100` → 有限防线 → 负号 / 括号取负
- 错误二分：非字符串 → `TypeError`；内容非法（空串 / 内部空白 / 括号不合法 / 缺 `%` / 数字格式非法 / 溢出）→ `RangeError`
- 与 `formatPercent` 互逆仅在「百分数字符串小数位 ≤2」内保证（`"12.345%"` → `0.12345` → `formatPercent` → `"12.35%"`，原生舍入上偏，非缺陷）；解析层不做展示层范围守卫（可返回 `|value| ≥ 1e19` 的有限值，此时 `formatPercent` 会 throw，F006）
- 契约向量见 [docs/features/F011-percent-parse.md](docs/features/F011-percent-parse.md)

### `src/money.js` — 金额字符串解析

`parseMoney(text)`：把常见金额文本解析为数值（单位元），返回 `number`。

```js
import { parseMoney } from './src/money.js';

parseMoney('1,234.56');    // 1234.56
parseMoney('¥1,234.50');   // 1234.5（币种符号只剥离，不返回币种）
parseMoney('(1,234.50)');  // -1234.5（会计括号负数）
parseMoney('-$5');         // -5（符号双序均可）
parseMoney('1.234');       // 1.234（小数位原样保留，不四舍五入）
parseMoney('9,007,199,254,740,991'); // 9007199254740991（恰 MAX_SAFE_INTEGER 仍接受）
```

- 语法：类型门 → trim（内部空白拒绝）→ 括号负数（括号前允许至多一个币种符号，如 `¥(5)`；`+`/`-` 与括号互斥）→ 前缀（`¥`/`￥`/`$` ≤1 + `+`/`-` ≤1）→ 整数（纯数字或严格千分位）→ 小数（≥1 位）→ 有限防线 → 安全整数门（非负幅值 > `Number.MAX_SAFE_INTEGER` → `RangeError`；F013 hotfix）
- 错误二分：非字符串 → `TypeError`；内容非法（含溢出 / 超安全整数范围）→ `RangeError`
- 安全整数门（F013 hotfix）：有限大数也必须 ≤ `Number.MAX_SAFE_INTEGER`（9007199254740991），超界（如 `"9,007,199,254,740,993"` / `"10000000000000000"`）→ `RangeError`（消息含 `amount exceeds safe integer range`），不再静默丢精度；分数按 IEEE-754 就近舍入后判定（`"9007199254740991.2"` 接受、`"9007199254740991.5"` 拒绝）；309 位 `9`（Infinity）仍走既有 `number overflow`
- 契约向量见 [docs/features/F003-money-parse.md](docs/features/F003-money-parse.md)

### `src/money-format.js` — 金额格式化

`formatMoney(amount, options = {})`：把数值格式化为人类可读金额字符串（¥ 前缀 + 千分位 + 固定小数）。

```js
import { formatMoney } from './src/money-format.js';

formatMoney(1234.5);                    // "¥1,234.50"
formatMoney(-1234.5);                   // "-¥1,234.50"（负号在币符外）
formatMoney(1234.5, { symbol: false }); // "1,234.50"
formatMoney(1234.5, { digits: 0 });     // "¥1,235"
formatMoney(-0.001);                    // "-¥0.00"（真负数舍入到零仍带负号；-0 → "¥0.00"）
```

- `amount` 必须是有穷数（否则 `TypeError`）；`|amount| ≥ 1e19` → `RangeError`（沿用 F006 精度范围）
- `options` 必须是非 null 对象（数组也合法；否则 `TypeError`）；仅 `options.symbol === false` 关闭 ¥ 前缀（`{ symbol: 0 }` 仍保留 ¥）
- `options.digits` 必须是 0–6 的整数，默认 2（显式 `{ digits: undefined }` 走默认；`-0` 合法视为 0；否则 `RangeError`）
- 校验顺序：amount → 范围 → options → digits
- 舍入为 `Number.prototype.toFixed` 原生语义（`1.005 → "¥1.00"`），非十进制精确；幅值直接 `toFixed`（无 ×10^digits 缩放），千分位只作用于整数部分
- 契约向量见 [docs/features/F008-money-format.md](docs/features/F008-money-format.md)

### `src/currency.js` — 多币种换算

`convertCurrency(amount, options)`：按嵌套汇率表做单跳直连换算，返回 `number`（原始 IEEE-754 乘积，无舍入）。

```js
import { convertCurrency } from './src/currency.js';

convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 0.9 } } }); // 90
convertCurrency(-50, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 0.9 } } }); // -45
convertCurrency(123.45, { from: 'USD', to: 'USD', rates: {} }); // 123.45（恒等短路，不查表）
convertCurrency(0.1, { from: 'USD', to: 'JPY', rates: { USD: { JPY: 3 } } }); // 0.30000000000000004
convertCurrency(7, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 0.5 } } }); // 3.5
convertCurrency(1, { from: 'USD', to: 'JPY', rates: { USD: { JPY: 149.5 } } }); // 149.5
```

- `options = { from, to, rates }`；`rates` 为嵌套 map `rates[from][to]`（汇率 number）；严格单跳直连（无自动倒数、无中转），大小写敏感精确匹配
- own-key 查找：两级均 `Object.hasOwn`，原型链继承键视为缺失（`RangeError`）
- `from === to` 恒等短路直接返回 `amount`（不读 `rates`，空表合法；但不豁免 amount 类型门/范围门）
- 校验顺序：amount 类型/有限 → 范围门（`|amount| > Number.MAX_SAFE_INTEGER`）→ options → from/to 类型 → from/to 空串 → 恒等短路 → rates → own-key 查找 → row 形状 → rate 值门 → 乘法 → 乘积范围门
- 精度门双防线：输入 `|amount| > MAX_SAFE_INTEGER`（9007199254740991）→ `RangeError`；乘积 `result > MAX_SAFE_INTEGER`（含 `Infinity`）→ `RangeError`；恰 MAX / 恰乘积 `== MAX` 仍接受。负侧乘积不在乘积门内（按拍板字面语义返回，见 F014 doc Risks R2）
- 错误二分：类型/形状错 → `TypeError`（MT1/MT3/MT4/MT6/MT8/MT10）；范围/缺失/内容非法 → `RangeError`（MT2/MT5/MT7/MT9）
- 无 digits / 无输出选项：原始 IEEE 乘积直接返回（`0.1 × 3 → 0.30000000000000004`）；`-0` 按 IEEE 传播（`-0 × 正 → -0`、`-0 × 负 → +0`）
- 契约向量见 [docs/features/F014-currency-convert.md](docs/features/F014-currency-convert.md)

### `src/csv.js` — CSV 行解析

`parseCsvLine(line)`：把单行 CSV 文本解析为字段数组（RFC 4180 严格子集），返回 `string[]`。

```js
import { parseCsvLine } from './src/csv.js';

parseCsvLine('a,b,c');          // ["a","b","c"]
parseCsvLine('"a,b",c');        // ["a,b","c"]（引号内逗号保留）
parseCsvLine('"a""b",c');       // ["a\"b","c"]（"" 转义为字面引号）
parseCsvLine(' a , b ');        // [" a "," b "]（无 trim，空格是数据）
parseCsvLine('x,"y,z",');       // ["x","y,z",""]（空字段保留）
```

- 语法：引号字段（`""` 转义、闭合后仅允许 `,` 或行尾）/ 未引号字段（原样保留，含 `"` 一律拒绝）；空串 `""` → `[""]`
- 单行契约：`\n` / `\r` 任何位置 → `RangeError`（调用方负责剥离行终止符）
- 错误二分：非字符串 → `TypeError`；解析失败（未闭合 / 闭合后非法字符等）→ `RangeError`
- 与常见宽松 CSV 库不同（无 trim、严格引号位置）：设计意图是数据保真，调用方自行 trim
- 契约向量见 [docs/features/F004-csv-parse.md](docs/features/F004-csv-parse.md)

### `src/ledger.js` — 财务汇总

`summarize(entries)`：把账目条目 `[{ category, amount }]` 聚合为分类小计与总计，返回 `{ byCategory, total }`。

```js
import { summarize } from './src/ledger.js';

summarize([]);
// { byCategory: {}, total: 0 }
summarize([
  { category: 'b', amount: 1 },
  { category: 'a', amount: 2 },
  { category: 'b', amount: 3 },
]);
// { byCategory: { a: 2, b: 4 }, total: 6 }
```

- 校验（按顺序，全部 `TypeError`）：`entries` 必须是数组；每个 entry 必须是非 null 非数组对象；`category` 必须是非空字符串（**不 trim**，键为原始串）；`amount` 必须是有限 number（`-0` 合法）
- 聚合：内部 `Map` 按输入顺序累加（浮点结果确定，不做十进制取整）；`byCategory` 键按默认 UTF-16 排序；`Object.fromEntries` 生成，`"__proto__"` 等分类名是 own 键、无原型污染
- 契约向量见 [docs/features/F007-ledger-summary.md](docs/features/F007-ledger-summary.md)

### `src/ledger-csv.js` — 财务账目 CSV 导入

`parseLedgerCsv(text)`：把多行 CSV 文本（每行 `category,amount` 两列）解析为条目数组 `[{ category, amount }]`；`summarizeLedgerCsv(text)` 返回 `parseLedgerCsv` 结果的 `summarize` 聚合。复用 `parseCsvLine` / `parseMoney` / `summarize` 三个原语。

```js
import { parseLedgerCsv, summarizeLedgerCsv } from './src/ledger-csv.js';

parseLedgerCsv('a,1\nb,2');
// [{ category: 'a', amount: 1 }, { category: 'b', amount: 2 }]
parseLedgerCsv('文具,"¥1,234.50"');
// [{ category: '文具', amount: 1234.5 }]（含千分位逗号的金额字段需 CSV 引号包裹）
parseLedgerCsv('a,1\n');
// [{ category: 'a', amount: 1 }]（尾随换行 / 空行跳过）
summarizeLedgerCsv('a,1\nb,2\na,3');
// { byCategory: { a: 4, b: 2 }, total: 6 }
```

- 行切分：`text.split("\n")`，空行（空段）跳过；**无 CRLF 支持**（`\r` 由 `parseCsvLine` 按 F004 D4 拒绝）
- 每行恰两列：`category` 原样保留（**不 trim**，空串拒绝）；`amount` 交给 `parseMoney`（支持币种 / 负号 / 括号负数 / 千分位——含逗号的金额字段需 CSV 引号包裹）
- 错误：非 string `text` → `TypeError`；列数 ≠ 2 / 类目空串 → `RangeError`（消息带 1-based 行号）；`parseCsvLine` / `parseMoney` 的错误**原样传播**（不包装行号）
- 契约向量见 [docs/features/F010-ledger-csv-import.md](docs/features/F010-ledger-csv-import.md)

### `src/ledger-report.js` — 账目报表渲染

`renderLedgerReport(entries, options = {})`：把账目条目 `[{ category, amount }]` 渲染为多行文本报表（首行 `Ledger Report`、分类行 `  {category}: {金额}`、末行 `  Total: {金额}`，恒以 `\n` 结尾）。聚合复用 `summarize`，金额复用 `formatMoney`，占比复用 `formatPercent`。

```js
import { renderLedgerReport } from './src/ledger-report.js';

renderLedgerReport([
  { category: 'b', amount: 2 },
  { category: 'a', amount: 1 },
]);
// "Ledger Report\n  a: ¥1.00\n  b: ¥2.00\n  Total: ¥3.00\n"

renderLedgerReport([{ category: 'food', amount: 30 }, { category: 'transport', amount: 10 }], { shares: true });
// "Ledger Report\n  food: ¥30.00 (75.00%)\n  transport: ¥10.00 (25.00%)\n  Total: ¥40.00\n"

renderLedgerReport([{ category: 'a', amount: 1 }, { category: 'b', amount: 3 }], { shares: true, symbol: false, digits: 0 });
// "Ledger Report\n  a: 1 (25.00%)\n  b: 3 (75.00%)\n  Total: 4\n"

renderLedgerReport([]);
// "Ledger Report\n  Total: ¥0.00\n"

renderLedgerReport([{ category: 'a', amount: 0 }], { shares: true });
// "Ledger Report\n  a: ¥0.00 (0.00%)\n  Total: ¥0.00\n"
```

- 分类行序 = `Object.keys(byCategory)`（与 F007 键序一致：非整数样键 UTF-16 升序；整数样键按 JS 对象枚举规则前置，如 `"2"` 在 `"10"` 前——不自行 re-sort）
- `options.symbol === false` → 金额不带 ¥；`options.digits`（0–6，默认 2）→ 透传 `formatMoney`；其余键忽略
- `options.shares === true` → 分类行追加 ` ({share})`：`share = 分类小计 / total`，`total === 0`（含 ±0）→ `0.00%`；占比固定 `formatPercent(share, 2)`（不受 `digits` 影响）；末行 `Total` 永不带占比
- 错误：entries 非法 → `summarize` 的 `TypeError` 逐字传播；`options` 必须是非 null 对象（数组按 object 处理；否则 `TypeError`：`renderLedgerReport: options must be an object (if provided), got …`）；渲染期 `formatMoney` / `formatPercent` 错误逐字传播（`digits` 非法 → `RangeError`、`|amount| ≥ 1e19` → `RangeError`）；校验顺序 entries → options → 渲染期委托
- 契约向量见 [docs/features/F012-ledger-report.md](docs/features/F012-ledger-report.md)

### `src/ledger-filter.js` — 账目过滤

`filterLedger(entries, options = {})`：按分类与金额区间过滤账目条目 `[{ category, amount }]`，返回**保序的新数组**（浅拷贝：命中的 entry 为同一对象引用，不修改输入）。

```js
import { filterLedger } from './src/ledger-filter.js';

const entries = [
  { category: 'b', amount: 1 },
  { category: 'a', amount: 2 },
  { category: 'b', amount: 3 },
];

filterLedger(entries, { category: 'b' }); // [{ category: 'b', amount: 1 }, { category: 'b', amount: 3 }]（保序，不 re-sort）
filterLedger(entries, { min: 2 }); // [{ category: 'a', amount: 2 }, { category: 'b', amount: 3 }]（min 含边界）
filterLedger(entries, { max: 2 }); // [{ category: 'b', amount: 1 }, { category: 'a', amount: 2 }]（max 含边界）
filterLedger(entries, { min: 2, max: 2 }); // [{ category: 'a', amount: 2 }]（单值区间，双端含边界）
filterLedger(entries, { category: 'b', min: 2, max: 5 }); // [{ category: 'b', amount: 3 }]（三条件 AND）
filterLedger(entries, { category: '' }); // []（空串查询合法 = 空查询）
filterLedger(entries, {}); // [{ category: 'b', amount: 1 }, { category: 'a', amount: 2 }, { category: 'b', amount: 3 }]（全量浅拷贝，新数组）
```

- `options` 可省略 / `{}` / `undefined` / `[]`（数组按 object 合法）→ 全量浅拷贝：
  - `category`（string，不 trim、精确 `===` 匹配；空串 `""` 合法 = 空查询恒 `[]`）
  - `min`（有限 number，`amount >= min`，含边界）；`max`（有限 number，`amount <= max`，含边界）；`min === max` 合法；多条件 AND
- 校验顺序：entries（委托 `summarize` 逐字继承，`summarize:` 前缀不包装）→ options 对象门 → 未知键门 → `category` 值门 → `min` 值门 → `max` 值门 → `min > max` 门
- 错误：entries 非法 → `summarize` 的 `TypeError` 逐字传播；options 为 null / 非对象 → `TypeError`（`got null` / `got <typeof>`）；未知键（仅允许 `category` / `min` / `max`）→ `RangeError`（按 `Object.keys` 序列出全部未知键）；`category` 非 string → `TypeError`；`min` / `max` 非有限 number（含 NaN / ±Infinity）→ `TypeError`；`min > max` → `RangeError`
- 输出与输入同序（不排序）、命中的 entry 为同一对象引用（浅拷贝）、不修改输入；`-0` 边界按 IEEE（`0 >= -0`、`-0 >= -0` 均 true）
- 契约向量见 [docs/features/F015-ledger-filter.md](docs/features/F015-ledger-filter.md)

### `src/ledger-currency.js` — 多币种账目汇总

`parseLedgerCurrencyCsv(text)` / `summarizeLedgerCurrency(entries, options)` / `renderLedgerCurrencyReport(entries, options = {})` / `sortLedgerCurrency(entries, options = {})`：把带币种的账目条目 `[{ category, amount, currency }]` 按 base 币种折算汇总、排序并渲染报表。折算逐字委托 `convertCurrency`，entries 校验复用 `summarize`，金额渲染复用 `formatMoney`。过滤组合复用 F015 `filterLedger`（`filterLedger(entries, { category })` → 任意 F018/F019 函数）。钉定契约见 [docs/features/F018-multi-currency-ledger-summary.md](docs/features/F018-multi-currency-ledger-summary.md) 与 [docs/features/F019-multi-currency-filter-sort.md](docs/features/F019-multi-currency-filter-sort.md)（60 向量 = 12/8/10/5/5/3/4/13）。

```js
import {
  parseLedgerCurrencyCsv,
  summarizeLedgerCurrency,
  renderLedgerCurrencyReport,
  sortLedgerCurrency,
} from './src/ledger-currency.js';

const rates = { USD: { CNY: 7.0 } };

parseLedgerCurrencyCsv('a,1,USD\nb,2,CNY'); // [{ category: 'a', amount: 1, currency: 'USD' }, { category: 'b', amount: 2, currency: 'CNY' }]（3 列严格）
parseLedgerCurrencyCsv('x,"¥1,234.50",CNY'); // [{ category: 'x', amount: 1234.5, currency: 'CNY' }]（parseMoney 复用）
parseLedgerCurrencyCsv('');                 // []（空输入）

summarizeLedgerCurrency([{ category: 'a', amount: 100, currency: 'USD' }], { base: 'CNY', rates });
// { byCategory: { a: 700 }, total: 700, byCurrency: { USD: { amount: 100, baseAmount: 700 } } }
summarizeLedgerCurrency([{ category: 'a', amount: 10 }], { base: 'CNY' });
// { byCategory: { a: 10 }, total: 10, byCurrency: { CNY: { amount: 10, baseAmount: 10 } } }（缺 currency 视为 base）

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
); // 默认 asc → [j(5), u(7), c(9), e(16)]；tie 保持输入序（asc/desc 都不反转）

const sortedRates = { USD: { CNY: 7 }, EUR: { CNY: 8 } };
const sortedEntries = [
  { category: 'b', amount: 1, currency: 'USD' }, // 7
  { category: 'a', amount: 2, currency: 'USD' }, // 14
  { category: 'c', amount: 1, currency: 'EUR' }, // 8
  { category: 'd', amount: 8, currency: 'CNY' }, // 8
];
summarizeLedgerCurrency(sortedEntries, { base: 'CNY', rates: sortedRates, sort: 'desc' });
// byCategory 键序 desc：a(14), c(8), d(8)（tie → UTF-16 升序）, b(7)；byCurrency 按 baseAmount 同规则
// 键序：USD(21), CNY(8), EUR(8)（tie 不反转）；total 与数值不变（仅行序）
renderLedgerCurrencyReport(sortedEntries, { base: 'CNY', rates: sortedRates, sort: 'asc' });
// "Ledger Currency Report\n  b: ¥7.00\n  c: ¥8.00\n  d: ¥8.00\n  a: ¥14.00\n  Total: ¥37.00\nBy Currency\n  CNY: 8.00 (¥8.00)\n  EUR: 1.00 (¥8.00)\n  USD: 3.00 (¥21.00)\n"
```

- `parseLedgerCurrencyCsv`：每行恰好 3 列 `category,amount,currency`（1-based 原文行号；列数 → category 空串 → currency 空串 → `parseMoney` 委托）；currency 不 trim、大小写敏感、空串拒绝；2 列旧 CSV 不被接受（组合路径：`summarizeLedgerCurrency(parseLedgerCsv(text), { base })`）
- `summarizeLedgerCurrency`：`options = { base, rates? }`；`base` 必填非空 string；`rates` 为 F014 嵌套汇率表（缺省按 `{}`；缺失汇率 → `convertCurrency: missing exchange rate …` `RangeError`）；未知键严格拒绝；缺 `currency` / `undefined` 视为 `base`（Q1 = 1A）
- 返回 `{ byCategory, total, byCurrency }`：`byCategory` / `total` 为 base 口径（逐笔委托 `convertCurrency` 后按输入序累加，无舍入；负数与 `-0` 按 IEEE）；`byCurrency[CUR] = { amount: 原币小计, baseAmount: base 口径小计 }`（Q5 = 5A）；键序 UTF-16 + `fromEntries`（`__proto__` 为 own 键）
- `renderLedgerCurrencyReport`：输出字节钉定——`Ledger Currency Report` / `  <category>: ¥<base 口径>` / `  Total: ¥<total>` / `By Currency`（恒存在）/ `  <CUR>: <原币金额无 ¥> (¥<base 口径>)`；options 额外支持 `symbol`（仅 `=== false` 关闭 ¥）与 `digits`（0–6，透传 `formatMoney`，默认 2）
- `sortLedgerCurrency(entries, options = {})`（F019 additive）：`options = { base, rates?, sort? }`，`sort` 缺省 `asc`、仅收 `'asc' | 'desc'`（非 string → `TypeError` MT6；其它值 → `RangeError` MT7）；按 **base 折算额**稳定排序（关系比较器，`-0`/`+0`、`-Infinity` 对 tie 均好定义）；返回新数组、命中的 entry 为同一引用、不修改输入；门序 `summarize 委托 → options 对象门 → 未知键门（允许 base/rates/sort）→ base 类型 → base 空串 → rates → sort 值门 → 逐条 currency 门 → convertCurrency 委托`（消息 MT1–MT9）
- `summarizeLedgerCurrency` / `renderLedgerCurrencyReport` 新可选键 `sort: 'asc' | 'desc'`（F019）：byCategory 按 base 小计值序、byCurrency 按 `baseAmount` 同规则；并列 tie → UTF-16 键序升序且 **desc 不反转**；`total` 与数值不变；sort 缺省时输出/键序与 F018 逐字节一致；sort 门错误携带 `summarizeLedgerCurrency:` 前缀（MT10/MT11）
- **整数样键（R1）**：category / currency 形如 `"123"` 时受 JS 对象枚举规则约束，恒前置且数值升序枚举（sort 无法重排）；专钉向量 SA-A5 / RA-A2
- 错误：entries / 类型金额非法 → `summarize` `TypeError` 逐字传播；options / currency 门 → 自产 `summarizeLedgerCurrency:` 消息（SLC-MT1–MT7 + MT10/MT11）；`sortLedgerCurrency` 自产前缀消息 MT1–MT9；`parseLedgerCurrencyCsv` 自产 `PLC-MT1–MT4`；汇率 / 解析 / 格式化委托错误逐字传播（不 re-prefix）
- **过滤组合（D8）**：`filterLedger(entries, { category })` 直接前置于 `sortLedgerCurrency` / `summarizeLedgerCurrency` / `renderLedgerCurrencyReport`（保序、同引用浅拷贝）；注意 F015 `min`/`max` 按**原币金额**比较，混币种下需先自行折算（不静默换算）
- 契约向量见 [docs/features/F018-multi-currency-ledger-summary.md](docs/features/F018-multi-currency-ledger-summary.md) / [docs/features/F019-multi-currency-filter-sort.md](docs/features/F019-multi-currency-filter-sort.md)

### `scripts/ledger-cli.mjs` — 财务汇总命令行

读 entries JSON 文件 → stdout 打印 pretty JSON 汇总。

```bash
node scripts/ledger-cli.mjs data.json
```

示例 `data.json`：

```json
[
  { "category": "food", "amount": 10.5 },
  { "category": "transport", "amount": 2.5 }
]
```

输出（stdout，逐字节 `JSON.stringify(summary, null, 2) + "\n"`）：

```json
{
  "byCategory": {
    "food": 10.5,
    "transport": 2.5
  },
  "total": 13
}
```

- 退出码：`0` 成功；`1` 文件读取失败 / JSON 非法 / 数据非法（stderr 以 `ledger-cli:` 前缀说明，数据非法消息复用 `summarize` 原文）；`2` 参数缺失或多余（stderr 打印 usage 单行）
- 契约向量见 [docs/features/F007-ledger-summary.md](docs/features/F007-ledger-summary.md)

### `scripts/ledger-report.mjs` — 账目报表命令行

读 CSV（`category,amount` 两列）→ stdout 打印文本报表。

```bash
node scripts/ledger-report.mjs data.csv           # 文件输入
cat data.csv | node scripts/ledger-report.mjs     # 省略参数时读 stdin
```

示例 `data.csv`：

```csv
b,2
a,1
```

输出（stdout，逐字节）：

```text
Ledger Report
  a: ¥1.00
  b: ¥2.00
  Total: ¥3.00
```

- 退出码：`0` 成功（空输入 → 最小报表 `Ledger Report` + `  Total: ¥0.00`）；`1` 读失败（stderr `ledger-report: cannot read input: …`）或解析 / 渲染失败（stderr `ledger-report: <委托消息逐字>`，如 `parseLedgerCsv:` / `formatMoney:` 错误）；`2` 多于 1 个参数（stderr 打印 usage 单行）
- 契约向量见 [docs/features/F012-ledger-report.md](docs/features/F012-ledger-report.md)

### `scripts/ledger-currency-report.mjs` — 多币种账目报表命令行

读 3 列 CSV（`category,amount,currency`）+ base 币种（+ 可选 rates.json）→ stdout 打印多币种文本报表；F019 支持尾置 flag `--category <X>` 与 `--sort <asc|desc>`。

```bash
node scripts/ledger-currency-report.mjs data.csv CNY             # 全 base / 无外币：无需 rates
node scripts/ledger-currency-report.mjs data.csv CNY rates.json  # 含外币：提供 F014 嵌套汇率表
node scripts/ledger-currency-report.mjs data2.csv CNY rates.json --category a             # 过滤 category
node scripts/ledger-currency-report.mjs data2.csv CNY rates.json --sort desc              # 按 base 口径金额行序
node scripts/ledger-currency-report.mjs data2.csv CNY rates.json --category a --sort asc  # 组合
```

示例 `data.csv`：

```csv
a,1,USD
b,2,CNY
a,3,USD
```

示例 `rates.json`：

```json
{ "USD": { "CNY": 7.0 } }
```

输出（stdout，逐字节）：

```text
Ledger Currency Report
  a: ¥28.00
  b: ¥2.00
  Total: ¥30.00
By Currency
  CNY: 2.00 (¥2.00)
  USD: 4.00 (¥28.00)
```

F019 flags 示例（同一 `data2.csv` = `b,2,CNY` / `a,1,USD` / `c,3,CNY` / `a,2,USD`，`rates.json` = `{"USD":{"CNY":7.0}}`）：

```bash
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
```

- 参数：`<file.csv> <base> [rates.json] [--category <X>] [--sort <asc|desc>]`（位置参数恰 2 或 3 个且必须整体前置于全部 flag；无 stdin 模式；flag 值 = 下一 token 原样，可为 `--` 开头）
- 退出码：`0` 成功（空 CSV / 空过滤 → 最小报表 `Ledger Currency Report` + `  Total: ¥0.00` + `By Currency`）；`1` 读 CSV 失败（stderr `ledger-currency-report: cannot read file: …`）、读 rates 失败（`cannot read rates`）、rates JSON 非法（`invalid rates JSON`）或解析 / 过滤 / 渲染失败（stderr `ledger-currency-report: <委托消息逐字>`，如 `parseLedgerCurrencyCsv:` / `convertCurrency:` / `formatMoney:` / `summarizeLedgerCurrency: options.sort …` 值语义错误）；`2` 参数文法错：位置参数数非 2 且非 3 / flag 区杂散 token / flag 前置（stderr 打印 usage 单行，逐字节不变）、未知 flag `--foo` 或 `--sort=desc`（`ledger-currency-report: unknown option: <token>`）、缺值（`ledger-currency-report: option --category requires a value` / `--sort`）、重复 flag（`ledger-currency-report: duplicate option: --category` / `--sort`）
- 契约向量见 [docs/features/F018-multi-currency-ledger-summary.md](docs/features/F018-multi-currency-ledger-summary.md) / [docs/features/F019-multi-currency-filter-sort.md](docs/features/F019-multi-currency-filter-sort.md)

### 使用指南 — 百分比与金额

`formatPercent` 与 `parseMoney` 的输入→输出示例、抛错规则与边界注记见 [docs/guides/percent-and-money.md](docs/guides/percent-and-money.md)。

## Web 面板（F020 / F021 / F022）

零依赖本地面板：`src/ledger-web.js`（HTTP 适配层：路由 + query 解析 + 错误映射，读路径业务全部委托 `filterLedger` → `summarizeLedgerCurrency` / `sortLedgerCurrency`，写入面金额校验委托 `parseMoney`；API 响应 = 库组合输出的逐字节 JSON）+ `public/`（零构建 vanilla ES module 前端，无外部资产；浏览器端通过 `/money.js` 复用 `src/money.js` 的 parseMoney）+ `scripts/ledger-web.mjs`（CLI）。

**仅本机使用（含写入）**：默认绑定 `127.0.0.1:3000`，无 auth / TLS / CORS，不提供 `0.0.0.0` 推荐路径；`POST` / `PATCH` / `DELETE` 请求体上限均为 64 KiB。

**持久化语义（F021 / F022 Q1=1A）**：`POST /api/entries`（新增）、`PATCH /api/entries/:id`（编辑）、`DELETE /api/entries/:id`（删除）仅改变当前服务进程内存（`config.entries`），**不落盘**；CSV 与启动装载路径不变，数据真相源仍是 CSV。重启服务后内存新增 / 编辑 / 删除结果消失（回到 CSV 装载态），需要保留的修改请自行写回 CSV 再启动；页面表单卡片下方常驻提示为「新增 / 编辑 / 删除仅保存在当前服务进程内，重启后需从 CSV 重新录入。」。

### 启动

```bash
# 推荐：内置示例数据 + 汇率（跨币种汇总正常）
npm run web -- --rates examples/web-sample-rates.json

# 等价于
node scripts/ledger-web.mjs --data examples/web-sample-ledger.csv --rates examples/web-sample-rates.json --base CNY --port 3000 --host 127.0.0.1
```

缺省 `npm run web`（无 `--rates`）也能启动：`/api/meta` 正常返回；示例数据含 USD / JPY，`/api/summary` 与 `/api/entries` 都会返回 500 缺失汇率错误（entries 无 sort 也走库默认 asc 折算），页面显示错误横幅 + Retry——这是有意演示 `--rates` 必要性的错误态。换成同币种 CSV 或空 CSV（空数据）时无需 rates 即可看到正常/空态视图。

| flag | 缺省 | 说明 |
|---|---|---|
| `--data <csv>` | `examples/web-sample-ledger.csv` | 3 列 CSV：`category,amount,currency`（`parseLedgerCurrencyCsv`）；读取/解析失败 fail-fast 不监听 |
| `--base <CUR>` | 首条 entry 的 `currency`（空数据 → `USD`） | 基准币种 |
| `--rates <rates.json>` | `{}`（无汇率） | 汇率表，形状 `{ "FROM": { "TO": multiplier } }`（同 F014） |
| `--port <n>` | `3000` | 1–65535 整数 |
| `--host <addr>` | `127.0.0.1` | 仅本机使用，不建议暴露 |

flags 顺序任意、重复即错（exit 2）；启动失败 exit 1；`SIGINT` / `SIGTERM` 优雅退出（exit 0）。成功启动 stdout 单行：`ledger-web: serving http://127.0.0.1:3000 (entries=12, base=CNY)`。

### API 端点（GET + POST + PATCH + DELETE）

JSON 响应统一 `JSON.stringify(body) + "\n"` + `Content-Type: application/json; charset=utf-8` + `Cache-Control: no-store`。

| 端点 | 说明 |
|---|---|
| `GET /api/meta` | `{"base","entryCount","categories","currencies"}`（categories / currencies 去重 UTF-16 升序，currencies 含 base） |
| `GET /api/entries?category=&min=&max=&sort=&index=` | `{"entries":[…]}` = `sortLedgerCurrency(filterLedger(entries, q), { base, rates, sort })`；无 `sort` 走库默认（asc，按 base 折算额升序）；`index` 非空（如 `index=1`）时每条目附加首键 `index` = canonical 下标（`config.entries` 0 基下标），缺省 / 空值输出逐字节不变 |
| `GET /api/summary?category=&min=&max=&sort=` | `summarizeLedgerCurrency(filterLedger(entries, q), { base, rates, sort })` 的精确 JSON（数字不加工、不四舍五入） |
| `POST /api/entries` | 新增账目（内存写入）：body = UTF-8 JSON `{"category","amount","currency","note"?}` → `201` + `{"entry":{…}}`；见「新增账目（F021）」 |
| `PATCH /api/entries/:id` | 编辑账目（内存原地替换）：`:id` = canonical index；body 白名单 `{category, amount, currency, note, expect}`（部分更新，省略保留；`note: ""` 清除备注）；`expect` 快照不匹配 → `409`；`200` + `{"entry":{…}}`；见「编辑 / 删除账目（F022）」 |
| `DELETE /api/entries/:id` | 删除账目（内存 `splice`，后续索引前移）：`:id` = canonical index；body 可选 `{expect?}`；`expect` 不匹配 → `409`；`200` + `{"removed":{…}}`；见「编辑 / 删除账目（F022）」 |
| `GET /` · `GET /app.js` · `GET /styles.css` · `GET /money.js` | 固定白名单静态资产（无路径穿越面；`/money.js` 逐字节 serve `src/money.js`），`Cache-Control: no-store` |

- query：`category` / `sort` 原样传库；`min` / `max` 为 `Number(value)`；空值视为缺省、同名键取首值；`min` / `max` 是**原币金额**语义（混币种跨币种比较无意义，页面有警示文案）。
- 错误统一 JSON `{"error":{"message":…,"code":…}}`：query 组装触发的库校验错 / 写入请求体校验错 → 400 `bad_request`；缺失汇率等配置错 → 500 `server_error`；POST / PATCH / DELETE body 超 64 KiB → 413 `payload_too_large`；id 越界 → 404 `entry not found`；未知路径（方法无关）→ 404 `not_found`；expect 不匹配 → 409 `conflict`（`entry changed since last read`）；方法不允许 → 405 `method_not_allowed` + `Allow`（`/api/entries` 为 `GET, POST`，`/api/entries/:id` 为 `PATCH, DELETE`，其余已知路径为 `GET`）。GET 路径库错误消息逐字传播、API 层零业务校验；写入请求字段门错误带端点前缀（`POST|PATCH|DELETE /api/entries: `），`parseMoney` 库消息无前缀逐字传播，404 / 409 无前缀。
- 页面（F020 读视图 + F021 新增 + F022 编辑/删除）：合计卡 + 按币种明细（原币/折算两列）+ 分类小计 + 明细条目（类别 / 金额 / 币种 / 备注 / 操作，表格在窄屏卡片内横向滚动）；类别输入（`<datalist>` 来自 `/api/meta`）/ min / max / 排序选择 + Apply / Reset；hash 深链 `#category=<v>&min=<v>&max=<v>&sort=<asc|desc>`（Apply 后 `history.replaceState` 同步）；loading（skeleton）/ empty / error（横幅 + Retry）三态；展示层 `Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })`，API 原始值不变。

### 新增账目（F021）

页面上「新增账目」常驻卡片位于过滤控件与明细条目之间（Q2=2A），字段：

| 字段 | 必填 | 说明 |
|---|---|---|
| 类别 | 是 | 文本 + `<datalist>` 来自 `/api/meta.categories`；提交前 trim |
| 金额 | 是 | 金额文本（`parseMoney` 全语义：千分位 / `¥` `$` 符号 / 括号负数等）；即时内联校验 |
| 币种 | 是 | 文本 + `<datalist>` 来自 `/api/meta.currencies`，不做枚举限制；提交前 trim |
| 备注 | 否 | 可选文本；空串 / 缺省不落键 |

表单交互：首次提交尝试后激活逐键 live 校验，错误红字显示在字段下方且消息与服务端逐字一致（复用 `/money.js` 的 parseMoney，零重复实现）；提交中按钮 disabled + 「提交中…」并忽略重复提交；成功时绿色状态行 `已新增：<category> <amount> <currency>（备注：<note>）`、表单清空、后台静默刷新 meta / summary / entries（不闪 loading skeleton，不整页刷新）；若新条目被当前过滤视图排除，状态行追加「（不在当前过滤视图内）」且保留用户过滤；服务端失败时状态行红字显示服务端逐字错误消息，页面既有 loading / empty / error 三态保持。

`POST /api/entries` 契约：

- 请求 body：UTF-8 JSON 对象；字段严格白名单（未知键 → 400 `POST /api/entries: unknown field(s): …`）；`category` / `currency` 必须非空 string（服务端不 trim）；`amount` 必须为非空 string 并委托 `parseMoney` 解析为 number 存储；`note` 可选 string（空串省略，不落键）。
- 存储条目键序：`{ category, amount, currency }` + 提供 note 时第四键 `note`；响应 `201` + `{"entry":{…}}\n`。
- 校验顺序（先到先判，端点头前缀 `POST /api/entries: `）：body 超 64 KiB → 413 `payload_too_large`；非法 JSON / 非普通对象；未知键；category；currency；note；amount；最后 `parseMoney`（库消息逐字，如 `parseMoney: invalid numeric format in "abc"`）。
- 写入只影响当前进程内存（见上方 Q1=1A 持久化语义），随后 `GET /api/entries` / `/api/summary` / `/api/meta` 立即可见新条目。
- 新增币种条目在缺 `--rates` 的实例上：`POST` 本身不换算、仍返回 `201`；随后的汇总刷新会走既有错误横幅（`convertCurrency: missing exchange rate …`），需要配好 rates 才能正常汇总。
- 安全边界：仍默认只绑定 `127.0.0.1:3000`；64 KiB body 上限防失控请求；无 auth / TLS / CORS（本地面板定位，不要暴露到公网）。

curl 示例（示例数据 + 汇率夹具，端口 3000）：

```bash
# 新增一条（含备注）→ 201 + {"entry":{...}}
curl -s -X POST http://127.0.0.1:3000/api/entries \
  -H 'content-type: application/json' \
  -d '{"category":"交通","amount":"45.5","currency":"CNY","note":"打车"}'

# 随后读路径立即可见
curl -s http://127.0.0.1:3000/api/meta
curl -s http://127.0.0.1:3000/api/summary

# 金额非法 → 400（parseMoney 逐字消息）
curl -s -X POST http://127.0.0.1:3000/api/entries \
  -H 'content-type: application/json' \
  -d '{"category":"交通","amount":"abc","currency":"CNY"}'
# → {"error":{"message":"parseMoney: invalid numeric format in \"abc\"","code":"bad_request"}}

# 未知字段 → 400
curl -s -X POST http://127.0.0.1:3000/api/entries \
  -H 'content-type: application/json' \
  -d '{"category":"交通","amount":"1","currency":"CNY","x":1}'
# → {"error":{"message":"POST /api/entries: unknown field(s): \"x\"","code":"bad_request"}}
```

E2E 浏览器证据（真实 chromium headless @ `127.0.0.1:3114`，B1–B7 全旅程 + curl 对照 + 变异 M1–M5）留档见 [docs/evidence/F021/README.md](docs/evidence/F021/README.md)。

### 编辑 / 删除账目（F022）

明细表每行新增「备注」与「操作」（编辑 / 删除）列，行携带 canonical index + 内容快照（`data-index` / `data-category` / `data-amount` / `data-currency` / `data-note`）；前端一律通过 `GET /api/entries?index=1` 取数，并在提交时回传读取时的 `expect` 快照。编辑 / 删除是动作不是视图状态，不写入 hash 深链。

**编辑（Q3=3A 复用表单卡片编辑模式）**：点击行内「编辑」→ 既有表单卡片切为编辑模式（标题 `编辑账目（#<id>）`，四字段预填当前值，按钮变为 [保存修改] [取消]，卡片滚动 + 聚焦类别输入框）；校验完整复用 F021 表单机器（首次提交尝试后逐键 live 校验；字段门错误前缀为 `PATCH /api/entries: `，金额非法复用 `/money.js` 的 `parseMoney` 逐字消息）；提交发 `PATCH /api/entries/:id`（body 携带四字段 + `expect` 快照）；成功后绿色状态行 `已更新：<category> <amount> <currency>[（备注：<note>）]`（若不在当前过滤视图内追加提示）+ 退出编辑模式回新增 + 静默刷新全部汇总并高亮该行；「取消」回新增模式并清错误与状态行；编辑模式下过滤 / hash 变化不退出编辑（`expect` 兜底）。

**删除（Q2=2A 页面内行内确认）**：点击行内「删除」→ 该行操作区原位切换为 [确认删除] [取消] 并加危险色确认态（全页同时至多一行处于确认态，不使用原生 `confirm()`）；「取消」或点击另一行「编辑 / 删除」→ 回常态；「确认删除」发 `DELETE /api/entries/:id`（携带 `expect` 快照）→ 绿色操作状态行 `已删除：<category> <amount> <currency>` + 静默刷新全部汇总。

**并发与陈旧视图**：`expect` 对象键 ⊆ `category/amount/currency/note`（提供即比对；`note` 缺省视为 `""`），任一不匹配 → `409` `entry changed since last read`（code=`conflict`）且状态零变化。前端收到 409 / 404 时在状态行红字显示服务端逐字消息，并自动静默刷新以对齐 index 与内容；`expect` 守卫把多标签页陈旧下标从静默写错转为显式 409（README 说明：多标签页请刷新后再操作）。

**空态文案**：数据集为空（0 条）时显示「数据集为空（0 条账目）。可通过下方表单新增，或用 --data 提供账目 CSV 后重启服务。」（删除至空集亦适用）。

`PATCH /api/entries/:id` 契约：

- 请求 body：UTF-8 JSON 对象（**必填**；缺省 / 非法 JSON → 400 `PATCH /api/entries: body must be valid JSON`）；键白名单 `{category, amount, currency, note, expect}`；**部分更新**（省略保留）；`category` / `currency` 提供时必须非空 string；`note` 提供时必须 string，**空串 = 清除备注键**；`amount` 提供时必须非空 string 并委托 `parseMoney`（库消息无前缀逐字传播）；`expect` 键门独立（`expect must be an object when provided` / `unknown field(s) in expect: …` / `expect.amount must be a number` / `expect.category|currency must be a non-empty string` / `expect.note must be a string`，均带 PATCH 前缀）。
- `:id` 必须匹配 `^\d+$`（前导零允许，`Number(id)` 取值；否则 400 `PATCH /api/entries: entry id must be a non-negative integer`）；越界 / 非安全整数 → 404 `entry not found`；id 门先于 body 校验。
- 校验顺序（先到先判）：413 超 64 KiB → id 门 → 非法 JSON → 非对象 → 未知键 → expect 键门 → category → currency → note → amount 字段门 → `parseMoney` → expect 比对（409 `entry changed since last read`）→ 原地替换字段（对象引用与 canonical index 不变，键序 `category, amount, currency[, note]`）→ `200` + `{"entry":{…}}`。

`DELETE /api/entries/:id` 契约：

- 请求 body **可选**（缺省 / 0 字节 = 无守卫）；提供时必须为 JSON 对象且键 ⊆ `{expect}`；`expect` 键门与 409 语义同 PATCH（消息前缀 `DELETE /api/entries: `）。
- `:id` 门同 PATCH（400 前缀 DELETE）；成功 `200` + `{"removed":{…}}`，`config.entries.splice(id, 1)` 后后续条目 canonical index 前移（前端每次操作后全量重取含 index）。

curl 示例（编辑 / 删除，示例数据 + 汇率夹具）：

```bash
# 读带 canonical index 的条目
curl -s 'http://127.0.0.1:3000/api/entries?index=1'

# 编辑条目 0（部分更新 + expect 快照守卫）
curl -s -X PATCH http://127.0.0.1:3000/api/entries/0 \
  -H 'content-type: application/json' \
  -d '{"amount":"45.5","note":"午餐","expect":{"category":"餐饮","amount":35.5,"currency":"CNY","note":""}}'
# → {"entry":{"category":"餐饮","amount":45.5,"currency":"CNY","note":"午餐"}}

# 陈旧快照 → 409 conflict（状态零变化）
curl -s -X PATCH http://127.0.0.1:3000/api/entries/0 \
  -H 'content-type: application/json' \
  -d '{"amount":"50","expect":{"amount":35.5}}'
# → {"error":{"message":"entry changed since last read","code":"conflict"}}

# 删除条目 0（携带 expect 快照）
curl -s -X DELETE http://127.0.0.1:3000/api/entries/0 \
  -H 'content-type: application/json' \
  -d '{"expect":{"category":"餐饮","amount":45.5,"currency":"CNY","note":"午餐"}}'
# → {"removed":{"category":"餐饮","amount":45.5,"currency":"CNY","note":"午餐"}}
```

E2E 浏览器证据（真实 chromium headless @ `127.0.0.1:3115`，B1–B13 全旅程 + 双浏览器陈旧守卫 + 409/404 恢复路径 + 窄屏 + curl 对照 + 变异 M1–M8）留档见 [docs/evidence/F022/impl/README.md](docs/evidence/F022/impl/README.md)。

### 手动 smoke 步骤

```bash
# 终端 1：启动（示例数据 + 汇率）
npm run web -- --rates examples/web-sample-rates.json

# 终端 2：对照 API
curl -s http://127.0.0.1:3000/api/meta
curl -s http://127.0.0.1:3000/api/summary
curl -s 'http://127.0.0.1:3000/api/entries?category=%E9%A4%90%E9%A5%AE&sort=desc'

# 新增账目并核对实时刷新（内存写入，重启即失）
curl -s -X POST http://127.0.0.1:3000/api/entries \
  -H 'content-type: application/json' \
  -d '{"category":"交通","amount":"45.5","currency":"CNY","note":"打车"}'
curl -s http://127.0.0.1:3000/api/summary

# 编辑 / 删除账目（canonical index 寻址 + expect 守卫）
curl -s 'http://127.0.0.1:3000/api/entries?index=1'
curl -s -X PATCH http://127.0.0.1:3000/api/entries/0 \
  -H 'content-type: application/json' \
  -d '{"amount":"45.5","note":"午餐","expect":{"category":"餐饮","amount":35.5,"currency":"CNY","note":""}}'
curl -s -X DELETE http://127.0.0.1:3000/api/entries/0 \
  -H 'content-type: application/json' \
  -d '{"expect":{"category":"餐饮","amount":45.5,"currency":"CNY","note":"午餐"}}'
curl -s http://127.0.0.1:3000/api/meta
```

浏览器打开 `http://127.0.0.1:3000/`（正常总览）；hash 深链直达各态：`#category=餐饮`（类别过滤；空态示例 `#category=不存在`）、`#sort=desc`（金额降序，切 asc 对比行序翻转）。新增账目：在「新增账目」卡片填写 类别/金额/币种/备注 → 提交，观察绿色状态行、表单清空、汇总与明细实时刷新；输入金额 `abc` 可看到金额字段内联错误（数据不变）。编辑 / 删除：点击明细行「编辑」进入卡片编辑模式（预填、保存修改 / 取消），点击「删除」进入行内 [确认删除] [取消] 确认态；保存 / 确认删除后汇总与明细静默刷新、相关行高亮，删除至空集显示含「可通过下方表单新增」的空态文案。缺汇率错态：`npm run web -- --port 3000`（不带 `--rates`）→ 错误横幅 + Retry；空数据态：`node scripts/ledger-web.mjs --data <空 CSV> --port 3000` → 「数据集为空（0 条账目）」。

E2E 浏览器证据：F020 只读面板（真实 chromium headless @ `127.0.0.1:3113`，正常 / 缺汇率 / 空数据三夹具，截图 + URL / 操作 / 结果 + `e2e-results.json`）留档见 [docs/evidence/F020/README.md](docs/evidence/F020/README.md)；F021 新增账目（@ `127.0.0.1:3114`，B1–B7 + curl 对照 + 变异 M1–M5）见 [docs/evidence/F021/README.md](docs/evidence/F021/README.md)；F022 编辑 / 删除账目（@ `127.0.0.1:3115`，B1–B13 + 双上下文陈旧守卫 + 409/404 恢复路径 + 窄屏 + curl 对照 + 变异 M1–M8）见 [docs/evidence/F022/impl/README.md](docs/evidence/F022/impl/README.md)。

## 目录结构

```
.
├── src/                  # 源码（index.js sum 演示；percent.js formatPercent；percent-parse.js parsePercent；money.js parseMoney；money-format.js formatMoney；currency.js convertCurrency；csv.js parseCsvLine；ledger.js summarize；ledger-csv.js parseLedgerCsv/summarizeLedgerCsv；ledger-report.js renderLedgerReport；ledger-filter.js filterLedger；ledger-currency.js parseLedgerCurrencyCsv/summarizeLedgerCurrency/renderLedgerCurrencyReport/sortLedgerCurrency；ledger-web.js createLedgerWebServer/handle）
├── public/               # Web 面板静态前端（index.html / app.js / styles.css；零构建零外部资产；app.js 经 /money.js 复用 src/money.js parseMoney）
├── examples/             # Web 面板内置示例数据（web-sample-ledger.csv / web-sample-rates.json）
├── test/                 # node:test 测试
├── scripts/
│   ├── check.mjs         # 语法门脚本
│   ├── build.mjs         # 包完整性验证脚本
│   ├── ledger-cli.mjs    # 财务汇总 CLI（F007）
│   ├── ledger-report.mjs # 账目报表 CLI（F012）
│   ├── ledger-currency-report.mjs # 多币种账目报表 CLI（F018/F019）
│   └── ledger-web.mjs    # 账目汇总 Web 面板 CLI（F020/F021）
├── docs/                 # 项目文档（features / guides / plans / lessons / sop）
├── BACKLOG.md            # 项目 feature 索引
├── AGENTS.md             # 项目治理与开发约束
└── superagentteam.project.yaml  # SuperAgentTeam project profile
```

## 治理

- 项目治理与开发约束见 [AGENTS.md](AGENTS.md)
- feature 索引见 [BACKLOG.md](BACKLOG.md)，feature 规格见 [docs/features/](docs/features/)

## 范围说明

骨架不代表业务方向：`src/index.js` 的 `sum` 仅为测试对象。CI、lint、TypeScript、npm 依赖、monorepo 与业务逻辑均不在 F001 范围内，引入需新开 feature 走完整流程。
