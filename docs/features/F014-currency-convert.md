---
feature_ids: [F014]
related_features: [F003, F008, F013]
topics: [utility, currency, conversion, money]
doc_kind: spec
status: done
---

# F014: 多币种换算 convertCurrency（定稿——operator seq 330 拍板 1A–5A）

> **原始诉求（operator seq 326）**：新增 `src/currency.js` 的多币种换算原语。约束：零依赖；
> 校验顺序/错误二分参照 parseMoney（类型错 → `TypeError`；内容/范围非法 → `RangeError`）；
> 精度遵循 IEEE-754，不做十进制精确舍入；**非法输入不得静默返回错误数值**。
>
> **design_gate 开放问题（architect seq 329 提出，≤5 项，停在 design_gate 等拍板——已停等，
> 未提前签门/派码）**：Q1 汇率表形状 / Q2 缺失汇率语义 / Q3 精度门 / Q4 币种代码与同币种 /
> Q5 舍入选项。
>
> **operator 拍板（seq 330，1A 2A 3A 4A 5A 全部采纳推荐选项，补充确认逐字）**：
> - Q1：嵌套 map `{ USD: { EUR: 0.9 } }`，own-key 查找，继承键视为缺失。
> - Q2：严格直连；缺失 → RangeError；不做自动倒数/中转。
> - Q3：F013 对齐 —— `|amount| > MAX_SAFE_INTEGER` → RangeError，且乘积结果
>   `> MAX_SAFE_INTEGER` 同样 RangeError（`1e308*2=Infinity` 也须被该门捕获）；
>   `-0` 传播按 IEEE 记入文档。
> - Q4：大小写敏感精确匹配；`from === to` 恒等短路直接返回 amount（不查表）。
> - Q5：无 digits 选项，原始 IEEE 乘积直接返回 number。

## Why

金融工具面已具备「解析（parseMoney/parsePercent）→ 聚合（summarize）→ 展示
（formatMoney/formatPercent）→ 导入（parseLedgerCsv）→ 报表（renderLedgerReport）」，
缺多币种换算原语。换算是精度敏感操作：缺汇率、大小写误配、超安全整数乘积都可能
静默产出错误数值，与 F013 刚堵上的「金额不得说谎」底线同源。本 feature 以
钉定向量 + 双精度门把换算契约一次钉死。

## What

- `src/currency.js`（新增）：`convertCurrency(amount, options)`，零依赖纯函数
- `test/currency.test.js`（新增）：钉定向量逐字断言 + count-lock（**61 = 16/24/21**）
- `README.md`：currency 模块段（示例 node 直跑核验）+ 目录结构行
- `docs/features/F014-currency-convert.md`（本 doc）+ `BACKLOG.md` F014 行
- 范围声明：`docs/guides/percent-and-money.md` **不在范围**（percentage/money 专用
  使用入口；多币种为新域，如需 guide 入口另立 docs feature）——显式声明防 F008
  rework 类验收退回复发

### 契约钉定（D1–D9，定稿）

- **D1 API 形状**：`convertCurrency(amount, options)`；`options = { from, to, rates }`；
  `rates` 为嵌套 map `rates[from][to]` = 汇率 number；换算 = `amount * rate` 单跳直连；
  返回 number。链式中转不存在（D5）。
- **D2 校验顺序（钉定，T13/R15/R16/R17/R18 顺序向量守卫）**：
  1. amount 类型/有限门 → TypeError MT1
  2. amount 范围门 `Math.abs(amount) > Number.MAX_SAFE_INTEGER` → RangeError MT2
  3. options 门（`options === null || typeof options !== 'object'`）→ TypeError MT3
     （数组视为合法对象、额外键忽略——formatMoney 先例）
  4. from/to 类型门（非 string）→ TypeError MT4
  5. from/to 空串门 → RangeError MT5
  6. **恒等短路**：`from === to`（字符串恒等）→ 直接 `return amount`（不校验、
     不读取 rates；amount 两道门已过——R17/R18 钉定短路不豁免 amount 门）
  7. rates 门（`rates === null || typeof rates !== 'object'`）→ TypeError MT6
  8. row 形状门：`rates[from]` 为 own 但 null/非 object → TypeError MT10
  9. own-key 查找（Q1）：`Object.hasOwn(rates, from)` 失败 → MT7；
     `Object.hasOwn(row, to)` 失败 → MT7（继承键视为缺失）。
     注（completion 同步，reviewer 复审 P3#1）：实现必要顺序为 `Object.hasOwn(rates, from)`
     → row 形状门 → `Object.hasOwn(row, to)`（R7 继承键先落 MT7、T12/T15 才 MT10）；
     上述文字编号 8/9 为契约描述顺序，行为与全向量一致，非契约变更。
  10. rate 值门（`typeof rate !== 'number' || !Number.isFinite(rate)`，formatMoney
      amount 门同构）→ TypeError MT8
  11. 乘法 `result = amount * rate`
  12. 乘积范围门 `result > Number.MAX_SAFE_INTEGER` → RangeError MT9
      （`Infinity > MAX` 为 true，Q3 显式覆盖）
  13. 返回 `result`（无舍入，D8）
- **D3 错误二分**：类型/形状错 → TypeError（MT1/MT3/MT4/MT6/MT8/MT10）；
  范围/缺失/内容非法 → RangeError（MT2/MT5/MT7/MT9）。
- **D4 rates own-key 语义（Q1）**：两级查找均 `Object.hasOwn`；原型链继承键
  （`Object.create({USD:{...}})` 任意层）视为缺失 → MT7（R7/R8 fresh 实测判别：
  继承键属性可达但 `Object.hasOwn` 为 false）。
- **D5 缺失汇率语义（Q2）**：严格直连。缺失（无 from 行 / 无 to 列 / own-key 不命中 /
  大小写不匹配）→ RangeError MT7；**不做自动倒数**（`USD→EUR 0.9` 存在不代表
  `EUR→USD` 可换，R11 判别）；**不做中转**（不存在任何多跳路径）。
- **D6 精度门（Q3，双防线）**：
  - 输入门：`|amount| > MAX_SAFE_INTEGER` → MT2（正负两侧，恰 MAX 接受 A6/A8）；
  - 乘积门：`result > MAX_SAFE_INTEGER` → MT9——operator seq 330 字面语义
    （正侧 + Infinity；`MAX×1e308 = Infinity` 被捕获 R13）；有限乘积超界例证
    R12（`MAX×1.0000000000000002 → 9007199254740992`）与 R14（`MAX×3` 真积
    …973 为奇数不可表达，IEEE 就近静默变 …972，仍 `> MAX` 被拒）。
    **负侧乘积不在本门内**（见 Risks R2，A14 按拍板字面语义钉定返回值）。
- **D7 币种代码（Q4）**：大小写敏感精确匹配（`'usd' ≠ 'USD'` → 走 D5 缺失路径 MT7）；
  `from === to` 字符串恒等短路（D2 第 6 步）。币种串不 trim：空白串为非空合法串
  按精确匹配（如 `' '` → MT7 `" "` 逐字；恒等 `' '`→`' '` 返回 amount）——completion
  注记（reviewer P3#3，F010 category 先例）。
- **D8 无舍入（Q5）**：无 digits、无任何输出选项；原始 IEEE 乘积 number 直接返回
  （`0.1×3 → 0.30000000000000004` A7 判别 + M11 守卫变异）。
- **D9 `-0` 传播（Q3，按 IEEE 记入文档）**：IEEE 乘法符号规则——`(-0)×正 = -0`（A9）、
  `(-0)×负 = +0`（A10）、`0×正 = +0`（A3）、恒等短路透传 `-0`（A5）；
  测试一律 `Object.is` 断言（`===` 无法区分 ±0）。

### 消息钉定表（MT1–MT10，逐字；`${code}` ∈ {from, to}，codes 为原样币种串）

| ID | 消息模板（逐字） | 类型 |
|---|---|---|
| MT1 | `convertCurrency: amount must be a finite number` | TypeError |
| MT2 | `convertCurrency: amount exceeds safe integer range (|amount| > 9007199254740991), got ${String(amount)}` | RangeError |
| MT3 | `convertCurrency: options must be an object` | TypeError |
| MT4 | `convertCurrency: ${code} must be a string (got ${String(value)})` | TypeError |
| MT5 | `convertCurrency: ${code} must be a non-empty string` | RangeError |
| MT6 | `convertCurrency: rates must be an object` | TypeError |
| MT7 | `convertCurrency: missing exchange rate ${JSON.stringify(from)} -> ${JSON.stringify(to)}` | RangeError |
| MT8 | `convertCurrency: rate ${JSON.stringify(from)} -> ${JSON.stringify(to)} must be a finite number (got ${String(rate)})` | TypeError |
| MT9 | `convertCurrency: converted amount exceeds safe integer range (result > 9007199254740991), got ${String(result)}` | RangeError |
| MT10 | `convertCurrency: rates[${JSON.stringify(from)}] must be an object` | TypeError |

消息风格与 parseMoney/formatMoney 一致（类型门 formatMoney 同构无 got；范围门带
got 值；缺失/原始入参用 `JSON.stringify` 消歧）。消息实参渲染原始入参
（`String(value)` / `JSON.stringify(code)`，不做归一化；特殊类细节无单独判别向量，
同 F011 D8 / F013 HM1 先例 accept——completion 注记）。

### 向量表（61 = 接受 16 / TypeError 24 / RangeError 21；fresh 实测钉定 @ main 811ebed5，三方唯一对表基准；A15–A16 / T14–T24 / R19–R21 为复审修订补入——见向量表后「复审修订注记」）

记号：`R = { USD: { EUR: 0.9, JPY: 149.5 } }`；`MAX = 9007199254740991`；
`E(x)` = 消息中 `${String(x)}` 的实际展开。

**接受 A1–A16**（A3/A5/A9/A10/A16 用 `Object.is` 断言零值符号；A7/A8/A12/A14 期望按
IEEE 表达式逐位钉定）：

| ID | 调用 | 期望返回 | 备注 |
|---|---|---|---|
| A1 | `convertCurrency(100, {from:'USD',to:'EUR',rates:R})` | `100 * 0.9` → `90` | 基础直连（100×0.9 恰精确，fresh 实测） |
| A2 | `convertCurrency(-50, {from:'USD',to:'EUR',rates:R})` | `-50 * 0.9` → `-45` | 负金额 |
| A3 | `convertCurrency(0, {from:'USD',to:'EUR',rates:{USD:{EUR:2.5}}})` | `+0` | Object.is(+0)；D9 |
| A4 | `convertCurrency(123.45, {from:'USD',to:'USD',rates:{}})` | `123.45` | 恒等短路，空 rates 表合法（不查表） |
| A5 | `convertCurrency(-0, {from:'USD',to:'USD',rates:{}})` | `-0` | Object.is(-0)；恒等透传（D9） |
| A6 | `convertCurrency(9007199254740991, {from:'USD',to:'USD',rates:{}})` | `9007199254740991` | 输入门恰边界接受 + 恒等 |
| A7 | `convertCurrency(0.1, {from:'USD',to:'JPY',rates:{USD:{JPY:3}}})` | `0.1 * 3` → `0.30000000000000004` | Q5 判别：无舍入原始乘积 |
| A8 | `convertCurrency(9007199254740991, {from:'USD',to:'EUR',rates:{USD:{EUR:1}}})` | `9007199254740991` | 非恒等路径；乘积恰 `== MAX` 接受（门为 `> `） |
| A9 | `convertCurrency(-0, {from:'USD',to:'EUR',rates:{USD:{EUR:2}}})` | `-0` | Object.is(-0)；IEEE `-0×正`（D9） |
| A10 | `convertCurrency(-0, {from:'USD',to:'EUR',rates:{USD:{EUR:-2}}})` | `+0` | Object.is(+0)；IEEE `-0×负`（D9） |
| A11 | `convertCurrency(7, {from:'USD',to:'EUR',rates:{USD:{EUR:0.5}}})` | `3.5` | 纯小数 |
| A12 | `convertCurrency(1e15, {from:'USD',to:'JPY',rates:{USD:{JPY:2}}})` | `2000000000000000` | 大而安全（< MAX） |
| A13 | `convertCurrency(1, {from:'USD',to:'JPY',rates:{USD:{JPY:149.5}}})` | `149.5` | 现实汇率 |
| A14 | `convertCurrency(-9007199254740991, {from:'USD',to:'JPY',rates:{USD:{JPY:3}}})` | `-27021597764222972` | 负输入合法（\|−MAX\| 恰边界）；**负侧乘积超界按拍板字面语义返回**（`result > MAX` 不含负侧）——fresh 实测钉定，见 Risks R2 |
| A15 | `convertCurrency(100, {from:'USD',to:'USD',rates:null})` | `100` | **恒等短路不触碰 rates**（R4 / 第 6↔7 步守卫：rates null 仍直接返回 amount，不报 MT6）——复审补入 |
| A16 | `convertCurrency(100, {from:'USD',to:'EUR',rates:{USD:{EUR:0}}})` | `+0` | Object.is(+0)；**rate 0 合法**（D2 第 10 步仅 typeof/finite；A10 负 rate 先例）——复审补入 |

**TypeError T1–T24**（消息 = MT1/MT3/MT4/MT6/MT8/MT10 逐字，模板实参按 E() 展开）：

| ID | 调用 | 期望 | 备注 |
|---|---|---|---|
| T1 | `convertCurrency('100', opts)` | MT1 | amount 非有限 number（string） |
| T2 | `convertCurrency(NaN, opts)` | MT1 | NaN |
| T3 | `convertCurrency(Infinity, opts)` | MT1 | Infinity 非有限 |
| T4 | `convertCurrency(100, null)` | MT3 | options null |
| T5 | `convertCurrency(100, 42)` | MT3 | options 原始类型 |
| T6 | `convertCurrency(100, {from:1,to:'EUR',rates:R})` | MT4，E(1) | from 非 string |
| T7 | `convertCurrency(100, {from:'USD',to:undefined,rates:R})` | MT4，E(undefined) | to 非 string |
| T8 | `convertCurrency(100, {from:'USD',to:'EUR',rates:'x'})` | MT6 | rates 非对象 |
| T9 | `convertCurrency(100, {from:'USD',to:'EUR',rates:{USD:{EUR:'0.9'}}})` | MT8，E('0.9') | rate 非 number |
| T10 | `convertCurrency(100, {from:'USD',to:'EUR',rates:{USD:{EUR:NaN}}})` | MT8，E(NaN) | rate 非有限（formatMoney amount 门同构） |
| T11 | `convertCurrency(100, {from:'USD',to:'EUR',rates:{USD:{EUR:Infinity}}})` | MT8，E(Infinity) | rate 非有限 |
| T12 | `convertCurrency(100, {from:'USD',to:'EUR',rates:{USD:null}})` | MT10 | row own 但非 object（D2 第 8 步） |
| T13 | `convertCurrency('abc', null)` | MT1（**非** MT3） | 顺序守卫：amount 门先于 options 门（X1） |
| T14 | `convertCurrency(100, {from:'USD',to:'EUR',rates:null})` | MT6 | rates null（非恒等）→ D2 第 7 步（复审补入） |
| T15 | `convertCurrency(100, {from:'USD',to:'EUR',rates:{USD:'x'}})` | MT10，E('USD') | row 非 null 非 object（string）→ D2 第 8 步（复审补入） |
| T16 | `convertCurrency(100, 'x')` | MT3 | options string（D2 第 3 步，复审补入） |
| T17 | `convertCurrency(100, true)` | MT3 | options boolean（复审补入） |
| T18 | `convertCurrency(100, undefined)` | MT3 | options 显式 undefined（复审补入） |
| T19 | `convertCurrency(100, [])` | MT4，E(undefined) | **数组视为合法对象**（D2 第 3 步）→ from 缺失落第 4 步 MT4('from', undefined)（复审补入） |
| T20 | `convertCurrency(100, {from:'USD',to:1,rates:R})` | MT4，E(1) | to 非 string（另一侧类型类，复审补入） |
| T21 | `convertCurrency(100, {from:undefined,to:'EUR',rates:R})` | MT4，E(undefined) | from undefined（复审补入） |
| T22 | `convertCurrency(100, {from:'',to:1,rates:R})` | MT4，E(1) | 顺序守卫：from/to 类型门先于空串门（D2 第 4→5 步；复审补入） |
| T23 | `convertCurrency(-Infinity, OPTS)` | MT1 | amount 非有限负侧 -Infinity（复审补入） |
| T24 | `convertCurrency(100, {from:'USD',to:'EUR',rates:{USD:{EUR:-Infinity}}})` | MT8，E(-Infinity) | rate 非有限负侧（复审补入） |

**RangeError R1–R21**（消息 = MT2/MT5/MT7/MT9 逐字）：

| ID | 调用 | 期望 | 备注 |
|---|---|---|---|
| R1 | `convertCurrency(1e16, opts)` | MT2，got `10000000000000000` | 输入门正侧（守卫前静默返回大数） |
| R2 | `convertCurrency(-1e16, opts)` | MT2，got `-10000000000000000` | 输入门负侧（`\|amount\|`） |
| R3 | `from: ''` | MT5 | 空串 from |
| R4 | `to: ''` | MT5 | 空串 to |
| R5 | `rates: {}`，USD→EUR | MT7 `"USD" -> "EUR"` | 缺 from 行 |
| R6 | `rates: {USD:{JPY:149.5}}`，USD→EUR | MT7 `"USD" -> "EUR"` | 缺 to 列 |
| R7 | `rates = Object.create({USD:{EUR:0.9}})` | MT7 | **继承键视为缺失（Q1 判别；属性可达但非 own）** |
| R8 | `rates: {USD: Object.create({EUR: 0.9})}` | MT7 | 内层继承键同语义 |
| R9 | `from: 'usd'` | MT7 `"usd" -> "EUR"` | 大小写敏感（Q4） |
| R10 | `to: 'eur'` | MT7 `"USD" -> "eur"` | 大小写敏感（Q4） |
| R11 | `from:'EUR', to:'USD'`（rates 仅 `USD:{EUR:0.9}`） | MT7 `"EUR" -> "USD"` | **无自动倒数（Q2 判别）** |
| R12 | `convertCurrency(9007199254740991, {USD→EUR 1.0000000000000002})` | MT9，got `9007199254740992` | 有限乘积超界（恰 +1 ULP） |
| R13 | `convertCurrency(9007199254740991, {USD→EUR 1e308})` | MT9，got `Infinity` | Q3 显式：Infinity 被乘积门捕获 |
| R14 | `convertCurrency(9007199254740991, {USD→JPY 3})` | MT9，got `27021597764222972` | 真积 …973 奇数不可表达 → IEEE 静默变 …972 → 仍 `> MAX` 拒（精度丢失防线） |
| R15 | `convertCurrency(1e16, null)` | MT2（**非** MT3） | 顺序守卫：范围门先于 options 门（X2） |
| R16 | `convertCurrency(1e16, {from:1,to:'EUR',rates:R})` | MT2（**非** MT4） | 顺序守卫：范围门先于 from/to 类型门（X3） |
| R17 | `convertCurrency(NaN, {from:'USD',to:'USD',rates:{}})` | MT1 | 恒等短路**不豁免** amount 类型门 |
| R18 | `convertCurrency(1e16, {from:'USD',to:'USD',rates:{}})` | MT2 | 恒等短路**不豁免**范围门 |
| R19 | `rates: []`（USD→EUR） | MT7 `"USD" -> "EUR"` | 数组 rates 合法通过对象门，own-key 不命中 → 缺失（R5 数组声明判别，复审补入） |
| R20 | `from:''`, `to:''`（rates `{}`） | MT5 | 顺序守卫：空串门先于恒等短路（D2 第 5→6 步；复审补入） |
| R21 | `from:'usd'`, `to:'USD'`（rates R） | MT7 `"usd" -> "USD"` | 恒等短路大小写敏感（Q4：不做大小写归一化恒等；复审补入） |

计数四处一致要求：doc 声明（61 = 16/24/21）/ doc 表行数 / test count-lock /
quality_gate 记录一致（F010 计数教训；复审修订后计数）。

**复审修订注记（review @ 9c1096b changes_requested）**：reviewer 指出 6 项钉定契约边界守卫缺口
（当前行为正确但零回归防护，独立非等价变异 301/301 全绿）：D2 第 7 步 rates 门（T14/R19）/
第 8 步 row 形状门（T15）/ 第 3 步 options 门与数组合法（T16–T19）/ 第 4 步 from/to 类型门与
4→5 顺序（T20–T22）/ 第 5↔6↔7 恒等短路与大小写敏感恒等（A15/R20/R21）/ 第 1·10 步
-Infinity 与 rate 0（T23/T24/A16）。本轮补入 **16 条新向量**（A15–A16 + T14–T24 + R19–R21），
计数 45（14/13/18）→ **61（16/24/21）**；`src/currency.js` 仅头注释计数同步（**零逻辑改动**，
行为面与已审 9c1096b 连续）；Mutation 计划补 M15–M28 守卫变异（见下表）。

### Mutation 计划（M1–M28，全部独立转红留证后 sha256/cmp pristine 还原；M1–M14 预期红灯为设计时点估算，以实测为准如实记录——F008 M8 先例；M15–M28 为复审补守卫变异，表内为实测红灯）

| M | 变异 | 预期红灯 |
|---|---|---|
| M1 | 删输入范围门（`\|amount\| > MAX` 判断删除） | R1/R2/R15/R16/R18 → fail 5 |
| M2 | 输入门阈值 `>` → `>=` | A6/A8 恰边界接受向量红 → fail 2 |
| M3 | 删乘积范围门 | R12/R13/R14 → fail 3 |
| M4 | 删恒等短路（`from === to` 也走查表） | A4/A5/A6（空表 → MT7）→ fail 3 |
| M5 | 恒等短路提前到 amount 门之前 | R17/R18 → fail 2 |
| M6 | own-key 查找改 plain access（删 `Object.hasOwn`） | R7/R8 → fail 2 |
| M7 | 币种代码归一化（查找前 `toUpperCase`） | R9/R10 → fail 2 |
| M8 | 缺失汇率默认 `rate = 1`（MT7 改为返回 amount） | R5/R6/R7/R8/R9/R10/R11 → fail 7 |
| M9 | 删 rate 值门 | T9/T10/T11 → fail 3 |
| M10 | 乘法 → 除法（`amount * rate` → `amount / rate`） | A1/A2/A7/A8/A11/A12/A13/A14 → fail 8 |
| M11 | 加 2 位舍入（`Math.round(result * 100) / 100`） | A7（`0.30000000000000004` → `0.3`）→ fail 1（Q5 判别守卫） |
| M12 | 删 options 门 | T4/T5（null/42 解引用 → 原生 TypeError ≠ MT3）→ fail 2 |
| M13 | 输入范围门移到 options 门之后 | R15/R16 → fail 2 |
| M14 | 破坏 F001 sum（`a+b → a-b`，既有回归探针） | F001 既有 → fail 3 |
| M15 | 删 rates 门（`rates === null \|\| typeof rates !== 'object'` 判断删除） | T8/T14 + 消息表 → fail 3 |
| M16 | rates 门追加 `\|\| Array.isArray(rates)` 拒绝数组 | R19 → fail 1 |
| M17 | row 形状门削弱为 `row === null`（去 typeof 检查） | T15 → fail 1 |
| M18 | options 门收窄为 `null \|\| number` | T16/T17/T18 → fail 3 |
| M19 | options 门追加 `\|\| Array.isArray(options)` 拒绝数组 | T19 → fail 1 |
| M20 | to 类型门收窄为 `to === undefined` | T20/T22 → fail 2 |
| M21 | from 类型门收窄为 `string \| undefined`（放行 undefined） | T19/T21 → fail 2 |
| M22 | from 空串门移到 to 类型门之前（顺序变异） | T22 → fail 1 |
| M23 | rates 门提前到恒等短路之前 | A15 → fail 1 |
| M24 | 恒等短路提前到空串门之前 | R20 → fail 1 |
| M25 | 恒等判定归一化 `from.toUpperCase() === to.toUpperCase()` | R21 → fail 1 |
| M26 | amount 有限门放过 -Infinity（仅 NaN/+Infinity） | T23 → fail 1 |
| M27 | rate 有限门放过 -Infinity（仅 NaN/+Infinity） | T24 → fail 1 |
| M28 | rate 值门追加 `rate === 0` 拒绝 | A16 → fail 1 |

### 测试设计

- **层级**：单元向量逐字（node:test，`test/currency.test.js`）。纯函数、无 CLI、无
  前端/服务面（F002/F003/F008/F011 先例）→ npm test 即真实入口，无独立 E2E 需求；
  集成面 = README 示例 node 直跑逐字比对（使用入口一致性）。
- **零值断言**：A3/A5/A9/A10 必须 `Object.is`（`===` 不区分 ±0）。
- **消息断言**：T/R 全量逐字（模板实参按 E() 展开：got 值、`JSON.stringify` 币种串）。
- **count-lock**：断言接受 16 + TypeError 24 + RangeError 21 = 61。
- **README 示例（≥4，node 直跑逐字）**：
  1. `convertCurrency(100, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 0.9 } } })` → `90`
  2. `convertCurrency(-50, { from: 'USD', to: 'EUR', rates: { USD: { EUR: 0.9 } } })` → `-45`
  3. `convertCurrency(123.45, { from: 'USD', to: 'USD', rates: {} })` → `123.45`
  4. `convertCurrency(0.1, { from: 'USD', to: 'JPY', rates: { USD: { JPY: 3 } } })` → `0.30000000000000004`
- **失败判据（review 回路条款）**：任何向量/类型/消息/边界不符，或 M1–M28 任一不转红，
  或计数四处不一致 → **changes_requested**；修复后以新 HEAD 开新 review request 复审
  （旧 verdict 不可变，新 HEAD 不继承旧 approval）。
- **数据与环境**：无外部数据、无环境依赖；Node 内建 node:test；零依赖。

## AC

- [x] AC-1: 本 doc + BACKLOG F014 行随 feature 分支（status/勾选 done 留 completion 同步）
- [x] AC-2: `src/currency.js` 落地 D1 API + D2 校验顺序 + MT1–MT10 消息逐字；零依赖；
       既有 src/test/scripts/package.json 零改动
- [x] AC-3: rates 嵌套 map own-key 语义：继承键视为缺失（R7/R8 + M6 守卫证）
- [x] AC-4: 严格直连：缺失 → MT7；无自动倒数（R11）/无中转（M8 守卫证）
- [x] AC-5: 精度门双防线：输入 `\|amount\| > MAX`（R1/R2/R15/R16/R18 + M1/M2/M13）+
       乘积 `result > MAX` 含 Infinity（R12/R13/R14 + M3）；恰 MAX / 恰乘积 `== MAX` 接受（A6/A8 + M2）
- [x] AC-6: 大小写敏感精确匹配（R9/R10 + M7）+ `from === to` 恒等短路不查表
       （A4/A5 + M4/M5；R17/R18 短路不豁免 amount 门）
- [x] AC-7: 无 digits / 无输出选项：原始 IEEE 乘积直接返回 number（A7 + M11 判别守卫）
- [x] AC-8: `-0` 传播按 IEEE 记入文档并以 `Object.is` 断言（A3/A5/A9/A10）
- [x] AC-9: diff 边界恰 **5 文件**（src/currency.js / test/currency.test.js / README.md /
       docs/features/F014-currency-convert.md / BACKLOG.md）；治理面 / package.json /
       既有 src/test 零改动；零依赖；`git diff --check` 干净
- [x] AC-10: 三命令 fresh 全绿含 F001–F013 全回归（**254 pass 基线**不回退，最终通过数以
       quality_gate 实测为准）+ M1–M28 全部转红留证 + 计数 **61 = 16/24/21** 四处一致

## Risks

- **R1 IEEE 乘积语义**：`0.1×3 → 0.30000000000000004` 等原生浮点产物**原样返回**是钉定
  契约（operator seq 326「精度遵循 IEEE-754，不做十进制精确舍入」），非缺陷；调用方需
  自行决定展示舍入（配合 formatMoney）。
- **R2 负侧乘积边界（operator seq 330 拍板字面语义，显式声明）**：乘积门 =
  `result > MAX_SAFE_INTEGER`，仅覆盖正侧与 Infinity。负侧乘积 `|result| > MAX`
  （如 A14：`-MAX×3`，真积 −…973 奇数不可表达，IEEE 静默变 −…972）**不在门内、按拍板
  语义返回**（fresh 实测 `-27021597764222972`）。如需对称防线（`Math.abs(result) > MAX`）
  属契约变更，另立微 feature；本轮严格按 operator 拍板字面实现，review 不得以「边界漏洞」
  退回本钉定项（A14 已将语义钉入向量）。
- **R3 欠流**：非零 amount × 极小 rate → `±0`/denormal 丢失（`0.5 × 5e-324 → +0`，
  fresh 实测）不在任何门内；概率极低，记录不设防（F006/F013「防溢出另立 feature」先例）。
- **R4 恒等短路不触碰 rates**：`from === to` 时 rates 非法/缺失均不报错（A4 空表合法
  钉定）；调用方依赖 rates 校验须自行先验。
- **R5 rates/options 为数组**：`typeof [] === 'object'` 通过对象门（formatMoney options
  数组合法先例）；数组 rates 查找必然 MT7 缺失，不特判。
- **R6 既有遗留**：R3（F001 起，AGENTS.md / yaml commands 双源无自动一致性校验）——
  本 feature 不触发。

## 范围外（需要时另立 feature）

digits/舍入选项（Q5 拍板无）、链式中转/自动倒数（Q2 拍板无）、汇率表构建与校验工具、
十进制精确算术、负侧乘积对称防线（R2）、欠流防线（R3）、货币格式化（F008 已有）、
CLI 入口、`docs/guides` 多币种入口。

## 开放问题

无（operator seq 330 已逐题拍板 1A–5A；其余契约细节为本 doc 实测钉定，无待拍板项）。

## 流程

标准 feature lane：design_gate（本 doc，architect 签）→ coder impl（TDD 必须：
先红后绿，M1–M28 全部转红留证）→ quality_gate → 非作者 review（reviewer-agent，
条款见测试设计失败判据）→ coder 作为 merge owner routine merge（PR → main）→
acceptor acceptance → completion truth sync（docs 短 PR 先例）→ operator close_feature。
