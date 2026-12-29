---
feature_ids: [F016]
related_features: [F005, F010, F011, F012, F014, F015]
topics: [docs, guide, fast-lane]
doc_kind: spec
status: done
---

# F016: 使用指南补全 — F010–F014 新原语使用小节（docs fast lane）

## Why

operator seq 395 需求（+ seq 397 nudge；architect 派发 task:89919cde）：`docs/guides/percent-and-money.md` 是 README 链接的用户可见使用入口，但 F010–F014 已验收的新原语（`parsePercent` F011 / `convertCurrency` F014 / `parseLedgerCsv` + `summarizeLedgerCsv` F010 / `renderLedgerReport` + `ledger-report` CLI F012）在指南中缺使用小节——原语已交付但使用入口不完整（同 F008 / F015 acceptance 退回同类风险）。本轮补齐四小节 + 相关文档链接 + 极简 F016 doc + BACKLOG 行，纯文档零代码。

## What

- `docs/guides/percent-and-money.md` 新增 4 小节（插入位置 = `formatMoney` 之后、`filterLedger` 之前，顺序按 operator seq 395 列举）：
  1. `parsePercent(text)` — 百分比解析（[F011](../features/F011-percent-parse.md)）
  2. `convertCurrency(amount, options)` — 多币种换算（[F014](../features/F014-currency-convert.md)）
  3. `parseLedgerCsv(text)` / `summarizeLedgerCsv(text)` — 财务账目 CSV 导入（[F010](../features/F010-ledger-csv-import.md)）
  4. `renderLedgerReport(entries, options = {})` + `scripts/ledger-report.mjs` CLI — 账目报表渲染（[F012](../features/F012-ledger-report.md)）

  每小节四要素：签名（标题风格与既有小节一致）、示例（node 直跑逐字核验；CLI 小节含 file / stdin 两形态真实运行 + exit 0 / 1 / 2）、抛错规则（类型 + 消息与 feature doc 钉定表逐字一致）、边界注记；小节内链接对应 feature doc。
- 导语更新覆盖原语清单；`## 配合使用` 增补组合管线示例（`parseLedgerCsv` → `filterLedger` → `renderLedgerReport`，node 直跑核验）；`## 相关文档` 补 F010 / F011 / F012 / F014 链接。
- README 核对：L314 已链接指南且目标存在——按派发预期 **零改动**（依据见验证证据）。
- 范围外：不改 `src/` / `test/` / `scripts/` / `package.json` / 治理面；既有 `formatPercent` / `parseMoney` / `formatMoney` / `filterLedger` 小节正文零改动（diff 删除行仅导语 2 行替换）；不动 F010–F015 feature doc。

## Lane 判定（docs fast lane）

五要素成立：

1. **纯文档**：仅 `docs/guides/percent-and-money.md`、本 doc、`BACKLOG.md` —— 零代码（`src/` / `test/` / `scripts/` / `package.json` / 治理面零改动）
2. **非治理面**：用户使用指南 + feature 记录，不触 SOP / 契约 / skill / gate 定义
3. **可逆**：单短 PR，revert 单 merge commit 即回滚
4. **无已知冲突**：base main @ `ff341e8`（= origin/main，本轮 fetch 确认），树干净无残留
5. **确定性验证**：脚本解析 guide 原文 code block → node 直跑逐字比对；错误契约逐字核对；链接目标存在性；零代码 diff 断言；三命令回归

- **design_gate**：不适用（F009 先例；内容真相 = 已 accepted 的 F010–F014 feature doc 原文）
- **执行方式**：单短 PR（main 受保护），分支 `docs/f016-guide-completion`；免 worktree / 独立 review / full gate；**merge owner = coder**（docs 短 PR 先例 F008 #17 / F009 #18 / F015 #31）
- **truth sync**：同一 PR 内完成（本 doc `status: done` + AC 勾选 + BACKLOG F016 行 `done` 保留）

## Acceptance Criteria

- [x] **AC-1** 本 doc + BACKLOG F016 行随 PR，PR 内完成 done 同步
- [x] **AC-2** 4 小节齐全、位置/顺序如上、风格与既有小节一致
- [x] **AC-3** 每小节四要素齐全；错误契约（类型 + 消息）与 F010–F014 doc 钉定表逐字一致
- [x] **AC-4** 全部示例从 guide 原文 code block 解析后 node 直跑逐字核验（不转述不凭记忆）
- [x] **AC-5** 相关文档链接补齐 + 全部相对链接目标存在
- [x] **AC-6** README 核对（零改动 + 依据记录）
- [x] **AC-7** 零代码边界：`src/` `test/` `scripts/` `package.json` 治理面零改动；`git diff --check` 干净
- [x] **AC-8** 三命令全绿（386 pass 基线不变）
- [x] **AC-9** lane 判定 + 验证证据落本 doc

## 验证证据（本轮 fresh 命令 + 输出摘要）

环境：cwd `/home/ming/agent/SuperFinaceTeam`（branch `docs/f016-guide-completion`，base main @ `ff341e83d16a`），Node v24.19.0，零依赖。

| 检查 | 命令 | 结果 |
|---|---|---|
| guide 原文示例直跑（**解析 guide 原文 code block，不读 test/不转述**） | 独立校验脚本（读 `docs/guides/percent-and-money.md`，逐 block 在真实 `src/` 上执行，逐字比对注释期望） | **105 条示例全 PASS / 116 项检查 0 失败，exit=0**（含既有 formatPercent / parseMoney / formatMoney / filterLedger / 配合使用 全部示例回归 + 本轮新增 4 小节 + 管线示例） |
| CLI 真实运行（guide CLI 块） | 临时目录 `data.csv`（`b,2\na,1\n`）/ `bad.csv`（`a\n`）+ stdin 管道 | file → exit 0 + stdout 逐字节 `"Ledger Report\n  a: ¥1.00\n  b: ¥2.00\n  Total: ¥3.00\n"` + stderr 空；stdin → 同上 exit 0；解析失败 → exit 1 + stderr `ledger-report: parseLedgerCsv: line 1 expects exactly 2 columns (category,amount), got 1`（MT4）；读失败 → exit 1 + stderr `/^ledger-report: cannot read input: .+\n$/`（MT3）；>1 参 → exit 2 + stderr `usage: node scripts/ledger-report.mjs [file.csv]`（MT2）；空 stdin → exit 0 最小报表；F013 HM1 经 CLI → exit 1 + stderr 逐字内嵌 MT4 |
| 错误契约逐字（AC-3） | 校验脚本将 guide 文本中的 markdown 表格转义竖线还原后，与 F010/F011/F012/F014 doc 钉定消息模板比对 | **38 条消息模板全部逐字命中**：F011 MT1–MT8（8）/ F014 MT1–MT10（10）/ F010 MT1–MT3 + 委托 6 条 / F012 MT1–MT4 + 委托 11 条 |
| 结构（AC-2） | heading 序校验：formatPercent → parseMoney → formatMoney → **parsePercent → convertCurrency → parseLedgerCsv/summarizeLedgerCsv → renderLedgerReport + CLI** → filterLedger → 配合使用 → 相关文档；4 新小节各含 抛错规则 + 边界注记 + feature doc 相对链接 | PASS（10 个 `##` heading 顺序一致） |
| 链接（AC-5） | 校验脚本解析 guide 全部相对 markdown 链接并检查目标文件存在 | PASS；`## 相关文档` 含 F002 / F003 / F008 / **F010 / F011 / F012 / F014** / F015 / README |
| README 核对（AC-6） | `grep -n 'docs/guides/percent-and-money.md' README.md` + 目标文件存在性 | L314 已含有效链接 `[docs/guides/percent-and-money.md](docs/guides/percent-and-money.md)`，目标存在且本轮已补全全部原语小节；无断链/误指 → **零改动**（如实记录） |
| 既有内容零扰动 | `git diff -U0 -- docs/guides/percent-and-money.md \| grep '^-'` | 删除行仅导语 2 行替换（覆盖清单更新）；formatPercent / parseMoney / formatMoney / filterLedger 既有小节与既有内容纯新增、零删改 |
| 零代码边界（AC-7） | `git diff --name-status origin/main...HEAD`（提交后复核）+ `git diff --check` | 恰 **3 文件**：M `docs/guides/percent-and-money.md`、A `docs/features/F016-guide-completion.md`、M `BACKLOG.md`；`src/` / `test/` / `scripts/` / `package.json` / 治理面零改动；`git diff --check` exit=0 |
| 三命令（AC-8） | `npm test` / `npm run check` / `npm run build`（fresh） | `npm test` exit=0 **386 pass / 0 fail**（F001–F015 全回归，基线不变）；`npm run check` exit=0（27 文件）；`npm run build` exit=0（package integrity verified） |

## AC-E2E

文档类 feature 无运行面。E2E 等价验证 = 解析 guide 原文 code block 逐条 node 直跑逐字比对 + CLI 真实进程运行（file / stdin，exit 0 / 1 / 2）+ 相对链接目标存在性 + 错误消息模板逐字核对 + 三命令回归。

## Risks

- **R1 示例漂移**（F005 R2 先例）：指南示例与实现未来行为漂移无自动同步机制；契约基准为各 feature doc 钉定向量表，本轮已用独立脚本对全部示例做过一轮全量直跑核验。
- **R2（F001 起遗留，本 feature 不触发）**：AGENTS.md / yaml commands 双源无自动一致性校验——本轮治理面零改动。
- **R3 覆盖清单维护**：README L314 与 guide 导语的覆盖描述为自然语言，未来新增原语时需同步；本轮已更新 guide 导语覆盖清单（README 按派发预期零改动）。

## 开放问题

无（operator seq 395 指定范围与顺序；消息 / 向量以 F010–F014 feature doc 原文为唯一真相源）。
