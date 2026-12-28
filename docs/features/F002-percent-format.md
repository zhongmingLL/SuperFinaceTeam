---
feature_ids: [F002]
related_features: [F001]
topics: [utility, formatting, behavior]
doc_kind: spec
status: done
---

# F002: 百分比格式化工具 formatPercent

## Why

项目骨架（F001）只有演示函数，没有任何真实工具。operator 需要第一个标准行为 feature：`formatPercent(value, digits)` 把比例数格式化为百分比字符串，同时用它验证 SOP 全流程（kickoff → design → impl → quality → review → merge → acceptance → completion）。金融域项目里百分比是最基础的展示原语，值得作为首个独立模块沉淀。

## What

- `src/percent.js`：导出 `formatPercent(value, digits = 2)`
- `test/percent.test.js`：node:test 覆盖常规 / 负数 / 0 / >100% / 跨 1 / digits=0 与 6 / 舍入边界 / 非法输入
- `README.md`：增加模块说明（percent 用法示例）
- 其余不动：`superagentteam.project.yaml` commands 无变化（不动）；F001 的 `src/index.js` / `test/index.test.js` / `scripts/*` / `package.json` 零改动（check.mjs 递归扫描自动覆盖新文件，无需改骨架）

### 实现契约

- 缩放与格式化：`(value * 100).toFixed(digits) + '%'`——即 IEEE-754 双精度表示下的 `Number.prototype.toFixed` 原生最近舍入；对二进制不可精确表示的边界值，**以本 doc 钉定向量表为契约**，不声称十进制精确四舍五入
- 输入校验（顺序：value 先于 digits；两参数均非法时 throw TypeError）：
  - `typeof value !== 'number' || !Number.isFinite(value)` → `TypeError`（覆盖 NaN / ±Infinity / 字符串 / null / undefined）；错误消息含 `value`
  - `!Number.isInteger(digits) || digits < 0 || digits > 6` → `RangeError`（覆盖 2.5 / -1 / "2" / null）；错误消息含 `digits`；`digits === -0` 视为 0 合法；`digits` 缺省或显式传 `undefined` 均走参数默认值 2（实参层面，与向量表 `formatPercent(0.1234, undefined) → "12.34%"` 一致）

### 钉定契约向量表（coder 断言、reviewer 复核、acceptor 验收均以此为准）

| 输入 | 期望输出 | 场景 |
|---|---|---|
| `formatPercent(0.1234)` | `"12.34%"` | 常规（默认 2 位） |
| `formatPercent(0.1234, 0)` | `"12%"` | digits=0（无小数点） |
| `formatPercent(0.1234, 6)` | `"12.340000%"` | digits=6 |
| `formatPercent(0)` | `"0.00%"` | 零 |
| `formatPercent(-0.05)` | `"-5.00%"` | 负数保留负号 |
| `formatPercent(1.234)` | `"123.40%"` | >100% |
| `formatPercent(1)` | `"100.00%"` | 跨 1 |
| `formatPercent(0.9999)` | `"99.99%"` | 接近 1 |
| `formatPercent(0.12345)` | `"12.35%"` | 舍入边界·向上（12.345 二进制偏上→进位） |
| `formatPercent(0.01005)` | `"1.00%"` | 舍入边界·向下（经典 1.005 陷阱：二进制偏下→截断） |
| `formatPercent(-0.1235)` | `"-12.35%"` | 负数舍入边界 |
| `formatPercent(0.125, 1)` | `"12.5%"` | digits=1 边界 |
| `formatPercent(0.1234, undefined)` | `"12.34%"` | 显式 undefined 走默认 2（实参层面） |

非法输入断言（类型为准，消息含参数名）：`NaN` / `Infinity` / `-Infinity` / `"0.5"` / `null` / `undefined` → TypeError；`2.5` / `-1` / `7` / `"2"` / `null`（digits 位）→ RangeError。

以上向量均为 Node v24.19.0 实测输出（architect kickoff 实验，2026-12-27）。

## Acceptance Criteria

- [x] AC-1: `docs/features/F002-percent-format.md` 存在且含 Why / What / AC / AC-E2E / Risks + 测试设计；`BACKLOG.md` 有 F002 行
- [x] AC-2: `src/percent.js` 导出 `formatPercent(value, digits = 2)`，缩放/格式化与钉定向量表逐字一致
- [x] AC-3: 校验契约成立：非法 value → TypeError、非法 digits → RangeError，校验顺序 value 先于 digits，错误消息含参数名
- [x] AC-4: `test/percent.test.js` 覆盖 8 类场景（常规 / 负数 / 0 / >100% / 跨 1 / digits=0 与 6 / 舍入边界含 0.01005 向下截 / 非法输入），经真实入口 `npm test` 全绿
- [x] AC-5: README.md 增加 percent 模块说明与用法示例
- [x] AC-6: `superagentteam.project.yaml` 无变化（commands 不动）
- [x] AC-7: 零新增依赖；F001 既有文件（src/index.js、test/index.test.js、scripts/*、package.json）零改动且回归全绿
- [x] AC-8: 治理文件零改动（AGENTS.md / docs/sop/）
- [x] AC-9: 最终树 `npm test` / `npm run check` / `npm run build` 全 exit=0

不在范围内：十进制精确舍入 / decimal 工具、formatPercent 之外的其他格式化 API、其他百分比语义（CSS 等）、任何依赖引入、骨架脚本改动。

## 测试设计（SOP §7.1.4）

本 feature 是纯函数行为面（无 UI / API / 集成 / 持久化），真实入口 = 仓库根 npm scripts。

- 层级：unit 级行为测试（node:test）经 `npm test`；无前后端 E2E 面；"端到端" = 干净 worktree 直接跑三条命令。回归面 = F001 既有测试零改动保持绿。
- 数据与环境：无持久化、无外部服务、无 env；Node >= 20（本机 v24.19.0，钉定基于此版本实测）。
- 失败判据：干净树上任一命令 exit != 0 即 fail。mutation 必须转红（各门禁非空转）：
  - M1 破坏缩放（如 `* 1000`）→ percent 测试红
  - M2 移除 value 校验 → 非法输入测试红
  - M3 移除 digits 范围校验 → RangeError 测试红
  - M4 破坏既有 sum（回归探针）→ F001 测试红（证明回归面在守护中）
- TDD：先写 `test/percent.test.js`（src/percent.js 缺失 → 可信 RED），再实现 → GREEN；RED/GREEN 输出留档。
- AC 覆盖映射：AC-1 ← 文件检视 + git diff；AC-2/3/4 ← `npm test` + 向量表逐字断言 + M1–M3 红灯；AC-5 ← 读 README；AC-6/7/8 ← `git diff` 对照 main（73841d5）；AC-9 ← 三命令 fresh run。

## AC-E2E

- B（行为）：干净 worktree 上 `npm test` 全绿，percent 契约向量逐字通过，F001 回归绿
- U（命令面）：`npm run check`（自动覆盖新 .js 文件）、`npm run build` 全绿
- P（治理面）：yaml / AGENTS.md / docs/sop 零 diff

## Risks

- R1 二进制浮点舍入 vs 十进制直觉：`0.01005 → "1.00%"`（向下截）与 `0.12345 → "12.35%"`（向上进）并存，人的"四舍五入"直觉在个别值上不成立 → 本契约钉定向量为准；金融场景若未来需要十进制精确舍入，另立 feature（可能需要 decimal 工具），不在本 feature 偷偷加层
- R2 原生边界：`-0 → "0.00%"` 无负号、负数微小值舍入到零保留负号（acceptance 实测 `formatPercent(-0.00001) → "-0.00%"`、`formatPercent(-0.0001, 0) → "-0%"`，符合钉定公式）。**原指数形式注记（保留历史轨迹）**：`value ≥ 1e21` 时缩放后 toFixed 返回指数形式（acceptance 实测 `formatPercent(1e21) → "1e+23%"`，2026-12-28）——**F006 hotfix 修订**：现改为范围守卫 `|value| ≥ 1e19`（缩放后 `≥ 1e21`）→ `RangeError`，不再静默返回指数形式，见 [F006](F006-hotfix-percent-range-guard.md)；阈值下（如 `formatPercent(9.99e18) → "999000000000000000000.00%"`）仍为固定小数
- R3 AGENTS.md / yaml commands 双源无自动校验（F001 遗留 P3）→ 本 feature yaml 不动，不触发；未来治理 feature 处置
- R4 后续若新增更多 format* 工具，`src/` 命名可能需要聚类（如 src/format/*.js）→ 届时另立 feature 决定，本 feature 按 operator 指定路径 `src/percent.js`
