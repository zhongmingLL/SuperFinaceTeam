---
feature_ids: [F008]
related_features: [F002, F003, F006, F007]
topics: [money, formatting, finance, validation]
doc_kind: spec
status: done
created: 2026-12-28
updated: 2026-12-29
owner: architect-agent
---

# F008: 金额格式化 formatMoney

> **本稿状态**：operator seq 170 指定需求与流程（**acceptance rework 场景**：acceptance 阶段
> operator 可能退回，须如实处理退回/修复/重验，不以一轮通过为目标改写证据）。方向由 operator
> 完全指定；契约级细节以 D1–D8 + 消息表 + 向量表钉定（architect，Node v24.19.0 fresh 实测）。
> **向量表 = coder / reviewer / acceptor 三方唯一对表基准**；冲突时以向量表实测为准。

## Why

金融域展示原语补全：F003 `parseMoney`（文本→数值）的逆操作——数值→人类可读金额字符串
（¥ 前缀 + 千分位 + 固定小数）。与 F002 `formatPercent`（比例展示）、F007 汇总构成
「解析 → 聚合 → 展示」完整工具面。

## What（operator 指定契约）

1. 新增 `src/money-format.js`，导出 `formatMoney(amount, options = {})`：
   - 默认两位小数、千分位分组、¥ 前缀：`1234.5 → "¥1,234.50"`；`-1234.5 → "-¥1,234.50"`；`0 → "¥0.00"`
   - `options.symbol === false` → 不加 ¥ 前缀（`"1,234.50"`）
   - `options.digits`：0–6 整数，默认 2（`{digits: 0}` → `"¥1,235"`）
   - 校验：`amount` 非有限 number → `TypeError`；`digits` 非法 → `RangeError`；`options` 非对象 → `TypeError`；
     `|amount| >= 1e19` → `RangeError`（沿用 F006 精度范围）
   - 边界：`-0 → "¥0.00"`（无负号）
2. 测试（node:test 逐字向量）+ README 模块段 + 本 doc + BACKLOG

**范围外**：多币种符号（仅 ¥）、Intl/locale 本地化、十进制精确舍入、负数括号会计格式、CLI/服务面。

## 设计钉定（D1–D8，architect 自决并实测）

| # | 决策 | 依据 |
|---|---|---|
| D1 | 输出组装 = `(负号) + (¥) + grouped(幅值)`：负号最外、币符次之、幅值最后 | operator 指定 `"-¥1,234.50"`（负号在币符外） |
| D2 | 负号判定 = `amount < 0`：`-0` 无负号；真负数恒带负号——即使幅值舍入渲染为 0（`-0.001, digits 0 → "-¥0"`，A16） | 实测 `-0 < 0 === false`、`(-0).toFixed(2) === "0.00"`；符号语义与幅值渲染解耦，可测可判 |
| D3 | 幅值路径：`magnitude = amount < 0 ? -amount : amount`，再 `magnitude.toFixed(digits)`——**无 ×10^digits 缩放**；负数舍入与正数完全镜像（同一幅值 toFixed） | F006 教训：缩放路径在大数 + 高 digits 溢出 1e21 指数区；直接 toFixed 对 `< 1e21` 恒为定点（实测 `1e18`/`9.99e18` 均定点） |
| D4 | 舍入语义 = 原生 `Number.prototype.toFixed`（同 F002 契约，不声称十进制精确）；tie 取较大（`(1234.5).toFixed(0) === "1235"`） | 经典陷阱钉定向量：`1.005 → "1.00"`（下截）、`2.675 → "2.67"`（A14/A15），防止实现自造舍入 |
| D5 | 千分位分组**只作用于整数部分**，小数部分原样拼接；分隔符 `,`；分组语义 = 每 3 位一组从右起（`/\B(?=(\d{3})+(?!\d))/g` 等价实现自决） | `digits 6 → "1,234.500000"`（A9）；小数部分分组是明确错误行为 |
| D6 | symbol 开关：**仅 `options.symbol === false` 关闭**；其余一切值（`undefined`/`null`/`0`/`""`/`true`）保留 ¥ | A11 钉定 `{symbol: 0} → "¥1,234.50"`——防 truthy 误判（`!options.symbol` 是已知变异靶 M5） |
| D7 | options 门：默认 `options = {}`（实参 `undefined` 走默认，A18）；非 null 对象即合法（数组合法，额外键忽略）；`null` / 原始值 → TypeError | 最小校验；`formatMoney(1, "x")` 必须显式失败而非静默读属性 |
| D8 | digits 门与默认：默认 2；`options.digits === undefined` 走默认（**含显式 `{digits: undefined}`**，A19——F002 P3#1 教训：doc 不得与默认参数语义矛盾）；`-0` 为合法 0（A10）；非 0–6 整数 → RangeError | 与 F002 digits 契约一致 |
| 顺序 | 校验顺序钉定：**amount 类型/有限 → 范围 → options → digits**（X1–X4 顺序向量钉定） | 同 F006「值门优先」风格；双非法时错误类型确定 |

## 消息钉定表（逐字，三方对表基准）

| id | 消息模板 |
|----|----|
| M1 | `formatMoney: amount must be a finite number` |
| M2 | `` formatMoney: amount exceeds supported precision range (|amount| >= 1e19), got ${String(amount)} `` |
| M3 | `formatMoney: options must be an object` |
| M4 | `formatMoney: digits must be an integer between 0 and 6` |

M2 的 `got` 值实测：`1e19 → "10000000000000000000"`、`-1e19 → "-10000000000000000000"`、`1e21 → "1e+21"`。

## 接受向量 A1–A19（19 条，逐字）

| # | 调用 | 期望 |
|----|----|----|
| A1 | `formatMoney(1234.5)` | `"¥1,234.50"` |
| A2 | `formatMoney(-1234.5)` | `"-¥1,234.50"` |
| A3 | `formatMoney(0)` | `"¥0.00"` |
| A4 | `formatMoney(-0)` | `"¥0.00"` |
| A5 | `formatMoney(1234.5, {symbol: false})` | `"1,234.50"` |
| A6 | `formatMoney(-1234.5, {symbol: false})` | `"-1,234.50"` |
| A7 | `formatMoney(1234.5, {digits: 0})` | `"¥1,235"` |
| A8 | `formatMoney(1234.5, {digits: 1})` | `"¥1,234.5"` |
| A9 | `formatMoney(1234.5, {digits: 6})` | `"¥1,234.500000"` |
| A10 | `formatMoney(1234.5, {digits: -0})` | `"¥1,235"` |
| A11 | `formatMoney(1234.5, {symbol: 0})` | `"¥1,234.50"` |
| A12 | `formatMoney(1e18)` | `"¥1,000,000,000,000,000,000.00"` |
| A13 | `formatMoney(9.99e18, {symbol: false})` | `"9,990,000,000,000,000,000.00"` |
| A14 | `formatMoney(1.005)` | `"¥1.00"` |
| A15 | `formatMoney(2.675)` | `"¥2.67"` |
| A16 | `formatMoney(-0.001, {digits: 0})` | `"-¥0"` |
| A17 | `formatMoney(-0.001)` | `"-¥0.00"` |
| A18 | `formatMoney(5, undefined)` | `"¥5.00"` |
| A19 | `formatMoney(1234.5, {digits: undefined})` | `"¥1,234.50"` |

## 拒绝向量（21 条，逐项含错误类型与消息）

| # | 调用 | 错误 | 消息 |
|----|----|----|----|
| T1 | `formatMoney()` | TypeError | M1 |
| T2 | `formatMoney("1234.5")` | TypeError | M1 |
| T3 | `formatMoney(NaN)` | TypeError | M1 |
| T4 | `formatMoney(Infinity)` | TypeError | M1 |
| T5 | `formatMoney(null)` | TypeError | M1 |
| T6 | `formatMoney(true)` | TypeError | M1 |
| R1 | `formatMoney(1e19)` | RangeError | M2（got `10000000000000000000`） |
| R2 | `formatMoney(-1e19)` | RangeError | M2（got `-10000000000000000000`） |
| R3 | `formatMoney(1e21)` | RangeError | M2（got `1e+21`） |
| O1 | `formatMoney(1, null)` | TypeError | M3 |
| O2 | `formatMoney(1, "x")` | TypeError | M3 |
| O3 | `formatMoney(1, 42)` | TypeError | M3 |
| D1 | `formatMoney(1234.5, {digits: 2.5})` | RangeError | M4 |
| D2 | `formatMoney(1234.5, {digits: -1})` | RangeError | M4 |
| D3 | `formatMoney(1234.5, {digits: 7})` | RangeError | M4 |
| D4 | `formatMoney(1234.5, {digits: "2"})` | RangeError | M4 |
| D5 | `formatMoney(1234.5, {digits: null})` | RangeError | M4 |
| X1 | `formatMoney(NaN, {digits: 9})` | TypeError | M1（amount 门先于 digits 门） |
| X2 | `formatMoney(1e19, {digits: 9})` | RangeError | M2（范围门先于 digits 门） |
| X3 | `formatMoney(1e19, "x")` | RangeError | M2（范围门先于 options 门） |
| X4 | `formatMoney(NaN, "x")` | TypeError | M1（amount 门先于 options 门） |

## 测试设计

- **层级**：unit（node:test，向量逐字断言：输出值 verbatim + 错误类型 + 消息 verbatim + X1–X4 顺序）。
  本 feature 无 CLI/服务面（范围外）；真实入口 = ESM import（`npm test` 即真实执行面）+ README 示例
  node 直跑实测（≥2 条）。不声称浏览器/服务 E2E 旅程。
- **失败判据**：任何向量值 / 错误类型 / 消息逐字 / 顺序断言不符，或任一 mutation 不转红 →
  不得过 quality_gate / review_gate。
- **计数四处一致**（F004 P2#1 教训）：接受 **19**（A1–A19）/ 拒绝 **21**（T×6 + R×3 + O×3 + D×5 + X×4）/
  消息 **4**（M1–M4）/ mutation **M1–M9** —— doc 声明、doc 表、test 断言数、quality_gate 记录必须一致。

### Mutation 计划 M1–M9（全部必须转红留证，还原后复绿）

| M | 变异 | 必须抓红的向量 |
|----|----|----|
| M1 | 去千分位分组 | A1/A2/A5/A6/A8/A9/A11/A12/A13（≥6 fail） |
| M2 | 去 amount 有限门 | T3/T4/T5/T6 + X1/X4 |
| M3 | 去范围守卫（`>= 1e19`） | R1/R2/R3 + X2/X3 |
| M4 | 破坏 `sum`（F001 回归探针） | 3 fail |
| M5 | symbol 关闭改 truthy（`!options.symbol`） | A11（`{symbol: 0}` 变为无符号） |
| M6 | 去 digits 门 | D1–D5 |
| M7 | 去负号（恒 `""`） | A2/A6/A16/A17 |
| M8 | 去 options 默认（`undefined` 不走 `{}`） | A18 + 8 个无 options 接受向量（实测 **9 fail**；T/R/X 拒绝向量由更早的 amount/范围门捕获，不因 options 默认缺失失败） |
| M9 | digits 默认 2→0 | A1/A3/A4/A11/A14/A15/A17/A19 等（≥8 fail） |

- **review 回路条款**（operator 既有约定）：reviewer 逐向量核对，任何向量不符或边界漏洞 →
  `changes_requested`；修复后以新 HEAD 开新 review request 复审（旧 verdict 不可变）。
- **判别性守卫前置提醒**（F004/F007 回路成因）：A11（symbol 非 false 的 falsy 值）、A16/A17
  （负数舍入到零仍带负号）、A19（`{digits: undefined}` 走默认）、X1–X4（校验顺序）是必测守卫，不得遗漏。

## AC×10

- [x] AC-1: F008 doc + BACKLOG 行存在，并与实现同步（completion `status: done` + AC 勾选 + BACKLOG done 行保留）
- [x] AC-2: `formatMoney` 接受向量 A1–A19 逐字通过（test 逐字断言 + acceptor 独立脚本）
- [x] AC-3: 校验契约：T/O/D 拒绝向量类型与消息逐字 + X1–X4 校验顺序
- [x] AC-4: 组装契约：D1–D8 落实（负号位置 / `-0` 无负号 / symbol 仅 `=== false` 关闭 / 分组只整数千分位 / 负数幅值镜像）
- [x] AC-5: `npm test` 全绿含 F001–F007 回归（104 既有全绿 + 41 新增）
- [x] AC-6: README money-format 模块段 + 5 示例 node 直跑逐字一致
- [x] AC-7: 零依赖；package.json / scripts / 既有 src/test 零改动
- [x] AC-8: 治理零改动（AGENTS.md / docs/sop / superagentteam.project.yaml）
- [x] AC-9: diff 边界恰 5 文件：本 doc / BACKLOG / README / `src/money-format.js` / `test/money-format.test.js`
- [x] AC-10: 三命令 fresh 全绿（test / check / build）

## AC-E2E

无服务/CLI 面（范围外）；真实入口验证 = `npm test`（node:test 真实执行 ESM import）+
README 示例 node 直跑实测（≥2 条，逐字比对）。不声称浏览器/服务 E2E 旅程。

## 验收记录（rework）

- **退回（第 1 次）**：operator seq 188 将 F008 首轮 acceptance 退回——退回理由：使用入口
  `docs/guides/percent-and-money.md` 未同步 `formatMoney`（guide 仅含 `formatPercent` / `parseMoney`，
  `grep "formatMoney"` 零匹配）；acceptance_gate 重录为 `changes_requested`。
- **修复（本 PR）**：`docs/guides/percent-and-money.md` 新增 `formatMoney` 小节（用法示例逐条 node
  直跑核验 + 抛错规则 + 边界注记 + 链接本 doc）+ 本验收记录；零代码改动。
- **重验**：由 acceptor 在隔离环境独立重验后，以 thread `acceptance_gate` / `completion_gate`
  重录记录为准（本 doc 不预写重验结论）。

## Risks

- **R1** toFixed 原生舍入非十进制精确（同 F002 R1）；`1.005 → "¥1.00"` 类为钉定行为非缺陷；
  十进制精确格式化属另立 feature。
- **R2** 负数舍入到零仍带负号（`-0.001, digits 0 → "-¥0"`）而 `-0` 无负号——D2 语义已钉定
  （A4 vs A16 对照），非缺陷。
- **R3** 仅 ¥ 符号；多币种 / Intl locale（分组符、币符本地化）范围外。
- **R4** options 浅校验：非 null 对象即合法（数组亦合法、额外键忽略）；symbol 仅 `=== false` 关闭。
- **R5** 范围守卫 `Math.abs(amount) >= 1e19`（金额无缩放，直接比较；阈值语义同 F006：
  `1e19` 拒绝、阈值下连续——实测 prev(1e19) 不触发守卫、格式化正常）；非有限值已被 M1 门拦截
  （Infinity 不会进入范围比较）。

## 设计假设 fresh 实测（Node v24.19.0 @ main `4258dc6`，本机）

- `(1234.5).toFixed(0) === "1235"`（tie 取较大）；`(1.005).toFixed(2) === "1.00"`（下截）；
  `(2.675).toFixed(2) === "2.67"`
- `-0 < 0 === false`；`(-0).toFixed(2) === "0.00"`；`(0.001).toFixed(0) === "0"`（A16 幅值路径依据）
- `(1e18).toFixed(2)`、`(9.99e18).toFixed(2)` 均定点（无缩放路径不触 1e21 指数区）
- `String(1e19) === "10000000000000000000"`、`String(-1e19) === "-10000000000000000000"`、
  `String(1e21) === "1e+21"`（M2 got 值）
- prev(1e19)（位模式递减）= `9999999999999997952`，`< 1e19` 不触发守卫、格式化正常（阈值连续）
- 参考语义探针 `/tmp/f008-design-probe.mjs`：**19 接受 + 21 拒绝 + 边界全部 PASS**（ALL PASS，exit=0）
