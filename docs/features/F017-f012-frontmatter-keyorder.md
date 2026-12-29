---
feature_ids: [F017]
related_features: [F012]
topics: [mechanical, frontmatter, docs, fast-lane]
doc_kind: spec
status: done
title: "F017: 机械改写 — F012 doc frontmatter 键序规范化（mechanical fast lane）"
created: 2026-12-29
updated: 2026-12-29
owner: architect
---

# F017: 机械改写 — `docs/features/F012-ledger-report.md` frontmatter 键序规范化（mechanical fast lane）

## Why

operator seq 407 指定：`docs/features/F012-ledger-report.md` 的 frontmatter 键序为 `title → doc_kind → status → created → updated → owner → related_features`，是全部 16 个 feature doc 中**唯一**偏离 TEMPLATE 键序的 outlier（architect kickoff fresh 实测：F001–F011 / F013–F016 前缀全部为 TEMPLATE 序 `feature_ids → related_features → topics → doc_kind → status`；F008 为全键集规范序先例）。规范为统一键序提升一致性与确定性。纯机械改写：frontmatter 键值语义零变化、行为零变化、可逆（单 commit 回滚）、无已知冲突、有精确机器检查——按 **mechanical_fast_lane** 走（operator 指定，architect 核验判定成立）。

## What

- 仅重排 `docs/features/F012-ledger-report.md` frontmatter 键序为**目标序**：
  `related_features → doc_kind → status → title → created → updated → owner`
  - 推导规则（operator seq 407 钉定）：TEMPLATE 顺序优先（`feature_ids → related_features → topics → doc_kind → status`），未在模板中的键按原相对顺序追加在后；F012 现有 7 键与 TEMPLATE 交集 = `{related_features, doc_kind, status}`（按模板序），其余键 `title / created / updated / owner` 按原相对序追加
- 不改任何 key 名、值、引号、正文；不新增/删除键（7 键集合与各值逐字不变）
- 范围外：不动其他任何文件（含 F012 正文）；不增删 frontmatter 键；不动 src/ test/ scripts/ README/ BACKLOG 以外文件与治理文件（AGENTS.md / docs/sop / superagentteam.project.yaml / package.json）

## Lane 判定（mechanical_fast_lane）

- **判定成立（五要素）**：① 确定性机械改写（键重排，结果唯一）② 可逆（单 commit 回滚）③ 无已知冲突（operator seq 407 指定）④ 精确机器检查证明 frontmatter 键值语义零变化（MC1–MC4 见下）⑤ 非 behavior / contract / data / security / SOP 面——仅 markdown frontmatter 行序，零渲染语义差异
- **design_gate**：不适用——需求由 operator 全量指定，无开放问题（F009 先例）
- **执行方式**：短 PR——main 受保护（W0a）；mechanical lane 免 worktree / 独立 review / full gate，机器检查 MC1–MC4 即质量证据；merge owner = coder（fast lane self-merge 先例：F005 PR #10 / F009 PR #18）
- **记录要求**：如实记录 lane 判定 + 机器检查证据（命令 + exit code + 输出摘要）+ 执行方式（短 PR）

## 基线 fresh 实测（architect kickoff，@ main `8cda753`，本轮真实命令）

- 收敛态：仅主 checkout **main @ `8cda753` = origin/main**（`git ls-remote` 本轮复核），工作树干净，无 worktree/分支残留
- F012 frontmatter 现键序 `title → doc_kind → status → created → updated → owner → related_features`（7 键，值均单行标量/内联数组，无多行 YAML）：
  `title: "F012: 账目报表渲染 renderLedgerReport + ledger-report CLI"` · `doc_kind: feature` · `status: done` · `created: 2026-12-29` · `updated: 2026-12-29` · `owner: architect` · `related_features: [F007, F008, F002, F004, F010]`
- 全仓对照（16 doc 逐个 awk 实测）：F001–F011 / F013–F016 frontmatter 前缀均为 `feature_ids → related_features → topics → doc_kind → status`（TEMPLATE 序）；F008 = 全键集规范序（模板键在前 + `created → updated → owner` 追加）；**F012 为唯一 outlier**
- 目标序逐键钉定（改写后逐字应等于）：`related_features: [F007, F008, F002, F004, F010]` → `doc_kind: feature` → `status: done` → `title: "F012: 账目报表渲染 renderLedgerReport + ledger-report CLI"` → `created: 2026-12-29` → `updated: 2026-12-29` → `owner: architect`

## 钉定机器检查（MC1–MC4，coder 执行时全部留证）

- **MC1 语义零变化**：改写前（机械 commit 的父 revision）与改写后 `docs/features/F012-ledger-report.md` 各自解析 frontmatter（逐行 `key: value`，key 取首个 `:` 前、value 取首个 `:` 后 trim）→ `assert.deepStrictEqual` 键值映射 → PASS，exit 0
- **MC2 键序**：改写后 frontmatter 键序严格等于 `['related_features','doc_kind','status','title','created','updated','owner']`，且 7 个值与改写前逐字一致
- **MC3 diff 边界**：机械 commit `git diff --name-only <mech>^ <mech>` 恰 `docs/features/F012-ledger-report.md` **1 文件**；该文件行数不变（7 键行重排、净 0 行差）；PR 全区间（base..HEAD）恰 **3 文件**（F012 doc / 本 doc / BACKLOG），治理面 / src / test / scripts / package.json 零改动
- **MC4 回归**：`npm test` / `npm run check` / `npm run build` 全部 exit 0 + `git diff --check` exit 0（改写后 fresh 复跑）

## Acceptance Criteria

- [x] AC-1: 本 doc + BACKLOG F017 行存在（in-progress 随分支；done + 勾选随合并收尾同步）
- [x] AC-2: MC1 deep-equal PASS（frontmatter 键值语义零变化）
- [x] AC-3: MC2 键序 == 目标序且 7 个值逐字不变
- [x] AC-4: MC3 diff 边界成立：机械 commit 恰 1 文件、PR 恰 3 文件、治理文件与 src/ test/ scripts/ package.json 零改动
- [x] AC-5: MC4 三命令 + `git diff --check` exit 0 ×4（改写后 fresh）
- [x] AC-6: 执行方式（短 PR）+ lane 判定如实留证（F009 先例）

## AC-E2E

机械改写无用户可见行为面。E2E 等价验证 = MC1（语义）+ MC2（键序）+ MC3（diff 边界）+ MC4（三命令真实 npm 入口），全部为精确机器检查，免独立 review（mechanical lane）。

## Risks

- R1: MC1 解析器假设 frontmatter 为单行 `key: value` 形态——基线 fresh 实测成立（7 键均单行，title 值内含 `": "` 由首个 `:` 切分正确覆盖）；若未来出现多行 YAML，解析器抛错 fail-closed，不静默。
- R2（F001 起遗留，本 feature 不触发）：AGENTS.md / yaml commands 双源无自动一致性校验。

## 开放问题

无（operator seq 407 全量指定；目标序推导已对 TEMPLATE 与全仓 16 doc fresh 对照核验）。

## 执行记录（mechanical fast lane）

- 执行 revision：`70077abe16164b59baf0d22c57575e75f98faeae`（branch `mechanical/f017-f012-frontmatter-keyorder`，base main @ `8cda753`；kickoff `20b1e28`），commit 链 `8cda753 → 20b1e28 (kickoff: 本 doc + BACKLOG 行) → 70077ab (单机械 commit) → 本 truth sync commit`
- 机械 commit：`70077ab` — 仅 `docs/features/F012-ledger-report.md` frontmatter 键序重排（+2/-2，7 键行序 `title→doc_kind→status→created→updated→owner→related_features` → 目标序 `related_features→doc_kind→status→title→created→updated→owner`；key 名/值/引号/正文逐字不变；文件行数 253 不变）
- **MC1（语义零变化）**：Node 脚本分别解析 `git show 70077ab^:docs/features/F012-ledger-report.md`（= kickoff `20b1e28`）与改写后文件 frontmatter（逐行 `key: value`，key 取首个 `:` 前、value 取首个 `:` 后 trim）→ `assert.deepStrictEqual(before, after)` → **PASS，exit 0**（7 键映射全等）
- **MC2（键序 + 值逐字）**：`Object.keys(after)` 严格 == `['related_features','doc_kind','status','title','created','updated','owner']`；7 个值逐字 `===` 改写前 → **PASS**（`related_features=[F007, F008, F002, F004, F010]` / `doc_kind=feature` / `status=done` / `title="F012: 账目报表渲染 renderLedgerReport + ledger-report CLI"` / `created=2026-12-29` / `updated=2026-12-29` / `owner=architect`）
- **MC3（diff 边界）**：`git diff --name-only 70077ab^ 70077ab` → 恰 1 文件 `docs/features/F012-ledger-report.md`（numstat `2 2`，行数 253 = 253 净 0 行差，无正文改动）；PR 全区间 `git diff --name-only 8cda753..<head>` → 恰 **3 文件**（BACKLOG.md / F012 doc / 本 F017 doc）；治理面 / `src/` / `test/` / `scripts/` / `package.json` diff 计数 **0** → **PASS**
- **MC4（回归，改写后 fresh，cwd=/home/ming/agent/SuperFinaceTeam @ 70077ab 工作树）**：`npm test` exit=0（**386 pass / 0 fail**，基线 386 不变）/ `npm run check` exit=0（**27 文件**）/ `npm run build` exit=0 / `git diff --check` exit=0 → **PASS ×4**
- 收尾：同一 PR 内同步本 doc `status: done` + AC×6 勾选 + BACKLOG F017 行 `done`（行保留）；执行方式 = 短 PR（`mechanical/f017-f012-frontmatter-keyorder` → main，merge owner = coder，`gh pr merge --merge`，无 force push）
- lane 判定：mechanical_fast_lane（五要素成立，见上「Lane 判定」节；免 worktree / 独立 review / design_gate / full gate，MC1–MC4 即质量证据；F009 PR #18 先例）
