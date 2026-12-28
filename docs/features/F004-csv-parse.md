---
feature_ids: [F004]
related_features: [F001, F002, F003]
topics: [utility, parsing, csv, behavior]
doc_kind: spec
status: in-progress
---

# F004: CSV 行解析 parseCsvLine（review 回路场景——契约向量表为最高基准）

> **本稿状态**：operator seq 86 指定契约方向（RFC 4180 严格子集、单行、错误二分），architect 定稿向量表并签 design_gate。
> **本轮为 review 回路场景**：reviewer 收到明确指令——**任何向量不符或边界漏洞 → changes_requested**；coder 修复 → 复审 → merge。
> 钉定向量表是 coder / reviewer / acceptor 三方唯一对表基准（F002/F003 先例有效）。

## Why

金融域第三个核心原语：单行 CSV → 字段数组。与 F002（展示）/F003（解析）构成最小工具面；同时验证 SOP 的 review 严格回路（changes_requested → 修复 → 复审）。零依赖（Node 内置），不动骨架。

## What

- `src/csv.js`：导出 `parseCsvLine(line)` → string[]
- `test/csv.test.js`：node:test，向量驱动（接受 21 条逐字断言 + 拒绝 14 条含错误类型）
- `README.md`：csv 模块段
- 骨架零改动（check.mjs 自动覆盖新文件）；yaml 不动

### 解析语法（定稿，RFC 4180 严格子集 · 单行）

1. **类型门**：`typeof line !== 'string'` → **TypeError**
2. **字段循环**：从行首逐字段解析；字段两种形态：
   - **引号字段**：字段起始字符为 `"`；内部 `""` 转义为字面 `"`，单个 `"` 为闭合；闭合后下一个字符必须是 `,` 或行尾，否则 RangeError（如 `"a"b`、`""a`）；EOF 仍未闭合 → RangeError
   - **未引号字段**：逐字符读取直到 `,` 或行尾，**原样保留（含首尾空格，无 trim）**；遇到 `"` → RangeError（D2）
3. **分隔符**：`,` 切分；空字段全部保留（`,` → 两个空字段）
4. **换行**：任何位置出现 `\n` 或 `\r` → RangeError（D4 单行契约）
5. 返回字段数组

**错误类型（与 F002/F003 一致）**：非字符串 → `TypeError`；其余一切解析失败 → `RangeError`。

**边界注记**：空串 `""` 输入 → `[""]`（一行一个空字段）。

### 钉定向量表（定稿）

**接受向量**（逐字断言，21 条；输入列为字符串字面量内容）：

| # | 输入 | 期望返回 | 备注 |
|---|---|---|---|
| 1 | `a,b,c` | `["a","b","c"]` | operator 指定 |
| 2 | `"a,b",c` | `["a,b","c"]` | operator 指定：引号内逗号保留 |
| 3 | `"a""b",c` | `["a\"b","c"]` | operator 指定：`""` → 字面引号 |
| 4 | `,` | `["",""]` | operator 指定 |
| 5 | `a,` | `["a",""]` | operator 指定：尾逗号 |
| 6 | `,b` | `["","b"]` | 首逗号 |
| 7 | `a,,b` | `["a","","b"]` | 中间空字段 |
| 8 | `,,` | `["","",""]` | 连续分隔符 |
| 9 | `""` | `[""]` | operator 指定：空行 |
| 10 | `a` | `["a"]` | 单字段 |
| 11 | `"a"` | `["a"]` | 全引号字段 |
| 12 | `""""` | `["\""]` | 引号字段只含一个转义引号 |
| 13 | `"a,"` | `["a,"]` | 引号内逗号 |
| 14 | `"",` | `["",""]` | 引号空字段 + 尾逗号 |
| 15 | `,""` | `["",""]` | 首空字段 + 引号空字段 |
| 16 | ` a , b ` | `[" a "," b "]` | D1 无 trim，空格是数据 |
| 17 | `"a""b"` | `["a\"b"]` | 转义单字段 |
| 18 | `¥1,234,"x"` | `["¥1","234","x"]` | unicode 透传 |
| 19 | `"multi, ""q"" text",end` | `["multi, \"q\" text","end"]` | 组合：引号内逗号+转义 |
| 20 | `x,"y,z",` | `["x","y,z",""]` | 引号中段 + 尾逗号 |
| 21 | `" "` | `[" "]` | 引号字段含单个空格（对比 16） |

**拒绝向量**（类型断言：非字符串 TypeError，其余 RangeError）：

| # | 输入 | 期望错误 | 原因 |
|---|---|---|---|
| 1 | `123`（number）/ `null` / `undefined` / `["a"]` | TypeError | 非字符串 |
| 2 | `"unclosed` | RangeError | 引号未闭合（EOF） |
| 3 | `"a"b` | RangeError | 闭合引号后非法字符（operator 指定） |
| 4 | `""a` | RangeError | 空引号字段闭合后跟字符 |
| 5 | `"a""` | RangeError | 转义后未闭合（`""` 吃掉后 EOF） |
| 6 | `a"b` | RangeError | 未引号字段含引号（D2，RFC 严格子集） |
| 7 | `"a\nb"` | RangeError | 引号内换行（D4 单行） |
| 8 | `a\nb` | RangeError | 未引号字段含换行（D4 单行） |
| 9 | ` "a"` | RangeError | 引号只能出现在字段起始（字段首字符是空格 → 未引号字段含引号） |
| 10 | `"a\rb"` | RangeError | 引号内 `\r`（D4 单行，与 7 的 `\n` 对称守卫） |
| 11 | `a\rb` | RangeError | 未引号字段含 `\r`（D4 单行，与 8 的 `\n` 对称守卫） |

## 相邻设计细节（architect 钉定，RFC 4180 严格子集内自决）

- **D1 无 trim**：所有字段逐字符保留；`" a "` 与 ` a ` 都按数据保真（前者 `[" a "]`，后者含在 16）。
- **D2 引号位置**：`"` 只允许出现在字段起始（开启引号字段）或引号字段内部；未引号字段中出现 `"` 一律 RangeError——含引号/逗号的字段必须整体加引号（RFC 4180 原文语义）。
- **D3 闭合后语法**：闭合引号后仅允许 `,` 或行尾；`"a"b`、`""a` 同类拒绝。
- **D4 单行契约**：`\n`/`\r` 任何位置 RangeError；调用方负责剥离行终止符，不静默吃掉尾部 CRLF。
- **D5 空语义**：`""` → `[""]`；分隔产生的空字段全部保留，不合并。
- **D6 错误二分**：非字符串 TypeError / 解析失败 RangeError（F002/F003 一致风格）。

## AC（定稿）

- [ ] AC-1: 本 doc + BACKLOG F004 行存在（status 随真实进度同步）
- [ ] AC-2: `src/csv.js` 导出 `parseCsvLine`，接受向量 21 条逐字通过
- [ ] AC-3: 拒绝向量逐项 throw，类型断言符合（非字符串 TypeError / 内容 RangeError）
- [ ] AC-4: `test/csv.test.js` 经真实入口 `npm test` 全绿（含 F001/F002/F003 回归）
- [ ] AC-5: README csv 模块说明
- [ ] AC-6: 零新增依赖；骨架与既有文件零改动
- [ ] AC-7: 治理文件零改动；yaml 不动
- [ ] AC-8: 最终树三命令全 exit=0

## 测试设计（定稿）

- **层级**：unit（node:test）经 `npm test` 真实入口；无 UI/API/集成面；回归面 = F001+F002+F003 既有测试零改动保持绿。
- **TDD 必须**：先可信 RED（src/csv.js 缺失）再 GREEN。
- **Mutation 计划（全部必须转红留证后还原）**：
  - M1 去掉 `""` 转义（当作立即闭合）→ 向量 3/12/17/19 红
  - M2 引号内逗号按分隔符切分（去掉引号内逗号保留）→ 向量 2/13/19/20 红
  - M3 去掉类型门 → TypeError 向量红
  - M4 破坏 sum（F001 回归探针）→ 3 fail
  - M5 去掉闭合后非法字符检查 → 拒绝向量 3/4 红
- **失败判据**：干净树任一命令 exit != 0 即 fail。
- **数据与环境**：无持久化无服务；Node >= 20（实测 v24.19.0）。
- **review 回路要求（operator seq 86）**：reviewer 逐向量核对（接受 21 + 拒绝 14 + 回归），**任何向量不符或边界漏洞 → changes_requested**；coder 修复后开新 request 复审（新 HEAD 不继承旧 approval）。

> **复审修订（R1）**：拒绝向量按 reviewer P2 由 13 补钉定为 **14**（新增 #10 `"a\rb"` / #11 `a\rb`，与 `\n` 向量 7/8 对称，给 D4 `\r` 守卫提供回归防护）；doc 声明 / 拒绝表 / test 断言三处计数一致。

## Risks

- R1 单行契约：不支持 RFC 4180 多行记录（引号内换行）；多行解析器另立 feature，不在本 feature 偷偷扩展。
- R2 D2 严格性：未引号字段含引号拒绝是 RFC 严格子集决策；宽松解析（保留原样）是分叉面，不在本 feature。
- R3 AGENTS.md/yaml 双源校验缺失（遗留）——本 feature yaml 不动，不触发。
- R4 与常见宽松 CSV 库行为不同（无 trim、严格引号）：设计意图是数据保真，调用方自行 trim；README 注明。
