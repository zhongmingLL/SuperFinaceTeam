---
feature_ids: [F005]
related_features: [F002, F003]
topics: [docs, guide, percent, money]
doc_kind: spec
status: in-progress
---

# F005: 百分比/金额工具使用文档（docs fast lane）

## Why

`formatPercent`（F002）与 `parseMoney`（F003）的用法与边界目前分散在两个 feature doc 与 README 模块段里；使用者没有单一入口文档说明两者如何配合（展示/解析闭环）、输入→输出示例、抛错规则与边界注记。本轮补一份使用指南，并在 README 模块列表加入口链接。纯文档、非治理面、可逆——按 docs fast lane 走（operator seq 117 指定）。

## What

- 新增 `docs/guides/percent-and-money.md`：
  - `formatPercent` 与 `parseMoney` 两节：输入 → 输出示例、抛错规则（TypeError / RangeError 二分）、边界注记（舍入语义、括号负数、全角拒绝、溢出、`-0` 等）
  - 链接 F002 / F003 feature doc（相对路径 `../features/F002-percent-format.md`、`../features/F003-money-parse.md`）
- `README.md` 模块列表加一节链接到该指南
- 范围外：不修改 src/、test/、package.json、scripts/、superagentteam.project.yaml、AGENTS.md、docs/sop/（docs/sop 与 AGENTS.md 属治理面，fast lane 也不碰）

## Lane 判定（docs_fast_lane）

- **判定成立**：纯文档、非治理面（使用指南 + README 链接 + kickoff 工件）、可逆（单 PR 回滚）、无已知冲突
- **执行方式**：短 PR——main 受保护，W0a 保护生效后默认短 PR（operator 允许 direct push 或短 PR，取短 PR）；跳过 worktree / 独立 review / full gate
- **design_gate**：不适用——方向由 operator seq 117 全量指定，无开放问题，fast lane 无 design gate
- **验证要求（记录如实标注）**：
  1. 文档结构检查：指南含 formatPercent / parseMoney 两节 + 抛错 + 边界
  2. 示例逐条经真实函数运行核验（`node -e` 直跑 `src/percent.js` / `src/money.js`，与实现输出逐字一致，不与钉定向量表矛盾）
  3. 链接有效：指南内相对链接目标文件存在、路径正确
  4. diff 仅文档：docs/**、README.md、BACKLOG.md 之外零改动
  5. 三命令回归 exit=0（npm test / npm run check / npm run build）

## Acceptance Criteria

- [ ] AC-1: `docs/features/F005-percent-money-guide.md` 存在且含 Why / What / Lane 判定 / AC / Risks；`BACKLOG.md` 有 F005 行
- [ ] AC-2: `docs/guides/percent-and-money.md` 存在，含 formatPercent 与 parseMoney 两节 + 抛错规则 + 边界注记
- [ ] AC-3: 指南中的输入→输出示例全部经真实函数运行验证，与实现输出逐字一致且不与 F002/F003 钉定向量表矛盾
- [ ] AC-4: 抛错规则描述与实现一致（formatPercent：非法 value → `TypeError`、非法 digits → `RangeError`；parseMoney：非字符串 → `TypeError`、内容非法 → `RangeError`），示例经运行验证
- [ ] AC-5: 指南内链接 F002/F003 feature doc 的相对链接有效
- [ ] AC-6: README 模块列表新增指向指南的链接，链接目标存在
- [ ] AC-7: diff 仅文档（docs/**、README.md、BACKLOG.md）；src/、test/、package.json、scripts/、superagentteam.project.yaml、AGENTS.md、docs/sop/ 零改动；零新增依赖
- [ ] AC-8: 仓库命令回归：`npm test` / `npm run check` / `npm run build` 全 exit=0

## AC-E2E

文档类 feature 无运行面、无浏览器/E2E 面。E2E 等价验证 = 示例经真实入口（node 直跑纯函数）逐条核验（AC-3 / AC-4）+ 三命令回归（AC-8）。项目无 docs lint / 链接检查器（R1）。

## Risks

- R1: 项目无 docs lint / 链接自动检查器；本轮链接有效性以文件存在性 + 相对路径核对（脚本/人工）验证，不做自动化。未来可另立 feature 加 docs check，不在本轮偷加层。
- R2: 指南示例与实现未来行为漂移无自动同步机制；以 F002/F003 钉定向量表为契约基准，doc 间互链便于回溯。
- R3（F001 起遗留，本 feature 不触发）：AGENTS.md / yaml commands 双源无自动一致性校验——本轮 yaml 不动。

## 开放问题

无（operator seq 117 全量指定：文件、内容、范围、lane 均已钉定）。
