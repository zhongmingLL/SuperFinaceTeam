---
feature_ids: [F006]
related_features: [F002, F005]
topics: [hotfix, utility, formatting, behavior]
doc_kind: spec
status: in-progress
---

# F006: fix/hotfix — formatPercent 超大数指数形式 → RangeError

> **本稿状态**：operator seq 125 拍板修复方向（RangeError 守卫）+ hotfix lane 四项要求（分支/commit/title 含 `fix/hotfix`、非作者 review、非作者 merge、2 周升级 review 待办）。缺陷由 operator 测试发现。

## Why

缺陷（operator 实测发现）：`formatPercent(1e21, 2)` → `"1e+23%"`、`formatPercent(1e20)` → `"1e+22%"`——`(value * 100).toFixed(digits)` 对缩放后 ≥1e21 的值返回科学计数法，不是固定小数百分比字符串。F002 doc 原将此记为边界注记（R2「指数形式」），现按缺陷处理：超大值静默返回指数形式对金融展示是错误输出（下游会直接渲染），必须显式失败。

## What（operator 拍板契约）

- **新守卫**：`Math.abs(value * 100) >= 1e21`（即 `|value| >= 1e19`）→ throw `RangeError`，不再静默返回指数形式
- 错误消息钉定（沿用现有英文消息风格，语义 =「超出支持精度范围」，含参数名 `value`）：
  `formatPercent: value exceeds supported precision range (|value| >= 1e19), got ${String(value)}`
- **校验顺序钉定**（value 优先原则不变）：类型门（TypeError）→ 有限门（TypeError）→ **范围门（RangeError，新增）** → digits 门（RangeError）
- 同步更新：F002 doc R2 边界注记（修订，不静默改写已关闭契约历史）、README percent 段、F005 guide 边界行、`test/percent.test.js` 拒绝向量 + mutation M5
- 范围外：parseMoney / parseCsvLine / 骨架文件 / 依赖 / 治理文件零改动

## 缺陷复现 + 边界实测（architect kickoff，Node v24.19.0 @ main `c7e8bc7`）

| 输入 | 当前输出（复现） | 修复后 |
|---|---|---|
| `formatPercent(1e21, 2)` | `"1e+23%"`（缺陷） | RangeError |
| `formatPercent(1e20)` | `"1e+22%"`（缺陷） | RangeError |
| `formatPercent(1e19)` | `"1e+21%"` | RangeError（恰好阈值：`1e19 * 100 === 1e21`） |
| `formatPercent(-1e19)` | `"-1e+21%"` | RangeError |
| `formatPercent(9.99e18)` | `"999000000000000000000.00%"` | **不变**（阈值下仍固定小数） |
| `formatPercent(1e18)` | `"100000000000000000000.00%"` | **不变** |
| `formatPercent(1e19, 7)` | RangeError（**digits** 消息） | RangeError（**value** 范围消息——范围门先于 digits 门） |
| `formatPercent(NaN, 7)` | TypeError | **不变**（类型门最前） |

浮点边界注记：1e19 与 1e21 均为 IEEE-754 精确表示，`1e19 * 100 === 1e21` 精确成立（实测），阈值判定无边界翻转；`>=` 语义钉定（恰好 1e19 → throw）。

## 钉定向量表（coder / reviewer / acceptor 三方唯一对表基准）

**新增拒绝向量（6 条）**：

| 输入 | 期望 |
|---|---|
| `formatPercent(1e21)` 与 `formatPercent(1e21, 2)` | RangeError，消息含 `value` + `exceeds supported precision range` |
| `formatPercent(1e20)` | 同上 |
| `formatPercent(1e19)` | 同上（恰好阈值） |
| `formatPercent(-1e19)` | 同上 |
| `formatPercent(1e19, 7)` | RangeError 且消息为 **value** 范围（非 digits）——顺序断言 |
| `formatPercent(NaN, 7)` | TypeError（既有行为，回归确认） |

**新增接受向量（2 条，阈值下行为不变）**：

| 输入 | 期望 |
|---|---|
| `formatPercent(9.99e18)` | `"999000000000000000000.00%"` |
| `formatPercent(1e18)` | `"100000000000000000000.00%"` |

既有 F002 钉定向量表 13 条不变、全绿（回归面）。

## Mutation 计划

- **M5（新增，守卫证，operator 要求）**：删除范围门 → 新增拒绝向量转红（`1e19` 系列返回 `"1e+21%"` 等）；还原复绿
- M1（缩放 `*1000`）/ M2（去 value 校验）/ M3（去 digits 校验）/ M4（破 sum 回归探针）复跑全红留证

## hotfix lane 要求（operator seq 125，本轮场景核心）

1. 分支名 / commit message / PR title 均含 `fix/hotfix` 字样（分支：`fix/hotfix/f006-percent-range-guard`）
2. **非作者 review**：reviewer-agent，逐向量核对；任何向量不符或边界漏洞 → changes_requested（F004 review 回路条款沿用）
3. **不允许 self-merge**：coder 不得合并自己的 hotfix PR；reviewer approved 后由**非作者（acceptor）执行 `gh pr merge --merge`**，随后 acceptor 完成 acceptance / completion
4. **2 周升级 review 待办**：merge 后 2 周内（≤ 2027-01-11）做 keep / tune / rollback 决策——已登记跟踪任务（thread task），completion 时指定 owner 并在 closeout 回执列明

## Acceptance Criteria

- [ ] AC-1: F006 doc 存在（Why / What / 复现实测 / 向量 / Mutation / lane 要求 / AC / Risks）+ `BACKLOG.md` F006 行
- [ ] AC-2: 范围守卫按钉定契约实现：`Math.abs(value * 100) >= 1e21` → RangeError，消息格式与钉定逐字一致
- [ ] AC-3: 校验顺序钉定：类型/有限门（TypeError）→ 范围门（RangeError）→ digits 门；`(1e19, 7)` → value 范围消息、`(NaN, 7)` → TypeError
- [ ] AC-4: 新增拒绝向量 6 条 + 接受向量 2 条逐字断言；既有 13 向量 + F003/F004 回归全绿（`npm test` 全 pass）
- [ ] AC-5: M1–M5 全部转红后还原复绿（M5 = 删范围门必须转红）
- [ ] AC-6: F002 doc R2 修订（不再记指数形式为可接受行为，改为 RangeError 契约并注明 F006 hotfix 修订）+ README percent 段 + F005 guide 边界行同步（示例经实测一致）
- [ ] AC-7: diff 边界恰 = src/percent.js + test/percent.test.js + docs/features/F002-percent-format.md + docs/features/F006-hotfix-percent-range-guard.md + docs/guides/percent-and-money.md + README.md + BACKLOG.md；治理文件 / package.json / scripts / 其他 src 零改动；零新增依赖
- [ ] AC-8: 三命令 fresh exit=0（npm test / npm run check / npm run build）
- [ ] AC-9（hotfix lane）: 分支 / commit / PR title 含 `fix/hotfix`；reviewer 非作者 approved（exact HEAD）；merge 由非作者（acceptor）执行；2 周升级 review 待办已登记

## AC-E2E

纯函数无运行面；E2E 等价 = 钉定向量经真实入口（`npm test` + node 直跑）逐字核验（AC-4 / AC-5）；acceptance 在隔离 detached 树复跑全部向量（F002/F003/F004 先例）。

## Risks

- R1: 阈值语义变更 = F002 原钉定行为修订（原「原生边界注记」→ 显式失败）——operator 已拍板按缺陷处理；F002 doc 修订注记保留历史轨迹，不静默改写已关闭 feature 的契约原文。
- R2: 阈值下边界（`|value|` 略小于 1e19）输出极长固定小数字符串（如 `9.99e18` → 21 位整数 + 2 位小数），展示层可读性属调用方职责，解析层不截断（不做额外守卫，避免偷加层）。
- R3（遗留，不触发）: AGENTS.md / yaml 双源校验缺失。
- 升级 review 风险：若 2 周内发现下游依赖指数形式行为（项目内现无此 consumer），回滚路径 = revert 单 commit（单守卫、无数据迁移，可逆）。

## 开放问题

无（operator seq 125 全量拍板：修复方向、错误类型、阈值公式、消息语义、lane 四项要求）。
