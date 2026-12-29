---
feature_ids: [F010]
related_features: [F003, F004, F007]
topics: [csv, import, ledger, parsing, reuse]
doc_kind: spec
status: in-progress
---

# F010: 财务账目 CSV 导入 parseLedgerCsv + summarizeLedgerCsv

## Why

operator seq 210 指定：把多行 CSV 文本解析为账目条目并可直接聚合，串起 F004（行解析）、F003（金额解析）、F007（聚合）三个已验收原语，形成「CSV 文本 → entries → 汇总」的导入链路。本轮为标准全链路 + F130 review 回传验证场景。

## What

- 新增 `src/ledger-csv.js`：
  - `parseLedgerCsv(text)` → `[{ category, amount }]`；每行两列 `category,amount`，**必须复用** F004 `parseCsvLine` 与 F003 `parseMoney`；
  - `summarizeLedgerCsv(text)` → `summarize(parseLedgerCsv(text))`（F007），返回 `{ byCategory, total }`。
- 范围外：无 CLI、无文件 IO、无编码/BOM 处理、无 CRLF 支持、无表头行语义、不修改既有 src/test/scripts。
- 交付：实现 + 测试（接受/拒绝向量逐字）+ README 模块段 + 本 doc + BACKLOG 行。

## 契约钉定（D1–D9，三方唯一对表基准）

- **D1 行切分**：`text.split("\n")`；段 `=== ""` 跳过（空行——含中间空行与尾随换行产生的尾空段）；其余段逐行 `parseCsvLine`。对 `\r` 无特殊处理：含 `\r` 的段由 parseCsvLine 按 F004 D4 拒绝（无 CRLF 支持）。
- **D2 类型门**：`text` 非 string → `TypeError`（MT1），先于一切切分。
- **D3 列数门**：`fields.length !== 2` → `RangeError`（MT2）。行号 = **原文行号**（1-based，首行 = 1；**空行亦占行**，即 `text.split("\n")` 的段索引 `i + 1`，而非「非空行计数」）；首个非法行即抛（不收集继续）。
- **D4 类目门**：`category === ""` → `RangeError`（MT3）。仅拒绝空串；**不 trim**（`" "` 合法，与 F007 summarize 不 trim 一致）。引号空类目 `"\"\",1"` 同样命中。
- **D5 金额**：`amount = parseMoney(fields[1])`；parseMoney 的一切错误（TypeError/RangeError）**原样传播，不包装行号**（复用语义逐字；CSV 字段恒为 string，parseMoney TypeError 在此路径不可达，仅为传播完备性保留）。
- **D6 委托传播**：parseCsvLine 的一切错误（未闭合引号/闭合后非法字符/`\r` 等）**原样传播，不包装行号**（理由见 Risks R2）。
- **D7 返回 shape**：每行精确 `{ category: fields[0], amount }`，无额外键；整体为 Array。
- **D8 summarizeLedgerCsv**：`summarize(parseLedgerCsv(text))` 直通；空输入（`""` / 仅空行）→ `[]` → `summarize([])` → `{ byCategory: {}, total: 0 }`（fresh 实测）。
- **D9 消息风格**：自产错误前缀 `parseLedgerCsv:` + 1-based 行号；委托错误逐字传播（行定位边界见 Risks R2）。

## 消息钉定表（逐字断言基准）

| # | 触发 | 消息模板 |
|---|---|---|
| MT1 | text 非 string | `` `parseLedgerCsv: text must be a string, got ${String(text)}` `` |
| MT2 | 列数 ≠ 2 | `` `parseLedgerCsv: line ${n} expects exactly 2 columns (category,amount), got ${fields.length}` `` |
| MT3 | 类目空串 | `` `parseLedgerCsv: line ${n} category must be a non-empty string` `` |
| — | 委托错误 | parseCsvLine / parseMoney 各自消息**逐字**（如 `parseCsvLine: unclosed quoted field`、`parseMoney: text is empty or whitespace-only`） |

## 接受向量（parseLedgerCsv，A1–A13，逐字断言）

| # | 输入 | 期望输出 |
|---|---|---|
| A1 | `"a,1"` | `[{category:"a", amount:1}]` |
| A2 | `"a,1\nb,2"` | `[{a,1},{b,2}]`（两行） |
| A3 | `"a,1\n"` | 1 条（尾随换行 → 尾空段跳过） |
| A4 | `"a,1\n\nb,2"` | 2 条（中间空行跳过） |
| A5 | `"\"a,b\",1"` | `[{category:"a,b", amount:1}]`（引号类目 → parseCsvLine 复用） |
| A6 | `"文具,\"¥1,234.50\""` | amount `1234.5`（parseMoney 复用；含千分位逗号的 amount 字段需 CSV 引号包裹） |
| A7 | `"退款,\"-1,000\""` | amount `-1000`（同上，引号包裹） |
| A8 | `"x,(2)"` | amount `-2`（括号负数） |
| A9 | `"x, 5 "` | amount `5`（parseMoney trim；字段内空白由 parseMoney 语义处理） |
| A10 | `" a ,1"` | `[{category:" a ", amount:1}]`（类目字段保真不 trim） |
| A11 | `"x,1.234"` | amount `1.234`（>2 位小数原样保留，F003 Q2） |
| A12 | `""` | `[]`（空文本） |
| A13 | `"\n\n"` | `[]`（仅空行） |

## summarize 向量（summarizeLedgerCsv，S1–S3，逐字断言）

| # | 输入 | 期望输出 |
|---|---|---|
| S1 | `"a,1\nb,2\na,3"` | `{byCategory:{a:4,b:2}, total:6}`（键序 UTF-16：a < b） |
| S2 | `""` | `{byCategory:{}, total:0}` |
| S3 | `"a,0.1\na,0.2"` | `{byCategory:{a:0.30000000000000004}, total:0.30000000000000004}`（浮点确定性，F007 A5 语义） |

## 拒绝向量（T1–T3 + R1–R14，逐项断言类型 + 消息）

| # | 输入 | 期望 |
|---|---|---|
| T1 | `123` | TypeError，消息 = MT1（`got 123`） |
| T2 | `null` | TypeError，消息 = MT1（`got null`） |
| T3 | `undefined` | TypeError，消息 = MT1（`got undefined`） |
| R1 | `"a"` | RangeError = MT2（line 1, got 1） |
| R2 | `"a,1,b"` | RangeError = MT2（line 1, got 3） |
| R3 | `"a,1\nb"` | RangeError = MT2（**line 2**, got 1）——行号守卫 |
| R4 | `"a,1\nb,2,3\nc,4"` | RangeError = MT2（**line 2**, got 3）——行号守卫 + 首错即抛 |
| R5 | `",1"` | RangeError = MT3（line 1） |
| R6 | `"a,1\n,2"` | RangeError = MT3（**line 2**）——行号守卫 |
| R7 | `"\"\",1"` | RangeError = MT3（line 1；引号空类目） |
| R8 | `"a,"` | RangeError：`parseMoney: text is empty or whitespace-only`（委托逐字传播） |
| R9 | `"a,abc"` | RangeError：`parseMoney: invalid numeric format in "abc"`（委托逐字） |
| R10 | `"a,--5"` | RangeError：`parseMoney: multiple sign symbols in "--5"`（委托逐字） |
| R11 | `"a,\"x"` | RangeError：`parseCsvLine: unclosed quoted field`（委托逐字） |
| R12 | `"a,1\r\nb,2"` | RangeError：`parseCsvLine: line must be a single line (no \\n or \\r)`（line 1 含 `\r`；无 CRLF 支持） |
| R13 | `" "` | RangeError = MT2（line 1, got 1；空行仅指 `=== ""`，纯空白行按 1 列拒绝） |
| R14 | `"a,1\n\nb"` | RangeError = MT2（**line 3**, got 1）——原文行号守卫（中间空行亦占行） |

> **Errata（architect 裁决；coder seq 215 对表发现）**：R7 原钉输入 `"x,\"\""` 为设计期误读——fresh 实测 `parseCsvLine('x,""')` → `["x",""]`，category 非空、amount 为空串走 parseMoney 委托路径（同 R8）；真正的引号空类目输入是 `"\"\",1"`（`parseCsvLine('"",1')` → `["","1"]` → category `""` → MT3 line 1）。期望与计数均不变；M6 红名单仍 R5/R6/R7（`"\"\",1"` 去类目门后 category `""` 被接受 → 转红）。design_gate 记录中的同一误读为不可变历史，以本注记 + 对应 thread 消息为准。

> **Errata 2（coder 对表发现 msg:thread:5b31fd4bd77066ece8aa6da3ad6f7692:1798548346264:ff8d87fe）**：A6/A7 原钉输入在 D1–D9 下不可达——fresh 实测 `parseCsvLine('文具,¥1,234.50') → ["文具","¥1","234.50"]`（len=3 → MT2），`parseCsvLine('退款,-1,000') → ["退款","-1","000"]`（len=3 → MT2）；含千分位逗号的 amount 字段按 CSV 语法必须引号包裹：`文具,"¥1,234.50"` → `["文具","¥1,234.50"]` → `parseMoney → 1234.5`；`退款,"-1,000"` → `["退款","-1,000"]` → `parseMoney → -1000`。修订后期望与计数均不变（当时 13/3/16；P2 修复新增 R14 后现为 13/3/17），M7（parseMoney→Number()）仍转红（`Number('¥1,234.50')=NaN` / `Number('-1,000')=NaN`）。

> **P2 修复（reviewer changes_requested @ 80a24f8）**：明确 D3 行号 = 原文行号（空行亦占行），新增 R14 拒绝向量（`"a,1\n\nb"` → line 3）；计数更新为 13/3/17 = 33；判别守卫变异 M9（行号按非空行计数 `lineNumber = entries.length + 1`）→ R14 转红。

计数：接受 **13**（A1–A13）+ summarize **3**（S1–S3）+ 拒绝 **17**（T×3 + R×14）= **33** 向量。doc 声明 / doc 表 / test 断言数 / gate 记录**四处一致**（F004 P2#1 教训）。

## 测试设计

- **层级**：单元（`node:test` 向量逐字，`test/ledger-csv.test.js`）；复用集成为函数级行为向量（A5/A6/A7/A8 正向 + R8–R11 委托错误 + S1–S3 聚合直通），不另起进程。
- **真实入口**：`npm test`；README 示例 node 直跑逐字核对（F005 先例）。无 CLI / 无前端 → 无进程级 E2E 面。
- **数据与环境**：零依赖、纯函数无 IO、Node ≥20（现有 engines）。
- **失败判据**：任何向量输出 / 错误类型 / 消息逐字不符，或任一 mutation M1–M9 不转红 → review **changes_requested**（回路条款）。
- **AC 覆盖映射**：AC-2←A1–A13；AC-3←T/R + MT1–MT3；AC-4←R3/R4/R6/R14 + M5/M9；AC-5←S1–S3；AC-6←npm test；AC-7←README 示例；AC-8←diff 边界；AC-9←三命令。

## Mutation 计划（M1–M9，全部必须转红留证，逐个独立还原）

| M | 变异 | 预期转红向量（以实测为准） |
|---|---|---|
| M1 | 去空行跳过（空段也进 parseCsvLine → `[""]` → 列数错） | A3 / A4 / A12 / A13 |
| M2 | 去列数门 | R1 / R2 / R3 / R4 |
| M3 | 去类型门 | T1 / T2 / T3 |
| M4 | 破坏 sum（F001 回归探针） | 既有 3 条 |
| M5 | 行号硬编码（`${n}` → `1`） | R3 / R4 / R6 |
| M6 | 去类目空串门 | R5 / R6 / R7 |
| M7 | `parseMoney` 替换为 `Number()` | A6 / A7 / A8（`Number('¥1,234.50')` = NaN 不抛——判别复用守卫，fresh 实测） |
| M8 | summarizeLedgerCsv 恒返回 `{byCategory:{},total:0}`（不调用 parse） | S1 / S3 |
| M9 | 行号按非空行计数（`lineNumber = entries.length + 1`） | R14（独立非等价变异，reviewer @ 80a24f8 发现） |

## Acceptance Criteria

- [ ] AC-1: 本 doc + BACKLOG F010 行 @ 分支（kickoff 提交）
- [ ] AC-2: `parseLedgerCsv` 接受向量 A1–A13 逐字断言通过
- [ ] AC-3: 拒绝向量 T1–T3 + R1–R14 逐项断言（类型 + 消息逐字：自产 MT1–MT3 / 委托逐字传播）
- [ ] AC-4: 行号守卫成立：R3/R4/R6 覆盖 line ≥2 + R14 覆盖空行占行（原文行号）+ M5/M9 变异转红留证
- [ ] AC-5: `summarizeLedgerCsv` S1–S3 逐字断言（含空输入）
- [ ] AC-6: `npm test` 全绿含 F001–F009 全回归
- [ ] AC-7: README 新增 ledger-csv 模块段（示例 node 直跑逐字一致）
- [ ] AC-8: diff 边界恰 5 文件（BACKLOG / README / F010 doc / src/ledger-csv.js / test/ledger-csv.test.js）；零依赖；治理文件（AGENTS.md / docs/sop / superagentteam.project.yaml）零触碰
- [ ] AC-9: 三命令 fresh 全绿（npm test / npm run check / npm run build）

## AC-E2E

- B（行为）：真实入口 = `npm test` 向量 + README 示例 node 直跑；本 feature 无 CLI/服务入口
- U（单元）：接受/拒绝/summarize 向量全覆盖
- P（前端）：N/A
- 集成：复用三原语（F004/F003/F007）行为级覆盖见测试设计；无跨进程集成面

## 流程与场景注记

- review 回路条款：**任何向量不符或边界漏洞 → changes_requested**；修复后以新 HEAD 开新 review request 复审（旧 verdict 不可变）。
- **F130 验证场景（operator seq 210）**：reviewer 记录 `record_sop_gate(review_gate, ...)` 后**不再发带 target/@ 的转交消息**；runtime 应自动把 review 结果回传给检视发起方（requester = coder），由 coder 发起 merge / 修复。**如实观察自动唤醒是否发生**；未发生则如实记录为发现，不手动补 @ 掩盖。

## Risks

- **R1 CRLF 不支持**：`\r` 任何位置 → parseCsvLine RangeError（F004 D4 一致）；CRLF 文件需调用方自行预处理，属范围外。
- **R2 委托错误无行号**：parseCsvLine / parseMoney 错误原样传播不含行号——行定位仅由自产错误（MT2/MT3）提供；包装行号会破坏「复用语义逐字」契约，两害取轻。
- **R3 空白类目合法**：`" "` 为合法类目（F007 不 trim 一致）；显示层 trim 属范围外。
- **R4 聚合溢出**：单金额有 parseMoney 溢出防线；多行累加溢出沿用 F007 R6 语义（`Infinity` → JSON `null`），不另设防。
- **R5 BOM 不剥离**：文件头 `\uFEFF` 会进入首行类目（合法非空串）；编码处理范围外。
- 遗留 R3（AGENTS.md / yaml 双源校验，F001 起）本 feature 不触发。
