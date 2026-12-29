---
title: "F012: 账目报表渲染 renderLedgerReport + ledger-report CLI"
doc_kind: feature
status: done
created: 2026-12-29
updated: 2026-12-29
owner: architect
related_features: [F007, F008, F002, F004, F010]
---

# F012: 账目报表渲染 renderLedgerReport + ledger-report CLI（F129 长 turn 场景）

## Why

金融工具面已有「解析→聚合→展示」闭环（F004 parseCsvLine / F003 parseMoney / F007 summarize /
F008 formatMoney / F010 parseLedgerCsv / F002+F011 百分比），缺一个人类可读的**报表渲染**出口：
把 `[{category, amount}]` 渲染为多行文本报表，并提供 CSV → 报表的真实 CLI 入口。本 feature 同时是
**F129 长 turn 验证场景**（operator seq 270）：向量 ≥30 + mutation ≥10，如实记录 turn 中的
timeout / claim 丢失 / 滞留 / nudge。

**F129 观察起点（诚实记录）**：seq 270 kickoff 发出后，上一 architect session 止于 F011 收束核验，
未启动 F012；operator seq 272 nudge 后本 session 恢复执行 —— **nudge = 1**。

## What（operator seq 270 需求）

1. 新增 `src/ledger-report.js` → `renderLedgerReport(entries, options = {})`：
   - entries 与 F007 `summarize` 同一输入形状 `[{category, amount}]`；
   - 默认输出：首行 `Ledger Report`；按 category 排序（与 F007 `byCategory` 键序一致）逐行
     `  {category}: {formatMoney(amount)}`；末行 `  Total: {formatMoney(total)}`；
   - `options.symbol === false` → 金额不带 ¥（透传 formatMoney）；
   - `options.digits`（0–6，默认 2）→ 透传 formatMoney；
   - `options.shares === true` → 每个分类行追加 ` ({formatPercent(share, 2)})`，
     share = 该分类金额 / 总额；总额为 0 → 占比一律 `0.00%`；空 entries → 无分类行、末行 `  Total: ¥0.00`；
   - 校验：entries 非法 → 与 `summarize` 语义一致（TypeError 逐字委托）；options 非法 →
     TypeError / RangeError（与 formatMoney 对齐）。
2. 新增 `scripts/ledger-report.mjs`：CSV 文件路径（argv[2]）或 stdin → `parseLedgerCsv` →
   `renderLedgerReport` → stdout；空输入 → 空报表（最小形态）；非法输入非零退出 + stderr 说明。
3. 测试向量 ≥30 + mutation ≥10 + CLI 冒烟；README + 本 doc + BACKLOG。

## 契约钉定（D1–D9，定稿）

- **D1 输出形态**：`首行 + 分类行* + 末行`，每行以 `\n` 结尾（**含末行**，报表恒以 `\n` 收尾）。
  首行 `Ledger Report`；分类行 `  {category}: {money}`（**两空格缩进**）；末行
  `  Total: {money}`。空 entries → 恰两行（首行 + 末行）。
- **D2 聚合复用 = 直接调用 F007 `summarize(entries)`**：entries 校验语义 / TypeError 消息 /
  UTF-16 键序 / 输入序浮点累加 / 原型污染安全**逐字继承**（F010 复用先例）；委托错误原样传播不包装。
- **D3 分类行序 = `Object.keys(byCategory)`**（= operator 指定「与 F007 byCategory 键序一致」）：
  非整数样键 = UTF-16 升序（A13 实测 `B,_x,a,中`）；整数样键按 JS 对象枚举规则前置
  （A14 实测 `["2","10","a"]`，**非**纯 UTF-16 `["10","2"]`——同 F007 Risks R7，见 R1）。
- **D4 shares 语义**：仅 `options.shares === true` 启用（其余值一律不启用，同 F008 symbol 仅
  `===false` 关闭的风格）；share = `byCategory[category] / total`；`total === 0`（含 ±0）→
  share 传 `0` → `formatPercent(0, 2)` = `"0.00%"`；占比后缀格式 `" ({share})"`（空格 + 括号）；
  **占比只加在分类行，末行 Total 永不带占比**；占比固定 `formatPercent(share, 2)`，
  **不受 digits 透传影响**（operator seq 270 钉定 `formatPercent(share, 2)`）。
- **D5 moneyOptions 透传**：构造 `{}` 后仅当 `options.symbol === false` 写入 `symbol:false`、仅当
  `options.digits !== undefined` 写入 `digits`；其余键忽略；`digits` 校验委托 formatMoney
  （RangeError 逐字）；空 entries 时 digits 仍被末行 `formatMoney(0, moneyOptions)` 触发校验（R1/R2）。
- **D6 options 对象门 + 校验顺序**：`options` 显式提供且（`null` 或 `typeof !== "object"`）→
  自产 TypeError MT1（数组按 F008 先例视为合法 object）。顺序：**entries（summarize 先）→
  options 对象门 → 渲染期委托错误**（formatMoney digits/范围、formatPercent）（T7 钉定）。
  Carve-out：`options` 显式传 `undefined` 走默认参数 `{}`，合法、不触发 MT1（acceptance
  独立实测 `renderLedgerReport([], undefined)` → 最小报表）。
- **D7 CLI 契约**：`node scripts/ledger-report.mjs [file.csv]`；无参 → stdin 全量同步读
  （`readFileSync(0)`，管道/重定向为准）；**>1 参 → exit 2 + usage 单行 stderr（无前缀，
  F007 风格）**；成功 → stdout 输出报表（逐字节）、exit 0；读失败 → stderr MT3、exit 1；
  parseLedgerCsv / renderLedgerReport 抛错 → stderr MT4（委托消息逐字内嵌）、exit 1；
  空输入（空文件 / 空 stdin）→ `parseLedgerCsv("") → []` → 最小报表（D1）。
- **D8 消息原始入参**：自产消息 MT1 的 `got` 用 `options === null ? "null" : typeof options`
  （null 的 typeof 是 "object"，须特判；F011 D8 教训——钉定即写死形态，不留解释空间）。
- **D9 范围外**（见文末清单）：列宽对齐、locale、负数括号会计、--help、颜色、多币种、
  share 小数位配置均不做。

## 消息钉定表

### 自产消息

| ID | 位置 | 逐字模板 |
|----|------|----------|
| MT1 | options 对象门（TypeError） | `renderLedgerReport: options must be an object (if provided), got ${options === null ? "null" : typeof options}` |
| MT2 | CLI usage（exit 2，stderr，无前缀） | `usage: node scripts/ledger-report.mjs [file.csv]` |
| MT3 | CLI 读失败（exit 1） | `ledger-report: cannot read input: ${error.message}` |
| MT4 | CLI 解析/渲染失败（exit 1） | `ledger-report: ${error.message}`（委托消息逐字内嵌） |

### 委托消息（逐字继承，不包装——fresh 实测 @ 4e83078）

| 来源 | 逐字模板 |
|------|----------|
| summarize（entries 门 ×4） | `summarize: entries must be an array, got ${typeof entries}` / `summarize: entries[${i}] must be a non-null object (not array), got ${typeof entry}` / `summarize: entries[${i}].category must be a non-empty string` / `summarize: entries[${i}].amount must be a finite number` |
| formatMoney（amount 门） | `formatMoney: amount must be a finite number` |
| formatMoney（范围门） | `formatMoney: amount exceeds supported precision range (|amount| >= 1e19), got ${String(amount)}` |
| formatMoney（digits 门） | `formatMoney: digits must be an integer between 0 and 6`（**无 got 后缀**，R1/R2 实测确认） |
| formatPercent（share 路径） | `formatPercent: value must be a finite number, got NaN` 等（F002/F006 契约） |
| parseLedgerCsv（仅 CLI 侧） | `parseLedgerCsv: line ${n} expects exactly 2 columns (category,amount), got ${k}` 等（F010 契约） |

## 向量表（43 条 = 函数级 33 + CLI 10；四处一致：doc 声明 / doc 表 / test count-lock / gate 记录）

**复审修订（review round @ `a95e2fe` changes_requested，5×P2 契约守卫缺口；实现行为全部正确、零逻辑改动）**：新增 T8–T11（options 原始类型 string / function / boolean + options 先于渲染期委托顺序）、R4（`{digits:null}` 不静默默认 2，交 formatMoney 校验）、C8（CLI renderLedgerReport 抛错路径 MT4）、C9（三参 usage）；计数 35 → **42**（18/11/4/9）；新增守卫变异 M12–M16。全部新向量期望值 fresh 实测。（F013 knock-on 后现计数为 **43** = 18/11/4/10，见下段 F013 修订；本段保留复审修订时点计数 42。）

**F013 knock-on 修订（architect 对表裁决，方案 A）**：F013 安全整数范围门合入后，`parseMoney` 对 `> Number.MAX_SAFE_INTEGER` 的金额抛 `RangeError`（HM1）；原 C8 夹具 `a,10000000000000000000\n` 经 CLI 在 **parse 期**即被拒绝（HM1），与 F013 AC-4/AC-8 冲突（coder 对表发现）→ architect 裁决方案 A → coder 落地：① **C8 输入替换**为 1111 行 `c0..c1110,9007199254740991`（每行 ≤ MAX_SAFE_INTEGER，合计原生浮点累加 `String(total) = "10006998372017240000"` ≥ 1e19）——CLI 路径下渲染期 `formatMoney` MT4 唯一可达形态 = total 溢出，C8 仍钉「渲染期错误经 D7 MT4 内嵌 + exit 1」，**M12 红名单仍为 C8**（render 移出 try → 未捕获栈 ≠ MT4 转红；C10 位于 parse 期 try 内，不受 M12 影响）；② **新增 C10**（`a,10000000000000000000\n` → parse 期 HM1 逐字内嵌 MT4，exit 1 / stdout 空）——函数级 R3（formatMoney 范围门）与 total 溢出路径保留为活契约；③ 计数 42 → **43**（18/11/4 + C10 = 10 CLI）。architect 侧 fresh 复验（Node v24.19.0）：新 C8 → exit 1 / stdout 0 字节 / stderr `ledger-report: formatMoney: amount exceeds supported precision range (|amount| >= 1e19), got 10006998372017240000`；C10 → exit 1 / stdout 0 字节 / stderr `ledger-report: parseMoney: amount exceeds safe integer range in "10000000000000000000"`；同 C10 输入 @ main 5e2d287（pre-F013）为渲染期 MT4 `formatMoney: ... got 10000000000000000000`——stderr 变化纯由 F013 守卫引入，属 design_gate 已声明的守卫意图内行为变化。

### 接受向量 A1–A18（期望逐字，含 `\n`；fresh 实测依据见括注）

| ID | 说明 | 输入 entries / options | 期望输出 |
|----|------|------------------------|----------|
| A1 | 基础两目（排序 a,b） | `[{category:"b",amount:2},{category:"a",amount:1}]` / 默认 | `"Ledger Report\n  a: ¥1.00\n  b: ¥2.00\n  Total: ¥3.00\n"` |
| A2 | 空 entries（最小报表） | `[]` / 默认 | `"Ledger Report\n  Total: ¥0.00\n"` |
| A3 | 同类目聚合（复用 summarize） | `[{category:"a",amount:1},{category:"a",amount:2}]` / 默认 | `"Ledger Report\n  a: ¥3.00\n  Total: ¥3.00\n"` |
| A4 | 负数金额 | `[{category:"a",amount:-1},{category:"b",amount:2}]` / 默认 | `"Ledger Report\n  a: -¥1.00\n  b: ¥2.00\n  Total: ¥1.00\n"` |
| A5 | digits 透传 0 | `[{category:"a",amount:1.5}]` / `{digits:0}` | `"Ledger Report\n  a: ¥2\n  Total: ¥2\n"`（fm 实测 `1.5→"¥2"`） |
| A6 | symbol:false 透传 | `[{category:"a",amount:1}]` / `{symbol:false}` | `"Ledger Report\n  a: 1.00\n  Total: 1.00\n"` |
| A7 | shares 基础（1/4、3/4） | `[{category:"a",amount:1},{category:"b",amount:3}]` / `{shares:true}` | `"Ledger Report\n  a: ¥1.00 (25.00%)\n  b: ¥3.00 (75.00%)\n  Total: ¥4.00\n"` |
| A8 | shares 总额 0 | `[{category:"a",amount:0}]` / `{shares:true}` | `"Ledger Report\n  a: ¥0.00 (0.00%)\n  Total: ¥0.00\n"` |
| A9 | 空 entries + shares | `[]` / `{shares:true}` | `"Ledger Report\n  Total: ¥0.00\n"`（无分类行；Total 不带占比） |
| A10 | 占比舍入 1/3、2/3 | `[{category:"a",amount:1},{category:"b",amount:2}]` / `{shares:true}` | `"Ledger Report\n  a: ¥1.00 (33.33%)\n  b: ¥2.00 (66.67%)\n  Total: ¥3.00\n"`（fp 实测） |
| A11 | 负占比 | `[{category:"a",amount:-1},{category:"b",amount:3}]` / `{shares:true}` | `"Ledger Report\n  a: -¥1.00 (-50.00%)\n  b: ¥3.00 (150.00%)\n  Total: ¥2.00\n"` |
| A12 | 三选项组合（占比恒 2 位） | `[{category:"a",amount:1},{category:"b",amount:3}]` / `{shares:true,symbol:false,digits:0}` | `"Ledger Report\n  a: 1 (25.00%)\n  b: 3 (75.00%)\n  Total: 4\n"` |
| A13 | UTF-16 键序（非整数样） | `[{category:"中",amount:1},{category:"B",amount:2},{category:"_x",amount:3},{category:"a",amount:4}]` / 默认 | `"Ledger Report\n  B: ¥2.00\n  _x: ¥3.00\n  a: ¥4.00\n  中: ¥1.00\n  Total: ¥10.00\n"` |
| A14 | 整数样键序 = F007 byCategory 枚举序 | `[{category:"2",amount:20},{category:"10",amount:100},{category:"a",amount:1}]` / 默认 | `"Ledger Report\n  2: ¥20.00\n  10: ¥100.00\n  a: ¥1.00\n  Total: ¥121.00\n"`（实测 `["2","10","a"]`） |
| A15 | total = +0 占比全 0 | `[{category:"a",amount:1},{category:"b",amount:-1}]` / `{shares:true}` | `"Ledger Report\n  a: ¥1.00 (0.00%)\n  b: -¥1.00 (0.00%)\n  Total: ¥0.00\n"`（实测 1+(-1)=+0 非 -0） |
| A16 | 输入序累加判别 + total 0 | `[{category:"a",amount:1e16},{category:"b",amount:1},{category:"a",amount:-1e16}]` / `{shares:true}` | `"Ledger Report\n  a: ¥0.00 (0.00%)\n  b: ¥1.00 (0.00%)\n  Total: ¥0.00\n"`（实测 byCategory `{a:0,b:1}` total 0） |
| A17 | 原型污染安全（复用守卫） | `[{category:"__proto__",amount:5}]` / 默认 | `"Ledger Report\n  __proto__: ¥5.00\n  Total: ¥5.00\n"`（实测 own 键） |
| A18 | 大数定点（< 1e19 不触发守卫） | `[{category:"a",amount:9.99e18}]` / 默认 | `"Ledger Report\n  a: ¥9,990,000,000,000,000,000.00\n  Total: ¥9,990,000,000,000,000,000.00\n"`（fm 实测） |

> **Errata 1（coder 对表发现 D4 × A11 不一致，architect 裁决采纳方案 a：输入不变、修正期望）**：A11 原期望 `-25.00%` / `75.00%` 为设计期算术笔误——按 total=4 的份额（-1/4、3/4）计算，与同行 `Total: ¥2.00` 自相矛盾，且 `-25% + 75% = 50% ≠ 100%`（完整报表 total≠0 时各分类占比之和必为 1，数学上排除任何输入可满足原值）。fresh 实测（Node v24.19.0 @ main 4e83078 真实函数）：`summarize(输入) → {byCategory:{a:-1,b:3},total:2}`；按 D4 `share = byCategory[category] / total` → `-1/2 = -0.5`、`3/2 = 1.5`；`formatPercent(-0.5, 2) = "-50.00%"`、`formatPercent(1.5, 2) = "150.00%"`；修正后占比和 = 1。输入、计数（仍 18/7/3 + C7 = 35）与 M1–M11 红名单均不变（M6 仍含 A11；M7 列出的最低红名单 A7/A8/A10 仍成立）；A7（total=4 → 25%/75%）内部自洽不受影响。注：上述为 errata 1 时点计数；复审修订后为 **18/11/4 + C9 = 42**、M1–M16（见上文复审修订）；F013 knock-on 后现计数为 **18/11/4 + C10 = 43**（见上文 F013 knock-on 修订）。

### TypeError 向量 T1–T11

| ID | 说明 | 输入 | 期望 |
|----|------|------|------|
| T1 | entries 非数组（委托） | `renderLedgerReport("x")` | TypeError `summarize: entries must be an array, got string` |
| T2 | entry 非 null 对象（委托） | `renderLedgerReport([null])` | TypeError `summarize: entries[0] must be a non-null object (not array), got object` |
| T3 | category 空串（委托） | `renderLedgerReport([{category:"",amount:1}])` | TypeError `summarize: entries[0].category must be a non-empty string` |
| T4 | amount 非有限 number（委托） | `renderLedgerReport([{category:"a",amount:"1"}])` | TypeError `summarize: entries[0].amount must be a finite number` |
| T5 | options null（自产 MT1） | `renderLedgerReport([], null)` | TypeError `renderLedgerReport: options must be an object (if provided), got null` |
| T6 | options number（自产 MT1） | `renderLedgerReport([], 42)` | TypeError `renderLedgerReport: options must be an object (if provided), got number` |
| T7 | 校验顺序：entries 先于 options | `renderLedgerReport("x", null)` | TypeError `summarize: entries must be an array, got string`（**非** MT1） |
| T8 | options string（自产 MT1，原始类型门） | `renderLedgerReport([], "x")` | TypeError `renderLedgerReport: options must be an object (if provided), got string` |
| T9 | options function（自产 MT1，原始类型门） | `renderLedgerReport([], () => {})` | TypeError `renderLedgerReport: options must be an object (if provided), got function` |
| T10 | options boolean（自产 MT1，原始类型门） | `renderLedgerReport([], true)` | TypeError `renderLedgerReport: options must be an object (if provided), got boolean` |
| T11 | 校验顺序：options 先于渲染期委托 | `renderLedgerReport([{category:"a",amount:1e19}], null)` | TypeError `renderLedgerReport: options must be an object (if provided), got null`（**非** formatMoney RangeError） |

### RangeError 向量 R1–R4（渲染期委托逐字）

| ID | 说明 | 输入 | 期望 |
|----|------|------|------|
| R1 | digits 非法整数 9（末行 formatMoney(0) 触发） | `renderLedgerReport([], {digits:9})` | RangeError `formatMoney: digits must be an integer between 0 and 6` |
| R2 | digits 非整数 2.5 | `renderLedgerReport([], {digits:2.5})` | RangeError `formatMoney: digits must be an integer between 0 and 6`（消息无 got，与 F008 逐字一致） |
| R3 | amount ≥ 1e19 渲染期守卫 | `renderLedgerReport([{category:"a",amount:1e19}])` | RangeError `formatMoney: amount exceeds supported precision range (|amount| >= 1e19), got 10000000000000000000` |
| R4 | digits: null 不静默默认 2（`!== undefined` 守卫） | `renderLedgerReport([], {digits:null})` | RangeError `formatMoney: digits must be an integer between 0 and 6` |

### CLI 冒烟向量 C1–C10（spawnSync 真进程；file 指 tmpdir 隔离文件）

| ID | 场景 | 输入 | 期望（stdout/stderr 逐字节） |
|----|------|------|------------------------------|
| C1 | 文件输入 | file 内容 `b,2\na,1\n`，argv=[path] | exit 0；stdout `"Ledger Report\n  a: ¥1.00\n  b: ¥2.00\n  Total: ¥3.00\n"`；stderr `""` |
| C2 | stdin 输入 | 同内容经 input 传入，无 argv | exit 0；stdout 同 C1 |
| C3 | 空文件 | file 内容 `""` | exit 0；stdout `"Ledger Report\n  Total: ¥0.00\n"` |
| C4 | stdin 空 | input `""` | exit 0；stdout 同 C3 |
| C5 | CSV 非法（委托消息内嵌 MT4） | file 内容 `a\n` | exit 1；stderr `"ledger-report: parseLedgerCsv: line 1 expects exactly 2 columns (category,amount), got 1\n"` |
| C6 | 文件不存在（MT3） | argv=[`/nonexistent/f012-nope.csv`] | exit 1；stderr 匹配 `/^ledger-report: cannot read input: .+\n$/` |
| C7 | 多参 usage（MT2） | argv=[`a.csv`,`b.csv`] | exit 2；stderr `"usage: node scripts/ledger-report.mjs [file.csv]\n"` |
| C8 | renderLedgerReport 抛错（D7 渲染期失败 MT4；total 溢出路径，F013 knock-on 输入替换） | file 内容 = 1111 行 `c0..c1110,9007199254740991\n`（每行 ≤ MAX_SAFE_INTEGER；合计原生浮点累加 `String(total) = "10006998372017240000"` ≥ 1e19） | exit 1；stdout `""`；stderr `"ledger-report: formatMoney: amount exceeds supported precision range (|amount| >= 1e19), got 10006998372017240000\n"` |
| C9 | 三参 usage（>1 参非仅 2 参） | argv=[`a.csv`,`b.csv`,`c.csv`] | exit 2；stderr `"usage: node scripts/ledger-report.mjs [file.csv]\n"` |
| C10 | parse 期拒绝（F013 HM1 经 CLI 逐字内嵌 MT4，F013 knock-on 新增） | file 内容 `a,10000000000000000000\n` | exit 1；stdout `""`；stderr `ledger-report: parseMoney: amount exceeds safe integer range in "10000000000000000000"\n` |

## Mutation 计划 M1–M16（全部必须独立转红后还原复绿，最终树 pristine）

| M | 变异 | 预期转红 |
|---|------|----------|
| M1 | 首行 `Ledger Report` → `Ledger report` | A 组多红 |
| M2 | 去排序（按输入插入序渲染分类行） | A1 / A13 / C1 / C2（A14 由 M2b 抓红——A14 输入序恰与枚举序一致，本变异不转红） |
| M2b | 行序自行 re-sort（`.sort()`，整数样键不再前置）（coder impl 阶段补充守卫变异） | A14 |
| M3 | 去聚合复用（逐 entry 渲染，不合并同类目） | A3 |
| M4 | 破坏 sum（F001 回归探针） | F001 既有 3 红 |
| M5 | 聚合改 naive `acc[cat] +=`（丢 summarize 复用 + 污染） | A17（`__proto__` 行丢失） |
| M6 | shares:true 不追加占比后缀 | A7 / A8 / A10 / A11 / A12 / A15 / A16 |
| M7 | share 不除以 total（share = amount） | A7 / A10 / A11 / A12 + D1 形态测试（A8 / A15 / A16 由 M8 覆盖） |
| M8 | total===0 不置 share=0（NaN 路径） | A8 / A15 / A16（formatPercent(NaN)→TypeError 红） |
| M9 | symbol:false 不透传（恒加 ¥） | A6 / A12 |
| M10 | digits 不透传（恒默认 2） | A5 / A12 |
| M11 | CLI usage exit 2→1 | C7 |
| M12 | CLI try 仅包 parseLedgerCsv、renderLedgerReport 移出 try（复审 P2#1 守卫） | C8（未捕获栈 ≠ MT4；C10 位于 parse 期 try 内不受该变异影响——F013 knock-on 后 M12 红名单仍为 C8） |
| M13 | CLI `args.length > 1` → `=== 2`（复审 P2#2 守卫） | C9（3 参落入 stdin 分支 exit 0） |
| M14 | options 原始类型门收窄为 `null \| number`（复审 P2#3 守卫） | T8 / T9 / T10 |
| M15 | options 门后置到渲染之后（opts 归一化先渲染，复审 P2#4 守卫） | T11（抛 formatMoney RangeError 而非 MT1 got null） |
| M16 | `options.digits !== undefined` → `options.digits != null`（复审 P2#5 守卫） | R4（digits:null 静默默认 2） |

> **红灯计数口径（completion 对齐，P3 fix）**：上表 M2/M7 预期列为 impl/quality/acceptance
> **实测红灯**（npm test 测试组级口径，以实测为准——F010 先例）；M2 的 A14 与 M7 的
> A8/A15/A16 分别由 M2b / M8 覆盖，均独立转红；M6 不同变异形式实测红灯 8 或 9
> （A7/A8/A10/A11/A12/A15/A16 + D1 形态，条件取反形式额外触发 D4 非 true 守卫测试），
> 计数差异为变异形式差异，无守卫缺口（reviewer 复审 accept 项）。

## AC×10

- [x] AC-1 F012 doc + BACKLOG 行随分支（status in-progress；done/勾选留 completion 真相同步）
- [x] AC-2 接受向量 A1–A18 逐字（含 -0/污染/整数样键序/大数定点）
- [x] AC-3 T1–T11 + R1–R4 类型 + 消息逐字（summarize/formatMoney 委托逐字 + 自产 MT1 + T7/T11 顺序 + options 原始类型类）
- [x] AC-4 shares 语义（A7–A12 / A15 / A16）+ M6/M7/M8 守卫转红
- [x] AC-5 options 透传（A5/A6/A12）+ M9/M10/M16 守卫 + R1/R2/R4 digits 委托校验（空 entries 仍触发；digits:null 不静默）
- [x] AC-6 CLI C1–C10 spawnSync 真进程（stdout/stderr 逐字节、exit 0/1/2；含 render 抛错 MT4（C8 total 溢出路径）、三参 usage（C9）与 parse 期 F013 HM1 传播（C10））
- [x] AC-7 `npm test` 全绿含 F001–F011 全回归（188 既有 + 新增）
- [x] AC-8 README ledger-report 模块段 + 示例 node 直跑逐字一致 + CLI 命令说明
- [x] AC-9 diff 边界恰 6 文件：BACKLOG.md / README.md / docs/features/F012-ledger-report.md / src/ledger-report.js / scripts/ledger-report.mjs / test/ledger-report.test.js；零依赖；治理面（AGENTS.md / docs/sop / superagentteam.project.yaml / package.json / scripts 既有文件）零改动
- [x] AC-10 三命令 fresh（npm test / check / build）+ M1–M16 全转红留证

## 测试设计（层级 / 真实入口 / 环境 / 失败判据 / AC 覆盖映射）

- **层级 1 unit**（node:test）：A1–A18 / T1–T11 / R1–R4 逐字断言 + count-lock（18+11+4=33）。
- **层级 2 CLI 集成 = 本 feature 真实入口 E2E**：spawnSync 真进程跑 `scripts/ledger-report.mjs`
  （C1–C10），`import.meta.url` 锚定脚本路径，tmpdir 隔离文件数据，stdin 用 spawn `input` 传；
  前端无（纯 Node CLI，无浏览器面）。
- **层级 3 文档验证**：README 示例 node 直跑逐字比对。
- **环境**：本机 Node v24 零依赖；隔离 tmpdir 数据；不触碰生产数据 / runtime 端口与 data。
- **失败判据**：任何向量输入→输出/类型/消息不符、stdout/stderr 字节不符、exit code 不符、
  或 M1–M16 任一不转红 → changes_requested；review 回路条款：任何向量不符或边界漏洞 →
  changes_requested。
- **AC 覆盖映射**：AC-2←A 组；AC-3←T/R 组；AC-4←A7–A12/A15/A16+M6–M8；AC-5←A5/A6/A12+M9/M10/M16+R1/R2/R4；
  AC-6←C1–C10（E2E）+M12/M13；AC-8←README 直跑；其余←三命令+mutation+diff 检查。

## Risks

- **R1 整数样 category 键序**（同 F007 Risks R7）：JS 对象整数样 own 键枚举前置且按数值升序
  （A14 实测 `["2","10","a"]` ≠ 纯 UTF-16 `["10","2"]`）；「UTF-16 排序」仅对非整数样键成立。
  行序真相 = `Object.keys(byCategory)`，即 operator 指定的「与 F007 byCategory 键序一致」；
  实现不得自行 re-sort（自行 sort 会让整数样键与 F007 输出分叉）。
- **R2 委托错误传播不包装**（F010 先例）：formatMoney 范围/digits、formatPercent 错误逐字传播。
  share ≥ 1e19（total 极小）在浮点聚合下天然难达（微小 total 会被大额吞没），不设专属向量；
  如真实需要再另立微 feature。
- **R3 占比固定 2 位**：`formatPercent(share, 2)` 由 operator 钉定，不受 digits 透传影响；
  `total === 0`（含 ±0）→ share 传字面量 0。
- **R4 CLI stdin 同步读**：`readFileSync(0)` 以管道/重定向为准，TTY 交互输入非目标；
  与 F007 ledger-cli（JSON 文件入口）相互独立、无端口/数据冲突。
- **R5 total 求和溢出**（completion 补记，acceptance 独立实测）：各分类金额均 < 1e19 但
  `total ≥ 1e19` 时，末行 `formatMoney(total)` 抛 RangeError（实测
  `[{a:6e18},{b:6e18}]` → `formatMoney: amount exceeds supported precision range
  (|amount| >= 1e19), got 12000000000000000000`）；CLI 侧该错误经 MT4 内嵌、exit 1。
  与 F008/F006 同属展示层守卫语义，防溢出渲染（截断/科学计数）不在范围，需要时另立
  feature（F006 先例）。

## 范围外（需要时另立 feature）

列宽对齐 / locale 化数字与日期 / 负数括号会计格式 / `--help` / 颜色 / 多币种 /
share 小数位配置 / CSV 写出。

## 状态

- kickoff + design_gate：architect @ 本分支（见 git log）；实现派发 coder-agent（TDD 必须）。
- F129 观察台账：kickoff nudge = 1（seq 272）；impl/quality 阶段补记（coder/reviewer 台账口径）——
  errata 1（A11 对表发现 → architect 裁决 @ `69044fe`）processing ~2.5min；push 遇网络抖动重试后成功；
  全程无 timeout / claim 丢失 / queued 滞留。review 回路真实触发 1 轮：changes_requested @ `a95e2fe`
  （5×P2 契约守卫缺口）→ 修复 `a93ec62`（T8–T11 / R4 / C8–C9，计数 35→42）→ 复审 approved。
- F013 knock-on（hotfix，architect 对表裁决方案 A）：C8 输入替换（total 溢出路径，got `10006998372017240000`）+ 新增 C10（F013 HM1 经 CLI parse 期 MT4 传播）；计数 42→43（18/11/4/10）；M12 红名单仍 C8（详见向量表 F013 knock-on 修订）。
