---
feature_ids: [F013]
related_features: [F003, F006, F008]
topics: [utility, parsing, money, hotfix, behavior]
doc_kind: spec
status: done
---

# F013: fix/hotfix — parseMoney 安全整数范围门（方向 operator seq 302 拍板）

> **缺陷报告（operator 复现，main @ `5e2d287`，本稿 fresh 复核一致）**：
> `parseMoney('9,007,199,254,740,993')` → `9007199254740992`（输入 …993 → 结果 …992，**静默丢精度**）；
> `parseMoney('9007199254740991.5')` → `9007199254740992`（IEEE tie-to-even 上取，超出安全整数）。
> 现有溢出防线只查 `Number.isFinite`，`(MAX_SAFE_INTEGER, 1e308)` 的有限大数全部静默返回。
>
> **operator 决策**：金额解析不得静默返回与输入不同的数值。结果/整数部分超过
> `Number.MAX_SAFE_INTEGER`（9007199254740991）→ `RangeError`（与既有「溢出 → RangeError」一致）；
> `parseMoney('9,007,199,254,740,991')` → `9007199254740991` 仍接受。
>
> **hotfix lane（operator seq 302 指定，不因修 bug 跳过）**：分支 / commit / PR title 含
> `fix/hotfix`；非作者 review；**非作者 merge（coder 禁止 self-merge，交 acceptor）**；
> 建 2 周升级 review 任务（keep / tune / rollback，due = merge + 14d）。

## Why

F003 parseMoney 的溢出防线（D5）只覆盖 Infinity（309 位 9 → Infinity）。安全整数区
（|value| ≤ 2^53−1 = 9007199254740991）之外、1e308 之内的金额，`Number()` 静默舍入成
另一个数——金融域「金额解析不得说谎」的底线被击穿。本 hotfix 补上安全整数范围门，
与 F006（formatPercent 1e19 展示层守卫）同构：明确拒绝，不静默产出垃圾值。

## What

- `src/money.js`：有限防线之后新增守卫（1 行判断 + 1 条新消息）
- `test/money.test.js`：追加 HA1–HA6 / HR1–HR8 逐字断言 + 顺序守卫
- `docs/features/F003-money-parse.md`：解析语法第 7 步追加安全整数门 + 向量追加
  （接受 15→21 / 拒绝 32→40）+ 修订注记（保留历史轨迹，F006 R2 先例）
- `README.md` money 段语法/错误注记同步
- `docs/guides/percent-and-money.md` parseMoney 抛错规则表 + 边界注记同步
  （使用入口一致性，F008 rework 教训）
- `BACKLOG.md` F013 行；本 doc

### 守卫与顺序钉定（D1–D6，定稿）

- **D1 守卫定义**：有限防线（`Number.isFinite` 门）**之后**、符号应用之前，
  `value > Number.MAX_SAFE_INTEGER` → throw（`value` 为剥离符号/逗号后的非负幅值，
  覆盖正负两侧——负号在 return 时才应用）。
- **D2 顺序不变**：309 位 → Infinity 仍走既有 `number overflow` 消息（有限门在前，
  M5 顺序守卫钉定）；本门只捕「有限但超安全整数」。
- **D3 边界**：`|解析值| = 9007199254740991`（恰 MAX_SAFE_INTEGER）接受（operator 指定，
  HA1–HA5 五条路径）；`> ` 拒绝。
- **D4 分数就近**：整数部分恰为 MAX 时按 IEEE-754 就近舍入——分数 < 0.5 下取仍 ≤ MAX
  接受（HA6，`9007199254740991.2 → 9007199254740991` fresh 实测）；分数 ≥ 0.5
  （含 tie-to-even 的 `.5`）上取 > MAX 拒绝（HR4 / HR7 fresh 实测）。
  不做字符串级整数比较，钉定 Number 解析语义（R1）。
- **D5 行为变化声明**：`(MAX_SAFE_INTEGER, 1e308)` 的有限大数从「静默返回」改为
  `RangeError`（HR8 例证 `1e16`）——守卫意图内的行为变化，非回归。
- **D6 下游影响**：`parseLedgerCsv`（F010）金额字段委托 parseMoney——CSV 金额超界 →
  委托 RangeError 逐字传播（既有 D5 语义不变，ledger-report CLI exit 1）；
  `formatMoney` / `summarize` / `renderLedgerReport` 不经 parseMoney，不受影响。

### 新消息钉定（HM1，唯一新增，逐字）

```
parseMoney: amount exceeds safe integer range in ${JSON.stringify(text)}
```

风格与既有 `parseMoney: number overflow in "..."` 一致（携带原始入参 JSON 形态）。
既有 MT 全部不变。

### 向量表（HA / HR，fresh 实测钉定 @ main 5e2d287，三方唯一对表基准）

**接受追加 HA1–HA6**（F003 表随 impl 并入，计数 15→21）：

| ID | 输入 | 期望返回 | 备注 |
|---|---|---|---|
| HA1 | `"9,007,199,254,740,991"` | `9007199254740991` | operator 指定仍接受；恰 MAX（千分位路径） |
| HA2 | `"9007199254740991"` | `9007199254740991` | 无分组合法 |
| HA3 | `"-9007199254740991"` | `-9007199254740991` | 负侧恰 MAX |
| HA4 | `"(9,007,199,254,740,991)"` | `-9007199254740991` | 括号负数恰 MAX |
| HA5 | `"¥9007199254740991"` | `9007199254740991` | 币种恰 MAX |
| HA6 | `"9007199254740991.2"` | `9007199254740991` | 分数 < 0.5 就近下取仍 ≤ MAX（D4） |

**拒绝追加 HR1–HR8**（全部 `RangeError` = HM1 逐字；计数 32→40）：

| ID | 输入 | 备注 |
|---|---|---|
| HR1 | `"9,007,199,254,740,993"` | operator 复现 1（…993 静默 → …992） |
| HR2 | `"9007199254740993"` | 无分组同侧 |
| HR3 | `"9007199254740992"` | = 2^53，第一个不可安全表示的整数（> MAX） |
| HR4 | `"9007199254740991.5"` | operator 复现 2（tie-to-even 上取 → …992 > MAX） |
| HR5 | `"-9007199254740993"` | 负侧（解析值 −…992，abs > MAX） |
| HR6 | `"(9007199254740992)"` | 括号负侧 |
| HR7 | `"9007199254740991.99"` | 分数 ≥ .5 上取越界（D4） |
| HR8 | `"10000000000000000"` | 1e16（17 位）：守卫前静默返回大数的代表性向量（D5） |

既有 32 拒绝 + 15 接受向量全部不变、保持绿（回归面）。

### Mutation 计划（M1–M5，全部转红留证后还原）

| M | 变异 | 预期红灯 |
|---|---|---|
| M1 | 删安全整数门 | HR1–HR8 + C10 knock-on 转绿接受 → **fail 9**（设计时点估 8，未含 C10 knock-on；以实测为准，见下方实测注记） |
| M2 | 阈值 `>` → `>=` | HA1–HA6 + C8 恰 MAX 接受向量红 → **fail 7**（设计时点估 5，未含 HA6 解析值恰 MAX 与 C8 knock-on；以实测为准，见下方实测注记） |
| M3 | 守卫移到符号应用后、只查带符号 `result > MAX`（丢幅值语义） | HR5 / HR6 漏 → fail 2 |
| M4 | 破坏 F001 sum（`a+b → a-b`） | 既有回归探针红 |
| M5 | 守卫移到有限防线**之前** | 309 位 Infinity 命中新消息 → 既有 309 位向量消息断言红 → fail 1（D2 顺序守卫） |

doc 计划以实测为准；红灯数与目标向量不符时如实记录（F008 M8 先例）。

> **实测红灯（impl fresh 复跑，含 C8/C10 knock-on 同步后 final tree；doc 计划以实测为准）**：
> M1 → fail 9（HR1–HR8 + C10——C10 经 CLI 期望 HM1，删门后落渲染期 formatMoney MT4）；
> M2 → fail 7（HA1–HA6 + C8——HA6 解析值恰等于 MAX，`>=` 同样拒绝；C8 夹具每行恰 MAX，`>=` 在 parse 期即命中 HM1）；
> M3 → fail 2（HR5 / HR6）；M4 → fail 3（F001 既有）；M5 → fail 1（F013 顺序守卫测试：309 位 Infinity 消息变 HM1）；
> F012 守卫复跑 M12 → fail 1（仅 C8：render 移出 try 变未捕获栈；C10 位于 parse 期 try 内不受影响，M12 红名单仍 C8）。

### 修订注记（F012 knock-on 对表裁决，方案 A）

- **对表发现（coder）**：本 hotfix 守卫落地后，F012 `test/ledger-report.test.js` 的 C8 夹具
  `a,10000000000000000000\n` 经 `ledger-report` CLI 在 **parse 期**即被 F013 守卫拒绝
  （`parseMoney: amount exceeds safe integer range in "10000000000000000000"`），不再是渲染期
  `formatMoney` MT4（`got 10000000000000000000`）——C8 期望与 F013 AC-4（全回归）/ AC-8（diff 边界）
  冲突，需裁决。
- **architect 裁决（方案 A）**：C8 既钉「渲染期 MT4 经真实 CLI 入口」契约，F013 后 CLI 路径下
  单 amount > MAX 在 parse 期即拒，渲染期 `formatMoney` MT4 唯一可达形态 = **total 溢出**
  （每行 ≤ `MAX_SAFE_INTEGER`、合计 ≥ 1e19）；替换 C8 输入保留同一契约 + 新增 C10 守卫 HM1 经
  CLI 的 parse 期传播；M12 红名单仍 C8（render 移出 try → 未捕获栈 ≠ MT4 转红；C10 在 parse 期
  try 内不受 M12 影响）；授权 coder 落地同步（F012 doc / test / `src/ledger-report.js` 与
  `scripts/ledger-report.mjs` 头注释 C1–C9→C1–C10 零逻辑）。
- **architect 侧 fresh 复验值**（Node v24.19.0；coder 落地时同值复验一致）：1111 行
  `c0..c1110,9007199254740991` 原生浮点累加 `String(total) = "10006998372017240000"`；新 C8 经 CLI
  → exit 1 / stdout 0 字节 / stderr
  `ledger-report: formatMoney: amount exceeds supported precision range (|amount| >= 1e19), got 10006998372017240000`；
  C10（`a,10000000000000000000\n`）经 CLI → exit 1 / stdout 0 字节 / stderr
  `ledger-report: parseMoney: amount exceeds safe integer range in "10000000000000000000"`；同 C10 输入
  @ main `5e2d287`（pre-F013）为渲染期 MT4 `formatMoney: ... got 10000000000000000000`——证实 stderr
  变化纯由 F013 守卫引入，属 design_gate 已声明的守卫意图内行为变化。
- **落地**：F012 向量计数 42 → **43**（18/11/4/10）；F013 diff 边界 7 → **11 文件**
  （+4 = C8/C10 knock-on 同步，见 AC-8）；M12 红名单仍 C8。

## AC

- [x] AC-1: 本 doc + BACKLOG F013 行随 hotfix 分支（status/勾选 done 留 completion 同步）
- [x] AC-2: `src/money.js` 落地 D1 守卫 + HM1 消息逐字；既有校验链与消息零改动
- [x] AC-3: `docs/features/F003-money-parse.md` 契约同步：语法第 7 步追加安全整数门 +
       HA/HR 向量并入 + 计数 15→21 / 32→40 + 修订注记（保留历史轨迹）；**计数四处一致**
       （doc 声明 / doc 表 / test 断言 / gate 记录）
- [x] AC-4: `test/money.test.js` 追加 HA1–HA6 / HR1–HR8 + M5 顺序守卫断言；`npm test`
       全绿含 F001–F012 全回归（**238 pass 基线**（F012 合入后 main 基线；最终通过数以 quality_gate
       实测为准）不回退；F001–F012 全回归含 C8/C10 同步（architect 对表裁决，方案 A，见修订注记））
- [x] AC-5: README money 段语法/错误注记同步（含安全整数界与示例）
- [x] AC-6: guide `docs/guides/percent-and-money.md` parseMoney 抛错规则表 + 边界注记同步，
       新增示例 node 直跑逐字核验（使用入口一致性，F008 rework 教训）
- [x] AC-7: hotfix lane 四项：分支/commit/PR title 含 `fix/hotfix`；非作者 review
       （reviewer-agent）；**非作者 merge（coder 不得 self-merge，approved 后交 acceptor 执行）**；
       2 周升级 review 任务已建（keep/tune/rollback，due = merge + 14d）
- [x] AC-8: diff 边界恰 **11 文件**（src/money.js、test/money.test.js、F003 doc、本 doc、README、
       guide、BACKLOG + `docs/features/F012-ledger-report.md`、`test/ledger-report.test.js`、
       `src/ledger-report.js`（注释）、`scripts/ledger-report.mjs`（注释）；+4 = C8/C10 knock-on 同步
       （architect 对表裁决，方案 A，见修订注记））；治理面 / package.json / 其余 scripts 零改动；
       `src/ledger-report.js` / `scripts/ledger-report.mjs` 仅头注释 C1–C9→C1–C10（零逻辑）；零依赖
- [x] AC-9: 三命令 exit=0 ×3 + M1–M5 全部转红留证后还原复绿

## 测试设计

- **层级**：unit 向量逐字（node:test）经真实入口 `npm test`；纯函数无 CLI / 前端 / 集成面；
  回归面 = F001–F012 既有测试零改动保持绿。README / guide 新增示例以 `node` 直跑真实函数
  逐字核验（文档即入口）。
- **TDD 必须**：先追加向量测试（RED：HA 组红于静默丢精度、HR 组红于未拒绝）→ 实现守卫
  （GREEN）。
- **失败判据**：任何向量 / 类型 / 消息不符，或 M1–M5 任一不转红 → changes_requested
  （review 回路条款，须写入 review request summary）。
- **数据与环境**：无持久化无服务；Node ≥ 20（实测 v24.19.0）。

## Risks

- R1 分数边界语义钉定为 IEEE 就近舍入（HA6 / HR4 / HR7）；「整数部分超界即拒」的
  字符串级更严格语义不在本 hotfix 范围，如需另立 feature 讨论。
- R2 大金额 consumer 行为变化（D5/D6）：此前静默返回 `(MAX, 1e308)` 大数、现在
  RangeError——2 周升级 review（AC-7）时确认无业务依赖；回滚路径 = revert 单守卫 commit。
- R3 F003 doc 计数 15→21 / 32→40 四处一致（F004 P2#1 教训前置）。
- R4 F003 doc / README / guide 三处文档同步缺一会被 acceptance 退回（F008 rework 教训）
  ——AC-5 / AC-6 已显式列入。

## 范围外

十进制精确大数（BigInt / decimal）支持；`> MAX_SAFE_INTEGER` 合法金额的业务语义；
> 2 位小数入账级严格门（F003 R1 既有遗留）。需要时另立 feature。

## 开放问题

无——守卫方向、边界、消息均由 operator seq 302 + fresh 实测钉定。
