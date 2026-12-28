---
feature_ids: [F009]
related_features: [F001]
topics: [mechanical, package-json, scripts, fast-lane]
doc_kind: spec
status: in-progress
---

# F009: 机械改写 — package.json scripts 键序规范化（mechanical fast lane）

## Why

operator seq 201 指定：`package.json` 的 `scripts` 键当前为插入序 `test → check → build`，规范为字母序 `build → check → test`，提升可读性与确定性。纯机械改写：JSON 语义零变化、行为零变化、可逆（单 commit 回滚）、无已知冲突、有精确机器检查——按 **mechanical_fast_lane** 走（operator 指定，architect 核验判定成立）。

## What

- 仅重排 `package.json` 中 `scripts` 对象的键序为字母序：`build` → `check` → `test`（三个值逐字不变）
- 其余字段、值、缩进完全不变（name / version / private / type / engines / main 零改动）
- 范围外：不增删 scripts、不改任何 script 值、不重排其他顶层键、不动 src/ test/ scripts/ README/ 治理文件（AGENTS.md / docs/sop / superagentteam.project.yaml）

## Lane 判定（mechanical_fast_lane）

- **判定成立（五要素）**：① 确定性机械改写（键排序，结果唯一）② 可逆（单 commit 回滚）③ 无已知冲突（operator seq 201 指定）④ 精确机器检查证明 JSON 语义零变化（MC1–MC4 见下）⑤ 非 behavior / contract / data / security / SOP 面——scripts 值不变，npm 对键序无语义依赖，F001 profile commands 对应关系不变
- **design_gate**：不适用——需求由 operator 全量指定，无开放问题
- **执行方式**：短 PR——main 受保护（W0a）；mechanical lane 免 worktree / 独立 review / full gate，机器检查 MC1–MC4 即质量证据；merge owner = coder（fast lane self-merge 先例：F005 PR #10）
- **记录要求**：如实记录 lane 判定 + 机器检查证据（命令 + exit code + 输出摘要）+ 执行方式（短 PR）

## 基线 fresh 实测（architect kickoff，@ main 5eab6f1，Node v24.19.0）

- `scripts` 当前键序 `["test","check","build"]`；值：`test=node --test` / `check=node scripts/check.mjs` / `build=node scripts/build.mjs`
- 文件为标准 `JSON.stringify(parsed, null, 2) + "\n"` 规范格式（15 行 + 尾换行，canonical check = true）→ **执行方式钉定：重序列化（scripts 键排序后整体 `JSON.stringify(,2)+'\n'` 写回），天然满足 MC4 字节级最小 diff（仅 scripts 块内 3 行顺序变化）**

## 钉定机器检查（MC1–MC4，coder 执行时全部留证）

- **MC1 语义零变化**：改写前（main @ 5eab6f1）与改写后 `package.json` 各自 `JSON.parse` 后 `assert.deepStrictEqual`，exit 0
- **MC2 键序**：`Object.keys(parsed.scripts)` 严格等于 `['build','check','test']`
- **MC3 回归**：`npm test` / `npm run check` / `npm run build` 全部 exit 0（真实 npm 入口，改写后 fresh 复跑）
- **MC4 diff 边界**：`git diff` 仅 `package.json` scripts 块内 3 行顺序变化；feature 全区间除本文件 + kickoff 工件（本 doc + BACKLOG F009 行）外零改动

## Acceptance Criteria

- [ ] AC-1: 本 doc + BACKLOG F009 行存在（in-progress 随分支；done + 勾选随合并收尾同步）
- [ ] AC-2: `Object.keys(scripts)` == `['build','check','test']`，三个值逐字不变
- [ ] AC-3: MC1 deep-equal PASS（JSON 语义零变化）
- [ ] AC-4: MC3 三命令 exit=0 ×3（改写后 fresh）
- [ ] AC-5: MC4 diff 边界成立：除 package.json scripts 块 + kickoff 工件外零改动；治理文件、src/、test/、scripts/ 零触碰；零新增依赖

## AC-E2E

机械改写无用户可见行为面。E2E 等价验证 = MC1（语义）+ MC2（键序）+ MC3（三命令真实 npm 入口）+ MC4（字节级 diff 边界），全部为精确机器检查，无需独立 review（mechanical lane）。

## Risks

- R1: 整体重序列化依赖文件为规范 `JSON.stringify(,2)` 格式——已在基线 fresh 实测为 true；MC4 字节级边界守护（超出 scripts 块的任何 diff 即失败）。
- R2（F001 起遗留，本 feature 不触发）：AGENTS.md / yaml commands 双源无自动一致性校验——本轮 scripts 值与命令对应关系不变，不触发。

## 开放问题

无（operator seq 201 全量指定；MC1–MC4 为 operator 给定三项检查的字节级补充钉定）。
