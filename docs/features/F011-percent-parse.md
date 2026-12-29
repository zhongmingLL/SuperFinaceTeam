---
feature_ids: [F011]
related_features: [F002, F003, F006]
topics: [percent, parsing, inverse, format]
doc_kind: spec
status: done
---

# F011: 百分比解析 parsePercent

## Why

F002 `formatPercent` 把比例数格式化为百分比字符串；金融工具面缺逆操作。报表 / 用户输入中的百分比文本需要清洗为比例数后进入聚合（F007 summarize）。与 F003 parseMoney 同构：trim 语义、错误二分（非字符串 TypeError / 内容非法 RangeError）、钉定向量表三方对表。

## What

`src/percent-parse.js` 导出 `parsePercent(text): number`：

- `"12.34%"` → `0.1234`；与 F002 formatPercent 互逆（限定范围，见 Risks R1）。
- 语法：类型门 → trim → 空串门 → 内部空白门 → 括号负数 `(...)`（与 `+`/`-` 互斥）→ 可选 `+`/`-` → 必须以 `%` 结尾 → 数字部分 `/^\d+(\.\d+)?$/`（≥1 位；不接受千分位）→ `Number(num) / 100`（IEEE-754，无舍入）→ 有限门 → 负号 / 括号取负。
- 错误二分：非 string → `TypeError`；内容非法（空串 / 内部空白 / 缺 % / 多个 % / 非法字符 / 溢出）→ `RangeError`。

## 契约钉定 D1–D9

- **D1 错误二分**：`typeof text !== 'string'` → TypeError（MT1）；其余一切校验失败（含溢出）→ RangeError（MT2–MT8）。与 F002/F003 项目惯例一致。
- **D2 校验顺序**：type → trim → 空串 → 内部空白 → 括号形态 → 括号×符号互斥 → `%` 后缀 → 数字形态 → 计算 → 有限门 → 取负。单参数模块，无双参数顺序断言面（顺序交互守卫：R27 内部空白先于括号检查；R28 括号形态先于括号×符号互斥）。
- **D3 trim**：原生 `text.trim()` 去首尾（`" 12.34% "` → 合法，A10；首尾 tab/newline 同理由原生 trim 处理，A14）；内部空白独立门拒绝（`"12.34 %"`、`"1 2%"`、`"12\t34%"` → MT3），与 F003 parseMoney 对齐。
- **D4 括号**：`(...)` 必须整体合法包裹（`startsWith('(') && endsWith(')')`）；含括号但非合法包裹 → MT4（`"(3.5%"` 不闭合、`"-(3.5%)"` 符号带括号、孤立 `"12.34)%"` 均 MT4）；括号内带 `+`/`-` → MT5 互斥（`"(-3.5%)"`、`"(+3.5%)"`、非首位符号 `"(12+3%)"` 均 MT5）；括号×符号互斥按 `includes` 检查全部 `+`/`-`，非 `startsWith`。嵌套 / 多余括号按位置落入 MT4/MT6/MT7，不设专门向量（探针级）。
- **D5 数字部分**：`/^\d+(\.\d+)?$/` —— ≥1 位整数 + 可选 ≥1 位小数。前导零允许（`"007%"` → `0.07`，A13）；`.5%` / `5.%` 拒绝（R14/R15）；千分位逗号拒绝（R8，operator 明确不接受千分位）；指数 `e` 拒绝（R18）；全角数字 / 币种符号等一切集合外字符拒绝（R19/R20；全角精神同 F003 D6）。
- **D6 计算**：`Number(num) / 100`，IEEE-754 双精度，无舍入（A12 逐位 `=== 12.345/100`）；负号 / 括号 → 一元负号 `-(value)`，`-0` 原生保留（`"-0%"` → `-0`，A11 `Object.is`；`"(0%)"` → `-0` 同语义，R4）。
- **D7 溢出**：计算结果非有限 → MT8（`"9"×309 + "%"` → `Number` → `Infinity`，fresh 实测；308 位有限不触发）。有限大值不设上限（Risks R2）；正向控制 A15（309 位 → 1e306 有限）/ A16（308 位 → 1e306 有限）/ A17（1e19，R2 边界）确保溢出门不误伤有限大值。
- **D8 消息表**：MT1–MT8 逐字钉定（下表），风格与 F003/F010 一致（`got ${String(text)}` / `${JSON.stringify(text)}`）；`${JSON.stringify(text)}` 使用**原始入参**而非 trimmed（R26 `" (3.5% "` 消息含首尾空格）。
- **D9 互逆真相**：与 formatPercent 互逆仅在「百分数字符串小数位 ≤2 且 |value| < 1e19」内保证；`"12.345%"` → `0.12345` → formatPercent → `"12.35%"`（原生舍入上偏，fresh 实测，RT3 钉定为真相非错误）。

## 消息钉定表 MT1–MT8

| # | 异常 | 消息（逐字） | 触发 |
|---|---|---|---|
| MT1 | TypeError | `parsePercent: text must be a string, got ${String(text)}` | 非字符串 |
| MT2 | RangeError | `parsePercent: text is empty or whitespace-only` | trim 后为空 |
| MT3 | RangeError | `parsePercent: internal whitespace is not allowed` | trim 后含内部空白 |
| MT4 | RangeError | `parsePercent: unbalanced parentheses in ${JSON.stringify(text)}` | 含 `(`/`)` 但非整体合法包裹 |
| MT5 | RangeError | `parsePercent: sign and parentheses are mutually exclusive in ${JSON.stringify(text)}` | `(...)` 内带 `+`/`-` |
| MT6 | RangeError | `parsePercent: text must end with '%'` | 剥离括号 / 符号后不以 `%` 结尾 |
| MT7 | RangeError | `parsePercent: invalid percent number format in ${JSON.stringify(text)}` | 数字部分不匹配 `/^\d+(\.\d+)?$/` |
| MT8 | RangeError | `parsePercent: number overflow in ${JSON.stringify(text)}` | `Number(num)/100` 非有限 |

## 钉定向量表（51 = 接受 17 + 互逆 3 + 拒绝 31；coder / reviewer / acceptor 三方唯一对表基准）

设计假设 fresh 实测（Node v24 @ main `800e96f`，2026-12-30）：`12.34/100 === 0.1234`、`-(3.5/100) === -0.035`、`Object.is(-(0/100), -0)`、309 位 → `Infinity`（308 位有限）、regex 拒绝全角 / e / 空白 / 逗号 / `.5` / `5.`、`formatPercent(12.345/100) === "12.35%"`。

**复审修订（review round @ `dced550` changes_requested，4×P2 契约守卫缺口；实现行为全部正确、零逻辑改动）**：新增 A14–A17、R22–R28；计数 40 → **51**（17/3/31）；新增守卫变异 M12–M18（M19 为复审追加的 P3 加固变异：D8 原始入参守卫，实测恰 R26 抓红）。全部新向量期望值 fresh 实测。

### 接受向量 A1–A17（17 条）

| # | 输入 | 期望（逐位） | 备注 |
|---|---|---|---|
| A1 | `"12.34%"` | `0.1234`（`=== 12.34/100`，实测逐位等于字面量） | 基础 |
| A2 | `"12%"` | `0.12`（`=== 12/100`） | 整数 |
| A3 | `"0%"` | `0` | 零 |
| A4 | `"100%"` | `1` | 100% |
| A5 | `"120%"` | `1.2`（`=== 120/100`） | >100% |
| A6 | `"0.5%"` | `0.005`（`=== 0.5/100`） | 小数 |
| A7 | `"-12.34%"` | `-0.1234`（`=== -(12.34/100)`） | 负号 |
| A8 | `"+12.34%"` | `0.1234`（`=== 12.34/100`） | 正号 |
| A9 | `"(3.5%)"` | `-0.035`（`=== -(3.5/100)`，实测逐位） | 括号负数 |
| A10 | `" 12.34% "` | `0.1234` | 首尾 trim |
| A11 | `"-0%"` | `-0`（`Object.is` 断言） | 负零保留 |
| A12 | `"12.345%"` | `=== 12.345/100`（String 形态 `0.12345`） | IEEE-754 无舍入 |
| A13 | `"007%"` | `0.07`（`=== 7/100`） | 前导零允许 |
| A14 | `"\t12.34%\n"` | `0.1234`（`=== 12.34/100`） | 首尾 tab/newline 原生 trim（D3） |
| A15 | `"1" + "0".repeat(308) + "%"` | `=== Number("1" + "0".repeat(308)) / 100`（`1e306` 有限） | 309 位有限大值不触发 MT8（D7/R2） |
| A16 | `"9".repeat(308) + "%"` | `=== Number("9".repeat(308)) / 100`（`1e306` 有限） | 308 位有限大值不触发 MT8（D7/R2） |
| A17 | `"1" + "0".repeat(21) + "%"` | `=== 1e19` | R2 边界：解析层不做展示层 `≥1e19` 守卫 |

### 互逆组合向量 RT1–RT3（3 条，函数级集成 = 与 F002 真实组合入口）

| # | 断言（逐字） | 备注 |
|---|---|---|
| RT1 | `formatPercent(parsePercent("12.34%")) === "12.34%"` | parse → format 闭环 |
| RT2 | `parsePercent(formatPercent(0.456)) === 0.456` | format → parse 闭环（`"45.60%"` → `0.456`，实测逐位） |
| RT3 | `formatPercent(parsePercent("12.345%")) === "12.35%"` | 互逆不对称钉定真相：format 原生舍入上偏（R1），非错误 |

### 拒绝向量 T1–T3 + R1–R28（31 条，类型 + 消息逐字）

| # | 输入 | 异常 | 消息 |
|---|---|---|---|
| T1 | `123` | TypeError | MT1（got 123） |
| T2 | `null` | TypeError | MT1（got null） |
| T3 | `undefined` | TypeError | MT1（got undefined） |
| R1 | `""` | RangeError | MT2 |
| R2 | `"   "` | RangeError | MT2 |
| R3 | `"12.34"` | RangeError | MT6（缺 %） |
| R4 | `"%"` | RangeError | MT7（数字部分为空串） |
| R5 | `"12.34 %"` | RangeError | MT3（内部空白） |
| R6 | `"1 2%"` | RangeError | MT3（内部空白） |
| R7 | `"12.3.4%"` | RangeError | MT7（多小数点） |
| R8 | `"1,234.5%"` | RangeError | MT7（千分位不接受） |
| R9 | `"12%%"` | RangeError | MT7（多个 %，数字部分含 `%`） |
| R10 | `"12%3"` | RangeError | MT6（% 不在结尾） |
| R11 | `"(3.5%"` | RangeError | MT4（不闭合） |
| R12 | `"(-3.5%)"` | RangeError | MT5（括号×符号互斥） |
| R13 | `"-(3.5%)"` | RangeError | MT4（含括号非包裹） |
| R14 | `".5%"` | RangeError | MT7（整数位缺失） |
| R15 | `"5.%"` | RangeError | MT7（小数位缺失） |
| R16 | `"--12%"` | RangeError | MT7（数字部分含 `-`） |
| R17 | `"abc%"` | RangeError | MT7（非法字符） |
| R18 | `"1e3%"` | RangeError | MT7（指数非法） |
| R19 | `"１２%"` | RangeError | MT7（全角数字） |
| R20 | `"¥12%"` | RangeError | MT7（币种符号非法） |
| R21 | `"9".repeat(309) + "%"` | RangeError | MT8（溢出 → Infinity 防线） |
| R22 | `"12.34)%"` | RangeError | MT4（孤立 `)` 分支） |
| R23 | `"(+3.5%)"` | RangeError | MT5（括号内 `+`） |
| R24 | `"(12+3%)"` | RangeError | MT5（括号内非首位 `+`） |
| R25 | `"12\t34%"` | RangeError | MT3（内部 tab） |
| R26 | `" (3.5% "` | RangeError | MT4（消息使用原始入参含首尾空格） |
| R27 | `"(3.5 %)"` | RangeError | MT3（顺序：内部空白先于括号检查） |
| R28 | `"(-3.5%"` | RangeError | MT4（顺序：括号形态先于括号×符号互斥） |

## Mutation 计划 M1–M19（全部必须转红留证，逐个独立还原，最终树复绿）

| M | 变异 | 预期转红 |
|---|---|---|
| M1 | 去类型门 | T1–T3（不再 TypeError） |
| M2 | 去 trim | A10 |
| M3 | 去内部空白门 | R5/R6（消息 MT3 → MT7 变化） |
| M4 | 破坏 F001 `sum`（回归探针） | 3 fail |
| M5 | 去 `%` 后缀门（不剥不校验） | R3/R10/R13（消息变化） |
| M6 | 去括号分支（含 unbalanced 检查） | A9（`(3.5%)` 被拒）；R11/R13 消息变化 |
| M7 | 去 `+`/`-` 符号分支 | A7/A8（符号作非法字符被拒） |
| M8 | 去括号×符号互斥（数字部分容忍符号） | R12 |
| M9 | 去溢出门 | R21（返回 Infinity 而非 RangeError） |
| M10 | 计算 `/100` → `/1000` | A 组 + RT1/RT2 |
| M11 | 去空串门 | R1/R2（消息 MT2 → MT6 变化） |
| M12 | `hasParen` 仅查 `includes('(')`（丢 `)` 分支） | R22（MT4 → MT7） |
| M13 | 括号×符号互斥仅查 `includes('-')`（丢 `+`） | R23/R24（MT5 → MT7） |
| M14 | 括号×符号互斥改 `startsWith`（非首位符号漏检） | R24（MT5 → MT7） |
| M15 | `trim()` 仅去空格（非原生 `\s` trim） | A14（首尾 tab/newline 变 MT3） |
| M16 | 内部空白门 `/\s/` → `/ /` | R25（MT3 → MT7） |
| M17 | 有限门改 `numText.length >= 309`（或 `>= 308`） | A15 / A16（有限大值误判 MT8） |
| M18 | 追加 `Math.abs(value) >= 1e19` 守卫 | A17（R2 边界误判 MT8） |
| M19 | 消息 `${JSON.stringify(text)}` → `${JSON.stringify(trimmed)}`（丢 D8 原始入参；复审追加 P3 加固） | R26（消息含首尾空格判别） |

## AC×10

- [x] **AC-1** F011 doc（本文件）+ BACKLOG F011 行存在。
- [x] **AC-2** 接受向量 A1–A17 逐字断言（含 `Object.is` 负零、有限大值 A15–A17）。
- [x] **AC-3** 互逆向量 RT1–RT3 逐字断言。
- [x] **AC-4** 拒绝向量 31 条逐项类型 + 消息逐字（MT1–MT8）。
- [x] **AC-5** `npm test` 全绿含 F001–F010 回归（baseline 183 pass；新增测试 = 向量覆盖 + 计数锁 `17+3+31=51`）。
- [x] **AC-6** README percent-parse 模块段 + ≥4 示例，node 直跑逐字一致。
- [x] **AC-7** 零依赖；既有 src/test 文件零改动。
- [x] **AC-8** 治理零改动（AGENTS.md / docs/sop / superagentteam.project.yaml / package.json / scripts）。
- [x] **AC-9** diff 边界恰 5 文件：BACKLOG / README / F011 doc / `src/percent-parse.js` / `test/percent-parse.test.js`。
- [x] **AC-10** 三命令全绿（test / check / build）+ M1–M19 全转红留证。

## 测试设计

- **层级**：unit 向量逐字（node:test，零依赖）+ 互逆组合 RT（函数级集成，跨模块真实复用 F002 formatPercent）+ README 示例 node 直跑（真实入口）。
- **环境**：Node v24；无新增依赖；真实入口 `npm test`；向量全部字面量，无文件 / 网络 / 随机。
- **失败判据**：任何向量输入 / 期望 / 类型 / 消息不符，或计数锁（17+3+31=51）不符，或 M1–M19 任一不转红 → review **changes_requested**。
- **review 回路条款**：reviewer 逐向量核对，任何向量不符或边界漏洞 → changes_requested；修复后以新 HEAD 开新 request 复审（旧 verdict 不可变，新 HEAD 不继承旧 approval）。
- **E2E / 集成说明**：纯函数模块，无 CLI / 前端 / 服务面；集成面 = RT 组合向量（与 F002 真实互逆）+ F001 sum 回归探针（M4）。判定与 F002/F003/F008 纯函数先例一致。
- **AC 覆盖映射**：AC-2←A 组；AC-3←RT 组；AC-4←T/R 组 + M1/M11；AC-5←全量 + 计数锁；AC-6←README 直跑；AC-9/AC-10←diff 边界 + 三命令；mutation 守卫面←M1–M19 映射表。

## Risks

- **R1 互逆不对称**：parse 无舍入、formatPercent 原生 toFixed 舍入 → round-trip 仅当百分数字符串小数位 ≤2；`"12.345%"` → `"12.35%"`（RT3 钉定）。文档化真相，非缺陷。
- **R2 无展示层范围守卫**：parsePercent 可返回 `|value| ≥ 1e19` 的有限值（F003 parseMoney 同例），此时 formatPercent 会 throw（F006 守卫）——解析层不做展示层范围假设；如需对称守卫另立 feature。
- **R3 全角**：全角数字 → MT7；全角 `％` 不匹配 `%` 后缀 → MT6。均拒绝。
- **R4 零值符号语义**：`"(0%)"` → `-0`、`"+0%"` → `+0` 原生语义（同 A11），未入钉定表（探针级）。

## 范围外

- 千分位百分比文本（`"1,234.5%"` 拒绝；如需支持另立 feature）。
- 币种符号混排（`"¥12%"` 拒绝——百分比无币种语义）。
- 十进制精确小数运算（IEEE-754 原生，同 F002/F003 声明）。
- 展示层精度范围守卫（R2）。
