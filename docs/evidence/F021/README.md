# F021 新增账目 — E2E 浏览器 / 前后端联调 / 变异 / README smoke 证据

> 对应 `docs/features/F021-web-panel-add-entry.md` @ `d75e4e1` 测试设计 **B1–B7**、**M1–M5**
> 与 AC-6 / AC-7 / AC-8 / AC-9。
>
> **状态标签**：`implemented` + `verified locally`（feature worktree `/home/ming/agent/SuperFinaceTeam-f021`，
> branch `feature/F021-web-add-entry`）。未 merge / 未在 Alpha 验收；验收结论由 acceptor 独立给出。

## 环境

- worktree：`/home/ming/agent/SuperFinaceTeam-f021`（branch `feature/F021-web-add-entry`，base `main@8f49f57`）
- Node.js `v24.19.0`
- 浏览器：`~/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`（Google Chrome for Testing 159.0.8154.6，`--headless=new --no-sandbox --disable-gpu`）
- 驱动方式：DevTools Protocol（Node 全局 WebSocket）；`Runtime.evaluate`（输入事件 + DOM 断言）、`Page.navigate`、`Page.captureScreenshot`、`Network.*`（POST 计数 / 状态码）、B4 等用真实页面点击与输入事件。
- 端口：固定 `127.0.0.1:3114`（避开 SAT runtime 3005/3014、Alpha 3007/3016 与 F020 的 3113；不触碰 runtime 数据）
- 记录时间：`2027-01-01T18:19:20.990Z` – `2027-01-01T18:19:23.356Z`（`e2e-results.json.environment`）

## 三夹具（顺序复用 3114 端口，各自 SIGINT 后 exit 0）

| 夹具 | 启动命令（cwd 仓库根） | stdout | 退出 |
|---|---|---|---|
| 正常（B1–B5, B7） | `node scripts/ledger-web.mjs --data examples/web-sample-ledger.csv --rates examples/web-sample-rates.json --base CNY --host 127.0.0.1 --port 3114` | `ledger-web: serving http://127.0.0.1:3114 (entries=12, base=CNY)` | SIGINT exit 0 |
| 缺 rates（B6） | `node scripts/ledger-web.mjs --data examples/web-sample-ledger.csv --base CNY --host 127.0.0.1 --port 3114` | `ledger-web: serving http://127.0.0.1:3114 (entries=12, base=CNY)` | SIGINT exit 0 |
| curl 对照 | 同正常夹具 | 同上 | SIGINT exit 0 |

## 前后端联调对照（API ↔ DOM，逐值一致）

正常夹具下（POST 前基线）：

- `GET /api/meta` → `{"base":"CNY","entryCount":12,"categories":["交通","娱乐","工资","餐饮"],"currencies":["CNY","JPY","USD"]}`
- `GET /api/summary` → `total=30477.268`（页面展示 `30,477.27`）
- `GET /api/entries` 12 行；`GET /api/entries?category=餐饮` 4 行（6.5 USD / 800 JPY / 35.5 CNY / 18 CNY）

B5 提交 `交通 45.5 CNY（备注：打车）` 后：

- `GET /api/meta` → `entryCount=13`；`GET /api/summary` → `total=30522.768`、`byCurrency.CNY={amount:12156,baseAmount:12156}`、`byCategory.交通=190.54000000000002`
- `GET /api/entries` 13 行，新条目 `{"category":"交通","amount":45.5,"currency":"CNY","note":"打车"}`（note 键透传）
- 页面 DOM：合计 `30,522.77`、CNY `12,156 / 12,156`、交通小计 `190.54`、明细 13 行且新行带 `row-new` 高亮；逐值与 API 一致（`e2e-results.json.api.B5` / `dom.B5`）。

## B1–B7 结果

| ID | URL / 操作 | 结果（断言） | 证据 |
|---|---|---|---|
| B1 | `GET http://127.0.0.1:3114/`（等待 content 可见） | 合计 `30,477.27` + 按币种明细 3 行 + 分类小计 4 行 + 明细 12 行 + 新增账目卡片（4 字段 + 2 个 `<datalist>`：categories 4 项 / currencies 3 项）全部渲染；meta 行 `基准币种 CNY · 共 12 条账目 · 3 种币种`；badge `仅本机 · 可写入` | `B1-default.png`；`e2e-results.json.dom.B1` | 
| B2 | 类别输入框填 `餐饮` → 点 Apply | 明细 4 行、合计 `140.3`，与 `/api/summary?category=餐饮`、`/api/entries?category=餐饮` 逐值一致；hash 同步 `#category=%E9%A4%90%E9%A5%AE` | `B2-filtered.png`；`dom.B2` / `api.B2` |
| B3 | 表单填合法值（交通 / 45.5 / CNY / 打车） | 4 个输入值准确；内容视图保持 | `B3-filled.png`；`dom.B3` |
| B4 | 金额改 `abc` → 点提交 | 金额字段内联红字 `parseMoney: invalid numeric format in "abc"`（`input.invalid` 高亮），状态行保持隐藏；未发出任何 POST（网络请求计数 0）；条目仍 12 行、合计 `30,477.27`、服务端 `/api/meta` entryCount 仍 12；首次提交尝试后逐键 live 校验生效（改 `1.2.3` 即时显示对应 parseMoney 消息，再改回 `abc` 即时恢复） | `B4-error-inline.png`；`dom.B4` / `assertions.B4` |
| B5 | 提交前设置 `window.__f021_no_reload=true`；金额修正为 `45.5` → 点提交 | 绿色状态行 `已新增：交通 45.5 CNY（备注：打车）`；表单清空；合计 `30,477.27 → 30,522.77`、按币种明细 CNY `12,110.5 → 12,156`、分类小计 交通 `145.04 → 190.54`、明细 `12 → 13` 行且新行高亮；`window.__f021_no_reload` 仍存活、`performance.timeOrigin` 不变、`Page.frameNavigated` 增量 0（无整页刷新）；POST 201 恰一次；hash 仍为空（表单不写 hash）；`GET /api/summary` 对照一致 | `B5-success-refresh.png`、`B5-success-fullpage.png`；`dom.B5` / `api.B5` | 
| B6 | 缺 rates 夹具：`GET /` → 初始错误横幅 `convertCurrency: missing exchange rate "USD" -> "CNY"`；表单填 交通 / 45.5 / EUR / 出差 → 提交 | POST 返回 201、绿色状态行 `已新增：交通 45.5 EUR（备注：出差）`、表单清空；随后静默刷新走既有错误横幅（错误态保持：横幅可见、content 隐藏、不闪 loading），页面存活；`/api/meta` 可读且 `entryCount=13`、`currencies` 含 `EUR`；`/api/summary` 与 `/api/entries` 仍 500 缺失汇率 | `B6-missing-rates.png`；`dom.B6` / `api.B6` |
| B7 | 390px 窄屏（success 态） | `innerWidth=390`，`document.scrollWidth=390`（无横向溢出）；表单字段/提交按钮均在视口内（amount 宽 328、提交按钮 x=31..97）；状态行成功提示可见；明细 13 行可用 | `B7-narrow-success.png`；`dom.B7` |

补充 D7 交互验证（独立探针，真实 chromium @ 随机端口，结果见 `ui-extra-results.json`）：

| 检查 | 操作 | 结果 |
|---|---|---|
| 新条目被过滤视图排除 | 过滤 `餐饮`（4 行 / 140.3）后提交 `交通 45.5 CNY 打车` | 状态行 `已新增：交通 45.5 CNY（备注：打车）（不在当前过滤视图内）`；过滤输入与 hash 保留 `餐饮`，仍 4 行 / 140.3；点 Reset 后 13 行、合计 30,522.77 |
| 提交中防重 | CDP `Fetch` 暂停 POST 请求，提交后按钮显示 `提交中…` 且 disabled，期间再点 2 次提交 | 暂停期间仅 1 个 POST 请求；放行后 201、仅新增 1 条（13 → 14 行）；按钮恢复 `提交` / 可用 |
| 失败反馈 | CDP `Fetch.fulfillRequest` 模拟 400 `POST /api/entries: simulated server failure` | 状态行红字逐字显示该消息（`status-line bad`）；表单输入保留；按钮恢复可用；数据仍 14 行未变 |

诚实边界：

- B3/B4/B5 的输入通过 CDP `Runtime.evaluate` 设置原生 input setter 并派发 `input` 事件、按钮通过 `.click()` 触发真实表单提交事件；不是 CDP `Input.insertText` 逐键输入，但事件链路与真实用户一致。
- B4 的内联错误由前端校验阻断提交（网络计数 0），服务端错误消息经独立 curl/单测验证逐字一致（`curl-transcript.txt`、`test/ledger-web-write.test.js` H14）；M3 变异证明删除内联校验后 B4 转红（此时服务端 400 只落红色状态行，金额字段无内联错误）。
- B6 使用 F020 既有的缺 rates 夹具（示例数据含 USD/JPY，初始即为错误态），因此验证的是「错误态保持 + POST 仍 201 + 刷新不崩」；新增币种 EUR 后 `/api/meta` 可读、summary/entries 仍缺汇率 500。
- 失败反馈探针的 400 响应由 CDP `Fetch.fulfillRequest` 合成（页面正常服务端在客户端校验通过后不会 400，除非契约漂移）；页面反应为真实渲染。
- 截图由 CDP `Page.captureScreenshot` 产出（full-page 为 `getLayoutMetrics` clip；B5 视口 1280×1200），不含浏览器地址栏；URL/hash 以 `e2e-results.json.dom.*` 为准。

## curl 对照（AC-1 / AC-4 / AC-8）

完整命令与响应见 `curl-transcript.txt`（真实 `curl` 对 3114 夹具）：

- `POST /api/entries`（交通 45.5 CNY 打车）→ 201，body `{"entry":{"category":"交通","amount":45.5,"currency":"CNY","note":"打车"}}`
- POST 后 `GET /api/meta` → `entryCount:13`；`GET /api/summary` → `total:30522.768`；`GET /api/entries` 含新条目且保留 `note`
- 非法金额 `abc` → 400 `parseMoney: invalid numeric format in "abc"`（`bad_request`）
- 未知键 `x`/`y` → 400 `POST /api/entries: unknown field(s): "x", "y"`
- 空 category → 400 `POST /api/entries: category must be a non-empty string`
- `POST /api/summary` → 405 + `Allow: GET`；`PUT /api/entries` → 405 + `Allow: GET, POST`
- `POST /nope` → 404 `not_found`
- >64 KiB body → 413 `payload_too_large`（`POST /api/entries: body too large (limit 65536 bytes)`）
- `GET /money.js` → `Content-Type: text/javascript; charset=utf-8`，与 `src/money.js` `cmp` byte-equal

## 变异 M1–M5（逐个独立转红 → 还原复绿）

机器记录见 `mutation-results.json`。每个变异前备份并记录 `sha256sum`，施加单一变异 → 跑定向向量/探针 → 观察 RED → 还原 → 校验 `sha256sum -c` 通过并复跑 GREEN。

| ID | 变异 | 目标 | 抓红向量（实测） |
|---|---|---|---|
| M1 | 服务端绕过 parseMoney（`Number(amount)`） | `src/ledger-web.js` | H14 红（连带 H3/H15/H16 红）；27 tests / 4 fail |
| M2 | POST 成功但未 push entries | `src/ledger-web.js` | H4/H5 红（连带 11 fail）；27 tests / 11 fail |
| M3 | 前端删除内联校验（直接提交） | `public/app.js` | 真实 chromium B4 探针红：`inlineVisible=false`、POST 1 次（400 只落红色状态行）、`b4Pass=false`；还原后 `b4Pass=true`、POST 0 |
| M4 | note 落盘丢失（不写第四键） | `src/ledger-web.js` | H1 红（连带 H4/H16/N1/N2/N6 红）；27 tests / 6 fail |
| M5 | 413 上限删除（64 KiB → 64 MiB） | `src/ledger-web.js` | N2 红（连带 H15/N5 红）；27 tests / 3 fail |

## README smoke（AC-9）

完整记录见 `readme-smoke.txt`（默认端口 3000，`npm run web -- --rates examples/web-sample-rates.json`）：

- 启动 stdout 单行 `ledger-web: serving http://127.0.0.1:3000 (entries=12, base=CNY)`；`/api/meta`、`/api/summary`、`/api/entries?category=餐饮&sort=desc` 与 README 示例一致
- README 的 POST curl 示例（交通 45.5 CNY 打车）→ 201 精确 body；随后 `/api/summary` `total:30522.768`
- README 的非法金额/未知字段 curl 示例 → 400 逐字消息一致
- 重启（停止后重新 `npm run web`）→ `/api/meta entryCount` 回到 12、`/api/summary total=30477.268`：验证 Q1=1A 内存写入「重启后需从 CSV 重新录入」语义与 README 描述一致
- 页面卡片下方持久化提示文案与 README「新增账目」段一致（S4 断言 + 截图）

## 证据文件清单

| 文件 | 内容 |
|---|---|
| `B1-default.png` | B1 默认态（过滤控件 + 新增账目卡片 + 汇总 + 12 行明细） |
| `B2-filtered.png` | B2 类别过滤 `餐饮`（4 行 / 140.3 / hash 同步） |
| `B3-filled.png` | B3 表单填写合法值（交通 / 45.5 / CNY / 打车） |
| `B4-error-inline.png` | B4 非法金额 `abc` 内联红字错误（数据不变） |
| `B5-success-refresh.png` / `B5-success-fullpage.png` | B5 提交成功：绿色状态行 + 表单清空 + 实时刷新 + 新行高亮（视口 / 整页） |
| `B6-missing-rates.png` | B6 缺 rates 夹具：POST 201 成功状态 + 既有错误横幅 |
| `B7-narrow-success.png` | B7 390px 窄屏成功态（表单与表格可用） |
| `e2e-results.json` | 机器记录：环境、三夹具 stdout/退出、API/DOM 快照、断言、截图字节数 |
| `ui-extra-results.json` | D7 补充探针：过滤排除提示 / 提交中防重 / 失败反馈逐字 |
| `curl-transcript.txt` | curl 对照完整命令 + 响应 + `/money.js` byte-equal 对照 |
| `mutation-results.json` | M1–M5 变异红名单实测记录（含还原复绿） |
| `readme-smoke.txt` | README 命令 / curl 示例 / 重启持久化语义实测记录 |
| `design/` | design_gate 阶段可运行原型截图（kickoff 产物，保留不动） |
