---
feature_ids: [F007]
topics: [plan, cli, aggregation]
doc_kind: plan
status: active
---

# F007 实施计划：财务汇总 CLI（summarize + ledger-cli）

> 计划承接 `docs/features/F007-ledger-summary.md` 的钉定契约（D1–D8 + 向量表 = 唯一对表基准）。
> 跨组件（lib + CLI + tests + docs）→ 按 SOP 分 Phase 实现；每 Phase 有独立 RED 判据与验证门。

## Goal & Scope

- **Goal**：`summarize(entries)` 聚合原语 + `scripts/ledger-cli.mjs` 真实命令行入口 + 单元/集成测试 + README/docs 真相。
- **In scope**：恰 8 文件（AC-9 清单）。**Out of scope**：package.json / 治理文件 / 既有 src / 依赖 / 流式读取 / locale 排序 / 十进制精确聚合。

## 关键契约与依赖

| 契约 | 真相源 | 消费方 |
|---|---|---|
| summarize 向量 A1–A11 / R1–R12 + 消息模板 | feature doc 钉定表 | P2 CLI 的 `invalid data` 消息复用（D8）；P1 测试 |
| CLI 退出码 0/1/2 + stdout 逐字节格式 | feature doc C1–C9 | P2 集成测试；README 文档 |
| check 门覆盖新 .mjs | F001 建立（scripts 递归扫描） | P2 交付即被 check 覆盖，无需改 scripts |

无外部依赖；P2 依赖 P1（CLI 调 summarize）；P3 依赖 P1+P2（文档描述真实行为）。

## Phase 1 — lib：`src/ledger.js` + `test/ledger.test.js`

- **工作单元**：TDD。先写 A1–A11/R1–R12 测试 → **RED**（`ERR_MODULE_NOT_FOUND`，72 既有测试仍绿）→ 最小实现
  （D1–D7：Array.isArray 门 → entry 形状门 → category 门 → amount 门 → Map 按输入序累加 → `Object.fromEntries` + 默认 sort）→ **GREEN**。
- **验证**：`npm test` 全绿（72 既有 + 新增）；mutation M1–M5 逐个独立转红后还原复绿（M5 = naive 累加变异，A8 抓红）。
- **完成判据**：AC-2/3/4/5 证据齐；`npm run check` 含新 src/test 文件。

## Phase 2 — CLI：`scripts/ledger-cli.mjs` + `test/ledger-cli.test.js`

- **工作单元**：TDD。先写 C1–C9 spawn 测试 → **RED**（模块不存在）→ 实现（argv 恰 1 → exit 2 usage；
  readFileSync 错误 → exit 1 cannot read；JSON.parse 错误 → exit 1 invalid JSON；summarize TypeError → exit 1 invalid data；
  成功 → stdout `JSON.stringify(summary,null,2)+"\n"`，exit 0）。测试侧 cliPath 用 `import.meta.url` 锚定，
  临时文件 `mkdtempSync(os.tmpdir())` + 清理。
- **验证**：C1–C9 全绿（真实 exit code / stdout 逐字节 / stderr）；mutation M6（usage exit 2→1 或 stderr→stdout）转红后还原。
- **完成判据**：AC-6/7 证据齐；`npm run check` 计数 14 文件（10 既有 + 4 新增，新 .mjs 自动纳入）。

## Phase 3 — README + truth docs

- **工作单元**：README 加 ledger 模块段 + CLI 命令说明（用法示例逐条实测一致）；本 doc AC 勾选留 completion 真相同步
  （按 F002–F006 先例，impl 轮不改 status/done 状态，BACKLOG 行随分支 in-progress）。
- **验证**：README 示例 node 直跑实测；`git diff main` 边界 = 恰 8 文件；三命令复绿。

## 执行与交付顺序

1. 单 PR（`feature/F007-ledger-summary` → main），按 Phase 分 commit（P1 lib / P2 CLI / P3 docs）。
2. 全部 Phase 完成后跑全量三命令 + M1–M6 全套 → quality_gate（对照 AC×10 逐项给证据）→ PR → reviewer
   （向量逐字核对 + 独立 mutation 复现；条款：任何向量不符或边界漏洞 → changes_requested）→ merge → acceptance → completion。
3. 每个 Phase 结束跑一次 targeted（`npm test`）；最终 quality_gate 前全量 fresh 复跑。

## 验收映射（Phase → AC）

| AC | Phase | 证据 |
|---|---|---|
| AC-1 | kickoff（本轮） | 分支上的 doc + plan + BACKLOG 行 |
| AC-2/3/4 | P1 | 向量逐字断言 + 消息模板 |
| AC-5 | P1 | A8 + M5 守卫证 |
| AC-6/7 | P2 | C1–C9 spawn + M6 |
| AC-8 | P3 | README 示例实测 |
| AC-9 | 全程 | git diff 边界核验 |
| AC-10 | 收尾 | 三命令 fresh run |

## 环境与数据

- Node v24.19.0，零依赖；测试数据 = 测试内构造的临时 JSON（os.tmpdir），不触碰任何真实/生产数据。
- 回滚：单 PR revert 即可，无数据迁移、无运行面激活。

## 风险与开放问题

- 无开放问题（operator seq 140 指定方向；契约级自决已全部钉入 feature doc D1–D8 并实测）。
- 风险承接 feature doc R1–R5；新增执行风险：P2 spawn 测试在慢环境可能有亚秒级抖动 → spawnSync 无超时依赖，
  断言只看 exit/stdout/stderr，不受时序影响。
