# F022 编辑与删除账目 — E2E 浏览器 / 前后端联调 / 变异 / README smoke 证据

> 对应 `docs/features/F022-web-panel-edit-delete.md` @ `8b4a354b` 测试设计 **B1–B10**、**M1–M6**
> 与 AC-1..AC-11。
>
> **状态标签**：`implemented` + `verified locally`（feature worktree `/home/ming/agent/SuperFinaceTeam-f022`，
> branch `feature/F022-web-edit-delete`，base `main@b88ea64`）。未 merge / 未在 Alpha 验收；验收结论由
> acceptor 独立给出。
>
> **Review round 1 修复（P2 + 2×P3）**：`public/app.js` 修复编辑 409/404 后未重对齐
> `editTarget.expect`（P2）与极小金额编辑预填科学计数法（P3）；`README.md` 证据链接改指
> `docs/evidence/F022/impl/README.md`（P3）。新增自动化向量 BF1–BF3（`npm test`，真实 `app.js` +
> 真实 HTTP + 最小 DOM shim）与真实 chromium B11–B13；变异 M7/M8 证明新覆盖能抓红。

## 环境

- worktree：`/home/ming/agent/SuperFinaceTeam-f022`（branch `feature/F022-web-edit-delete`，base `main@b88ea64`）
- Node.js `v24.19.0`
- 浏览器：`~/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`（headless=new，`--no-sandbox --disable-gpu`，CDP 驱动）
- 端口：`127.0.0.1:3115`（避开 SAT runtime 3005/3014、Alpha 3007/3016 与 F020/F021 的 3113/3114）；curl / README smoke 用默认 3000（本地 dev，未触碰 runtime 端口与数据）
- 夹具：`examples/web-sample-ledger.csv` + `examples/web-sample-rates.json`，`--base CNY`（与 F021 相同）
- 记录时间：`e2e-results.json.environment`
- 驱动方式：Node 全局 WebSocket + Chromium DevTools Protocol（`Runtime.evaluate` 原生 setter + input 事件、`.click()` 触发表单/按钮事件、`Page.captureScreenshot`、`Network.requestWillBeSent`、`Page.frameNavigated`）；B9 启动第二个独立 Chromium 进程（双浏览器上下文）

## 夹具

| 用途 | 启动命令（cwd 仓库根） | stdout | 退出 |
|---|---|---|---|
| E2E B1–B13 / curl 对照 | `node scripts/ledger-web.mjs --data examples/web-sample-ledger.csv --rates examples/web-sample-rates.json --base CNY --host 127.0.0.1 --port 3115` | `ledger-web: serving http://127.0.0.1:3115 (entries=12, base=CNY)` | SIGINT exit 0 |
| README smoke（AC-10） | `npm run web -- --rates examples/web-sample-rates.json` | `ledger-web: serving http://127.0.0.1:3000 (entries=12, base=CNY)` | SIGINT exit 0 |

## B1–B13 结果（真实 chromium @ 3115）

机器记录见 `e2e-results.json`（每步 `assertions` / `dom` / `api` / 截图文件名）。

| ID | URL / 操作 | 结果（断言摘要） | 证据 |
|---|---|---|---|
| B1 | `GET http://127.0.0.1:3115/`（等待 content） | 明细表 5 列（类别/金额/币种/备注/操作）；卡片默认新增模式（提交/取消隐藏）；12 行；meta `基准币种 CNY · 共 12 条账目 · 3 种币种`；合计 `30,477.27`；按币种 3 行 / 分类小计 4 行；每行 `编辑/删除` 按钮 + 备注 `—`；行 `dataset.index` 首行 `1` 且携带内容快照；API 对照 `total=30477.268` / `entryCount=12` | `B1-default.png`；`steps.B1` |
| B2 | 类别输入 `餐饮` → 点 Apply | 4 行；合计 `140.3`；行 canonical index 序列 `10,0,6,2`；hash `#category=%E9%A4%90%E9%A5%AE`；`/api/summary?category=餐饮` total 140.3 / `/api/entries?index=1&category=餐饮` index 顺序一致 | `B2-filtered.png`；`steps.B2` |
| B3 | 点行 index 0「编辑」 | 卡片切编辑模式：标题 `编辑账目（#0）`、按钮 `保存修改`/`取消`、四字段预填 `餐饮 / 35.5 / CNY / ''`、焦点 `add-category` | `B3-edit-mode.png`；`steps.B3` |
| B4 | 金额改 `abc` → 点保存修改 | 金额字段内联红字 `parseMoney: invalid numeric format in "abc"`（`invalid` + `aria-invalid=true`）；状态行隐藏；**0 个 PATCH 请求**；明细仍 4 行 / 服务端仍 12 条；首次提交后 live 校验生效（改 `1.2.3` 即时显示对应消息、改回 `abc` 恢复） | `B4-edit-invalid.png`；`steps.B4` |
| B5 | 设 `window.__f022_no_reload=true` 并记录 `performance.timeOrigin`；金额修正 `45.5` + 备注 `午餐` → 点保存修改 | 绿色状态行 `已更新：餐饮 45.5 CNY（备注：午餐）`；退出编辑回新增、表单清空；`window.__f022_no_reload` 存活、`timeOrigin` 不变、`Page.frameNavigated` 增量 0（无整页刷新）；合计 `140.3 → 150.3`、CNY 原币/折算 `53.5 → 63.5`、分类小计 `150.3`、明细行 `45.5` + 备注 `午餐` + `row-new` 高亮；PATCH `/api/entries/0` 恰 1 次 200；`/api/summary?category=餐饮` 150.3、全量 `/api/summary` 30487.268、`/api/entries?index=1` note `午餐` | `B5-after-edit.png`；`steps.B5` |
| B6 | 再点编辑 index 0 → 清空备注 → 保存修改 | 绿色状态行 `已更新：餐饮 45.5 CNY`（无备注后缀）；行备注列显示 `—`；金额仍 `45.5`；`GET /api/entries?index=1` 该条目无 `note` own 键 | `B6-note-cleared.png`；`steps.B6` |
| B7 | 点 index 10「删除」→ 确认态截图 →「取消」→ 再「删除」→「确认删除」 | 确认态：行 `row-confirm` + `[确认删除][取消]`，全页仅 1 行确认态；取消：回 `编辑/删除`、零 DELETE 请求、服务端条目数不变；确认删除：行消失、绿色操作状态行 `已删除：餐饮 18 CNY`、合计 `150.3 → 132.3`、`/api/meta entryCount 12 → 11`、`/api/summary?category=餐饮` 132.3、`/api/entries` 3 行 | `B7-delete-confirm.png`、`B7-after-delete.png`；`steps.B7` |
| B10 | Reset 全量 11 行 → 视口 390×900 | `innerWidth=390`；`documentElement.scrollWidth=375` / `body.scrollWidth=375`（纵向滚动条 15px，无横向溢出 `<=390`）；`.table-scroll` clientWidth 313 / scrollWidth 329；滚到最右后末行「删除」按钮 rect `left=287.9 / right=333.9`（视口内可达）；确认态同样无横向溢出且按钮为 `确认删除,取消` | `B10-narrow-default.png`、`B10-narrow-confirm.png`；`steps.B10` |
| B9 | 双浏览器进程（A=9333 / B=9334）同读 11 行；B 删除 index 3（娱乐 1500 JPY）；A 用陈旧 11 行视图对同一下标 3 点删除 + 确认 | B 删除成功（服务端 10 条）；A 收到 409：状态行红字 `entry changed since last read`（`action-status bad`）+ 自动静默刷新对齐 10 行，index 3 现为真实条目 `工资 12000 CNY`；服务端仍 10 条（仅 B 删 1 条，无错删），`/api/entries?index=1` index 3 = 工资 12000 | `B9-stale-conflict.png`；`steps.B9` |
| B11 | A 点 index 0「编辑」（预填 `餐饮 / 45.5 / CNY`）→ 外部并发 PATCH index 0 amount `46` → 页面草稿改 `50` 点「保存修改」（首次 409）；随后不动草稿再点「保存修改」 | 首次：红色状态行 `entry changed since last read`、列表刷新 index 0 = `46`、仍停留编辑态且草稿保留 `50`、服务端仍 46；重试：绿色 `已更新：餐饮 50 CNY`、退出编辑回新增、行高亮 50、`window` 记录 PATCH 响应恰为 `[409, 200]`、API index 0 = 50 | `B11-edit-409-conflict.png`、`B11-edit-409-retry-ok.png`；`steps.B11` |
| B12 | A 点末位 canonical index 9「编辑」→ 外部 DELETE `/api/entries/9`（服务端 10 → 9 条）→ 页面草稿 `12.5` 点「保存修改」→ 404 | 红色状态行 `entry not found`（`bad`，可见）、卡片回到新增模式（标题 `新增账目` / 按钮 `提交` / 取消隐藏）、表单重置（草稿清空）、列表刷新对齐 9 行且无越界行、服务端 9 条 | `B12-edit-404-exit.png`；`steps.B12` |
| B13 | 外部 PATCH index 0 amount `0.0000001`（存储 1e-7）→ A 重载页并点 index 0「编辑」→ 未修改直接点「保存修改」 | 预填 `#add-amount` = `0.0000001`（非 `1e-7`）；未修改直接保存成功：绿色 `已更新：餐饮 1e-7 CNY`、退出编辑回新增、`/api/entries?index=1` index 0 amount = 1e-7 | `B13-tiny-amount-prefill.png`、`B13-tiny-amount-saved.png`；`steps.B13` |
| B8 | A 重载 9 行后逐条 UI 删除至空集 | 每行走 `[删除] → [确认删除]`；空态可见、content 隐藏；文案 `数据集为空（0 条账目）。可通过下方表单新增，或用 --data 提供账目 CSV 后重启服务。`；`/api/meta entryCount=0`、`/api/summary total=0` | `B8-empty-state.png`；`steps.B8` |

补充说明（诚实边界）：

- B3–B5 输入通过 CDP `Runtime.evaluate` 调用原生 input setter + `input` 事件、按钮通过 `.click()` 触发真实表单/点击事件链路；不是 CDP `Input.insertText` 逐键输入。
- B4 的内联错误由前端校验阻断提交（PATCH 请求计数 0）；服务端 400 逐字消息由单元测试 HP9/HP15 与 `curl-transcript.txt` 独立验证；M6 证明移除客户端 parseMoney 校验后 B4 转红（服务端 400 只落红色状态行、金额字段无内联错误）。
- B9 的“双浏览器上下文”由两个独立 Chromium 进程（独立 profile、不同调试端口）共享同一服务端实现；A 的陈旧视图由其 DOM 保留的旧行自然形成。
- B11/B12 为 review round 1 P2 恢复路径的真实浏览器证据：B11 在 409 静默刷新后按全量 `?index=1` 重对齐 `editTarget.expect`，保留表单草稿 50 并停留编辑态，二次点击「保存修改」成功（PATCH 响应 409 → 200）；B12 在外部删除导致目标下标越界（404 `entry not found`）后保留红色状态行并退出编辑态回新增模式。
- B13 为 P3 修复证据：外部把 index 0 金额改为 `0.0000001` 后，编辑预填为纯十进制 `0.0000001`（非 `1e-7`），未修改直接保存成功（服务端值 `1e-7`）。展示层按 F020 契约最多 2 位小数，表格显示 `0`；API / 存储仍为原始 1e-7。
- B8 起始行数改为动态读取（B12 外部删除后剩 9 条），逐条删至空集。
- B10 的 390px 视口下 headless Chromium 经典纵向滚动条占 15px，故 `scrollWidth=375 < innerWidth=390`；判据按“无横向溢出（`scrollWidth <= innerWidth`）+ 操作列滚动可达”断言，度量值已写入 `steps.B10.metrics`。
- 截图由 CDP `Page.captureScreenshot` 产出（不含浏览器地址栏）；B10 截图为 `entries-card` 滚动到视口内的画面。
- 失败反馈 400（PATCH/DELETE）由单测 + curl 验证逐字消息；页面在客户端校验通过后正常不会 400（除非契约漂移或 409/404 陈旧场景，B9 已真实触发）。

## 前后端联调对照（API ↔ DOM）

正常夹具基线与 B5/B7 后的对比（详见 `e2e-results.json.api` 与 `curl-transcript.txt`）：

- 基线：`/api/meta` entryCount=12；`/api/summary` total=30477.268；`/api/entries?index=1` 12 条，首项 `{index:1, 交通, 12, CNY}`，index 序列 `1,10,5,0,6,7,2,11,3,9,4,8`（排序视图顺序与缺省 GET 一致，仅新增首键 index）。
- B5 编辑 index 0（餐饮 35.5 → 45.5 + 备注 午餐）：过滤 `餐饮` `/api/summary` total 150.3（CNY 63.5 / JPY 800→40 / USD 6.5→46.8）；全量 `/api/summary` total 30487.268；`/api/entries?index=1` index 0 新值 + `note:"午餐"`（首键仍 index）。
- B6 清空备注：`/api/entries?index=1` index 0 无 `note` 键（3 键），DOM 备注列 `—`。
- B7 删除 index 10：`/api/meta` entryCount 11；`/api/summary?category=餐饮` 132.3；`/api/entries?index=1&category=餐饮` 3 行；后续 canonical index 前移由 HD6/HI6 与 curl 对照覆盖。
- B9 陈旧删除：409 `entry changed since last read`（`conflict`）且服务端计数只减 B 的 1 次。

## curl 对照（AC-1 / AC-2 / AC-4 / AC-5）

完整命令与响应见 `curl-transcript.txt`（真实 `curl` 对 3115 夹具）：基线 meta/summary、`?index=1` 首键与序列、缺省 GET / `?index=` 无 index 键（零破坏）、PATCH happy / 部分更新 / 陈旧 409 / parseMoney 400 / 未知键 400 / id 400/404、405 矩阵（`GET /api/entries/0` → `Allow: PATCH, DELETE`；`PATCH/DELETE /api/entries` → `Allow: GET, POST`；`PATCH /api/summary` → `Allow: GET`）、更深子路径 404、413 >64 KiB（`PATCH /api/entries: body too large (limit 65536 bytes)`）、DELETE 409 / 200 / 无 body 200 / 删除后 meta entryCount 与 index 重排。

## 自动化向量 BF1–BF3（`npm test`，review round 1 修复新增）

`test/ledger-web-edit-delete.test.js` 新增 BF 系列：用最小 DOM shim + 真实 HTTP 服务加载真实
`public/app.js`（内联 `src/money.js` 的 `parseMoney`，无新依赖），覆盖：

- BF1：编辑 409 → 静默刷新重对齐 expect、保留表单草稿 → 重试成功（PATCH 恰两次：409 + 200）
- BF2：编辑 404（目标越界/被外部删除）→ 红色状态行保留 + 退出编辑态回新增模式
- BF3：极小金额 `0.0000001` 编辑预填为纯十进制（非 `1e-7`），未修改直接保存成功
- S4：README 的 F022 证据链接均指向真实存在的文件

## 变异 M1–M8（逐个独立转红 → 还原复绿）

机器记录见 `mutation-results.json`（每个变异前保留原文、施加单一变异 → 跑全量 `node --test` 或真实 chromium 探针 → 观察 RED → 还原 → 复跑全量 GREEN）。

| ID | 变异 | 目标 | 抓红向量（实测） |
|---|---|---|---|
| M1 | PATCH 绕过 parseMoney（直接 `Number(amount)`） | `src/ledger-web.js` | HP9 红（连带 HP6）；全量非零；还原后 634/634 绿 |
| M2 | expect 守卫删除（`expectMatches` 恒 true，PATCH + DELETE） | `src/ledger-web.js` | HP14 / HD2 / N6 / BF1 红；还原后全绿 |
| M3 | DELETE 不 splice（只返回 removed，数组不变） | `src/ledger-web.js` | HD1 / HD2 / HD5 / HD6 / HI6 / N1 / N6 / BF2 红；还原后全绿 |
| M4 | 缺省 GET 泄漏 index 键（移除 opt-in 门） | `src/ledger-web.js` | HI1 / HI2 / HI4 / HI7 + 既有 F020/F021 字节断言（H4/H16/H17/W6/W7/W8）红；还原后 634/634 绿 |
| M5 | 前端删除跳过确认态（首击直接 DELETE） | `public/app.js` | 真实 chromium B7 探针红：首击「删除」直接发出 1 个 DELETE，行 12 → 11（未停留确认态）；还原后全绿 |
| M6 | 前端编辑跳过客户端 parseMoney 校验直提 | `public/app.js` | 真实 chromium B4 探针红：`err-amount` 保持隐藏、发出 1 个 PATCH，服务端 400 只落状态行 `parseMoney: invalid numeric format in "abc"`；还原后全绿 |
| M7 | 编辑 409/404 后不重对齐 `editTarget.expect`（退回 53092ae 旧行为） | `public/app.js` | BF1 / BF2 红（重试仍 409 / 404 后未退出编辑态）；还原后 634/634 绿 |
| M8 | 编辑预填金额退回 `String(entry.amount)` | `public/app.js` | BF3 红（预填为 `1e-7` 非 `0.0000001`，保存被客户端 parseMoney 拦截）；还原后 634/634 绿 |

## README smoke（AC-10）

完整记录见 `readme-smoke.txt`（默认端口 3000，`npm run web -- --rates examples/web-sample-rates.json`）：

- 启动 stdout `ledger-web: serving http://127.0.0.1:3000 (entries=12, base=CNY)`；README 的 GET / POST curl 示例输出逐字节一致（POST 后 `/api/summary` total=30522.768）
- README F022 curl 示例：`GET /api/entries?index=1`（含新增行 `index=12`）、PATCH `/api/entries/0` + expect → 200 `{"entry":{...,"amount":45.5,"note":"午餐"}}`、陈旧 expect → 409 `entry changed since last read`、非法金额 `abc` → 400 parseMoney、DELETE + expect → 200 `removed`、`/api/meta entryCount` 13 → 12
- 页面常驻提示（HTML 含 `新增 / 编辑 / 删除仅保存在当前服务进程内，重启后需从 CSV 重新录入。`）与空态文案（app.js 含 `可通过下方表单新增，或用 --data 提供账目 CSV 后重启服务。`）各 1 处命中
- 重启服务后 `/api/meta` entryCount 回到 12、`/api/summary` total=30477.268：验证 Q1=1A 内存语义与 README 描述一致

## 证据文件清单

| 文件 | 内容 |
|---|---|
| `B1-default.png` | B1 默认态（5 列明细 + 新增卡片 + 汇总） |
| `B2-filtered.png` | B2 类别过滤 `餐饮`（4 行 / 140.3 / dataset.index 断言） |
| `B3-edit-mode.png` | B3 编辑模式卡片（标题 `编辑账目（#0）`、预填、保存修改/取消） |
| `B4-edit-invalid.png` | B4 非法金额 `abc` 内联红字（无 PATCH） |
| `B5-after-edit.png` | B5 保存成功：绿色状态行 + 汇总实时刷新 + 行高亮 + 备注午餐 |
| `B6-note-cleared.png` | B6 清空备注后：状态行无备注后缀 + 行备注 `—` |
| `B7-delete-confirm.png` | B7 行内确认态 `[确认删除][取消]`（单行危险色） |
| `B7-after-delete.png` | B7 确认删除后：行消失 + 绿色操作状态行 + 汇总刷新 |
| `B8-empty-state.png` | B8 逐条删至空集：空态文案含「可通过下方表单新增」 |
| `B9-stale-conflict.png` | B9 双浏览器陈旧守卫：红字 `entry changed since last read` + 自动刷新对齐 |
| `B11-edit-409-conflict.png` | B11 编辑 409：红字 + 列表刷新 46 + 编辑态保留草稿 50 |
| `B11-edit-409-retry-ok.png` | B11 重试成功：绿色 `已更新：餐饮 50 CNY` + 行高亮 50 + 回新增模式 |
| `B12-edit-404-exit.png` | B12 编辑 404：红字 `entry not found` + 退出编辑态回新增模式 |
| `B13-tiny-amount-prefill.png` | B13 极小金额编辑预填纯十进制 `0.0000001` |
| `B13-tiny-amount-saved.png` | B13 未修改直接保存成功（`已更新：餐饮 1e-7 CNY`） |
| `B10-narrow-default.png` | B10 390px 窄屏默认态（卡片内横向滚动，无 body 横向溢出） |
| `B10-narrow-confirm.png` | B10 390px 窄屏确认态（滚动到操作列可见 `[确认删除][取消]`） |
| `e2e-results.json` | 机器记录：环境、夹具 stdout/退出、B1–B10 DOM/API 快照、断言、截图列表 |
| `curl-transcript.txt` | curl 对照完整命令 + 状态码 + 响应 |
| `mutation-results.json` | M1–M6 变异红名单实测记录（含还原复绿） |
| `readme-smoke.txt` | README 命令 / curl 示例 / 重启内存语义实测记录 |
| `../design/` | design_gate 阶段可移植原型截图（kickoff 产物，保留不动） |
