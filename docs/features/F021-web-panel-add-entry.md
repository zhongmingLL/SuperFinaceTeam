---
feature_ids: [F021]
related_features: [F003, F014, F015, F018, F019, F020]
topics: [web, http-api, frontend, form, validation, write-path, zero-dependency]
doc_kind: spec
status: done
---

# F021: 账目 Web 面板 · 新增账目（表单 + 校验 + 实时刷新）

> **原始诉求（operator kickoff seq 1，方向）**：在现有 F020 账目 Web 面板上增加
> 「新增账目」入口与表单——金额、币种、类别、备注；提交后账目列表与汇总（按币种明细
> + 分类小计 + 合计）实时刷新，无需整页刷新。金额校验复用 parseMoney 等既有能力；
> 必填与非法输入在表单内联给出明确错误提示；保留加载 / 空 / 错误态；提交成功有清晰
> 反馈。后端提供服务端写入入口，新增数据可被既有过滤 / 排序视图与汇总读到；写入的
> 持久化方式（是否落盘、写哪里）如与项目现状有取舍，列为开放问题由 operator 拍板。
> README / 指南补新增账目用法；`npm test` / `npm run check` / `npm run build` 保持绿；
> 不破坏既有库 API、CLI 与 F020 面板行为。除单元 / 集成测试外，需真实**浏览器端到端
> 验证**（加载 → 过滤 → 新增账目 → 非法输入错误态 → 提交成功 → 汇总刷新，留证据）。
>
> **设计稿状态：design_gate 通过。** 开放问题 Q1 / Q2 均已由 operator 拍板并回写
> （见「开放问题拍板记录」）；其余取舍由 architect 自决并记录在「自决点记录」。
> 本 doc 即设计真相。

## 开放问题拍板记录（operator）

| 问题 | 决议 | 影响 |
|---|---|---|
| Q1 写入持久化 | **1A 内存写入，不落盘**（推荐案采纳） | D5 持久化语义钉定；D1 CLI 零 diff；AC-5 / AC-9 / AC-10 的 Q1=1A 判据全部生效；R1 期望管理面保留（UI 状态行 + README 明示重启即失） |
| Q2 表单入口形态 | **2A 常驻卡片**（推荐案采纳） | D7 表单位置钉定（过滤控件与明细条目之间）；设计原型即按 2A 制作，零改版 |

> 拍板来源：thread `8ae8d063` seq 9（Q1）、seq 10（Q2，customInput 确认按推荐）；
> 决议回写本文即 design_gate 输入。

## Why

F020 交付了只读的可视化面板（打开 URL 即见多币种汇总 / 过滤 / 排序），但数据面仍是
「CLI 准备 CSV → 重启加载」的单向流。使用者在浏览器里看到一条账目要补录时，必须回到
命令行改文件再重启——Web 面板的交互闭环缺最后一步。F021 在 F020 之上补**写入面**：
浏览器表单 → 服务端写入入口 → 列表与汇总实时刷新。核心约束与 F020 一脉相承：
**校验复用 parseMoney 等既有库能力（零重复实现）**、零新增 npm 依赖、既有 GET 面板
行为与 CLI 逐字节不破坏。

## What

| 文件 | 动作 | 职责 |
|---|---|---|
| `src/ledger-web.js` | 修改（additive） | 新增 `POST /api/entries` 路由 + 请求体读取（64 KiB 上限）+ 静态白名单加 `/money.js`；GET 路径行为逐字节不变 |
| `public/index.html` | 修改（additive） | 新增「新增账目」表单区（字段 + 内联错误槽 + 状态行） |
| `public/app.js` | 修改（additive） | 表单即时校验（复用 `/money.js` 的 parseMoney）、提交、成功反馈、静默刷新 |
| `public/styles.css` | 修改（additive） | 表单 / 内联错误 / 成功反馈样式 |
| `test/ledger-web-write.test.js` | 新增 | H（handler 直测）/ N（真 HTTP）/ S（静态）/ M（变异）向量 |
| `docs/features/F021-*.md` / `BACKLOG.md` | 新增 / 修改 | 本设计真相 + BACKLOG 行 |
| `docs/evidence/F021/` | 新增 | E2E 截图与结果证据 |
| `README.md` | 修改 | 「新增账目」用法段（启动、API 表、curl 示例、持久化语义按 Q1 决议） |
| `docs/prototypes/F021-add-entry.html` | 新增 | design_gate 用可运行 HTML 原型（自包含 mock 数据，非实现代码） |

**范围外（non-goals，显式钉定）**：既有 12 个 src 模块（`ledger-web.js` 除外）、既有
4 个 CLI 脚本、既有 16 个测试文件、`package.json`、`examples/*` 的任何 diff；新增 npm
依赖；CSV 数据格式变更（保持 3 列 `category,amount,currency`）；编辑 / 删除既有条目；
auth / TLS / CORS；多用户并发语义（单进程本地面板）；批量导入； rates 写入面；
F020 hash 深链语法变更。

## 契约钉定（D1–D8）

> 自决点直接钉定；Q1 / Q2 已拍板并回写（见「开放问题拍板记录」）。Q1=1A 钉定 D5
> （持久化语义）与 README 措辞；Q2=2A 钉定表单入口形态（原型即按 2A 制作）。

### D1 零破坏边界（F020 兼容）

- `handle('GET', path, query, cfg)` 调用形状不变；请求体作为**可选第 5 参**
  `body`（仅 POST 路径读取），既有调用与既有测试零修改。
- GET 路径（`/api/meta` / `/api/summary` / `/api/entries` / 静态资产）行为逐字节不变
  ——前提是同进程内未发生过 POST（内存写入只影响当次进程状态）。
- `scripts/ledger-web.mjs`（CLI）在 Q1=1A（已拍板）下**零 diff**（启动装载逻辑不变；
  写入只发生在 handler 内存路径）。
- 既有 `test/ledger-web.test.js` 全部向量保持绿（F020 回归零红）；405 矩阵语义细化见 D4
  ——`POST /api/summary` 与 `POST /` 仍为 405 + `Allow: GET`，既有断言不变。
- handler 纯度契约演进：GET 路径保持纯函数；`POST /api/entries` **原地追加**
  `config.entries`（写入路径，语义显式）。

### D2 `POST /api/entries` 请求 / 响应契约

- Request：`POST /api/entries`，body = UTF-8 JSON 对象：
  - `category`：必填，非空 string（服务端不做 trim——与 F007/F018 库门一致；表单端
    提交前 trim，见 D7）
  - `amount`：必填，**非空 string（金额文本）**——服务端委托 `parseMoney`（F003）解析为
    number 存储；千分位 / 币种符号 / 括号负数等 parseMoney 全部语义原样可用
  - `currency`：必填，非空 string；不枚举、不归一大小写（与 CSV / 库语义一致）
  - `note`：可选 string；缺省或空串 → 不落键（存储条目无 note 键）
  - 未知键 → 400（严格式，与库 options 未知键门风格一致）
- 存储条目精确键序：`{ category, amount(number), currency }` + note（提供时第四键）
  ——前三角键与 `parseLedgerCurrencyCsv` 输出一致，JSON 序列化字节序确定。
- Success：`201` + `{"entry":{...}}\n`（沿用 F020 序列化：`JSON.stringify + "\n"`、
  `Content-Type: application/json; charset=utf-8`、`Cache-Control: no-store`）。
- Content-Type 头不强校验（本地面板 + curl 友好；body 必须可 JSON 解析，否则 400）。

### D3 校验顺序与错误映射（请求方可修正 → 400）

确定性顺序（先到先判，消息逐字钉定，前缀 `POST /api/entries: `）：

| # | 场景 | status | message / 来源 |
|---|---|---|---|
| 1 | body 超限（> 64 KiB） | 413 | `body too large (limit 65536 bytes)`，code=`payload_too_large` |
| 2 | body 缺失 / 非法 JSON | 400 | `body must be valid JSON` |
| 3 | JSON 非普通对象（数组 / null / 标量） | 400 | `body must be a JSON object` |
| 4 | 未知键 | 400 | `unknown field(s): "x", "y"`（按出现序列出） |
| 5 | category 缺失 / 非 string / 空串 | 400 | `category must be a non-empty string` |
| 6 | currency 缺失 / 非 string / 空串 | 400 | `currency must be a non-empty string` |
| 7 | note 提供但非 string | 400 | `note must be a string when provided` |
| 8 | amount 缺失 / 非 string / 空串 | 400 | `amount must be a non-empty string` |
| 9 | `parseMoney(amount)` 抛错 | 400 | **库逐字消息**（如 `parseMoney: invalid numeric format in "abc"`）；TypeError（非 string）同样原样传播 |

- 全部 code=`bad_request`（413 除外）。服务端零业务校验重复：金额唯一真相是
  parseMoney；category/currency 门与库（F007/F018）同一语义、消息带端点前缀定位。
- handler 顶层兜底 catch 仍为 500 JSON（服务进程绝不因单个请求崩溃，F020 D6 延续）。

### D4 方法与路由矩阵

| 路径 | GET | POST | 其他方法 |
|---|---|---|---|
| `/api/entries` | 200（不变） | **201 / 4xx（新增）** | 405 + `Allow: GET, POST` |
| `/api/meta` `/api/summary` `/` `/app.js` `/styles.css` `/money.js` | 200 | 405 + `Allow: GET` | 405 + `Allow: GET` |
| 未知路径 | 404 | 404 | 404 |

- 既有 F020 断言不受影响：`POST /api/summary` → 405 + `Allow: GET`（既有测试逐字保持）。

### D5 写入语义与持久化（已拍板 = **1A 内存写入，不落盘**）

- **1A 内存写入，不落盘（✅ operator 拍板采纳）**：POST 只改进程内 `config.entries`；CSV 文件与启动
  装载路径零改动；重启 = 回到 CSV 装载态（内存新增条目消失）。UI 状态行与 README
  明示「新增仅保存在当前服务进程内，重启后需从 CSV 重新录入」。代价最低、零新格式、
  零写损坏面，与 F020「一次性装载、重载 = 重启」语义同构；数据真相源仍是 CSV。
- 1B `--out <csv>` opt-in 追加写：写入行回流 CSV（CLI 可再消费）；但 3 列 CSV 装不下
  note（丢弃则保真破缺，拒绝则「带备注不能落盘」语义别扭）；CLI 需加 flag 与写文件
  失败路径（磁盘满 / 只读）→ 面积显著增大。
- 1C JSON sidecar 落盘（如 `--out data.json`）：全量保真（含备注）；但引入第二数据
  格式 + 装载合并语义（CSV 与 sidecar 去重？）+ 写损坏面 → 复杂度最高。
- **architect 原推荐 1A（已采纳）**：F021 的价值在交互闭环与演示；持久化需求出现时
  再立项（届时 1C 优于 1B，备注可保真）。1B / 1C 保留为落选案存档，不再评估。

### D6 前端复用 parseMoney（单一真相，零重复实现）

- 新静态白名单路由 `GET /money.js` → **逐字节 serve `src/money.js`**（固定映射表扩展
  一条，无 fs 拼接；`Content-Type: text/javascript; charset=utf-8`）。
- `public/app.js` 顶部 `import { parseMoney } from '/money.js'` → 表单**即时内联校验**，
  错误消息与服务端逐字一致（同一模块，零复制）；服务端 POST 仍独立走 parseMoney
  （非浏览器 API 消费者同样获得完整 parseMoney 语义）。
- 守卫：新增测试断言 `src/money.js` 源码不含 `node:` 模块导入（浏览器可加载性回归门）；
  该前提当前成立（money.js 零导入）。

### D7 表单交互契约（public/）

- 字段（UI 中文；表单端提交前 trim，服务端不 trim）：
  - 类别（必填；`<datalist>` 复用 `/api/meta.categories`）
  - 金额（必填；text 输入；parseMoney 即时校验）
  - 币种（必填；text 输入 + `<datalist>` 来自 `/api/meta.currencies`，不枚举限制）
  - 备注（可选 text）
- 内联错误：字段下方红字；**首次提交尝试后**激活逐键 live 校验；错误消息 =
  parseMoney / 必填校验逐字（与服务端一致）。
- 提交中：按钮 disabled + 文案「提交中…」；in-flight 期间忽略重复提交（防双击）。
- 成功反馈：表单状态行绿色「已新增：<category> <amount> <currency>（备注：<note>）」；
  表单清空；**静默刷新**（内容已可见时不闪 loading skeleton，后台重取 meta/summary/
  entries 重渲；出错则回落既有错误横幅）；若新条目被当前过滤视图排除 → 追加
  「（不在当前过滤视图内）」提示，不擅自清除用户过滤。
- 失败反馈：表单状态行红色显示服务端逐字错误消息；页面既有 loading/empty/error 三态
  逻辑不变。
- hash 深链不变（表单是动作不是视图状态，不进 hash）。

### D8 安全面与运行边界

- 请求体上限 64 KiB → 413（防失控 body）；JSON.parse 同步、单进程事件循环天然串行，
  无并发写竞态。
- 默认绑定仍 `127.0.0.1:3000`（`--host/--port` 可覆盖）；写入面落地后 README 措辞从
  「仅本机 · 只读」升级为「仅本机使用（含写入）」，不提供 0.0.0.0 推荐路径。
- 不读生产数据；示例数据文件逐字节不变。

### Q2 表单入口形态（已拍板 = **2A 常驻卡片**；原型即按此形态制作）

- **2A 常驻卡片（✅ operator 拍板采纳）**：「新增账目」卡片常驻于过滤控件与明细条目之间；零点击直达、
  可 Tab 顺序填写、E2E 定位稳定；页面纵向增长一屏内可控。
- 2B 头部按钮 + 折叠面板（落选案，仅存档）：头部「+ 新增账目」按钮展开表单；首屏更收敛，但多一次点击、
  展开态需要额外可访问性处理。

## 测试设计（承接 SOP §7.1-4：层级 / 真实入口 / E2E / 环境 / 失败判据 / AC 映射）

### 层级与真实入口

| 层级 | 载体 | 真实入口 |
|---|---|---|
| handler 直测 | `node:test`（test/ledger-web-write.test.js 新文件） | `handle('POST', '/api/entries', '', cfg, body)` 注入式直测 |
| 真 HTTP 集成 | listen(0) 随机端口 + 全局 fetch | `POST http://127.0.0.1:<rand>/api/entries` |
| 静态资产 | 同上 | `GET /money.js` byte-equal 对照磁盘 |
| E2E 前后端 + 浏览器 | 真实 chromium headless | `http://127.0.0.1:3114/`（F020 用 3113，F021 独立端口避开）+ `/api/*` curl 对照 |
| 门禁 | `npm test` / `npm run check` / `npm run build` | 三命令保持绿 + 既有 ledger-web.test.js 零 diff 全绿 |

### 向量清单（唯一对表基准 = 本节；impl 逐字实现）

**H 系列 —— handler 直测 POST /api/entries**（夹具 = F020 D10 示例数据 +
`R = {USD:{CNY:7.2}, JPY:{CNY:0.05}}`，base=CNY）

- H1 happy（含 note）→ 201，body === `{"entry":{"category":"交通","amount":45.5,"currency":"CNY","note":"打车"}}\n`；`cfg.entries.length` +1；末位条目键序 `category,amount,currency,note`
- H2 happy（无 note / note 空串）→ 201，条目恰 3 键
- H3 金额文本全语义：`"1,234.56"` → 1234.56；`"¥35"` → 35；`"(5)"` → -5；`" 12 "`（trim 后由表单端负责，服务端原样 parseMoney → 内部 trim 合法）→ 12
- H4 POST 后 `GET /api/entries` 含新条目（走 sortLedgerCurrency 管道，note 键透传保留）
- H5 POST 后 `GET /api/summary` 数字反映新条目（与库直调组合逐字节全等）
- H6 POST 后 `GET /api/meta` entryCount/categories/currencies 更新
- H7 body 非法 JSON（`{`、空串）→ 400 `body must be valid JSON`
- H8 非对象（`[]`、`"x"`、`null`）→ 400 `body must be a JSON object`
- H9 未知键 → 400 `unknown field(s): "x"`；多未知键按出现序
- H10 category 门（缺失 / 数字 / 空串）→ 400 逐字
- H11 currency 门（缺失 / 空串）→ 400 逐字
- H12 note 非 string（数字）→ 400 逐字
- H13 amount 门（缺失 / 数字 35.5 / 空串）→ 400 `amount must be a non-empty string`
- H14 非法金额文本（`"abc"`、`"1.2.3"`、`""`）→ 400 parseMoney 逐字消息
- H15 校验顺序：同时给坏 category + 坏 amount → 先 category（D3 顺序钉定）
- H16 连续多次 POST → 顺序保持、GET 全可见
- H17 既有数据零污染对照：未 POST 的同形状 config，GET 输出与 F020 基线逐字节一致

**N 系列 —— 真 HTTP（listen(0) + fetch）**

- N1 happy POST（fetch + JSON body）→ 201；随后 GET 复读一致
- N2 > 64 KiB body → 413 `payload_too_large`
- N3 405 矩阵：`POST /api/summary` → 405 `Allow: GET`；`PUT/DELETE /api/entries` → 405 `Allow: GET, POST`；`POST /api/meta` → 405 `Allow: GET`
- N4 `POST /nope` → 404（未知路径方法无关）
- N5 畸形 body fuzz ≥ 10 组（超长字符串 / 深嵌套 / 二进制字节）→ 4xx、合法 JSON 响应、进程存活
- N6 `Content-Type: text/plain` 发合法 JSON body → 201（不强校验头，D2）

**S 系列 —— 静态与守卫（新增）**

- S1 `GET /money.js` → 200 `text/javascript; charset=utf-8`，与磁盘 `src/money.js` byte-equal
- S2 `src/money.js` 源码无 `node:` 导入（浏览器可加载性守卫）
- S3 静态白名单外路径仍 404（`/ledger.js`、`/money.js.map` 等）
- S4 页面 HTML 含表单挂载标记与 `<datalist>` 引用

**B 系列 —— E2E 浏览器全旅程（真实入口，端口 3114，--rates 夹具）**

- B1 加载 → 面板默认态渲染（合计 + 币种明细 + 分类小计 + 条目表 + 新增表单）（截图）
- B2 类别过滤「餐饮」→ 汇总与条目更新，与 `curl /api/summary?category=餐饮` 一致（截图）
- B3 表单填写合法值（交通 / 45.5 / CNY / 打车）（截图）
- B4 非法金额「abc」提交 → 金额字段内联红字 parseMoney 逐字消息，数据不变（截图）
- B5 修正提交成功 → 绿色成功状态行 + 表单清空 + 合计/币种明细/分类小计/条目表**无整页刷新**更新
  （提交前打 `window.__f021_no_reload` 标记，断言提交后仍存活）；条目表出现新行；
  `curl /api/summary` 对照一致（截图）
- B6 新增币种条目在缺 rates 实例下 → POST 201 但随后的汇总刷新走既有错误横幅（错误态保持，不崩）
- B7 窄屏（390px）成功态截图（表单与表格可用）

**M 系列 —— 变异红名单（逐个独立转红后还原复绿）**

- M1 服务端绕过 parseMoney（直接 `Number(amount)`）→ H14 抓红
- M2 POST 成功但未追加 entries → H4/H5 抓红
- M3 前端删除内联校验（直接提交）→ B4 抓红（服务端 400 必须以表单内联形式可见）
- M4 note 落盘丢失（有 note 时键未写）→ H1 抓红
- M5 413 上限删除 → N2 抓红

### 环境与数据

- E2E 端口 `3114`（127.0.0.1；避开 SAT runtime/Alpha 3005/3007/3014/3016 与 F020 的
  3000/3113）；夹具 = 示例数据 + rates（主旅程）/ 缺 rates（B6 错误态）。
- 单测一律随机端口（listen(0)）或 handler 直测；设计原型 `docs/prototypes/F021-add-entry.html`
  为自包含静态文件，不参与实现与测试。

### 失败判据（任一即 fail）

任一向量红；`npm test` / `npm run check` / `npm run build` 任一非绿；既有 16 个测试文件
diff 非空；`git diff main --stat` 中出现下列白名单之外的 src/scripts/examples/test 变更
（白名单：`src/ledger-web.js`、`public/index.html`、`public/app.js`、`public/styles.css`、
`test/ledger-web-write.test.js`（新）、`README.md`、docs）；`package.json` diff 非空（Q1=1A 已拍板，本判据生效）；新增 npm 依赖。

### AC 覆盖映射

| AC | 向量 |
|---|---|
| AC-1 | H1–H3, H7–H15, N1, N5–N6（POST 契约 + 校验顺序 + parseMoney 复用） |
| AC-2 | H4–H6, H16–H17（写入后读路径与库组合逐字节一致） |
| AC-3 | H14, M1（金额唯一真相 = parseMoney，零重复实现） |
| AC-4 | N2–N5, M5, D3 兜底（405/404/413/400/500 + Allow 头正确；畸形不崩） |
| AC-5 | H17, S1, S3, 失败判据 diff 清单 + 既有 ledger-web.test.js 全绿（F020 零破坏） |
| AC-6 | B1, B4, S2, S4 + 表单三态 / 防重 / 内联错误（D7） |
| AC-7 | B5–B6（实时刷新，无整页刷新；过滤 / 排序视图读到新数据） |
| AC-8 | B1–B7（E2E 截图 + curl 对照留档 docs/evidence/F021/） |
| AC-9 | README「新增账目」段逐项实测一致（含 Q1 决议的持久化语义） |
| AC-10 | 三命令绿 + 白名单 diff 判据成立 |

## Acceptance Criteria

- [x] AC-1: `POST /api/entries` 按 D2/D3 契约工作：字段门、未知键严格拒绝、64 KiB 上限、
  201 响应形状、错误消息逐字（含 parseMoney 逐字传播）（H1–H3, H7–H15, N1, N5–N6）
- [x] AC-2: 写入后 `GET /api/entries` / `/api/summary` / `/api/meta` 与既有库组合输出逐字节
  一致（含新条目；过滤 / 排序视图可读到）（H4–H6, H16–H17）
- [x] AC-3: 金额校验唯一真相 = parseMoney：前端 `/money.js` 复用 + 服务端直调，两端消息
  逐字一致，零重复实现（H14, M1, S1–S2）
- [x] AC-4: HTTP 面完备：405（Allow 头按路径正确）/ 404 / 413 / 400 / 500 统一 JSON；
  畸形与超限请求不崩服务（N2–N5, M5）
- [x] AC-5: F020 零破坏：既有测试文件零 diff 全绿；GET 路径行为逐字节不变；CLI /
  package.json / examples 零 diff（Q1=1A）（H17, S1, S3 + 失败判据）
- [x] AC-6: 表单：必填 + 金额内联即时校验（首次提交尝试后激活）、提交中防重、成功 /
  失败反馈明确，页面加载 / 空 / 错误三态保持（B1, B4, S4）
- [x] AC-7: 提交成功后列表与汇总（按币种明细 + 分类小计 + 合计）实时刷新，无整页刷新；
  被过滤视图排除时给出明确提示（B5–B6）
- [x] AC-8: 真实浏览器 E2E 全旅程证据留档：加载 → 过滤 → 填写 → 非法输入错误态 →
  提交成功 → 汇总刷新（截图 + curl 对照，docs/evidence/F021/）（B1–B7）
- [x] AC-9: README / 指南补「新增账目」用法：API 表、curl 示例、持久化语义（按 Q1 决议）、
  本机使用边界，逐项实测一致
- [x] AC-10: `npm test` / `npm run check` / `npm run build` 全绿；失败判据 diff 清单成立

## AC-E2E

- B: B1–B7（真实 chromium，`127.0.0.1:3114`，主旅程 + 缺 rates 错误态 + 窄屏，截图留档）
- U: H1–H17 / N1–N6 / S1–S4 / M1–M5（node:test，handler 直测 + listen(0) 真 HTTP）
- P: `npm test` / `npm run check` / `npm run build` + 既有 ledger-web.test.js 回归全绿

## Risks

- R1 内存写入的期望管理：使用者可能以为新增已「保存」→ UI 状态行 + README 明示
  （语义已钉定 = Q1=1A：重启后内存新增条目消失；落盘方案未采纳，本风险保留）。
- R2 新增币种无 rates → 汇总 500（F020 既有语义）：POST 本身不换算必成功，随后的
  汇总刷新展示既有错误横幅 —— 语义一致但需 README 说明「新增币种需配 rates」。
- R3 `/money.js` 暴露 src 模块给浏览器：仅只读源码、零 secret；守卫测试防未来
  node-only 导入漂移（S2）。
- R4 note 使条目形状从 3 键变 4 键：库（summarize/sort）只读 category/amount/currency、
  其余键透传（impl 前以 H4 断言验证）；CSV 面不变，note 不回流 CSV（Q1=1A 下无冲突）。
- R5 提交后静默刷新与用户并发操作（改过滤）竞态：刷新回调以最新 state 为准
  （与 F020 load() 同一模式），E2E B5 断言最终一致。

## 自决点记录（非开放问题，architect 直接钉定）

amount 走金额文本 + 双端 parseMoney（D2/D6）；note 可选、空串省略、不回流 CSV；未知键
严格拒绝（与库风格一致）；body 上限 64 KiB / 413；201 + `{"entry":…}` 响应形状；
表单端 trim、服务端不 trim；成功后保持用户过滤 + 「不在当前过滤视图内」提示；
静默刷新（不闪 skeleton）；UI 中文文案；E2E 端口 3114；`/money.js` 白名单路由；
成功状态行含备注内容；错误消息前缀 `POST /api/entries: `。

## Impl Errata

- **E1（coder，2027-01-02；reviewer 已采纳确认 @ 3506275）**：H14 列表含 `""` 与 D3 #8/H13 存在措辞重叠。按
  D3 确定性顺序 #8（amount 字段门，先于 #9 parseMoney），`amount: ""` 返回 400
  `POST /api/entries: amount must be a non-empty string`（与 H13 一致）；H14 的 `""` 向量断言
  400 且消息同 H13，parseMoney 逐字消息由 `"abc"` / `"1.2.3"` / `"   "`（`parseMoney: text is
  empty or whitespace-only`）覆盖。实现与测试按 D3 顺序。

## Acceptance Record（completion）

结果：**通过**。环境：隔离 fresh clone `/home/ming/agent/SuperFinaceTeam-accept-f021`（HEAD
`d8d4bdb52d4f2f51216221b689d63fccb5e7af3a` = origin/main = PR #40 merge commit，工作树干净），
acceptor 独立于实现 coder 执行；全部命令与浏览器旅程 fresh 实测（2027-01-01）。

| 验证面 | 命令 / 操作 | 结果 |
|---|---|---|
| 全量回归 | 隔离环境 `npm test` / `npm run check` / `npm run build` @ `d8d4bdb` | exit 0：**590/590**（43 suites：既有 563 + 新增 27；0 fail）、check 35 文件 OK、build OK；`git diff --check` clean |
| 白名单 diff 判据 | `git diff 8f49f57 HEAD --name-status` | 恰 30 文件：src 仅 `src/ledger-web.js`；public 仅 index.html/app.js/styles.css；新增 `test/ledger-web-write.test.js` + docs/evidence/README/BACKLOG/prototype；既有 src/CLI/测试零修改；`package.json` 零 diff（零新增依赖） |
| 定向向量套件 | `test/ledger-web-write.test.js` 27 向量（H1–H17/N1–N6/S1–S4，含于 590 全绿内） | 与 coder/reviewer 独立复跑结论交叉一致 |
| 真实入口 + 浏览器全旅程（Playwright MCP + chromium headless，隔离端口 **3117**，避开 3005/3014/3007/3016/3113/3114） | 启动 `node scripts/ledger-web.mjs --data examples/web-sample-ledger.csv --rates examples/web-sample-rates.json --base CNY --host 127.0.0.1 --port 3117` → 打开 `http://127.0.0.1:3117/`：默认态（Q2=2A 常驻表单卡片 + 持久化提示 + badge「仅本机 · 可写入」+ 合计 30,477.27 + 12 行）→ 过滤餐饮（合计 140.3、4 行、hash `#category=餐饮` 同步）→ 非法金额 `abc` 提交 → 首提后 live 校验（`1.2.3` / `45.5`）→ 合法提交（交通 45.5 CNY 备注「验收测试」） | 内联红字逐字 `parseMoney: invalid numeric format in "abc"` 且 meta 仍 12（**0 POST**）；状态行 `已新增：交通 45.5 CNY（备注：验收测试）`（status-line ok）；**无整页刷新**（提交前植入 `window.__f021_accept_marker` 提交后存活）；合计 30,477.27 → **30,522.77**（API 30522.768 一致）；明细 12 → 13 行、新行高亮、表单清空、常驻提示保持 |
| 写后读 API 对照 | POST 后 `GET /api/meta` / `/api/summary` / `/api/entries` | entryCount=13；total=30522.768、交通 190.54=145.04+45.5；新条目 `{category:交通, amount:45.5, currency:CNY, note:验收测试}` 可读 |
| parseMoney 唯一真相（AC-3） | `curl -s :3117/money.js \| cmp - src/money.js`（验收 clone 内文件） | byte-equal；服务端 400 与前端内联错误消息逐字同源 |
| HTTP 错误面（AC-4） | 独立 curl 探针 | 405 `POST /`（`Allow: GET`）/ 404 `POST /nope` / 400 malformed JSON / 400 未知键 `unknown field(s): "extra"` / 400 `amount:""` 字段门（Errata E1：D3 #8 先于 #9，与 H13 同消息）/ 413 >64 KiB（进程存活，meta 仍 200） |
| 500 缺汇率态（B6 语义） | 无 `--rates` 夹具 @ 3118 | meta 200；summary 500 逐字 `convertCurrency: missing exchange rate "USD" -> "CNY"` |
| Q1=1A 重启语义（AC-9） | SIGTERM 后同命令重启 3117 → meta + 页面 reload | stdout `entries=12`；entryCount=12；「验收测试」条目零残留；合计回到 30,477.27 —— 内存写入、CSV 真相源实测成立 |
| 窄屏 390px（B7 语义） | viewport 390×844 | scrollWidth=390 无横向溢出；表单 + 常驻提示可见；提交按钮滚动可达 |

愿景守护（acceptor 独立核验）：① 浏览器真实入口全旅程（加载 → 过滤 → 非法输入内联错误 →
合法提交 → 汇总实时刷新 → 重启回归）亲测通过，operator 原始诉求「在面板上补录、不用回
命令行改文件重启」成立；② Q1=1A（重启即失）在 UI 常驻提示与 README 双面可核验，期望管理
到位；③ 零重复实现：parseMoney 双端复用（`/money.js` byte-equal + 服务端直调）。acceptor
截图 5 张为会话/线程留档不入仓；入仓证据以 coder `docs/evidence/F021/`（B1–B7 + M1–M5 +
curl + readme smoke）为准，acceptance 已独立复核其关键结论。

P3 处置（reviewer 3 条，全部 stance=accept，由 truth sync PR 同步）：① README.md:446 成功
状态行措辞 → 「卡片下方常驻提示（成功状态行仅显示『已新增：…』）」，与 `public/app.js:402` /
`public/index.html:79` 实现一致；② BACKLOG.md:32 F021 行 → 已拍板 Q1=1A / Q2=2A，状态 done；
③ docs/evidence/F021/README.md:16 记录时间 → e2e-results.json.environment 实际值
`18:19:20.990Z – 18:19:23.356Z`。

Gap：无未处置 gap。favicon.ico 404 console 噪声为 F020 起既有现象（页面未提供 favicon），
不属 F021 AC 面，记录不处置。

**状态链**：implemented → verified locally（coder quality_gate @ `3506275`）→ merged
（PR #40 @ `d8d4bdb`）→ **accepted（本 record）**；不声称 live（本面板为按需手动启动的
本地进程，`main` ≠ live）。
