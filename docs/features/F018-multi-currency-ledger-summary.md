---
feature_ids: [F018]
related_features: [F007, F008, F010, F012, F014, F015]
topics: [ledger, currency, multi-currency, summary, report, cli]
doc_kind: spec
status: done
---

# F018: 多币种账目汇总 summarizeLedgerCurrency + renderLedgerCurrencyReport + parseLedgerCurrencyCsv

> **原始诉求（operator kickoff seq 3，方向）**：现实中同一份账目会混着不同币种。请设计并实现
> 「多币种账目汇总」——账目条目可带币种，汇总/报表能按一个基础币种（base）给出总额与按币种明细。
> 约定面：零依赖、`node:test`、CLI 脚本、README、BACKLOG 行、本 doc。
> 数据形状（汇率来源）、缺失/非法行为、精度舍入、旧 API 兼容、CLI 是否新增由 architect 设计钉定。
>
> **design_gate 开放问题已拍板（operator seq 5：**1A 2A 3A 4A 5A 全部采纳推荐选项**，补充确认：
> ① 旧 API 零改动保持，既有 386 测试全绿是 merge 硬条件；② CLI 按 F007/F012 先例在
> README/使用指南给示例）。Q1–Q5 决议已回写契约（无「待拍板」残留）；本 doc 即设计真相。
> impl fresh 实测后如有出入按 errata 修正（F015 先例）。

## Why

金融工具面已有「解析（parseMoney/parseLedgerCsv）→ 聚合（summarize）→ 报表
（renderLedgerReport）→ 换算（convertCurrency）→ 过滤（filterLedger）」，但账目条目只有
`{category, amount}`：混币种账目直接 summarize 会把 USD 与 CNY 金额静默相加——这正是项目
「非法输入不得静默返回错误数值」底线要防的错。本 feature 把币种提为一等维度：**带币种条目 →
按 base 币种折算汇总 + 按币种明细**，折算严格委托 F014 `convertCurrency`（缺失汇率必须报错，
不静默），聚合保持 F007 的输入序确定性。

## What

- `src/ledger-currency.js`（新增，单模块三导出，零依赖）：
  - `parseLedgerCurrencyCsv(text)` → `[{ category, amount, currency }]`（3 列 CSV，复用
    parseCsvLine + parseMoney 委托）；
  - `summarizeLedgerCurrency(entries, options)` → `{ byCategory, total, byCurrency }`
    （byCategory/total 为 base 币种口径；byCurrency 为按币种明细 `{ amount, baseAmount }`）；
  - `renderLedgerCurrencyReport(entries, options)` → 报表字符串（字节钉定）。
- `scripts/ledger-currency-report.mjs`（新增 CLI，Q4 = 4A）：CSV + base + 可选 rates.json → 报表。
- `test/ledger-currency.test.js`（新增）：钉定向量逐字 + count-lock + CLI spawnSync 真进程冒烟。
- `README.md`：multi-currency 模块段（示例 node 直跑核验）+ `scripts/` CLI 段 + 目录结构行更新
  （F012 先例）。
- `docs/guides/percent-and-money.md`：多币种汇总/CLI 使用小节 + 顶部覆盖原语列表更新
  （operator seq 5 补充确认；F007/F012/F016 先例）。
- 本 doc + `BACKLOG.md` F018 行。
- **范围外（non-goals，显式钉定）**：不改任何既有模块/函数（parseLedgerCsv 保持严格 2 列、
  summarize/renderLedgerReport/convertCurrency/filterLedger 行为逐字节不变）；币种 ISO 校验
  （币种 = 非空 string，大小写敏感，F014 D7 同语义）；每币种符号表（formatMoney ¥ 硬编码限制
  记入 Risks，本 feature 不改 formatMoney）；汇率获取/缓存/历史汇率；报表 shares 占比列；
  CRLF 支持；网络/文件 IO（CLI 读文件除外）。

## 契约钉定（D1–D12，design_gate 定稿 @ 69bce2c；Q1–Q5 决议已回写，无「待拍板」残留）

### summarizeLedgerCurrency(entries, options)

- **D1 API 形状**：`summarizeLedgerCurrency(entries, options)`；`options = { base, rates? }`；
  返回 `{ byCategory, total, byCurrency }`：`byCategory` = 分类 → base 口径小计（F007 键序与
  污染安全同构）；`total` = base 口径总计；`byCurrency` = 币种 → `{ amount: 原币小计,
  baseAmount: base 口径小计 }`（Q5 = 5A operator 拍板）。
- **D2 校验顺序（7 步钉定，impl 附顺序守卫向量）**：
  1. `summarize(entries)` 委托校验（category/amount，逐字继承 F007 错误与 1-based 索引，
     首错即抛）——与 F012/F015「①先委托」一致；
  2. options 对象门：`null` / 非 object → TypeError MT1（F012 MT1 同型，数组合法）；
  3. 未知键门：允许键 = `{ base, rates }`，多余键 → RangeError MT2（F015 MT2 同型，按
     Object.keys 插入序列出全部；**严格拒绝**而非静默忽略——防 `ratse` 类拼写静默错值，
     F015 先例；F012/F008 的宽松先例为有意分歧，记入本条）；
  4. base 类型门：非 string（含缺省 undefined）→ TypeError MT3；
  5. base 空串门：`""` → RangeError MT4；
  6. rates 门：undefined → 按 `{}` 处理（缺失汇率走第 7 步委托报错）；已定义但 null/非
     object → TypeError MT5；
  7. 逐条 currency 门（首个非法索引即抛）：`undefined`/键缺失 → 视为 base（Q1 = 1A
     operator 拍板）；非 string（含 null）→ TypeError MT6；`""` → RangeError MT7。
- **D3 转换委托（复用不重写）**：每条 `convertCurrency(amount, { from: currency ?? base,
  to: base, rates })` 逐字委托：`currency === base` 命中 F014 恒等短路（不查 rates）；缺失
  汇率 → F014 MT7 RangeError 逐字传播；rate 非法 → F014 MT8 TypeError 逐字传播；乘积超
  MAX_SAFE_INTEGER → F014 MT9 逐字。**同 entry 内校验序 = category → amount → currency**
  （步骤 1 先行所致）；**跨 entry 序 = 全数组 category/amount（步骤1）先于 currency 门**
  （顺序守卫向量钉定）。
- **D4 聚合（精度，Q3 = 3A operator 拍板）**：不舍入——转换取 convertCurrency 原始 IEEE 乘积
  （F014 D8），累加按输入序（F007 浮点确定性语义，无结合律重排）；展示层舍入仅发生在
  formatMoney digits（renderer）。负数金额合法（parseMoney 括号负/-号）；`-0` 按 IEEE 传播，
  测试用 `Object.is` 断言。
- **D5 键序**：`byCategory` 与 `byCurrency` 键序 = Map 累加后取键 UTF-16 排序 +
  `Object.fromEntries`（F007 同构；整数样键按 JS 枚举规则前置，`"__proto__"` 等 via
  parse 路径的 currency 成为 own 键，污染安全向量钉定）。
- **D6 空输入**：`[]` → `{ byCategory: {}, total: 0, byCurrency: {} }`（base/rates 门仍先行
  生效——空 entries 不豁免 options 校验）。

### parseLedgerCurrencyCsv(text)

- **D7 3 列严格**：每行恰好 `category,amount,currency`；列数 ≠ 3 → RangeError（1-based
  原文行号，空行占行——F010 D3 同构）。行内序：列数 → category 空串门 → currency 空串门 →
  parseMoney 委托（currency 门先于 parseMoney，守卫向量 `a,"",`（errata 1 判别输入）→ currency MT 而非
  parseMoney 错）。currency 不 trim、大小写敏感、`""` 拒绝（F010 D4 / F014 D7 同语义）。
- **D8 委托传播**：parseCsvLine / parseMoney 错误逐字传播不包装行号（F010 D5/D6 同构）。
- **D9 输出形状**：每行精确 `{ category, amount, currency }` 无额外键；`""`/仅空行 → `[]`。
  2 列旧 CSV 不被本函数接受（组合路径：`summarizeLedgerCurrency(parseLedgerCsv(text),
  { base })`，Q1 推荐 1A 使其成立）。

### renderLedgerCurrencyReport(entries, options = {})

- **D10 委托与 options**：`summarizeLedgerCurrency` 委托（错误逐字，前缀
  `summarizeLedgerCurrency:`）；options = `{ base, rates?, symbol?, digits? }`，未知键门
  同 D2-3（允许键 = `{ base, rates, symbol, digits }`）。
- **D11 输出格式（字节钉定）**：
  ```
  Ledger Currency Report\n
    <category>: ¥<base 口径金额>\n        （每分类一行；moneyOptions 透传）
  Total: 缩进同分类行
    Total: ¥<total>\n                      （永不在 Total 行附占比；F012 同构）
  By Currency\n                            （恒存在，空 entries 也输出）
    <CUR>: <原币金额, symbol 恒关闭> (¥<base 口径>)\n   （每币种一行，键序 = byCurrency）
  ```
  原币金额**固定 `symbol:false`**（币种码已在行首标注，且 formatMoney ¥ 与非 CNY 币种
  并列会误导）；括号内 base 口径金额走 moneyOptions 透传（`symbol===false` 关闭 ¥；
  `digits` 0–6 透传，默认 2；非法 digits 由 formatMoney RangeError 逐字触发——空 entries 时
  由 Total 行触发，F012 D1 同构）。shares 占比不在本报表（non-goal）。

### CLI（scripts/ledger-currency-report.mjs，Q4 = 4A operator 拍板）

- **D12 契约**：`node scripts/ledger-currency-report.mjs <file.csv> <base> [rates.json]`。
  参数 ≠2 且 ≠3 → usage 单行 stderr + exit 2；CSV 读失败 → `cannot read file` + exit 1；
  rates 读失败 → `cannot read rates` + exit 1；rates JSON 非法 → `invalid rates JSON` +
  exit 1；parse/summarize/render 错误 → `ledger-currency-report: <err.message>`（委托消息
  逐字内嵌）+ exit 1；成功 → stdout 报表逐字节 + exit 0。**无 stdin 模式**（与 F012 有意
  分歧：两个必选位置参数使 stdin 归属含混，钉定记入）。rates.json 顶层 JSON 即 rates map
  （`{"USD":{"CNY":7.0}}`），逐字传 options.rates。

## 消息钉定表（逐字；`${i}` = 1-based？否——沿用 summarize 0-based `entries[${i}]` 先例；`${n}` = 1-based 原文行号）

| ID | 消息模板（逐字） | 类型 |
|---|---|---|
| SLC-MT1 | `summarizeLedgerCurrency: options must be an object (if provided), got ${options === null ? 'null' : typeof options}` | TypeError |
| SLC-MT2 | `summarizeLedgerCurrency: unknown option key(s): ${keys.map(JSON.stringify).join(', ')}` | RangeError |
| SLC-MT3 | `summarizeLedgerCurrency: options.base must be a string` | TypeError |
| SLC-MT4 | `summarizeLedgerCurrency: options.base must be a non-empty string` | RangeError |
| SLC-MT5 | `summarizeLedgerCurrency: options.rates must be an object` | TypeError |
| SLC-MT6 | `summarizeLedgerCurrency: entries[${i}].currency must be a string (got ${String(currency)})` | TypeError |
| SLC-MT7 | `summarizeLedgerCurrency: entries[${i}].currency must be a non-empty string` | RangeError |
| PLC-MT1 | `parseLedgerCurrencyCsv: text must be a string, got ${String(text)}` | TypeError |
| PLC-MT2 | `parseLedgerCurrencyCsv: line ${n} expects exactly 3 columns (category,amount,currency), got ${fields.length}` | RangeError |
| PLC-MT3 | `parseLedgerCurrencyCsv: line ${n} category must be a non-empty string` | RangeError |
| PLC-MT4 | `parseLedgerCurrencyCsv: line ${n} currency must be a non-empty string` | RangeError |
| 委托 | summarize / convertCurrency / parseCsvLine / parseMoney / formatMoney 各自消息**逐字**传播 | 原类型 |

## 向量表（kickoff 拟定；impl fresh 实测后如出入按 errata 修正并同步计数）

记号：`R = { USD: { CNY: 7.0, EUR: 0.9 } }`；`MAX = 9007199254740991`。

### summarizeLedgerCurrency 接受 A1–A14

| # | 输入 | 期望 |
|---|---|---|
| A1 | `[], {base:'CNY'}` | `{byCategory:{}, total:0, byCurrency:{}}` |
| A2 | `[{a,100,CNY}], {base:'CNY'}` | byCategory `{a:100}`；total `100`；byCurrency `{CNY:{amount:100, baseAmount:100}}`（恒等短路） |
| A3 | `[{a,100,USD}], {base:'CNY', rates:R}` | byCategory `{a:700}`；total `700`；byCurrency `{USD:{amount:100, baseAmount:700}}` |
| A4 | `[{a,100},{a,7,CNY}], {base:'CNY'}` | 无 currency 视为 base：byCurrency `{CNY:{amount:107, baseAmount:107}}`（Q1 1A 判别） |
| A5 | 混合 `[{a,1,USD},{b,2,CNY},{a,3,USD}]`, base CNY | byCategory `{a:28,b:2}`（acceptance fresh 实测修正，errata 8）；byCurrency `{CNY:{amount:2,baseAmount:2}, USD:{amount:4,baseAmount:28}}` |
| A6 | 浮点确定性 `[{a,0.1,USD},{a,0.2,USD}]` ×7.0 | byCurrency.USD.baseAmount 为输入序 IEEE 累加字面值（fresh 实测钉定，不用 2.1 假设值） |
| A7 | 负数 `[{a,-5,USD}], ×7.0` | baseAmount `-35`（负数合法；F014 负侧乘积不在乘积门，A14 语义继承） |
| A8 | `-0` 恒等 `[{a,-0,CNY}], base CNY` | byCurrency.CNY.amount `Object.is(-0)`；baseAmount `Object.is(-0)` |
| A9 | 键序 `[{b,1,USD},{a,1,USD},{__proto__ 作为 currency? → 用 'A' 与 'a' 判别 UTF-16}]` | byCategory/byCurrency 键序 UTF-16（'A' < 'a'） |
| A10 | 污染安全 `[{a,1,'__proto__'}], base CNY ×1` | byCurrency 有 own 键 `'__proto__'`（Object.hasOwn），无原型破坏 |
| A11 | 整数样 currency `'123'` 与 `'USD'` | byCurrency 键序：`'123'` 整数样前置（JS 枚举规则，F012 D3 同构） |
| A12 | rates 缺省 + 全部条目为 base/无 currency | 正常返回（rates 门 D2-6 undefined→`{}`，恒等短路不查表） |
| A13 | rates 缺省 + 外币条目 | RangeError = F014 MT7 逐字（`missing exchange rate "USD" -> "CNY"`） |
| A14 | 恰 MAX 乘积 `[{a,MAX/7.0? — 改用恒等: [{a,MAX,CNY}] base CNY}]` | 接受（恒等不查表不触乘积门；换算路径乘积门由 F014 向量覆盖，此处不重复） |

### summarizeLedgerCurrency 拒绝（TypeError T1–T8 / RangeError R1–R6）

| # | 输入 | 期望 |
|---|---|---|
| T1 | entries 非数组 `'x'` | TypeError = `summarize: entries must be an array, got string`（逐字委托） |
| T2 | entry 非 object | TypeError = summarize MT 逐字（`entries[0] must be a non-null object (not array)`） |
| T3 | `{category:'', amount:1}` | TypeError = summarize category MT 逐字（委托先于 options 门——顺序守卫 T8） |
| T4 | `{a:1, currency:'USD'}`（amount 缺） | TypeError = summarize amount MT 逐字 |
| T5 | options `null` | TypeError = SLC-MT1（`got null`） |
| T6 | options `'x'` | TypeError = SLC-MT1（`got string`） |
| T7 | base `123` / undefined | TypeError = SLC-MT3 |
| T8 | rates `'x'` / `[]`? | TypeError = SLC-MT5（`[]` 是 object → 合法进 D2-6，缺汇率走 MT7 委托；`'x'`/`null` 命中） |
| T9 | currency `123` / `null` | TypeError = SLC-MT6（含 `entries[0]` 索引） |
| T10 | rate 非有限 `R={USD:{CNY:'x'}}` | TypeError = F014 MT8 逐字 |
| R1 | base `''` | RangeError = SLC-MT4 |
| R2 | 未知键 `{base:'CNY', ratse:{}}` | RangeError = SLC-MT2（`"ratse"`） |
| R3 | 多未知键按插入序列出 | RangeError = SLC-MT2（`"z", "a"` 插入序） |
| R4 | currency `''` | RangeError = SLC-MT7 |
| R5 | 缺失汇率（rates 有 USD 无该列 / 无 USD 行 / own-key 继承键） | RangeError = F014 MT7 逐字（三形态各一向量；继承键 `Object.create({USD:{CNY:7}})` 判别） |
| R6 | 乘积超界 `[{a:MAX, USD}] ×7.0` | RangeError = F014 MT9 逐字 |
| 顺序守卫 | T-order：`[{category:''}]` + `{}`（base 缺） | 先 summarize category TypeError（步骤1 先于步骤4） |
| 顺序守卫 | R-order：`[{a,1,''}]` + `{ratse:1}` base CNY | 先 SLC-MT2 未知键（步骤3 先于步骤7） |
| 顺序守卫 | 跨条目：`[{a,1,123},{category:'',1}]` | 先 entries[1] summarize category 错（步骤1 全数组先于步骤7 currency） |

### parseLedgerCurrencyCsv 接受 PA1–PA8 / 拒绝 PT1–PT2 + PR1–PR7

| # | 输入 | 期望 |
|---|---|---|
| PA1 | `"a,1,CNY"` | `[{category:'a', amount:1, currency:'CNY'}]` |
| PA2 | `"a,1,CNY\nb,2,USD\na,3,CNY"` | 3 条，形状精确 |
| PA3 | `"a,1,CNY\n"` | 1 条（尾空段跳过，F010 A3 同构） |
| PA4 | `"\"a,b\",1,CNY"` | category `'a,b'`（parseCsvLine 复用） |
| PA5 | `"x,\"¥1,234.50\",CNY"` | amount `1234.5`（parseMoney 复用） |
| PA6 | `"x,(2),USD"` | amount `-2`（括号负数） |
| PA7 | `" a ,1, USD "` | category `' a '`、currency `' USD '` 均保真不 trim |
| PA8 | `""` / `"\n\n"` | `[]` |
| PT1 | `123` / `null` / `undefined` | TypeError = PLC-MT1（got 渲染） |
| PT2 | 委托错误 `"a,\"1,2\"` 未闭合引号 | parseCsvLine 消息逐字 |
| PR1 | `"a,1"` | RangeError = PLC-MT2（line 1, got 2） |
| PR2 | `"a,1,CNY,extra"` | RangeError = PLC-MT2（line 1, got 4） |
| PR3 | `"a,1,CNY\nb,2"` | RangeError = PLC-MT2（**line 2**, got 2） |
| PR4 | `",1,CNY"` | RangeError = PLC-MT3（line 1） |
| PR5 | `"a,1,"` | RangeError = PLC-MT4（line 1；引号空 currency `"a,1,\"\""` 同） |
| PR6 | `"a,\"\",USD"` | RangeError = PLC-MT4（**currency 门先于 parseMoney** 判别） |
| PR7 | `"a,x,notaamount"` | parseMoney TypeError 逐字（`parseMoney: ...` 无行号包装） |

### renderLedgerCurrencyReport 接受 RA1–RA6 / 拒绝 RT1–RT2 + RR1–RR2

| # | 输入 | 期望（逐字节） |
|---|---|---|
| RA1 | A5 输入, 默认 options | 5 行字节钉定（2 分类 + Total + By Currency + 2 币种行；fresh 实测） |
| RA2 | `[], {base:'CNY'}` | `Ledger Currency Report\n  Total: ¥0.00\nBy Currency\n`（3 行） |
| RA3 | `symbol:false` | ¥ 全部消失（含币种行括号内） |
| RA4 | `digits:0` | 无小数（`¥700` / `100`），Total 行先触发校验合法 |
| RA5 | A4 输入（无 currency 视为 base） | 币种行仅 `CNY: 107 (¥107.00)` 形态（fresh 实测） |
| RA6 | shares 不存在 | 任何输入不含 `%`（守卫） |
| RT1 | options `null` | TypeError = SLC-MT1 委托逐字（前缀 `summarizeLedgerCurrency:`） |
| RT2 | `digits:'x'` | RangeError = formatMoney digits MT 逐字（委托消息，无 re-prefix） |
| RR1 | 未知键 `{base:'CNY', shares:true}` | RangeError = SLC-MT2（`"shares"`——显式非目标键被拒） |
| RR2 | 空 entries + `digits:'x'` | 同 RT2（Total 行触发校验，F012 同构） |

### CLI 冒烟 C1–C9（spawnSync 真进程 = 真实入口 E2E）

| # | 场景 | 期望 |
|---|---|---|
| C1 | 0/1/4 参数 | usage 单行 stderr + exit 2（三种参数数各一向量） |
| C2 | CSV 文件不存在 | `cannot read file` + exit 1 |
| C3 | rates 文件不存在 | `cannot read rates` + exit 1 |
| C4 | rates.json 非法 JSON | `invalid rates JSON: ...` + exit 1 |
| C5 | 快乐路径：混币种 CSV + rates.json | stdout 报表逐字节 = RA1 同构 + exit 0 |
| C6 | 无 rates.json、CSV 全 base/无 currency | 成功（恒等路径不查表） |
| C7 | CSV 含外币但无 rates.json | exit 1，stderr 含 F014 MT7 逐字（委托内嵌） |
| C8 | CSV 空字符串文件 | 最小报表（RA2 同构）exit 0 |
| C9 | CSV 非法（空 currency） | exit 1，stderr 含 PLC-MT4 逐字（`ledger-currency-report: ` 前缀内嵌） |

**count-lock（impl 钉定）**：向量总数 = A14 + T10 + R6 + 顺序守卫 3 + PA8 + PT2 + PR7 +
RA6 + RT2 + RR2 + C9 = **69**（拟定；分布 impl 时四处一致断言：doc / test header / describe
标题 / count-lock it，F004 P2#1 / F007 教训）。

## 旧 API 兼容（operator 点名设计项，钉定）

- **零改动**：`summarize` / `parseLedgerCsv` / `summarizeLedgerCsv` / `renderLedgerReport` /
  `convertCurrency` / `filterLedger` / `formatMoney` 一行不改；全量既有 386 测试保持绿是
  merge 硬条件之一。
- **加法兼容**：新能力全部走新函数 + 新模块；旧调用方无感知。旧 `{category, amount}` 数据
  （含 parseLedgerCsv 输出）可直接进新汇总（Q1 1A：缺 currency 视为 base）。
- **报表双入口**：旧报表 `renderLedgerReport` 保持原样；多币种报表走新函数，不共用输出格式。

## 测试设计（层级 / 真实入口 / 数据环境 / 失败判据 / AC 映射）

- **层级 1 unit（node:test）**：summarize/parse/render 三组钉定向量逐字断言
  （消息 `assert.throws(fn, (e) => e.constructor === X && e.message === '...')`；`-0` 用
  `Object.is`）；count-lock 四处一致。
- **层级 2 CLI E2E（spawnSync 真进程）**：`scripts/ledger-currency-report.mjs` 即真实入口；
  C1–C9 覆盖 exit 0/1/2 与 stderr 逐字。临时文件 `mkdtempSync(join(tmpdir(),
  'ledger-currency-'))` + `after` 清理（F012 ledger-report.test.js 同构）；cliPath 用
  `import.meta.url` 锚定不依赖 cwd。无前端面；API 层 E2E = CLI 真进程 + npm test 全量回归。
- **数据与环境**：Node >= 20 内置模块（node:test/fs/os/child_process）；零网络零依赖；
  不触碰生产数据（本 repo 无持久化存储）。
- **失败判据（RED 判定）**：任一向量消息/类型/字面值不符；count-lock 漂移；顺序守卫未按
  D2 序抛错；既有 386 测试任一转红。GREEN = `npm test` 全绿 + `npm run check` 全绿 +
  `npm run build` OK。
- **AC 覆盖映射**：AC-1←A3/A5；AC-2←A2/A5/RA1；AC-3←A4/RA5；AC-4←A13/R5/C7；AC-5←T9/R4/
  PR5；AC-6←T5–T8/R1–R3/RR1；AC-7←A6/A7/A8；AC-8←RA1–RA6/C5/C8；AC-9←PA1–PA8/PR1–PR7；
  AC-10←C1–C9；AC-11←全量回归 386 + 零改动声明；AC-12←README/guide 示例 fresh 直跑核验
  （quality_gate 层验证，不进 count-lock）。
- **变异计划（M1–M10，impl 实测红→修复后绿）**：M1 去未知键门→R2/R3/RR1 红；M2 currency
  门改 trim→PA7 红；M3 转换不走委托（手写乘法）→A13/R5/T10 红（缺 F014 门）；M4 聚合
  reorder/重排序键→A5/A6/A9 红；M5 缺 currency 抛错（Q1 决议反例）→A4 红；M6 rates
  undefined 传 undefined（非 `{}`）→A12 红（恒等不豁免时 F014 MT6 提前触发）；M7 原币行带
  ¥ →RA1/RA3 字节红；M8 行内序 currency 门后置→PR6 红；M9 CLI 参数门放宽→C1 红；M10
  -0 处理用 `===` 断言逃逸→A8 红（断言强度变异）。

## Acceptance Criteria

- [x] AC-1: 混币种 entries + rates 汇总：`byCategory`/`total` 为 base 口径（换算正确）
  —— A3/A5/A6/A7 逐字；M3（手写乘法）/ M4b（聚合原币）转红。
- [x] AC-2: `byCurrency` 给出每币种 `{amount, baseAmount}`（含 base 币种自身）
  —— A2/A5/A11；RA1/RA5 币种行字节。
- [x] AC-3: 无 currency 条目视为 base（与 parseLedgerCsv 输出组合可用）（Q1 = 1A）
  —— A4/A12/RA5 + 补充守卫（`{category:'food',amount:10}` → CNY 条目）；M5 转红。
- [x] AC-4: 缺失/非法汇率 → RangeError/TypeError 逐字委托，无静默错值
  —— A13/T10/R5/R6 + C7；M3/M6 转红。
- [x] AC-5: 非法 currency（非 string/空串）→ 钉定 TypeError/RangeError 消息
  —— T9（SLC-MT6）/ R4（SLC-MT7）/ PR4–PR6（PLC-MT3/MT4）。
- [x] AC-6: options 门（对象/未知键/base/rates）按 D2 序钉定
  —— T5–T8/R1–R3/RR1 + OG1–OG3 顺序守卫；M1 转红。
- [x] AC-7: 聚合无舍入（IEEE + 输入序）；负数与 -0 语义钉定（Q3 = 3A）
  —— A6（fresh 2.1 vs 2.1000000000000005）/A7/A8（Object.is）；M10 转红。
- [x] AC-8: 报表字节钉定（含空输入最小报表；原币行无 ¥）
  —— RA1–RA6/RT1–RT2/RR1–RR2 + C5/C6/C8；M7 转红。
- [x] AC-9: parseLedgerCurrencyCsv 3 列严格 + 委托逐字 + 行号语义
  —— PA1–PA8/PT1–PT2/PR1–PR7；M2（trim）/ M8（currency 门后置）转红。
- [x] AC-10: CLI 真实入口 C1–C9（exit 0/1/2 + stderr 逐字）（Q4 = 4A）
  —— `scripts/ledger-currency-report.mjs` spawnSync 真进程 9 向量；M9 转红。
- [x] AC-11: 旧 API 零改动；既有 386 测试全绿（operator seq 5 确认为 merge 硬条件）
  —— `git diff 8847894 -- src/ledger.js src/ledger-csv.js src/ledger-report.js src/currency.js src/ledger-filter.js src/money-format.js` 为空；`npm test` 461/461 全绿（386 旧 + 75 新）。
- [x] AC-12: README（模块段 + scripts 段）与使用指南多币种小节有可核验示例（operator seq 5
  补充确认；示例 node 直跑或 CLI 真跑输出与钉定契约一致）
  —— README + `docs/guides/percent-and-money.md` 新增多币种小节与顶部覆盖列表；示例经 node 直跑与 CLI 真跑逐字核验。

## 开放问题处置（design_gate 已过——operator seq 5 拍板 **1A 2A 3A 4A 5A 全部采纳推荐选项**）

- **Q1 = 1A**：缺 currency 视为 base（旧数据零迁移，可与 parseLedgerCsv 直接组合；base 由
  调用方显式传入，非静默默认）。
- **Q2 = 2A**：汇率由调用方传入 rates（F014 嵌套 map 形状；零依赖、确定性、可测）。
- **Q3 = 3A**：聚合不舍入（IEEE 原始乘积 + 输入序累加；展示层 formatMoney digits 舍入）。
- **Q4 = 4A**：新增 CLI `ledger-currency-report.mjs`（3 列 CSV + base + 可选 rates.json；
  按 F007/F012 先例在 README/使用指南给示例——operator seq 5 补充确认）。
- **Q5 = 5A**：`byCurrency: { <CUR>: { amount: 原币小计, baseAmount: base 口径小计 } }`。
- **补充确认（operator seq 5）**：旧 API 零改动保持，既有 386 测试全绿是 merge 硬条件。

## Risks

- **R1 静默错值回归**：混币种若被旧 summarize 静默相加即事故；本 feature 用新函数 +
  币种门 + 委托 F014 严格报错堵住；A13/R5/C7 为守卫向量。
- **R2 formatMoney ¥ 硬编码**：base ≠ CNY 时报表 ¥ 符号具误导性；D11 以「原币行固定无符号
  + 币种码标注」缓解，彻底解决（每币种符号表）显式 non-goal，记入 F008 域后续 feature。
- **R3 浮点字面值钉定**：A6 类 IEEE 累加字面值必须 fresh 实测，不得手写假设值（F010 S3
  先例 `0.30000000000000004` 即实测所得）。
- **R4 消息前缀二分**：委托错误逐字不 re-prefix（summarize/convertCurrency/formatMoney），
  自产错误带 `summarizeLedgerCurrency:` / `parseLedgerCurrencyCsv:` 前缀；CLI 再统一加
  `ledger-currency-report: ` 前缀内嵌——三层前缀规则在 C7/C9 向量钉定。
- **R5 整数样键/污染键**：currency `'123'`、`'__proto__'` 合法串走 Map + fromEntries
  （F007 同构）即可安全；向量 A10/A11 守卫。

## 实施记录（impl / quality_gate）

- **工位**：worktree `/home/ming/agent/SuperFinaceTeam-f018`，分支 `feature/F018-multi-currency-summary`，base main `8847894`，spec `69bce2c` + impl errata（本 doc）。
- **TDD RED**：先落 `test/ledger-currency.test.js`（69 向量 + 补充守卫 + count-lock 四处一致）→ `node --test` 新文件因 `src/ledger-currency.js` 不存在失败（既有 386 仍绿）。
- **GREEN**：`npm test` 461/461 全绿（cwd `/home/ming/agent/SuperFinaceTeam-f018`）；`npm run check` OK（全仓 JS 语法门）；`npm run build` OK。
- **变异实测（M1–M10 全部转红）**：M1 去未知键门 → R2/R3/RR1/OG2；M2 parse currency trim → PA7；M3 手写乘法替代委托 → A13/R5/T10/C7；M4 键序反转 → A9/RA1/RA3/C5/C6；M4b 聚合用原币 → A5/A6/RA1/RA3/C5；M5 缺 currency 抛错 → A4/A12/RA5；M6 rates undefined 不兜底 → A13/C7；M7 原币行带 ¥ → RA1/RA3/RA4/RA5/C5/C6；M8 currency 门后置 → PR6；M9 CLI 参数门放宽 → C1；M10 -0 归一化 0+首值 → A8（Object.is）。
- **旧 API 零改动**：`git diff 8847894 -- src/ledger.js src/ledger-csv.js src/ledger-report.js src/currency.js src/ledger-filter.js src/money-format.js` 为空。
- **文档示例核验**：README 与 guide 的示例用 node 直跑（含 CLI 真进程）逐字比对通过。

## 修订注记（errata）

- **errata 1（impl 对表发现：PR6 / D7 守卫输入笔误）**：PR6 原字面 `"a,\"\",USD"`
  （D7 行内示例 `"a,\"\",x"`）的 currency 列分别为 `USD` / `x`（非空），按 D7 规范
  行内序 currency 门通过、随后 parseMoney 抛错，无法判别「currency 门先于 parseMoney」。
  **处置：按 D7 规范语义改用判别输入 `a,"",`（金额引号空 + currency 空）→ PLC-MT4**
  `parseLedgerCurrencyCsv: line 1 currency must be a non-empty string`；PR6 ID 与计数 69
  不变（M8 行内门后置变异转红 = 判别有效）。
- **errata 2（PR7 类型标签笔误）**：PR7 表记「parseMoney TypeError 逐字」；fresh 实测
  `parseMoney('x')` 抛 `RangeError: parseMoney: invalid numeric format in "x"`（F003
  错误二分：非字符串才 TypeError）。**处置：按 F003 逐字钉定 RangeError + 原消息**。
- **errata 3（RA1 行数笔误）**：RA1 表记「5 行」；按 D11 实际输出 7 行（首行 + 2 分类行
  + Total + By Currency + 2 币种行），fresh 字节已钉入测试：
  `Ledger Currency Report\n  a: ¥28.00\n  b: ¥2.00\n  Total: ¥30.00\nBy Currency\n  CNY: 2.00 (¥2.00)\n  USD: 4.00 (¥28.00)\n`。
- **errata 4（RA5 示例字面省略小数）**：RA5 表记币种行 `CNY: 107 (¥107.00)`；fresh 实测
  默认 digits=2 同时作用于原币金额（D11），实际字节为 `CNY: 107.00 (¥107.00)`，测试钉定
  实际字节。RA4 向量具体输入取 A3（`[{a,100,USD}]`）以匹配表内 `¥700` / `100` 示例。
- **errata 5（A6 / R6 fresh 字面值钉定，R3 要求）**：`0.1*7.0 = 0.7000000000000001`、
  `0.2*7.0 = 1.4000000000000001`、输入序和 = `2.1`（对比先聚合再换算
  `(0.1+0.2)*7.0 = 2.1000000000000005`）；`byCurrency.USD.amount = 0.30000000000000004`；
  `MAX * 7.0 = 63050394783186936`（F014 MT9 消息字面值）。
- **errata 6（M6 预期红名单修正）**：spec 变异计划 M6 预期「rates undefined 传 undefined
  → A12 红（恒等不豁免时 F014 MT6 提前触发）」。fresh 变异实测：F014 恒等短路先于 rates
  门（F014 A15 钉定 `rates:null` 同币种仍返回 amount），故 A12 仍绿；该变异由 **A13 / C7**
  转红（非恒等路径收到 `rates: undefined` → F014 MT6 而非 MT7）。M4 键序反转实测红
  A9/RA1/RA3/C5/C6（deepEqual 不比较对象键序，A5/A6 保持绿）；另以聚合用原币变异 M4b
  实测红 A5/A6/RA1/RA3/C5。
- **errata 7（编辑性）**：拒绝表标题 `TypeError T1–T8` 为笔误，实际向量为 T1–T10
  （count-lock 计 10）；T7 用 `{}` 覆盖 base undefined（SLC-MT3），T8 另以补充守卫钉
  `rates: []` 按 object 合法落 F014 MT7。
- **errata 8（acceptance 对表发现：A5 行 byCategory 设计期陈旧字面值）**：A5 行原表记
  `byCategory {a:16,b:2}`；acceptance 隔离环境 fresh 实测、测试 L75 断言、errata 3
  （RA1 字节 `a: ¥28.00`）三方一致为 `{a:28,b:2}`（a 类两条 USD 1+3 × 7.0 = 28；原表记与
  同 doc byCurrency 列 `USD.baseAmount=28` 自相矛盾）。**处置：按 fresh 实测修正为
  `{a:28,b:2}`**；A5 ID 与计数 69 不变，非契约变更。

## Acceptance Record（completion）

结果：**通过**。环境：隔离 clone `/tmp/f018-acceptance`（fresh `git clone`，HEAD
`a95c457e5449ff8a6ba8f23b89f0dbad5c98724c` = origin/main = PR #34 merge commit），acceptor
独立于实现 coder 执行。

| 验证面 | 命令 / 操作 | 结果 |
|---|---|---|
| 全量回归 | 隔离环境 `npm test` @ `a95c457` | exit 0，**461/461**（旧测试文件 0 diff ⇒ 386 既有 + 75 新增）；`npm run check` 30 文件 OK；`npm run build` OK；`git diff --check` clean |
| 旧 API 零改动 | `git diff 8847894 HEAD -- src/ledger.js src/ledger-csv.js src/ledger-report.js src/currency.js src/ledger-filter.js src/money-format.js` | 空（0 字节）；全仓改动恰 7 文件 |
| 真实入口 CLI 旅程（fresh 数据，非测试夹具） | `node scripts/ledger-currency-report.mjs`：混币种 CSV + rates.json → exit 0 报表（金额独立手算核验：145 / 27.19 / -¥45.00 / 128.50 / Total ¥255.69 / CNY 83.50 / USD 23.75 (¥172.19)，UTF-16 键序）；外币无 rates → exit 1 `ledger-currency-report: convertCurrency: missing exchange rate "USD" -> "CNY"` 逐字；1 参数 → exit 2 usage 单行；文件不存在 → exit 1 cannot read file；rates 非法 JSON → exit 1 invalid rates JSON | 5/5 场景符合 D12 / C1–C9 |
| 独立向量抽测 | 59 项（A/T/R/OG/PA/PT/PR/RA/RT/RR + 旧 2 列 CSV 经 `parseLedgerCsv` 组合进新汇总的零迁移旅程），期望值取自本 doc 消息表 + errata 1–7 + 委托模块钉定消息（不取自测试文件） | **59/59 PASS**；发现 A5 行设计期陈旧字面值 → errata 8 |
| 独立变异抽测 | M1/M5/M6/M7/M8 五变异（隔离副本逐个应用，跑 `node --test test/ledger-currency.test.js` 后还原） | **5/5 转红且红名单与契约一致**：M1→R2/R3/OG2/RR1；M5→A4/A12/RA5（含下游）；M6→A13/C7 红且 A12 绿（errata 6）；M7→RA1/RA3/RA4/RA5/D11 守卫/C5/C6；M8→恰好 PR6 红（errata 1 判别输入 `a,"",` 有效）。还原后 75/75 复绿、`git diff` 空 |
| AC-12 / 愿景守护示例 | README/guide 全部 9 个 JS 示例 node 直跑逐字比对；guide CLI 示例（data.csv + rates.json）stdout 逐字节 `diff` | 9/9 PASS + 字节一致 |
| AC×12 | 逐条对照 Acceptance Criteria 勾选与向量映射 | 全部满足，无 gap |

愿景守护（operator seq 5 补充确认，acceptor 独立核验）：① 旧 API 零改动（上表 diff 空）；
② 既有 386 测试全绿；③ README/guide CLI 示例真实可核验（逐字/逐字节比对通过）。用户可见
旅程：混币种 CSV + 汇率表 → 一条命令得到 base 总额与按币种明细，真实入口全旅程走通。

**状态链**：implemented → verified locally（coder quality_gate）→ merged（PR #34 @
`a95c457`）→ **accepted（本 record）**；不声称 live（无 runtime 激活面，`main` ≠ live）。

## 交付流程

spec（本 doc + BACKLOG 行）→ ~~design_gate 停等~~ **design_gate 已过**（operator seq 5 拍板
1A–5A，architect 定稿本 doc 并签门）→ impl（worktree `feature/F018-multi-currency-summary`，
TDD RED→GREEN）→ quality_gate → review（非作者，本地 peer）→ merge（PR → main）→
acceptance → completion。
