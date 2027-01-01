---
feature_ids: [F019]
related_features: [F007, F008, F014, F015, F018]
topics: [ledger, currency, multi-currency, filter, sort, cli]
doc_kind: spec
status: done
---

# F019: 多币种账目汇总的过滤与排序 sortLedgerCurrency + sort 选项 + CLI --category/--sort

> **原始诉求（operator kickoff seq 30，方向）**：基于 F018 `src/ledger-currency.js` 与 F015
> `filterLedger`，让多币种汇总/报表支持**按 category 过滤**与**按金额排序**（升序/降序、
> 稳定排序）。库 API 与 CLI `ledger-currency-report.mjs` 选项形状由 architect 设计；
> **不破坏 F018 既有默认输出与既有测试**；新增行为写清契约 + 向量 + 测试 + README/guide。
>
> **design_gate 已过：operator seq 32 拍板 1A 2A 3A 4A 5A（全部采纳推荐选项）。**
> 决议已回写契约（无「待拍板」残留）；本 doc 即设计真相。
> impl fresh 实测后如有出入按 errata 修正（F015/F018 先例）。

## Why

工具面已有「过滤原语 filterLedger（F015，组合进 F007 聚合）」与「多币种汇总
（F018，base 口径聚合 + 按币种明细）」，但两个缺口：

1. **多币种条目没有排序原语**：混币种条目的 `amount` 分属不同币种，直接 `sort` 原币数值
   是「苹果比橘子」（100 JPY vs 10 USD 谁大？）；要有可比性必须先按 base 折算。
2. **汇总/报表行序固定 UTF-16 键序**：用户看不出「哪个分类花得最多 / 哪个币种占大头」，
   报表需要可选的按金额行序（并列时回到确定性兜底序）。

过滤面不需要新代码：F015 `filterLedger` 的 entries 校验委托 `summarize`（只验证
category/amount，不拒绝额外 `currency` 键——F018 全部向量已证明带币种条目能过
summarize 委托），因此 `filterLedger(entries, { category })` → F018 各函数是**现成组合**。
本 feature 的核心新增是**排序**（条目级原语 + 聚合行选项 + CLI flag），并把过滤组合面
文档化、CLI 化。

## What

- `src/ledger-currency.js`（**仅 additive 扩展**，不改动既有导出行为）：
  - 新导出 `sortLedgerCurrency(entries, options)` → 按base 折算额升/降序的**稳定**排序，
    返回新数组（同引用、不改输入）；
  - `summarizeLedgerCurrency` / `renderLedgerCurrencyReport` 新可选 options 键
    `sort: 'asc' | 'desc'`（缺省 = F018 行为逐字节不变）：聚合行（byCategory）与
    按币种明细行（byCurrency，Q3）按 base 口径小计排序，并列回退 UTF-16 键序（Q4）。
- `scripts/ledger-currency-report.mjs`（扩展，默认路径字节不变）：新增尾置 flag
  `--category <X>`（filterLedger 委托过滤）与 `--sort <asc|desc>`；flag 语法错 → 专属
  消息 exit 2；**usage 行字节不变**（F018 C1 向量不动）。
- `test/ledger-currency-sort.test.js`（**新文件**）：F019 向量逐字 + count-lock + CLI
  spawnSync 真进程冒烟 + 变异红名单；**F018 测试文件零 diff**。
- `README.md` / `docs/guides/percent-and-money.md`：sortLedgerCurrency 段 + CLI flag 示例 +
  「过滤 → 排序 → 汇总」组合管道示例（node 直跑 / CLI 真跑逐字核验，F018 先例）。
- 本 doc + `BACKLOG.md` F019 行。
- **范围外（non-goals，显式钉定）**：不改任何既有模块/函数（F018 硬条件延续：旧 6 模块
  零 diff + 既有 461 测试全绿）；min/max 的 base 口径过滤（F015 min/max 保持原币金额语义，
  文档警示混币种陷阱）；按 currency 维度过滤；多排序键 / locale 感知比较（一律数值 +
  UTF-16）；`--sort=desc` 等号语法；`--` 终止符；stdin 模式；汇率来源扩展。

## 契约钉定（D1–D9，design_gate 定稿 @ f405e04；Q1–Q5 决议已回写，无「待拍板」残留）

### sortLedgerCurrency(entries, options)

- **D1 签名与纯度**：`sortLedgerCurrency(entries, options = {})` → **新数组**；命中的
  entry 为**同一对象引用**；**不修改输入**（任何向量调用前后输入 deep 快照不变）；
  **稳定排序**：折算额相等（含 `-0` vs `+0`、`-Infinity` 对）的条目保持输入相对序，
  升降两序皆然（ES2019 `Array.prototype.sort` 稳定保证 + 显式 tie 规则双保险）；
  空输入 → `[]`。
- **D2 校验门序（9 步，序唯一）**：
  ① entries 校验委托 `summarize`（逐字继承：`summarize:` 前缀、1-based？否——0-based
  `entries[${i}]` 先例、首错即抛，聚合结果丢弃）
  → ② options 对象门（null / 非 object → TypeError MT1；数组按 F008/F015 先例合法）
  → ③ 未知键门（允许键集合 = `{base, rates, sort}`；Object.keys 插入序全部列出 →
  RangeError MT2）
  → ④ base 类型门（非 string → TypeError MT3）
  → ⑤ base 空串门（RangeError MT4）
  → ⑥ rates 门（undefined → `{}`；null / 非 object → TypeError MT5）
  → ⑦ sort 值门（undefined = 默认 `'asc'`；非 string → TypeError MT6；非 `'asc'/'desc'`
  → RangeError MT7，`got` 取 `JSON.stringify`）
  → ⑧ 逐条 currency 门（undefined/缺失 → base，延续 F018 Q1=1A；非 string → TypeError
  MT8；`""` → RangeError MT9；首个非法索引即抛）
  → ⑨ 逐条委托 `convertCurrency(amount, { from, to: base, rates })`（错误逐字传播：
  `convertCurrency:` 前缀不 re-prefix）。
- **D3 排序语义**：输入序逐条折算得 `amounts[i]`（严格 ≤ MAX_SAFE_INTEGER 正侧门 +
  负侧字面语义 F014 R2 延续——理论上可出现 `-Infinity`）；按 `(amounts[i], 原索引)`
  排序：**比较器用关系比较（`<` / `>`）不用减法**——减法比较器在 `-Infinity` 对上产生
  NaN、属实现定义行为，关系比较器对 `±Infinity` / `-0` 均良定义（`-0 < 0` 为 false →
  tie → 输入序）；`'desc'` 仅反转主比较，tie 仍输入序（不反转）。输出 =
  `indices.map(i => entries[i])`。

### summarizeLedgerCurrency / renderLedgerCurrencyReport 的 sort 选项

- **D4 聚合行排序**：允许键集合扩展为 `{base, rates, sort}`（summarize）与
  `{base, rates, symbol, digits, sort}`（render）；sort 值门同 MT6/MT7 但前缀固定
  `summarizeLedgerCurrency`（共享 core；render 携带 summarize 前缀 = F018 D10 既有先例，
  不 re-prefix）。sort 已定义时：
  - byCategory 键序 = 分类小计（base 口径）按数值升/降序；**并列 tie → UTF-16 键序升序**
    （Q4=4A 拍板：即 F018 默认序，与「无 sort」心智连续；desc 的 tie **不反转**）；
  - byCurrency 键序 = 按 `baseAmount` 同规则（Q3=3A 拍板）；tie → 币种码 UTF-16 升序；
  - `total` 与全部数值**不变**——sort 只影响键序（行序）。
  实现 = 聚合后对键数组排序再 `Object.fromEntries`（非整数样键插入序即枚举序）。
- **D5 默认路径字节兼容 + 整数样键约束**：sort 缺省 → 键序 = F018 D5 UTF-16 排序，
  summarize 返回对象与 render 报表**逐字节等于 F018 既有向量**（RA1 等不动）。
  **整数样键**（如 category `"123"` / 币种码 `"123"`）受 JS 对象枚举规则约束：无论
  sort 与插入序如何，整数样键恒前置且按数值升序枚举——此为 JS 语义约束（F018 D5 已钉定
  前置行为），**显式钉定为契约而非 bug**，专钉向量固化（含 render 整数样键分类行前置）。
- **D6 CLI flag 语法（usage 行字节不变）**：`node scripts/ledger-currency-report.mjs
  <file.csv> <base> [rates.json] [--category <X>] [--sort <asc|desc>]`。解析规则：
  位置参数 = 首个 `--` 开头 token 之前的全部 tokens；**位置参数数 ≠2 且 ≠3 → 旧 usage
  行逐字节 + exit 2（C1 兼容）**；flag 区出现非 `--` 开头 token → 同 usage 行 exit 2；
  flag 必须前置于全部位置参数之后（`--sort desc file.csv base` = 位置参数 0 个 →
  usage exit 2）；flag 值 = 下一 token 原样（可为 `--` 开头，如 `--sort --category` →
  值 `"--category"`）；`--category` / `--sort` 之外的 flag → `unknown option: --<token>`
  exit 2；flag 缺值 → `option --<name> requires a value` exit 2；重复 flag →
  `duplicate option: --<name>` exit 2；`--sort=desc` 整体视为未知 option。
- **D7 CLI 语义分层（F018 D12 先例延续）**：CLI 只做**语法**校验（参数计数、flag 文法）
  → exit 2；**值语义**（`--sort ASC`、空串 base 等）交库门 → 包装
  `ledger-currency-report: summarizeLedgerCurrency: options.sort must be "asc" or "desc",
  got "ASC"` → **exit 1**（F018 先例：CLI 不预校验 base 字符串性）。`--category` 值恒为
  string，filterLedger 门在 CLI 路径不可触发（仍逐字委托）。应用顺序：
  `parseLedgerCurrencyCsv` →（有 `--category` 时）`filterLedger(entries, { category })`
  → `renderLedgerCurrencyReport(entries, { base, rates?, sort? })`；无 flag 时不调用
  filterLedger（纯 F018 路径）。exit 0（报表 stdout 逐字节）/ 1（数据/库错）/ 2
  （参数文法错）语义不变。
- **D8 过滤组合面（零新过滤代码）**：category 过滤 = `filterLedger(entries, { category })`
  前置于任意 F018/F019 函数（保序、同引用、浅拷贝，F015 D1 逐字）；min/max 在多币种
  上下文语义 = **原币金额**（F015 D8 逐字），文档显式警示混币种陷阱（Risks R5）。
  过滤保序 → 过滤后排序的稳定性以过滤后数组输入序为准。
- **D9 兼容硬条件（merge 硬条件，F018 模式延续）**：① 旧 6 模块
  （ledger/ledger-csv/ledger-report/currency/ledger-filter/money-format）`git diff` 零行；
  ② F018 测试文件 `test/ledger-currency.test.js` **零 diff**（F019 向量全放新文件）；
  ③ 既有 461 测试全绿；④ `src/ledger-currency.js` 既有导出签名/行为/消息不变（仅
  additive：新函数 + 新可选键）；⑤ 无新选项/flag 的全部路径输出逐字节 = F018。

## 消息钉定表（逐字；`${i}` = 0-based 索引（F018 先例）；`got` 格式逐条钉定）

| ID | 位置 | 消息（逐字） | 类型 |
|----|------|--------------|------|
| MT1 | sortLedgerCurrency options 对象门 | `sortLedgerCurrency: options must be an object (if provided), got ${options === null ? 'null' : typeof options}` | TypeError |
| MT2 | sortLedgerCurrency 未知键门 | `sortLedgerCurrency: unknown option key(s): ${keys.map(JSON.stringify).join(', ')}` | RangeError |
| MT3 | base 类型门 | `sortLedgerCurrency: options.base must be a string` | TypeError |
| MT4 | base 空串门 | `sortLedgerCurrency: options.base must be a non-empty string` | RangeError |
| MT5 | rates 门 | `sortLedgerCurrency: options.rates must be an object` | TypeError |
| MT6 | sort 类型门 | `sortLedgerCurrency: options.sort must be a string` | TypeError |
| MT7 | sort 值门 | `sortLedgerCurrency: options.sort must be "asc" or "desc", got ${JSON.stringify(sort)}` | RangeError |
| MT8 | currency 类型门 | `sortLedgerCurrency: entries[${i}].currency must be a string (got ${String(currency)})` | TypeError |
| MT9 | currency 空串门 | `sortLedgerCurrency: entries[${i}].currency must be a non-empty string` | RangeError |
| MT10 | core sort 类型门（summarize/render 共用） | `summarizeLedgerCurrency: options.sort must be a string` | TypeError |
| MT11 | core sort 值门（summarize/render 共用） | `summarizeLedgerCurrency: options.sort must be "asc" or "desc", got ${JSON.stringify(sort)}` | RangeError |
| MT12 | CLI 未知 flag | `ledger-currency-report: unknown option: ${token}` | exit 2 |
| MT13 | CLI flag 缺值 | `ledger-currency-report: option --category requires a value` / `option --sort requires a value` | exit 2 |
| MT14 | CLI 重复 flag | `ledger-currency-report: duplicate option: ${flag}` | exit 2 |
| MT15 | CLI 位置参数计数错 / flag 区杂散 token / flag 前置 | F018 usage 行**逐字节不变**：`usage: node scripts/ledger-currency-report.mjs <file.csv> <base> [rates.json]` | exit 2 |

委托逐字（不 re-prefix、不包装）：`summarize: …`（entries 校验）、
`convertCurrency: …`（折算）、`filterLedger: …`（CLI `--category` 理论面，实际不可触发）。
CLI 包装前缀 `ledger-currency-report: ` 仅一层（F018 D12 先例）。

## 向量表（定稿 60 条 = S-A 12 / S-T 8 / S-R 10 / SA-A 5 / SA-R 5 / RA-A 3 / K-A 4 / CLI 13；impl fresh 实测见 errata 1–3）

### sortLedgerCurrency 接受 S-A1–A12（12 条）

- S-A1 混币种 asc：CNY/USD/JPY + rates → 折算额升序（手算值逐字）
- S-A2 同数据 desc：精确逆序
- S-A3 稳定性 asc：等折算额（不同币种经 rates 折算相等）保持输入序
- S-A4 稳定性 desc：tie 仍输入序（**不反转**）
- S-A5 `-0` vs `+0` tie → 输入序（asc/desc 各一条）
- S-A6 `-Infinity` 对（F014 负侧字面语义构造）→ tie → 输入序；比较器无 NaN
- S-A7 缺 currency → base（恒等短路，无需 rates）
- S-A8 同币种恒等短路：rates 缺失仍可排
- S-A9 空数组 → `[]`
- S-A10 单元素恒等
- S-A11 新数组 + 同引用 + 输入 deep 快照不变（前后对照）
- S-A12 默认 sort 缺省 = asc（与显式 `'asc'` 逐字同结果）

### sortLedgerCurrency 拒绝 S-T1–T8 / S-R1–R10（8 + 10 条）

- S-T1 entries 非数组（summarize 逐字）；S-T2 entry 非 object；S-T3 category 非法；
  S-T4 amount 非有限（summarize 逐字，含 NaN/Infinity）；S-T5 options null；
  S-T6 options 非对象（string/number）；S-T7 base 非string（MT3）；S-T8 sort 非string
  （MT6，含 null/数字/布尔）
- S-R1 未知键（单/多、插入序列出）；S-R2 base 空串（MT4）；S-R3 rates null（MT5）；
  S-R4 rates 非对象（MT5）；S-R5 sort 非法值（MT7：`"ASC"`/`"ascending"`/`"desc "` 精确
  匹配无 trim）；S-R6 currency 非string（MT8）；S-R7 currency 空串（MT9）；
  S-R8 convertCurrency 缺失汇率逐字（`convertCurrency: missing exchange rate "USD" -> "CNY"`）；
  S-R9 convertCurrency rate 非法逐字；S-R10 门序守卫：①→②（entries 先于 options）、
  ③→⑧（未知键先于 currency）、⑦→⑧（sort 门先于 currency 门）

### summarize / render sort 选项（SA-A 5 / SA-R 5 / RA-A 3 条）

- SA-A1 byCategory asc 值序（含并列 tie → UTF-16）；SA-A2 desc 主序反转 + tie 不反转；
  SA-A3 byCurrency 按 baseAmount 同规则（Q3=A）+ tie 币种码 UTF-16；SA-A4 total 与数值
  不变（仅键序变化，deep 对照）；SA-A5 整数样键 JS 前置专钉（category `"123"` +
  sort desc → 整数样键仍前置）
- SA-R1 sort 类型（MT10）；SA-R2 sort 非法值（MT11）；SA-R3 render 携带
  `summarizeLedgerCurrency` 前缀（不 re-prefix，F018 D10 先例）；SA-R4 未知键门仍列出
  非 {base,rates,sort} 键；SA-R5 默认路径字节兼容（无 sort 时 render 输出 = F018 RA1
  逐字节 + summarize 键序 = UTF-16）
- RA-A1 render sort asc/desc 行序（分类区 + 币种区，字节钉定）；RA-A2 render + 整数样
  键前置字节钉定；RA-A3 render + symbol/digits 与 sort 正交组合字节钉定

### 组合面 K-A1–A4（4 条）

- K-A1 `filterLedger(entries, {category}) → summarizeLedgerCurrency`（过滤集聚合正确）
- K-A2 `filterLedger → sortLedgerCurrency`（稳定性以过滤后序为准）
- K-A3 `filterLedger → renderLedgerCurrencyReport`（报表 = 过滤集）
- K-A4 `filterLedger → sortLedgerCurrency → renderLedgerCurrencyReport` 全管道
  （README/guide 示例同源，node 直跑逐字）

### CLI C1–C13（13 条，spawnSync 真进程）

- C1 无 flag 默认路径 = F018 输出**逐字节**（兼容锚）
- C2 `--category` 过滤生效（报表 = 过滤集，exit 0）；C3 `--category ""` 空查询 →
  空分类区报表逐字节 exit 0
- C4 `--sort asc` / C5 `--sort desc` 报表字节钉定
- C6 `--category X --sort desc` + rates.json 组合 exit 0 字节钉定
- C7 未知 flag `--foo` → MT12 exit 2；C8 `--sort=desc` → MT12（整体视为未知）
- C9 `--category` 缺值 / `--sort` 缺值 → MT13 exit 2；C10 重复 flag → MT14 exit 2
- C11 flag 前置（`--sort desc file.csv base`）→ usage 行逐字节 exit 2；C12 flag 区杂散
  token（`file base --sort desc extra`）→ usage 行逐字节 exit 2
- C13 `--sort ASC` 值语义 → exit 1 + `ledger-currency-report: summarizeLedgerCurrency:
  options.sort must be "asc" or "desc", got "ASC"` 逐字（D7 分层）

### 变异拟定 MS1–MS10（隔离副本逐个应用 → 红名单核对 → 还原复绿）

> 实测红名单与拟定差异见 errata 2（隔离 `/tmp` 副本逐个应用、跑新测试文件后还原，66/66 复绿）。

| ID | 变异 | 预期红名单（拟定；实测见 errata 2） |
|----|------|------------------|
| MS1 | 条目排序用原币 amount（跳过折算） | S-A1/S-A2/S-A3/C4/C5 |
| MS2 | 排序不稳定（tie 反转输入序） | S-A3/S-A4/S-A5/S-A6 |
| MS3 | desc 时 tie 一并反转 | S-A4/SA-A2 |
| MS4 | sort 值门移除（非法值静默按默认） | S-R5/SA-R2/C13 |
| MS5 | 聚合行 tie-break 改为 UTF-16 反转 | SA-A1/SA-A2 |
| MS6 | byCurrency 不参与排序 | SA-A3/RA-A1 |
| MS7 | CLI `--category` 静默忽略 | C2/C3/C6/K-A4 |
| MS8 | CLI 重复 flag 采纳最后一个 | C10 |
| MS9 | 条目排序原地修改输入数组 | S-A11 |
| MS10 | 默认路径（sort 缺省）改键序 | S-A12 兼容锚 + F018 RA1（跨文件，新文件内以本地默认字节向量守护） |

## 旧 API 兼容（operator 点名硬条件，钉定）

- 既有 461 测试全绿 = merge 硬条件（F018 先例延续）；F018 测试文件零 diff；
  旧 6 模块零 diff；`src/ledger-currency.js` 仅 additive。
- F018 全部 69 向量 + CLI C1–C9 行为与字节不动；usage 行不动（C1）。
- 新键 `sort` / `--category` / `--sort` 与既有向量零交集（kickoff 已核对：既有测试无
  `sort`/`order` 键使用）。

## 测试设计（层级 / 真实入口 / 数据环境 / 失败判据 / AC 映射）

- **层级与真实入口**：
  - unit = `node:test`（新文件 `test/ledger-currency-sort.test.js`）：库 API 真实入口
    （npm test 全量即回归入口，F002/F003/F008/F011/F015 先例）；
  - E2E = `node:child_process.spawnSync` 真进程跑
    `node scripts/ledger-currency-report.mjs`（用户真实入口，exit code + stdout/stderr
    逐字节断言，F018 C1–C9 先例）；
  - 前后端面：本项目无前端；后端面 = 库 + CLI 两入口全覆盖。
- **数据与环境**：临时目录 fresh CSV/rates fixtures（每用例独立，不复用全局夹具）；
  worktree `/home/ming/agent/SuperFinaceTeam-f019` 隔离；不碰 runtime 端口（3005/3014）
  与 data；变异测试在隔离 `/tmp` 副本逐个应用（reviewer F018 先例），不动被审分支。
- **失败判据**：任一向量红；count-lock 四处不一致（本 doc 向量表标题与计数 / 新测试文件头注 /
  新测试文件 count-lock 测试 / README 模块段提及数）；F018 兼容锚（C1 字节、默认路径）红；
  变异红名单与契约不符（多红 / 少红 / 错位）；既有 461 任一红。
- **count-lock（定稿 60）**：新测试文件内置 count-lock 测试（F018 先例）：向量总数、分组计数
  **60 = 12 + 8 + 10 + 5 + 5 + 3 + 4 + 13**（S-A/S-T/S-R/SA-A/SA-R/RA-A/K-A/C）与本文档
  向量表标题四处一致；impl 定稿已同步（errata 1）。
- **AC 覆盖映射**：AC-1←S-A1/A2；AC-2←S-A3/A4/A5/A6（MS2/MS3 红）；AC-3←S-A9/A10/A11；
  AC-4←S-T1–T8/S-R1–R10（含门序守卫）；AC-5←SA-A1/A2（MS5 红）；AC-6←SA-A3（MS6 红）；
  AC-7←SA-R5/RA-A3 兼容锚 + C1（MS10 红）；AC-8←SA-A5/RA-A2；AC-9←RA-A1/SA-R3；
  AC-10←K-A1–A4 + README/guide fresh；AC-11←C2–C13（MS7/MS8 红）；AC-12←旧 6 模块零
  diff + F018 测试文件零 diff + 既有 461 全绿（fresh 三命令）。

## Acceptance Criteria（验收即按此逐条取证）

- [x] **AC-1** sortLedgerCurrency 混币种按 base 折算额升/降序正确（期望值手算逐字钉定）
  —— S-A1（asc：j5/u7/c9/e16）/ S-A2（desc 精确逆序）。
- [x] **AC-2** 稳定排序：等折算额（含 `-0`/`+0`、`-Infinity` 对）在 asc/desc 下均保持输入序
  —— S-A3/S-A4/S-A5/S-A6（关系比较器，无 NaN）；MS1/MS2/MS3 实测转红。
- [x] **AC-3** 纯度：新数组、同引用、不改输入、空输入 → `[]`
  —— S-A9/S-A10/S-A11；MS9（原地修改）实测转红。
- [x] **AC-4** sortLedgerCurrency 九步门序唯一，summarize/convertCurrency 错误逐字传播
  —— S-T1–T8/S-R1–R10（含 S-R10 三向门序守卫）；MS4 → S-R10 等转红。
- [x] **AC-5** summarize `sort` 选项：byCategory 值序 + tie UTF-16（desc tie 不反转）
  —— SA-A1/SA-A2；MS5（tie 反转）实测转红。
- [x] **AC-6** byCurrency 按 baseAmount 同规则排序（Q3 决议）
  —— SA-A3（asc/desc + tie 币种码 UTF-16）；MS6（byCurrency 不排序）实测转红。
- [x] **AC-7** 默认路径字节兼容：无 sort 的 summarize/render 输出 = F018 既有向量逐字节
  —— SA-R5（F018 RA1 字节 + UTF-16 键序；含 `sort: undefined`）/ K-A1 / K-A3 / C1；MS10 实测转红（含 F018 旧测试文件 A9/RA1/RA3/C5/C6）。
- [x] **AC-8** 整数样键 JS 前置约束钉定且有专钉向量
  —— SA-A5（category `"123"` desc/asc 恒前置）/ RA-A2（category 与 currency `"123"` render 字节钉定）。
- [x] **AC-9** render 行序生效；render 的 sort 门消息携带 `summarizeLedgerCurrency` 前缀
  —— RA-A1/RA-A3；SA-R3（类型 MT10 + 值 MT11 两门均 `summarizeLedgerCurrency:` 前缀不 re-prefix）。
- [x] **AC-10** 组合面：filterLedger → (sortLedgerCurrency) → summarize/render 管道向量 +
  README/guide 示例 node 直跑 / CLI 真跑逐字一致
  —— K-A1–K-A4；README/guide 示例本轮 fresh node 直跑与 CLI 真跑逐字核验（见实施记录）。
- [x] **AC-11** CLI：`--category`/`--sort` 生效；flag 文法错逐字 exit 2（usage 行字节不变）；
  值语义错 exit 1 逐字
  —— C1–C13（C1 兼容锚；C2–C6 功能；C7–C12 文法；C13 值语义）；MS7/MS8 实测转红。
- [x] **AC-12** 兼容硬条件全部成立（D9 五条，fresh 命令取证）
  —— 旧 6 模块零 diff；`test/ledger-currency.test.js` 零 diff；`npm test` 527/527（461 既有 + 66 新增）；`src/ledger-currency.js` 仅 additive；无 flag 路径字节不变（C1/SA-R5）。

## 开放问题处置（design_gate 已过——operator seq 32 拍板 **1A 2A 3A 4A 5A 全部采纳推荐选项**）

- **Q1 排序口径 → 1A**：按 **base 折算额**排序——混币种可比（先 convertCurrency 折算
  再比）；同币种条目走 F014 恒等短路，折算额 = 原币额（行为退化为原币序）；缺 currency
  视为 base（F018 Q1=1A 延续）。
- **Q2 交付面 → 2A**：三面齐做——① 条目级新原语 `sortLedgerCurrency`（库面可组合，
  稳定排序最可测）② summarize/render 的 `sort` 选项（聚合行/明细行按金额排序）
  ③ CLI `--sort`。
- **Q3 byCurrency 明细行 → 3A**：参与排序——按 `baseAmount` 同规则（tie → 币种码
  UTF-16），报表两个区一致按金额序。
- **Q4 并列 tie-break → 4A**：UTF-16 键序升序兜底——即 F018 默认序：「无 sort = 默认序，
  有 sort 且并列 = 回到默认序」心智连续，确定性不依赖输入序；desc 的 tie 不反转。
- **Q5 CLI 过滤面 → 5A**：CLI 只加 `--category`；min/max 留库面组合 + 文档警示
  「F015 min/max = 原币金额口径，混币种下比较需先自行折算」（Risks R5）。

决议已回写 D1–D9 / What / 消息表 / 向量表（无「待拍板」残留）；impl 由 coder 按本契约 TDD 实现。

## Risks

- **R1 整数样键排序受 JS 枚举约束**：整数样 category/币种码恒前置且数值升序枚举，sort
  无法重排——显式钉定为 JS 语义契约 + 专钉向量（SA-A5/RA-A2），文档写明，验收不按 bug 处理。
- **R2 负侧 `-Infinity`（F014 R2 字面语义延续）**：极端 rates 可使折算额溢出为
  `-Infinity` 进入比较器——关系比较器（D3）保证良定义；`-Infinity` 对 tie → 输入序，
  专钉向量 S-A6。
- **R3 CLI 位置参数与 flag 混排歧义**：钉定单一规则「位置参数必须整体前置于全部 flag，
  flag 区杂散 token = usage 错」+ C11/C12 向量固化。
- **R4 `sort` 选项名与未来扩展**：本期 `sort` 只收 `'asc'|'desc'` 字符串；未来如需多键
  排序只能新增选项名（如 `sortBy`），存在形状演进限制——记入 Risks，本期不做多键。
- **R5 min/max 原币口径陷阱**：F015 min/max 在多币种组合下按原币金额比较——文档显式
  警示，CLI 不暴露（Q5=A），不静默换算。

## 基线（kickoff fresh）

- main @ `7835db8`（= origin/main，PR #35 truth sync 后）：`npm test` → 461/461 全绿
  （2027-01-01 fresh，cwd `/home/ming/agent/SuperFinaceTeam`）。
- 工位：worktree `/home/ming/agent/SuperFinaceTeam-f019`，分支
  `feature/F019-multi-currency-filter-sort`（base main `7835db8`）。
- Node v24.19.0（稳定 sort 保证 ≥ ES2019）。
- 兼容预检：既有 F018 测试/CLI 无 `sort`/`order` options 键占用（grep 核对，安全 additive）。

## 实施记录（impl / quality_gate）

- **工位**：worktree `/home/ming/agent/SuperFinaceTeam-f019`，分支 `feature/F019-multi-currency-filter-sort`，base main `7835db8`，spec `f405e04` + 指针回填 `a129107`。
- **TDD RED**：先落 `test/ledger-currency-sort.test.js`（60 向量 + 5 补充守卫 + count-lock）→ `node --test test/ledger-currency-sort.test.js` 因缺 `sortLedgerCurrency` export 失败（exit 1；既有 461 仍绿）。
- **GREEN**：`node --test test/ledger-currency-sort.test.js` → 66/66 pass（60 向量 + 5 守卫 + 1 count-lock）；`npm test` → **527/527** pass（36 suites，461 既有 + 66 新增）；`npm run check` → 31 file(s) OK（acceptance 修正：实施记录原记 30，新增测试文件后实为 31，reviewer P3①）；`npm run build` → OK；`git diff --check` clean。
- **兼容硬条件实测**：`git diff 7835db8 -- test/ledger-currency.test.js src/ledger.js src/ledger-csv.js src/ledger-report.js src/currency.js src/ledger-filter.js src/money-format.js` = 0 行；`src/ledger-currency.js` 仅 additive（新导出 + 新可选键 `sort`；既有导出行为/消息不变）。
- **向量数据（验收可独立复算）**：库向量用 `R = { USD:{CNY:7}, EUR:{CNY:8}, JPY:{CNY:0.5} }`；S-A 用 4 条混币种条目（u7/e16/j5/c9）与稳定组（first/second/third 均 7，big 21）；SA/RA 用 MIX（b7/a14/c8/d8，total 37；byCurrency USD{3,21}/CNY{8,8}/EUR{1,8}）；K 管道用 food/travel 5 条（food 过滤集 total 36，byCurrency USD{4,28}/CNY{7,7}/JPY{2,1}）；CLI 夹具与 C1–C13 字节见测试文件。
- **文档示例核验**：README 与 guide 新增/更新示例（sortLedgerCurrency、summarize/render sort、K 管道、CLI flags 与错误）均经 node 直跑与 CLI 真进程逐字比对通过。
- **变异实测（MS1–MS10 全部转红，隔离 `/tmp/f019-mut` 副本；逐条红名单见 errata 2）**：还原后 66/66 复绿；MS10 另在隔离副本跑 F018 旧测试文件确认 A9/RA1/RA3/C5/C6 红。

## 修订注记（errata）

- **errata 1（向量计数定稿 60，拟定 ~58）**：kickoff/定稿向量表标题记「拟定 ~58 条」，
  按实际枚举定稿 **60 = S-A 12 + S-T 8 + S-R 10 + SA-A 5 + SA-R 5 + RA-A 3 + K-A 4 + CLI 13**；
  count-lock 四处同步（本 doc 向量表标题 / 测试文件头注 / 测试 count-lock / README 模块段提及）。
  各向量 ID 与分组不变，非契约变更。
- **errata 2（MS1–MS10 实测红名单修正；隔离副本逐个应用后还原复绿）**：
  - MS1（sortLedgerCurrency 比较器用原币 amount）→ **S-A1/S-A2/S-A3/S-A4/S-A6/S-A11/S-A12/K-A2/K-A4**（拟定 S-A1/S-A2/S-A3/C4/C5；CLI C4/C5 走 render 聚合排序不经过 sortLedgerCurrency，故不红；S-A11/S-A12/K 管道为额外实际红）
  - MS2（sortLedgerCurrency tie 反输入序）→ **S-A3/S-A4/S-A5/S-A6/K-A2/K-A4**（拟定 S-A3–A6；额外 K 管道 tie 稳定断言）
  - MS3（desc tie 一并反转，两比较器）→ **S-A4/S-A5/S-A6/SA-A2/SA-A3/RA-A1/K-A4**（拟定 S-A4/SA-A2；额外 desc tie 全部守卫）
  - MS4（sort 值门 MT7/MT11 移除）→ **S-R5/S-R10/SA-R2/SA-R3/C13**（拟定 S-R5/SA-R2/C13；额外 S-R10 ⑦→⑧ 门序与 SA-R3 render 值门前缀）
  - MS5（聚合行 tie-break UTF-16 反转）→ **SA-A1/SA-A2/SA-A3/RA-A1**（拟定 SA-A1/SA-A2；额外 byCurrency tie 与 render 字节）
  - MS6（byCurrency 不参与排序）→ **SA-A3/RA-A1/K-A4/C5/C6**（拟定 SA-A3/RA-A1；额外 K 管道与 CLI desc）
  - MS7（CLI `--category` 静默忽略）→ **C2/C3/C6**（拟定 C2/C3/C6/K-A4；K-A4 为库管道不经 CLI，不受影响）
  - MS8（CLI 重复 flag 采纳最后一个）→ **C10**（与拟定一致）
  - MS9（sortLedgerCurrency 原地修改输入数组）→ **S-A1/S-A2/S-A4/S-A6/S-A7/S-A11/K-A2**（拟定 S-A11；原地修改还破坏共享向量数据与 K-A2 过滤后数组不变断言 → 下游额外红）
  - MS10（core sort 缺省默认键序反转）→ **SA-R5/K-A1/K-A3/C1**（拟定 S-A12 + F018 RA1 + 本地默认字节；S-A12 为 sortLedgerCurrency 默认 asc，不受 core 默认键序变异影响；跨文件 F018 旧测试实测 **A9/RA1/RA3/C5/C6** 红，证明 doc/local 默认字节锚有效）
- **errata 3（MT14 `${flag}` 实参形态钉定）**：CLI 重复 flag 消息中 `${flag}` 取带 `--`
  前缀的 token（`ledger-currency-report: duplicate option: --category` / `--sort`），
  与 MT12/MT13/MT14 措辞一致；C10 逐字断言。
- **errata 4（reviewer P3② 边界记录，stance=accept，不改代码）**：病态输入「数组 options
  带自有 `base` 属性」（如 `const opts = []; opts.base = 'CNY'`）→ 未知键门通过（自有键
  合法）→ base/rates 门通过 → **sort 值门报 `sortLedgerCurrency: options.sort must be a
  string`（TypeError MT6）**：数组继承的 `Array.prototype.sort` 方法使 `options.sort`
  解析为 function 非 string。纯 `[]`（无自有键）行为不变：base 门先行报 MT3。无现实
  调用者，acceptance 亲测复现（隔离 clone @ `9ad70c0`），记录在案不修。

## Acceptance Record（completion）

结果：**通过**。环境：隔离 fresh clone `/tmp/f019-acceptance`（HEAD
`9ad70c007d5312eede6df1102d63c44eefca22de` = origin/main = PR #36 merge commit），acceptor
独立于实现 coder 执行。

| 验证面 | 命令 / 操作 | 结果 |
|---|---|---|
| 全量回归 | 隔离环境 `npm test` @ `9ad70c0` | exit 0，**527/527**（36 suites；F018 测试文件零 diff ⇒ 461 既有 + 66 新增）；`npm run check` 31 文件 OK；`npm run build` OK；`git diff --check` clean |
| D9 兼容硬条件 | `git diff 7835db8 HEAD -- 旧 6 模块 + test/ledger-currency.test.js` | 0 行；`src/ledger-currency.js` 4 导出（3 既有 + sortLedgerCurrency，仅 additive） |
| 真实入口 CLI 旅程（fresh fixtures） | `ledger-currency-report.mjs`：C1 无 flag = F018 字节一致；C2 `--category a`（过滤集 Total ¥28.00）；C3 `--category ""` 空集最小报表；C4/C5 `--sort asc/desc` 双区行序（手算 2<28 / 28>2）；C6 过滤+desc 组合（a=7+16=23，byCurrency EUR16>USD7）；C13 `--sort ASC` exit 1 逐字 | C1–C6/C13 全部逐字节符合契约 |
| CLI 文法错 | C7 `--foo` / C8 `--sort=desc` → `unknown option: <token>` exit 2；C9 缺值 / C10 重复 → MT13/MT14 exit 2；C11 flag 前置 / C12 杂散 token / 1 参数 → usage 行逐字节不变 exit 2 | 文法/语义分层（D6/D7）成立 |
| 独立库向量抽检 | 39 项自算断言（期望值取自本 doc 契约 + errata，不取自测试文件）：S-A1–A12（含 -Infinity 对 tie、纯度、默认=asc）、S-T/S-R 拒绝（MT1–MT9 逐字 + S-R10 三向门序探针）、SA/RA（MIX 手算 total 37、tie UTF-16 desc 不反转、整数样键前置、render 前缀不 re-prefix、SA-R5 RA1 字节）、K-A1–A4（food 过滤集 total 36 手算） | **39/39 PASS** |
| 文档示例核验（愿景守护③） | README `data2.csv --sort desc` 字节 diff + guide 管道示例 / sortEntries asc/desc / F018 回归示例 node 直跑 | README 逐字节一致；guide 7/7 MATCH（含 F018 三例不变） |
| 独立变异抽测 | MS3/MS7/MS9 隔离副本逐个应用，跑新测试文件后还原 | MS3 红名单 **S-A4/S-A5/S-A6/SA-A2/SA-A3/RA-A1/K-A4 与 errata 2 精确一致**（7 红/59 绿）；MS7 核心 C2/C3/C6 红（另 2 条补充守卫红，patch 形态差异，MS1 先例已钉定该依赖）；MS9 核心 S-A1/S-A11/K-A2 红（9 红，同 patch 形态超集）。还原后 66/66 复绿、`git diff` 空 |
| AC×12 | 逐条对照 Acceptance Criteria 勾选与向量映射 | 全部满足，无 gap |

愿景守护（acceptor 独立核验）：① 旧 API 零改动（D9-①② diff 空）；② 既有 461 测试全绿
（隔离环境 527/527 fresh）；③ README/使用指南 F019 示例真实可核验（逐字节/逐字比对通过）。
用户可见旅程：混币种 CSV → `--category` 过滤 / `--sort` 排序 → 一条命令得到按金额行序的
base 总额与币种明细，真实入口全旅程走通。

P3 处置：① doc `30→31 file(s)` 已随本 truth sync 修正（:343）；② errata 4 记录在案
（acceptance 亲测复现），不改代码。

**状态链**：implemented → verified locally（coder quality_gate @ `da7961c`）→ merged
（PR #36 @ `9ad70c0`）→ **accepted（本 record）**；不声称 live（无 runtime 激活面，
`main` ≠ live）。
