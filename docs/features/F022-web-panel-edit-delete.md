---
feature_ids: [F022]
related_features: [F003, F015, F018, F019, F020, F021]
topics: [web, http-api, frontend, edit, delete, validation, zero-dependency]
doc_kind: spec
status: done
---

# F022: 账目 Web 面板 · 编辑与删除账目（PATCH/DELETE + 行内确认 + 实时刷新）

> **原始诉求（operator kickoff，thread `5b31fd4b` seq 1，方向给定，设计由 architect 主导）**：
> 在现有账目 Web 面板（F020 只读 + F021 新增）上支持**修改已有条目**（类别 / 金额 / 币种 /
> 备注）与**删除条目**：后端新增更新 / 删除 API（方法/路径由设计定）；前端在明细条目上提供
> 入口，提交后列表、按币种明细、分类小计、合计**实时刷新**（不整页刷新）；删除前**必须二次
> 确认**（原生 confirm 或页面内确认，设计中说明）；持久化沿用 F021 Q1=1A 内存模型，是否需要
> 落盘或导出列为开放问题（带推荐选项）交 operator 拍板；金额校验复用 parseMoney（前后端同源
> `/money.js`，错误消息逐字一致）；所有新端点遵守既有契约风格（字段白名单、校验顺序、错误
> JSON、405+Allow、64 KiB body 上限、响应末尾 `\n`）；**既有 GET / POST 行为零破坏**；README
> 补用法与 API 表；`npm test` / `npm run check` / `npm run build` 绿；除单测 / 集成外需真实
> **浏览器端到端验证**（加载 → 过滤 → 编辑含非法输入错误态 → 保存 → 汇总刷新 → 删除确认 →
> 删除后汇总刷新 → 窄屏），留截图证据。
>
> **设计稿状态：design_gate 通过（2027-01-02，operator 拍板回写完成）。** Q1=1A / Q2=2A /
> Q3=3A，三项均采纳推荐案（见「开放问题拍板记录」）；「拍板前不进入实现」约束解除，
> 实现按本文逐字执行。其余取舍由 architect 自决并记录在「自决点记录」。

## 开放问题拍板记录（operator）

| 问题 | 决议 | 影响 |
|---|---|---|
| Q1 编辑/删除的持久化语义 | ✅ **1A 内存语义沿用** | 钉定 D7；README / UI 提示措辞；AC-10 判据 |
| Q2 删除二次确认形态 | ✅ **2A 页面内行内确认** | 钉定 D8 删除交互；设计原型即按 2A 制作 |
| Q3 编辑入口形态 | ✅ **3A 复用表单卡片编辑模式** | 钉定 D8 编辑交互；设计原型即按 3A 制作 |

> 拍板来源：operator（thread `87fcdb65` seq 3，2027-01-02）三项均采纳推荐案。原型
> （docs/prototypes/F022-edit-delete.html）本按推荐制作，与决议一致，无需改版即终稿。

## Why

F021 补上了「浏览器补录」这半步写入面，但已录入的条目仍是**只读**的：金额敲错、币种写错
或补录重复条目时，唯一手段仍是回命令行改 CSV 再重启服务——Web 面板的交互闭环缺**修订与
撤销**两步。F022 在 F021 的写入面上补齐：明细条目级 **编辑（PATCH）** 与 **删除（DELETE）**，
复用同一内存模型（F021 Q1=1A）、同一校验真相（parseMoney 双端同源）、同一契约风格
（白名单 / 顺序 / 错误 JSON / 405+Allow / 64 KiB / `\n`），并把「既有 GET / POST 行为零破坏」
作为硬边界。

## What

| 文件 | 动作 | 职责 |
|---|---|---|
| `src/ledger-web.js` | 修改（additive） | 新增 `PATCH/DELETE /api/entries/:id` 路由 + id 门 + expect 并发守卫；`GET /api/entries` 增加 opt-in `index=1`；POST 路径行为逐字节不变 |
| `public/index.html` | 修改（additive） | 明细表加 备注 / 操作 列；表单卡片改造为 新增/编辑 双模式（取消按钮、模式标题）；entries 卡片加操作状态行；空态文案更新 |
| `public/app.js` | 修改（additive） | 编辑模式（预填 + 复用既有校验机制）、行内删除确认、`?index=1` 取数、PATCH/DELETE 提交、静默刷新、409 处理 |
| `public/styles.css` | 修改（additive） | 操作按钮 / 行确认态 / 表格横向滚动容器 / 编辑态卡片样式 |
| `test/ledger-web-edit-delete.test.js` | 新增 | H（handler 直测）/ N（真 HTTP）/ S（静态守卫）/ B 支撑 / M（变异）向量 |
| `docs/features/F022-*.md` / `BACKLOG.md` | 新增 / 修改 | 本设计真相 + BACKLOG 行 |
| `docs/evidence/F022/` | 新增 | E2E 截图与结果证据 |
| `README.md` | 修改 | 「编辑 / 删除账目」用法段、API 表、持久化语义（按 Q1 决议） |
| `docs/prototypes/F022-edit-delete.html` | 新增 | design_gate 用可运行 HTML 原型（自包含 mock，非实现代码） |

**范围外（non-goals，显式钉定）**：`src/ledger-web.js` 与 `public/*` 之外的任何 src 模块
diff；既有 4 个 CLI 脚本、既有测试文件、`package.json`、`examples/*` 的任何 diff；新增 npm
依赖；CSV 数据格式变更（3 列不变；note 不回流 CSV）；批量编辑 / 多选 / 撤销（undo）；
条目稳定 id 迁移（见 D2 落选案）；auth / TLS / CORS；rates 写入面；F020/F021 hash 深链
语法变更；`GET / POST /api/entries` 既有响应逐字节破坏。

## 契约钉定（D1–D9）

### D1 零破坏边界（F020/F021 兼容，硬约束）

- `handle(method, path, query, config, body?)` 调用形状不变；既有 GET/POST 全部向量
  （F020 W/S/C + F021 H1–H17/N1–N6/S1–S4）保持绿、既有测试文件零 diff。
- **`GET /api/entries` 缺省响应逐字节不变**（无 `index` 参数时不新增任何键）；`POST /api/entries`
  请求/响应/错误逐字节不变（201 形状、D3 顺序、消息逐字）。
- 既有 405 矩阵不变：`PATCH/PUT/DELETE /api/entries`（集合）仍 405 + `Allow: GET, POST`；
  `POST /api/summary` / `POST /` 仍 405 + `Allow: GET`。
- CLI（`scripts/ledger-web.mjs`）、`package.json`、`examples/*` 零 diff（Q1 决议见 D7；
  推荐 1A 下 CLI 必然零 diff）。
- GET 路径纯度：`GET /api/entries?index=1` 只读 `config.entries`（构建 index 映射），零变异；
  变异只发生在 PATCH / DELETE（原地改 / splice，语义显式）。

### D2 条目身份与寻址（自决：canonical index + opt-in 暴露 + expect 守卫）

- **身份 = canonical index**：条目在 `config.entries` 数组中的 0 基下标。这是进程内存模型的
  天然身份；本项目单进程、单用户、本地面板，写入路径串行（F021 D8 语义延续）。
- **暴露方式 = opt-in**：`GET /api/entries?index=1`（`index` 非空即启用）在返回条目上附加
  `index` 键（**首键**）：`{"entries":[{"index":3,"category":...,"amount":...,"currency":...[,"note":...]}]}`。
  返回数组顺序仍走既有 filterLedger → sortLedgerCurrency 管道（同引用透传，已核实两库均
  不复制条目对象），`index` 即 canonical 下标。缺省（无 `index` 或空值）零变化。
- **寻址 = 路径参数**：`PATCH /api/entries/:id` / `DELETE /api/entries/:id`，`id` 必须匹配
  `^\d+$`（前导零允许，`Number(id)` 取值）；否则 400。`id` 越界或非安全整数 → 404。
- **过期守卫 = expect（乐观并发）**：PATCH / DELETE 请求可携带 `expect` 对象（键 ⊆
  category/amount/currency/note；提供即比对：category/currency 严格相等 string、amount 严格
  相等 finite number、note string 且与存储值（缺省视为 `""`）相等）。任一提供键不匹配 →
  **409 `entry changed since last read`**（code=`conflict`），状态零变化。前端读取时快照四字段，
  提交时回传 → 陈旧下标（另一标签页已删除/修改）不再静默写错条目。
- **落选案（存档）**：① 条目内加稳定 `id` 键 → 改变既有 GET/POST 响应字节（违反 D1）且
  CSV 装载路径需迁移；② 内容匹配寻址（请求携带旧内容作 match）→ 重复条目语义含混、无
  精确身份。canonical index + expect 在零破坏约束下面积最小、行为最确定。

### D3 `PATCH /api/entries/:id` 请求 / 响应契约

- Request：body = UTF-8 JSON 对象（**必填**；空 body → 400 `body must be valid JSON`）：
  - 键白名单 = `{category, amount, currency, note, expect}`；未知键 → 400。
  - **部分更新语义**：省略的键保持现值；提供的键替换。
  - `category` / `currency`：提供时必为非空 string（同 POST 门，消息逐字同、前缀换 PATCH）。
  - `amount`：提供时必为**非空 string 金额文本**，唯一真相 = `parseMoney`（F003），库错误
    逐字传播（无前缀）。
  - `note`：提供时必为 string；**空串 = 清除备注（删除 note 键）**；非空 = 设置。
  - `expect`：见 D2；`expect` 自身键门独立（`expect.amount must be a number` 等逐字钉定）。
- Success：`200` + `{"entry":{...}}\n`（更新后条目，键序 `category,amount,currency[,note]`，
  序列化同 F021：`JSON.stringify + "\n"`）。
- 应用方式：**原地替换** `config.entries[id]` 的字段（对象引用不变，canonical index 不变）。

### D4 `DELETE /api/entries/:id` 请求 / 响应契约

- Request：body **可选**；提供时必须为 JSON 对象且键 ⊆ `{expect}`（空对象 = 无守卫）。
- Success：`200` + `{"removed":{...}}\n`（被删条目原样）+ `config.entries.splice(id, 1)`。
- 删除后**后续条目 canonical index 前移**（数组语义）；前端每次操作后全量重取（含 index），
  expect 守卫兜住陈旧下标（D2）。

### D5 校验顺序与错误映射（确定性，先到先判）

公共错误包络同 F020/F021：`{"error":{"message":...,"code":...}}\n`。PATCH 自身门消息前缀
`PATCH /api/entries: `；DELETE 用 `DELETE /api/entries: `；parseMoney 库错误无前缀逐字；
404 / 409 无前缀。

传输层（createLedgerWebServer，三者一致）：body > 64 KiB → 413 `body too large (limit 65536
bytes)`（code=`payload_too_large`，停止缓冲）。

**PATCH handler 顺序**：
1. body 缺失 / 非法 JSON → 400 `PATCH /api/entries: body must be valid JSON`
2. 非普通对象 → 400 `PATCH /api/entries: body must be a JSON object`
3. 未知键 → 400 `PATCH /api/entries: unknown field(s): "x", "y"`
4. expect 键门（expect 非 object → 400 `expect must be an object when provided`；expect 内
   未知键 → 400 `unknown field(s) in expect: "x"`；expect.amount 非 number → 400
   `expect.amount must be a number`；expect.category/currency 非非空 string → 400 逐字；
   expect.note 非 string → 400 逐字）
5. category 门 → 400 `category must be a non-empty string`
6. currency 门 → 400 `currency must be a non-empty string`
7. note 门（非 string）→ 400 `note must be a string when provided`
8. amount 门 → 400 `amount must be a non-empty string`
9. parseMoney 抛错 → 400 库逐字消息
10. id 解析（在 handle 路由分发层先于 handler，故线上先于 1–9）：非 `^\d+$` → 400
    `PATCH /api/entries: entry id must be a non-negative integer`；越界 / 非安全整数 → 404
    `entry not found`
11. expect 比对失败 → **409 `entry changed since last read`**（code=`conflict`）
12. 应用（原地替换）→ 200

**DELETE handler 顺序**：413（传输）→ id 门（400/404，同上、前缀 DELETE）→ body 非空时
非法 JSON / 非对象 / 未知键 / expect 键门（400，前缀 DELETE）→ expect 比对（409）→ splice → 200。

### D6 方法与路由矩阵（扩展后全景）

| 路径 | GET | POST | PATCH | DELETE | 其他 |
|---|---|---|---|---|---|
| `/api/entries` | 200（不变） | 201/4xx（不变） | 405 `Allow: GET, POST` | 405 `Allow: GET, POST` | 405 `Allow: GET, POST` |
| `/api/entries/:id` | 405 `Allow: PATCH, DELETE` | 405 同左 | **200/4xx（新增）** | **200/4xx（新增）** | 405 `Allow: PATCH, DELETE` |
| `/api/entries/:id/…`（更深子路径） | 404 | 404 | 404 | 404 | 404 |
| `/api/meta` `/api/summary` `/` `/app.js` `/styles.css` `/money.js` | 200 | 405 `Allow: GET`（不变） | 405 `Allow: GET` | 405 `Allow: GET` | 405 `Allow: GET` |
| 未知路径 | 404 | 404 | 404 | 404 | 404 |

- 服务器对 `PATCH`/`DELETE`（目标为 `/api/entries/:id`）读取请求体（同 POST 的 64 KiB 上限
  机制）；其余路径不读 body（F021 行为不变）。
- 顶层兜底 500 JSON 不变（服务进程绝不因单个请求崩溃）。

### D7 写入语义与持久化（Q1 已拍板 = **1A**，2027-01-02）

- **1A 内存语义沿用（✅ 推荐）**：PATCH / DELETE 与 POST 同模型——只改进程内
  `config.entries`，CSV 文件与启动装载路径零改动；重启 = 回到 CSV 装载态。UI 常驻提示与
  README 措辞更新为「**新增 / 编辑 / 删除**仅保存在当前服务进程内，重启后需从 CSV 重新
  录入」。与 F021 Q1=1A 决议一致，零新格式、零写损坏面。
- **1B JSON sidecar 自动落盘（落选候选）**：变更写 `<data>.memory.json` + 装载合并语义
  （CSV 与 sidecar 冲突消解）+ 写损坏面 → 面积大、风险高，若 operator 需要持久化建议另立
  feature（届时全量保真含 note，比 1B-in-F022 更稳）。
- **1C 内存 + 导出下载按钮（落选候选）**：前端「导出当前内存数据（JSON）」按钮，纯 additive
  不落盘；有一定实用价值但属新 UI 面 + 新下载契约，超出本 feature「编辑与删除」核心；可作
  后续小 feature。
- Q1 已拍板为 1A（2027-01-02）：CLI / package.json 零 diff（D1 判据）正式钉定；1B/1C 存档
  为落选案（如后续确需持久化，另立 feature 全量保真再议）。

### D8 前端交互契约（public/；Q2=2A / Q3=3A 已拍板，原型即终稿）

**通用（自决）**：

- 取数一律 `GET /api/entries?index=1&<filter>`；行携带 canonical index（dataset.index）+
  内容快照（category/amount/currency/note），供 expect 回传。
- 明细表新增列：**备注**（note 或 `—`）与 **操作**（编辑 / 删除）；表格包 `overflow-x: auto`
  容器，窄屏在卡片内横向滚动，body 不横向溢出（延续 B7 判据）。
- 静默刷新复用 F021 机制（`load({silent:true})`，不闪 skeleton；出错回落既有错误横幅）；
  编辑 / 删除成功后相关行高亮（复用 row-new 机制）。
- 操作中防重：PATCH / DELETE 各自 in-flight 锁 + 按钮 disabled；行按钮 during-flight 禁用。
- 409 / 404 反馈：状态行红色显示服务端逐字消息 + **自动静默刷新**（重新对齐 index 与内容，
  用户重试即可）。
- 编辑 / 删除是动作不是视图状态：**不进 hash 深链**（与 F021 D7 一致）。
- 空态文案更新：「数据集为空（0 条账目）。可通过下方表单新增，或用 --data 提供账目 CSV 后
  重启服务。」（删除至空集亦适用）。

**Q3 编辑入口（推荐 3A：复用表单卡片编辑模式）**：

- 点击行内「编辑」→ 既有「新增账目」卡片切换为**编辑模式**：标题 `编辑账目（#<id>）`、四字段
  预填当前值、按钮变为 [保存修改] [取消]、卡片 scrollIntoView + 聚焦类别输入框；校验机制
  **完整复用 F021 表单机器**（首次提交尝试后逐键 live 校验、错误消息与服务端逐字同源
  `/money.js`、防重、成功/失败状态行）。
- 编辑模式提交 → PATCH（body 携带全部四字段 + expect 快照）；成功 → 状态行绿色
  `已更新：<category> <amount> <currency>[（备注：<note>）]`（不在当前过滤视图内时追加提示）
  + 退出编辑模式回新增模式 + 静默刷新 + 高亮该行。
- 「取消」→ 回新增模式、清错误与状态行；切换编辑目标 = 直接重预填；编辑模式下过滤 / hash
  变化不退出编辑模式（expect 兜底）。
- 落选案 3B 行内编辑（表格行变输入框）：零依赖表格行内塞 4 输入框，窄屏与可访问性面积大，
  且校验逻辑需第二套实现（违反单一真相精神）。

**Q2 删除确认（推荐 2A：页面内行内确认）**：

- 点击行内「删除」→ 该行操作区原位切换为 **[确认删除] [取消]**，行加危险色调（aria 标注），
  **不弹原生对话框**；「取消」或点击另一行「编辑 / 删除」→ 回常态；「确认删除」→ DELETE
  （携带 expect）→ 状态行绿色 `已删除：<category> <amount> <currency>` + 静默刷新。
- 全页同时至多一行处于确认态。
- 落选案 2B 原生 `confirm()`：代码最少，但不可样式化、阻塞事件循环、Playwright 需对话框
  特殊处理、窄屏体验差。

### D9 安全面与运行边界

- 64 KiB body 上限同样覆盖 PATCH / DELETE（413）；JSON.parse 同步、单进程串行，无并发写竞态；
  expect 守卫覆盖「多标签页陈旧视图」这类真实竞态。
- 默认绑定仍 `127.0.0.1:3000`（`--host/--port` 可覆盖）；README 维持「仅本机使用（含写入）」。
- 不读生产数据；示例数据文件逐字节不变；`/money.js` 白名单不变。

## 测试设计（承接 SOP §7.1-4：层级 / 真实入口 / E2E / 环境 / 失败判据 / AC 映射）

### 层级与真实入口

| 层级 | 载体 | 真实入口 |
|---|---|---|
| handler 直测 | `node:test`（test/ledger-web-edit-delete.test.js 新文件） | `handle('PATCH'/'DELETE', '/api/entries/<id>', '', cfg, body)` 注入式直测 |
| 真 HTTP 集成 | listen(0) 随机端口 + 全局 fetch | `PATCH/DELETE http://127.0.0.1:<rand>/api/entries/<id>` |
| 零破坏守卫 | 既有全套测试零 diff 全绿 | `GET /api/entries` 缺省 byte-equal、POST 全向量不变 |
| E2E 前后端 + 浏览器 | 真实 chromium headless | `http://127.0.0.1:3115/`（F020=3113、F021=3114，F022 独立端口）+ `/api/*` curl 对照 |
| 门禁 | `npm test` / `npm run check` / `npm run build` | 三命令保持绿 |

### 向量清单（唯一对表基准 = 本节；impl 逐字实现）

夹具同 F021 write 测试（示例数据 + `R={USD:{CNY:7.2}, JPY:{CNY:0.05}}`，base=CNY）。

**HP 系列 —— PATCH handler 直测**

- HP1 happy 全字段（含 note）→ 200 `{"entry":{"category":"交通","amount":45.5,"currency":"USD","note":"打车"}}\n`；目标条目原地替换、其余条目零变化、canonical index 不变
- HP2 部分更新（仅 amount）→ 其余字段含 note 保留
- HP3 note 空串 → note 键删除，响应条目恰 3 键
- HP4 note 省略 → 既有 note 保留
- HP5 无 note 条目补 note → 4 键
- HP6 金额文本全语义：`"1,234.56"` / `"¥35"` / `"(5)"` → 存储数 1234.56 / 35 / -5
- HP7 未知键 → 400 `PATCH /api/entries: unknown field(s): "x"`（多未知键按出现序）
- HP8 字段门逐字（category/currency/note/amount 各门，PATCH 前缀）
- HP9 parseMoney 非法（`"abc"` / `"1.2.3"` / `"   "`）→ 400 库逐字（无前缀）
- HP10 校验顺序：坏 category + 坏 amount → 先 category；坏 expect + 坏 category → 先 expect 键门
- HP11 id 门：`"abc"` / `"1.5"` / `"-1"` / `"1e2"` → 400 `PATCH /api/entries: entry id must be a non-negative integer`
- HP12 id 越界 / 非安全整数大数 → 404 `entry not found`
- HP13 expect 全键匹配 → 200 应用
- HP14 expect 单键不匹配（amount 差 0.01）→ 409 `entry changed since last read`，条目零变化
- HP15 expect 键门逐字（非 object / 未知键 / amount 非 number / category 空串）
- HP16 空 body → 400 `PATCH /api/entries: body must be valid JSON`
- HP17 POST 新增后按 `length-1` PATCH → 成功（新增条目 canonical index 钉定）

**HD 系列 —— DELETE handler 直测**

- HD1 happy 无 expect → 200 `{"removed":{...}}\n`；length -1；后续条目前移（原末位 index = length-1）
- HD2 expect 匹配 → 200；expect 不匹配 → 409、条目在
- HD3 id 门 / 越界 → 400 / 404 逐字（DELETE 前缀）
- HD4 非法 JSON body / 非对象 / 未知键 / expect 键门 → 400 逐字
- HD5 空 body（undefined）→ 200（无守卫）
- HD6 删首 / 中 / 末 + 其后 POST → 组合索引确定性（读回 ?index=1 核对）

**HI 系列 —— index opt-in 与零破坏**

- HI1 `?index=1` → 每条目首键 `index` = canonical 下标（乱序金额夹具下逐一核对；排序视图顺序不变）
- HI2 缺省 `GET /api/entries` 输出与 F021 基线逐字节一致（零破坏门）
- HI3 `?index=1&category=餐饮` → 过滤子集携带正确 canonical index
- HI4 `?index=`（空值）→ 缺省行为（非空才启用）
- HI5 PATCH 后 `?index=1` 反映新值、index 不变；HI6 DELETE 后 `?index=1` 重新编号
- HI7 `?index=1&sort=desc` → 降序视图 + 正确 canonical index

**N 系列 —— 真 HTTP（listen(0) + fetch）**

- N1 PATCH / DELETE happy（fetch + JSON body）→ 200；GET 复读一致
- N2 > 64 KiB PATCH / DELETE body → 413 `payload_too_large`
- N3 405 矩阵：`GET/POST/PUT /api/entries/0` → 405 `Allow: PATCH, DELETE`；`PATCH/DELETE /api/entries` → 405 `Allow: GET, POST`；`PATCH /api/summary` → 405 `Allow: GET`
- N4 `PATCH/DELETE /api/entries/0/extra` → 404
- N5 畸形 body fuzz ≥ 10 组 → 4xx、合法 JSON 响应、进程存活
- N6 fetch DELETE + JSON body → 200（DELETE body 通道可用）

**S 系列 —— 静态与守卫**

- S1 页面 HTML 含操作列挂载标记、双模式卡片标记、entries 操作状态行
- S2 entries 表格含横向滚动容器（窄屏溢出约束）
- S3 `src/money.js` 无 node: 导入守卫延续（既有 S2 不回归）

**B 系列 —— E2E 浏览器全旅程（真实入口，端口 3115，--rates 夹具）**

- B1 加载 → 默认态：明细表含 备注/操作 列、卡片为新增模式（截图）
- B2 过滤「餐饮」→ 行与汇总更新；行携带 canonical index（dataset 断言）
- B3 点「编辑」→ 卡片切换编辑模式、四字段预填、聚焦与滚动（截图）
- B4 编辑金额非法「abc」提交 → 金额字段内联红字 parseMoney 逐字消息、未发 PATCH（截图）
- B5 修正 → 保存修改 → 绿色状态行 + 合计/币种明细/分类小计/条目表无整页刷新更新
  （提交前植 `window.__f022_no_reload` 断言存活）+ 行高亮 + `curl /api/summary` 对照（截图）
- B6 编辑备注清空（note→""）→ 行备注列显示 `—`；GET 复读无 note 键
- B7 点「删除」→ 行内 [确认删除][取消] 确认态（截图）；取消 → 回常态零变化；再确认 →
  行消失 + 汇总刷新 + 操作状态行绿色 + `curl /api/meta` entryCount -1（截图）
- B8 逐条删除至空集 → 空态文案（含「可通过下方表单新增」）出现
- B9 陈旧守卫：双浏览器上下文，A/B 同读后 B 删除同条目，A 确认删除 → 状态行红字
  `entry changed since last read` + 自动刷新对齐、无错删（截图）
- B10 窄屏 390px：默认态 + 删除确认态截图；body scrollWidth=390 无横向溢出；操作列滚动可达

**M 系列 —— 变异红名单（逐个独立转红后还原复绿）**

- M1 PATCH 绕过 parseMoney（直接 `Number(amount)`）→ HP9 抓红
- M2 expect 守卫删除（不比对直接应用）→ HP14/HD2 抓红
- M3 DELETE 不 splice（标记删除）→ HD1/HD6 抓红
- M4 缺省 GET 泄漏 index 键 → HI2 + 既有字节断言抓红
- M5 前端删除跳过确认态（首击直接 DELETE）→ B7 抓红
- M6 前端编辑跳过客户端校验直提 → B4 抓红（服务端 400 必须内联可见）

### 环境与数据

- E2E 端口 `3115`（127.0.0.1；避开 3005/3007/3014/3016 与 3113/3114）；夹具同 F021
  （示例数据 + rates 主旅程 / 缺 rates 错误态可选）；单测随机端口或 handler 直测。
- 原型 `docs/prototypes/F022-edit-delete.html` 自包含静态文件，不参与实现与测试。

### 失败判据（任一即 fail）

任一向量红；`npm test` / `npm run check` / `npm run build` 任一非绿；既有测试文件 diff 非空；
`git diff main --stat` 出现白名单（`src/ledger-web.js`、`public/index.html`、`public/app.js`、
`public/styles.css`、`test/ledger-web-edit-delete.test.js`（新）、`README.md`、docs）之外的
src/scripts/examples/test 变更；`package.json` diff 非空；缺省 `GET /api/entries` 或
`POST /api/entries` 既有向量任何字节漂移；新增 npm 依赖。

### AC 覆盖映射

| AC | 向量 |
|---|---|
| AC-1 | HP1–HP10, HP16–HP17, N1, N5（PATCH 契约 + 部分更新 + parseMoney 唯一真相） |
| AC-2 | HD1–HD6, N1, N6（DELETE 契约 + splice 语义） |
| AC-3 | HI1–HI7, S1, M4（canonical index + opt-in 暴露 + 缺省零破坏） |
| AC-4 | HP13–HP15, HD2, B9, M2（expect 守卫 + 409 逐字 + 状态零变化） |
| AC-5 | HP11–HP12, HD3, N2–N5, D5/D6（405 矩阵 / 404 / 413 / 400 / 500 完备） |
| AC-6 | HI2 + 既有全套零 diff 全绿 + 失败判据 diff 清单（F020/F021 零破坏） |
| AC-7 | B3–B6, M5–M6（编辑旅程：预填 / 内联校验 / 无刷新刷新 / 视图外提示） |
| AC-8 | B7–B8, M5（删除旅程：强制二次确认 / 取消 / 无刷新刷新） |
| AC-9 | HP1/HD1 后 GET 三件套与库组合逐字节一致；B5/B7 curl 对照 |
| AC-10 | UI 常驻提示 + README 按 Q1 决议措辞；空态文案（B8） |
| AC-11 | 三命令绿 + E2E 证据留档 docs/evidence/F022/（B1–B10 截图 + curl 对照） |

## Acceptance Criteria

- [x] AC-1: `PATCH /api/entries/:id` 按 D3/D5 工作：部分更新（省略保留）、note 空串清除、
  未知键拒绝、parseMoney 唯一真相、错误逐字（含库消息无前缀）、200 `{"entry":...}` 形状
- [x] AC-2: `DELETE /api/entries/:id` 按 D4/D5 工作：splice、200 `{"removed":...}`、body 可选、
  删除后索引前移
- [x] AC-3: 条目身份 = canonical index：`?index=1` opt-in 暴露（首键）；缺省 GET 逐字节不变；
  排序 / 过滤视图携带正确 canonical index
- [x] AC-4: expect 乐观并发守卫：匹配通过、不匹配 409 `entry changed since last read` 且状态
  零变化；前端提交必带 expect；陈旧场景 E2E 覆盖
- [x] AC-5: HTTP 面完备：`/api/entries/:id` 方法矩阵（405 + `Allow: PATCH, DELETE`）、更深层
  404、413 上限覆盖 PATCH/DELETE、400 系逐字、500 兜底；畸形请求不崩服务
- [x] AC-6: 零破坏：既有全部测试零 diff 绿；缺省 GET/POST 字节契约不变；CLI /
  package.json / examples 零 diff
- [x] AC-7: 前端编辑旅程：卡片编辑模式预填 + 聚焦、首次提交后 live 内联校验（逐字消息）、
  保存成功无整页刷新更新全部汇总 + 视图外提示、可取消
- [x] AC-8: 前端删除旅程：强制两步行内确认、取消零变化、确认后无整页刷新更新全部汇总、
  操作状态行反馈明确
- [x] AC-9: 编辑 / 删除后 `GET /api/entries?index=1`、`/api/summary`、`/api/meta` 与库组合
  输出一致（含 categories/currencies 变化）
- [x] AC-10: 持久化语义按 Q1 决议在 UI 常驻提示与 README 双面可核验；空态文案覆盖「删至
  空集」场景
- [x] AC-11: `npm test` / `npm run check` / `npm run build` 全绿；E2E 全旅程截图 + curl 对照
  留档 docs/evidence/F022/

## AC-E2E

- B: B1–B10（真实 chromium，`127.0.0.1:3115`，主旅程 + 双上下文陈旧守卫 + 窄屏，截图留档）
- U: HP1–HP17 / HD1–HD6 / HI1–HI7 / N1–N6 / S1–S3 / M1–M6（node:test，handler 直测 + listen(0)）
- P: `npm test` / `npm run check` / `npm run build` + 既有全套零 diff 回归

## Risks

- R1 canonical index 是位置身份而非稳定 id：只在「一次读取 → 下一次本进程变异」区间内可靠；
  expect 守卫把陈旧下标从静默写错转为显式 409 + 自动刷新；多标签页场景 README 说明。
- R2 编辑币种为缺 rates 币种 → 汇总刷新 500（F020 既有语义）：PATCH 本身必成功，随后的
  刷新走既有错误横幅；README 说明（同 F021 R2）。
- R3 删除全部条目 → 空态；文案已覆盖「新增表单可用」，meta entryCount=0 一致。
- R4 操作列使明细表从 3 列变 5 列：窄屏以卡片内横向滚动承载（S2/B10 判据），摘要卡片不变。
- R5 DELETE 请求体兼容性：expect 为可选 + fetch/curl 均支持 DELETE body；极端客户端可
  不带 body 删除（放弃守卫，行为仍正确）。

## 自决点记录（非开放问题，architect 直接钉定）

身份 = canonical index + `?index=1` opt-in（D2，落选案存档）；PATCH 部分更新 + note 空串
清除语义（D3）；DELETE 响应 `{"removed":...}`（D4）；expect 键门与 409 消息逐字（D5）；
id 门 `^\d+$` + 非安全整数 404（D2/D5）；明细表加备注/操作列 + 横向滚动容器（D8）；编辑/
删除不进 hash（D8）；409 后前端自动静默刷新（D8）；空态文案更新（D8）；操作中双锁防重
（D8）；错误前缀 `PATCH|DELETE /api/entries: `（D5）；E2E 端口 3115；UI 中文文案。

## Impl Notes（coder，2027-01-02，待 review 确认）

- **N1（413 前缀）**：D5 钉定传输层 413 消息为 `body too large (limit 65536 bytes)` 且 PATCH/DELETE
  端点自身门带 `PATCH|DELETE /api/entries: ` 前缀；实现沿用 F021 POST 413 既有行为
  （`POST /api/entries: body too large (limit 65536 bytes)`），PATCH/DELETE 的 413 分别带各自
  端点前缀（真实 HTTP 与 handler 直测一致）。N2 逐字断言；如希望 413 无前缀请 review 指出。
- **N2（expect 键门消息逐字）**：D5 #4 列出 `expect must be an object when provided` /
  `unknown field(s) in expect: "x"` / `expect.amount must be a number`，category/currency/note
  仅写「400 逐字」；实现按同构措辞钉定为 `expect.category must be a non-empty string` /
  `expect.currency must be a non-empty string` / `expect.note must be a string`（均带端点前缀），
  并在 HP15/HD4 逐字断言。
- **N3（DELETE 0 字节 body）**：D4「body 可选」在真实 HTTP 无 body DELETE 下到达 handler 为
  0 字节 buffer；实现将 0 字节（含 `""`）与缺省同等视为「无守卫」，空白字符串（非 0 字节）
  仍按非法 JSON → 400。HD5 覆盖。
- **N4（B10 窄屏度量）**：390px 视口下 headless Chromium 经典纵向滚动条占 15px，
  `document.documentElement.scrollWidth` 实测 375（≤ innerWidth 390，无横向溢出），
  `.table-scroll` clientWidth 313 / scrollWidth 329（卡片内横向滚动），滚到最右后操作列
  「删除」按钮 rect 在视口内（实测 left=287.9 / right=333.9）。B10 断言为 `scrollWidth <= 390`。
- **N5（前端 id 零破坏）**：F021 既有 S4 断言依赖 `id="add-entry-card"` / `add-entry-title` /
  `add-form` / `add-*` / `err-*` 等标记；F022 保持这些 id 不变（卡片改双模式），新增
  `id="add-cancel"`、`id="entries-action-status"`、`.table-scroll`、`th` 备注 / 操作列。
- **N6（409/404 后 editTarget 重对齐，review round 1 P2 修复）**：D8「409 / 404 … 自动静默
  刷新（重新对齐 index 与内容，用户重试即可）」实现为：静默刷新 `load({silent:true})` 后
  `realignEditTargetAfterConflict()` 取全量 `GET /api/entries?index=1`（不受当前过滤视图影响），
  找到同 canonical index 的最新条目即重写 `editTarget = {index, expect: snapshotOf(refreshed)}`
  ——保留用户表单草稿与编辑态，用户直接重试即可成功（409 场景）；若该下标已不存在（被外部
  删除 / 越界）则 `enterAddMode({preserveStatus:true})` 退出编辑态、保留红色状态行消息并重置
  表单（404 场景）；取数失败保持现状等下次重试。删除路径的 409/404 刷新也复用同一对齐，
  避免删除冲突连带留下陈旧编辑目标。注意 index 身份语义：外部删除导致下标前移时，刷新后
  的同一下标指向当前真实条目，expect 按其内容重对齐（用户看到刷新后的行再决定重试 / 取消）。
  自动化覆盖：`test/ledger-web-edit-delete.test.js` BF1（409 重试成功）/ BF2（404 退出编辑）
  + 真实 chromium B11/B12；变异 M7 退回旧行为抓红 BF1/BF2。
- **N7（极小金额预填文本，review round 1 P3 修复）**：编辑预填原为 `String(entry.amount)`，
  对 parseMoney 合法的极小金额（如 `0.0000001`）得到科学计数法 `1e-7`（parseMoney 拒绝）；
  改为 `amountInputText(amount)`（指数形式展开为纯十进制，非指数形式原样返回），确保未修改
  直接保存可再次通过双端 parseMoney 校验。自动化覆盖：BF3 + 真实 chromium B13；变异 M8
  退回 `String()` 抓红 BF3。展示层表格仍按 F020 契约 `Intl.NumberFormat` 最多 2 位小数
  （故 `1e-7` 在表格显示为 `0`），API / 存储值仍为原始 1e-7。

## Acceptance Record（completion）

结果：**通过**。环境：隔离 fresh clone `/home/ming/agent/SuperFinaceTeam-accept-f022`
（HEAD `4cb67abb71f51d83c2f9bcceeb35abff6215ea43` = origin/main = PR #42 merge commit，工作树干净），
acceptor 独立于实现 coder-agent 执行；全部命令与浏览器旅程 fresh 实测（2027-01-02）。
隔离实例：`node scripts/ledger-web.mjs --data examples/web-sample-ledger.csv --rates examples/web-sample-rates.json --base CNY --host 127.0.0.1 --port 3121`
（独立端口 3121，避开 runtime 3005/3014、Alpha 3007/3016 及 coder/reviewer 工位端口）。

| 验证面 | 命令 / 操作 | 结果 |
|---|---|---|
| 全量回归 | 隔离环境 `npm test` / `npm run check` / `npm run build` @ `4cb67ab` | exit 0：**634/634**（50 suites：既有 590 零 diff + F022 44；0 fail）、check OK、build OK |
| 契约面 curl 对照（AC-1/2/3/4/5） | `docs/evidence/F022/accept/contract-transcript.sh` → `curl-transcript.txt` | 部分更新省略保留、note 置「验收备注」后空串清除（GET 无 note 键）、parseMoney 逐字 400、未知键逐字 400、expect 不匹配 409 `entry changed since last read` 且状态零变化、`?index=1` 首键 canonical 下标、缺省/空值 GET 逐字节一致（cmp IDENTICAL）、405+`Allow: PATCH, DELETE`、POST→405、深/越界 404、413 双方法（PATCH 逐字 `body too large (limit 65536 bytes)`）、DELETE 无 body 200 + 二次 404、splice 后 max index 11→10 |
| 库一致性（AC-9） | `lib-consistency-check.mjs`：变更后状态用库管道复算 | `GET /api/entries`、`GET /api/entries?index=1`、`GET /api/summary`、`GET /api/meta` 四项与 `filterLedger → sortLedgerCurrency / summarizeLedgerCurrency` 组合输出**逐字节一致**（含 canonical index 映射） |
| 真实入口 + 浏览器全旅程（Playwright MCP + chromium，隔离端口 **3121**） | 打开 `http://127.0.0.1:3121/`：默认态（12 行、合计 30,477.27、备注/操作列、常驻持久化提示）→ 过滤餐饮（4 行、hash 同步）→ 编辑 #0（预填 35.5/CNY）→ 非法 `abc`（内联红字逐字、服务端零 PATCH，meta 仍 12）→ 保存 46（`已更新：餐饮 46 CNY`，window 标记存活=无整页刷新，合计 150.8 与 API 一致，`tr.row-new` 高亮）→ 再编辑 18→19（行高亮、过滤视图保持）→ 删除确认态（仅该行 [确认删除][取消]，其余行正常，服务端仍 12）→ 取消（零变化）→ 确认删除（`已删除：餐饮 19 CNY`、12→11、餐饮小计 132.8 一致） | 全部符合 D8/Q2=2A/Q3=3A；截图 A1–A6 |
| 409/404 恢复（round-1 P2 修复独立复现） | 浏览器编辑草稿 → 外部 curl PATCH 同下标（expect 快照）→ 页面提交 | 409：红字 `entry changed since last read`、草稿保留、停留编辑态、列表刷新到外部值 → 直接重试成功（服务端 60）；404（外部删除最大下标）：红字 `entry not found` + 退出编辑态回新增 + 列表刷新。另观察：外部删除编辑目标下标时因 splice 同下标指向新条目 → 409 + 重对齐，与 Impl Notes N6 语义一致（非缺陷） | 截图 A7–A9 |
| 窄屏 390px | viewport 390×844 | body scrollWidth=390 无横向溢出；`.table-scroll` 内滚动（359>328）承载操作列，按钮可达 | 截图 A10 |
| Q1=1A 重启语义（AC-10） | 内存态 8 条 → 进程重启 → meta + 页面 reload | 回 CSV 装载态：12 条、合计 30,477.27、index0=餐饮 35.5，会话内全部编辑/删除零残留；UI 常驻提示与 README「持久化语义（F021/F022 Q1=1A）」双面可核验 | 截图 A11 |
| 空集状态（AC-10 / R3 / B8） | API 连续 DELETE 至 entryCount=0 → 页面 reload | 空态文案含「可通过下方表单新增」；meta `entryCount=0` | 截图 A12 |

Gap：无阻断 gap。观察项（非缺陷）：① N6 canonical index 位移语义（外部删除目标下标 → 409 重对齐而非 404）
为 D2 身份模型固有取舍，已文档化（reviewer round-2 P3 stance=accept），留作后续 UX 观察；② 缺汇率
编辑币种 → 汇总刷新 500 走既有错误横幅（F020 既有语义 R2，本验收未另行触发，既有测试覆盖）。

愿景守护（acceptor 独立核验）：① 真实入口全旅程（加载 → 过滤 → 编辑含非法态 → 409/404 冲突恢复重试 →
删除两步确认/取消 → 汇总/明细实时刷新 → 窄屏 → 重启回归 → 空集）亲测通过，operator 原始诉求
「编辑（类别/金额/币种/备注）+ 删除二次确认 + 提交后列表与全部汇总实时刷新 + parseMoney 双端同源 +
既有 GET/POST 零破坏」逐项成立；② Q1=1A（重启即失）期望管理在 UI 与 README 双面到位；③
operator 拍板 Q1=1A / Q2=2A / Q3=3A 全部按钉定实现，无愿景分叉。证据：本目录 + `docs/evidence/F022/{design,impl}/`。

状态链：implemented → verified locally（`5bd7af7d`）→ merged（PR #42 → `4cb67ab`）→ **accepted**（本记录）。
truth sync：feature doc status=done、AC 全勾、BACKLOG F022 done（保留行）。runtime 未激活（main ≠ live）。
