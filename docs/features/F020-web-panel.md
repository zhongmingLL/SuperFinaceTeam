---
feature_ids: [F020]
related_features: [F007, F010, F014, F015, F018, F019]
topics: [web, http-api, frontend, server, panel, zero-dependency]
doc_kind: spec
status: done
---

# F020: 账目汇总 Web 面板（零依赖 HTTP API + 静态前端页面）

> **原始诉求（operator kickoff seq 1，方向）**：为 SuperFinaceTeam 增加一个可启动的本地
> Web 服务：后端 JSON API（账目读取 / 多币种汇总 / 过滤 / 排序）**复用 F018/F019 既有
> `summarizeLedgerCurrency` / `filterLedger` / `sortLedgerCurrency` 等能力，不重复实现
> 业务逻辑**；同一服务提供浏览器页面（按币种明细 + 合计，支持类别过滤与排序交互，
> 含 loading / empty / error 态）；明确启动命令与 README 使用说明；`npm test` /
> `npm run check` / `npm run build` 保持绿，不破坏既有库 API 与 CLI；除单测外需真实
> **前后端联调 + 浏览器页面验证**（留证据）。技术选型如与「零运行时依赖 pure JS
> Node >= 20」现状冲突，列为开放问题由 operator 拍板。
>
> **design_gate 已过：operator seq 4 拍板 1A 2A 3A 4A 5A（全部采纳推荐选项）。**
> 决议已回写本文（无「待拍板」残留）；本 doc 即设计真相。impl fresh 实测后如有
> 出入按 errata 修正（F015/F018/F019 先例）。

## Why

工具面已有完整的**库原语**（F018 多币种汇总 / F019 过滤+排序 / F015 filterLedger /
F014 convertCurrency）与 **CLI 报表**（ledger-currency-report.mjs），但消费面缺一档：
**浏览器里的可视化面板**。CLI 要求懂命令行、读文本报表；Web 面板给不写命令行的使用者
一个真实入口：打开 URL 就能看多币种汇总、按类别过滤、按金额排序，空态/错误态有明确
反馈。后端职责被钉定为「HTTP 适配层」：路由 + query 解析 + 错误映射，全部业务语义
委托既有库 —— API 响应 = 库组合输出的逐字节 JSON，不复制任何计算。

## What

零运行时依赖新增（`node:http` / `URL` / `URLSearchParams` / 全局 `fetch`，Node ≥ 20；
本机实测 v24.19.0）：

| 文件 | 职责 |
|---|---|
| `src/ledger-web.js`（新） | 服务核心：`createLedgerWebServer(config)`（entries/base/rates 可注入）+ 纯路由 handler（method+path+query → `{status, headers, body}`），可脱离 socket 直测 |
| `scripts/ledger-web.mjs`（新） | CLI 入口：flag 解析、读数据/汇率文件、启动监听、信号处理、启动日志 |
| `public/index.html` / `public/app.js` / `public/styles.css`（新） | 零构建 vanilla ES module 前端：汇总视图 + 过滤/排序交互 + loading/empty/error 三态 |
| `examples/web-sample-ledger.csv` + `examples/web-sample-rates.json`（新） | 内置示例数据（`--data` 缺省值），内容逐字节钉定（D9） |
| `test/ledger-web.test.js`（新） | handler 直测 + 真 HTTP（listen(0) + fetch）+ CLI spawnSync 冒烟 + 变异红名单 |
| `package.json` | 仅 additive：`"web": "node scripts/ledger-web.mjs"`；**零 dependencies** |
| `README.md` / 本 doc / `BACKLOG.md` | 「Web 面板」使用段（启动命令 / flags / API 端点表 / 手动 smoke 步骤）+ 真相同步 |

**范围外（non-goals，显式钉定）**：写入/上传/持久化端点（只读面板）；auth / TLS /
CORS 头；多数据文件与热重载（重载 = 重启）；i18n；图表库；SSR；轮询/websocket 自动
刷新；rates 自动获取；既有 12 个 src 模块、既有 3 个 CLI 脚本、既有全部测试文件的
任何 diff；新增 npm 依赖（dependencies 与 devDependencies 均不加）。

## 契约钉定（D1–D10）

> Q1–Q5 决议（operator seq 4：全部采纳推荐 1A/2A/3A/4A/5A）已回写本节。
> 自决点（非开放问题）见「自决点记录」小节。

### D1 组件与零依赖边界

- 服务核心在 `src/ledger-web.js`：`createLedgerWebServer(config)` 返回
  `node:http` server；路由 handler 为纯函数
  `handle(method, path, query, config) → {status, headers, body}`，
  config = `{ entries, base, rates }`（测试可注入，不经文件系统）。
- CLI 在 `scripts/ledger-web.mjs`：只做 flag 解析 + 文件读取 + 启动 + 信号，
  不含任何业务计算（全部在 lib）。
- 仅用 Node 内置模块（`node:http` / `node:fs` / `node:path` / `node:url`）与全局
  （`URL` / `URLSearchParams` / `fetch`）；`package.json` 零新增依赖。

### D2 CLI 文法（`node scripts/ledger-web.mjs`）

- flags（全可选，顺序任意，重复即错）：
  `--data <csv>` / `--base <CUR>` / `--rates <rates.json>` / `--port <n>` /
  `--host <addr>`。
- 缺省值：`--data` = `examples/web-sample-ledger.csv`（Q3=3A 决议）；`--rates` 缺省
  `{}`；`--base` 缺省 = 首条 entry 的 `currency`（空数据 → `"USD"`）；`--port` 缺省
  `3000`；`--host` 缺省 `127.0.0.1`。
- 参数错误（exit 2，stderr，单行）：
  - 未知 option → `ledger-web: unknown option: <token>`
  - 重复 option → `ledger-web: duplicate option: --<name>`
  - 缺值 → `ledger-web: option --<name> requires a value`
  - `--port` 非 1–65535 整数 → `ledger-web: invalid port: <value>`
- 启动错误（exit 1，stderr）：
  - 数据文件读失败 → `ledger-web: cannot read data: <err.message>`
  - rates 读失败 → `ledger-web: cannot read rates: <err.message>`
  - rates JSON 非法 → `ledger-web: invalid rates JSON: <err.message>`
  - CSV 解析失败（含库逐字消息）→ `ledger-web: <lib.message>` —— **fail-fast，不监听**
  - 监听失败（EADDRINUSE 等）→ `ledger-web: cannot listen on <host>:<port>: <err.message>`
- 成功启动：stdout 单行
  `ledger-web: serving http://<host>:<port> (entries=<N>, base=<CUR>)`。
- `SIGINT` / `SIGTERM` → `server.close()` 后 exit 0。

### D3 数据启动语义（一次性装载，请求期无状态）

- 启动时一次性：`readFileSync` → `parseLedgerCurrencyCsv`（F018，3 列
  `category,amount,currency`）→（无 `--base` 时）base = `entries[0].currency`
  （空数据 → `"USD"`）。此后每请求只读同一份 entries；**重载 = 重启**。
- rates 形状 = F014 原样 `{ FROM: { TO: multiplier } }`；缺省 `{}`（同币种恒等
  短路；跨币种缺汇率 → 库逐字 RangeError，见 D6/W17）。

### D4 API 契约（GET-only；响应 = 库组合输出的逐字节 JSON）

管道钉定：**filterLedger（F015）→ summarizeLedgerCurrency / sortLedgerCurrency
（F018/F019）**，options 仅 `{ base, rates, sort }`。

- `GET /api/meta`
  → 200 `{"base":<CUR>,"entryCount":<N>,"categories":[UTF-16 升序去重],"currencies":[含 base，UTF-16 升序去重]}`
- `GET /api/entries`（可带 `category` `min` `max` `sort`）
  → 200 `{"entries":[{category,amount,currency}...]}` =
  `sortLedgerCurrency(filterLedger(entries, q), { base, rates, sort })`（q 无 sort 时
  sort 键省略 = 库默认路径）。注：min/max 是 F015 **原币金额**语义（混币种警示见 R2）。
- `GET /api/summary`（同参数）
  → 200 = `summarizeLedgerCurrency(filterLedger(entries, q), { base, rates, sort })`
  的精确 JSON（`byCategory` / `total` / `byCurrency`，数字原样不加工、不四舍五入）。
- 序列化：`JSON.stringify(body) + "\n"`；`Content-Type: application/json; charset=utf-8`；
  `Cache-Control: no-store`。

### D5 query 解析门（API 层零业务校验）

- `new URL(req.url, 'http://localhost')` + `URLSearchParams`；同名键取**首次出现值**。
- 值语义：`searchParams.get(k)` 为 `null` 或 `""` → 该参数缺省（不传给库）；
  `min`/`max` → `Number(value)`（`NaN`/`Infinity` **原样传库**，由库逐字抛 TypeError）；
  `category`/`sort` → 原样字符串传库。
- **API 层不做任何业务校验**（不重复实现库逻辑）：过滤边界、sort 枚举、金额有限性
  全部由既有库的门判定并逐字传播（operator 要求的「不重复实现」由此成立）。

### D6 错误映射与错误体（统一 JSON）

| 场景 | status | body |
|---|---|---|
| 库 TypeError / RangeError（来自 query 组装路径） | 400 | `{"error":{"message":<库逐字消息>,"code":"bad_request"}}` |
| 服务端配置错误（如缺失汇率 convertCurrency RangeError） | 500 | `{"error":{"message":<库逐字消息>,"code":"server_error"}}` |
| 未知路径 | 404 | `{"error":{"message":"not found","code":"not_found"}}` |
| 非 GET 方法 | 405 | `{"error":{"message":"method not allowed","code":"method_not_allowed"}}` + `Allow: GET` |

- 区分规则：**请求方可修正**（query 组装触发的库错误）→ 400；**换 base/rates 才能修**
  （entries/base/rates 装载后的库错误）→ 500。
- handler 顶层兜底 catch → 500 JSON；**服务进程绝不因单个请求崩溃**。

### D7 静态资产白名单（无路径穿越面）

- 仅三个路由：`GET /` → `public/index.html`；`GET /app.js` → `public/app.js`；
  `GET /styles.css` → `public/styles.css`。实现为**固定映射表**（不做 fs 路径拼接、
  不做目录枚举 → 无穿越面）。
- Content-Type：`text/html; charset=utf-8` / `text/javascript; charset=utf-8` /
  `text/css; charset=utf-8`；`Cache-Control: no-store`；白名单外一律 404（D6 JSON）。
- 前端资产零外部引用（无 CDN 字体/脚本/图片）—— 完全离线可用。

### D8 端口与绑定边界

- 默认 `127.0.0.1:3000`（避开 SAT runtime `3005/3014`、Alpha `3007/3016`；
  `--port`/`--host` 可覆盖）。
- 定位：仅本机使用的只读开发面板 —— 无 auth、无 TLS、无 CORS 头（same-origin）；
  GET-only、不读请求体、无持久化。文档明示「仅本机使用」。

### D9 前端契约（public/）

- 单页零构建 vanilla ES module（`<script type="module" src="/app.js">`）；UI 文案中文。
- 控件：类别输入（`<datalist>` 来自 `/api/meta.categories`）+ min/max 数字输入 +
  排序选择（默认键序 / 金额升序 / 金额降序）+ Apply / Reset 按钮。
- hash 深链：`#category=<v>&min=<v>&max=<v>&sort=<asc|desc>` 作为初始过滤状态，
  Apply 后 `history.replaceState` 同步 —— 每个状态可直达（服务 E2E 截图与分享）。
- 视图：合计卡（total，base 口径）+ 按币种明细表（币种 / 原币小计 / base 折算小计）+
  分类小计表（类别 / base 小计）+ 明细条目表（过滤排序后的 entries）。
- 三态：loading（初始 skeleton）、empty（数据集为空或过滤无命中，明确文案）、
  error（fetch 失败 / API 4xx-5xx → 错误横幅 + Retry 按钮）。
- 展示格式：仅展示层 `Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })`；
  API 数字永不加工（真相 = 库输出）。

### D10 内置示例数据（逐字节钉定）

`examples/web-sample-ledger.csv`（首条 currency = CNY → 缺省 base = CNY）：

```
餐饮,35.5,CNY
交通,12,CNY
餐饮,6.5,USD
娱乐,1500,JPY
工资,12000,CNY
交通,3.2,USD
餐饮,800,JPY
娱乐,45,CNY
工资,2500,USD
交通,2200,JPY
餐饮,18,CNY
娱乐,9.99,USD
```

`examples/web-sample-rates.json`：

```
{"USD":{"CNY":7.2},"JPY":{"CNY":0.05}}
```

示例运行路径：`--data examples/web-sample-ledger.csv --rates examples/web-sample-rates.json`
（`--rates` 文件不在缺省加载路径内 —— 缺省 rates = `{}`，跨币种示例数据 + 空 rates
会得到 500；这是**有意**的：开箱即见 meta/空态，summary/entries 的错误态演示
`--rates` 的必要性。README 示例命令带 `--rates`。）测试断言以本节内容逐字节为夹具。

> **Errata E2（impl fresh 实测，coder 2027-01-01）**：D10 原句「开箱即见 meta/entries/空态」
> 在跨币种示例数据 + 空 `--rates` 下不完全成立：`/api/meta` 200；`/api/summary` 与
> `/api/entries` 都返回 500 `convertCurrency: missing exchange rate "USD" -> "CNY"`
> （entries 无 sort 也走 `sortLedgerCurrency` 库默认 asc → 需折算；由 D4/D5 + Errata E1 管道钉定，
> 实现按契约委托库，正确）。空数据 CSV 不触发折算：`/api/meta`、`/api/entries`（`{"entries":[]}`）、
> `/api/summary` 均 200；同币种数据（恒等短路）同样无需 rates。文档与 README 按 fresh 实测修正。

## 开放问题决议（operator seq 4 拍板：1A 2A 3A 4A 5A —— 全部采纳推荐）

- **Q1 服务端技术**
  - **1A 零依赖 `node:http`（推荐）**：与「零运行时依赖」现状零冲突；Node ≥ 20
    内置 http/URL/fetch 全稳定；代价 = 路由与解析自写（本面板面积小，单模块可控）。
  - 1B 引入 express 等框架：开发快，但破坏零依赖现状、新增 supply-chain 面
    （安全轴），为只读面板不值。
  - **决议：1A**（operator seq 4）
- **Q2 前端形态**
  - **2A 零构建 vanilla ES module + 静态文件（推荐）**：同一服务直接托管、完全离线、
    无构建链；代价 = 手写 DOM 渲染（面板规模可控）。
  - 2B Vite/React 构建链：引入 devDependencies + 构建产物 + CI 面积，与现状冲突大。
  - **决议：2A**（operator seq 4）
- **Q3 数据来源**
  - **3A `--data <csv>`（3 列，`parseLedgerCurrencyCsv`）+ 缺省回落内置示例数据（推荐）**：
    与 F018 CLI 数据面一致；示例数据支撑「开箱即见」与演示。
  - 3B 仅内置示例：无法看真实数据，面板价值减半。
  - 3C UI 上传：需写端点 + multipart + 持久化边界，超出只读面板范围（non-goal）。
  - **决议：3A**（operator seq 4）
- **Q4 base / rates 配置**
  - **4A CLI flag `--base` + `--rates <rates.json>`（推荐）**：配置属服务级而非请求级；
    rates 形状与 F018 CLI 第三位置参数一致（`rates[from][to]`）。
  - 4B 数据伴随配置文件（`base`/`rates` 与数据同文件）：多钉一个文件格式。
  - 4C query 每次传 rates：URL 塞 JSON 编码烂、注入面大、每请求语义漂移。不推荐。
  - **决议：4A**（operator seq 4）
- **Q5 浏览器验证证据方式**
  - **5A 真实浏览器截图 + 操作记录（推荐）**：本机 chromium
    （`~/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`）headless 截图通路
    **已 fresh 实测可用**（probe 3735 字节 PNG 落盘）；hash 深链使过滤/排序/空/错各态
    可直达截图；点击驱动用 playwright（若可用）或 CDP（Node 全局 WebSocket）尽力而为。
  - 5B 仅 Hub preview_open + HTTP 层证据：无渲染像素证据，仅作工具不可用时的降级兜底
    （并如实标注降级）。
  - **决议：5A**（operator seq 4；本机 chromium headless 截图通路已 fresh probe 验证）

### 自决点记录（非开放问题，architect 直接钉定）

默认绑定 `127.0.0.1:3000`；E2E 用固定端口 `3113`（避开常用 3000 冲突与 SAT
3005/3007/3014/3016）；错误体统一形状（D6 表）；query 空值 = 缺省、同名键取首值
（D5）；展示格式 maximumFractionDigits:2（D9）；hash 深链作为状态入口（D9）；UI 中文
文案；`npm run web` script 名（D10/What）。

## 测试设计（承接 SOP §7.1-4：层级 / 真实入口 / E2E / 环境 / 失败判据 / AC 映射）

### 层级与真实入口

| 层级 | 载体 | 真实入口 |
|---|---|---|
| unit / integration | `node:test`（test/ledger-web.test.js） | handler 纯函数直测 + `createServer` `listen(0)` 随机端口 + 全局 `fetch` 真 HTTP |
| CLI 冒烟 | `spawnSync` 真进程 | `scripts/ledger-web.mjs` 的 exit code / stdout / stderr |
| E2E 前后端联调 | 真实 chromium headless（Q5=5A） | `http://127.0.0.1:3113/` 页面 + `/api/*` curl 对照 |
| 门禁 | `npm test` / `npm run check` / `npm run build` | 项目三命令保持绿 |

### 向量清单（唯一对表基准 = 本节；impl 逐字实现）

**W 系列 —— API 行为**（夹具 = D10 示例数据 + `R = {USD:{CNY:7.2}, JPY:{CNY:0.05}}`，
base=CNY；「逐字节」指 `JSON.stringify` 全等）

- W1 `GET /api/summary`（无参）→ 200 === `JSON.stringify(summarizeLedgerCurrency(entries,{base:'CNY',rates:R}))`
- W2 `?category=餐饮` → filter+summarize 组合逐字节
- W3 `?min=10&max=100` → filter+summarize 组合（min/max 原币语义）
- W4 `?sort=desc` → summarize 组合（含 sort）
- W5 `?category=餐饮&min=10&max=100&sort=asc` 全参组合
- W6 `GET /api/entries` → `{"entries":…}` === `JSON.stringify({entries: sortLedgerCurrency(entries, {base:'CNY', rates:R})})`（无 sort 键 = 库默认 asc，按 base 折算额升序；见 Errata E1）
- W7 `GET /api/entries?sort=desc` → sortLedgerCurrency 组合
- W8 `GET /api/entries?category=交通&sort=asc` → filter+sort 组合
- W9 `GET /api/meta` → `{base:'CNY',entryCount:12,categories:[…去重升序],currencies:[含 base 升序]}` 逐字节
- W10 `?min=abc` → 400，`error.message === 'filterLedger: options.min must be a finite number'`，`code==='bad_request'`
- W11 `?min=Infinity` → 400 同 W10 消息（`Number("Infinity")` 非有限，库门逐字）
- W12 `?min=100&max=1` → 400 `'filterLedger: options.min must be <= options.max, got min=100, max=1'`
- W13 `?sort=xyz` → 400 `'summarizeLedgerCurrency: options.sort must be "asc" or "desc", got "xyz"'`
- W14 `GET /api/entries?min=abc` → 400 同 W10（entries 路径同门）
- W15 `?min=1&min=2` → 同名键取首值（=== `?min=1` 结果）
- W16 `?category=`（空值）→ 视为缺省 === W1
- W17 缺汇率配置（`--base USD`、空 rates + 示例数据）`GET /api/summary` → 500
  `'convertCurrency: missing exchange rate "CNY" -> "USD"'` + `code==='server_error'`；
  同配置 `GET /api/meta` 仍 200（服务存活）
- W18 畸形查询 fuzz ≥ 20 组（烂 % 编码 / 超长串 / 多 `&` / `--` 后缀）→ 每组 2xx/4xx、
  响应恒为合法 JSON、进程存活
- W19 空数据集（0 条 + 显式 base）→ `/api/summary` === `{"byCategory":{},"total":0,"byCurrency":{}}`；`/api/meta` entryCount 0

> **Errata E1（design_gate 后勘误，architect 2027-01-01）**：W6 原文「=== 原始条目序」与 D4 管道钉定
> `sortLedgerCurrency(filterLedger(entries, q), { base, rates, sort })`（q 无 sort 时 sort 键省略 =
> 库默认路径）矛盾：F019 S-A12 实测库默认 `sort='asc'`（`src/ledger-currency.js` sortLedgerCurrency
> `?? 'asc'`），D10 示例数据折算后非升序，两者不可同时成立。**裁定：按 D4/库默认路径实现**
> —— 无 sort 时输出按 base 折算额升序（tie 保持原相对序），W6 期望改为上述组合逐字节全等。
> 理由：D4 管道句 + D5「API 层零业务校验/不绕过库」+ operator「不重复实现业务逻辑」共同钉定
> thin-composition 契约；「无 sort 时跳过排序」需在 API 层加条件分支，违反该契约。W7/W8
> （显式 sort）及其余 W/S/C/B/M 向量不受影响。

**S 系列 —— 静态与安全面**

- S1 `GET /` → 200 `text/html; charset=utf-8`，HTML 含挂载标记
- S2 `GET /app.js` → 200 `text/javascript; charset=utf-8`；S3 `GET /styles.css` → 200 `text/css; charset=utf-8`
- S4 白名单外路径（`/nope`、`/../etc/passwd`、`/index.html.bak`、`/app.js.map`）→ 一律 404 JSON（固定映射表，无 fs 拼接）
- S5 缺省绑定断言：host `127.0.0.1`、port `3000`（handler/config 级断言 + C6 日志行）

**C 系列 —— CLI / 生命周期（spawnSync 真进程）**

- C1 未知 option → stderr `ledger-web: unknown option: --foo` exit 2
- C2 重复 option → `ledger-web: duplicate option: --base` exit 2
- C3 缺值 → `ledger-web: option --data requires a value` exit 2
- C4 `--port 0` / `--port notanumber` → `ledger-web: invalid port: <v>` exit 2
- C5 数据文件不存在 → `ledger-web: cannot read data: …` exit 1；rates 读失败/JSON 非法
  → exit 1 对应消息；坏 CSV → `ledger-web: parseLedgerCurrencyCsv: line N …` exit 1
  （fail-fast 不监听）
- C6 成功启动 stdout 逐字节 `ledger-web: serving http://127.0.0.1:3000 (entries=12, base=CNY)`
  （示例数据缺省路径）；同端口二次启动 → `ledger-web: cannot listen on 127.0.0.1:3000: …` exit 1
- C7 SIGINT → exit 0

**B 系列 —— E2E 前后端联调 + 浏览器（真实入口，端口 3113）**

- B1 打开 `/` → 合计卡 + 按币种明细（原币/折算两列）+ 分类小计表 + 条目表渲染，
  数值与 `curl /api/summary` 一致（截图 + curl 记录）
- B2 类别过滤：hash `#category=餐饮` 加载 → 仅餐饮行；与
  `curl /api/summary?category=餐饮` 对照一致；UI 输入 + Apply 复核同一结果（截图）
- B3 排序：`#sort=desc` 与 asc 切换 → 行序翻转、并列稳定（截图×2）
- B4 空态：`#category=不存在` → 空态文案（截图）；空数据集变体 → 空态
- B5 错态：缺汇率变体启动 → 错误横幅 + Retry 可见（截图）；正常变体 Retry 可恢复
- B6 loading 态：代码走查 + skeleton 标记存在（竞态态，如实标注证据形式，不硬性截图）

**M 系列 —— 变异红名单（逐个独立转红后还原复绿）**

- M1 handler 绕库自算汇总 → W1 逐字节抓红
- M2 400↔500 错映射 → W10 / W17 抓红
- M3 静态白名单改为 fs 路径拼接 → S4 抓红
- M4 sort 参数被丢弃 → W4 / W7 抓红
- M5 min/max 未传给 filterLedger → W3 抓红

### 环境与数据

- E2E 端口 `3113`（127.0.0.1）；三夹具：示例数据+rates（正常）/ 示例数据无 rates
  （错态）/ 空数据（空态）。单测一律随机端口（listen(0)）或 handler 直测，不占固定端口。
- 隔离：不碰 SAT runtime/Alpha 端口与数据；无 secret；仅本地示例数据。

### 失败判据（任一即 fail）

任一向量红；`npm test` / `npm run check` / `npm run build` 任一非绿；既有测试文件
diff 非空；`git diff main -- src/percent.js src/percent-parse.js src/money.js
src/money-format.js src/currency.js src/csv.js src/ledger.js src/ledger-csv.js
src/ledger-report.js src/ledger-filter.js src/ledger-currency.js src/index.js
scripts/ledger-cli.mjs scripts/ledger-report.mjs scripts/ledger-currency-report.mjs`
非空；package.json 出现新增依赖。

### AC 覆盖映射

| AC | 向量 |
|---|---|
| AC-1 | C6, S1, S5 |
| AC-2 | W1–W9 |
| AC-3 | W10–W14, M1 |
| AC-4 | W17–W18, S4, M2 |
| AC-5 | S1–S5 |
| AC-6 | C5, W19 |
| AC-7 | B1–B6 |
| AC-8 | B1–B5（证据留档） |
| AC-9 | README smoke（impl 实测记录） |
| AC-10 | 三命令 + 失败判据 diff 清单 |

## Acceptance Criteria

- [x] AC-1: `npm run web`（= `node scripts/ledger-web.mjs`）零依赖启动；缺省监听 `127.0.0.1:3000`；`GET /` 返回页面 HTML（C6/S1/S5）
- [x] AC-2: `/api/summary` / `/api/entries` / `/api/meta` 响应与既有库组合输出**逐字节一致**（W1–W9）
- [x] AC-3: 过滤/排序/换算/汇总业务语义全数委托 F015/F019/F018/F014；API 层零业务重复实现；库错误逐字传播为 400（W10–W14、M1）
- [x] AC-4: HTTP 错误面完备：400/404/405/500 + 统一 JSON 错误体；畸形/恶意请求不崩服务（W17–W18、S4、M2）
- [x] AC-5: 安全面：默认仅绑 127.0.0.1；静态资产白名单无穿越面；无 secret；GET-only（S1–S5）
- [x] AC-6: 数据面：`--data` 3 列 CSV fail-fast（坏数据不监听）；空数据 → 空态路径；缺省示例数据开箱即用（C5、W19）
- [x] AC-7: 页面：合计 + 按币种明细（原币/折算）+ 分类小计 + 条目表；类别过滤与排序交互可用；loading/empty/error 三态齐备（B1–B6）
- [x] AC-8: E2E 前后端联调证据留档：URL、操作、结果、截图（按 Q5 拍板方式），空态/错态被真实触发
- [x] AC-9: README「Web 面板」段：启动命令、flags、API 端点表、手动 smoke 步骤，全部真实实测一致
- [x] AC-10: `npm test` / `npm run check` / `npm run build` 全绿；既有 lib/CLI/测试零 diff；package.json 仅 additive（`web` script；零依赖）

## AC-E2E

- B: B1–B6（真实 chromium，`127.0.0.1:3113`，正常/缺汇率/空数据三夹具，截图留档）
- U: W1–W19 / S1–S5 / C1–C7 / M1–M5（node:test + spawnSync）
- P: `npm test` / `npm run check` / `npm run build` + README smoke transcript + acceptance record

## Risks

- R1 浮点显示伪影（0.1+0.2 类）→ 展示层 maximumFractionDigits:2 缓解；API 永远返回
  库原值（真相不被 UI 美化）。
- R2 min/max 是**原币金额**语义（F015 既有），混币种下跨币种比较无意义（100 JPY vs
  10 USD）→ README/UI 明确警示（F019 先例延续）。
- R3 本地面板无 auth/TLS → 默认 127.0.0.1 + 文档声明仅本机使用；不提供 0.0.0.0
  推荐路径。
- R4 headless chromium 在无 dbus 环境输出 ERROR 日志噪声（probe 已见）→ 截图产物
  已验证可用，噪声不影响证据有效性。
- R5 端口 3000 常被占用 → `--port` 覆盖 + EADDRINUSE 明确报错（C6）。

## Acceptance Record（completion）

结果：**通过**。环境：隔离 fresh clone `/home/ming/agent/SuperFinaceTeam-accept-f020`（HEAD
`d442d9b835906c8129a24907ecfae5c5f0640f2d` = origin/main = PR #38 merge commit），acceptor
独立于实现 coder 执行；全部命令 fresh 实测（2027-01-01）。

| 验证面 | 命令 / 操作 | 结果 |
|---|---|---|
| 全量回归 | 隔离环境 `npm test` / `npm run check` / `npm run build` @ `d442d9b` | exit 0：**563/563**（40 suites；0 fail）、34 文件 OK、build OK；`git diff --check` clean |
| 零 diff 判据 | `git diff c7f9357 HEAD --name-status` | 恰 25 文件，src/scripts/test 下仅新增 3 文件（src/ledger-web.js / scripts/ledger-web.mjs / test/ledger-web.test.js），既有 12 src + 3 CLI + 14 旧测试零修改；`package.json` diff 仅 additive `"web"` script，零依赖 |
| 逐字节 API 对照（独立 harness，不取自测试文件） | 11 个 200 向量 + meta 独立形状计算（无 sort 库默认 asc / E1、asc/desc、category、min/max、组合、空值缺省、同名键首值），期望值 = 本 clone 内 `filterLedger → summarize/sortLedgerCurrency` 直调 | **24/24 PASS**：200 向量全部 byte-equal；4 个 400 向量库逐字消息（`sort=xyz` / `min=abc` / `min=Infinity` × summary/entries）+ 404 `not found` / 405 + `Allow: GET` / `//` 与 `/../etc/passwd` → 404/500 统一 JSON；3 静态资产与磁盘 byte-equal + headers 正确；前端零外部引用（`https?://` 匹配 0） |
| 真实入口 CLI + 信号 | 默认无 flag 启动 → `ss` 实证绑定 `127.0.0.1:3000`，stdout 单行 `ledger-web: serving http://127.0.0.1:3000 (entries=12, base=CNY)`；SIGINT/SIGTERM（独立 harness 记 exitcode） | 默认绑定/输出逐字符合 D2/D8；SIGINT exit 0、SIGTERM exit 0；文法错全中（unknown/duplicate/requires value/invalid port → exit 2；cannot read data → exit 1；EADDRINUSE fail-fast 实测见 cannot listen 消息） |
| E2/空数据/同币种（亲测复现） | 无 `--rates` 夹具：meta 200 + summary/entries 500 `convertCurrency: missing exchange rate "USD" -> "CNY"`；空 CSV：三端点 200（`base=USD`）；同币种无 rates：200 | 与 Errata E2 / D3 / D10 逐字一致 |
| 浏览器全旅程（playwright + chromium-1255 headless，隔离端口 3420/3425/3430，不碰 SAT runtime/Alpha 端口） | 总览 → 过滤 Apply → sort desc → hash 深链（`#category=餐饮&sort=desc`、仅 `#sort=desc`）→ 空过滤/空数据集 → 缺汇率错误横幅 + 换 healthy 实例后 Retry 恢复 → 路由延迟 loading skeleton → Reset | **19 checks 全 PASS** + 10 截图（acceptor 会话留档，不入仓）；DOM↔API 逐项一致（合计卡 30,477.27 = API 30477.268 展示层 ≤2 位；币种/分类/条目行数与值 = API）；hash 深链初始态与 Apply 一致；错误横幅库逐字消息 + Retry 恢复 12 行 |
| README smoke（AC-9，愿景守护③） | 启动命令 / flags 表 / API 端点表 / 手动 smoke curl / 空数据文案「数据集为空（0 条账目）…」/ 深链示例，逐项对照实测 | 全部一致，无漂移 |
| 独立变异抽测（隔离副本 /tmp，非被审分支） | M4 丢 sort、M2 400→500，逐个应用 → 跑 `test/ledger-web.test.js` → 还原 | M4 → **W4/W7 红**（34/36 绿）；M2 → **W10/W11/W12/W14 红**（30/36 绿）；还原后 36/36 复绿、副本 byte-identical —— 测试检测力独立证实 |
| 既有证据完整性 | `docs/evidence/F020/`（coder @ `60f9ea9` 入仓）：11 PNG magic bytes + `e2e-results.json` | 全部真实有效 |

愿景守护（acceptor 独立核验）：① 「API 响应 = 库组合输出逐字节 JSON，不重复实现业务逻辑」
由独立 harness 24/24 byte-equal 证实（operator 原始诉求的核心）；② 打开 URL 即见完整面板
（合计 + 按币种明细原币/折算 + 分类小计 + 条目表 + 过滤/排序交互 + 三态），真实浏览器全旅程
截图为证；③ README 真实入口逐项可核验。用户可见旅程：`npm run web -- --rates …` → 浏览器
打开 `http://127.0.0.1:3000/` → 合计/明细/过滤/排序/深链/三态全可用。

P3 处置（reviewer 3 条，全部 stance=accept 不阻断，acceptance 亲测）：① `src/ledger-web.js:89`
sort 枚举探针二次调库 —— 错误优先级差异仅在「非法 sort + 非法 config 同现」且真实 CLI 路径不可达；
② `public/app.js:157` 错误态 meta 行占位文案 —— D9 只要求横幅 + Retry（已满足，亲测错误态渲染正常）；
③ `src/ledger-web.js:168` 畸形 target `//` → D6 顶层 500 JSON 兜底（acceptance 亲测：`{"error":{"message":"Invalid URL","code":"server_error"}}`，后续请求正常，服务存活）。

Gap：无未处置 gap。acceptor 浏览器截图（10 张）为会话留档不入仓；入仓证据以
coder `docs/evidence/F020/`（11 张 + e2e-results.json）为准，acceptance 已独立验证其真实性。

**状态链**：implemented → verified locally（coder quality_gate @ `60f9ea9`）→ merged
（PR #38 @ `d442d9b`）→ **accepted（本 record）**；不声称 live（无 runtime 激活面，
`main` ≠ live，本面板为按需手动启动的本地进程）。
