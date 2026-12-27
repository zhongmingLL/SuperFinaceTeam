---
feature_ids: [F001]
related_features: []
topics: [skeleton, tooling, governance]
doc_kind: spec
status: done
---

# F001: 初始化最小可运行项目骨架

## Why

仓库（zhongmingLL/SuperFinaceTeam）刚完成 governance bootstrap，只有治理文件，没有可运行的项目骨架：没有 README、package.json、测试，profile 里 test/check/build 全是 `unknown`。任何后续 feature 都没有可复用的命令入口与验证基线。本 feature 建立最小可运行骨架：声明 test / check / build 三条真实命令（零依赖、只用 Node 内置能力），让后续开发有统一验证入口。

## What

- `package.json`（ESM、private、零依赖）：`test` / `check` / `build` 三条 npm scripts
- `src/index.js`：最小纯函数模块（`sum`），仅作为测试对象，不代表业务方向
- `test/index.test.js`：Node 内置测试（`node:test` + `node:assert/strict`）
- `scripts/check.mjs`：全仓 JS 语法门（遍历 `src/` `test/` `scripts/` 逐个 `node --check`）
- `scripts/build.mjs`：包完整性验证（package.json 可解析 + `main` 入口文件存在）
- `README.md`：项目说明、环境要求、命令用法、目录结构、治理指针
- `.gitignore`：`node_modules/`
- `superagentteam.project.yaml`：`commands` 更新为真实命令（唯一允许改动的治理文件段落）
- `docs/features/F001-project-skeleton.md` + `BACKLOG.md` F001 行（本文件）

## Acceptance Criteria

- [x] AC-1: `docs/features/F001-project-skeleton.md` 存在且含 Why / What / AC / AC-E2E / Risks；`BACKLOG.md` 有 F001 行
- [x] AC-2: `npm test`（`node --test`）通过，且含对 src 代码的真实断言（≥2 条）
- [x] AC-3: `npm run check` 通过（覆盖 src/ test/ scripts/ 下所有 .js 与 .mjs）
- [x] AC-4: `npm run build` 通过（package.json 解析 + main 入口存在验证）
- [x] AC-5: `superagentteam.project.yaml` 的 commands.test/check/build 为真实命令且与 package.json scripts 一致
- [x] AC-6: README.md 说明用途、Node 版本要求与三条命令；命令均可真实运行
- [x] AC-7: 零运行时依赖（package.json 无 dependencies；不执行 npm install 即可跑通全部命令）
- [x] AC-8: 治理文件正文不被修改（AGENTS.md managed block、docs/sop/ 不动；唯一例外是 superagentteam.project.yaml 的 commands 段）

不在范围内：CI、lint 工具、TypeScript、任何 npm 依赖、monorepo/workspace、业务逻辑、部署、AGENTS.md 正文变更。

## 设计决策（均已实测验证）

- `package.json`: `name=superfinaceteam`, `version=0.1.0`, `private=true`, `type=module`, `engines.node>=20`, `main=src/index.js`
- test 脚本 = `node --test`（无参数默认发现）。实测 Node v24.19.0：目录参数 `node --test test/` 与 `node --test test` 报 MODULE_NOT_FOUND 不可用；无参数默认发现 pass exit=0 / fail exit=1；`npm test` exit=0。
- check 脚本 = 遍历 src/ test/ scripts/ 的 .js 与 .mjs 逐个 `node --check`（实现覆盖 .js+.mjs，为设计时 ".js" 措辞的超集；`scripts/` 下两个脚本均为 .mjs，仅查 .js 会使该目录空转）。实测 `node --check` 对 type=module 的 .js ESM 与 .mjs 均 exit=0。
- build 脚本 = 校验 package.json `JSON.parse` 成功 + `main` 指向文件存在；不产出构建物（纯 JS 无编译），README 中明确说明这是完整性验证而非产物构建。
- `src/index.js` 导出 `sum(a, b)` 纯函数；测试含 ≥2 条断言（含边界输入）。

## 测试设计（SOP §7.1.4）

本 feature 是基础设施 / 命令面，无 UI / API / 集成面，真实入口 = 仓库根的 npm scripts。

- 层级：命令级验证（全部经真实入口 `npm test` / `npm run check` / `npm run build`）；"端到端" = 从干净 worktree 直接运行三条命令，不做前后端 E2E。
- 数据与环境：无持久化、无外部服务、无 env 依赖；Node >= 20（本机 v24.19.0）。
- 失败判据：干净树上任一命令 exit != 0 即 fail；`npm test` 必须能抓住损坏的 src（mutation 验证：临时破坏 `sum` 必须转红，证据留档后还原）。
- AC 覆盖映射：
  - AC-1 ← 文件检视 + git diff
  - AC-2 ← `npm test` + mutation 红灯证据
  - AC-3 ← `npm run check`
  - AC-4 ← `npm run build`
  - AC-5 ← 读 profile 并与 package.json scripts 逐项对照
  - AC-6 ← 读 README + 命令真实运行
  - AC-7 ← 读 package.json（无 dependencies 字段）
  - AC-8 ← `git diff fb7e6e1..HEAD` 确认治理正文零变更

## AC-E2E

- B（行为）：干净 worktree 上 `npm test` 直接运行通过
- U（上游命令）：`npm run check`、`npm run build` 通过
- P（profile 一致性）：`superagentteam.project.yaml` commands 与 package.json scripts 逐字对应

## Risks

- `node --test` / `node --check` 行为随 Node 版本漂移 → `engines >=20` 锁定下限；本设计已在 v24.19.0 实测通过
- AGENTS.md managed block 仍写 `unknown`（operator 约束不改治理正文）→ 接受的残留漂移，后续治理变更时对齐
- 未来引入依赖 / 框架的冲动 → 已列 out of scope；引入依赖必须新开 feature 走完整流程
- `engines.node >=20` 宽于实测环境（v24.19.0）：`scripts/check.mjs` 用到 `readdirSync` recursive（≥20.1）与 `Dirent.parentPath`（≥20.12，代码内有 `.path` fallback）→ review P3 accept 处置：不收紧代码，在此记录真实可用下限
