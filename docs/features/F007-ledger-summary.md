---
feature_ids: [F007]
related_features: [F002, F003, F004]
topics: [cli, aggregation, finance, plan-doc]
doc_kind: spec
status: done
---

# F007: 财务汇总 CLI — summarize(entries) + scripts/ledger-cli.mjs

> **本稿状态**：operator seq 140 指定需求与流程（plan doc + 多步 feature 场景）。方向由 operator
> 完全指定；契约级自决项以 D1–D8 钉定（architect，实测验证）。跨组件（lib + CLI + tests + docs）→
> 实施计划见 `docs/plans/F007-ledger-summary-plan.md`（Phase 划分 + 验收映射）。

## Why

金融域第四个核心原语：把逐条账目（`{category, amount}`）聚合为分类小计与总计，并提供真实可运行的
CLI 入口（读 JSON 文件 → 打印 JSON 汇总）。与前三个原语（formatPercent / parseMoney / parseCsvLine）
构成"解析 → 展示 → 聚合 → 命令行使用"的最小财务工具面。本 feature 同时是 **plan doc 场景**：
跨组件、跨阶段，先计划后实现。

## What（operator 指定契约）

1. `src/ledger.js` 导出 `summarize(entries)`：
   - `entries` 为 `[{category, amount}]`；`category` 非空 string、`amount` 有限 number，否则 `TypeError`
   - 返回 `{ byCategory: { [category]: total }, total: number }`，`byCategory` 键按 category 排序
2. `scripts/ledger-cli.mjs`：`node scripts/ledger-cli.mjs <file.json>` 读 entries JSON 数组 → stdout 打印
   JSON 汇总（含 total）；参数缺失/多余 → **exit 2**；文件读失败 / JSON 非法 / 数据非法 → **exit 1**（stderr 说明）
3. 测试：单元（ledger 边界）+ CLI 集成（child_process **spawn 真实运行**）；更新 README 命令说明、F007 doc、BACKLOG

## 设计钉定（D1–D8，architect 自决并实测）

| # | 决策 | 依据 |
|---|---|---|
| D1 | `entries` 必须 `Array.isArray`，否则 TypeError（消息含 `entries`） | `summarize(null/"x"/{}/42)` 不能静默返回垃圾 |
| D2 | entry 必须非 null 对象且非数组（消息含 `entries[<i>]` 索引） | `[null]`/`[42]`/`[["a"]]` 在字段检查前显式失败 |
| D3 | `category` 非空 string（`length > 0`），**不 trim / 不规范化**，键=原始串；纯空白 `" "` 合法 | 数据保真立场（同 F004 no-trim）；`" a "` 与 `"a"` 是两个桶 |
| D4 | `amount` 有限 number（`Number.isFinite`）；`-0` 合法；`NaN/±Infinity/string/null/undefined` → TypeError | 与 F002/F003 校验风格一致 |
| D5 | 聚合：内部 `Map`，按**输入顺序**累加；bucket 初始化 `?? 0`；`total` = 按输入顺序 Σ | 浮点加法不满足结合律 → 钉死累加顺序使结果确定 |
| D6 | `byCategory = Object.fromEntries(sortedMap)`，键序 = 默认 `.sort()`（UTF-16 code-unit 序） | **原型污染安全**（实测：`"__proto__"` 成为 own 键，JSON round-trip 稳定）；naive `acc[cat]=` 会静默丢键（实测 `JSON.stringify` 得 `{}`）——安全面必须钉实现结构 |
| D7 | entry 额外键忽略（只读 `category` / `amount`） | 输入数据向前兼容 |
| D8 | CLI：argv 恰 1 个；stdout = `JSON.stringify(summary, null, 2) + "\n"`（键序=byCategory 排序序）；exit 0/1/2；stderr 错误行统一前缀 `ledger-cli:`（usage 行除外，逐字按消息钉定表——usage 表项无前缀）；数据非法消息复用 summarize 的 TypeError 原文 | 精确可测（spawn 逐字节断言 stdout/exit code） |

**设计假设 fresh 实测**（Node v24.19.0 @ main `95f793a`）：
`Object.fromEntries(Map([['__proto__',5]]))` → own key + `JSON round-trip` 稳定 + `Object.prototype` 未被污染；
naive 对象赋值 `o['__proto__']=5` → `JSON.stringify(o) === "{}"`（变异靶确认）；`0 + (-0) === +0`；
`['b','A','中','1',' a ','a'].sort()` → `[" a ","1","A","a","b","中"]`；`0.1+0.2 → 0.30000000000000004`。

## 消息钉定（逐字，三方对表基准）

```
summarize: entries must be an array, got <typeof entries>
summarize: entries[<i>] must be a non-null object (not array), got <typeof entry>
summarize: entries[<i>].category must be a non-empty string
summarize: entries[<i>].amount must be a finite number
ledger-cli: cannot read file: <err.message>      （exit 1）
ledger-cli: invalid JSON: <err.message>          （exit 1）
ledger-cli: invalid data: <TypeError.message>    （exit 1，复用 summarize 原文）
usage: node scripts/ledger-cli.mjs <file.json>   （exit 2，argv ≠ 1）
```

## 钉定向量表（coder / reviewer / acceptor 三方唯一对表基准）

**单元接受向量（11 条）**：

| # | 输入 | 期望 |
|---|---|---|
| A1 | `summarize([])` | `{ byCategory: {}, total: 0 }` |
| A2 | `[{category:"food",amount:10.5}]` | `{ byCategory:{food:10.5}, total:10.5 }` |
| A3 | `[{category:"b",amount:1},{category:"a",amount:2},{category:"b",amount:3}]` | `Object.keys(byCategory)` 深等于 `["a","b"]`；`{a:2,b:4}`；`total:6` |
| A4 | `[{category:"x",amount:-5},{category:"x",amount:2}]` | `{x:-3}`；total `-3` |
| A5 | `[{category:"a",amount:0.1},{category:"a",amount:0.2}]` | `byCategory.a === 0.30000000000000004`（原生 IEEE-754，不取整） |
| A6 | `[{category:"z",amount:-0}]` | bucket `0+(-0)` → `+0`：`Object.is(byCategory.z, 0)` 且 `Object.is(total, 0)`（R2 注记） |
| A7 | categories `["b","A","中","1"]` amount 各 1 | 键序深等于 `["1","A","b","中"]` |
| A8 | categories `["__proto__","constructor","hasOwnProperty"]` amount 各 1 | 三者均为 own 键；`JSON.parse(JSON.stringify(byCategory))` 键与值 round-trip 稳定；`Object.prototype` 未被污染 |
| A9 | `[{category:"a",amount:1,note:"x"}]` | `{a:1}`（额外键忽略） |
| A10 | categories `[" a ","a"]` amount 各 1 | 两个桶；键序 `[" a ","a"]`（无 trim） |
| A11 | `[{category:"a",amount:1e16},{category:"b",amount:1},{category:"a",amount:-1e16}]` | **输入序累加判别性向量**：`byCategory {a:0,b:1}`；`total:0`（按输入序 `(1e16+1)+(-1e16)=0`；若按排序 bucket 求和会得 `1`） |

**单元拒绝向量（12 组，全部 TypeError 且消息逐字符合上表模板）**：

| # | 输入 | 断言 |
|---|---|---|
| R1 | `summarize(null)` / `({})` / `("x")` / `(42)` | TypeError，消息含 `entries` |
| R2 | `[null]` / `[42]` / `[["a"]]` | TypeError，消息含 `entries[0]` |
| R3 | `[{}]` | TypeError，消息含 `category` |
| R4 | `[{category:"",amount:1}]` | TypeError（空串） |
| R5 | `[{category:1,amount:1}]` | TypeError（非字符串） |
| R6 | `[{category:"a"}]` | TypeError，消息含 `amount` |
| R7 | `[{category:"a",amount:NaN}]` / `Infinity` / `-Infinity` | TypeError（非有限） |
| R8 | `[{category:"a",amount:"1"}]` / `null` / `undefined` | TypeError（非数值） |
| R9 | `[{category:1,amount:1},{category:"a",amount:NaN}]` | 消息引用 index 0（首个非法 entry 优先） |
| R10 | `[{category:"a",amount:1},{category:"b",amount:NaN}]` | 消息引用 index 1：`summarize: entries[1].amount must be a finite number`（`<i>` 非 0 守卫） |
| R11 | `[{category:"a",amount:1},null]` | 消息引用 index 1：`summarize: entries[1] must be a non-null object (not array), got object`（形状门 `<i>` 非 0 守卫） |
| R12 | `[{category:"a",amount:1},{category:"",amount:1}]` | 消息引用 index 1：`summarize: entries[1].category must be a non-empty string`（category 门 `<i>` 非 0 守卫） |

**CLI 集成向量（spawn 真实运行，9 条）**：

| # | 场景 | 期望 |
|---|---|---|
| C1 | 合法文件（2 类目） | exit 0；stdout **逐字节** = `JSON.stringify(expected,null,2)+"\n"`；stderr 空 |
| C2 | `[]` 文件 | exit 0；stdout = `{"byCategory":{},"total":0}` 的 pretty 形式 |
| C3 | 无参数 | exit 2；stderr = usage 单行 |
| C4 | 2 个参数 | exit 2；stderr = usage 单行 |
| C5 | 不存在的文件路径 | exit 1；stderr 匹配 `/^ledger-cli: cannot read file: .+\n$/`（含非空 `<err.message>` 细节） |
| C6 | 传入目录 | exit 1；cannot read（EISDIR 归此类）；stderr 匹配 `/^ledger-cli: cannot read file: .+\n$/`（含真实错误细节） |
| C7 | 非法 JSON 文件 | exit 1；stderr 匹配 `/^ledger-cli: invalid JSON: .+\n$/`（含非空 `<err.message>` 细节） |
| C8 | 合法 JSON 但数据非法（如 entry 缺 amount） | exit 1；stderr 含 `ledger-cli: invalid data:` 且含 summarize 消息 |
| C9 | JSON 合法但非数组（`{}` / `42` / `null`） | exit 1；invalid data（summarize 的 entries 数组门） |

## 测试设计（层级 / 入口 / 环境 / 失败判据 / AC 映射）

| 层级 | 真实入口 | 覆盖 | 环境 |
|---|---|---|---|
| Unit | `npm test`（node:test）→ `test/ledger.test.js` 直接 import `src/ledger.js` | A1–A11 / R1–R12 逐字断言 + M1–M5 mutation + 复审守卫（A11 输入序判别 / R10–R12 索引） | Node v24.19.0，零依赖 |
| 集成（= 本 feature 的真实入口 E2E，无浏览器/服务面，CLI 即用户入口） | `spawnSync(process.execPath, [cliPath, file])`，`cliPath` 用 `import.meta.url` 锚定（不依赖 cwd，承接 F001 P3#4 教训） | C1–C9；临时 JSON 文件 `fs.mkdtempSync(os.tmpdir())`，测试后清理 | 同上 |

- **失败判据**：任何向量不符 / exit code 不符 / stdout 非逐字节一致 / mutation 不转红 → quality_gate 不通过；
  review request 条款（同 F004 回路）：**任何向量不符或边界漏洞 → changes_requested**，修复后以新 HEAD 开新 request 复审。
- **Mutation 计划（全部必须转红后还原复绿）**：
  - M1 去键排序（保持插入序）→ A3/A7/A10 红
  - M2 去 amount 有限门 → R7 红
  - M3 去 entries 数组门 → R1 红
  - M4 破坏 `sum`（F001 回归探针）→ 3 fail
  - M5 **污染变异**：`Map+Object.fromEntries` 改 naive `acc[cat]=...` → A8 红（已实测 naive 丢 `"__proto__"` 键）
  - M6 CLI 退出码/流变异（usage exit 2→1，或 stderr→stdout）→ C3/C4 红
  - M7 索引硬编码（`${i}` → `0`）→ R10–R12 红（复审补丁守卫证）
  - M8 `total` 改按排序 bucket 求和（去 `total += amount`）→ A11 红（复审补丁守卫证）
  - M13 删 CLI 两处 `${error.message}` → C5–C7 红（复审补丁守卫证）
- **AC 覆盖映射**：AC-2/3/4/5 → unit 向量 + M1–M3/M5；AC-5 额外 → M5 守卫证；AC-6/7 → C1–C9 + M6；
  AC-8 → README 内容 + 示例实跑；AC-9 → git diff 边界；AC-10 → 三命令。

## AC

- [x] AC-1: 本 doc + `docs/plans/F007-ledger-summary-plan.md` + BACKLOG F007 行在分支上
- [x] AC-2: `src/ledger.js` 导出 `summarize`，接受向量 A1–A11 逐字通过
- [x] AC-3: 拒绝向量 R1–R12 全部 TypeError 且消息逐字符合钉定模板（含参数名与索引）
- [x] AC-4: `byCategory` 键序 = UTF-16 默认排序；`total` 与 bucket 按输入序累加（A3/A5/A11 断言）
- [x] AC-5: 原型污染安全：A8 通过 + M5（naive 累加变异）转红守卫证
- [x] AC-6: CLI 成功路径：exit 0 + stdout 逐字节 = pretty JSON（含 total）+ stderr 空（C1/C2）
- [x] AC-7: CLI 退出码契约 0/1/2 全覆盖（C3–C9，真实 spawn）
- [x] AC-8: README 更新（ledger 模块段 + CLI 命令说明），示例实测一致
- [x] AC-9: diff 边界：恰 8 文件（src/ledger.js、scripts/ledger-cli.mjs、test/ledger.test.js、test/ledger-cli.test.js、README.md、本 doc、plan doc、BACKLOG.md）；治理文件 / package.json / 既有 src 零改动；零依赖
- [x] AC-10: `npm test`（72 既有全回归 + 新增全绿）/ `npm run check`（新 .mjs 自动纳入，14 文件）/ `npm run build` 全 exit=0

## AC-E2E（真实入口）

- CLI 集成 C1–C9 即真实入口验证：spawn 真实 node 进程跑 `scripts/ledger-cli.mjs`，读真实临时 JSON 文件，
  断言真实 stdout/exit code；quality_gate 与 acceptance 均以 spawn 结果为证据，不以"读过代码"替代。

## Phase 摘要（详见 plan doc）

P1 lib（RED→GREEN→M1–M5）→ P2 CLI + spawn 集成（M6）→ P3 README + truth docs。单 PR，按 phase 分 commit。

## Risks

- R1 聚合层**不做**十进制取整/舍入（同 F003 R1 立场）；浮点输出原样（0.1+0.2 钉死原生值）；金融级十进制精确聚合另立 feature。
- R2 `-0` 在聚合中塌缩为 `+0`（`0+(-0)`），与解析层原生 `-0` 语义（F003 R4）不同——聚合语义，doc 注记即可。
- R3 排序为 UTF-16 code-unit 默认序（跨环境确定）；locale collation 排序范围外。
- R4 category 作为键的污染面已由 D6 实现结构封死；超大文件无流式读取（范围内不做）。
- R5 遗留 R3（AGENTS.md/yaml 双源校验，F001 起）本 feature 不触发。
- R6 溢出边界：amount 累加溢出（如 `1e308+1e308 → Infinity`）时 summarize 返回 `total: Infinity`，CLI exit 0 但 stdout JSON 序列化为 `null`——本 feature 不做溢出防护（范围外）；如需防溢出属设计决策另立 feature（参照 F006 hotfix 先例）。
- R7 整数样 category 的键序语义边界：`byCategory` 为普通 JS 对象，整数样字符串键（如 `"2"`/`"10"`）受 JS 对象自有键枚举规则影响，实测键序 `["2","10","a"]`（非 UTF-16 的 `["10","2","a"]`）；实现按 D6 钉定机制正确且全部钉定向量通过，此处仅注记 JS 语义边界（A7 单一整数样键未暴露该差异）。
