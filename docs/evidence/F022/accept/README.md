# F022 验收证据（acceptor 独立验收 · docs/evidence/F022/accept/）

- acceptor：acceptor-agent（独立于实现 coder-agent、reviewer-agent）
- 被验收 revision：`origin/main @ 4cb67abb71f51d83c2f9bcceeb35abff6215ea43`（PR #42 merge commit；reviewedHead `5bd7af7db4b3b0dadd536fa439839e6b03b78592`）
- 隔离环境：fresh clone `/home/ming/agent/SuperFinaceTeam-accept-f022`（工作树干净），
  实例 `node scripts/ledger-web.mjs --data examples/web-sample-ledger.csv --rates examples/web-sample-rates.json --base CNY --host 127.0.0.1 --port 3121`
  （端口 3121 独立，避开 runtime 3005/3014、Alpha 3007/3016 及 coder/reviewer 工位端口 3115/3117）
- 日期：2027-01-02；工具：真实 chromium（Playwright MCP）+ curl + node 库对照

## 文件

| 文件 | 内容 |
|---|---|
| `contract-transcript.sh` / `curl-transcript.txt` | AC-1/2/3/4/5 契约面 curl 对照转录（部分更新、note 清除、parseMoney 逐字、未知键、409 零变化、405+Allow、深/越界 404、413 双方法、DELETE 无 body + splice） |
| `lib-consistency-check.mjs` / `lib-consistency.txt` | AC-9：变更后状态用库管道（filterLedger → sortLedgerCurrency / summarizeLedgerCurrency / meta）复算，四项 API 输出逐字节一致 |
| `A1-default.png` | 默认态：12 条、合计 30,477.27、备注/操作列、常驻持久化提示 |
| `A2-edit-mode.png` | 编辑模式（#0 预填 35.5/CNY，过滤视图保持） |
| `A3-edit-invalid.png` | 非法金额 `abc`：内联红字逐字 `parseMoney: invalid numeric format in "abc"`，服务端零 PATCH |
| `A4-after-edit.png` | 编辑保存后（已更新：餐饮 46→19 CNY，汇总实时刷新 + 行高亮） |
| `A5-delete-confirm.png` | 行内确认态：仅该行切换 [确认删除][取消]，其余行正常 |
| `A6-after-delete.png` | 确认删除后：`已删除：餐饮 19 CNY`、行消失、汇总一致（餐饮 132.8） |
| `A7-edit-409-redraft.png` | 409 冲突恢复（round-1 P2 修复点）：红字 `entry changed since last read`、草稿 60 保留、停留编辑态、列表已刷新（外部改 40） |
| `A8-edit-409-retry-ok.png` | 重试提交成功：`已更新：餐饮 60 CNY`、服务端 60 |
| `A9-edit-404-exit.png` | 404 恢复：红字 `entry not found` + 退出编辑态回新增 + 列表刷新 |
| `A10-narrow.png` | 窄屏 390px：body scrollWidth=390 无横向溢出，操作列经 `.table-scroll` 滚动可达 |
| `A11-after-restart-csv-state.png` | Q1=1A 重启语义：重启后回 CSV 装载态（12 条、合计 30,477.27），会话内编辑/删除零残留 |
| `A12-empty-state.png` | 删至空集：meta entryCount=0，空态文案含「可通过下方表单新增」 |

## 额外观察（如实记录）

- 外部 DELETE 编辑目标自身下标时（splice 使同下标指向新条目），浏览器提交得到 **409 + 重对齐**
  而非 404 —— 与 Impl Notes **N6**（canonical index 位移语义，reviewer round-2 P3 stance=accept）
  完全一致；真正 404 用「外部删除最大下标」路径复现（A9）。
- 验收过程曾因 shell 引号问题让两次探针请求误走代理（503 噪音）；已修正为 `--noproxy '*'`
  重跑，本目录转录为干净最终版。验收实例生命周期管理正常（SIGTERM 后因浏览器 keep-alive
  连接悬挂属优雅退出语义，非缺陷）。
