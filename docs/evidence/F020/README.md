# F020 Web 面板 — E2E 浏览器 / 前后端联调证据

> 对应 `docs/features/F020-web-panel.md` 测试设计 **B1–B6** 与 AC-7/AC-8。
> 本目录含 11 张真实 chromium 截图 + 机器记录 `e2e-results.json`（DOM 快照、API 响应、断言结果）。
>
> **状态标签**：`implemented` + `verified locally`（feature worktree `feature/F020-web-panel`）。
> 未 merge / 未在 Alpha 验收；验收结论由 acceptor 独立给出。

## 环境

- worktree：`/home/ming/agent/SuperFinaceTeam-f020`（branch `feature/F020-web-panel`）
- Node.js `v24.19.0`
- 浏览器：`~/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`（Google Chrome for Testing 159.0.8154.6，`--headless=new --no-sandbox --disable-gpu`）
- 驱动方式：DevTools Protocol（Node 全局 WebSocket）；`Page.navigate` + DOM 断言 + `Page.captureScreenshot`（1280×1250 / 1280×1000）。B6 用 `Fetch.enable` 暂停 `/api/*` 请求以捕捉真实 loading 停留态。
- 端口：固定 `127.0.0.1:3113`（避开 SAT runtime 3005/3014、Alpha 3007/3016；不触碰 runtime 数据）
- 记录时间：`2027-01-01T04:06:48Z` – `2027-01-01T04:06:52Z`（机器记录见 `e2e-results.json.environment` / `.finishedAt`）

## 三夹具（顺序复用 3113 端口，各自 SIGINT 后 exit 0）

| 夹具 | 启动命令（cwd 仓库根） | stdout | 退出 |
|---|---|---|---|
| 正常 | `node scripts/ledger-web.mjs --data examples/web-sample-ledger.csv --rates examples/web-sample-rates.json --base CNY --host 127.0.0.1 --port 3113` | `ledger-web: serving http://127.0.0.1:3113 (entries=12, base=CNY)` | SIGINT exit 0 |
| 缺汇率 | `node scripts/ledger-web.mjs --data examples/web-sample-ledger.csv --base CNY --host 127.0.0.1 --port 3113` | `ledger-web: serving http://127.0.0.1:3113 (entries=12, base=CNY)` | SIGINT exit 0 |
| 空数据 | `node scripts/ledger-web.mjs --data <空 CSV> --host 127.0.0.1 --port 3113` | `ledger-web: serving http://127.0.0.1:3113 (entries=0, base=USD)` | SIGINT exit 0 |

## 前后端联调对照（API ↔ DOM，逐值一致）

正常夹具下 API 实测（`curl` 等价，完整响应体见 `e2e-results.json.api`）：

- `GET /api/summary` → 200
  `{"byCategory":{"交通":145.04000000000002,"娱乐":191.928,"工资":30000,"餐饮":140.3},"total":30477.268,"byCurrency":{"CNY":{"amount":12110.5,"baseAmount":12110.5},"JPY":{"amount":4500,"baseAmount":225},"USD":{"amount":2519.6899999999996,"baseAmount":18141.768}}}`
- `GET /api/entries`（无 sort = 库默认 asc）→ 200，前 3 条：`交通 12 CNY`、`餐饮 18 CNY`、`交通 3.2 USD`
- `GET /api/entries?sort=desc` → 200，前 3 条：`工资 2500 USD`、`工资 12000 CNY`、`交通 2200 JPY`
- `GET /api/meta` → 200 `{"base":"CNY","entryCount":12,"categories":["交通","娱乐","工资","餐饮"],"currencies":["CNY","JPY","USD"]}`

页面 DOM（详情见 `e2e-results.json.dom.B1*`）：

| 视图 | DOM 实测 | API 对照 |
|---|---|---|
| 合计卡 | `30,477.27` / `基准币种：CNY` | `total=30477.268`（展示层 `Intl.NumberFormat max 2`；API 原始值未加工） |
| 按币种明细（币种/原币/折算） | CNY 12,110.5 / 12,110.5；JPY 4,500 / 225；USD 2,519.69 / 18,141.77 | `byCurrency` 顺序与数值逐项一致 |
| 分类小计 | 交通 145.04；娱乐 191.93；工资 30,000；餐饮 140.3 | `byCategory` 键序（UTF-16）与数值逐项一致 |
| 明细条目 | 12 行，按 base 折算额升序（库默认 asc） | `entries` 顺序与值逐项一致 |

## B1–B6 结果

| ID | URL / 操作 | 结果（断言） | 证据 |
|---|---|---|---|
| B1 | `GET http://127.0.0.1:3113/`（等待 content 可见） | 合计卡 + 按币种明细（原币/折算两列）+ 分类小计表 + 12 行条目表全部渲染；DOM 与 `/api/summary`、`/api/entries` 逐值一致；meta 行 `基准币种 CNY · 共 12 条账目 · 3 种币种` | `B1-normal-overview.png`；`e2e-results.json.dom.B1` |
| B2 | ① `GET /#category=餐饮`；② 打开 `/` 后在类别输入框填 `餐饮`、点 Apply | ① 仅 4 条餐饮行（`18 CNY / 35.5 CNY / 800 JPY / 6.5 USD`），合计 `140.3`，与 `/api/summary?category=餐饮`、`/api/entries?category=餐饮` 一致；输入框预填 `餐饮`；② Apply 结果与①完全一致，`history.replaceState` 后 URL hash 为 `#category=%E9%A4%90%E9%A5%AE` | `B2-hash-category.png`、`B2-apply-category.png`；`dom.B2hash` / `dom.B2apply` |
| B3 | ① `GET /#sort=desc`；② 切排序为 `asc` 点 Apply | ① 行序按 base 折算额降序（工资 2,500 USD … 交通 12 CNY），排序下拉 `desc`；② Apply 后行序翻转为升序，hash 同步 `sort=asc`；两态分别与 `/api/entries?sort=desc` / `?sort=asc` 逐行一致 | `B3-sort-desc.png`、`B3-sort-asc.png`；`dom.B3desc` / `dom.B3asc` |
| B4 | ① 正常夹具 `GET /#category=不存在`；② 空数据夹具 `GET /` | ① 空态文案 `没有符合当前过滤条件的账目条目。`（content 隐藏）；② 空态文案 `数据集为空（0 条账目）。请用 --data 提供账目 CSV 后重启服务。`；meta 行 `基准币种 USD · 共 0 条账目 · 1 种币种`；API `empty /api/summary` = `{"byCategory":{},"total":0,"byCurrency":{}}\n` | `B4-empty-filter-no-match.png`、`B4-empty-dataset.png`；`dom.B4filterEmpty` / `dom.B4emptyDataset` |
| B5 | ① 缺汇率夹具 `GET /`；② 正常夹具模拟瞬时 fetch 失败 → Retry → 恢复 fetch → Retry | ① 错误横幅显示库逐字消息 `convertCurrency: missing exchange rate "USD" -> "CNY"` + Retry 按钮可见，content/empty 隐藏（同夹具 `/api/meta` 仍 200，`/api/summary` 500）；② 模拟失败后横幅 `simulated network failure` + Retry 可见；恢复后点 Retry → 内容恢复且数值与 B1 一致 | `B5-error-missing-rates.png`、`B5-retry-error-simulated.png`、`B5-retry-recovered.png`；`dom.B5missingRates` / `dom.B5retryError` / `dom.B5retryRecovered` |
| B6 | 代码走查 + CDP `Fetch.enable` 暂停 `*/api/*` 后导航 `/` | 请求被暂停期间页面停留在 loading 态：`#loading-state[data-state=loading]` 可见、`skeletons=4`、content/error 均隐藏；继续请求后正常渲染。代码走查：`public/index.html:57-61`（loading 容器 + 4 个 `.skeleton` 节点）、`public/app.js:159-160`（`load()` 首先 `showOnly('loading')` 再 await 三个 fetch） | `B6-loading-skeleton.png`；`dom.B6loading`、`checks.B6` |

诚实边界：

- B3 的示例数据折算额无并列（12 / 18 / 23.04 / 35.5 / 40 / 45 / 46.8 / 71.928 / 75 / 110 / 12000 / 18000），因此「并列稳定」不在本 E2E 数据中触发；稳定性由 F019 库测试（S-A3/A4/A5/A6）+ API 层逐字节委托覆盖（W6–W8 断言与库输出全等）。
- B5 的「正常变体 Retry 可恢复」通过在页面内临时覆盖 `window.fetch` 模拟瞬时网络失败实现（正常夹具本身无错），操作已如实记录。
- B6 的 loading 截图通过 CDP 暂停 API 请求得到（真实渲染态，非静态摆拍）；不是竞态瞬间碰巧截到。
- 截图由 CDP `Page.captureScreenshot` 产出（视口 1280×1250，B4/B5 错误态为 1280×1000），不包含浏览器地址栏；URL/hash 以 `e2e-results.json.dom.*.href` 为准。

## README 手动 smoke 实测记录（AC-9）

**Smoke A**（README 主命令，端口 3000）：

```
$ npm run web -- --rates examples/web-sample-rates.json
> superfinaceteam@0.1.0 web
> node scripts/ledger-web.mjs --rates examples/web-sample-rates.json
ledger-web: serving http://127.0.0.1:3000 (entries=12, base=CNY)

$ curl -s http://127.0.0.1:3000/api/meta
{"base":"CNY","entryCount":12,"categories":["交通","娱乐","工资","餐饮"],"currencies":["CNY","JPY","USD"]}

$ curl -s http://127.0.0.1:3000/api/summary
{"byCategory":{"交通":145.04000000000002,"娱乐":191.928,"工资":30000,"餐饮":140.3},"total":30477.268,"byCurrency":{"CNY":{"amount":12110.5,"baseAmount":12110.5},"JPY":{"amount":4500,"baseAmount":225},"USD":{"amount":2519.6899999999996,"baseAmount":18141.768}}}

$ curl -s 'http://127.0.0.1:3000/api/entries?category=%E9%A4%90%E9%A5%AE&sort=desc'
{"entries":[{"category":"餐饮","amount":6.5,"currency":"USD"},{"category":"餐饮","amount":800,"currency":"JPY"},{"category":"餐饮","amount":35.5,"currency":"CNY"},{"category":"餐饮","amount":18,"currency":"CNY"}]}

$ curl -s -w ' [HTTP %{http_code}]' 'http://127.0.0.1:3000/api/summary?min=abc'
{"error":{"message":"filterLedger: options.min must be a finite number","code":"bad_request"}} [HTTP 400]

$ curl -s -w ' [HTTP %{http_code}]' 'http://127.0.0.1:3000/nope'
{"error":{"message":"not found","code":"not_found"}} [HTTP 404]
```

停止：向进程组发 `SIGINT`（npm wrapper 自身返回 130；CLI 直接信号语义由 C7 断言 `node scripts/ledger-web.mjs` 收到 SIGINT → exit 0）。

**Smoke B**（README 所述缺省无 rates 错误态，端口 3113 避让）：

```
$ npm run web -- --port 3113        # 缺省 data=examples/web-sample-ledger.csv，rates={}
ledger-web: serving http://127.0.0.1:3113 (entries=12, base=CNY)
$ curl /api/meta    → 200 {"base":"CNY","entryCount":12,...}
$ curl /api/summary → 500 {"error":{"message":"convertCurrency: missing exchange rate \"USD\" -> \"CNY\"","code":"server_error"}}
$ curl /api/entries → 500 {"error":{"message":"convertCurrency: missing exchange rate \"USD\" -> \"CNY\"","code":"server_error"}}
```

> 实测发现并已记入设计 doc **Errata E2**：无 `--rates` + 跨币种示例数据时，`/api/entries`
> （无 sort 也走 `sortLedgerCurrency` 默认 asc 折算）与 `/api/summary` 一样返回 500 缺汇率；
> `/api/meta` 正常；空数据 / 同币种数据无需 rates。README 已按实测修正。

## 证据文件清单

| 文件 | 内容 |
|---|---|
| `B1-normal-overview.png` | B1 正常总览（合计 / 按币种明细 / 分类小计 / 12 行条目） |
| `B2-hash-category.png` / `B2-apply-category.png` | B2 hash 深链 `#category=餐饮` 与 UI 输入 + Apply |
| `B3-sort-desc.png` / `B3-sort-asc.png` | B3 排序降序 / 升序（行序翻转） |
| `B4-empty-filter-no-match.png` | B4 过滤无命中空态（`#category=不存在`） |
| `B4-empty-dataset.png` | B4 空数据夹具空态（entries=0, base=USD） |
| `B5-error-missing-rates.png` | B5 缺汇率错态（错误横幅 + Retry） |
| `B5-retry-error-simulated.png` / `B5-retry-recovered.png` | B5 模拟瞬时失败错态与 Retry 恢复 |
| `B6-loading-skeleton.png` | B6 真实 loading 停留态（4 个 skeleton + 「加载中…」） |
| `e2e-results.json` | 机器记录：环境、启动 stdout/退出码、API 响应体、DOM 快照、断言摘要、截图字节数 |
