---
feature_ids: [F015]
related_features: [F007, F008, F012]
topics: [utility, ledger, filter, options-validation]
doc_kind: spec
status: done
---

# F015: 账目过滤 filterLedger（acceptance rework 复测场景）

> **原始诉求（operator seq 356，逐字要点）**：新增 `src/ledger-filter.js` 的
> `filterLedger(entries, options = {})`——按条件过滤账目条目（与 `summarize` 同一输入形状
> `[{category, amount}]`），返回**保序的新数组**（不修改输入）。options：
> - `category`（string，精确匹配、不 trim）→ 只保留该分类；
> - `min`（number，含边界）→ 只保留 `amount >= min`；
> - `max`（number，含边界）→ 只保留 `amount <= max`；
> - 多条件 AND 组合；无 options / `{}` → 返回全部条目的浅拷贝；
> - 校验：entries 非法 → 与 `summarize` 一致（TypeError）；options 非法（非对象、未知 key、
>   category 非 string、min/max 非有限 number、min > max）→ TypeError / RangeError
>   （**消息逐字钉定归本 doc**）。
>
> **场景提示（operator seq 356）**：acceptance 阶段 operator 可能按具体可验证理由退回一次
> ——按 F008 先例如实处理 acceptance_gate 退回 / 修复 / 重验，不改写证据、不为凑场景
> 制造失败。全流程 kickoff → design_gate → impl → quality → review → merge →
> acceptance → completion。

## Why

金融工具面已有「解析（parseMoney / parsePercent）→ 聚合（summarize）→ 展示
（formatMoney / formatPercent / renderLedgerReport）→ 导入（parseLedgerCsv）→ 换算
（convertCurrency）」，缺一个**筛选原语**：调用方在聚合 / 渲染前常需按分类与金额区间
取子集。filterLedger 补上该缺口，并复用 summarize 的 entries 校验语义（不重写），
与 F007 构成「过滤 → 聚合」组合面。

## What

`src/ledger-filter.js` 导出 `filterLedger(entries, options = {})`。纯函数、零依赖、
无 CLI 面（F002 / F003 / F008 / F011 先例，npm test 即真实入口）。

## 契约钉定（D1–D9，全部 fresh 实测钉定 @ Node v24.19.0 / main e48d5d07）

- **D1 签名与返回**：`filterLedger(entries, options = {})` → **新数组**；**保序**
  （与输入同序，不得 re-sort）；**浅拷贝**（命中的 entry 为同一对象引用）；**不修改输入**
  （任何向量调用前后输入 deep 快照不变）。
- **D2 entries 校验委托（复用不重写）**：入口先调 `summarize(entries)`，校验语义与
  错误消息**逐字继承**（`summarize:` 前缀，不包装、不 re-prefix；含 1-based 索引
  `entries[${i}]` 与首错即抛），聚合结果丢弃。F012 D2 先例（委托 summarize 逐字继承）。
- **D3 options 对象门**：`options === null || typeof options !== 'object'` → TypeError
  MT1（`got` 取 `null` 或 `typeof`；F012 MT1 同型）。**数组按 F008 先例合法**
  （typeof 'object'）：`[]` 键集为空 → 全量拷贝（A18）；非空数组的索引键
  （`"0"`…）走 D4 未知键门（R3）。
- **D4 未知键门（RangeError）**：允许键集合 = `{category, min, max}`。
  `Object.keys(options)` 中不在集合内的键 → RangeError MT2，**按 Object.keys
  插入序列出全部**未知键（`JSON.stringify` 包裹、`, ` 连接）。数组 options 的索引键
  是字符串（`[1]` → `"0"`，fresh 实测）。**symbol 键不在 Object.keys 枚举内 →
  静默忽略**（JS 语义；行为 = 同无该键，Risks R2 + 补充守卫钉定）。整数样键按 JS
  对象枚举规则升序前置（`{"2":1, foo:1}` → `["2","foo"]`，fresh 实测；R7 钉定）。
- **D5 category 值门与匹配语义**：`options.category !== undefined` 时必须
  `typeof === 'string'` → 否则 TypeError MT3（非 string 含数值 / null / boolean，
  T13/T14/T32）。**不 trim**、与 entry.category **精确 `===` 匹配**。**空串 `""` 合法 = 空查询**（无 entry 可匹配，恒返回 `[]`，A12 钉定）
  ——查询谓词非数据创建，与 entry 侧「category 非空」规则不同面（防 review 误判声明：
  不得以「边界漏洞」退回本钉定项；如需收紧属契约变更另立微 feature）。纯空白类目
  （如 `"  "`）在 summarize 合法（fresh 实测），因此可被精确匹配命中（A15 钉定）。
- **D6 min/max 值门**：`options.min !== undefined`（max 同）时必须为**有限 number**
  （`typeof === 'number' && Number.isFinite`）→ 否则 TypeError MT4 / MT5
  （非 number 类型含 `null` / boolean、NaN、±Infinity 同消息拒绝；T15–T18 / T29–T36）。
  比较含边界：`amount >= min`、
  `amount <= max`（原生 IEEE 比较；NaN amount 不可能——summarize 门在前）。
- **D7 校验顺序（7 步，钉定）**：
  ① `summarize(entries)`（entries 门，委托逐字）→ ② options 对象门 → ③ 未知键门 →
  ④ category 门 → ⑤ min 门 → ⑥ max 门 → ⑦ min > max 门。
  顺序守卫向量：T19（entries 先于 options ⑤）、T20（category 先于 min/max）、
  T21（min 先于 max）、**T24 / T25 / T26**（① entries 先于 ②③④ 各门）、**T27**（⑤ min
  先于 ⑦）、**T28**（⑥ max 先于 ⑦）、R6（未知键先于 category 值门）、R7（整数样键枚举序）。
- **D8 过滤语义**：三条件 AND；条件缺省（`undefined`）即跳过该条件 →
  无 options / `{}` / `undefined` / `[]` / 显式 undefined 值键（`{category:undefined}`、
  `{min:undefined}`、`{max:undefined}`，A19–A22；混合如 `{min:undefined,max:2}` → A22）
  → 全量浅拷贝。`min === max` 合法
  （单值区间，A8）；`-0` 边界按 IEEE（`0 >= -0` / `-0 >= -0` 均 true，A14 钉定）。
- **D9 min > max 门**：④⑤⑥ 后判 `options.min > options.max` → RangeError MT6
  （`got` 为 `String()` 形态：小数 / 负数逐字，fresh 实测 `String(-0.5) === "-0.5"`）。

## 消息钉定表（自产 MT1–MT6 + 委托 MT-D）

| ID | 触发 | 类型 | 消息（逐字模板） |
|----|------|------|------------------|
| MT1 | options 为 null / 非 object | TypeError | `` filterLedger: options must be an object (if provided), got ${options === null ? 'null' : typeof options} `` |
| MT2 | options 含未知键 | RangeError | `` filterLedger: unknown option key(s): ${unknowns.map((k) => JSON.stringify(k)).join(', ')} `` |
| MT3 | options.category 已定义但非 string | TypeError | `filterLedger: options.category must be a string` |
| MT4 | options.min 已定义但非有限 number | TypeError | `filterLedger: options.min must be a finite number` |
| MT5 | options.max 已定义但非有限 number | TypeError | `filterLedger: options.max must be a finite number` |
| MT6 | options.min > options.max | RangeError | `` filterLedger: options.min must be <= options.max, got min=${String(options.min)}, max=${String(options.max)} `` |
| MT-D | entries 非法 | TypeError | **summarize 逐字继承**（下表，前缀保持 `summarize:`，不包装） |

委托消息表（fresh 实测 @ main e48d5d07，`src/ledger.js` 逐字）：

| ID | 触发 | 消息（逐字） |
|----|------|--------------|
| MT-D1 | entries 非数组 | `` summarize: entries must be an array, got ${typeof entries} ``（**实测 `null` → `got object`**，typeof 粗粒度真相） |
| MT-D2 | entries[i] 非 object / null / 数组 | `` summarize: entries[${i}] must be a non-null object (not array), got ${typeof entry} ``（实测 null / 数组 → `got object`） |
| MT-D3 | entries[i].category 空串 / 非 string | `summarize: entries[${i}].category must be a non-empty string` |
| MT-D4 | entries[i].amount 非有限 number | `summarize: entries[${i}].amount must be a finite number` |

## 向量表（65 = 接受 A1–A22 / TypeError T1–T36 / RangeError R1–R7；四处一致要求）

> 夹具记号：`E1 = [{category:"b",amount:1},{category:"a",amount:2},{category:"b",amount:3}]`
> （**非排序序**，判别 re-sort 变异）；其余夹具在各向量内注明。

### 接受向量 A1–A22

| ID | 输入 | 期望 |
|----|------|------|
| A1 | `filterLedger(E1)` | `[E1[0], E1[1], E1[2]]`：**新数组**（`result !== entries`）、同序、同引用（`result[0]===E1[0]` 等） |
| A2 | `filterLedger(E1, {})` | deepEqual E1，且 `result !== entries` |
| A3 | `filterLedger(E1, undefined)` | deepEqual E1（显式 undefined → 默认 `{}`，F008 A19 先例） |
| A4 | `filterLedger(E1, {category:"b"})` | `[E1[0], E1[2]]`（**保序不排序**：`b,a,b` 过滤后仍 `b,b` 输入序） |
| A5 | entries `[{category:" a ",amount:1},{category:"a",amount:2}]`；`{category:" a "}` → `[X[0]]`；`{category:"a"}` → `[X[1]]` | 精确匹配、不 trim |
| A6 | amounts `[1,2,3]`（类目 c1..c3）；`{min:2}` | `[c2, c3]`（min 含边界） |
| A7 | 同上夹具；`{max:2}` | `[c1, c2]`（max 含边界） |
| A8 | `{min:2,max:2}` | 恰 `[amount 2]`（双端含边界 + AND） |
| A9 | `filterLedger(E1, {category:"b",min:2,max:5})` | `[E1[2]]`（三条件 AND） |
| A10 | `filterLedger(E1, {category:"zzz"})` | `[]` |
| A11 | `filterLedger([], {min:0})` | `[]`（空输入 + 过滤条件） |
| A12 | `[{category:"a",amount:1}]`；`{category:""}` | `[]`（**空串 = 空查询**，D5 钉定；输入不变） |
| A13 | amounts `[-10,-3,0]`；`{min:-5,max:-1}` | `[amount -3]`（负数区间） |
| A14 | ① `[{category:"a",amount:-0},{category:"b",amount:0}]`；`{min:-0}` → 两条全保留（IEEE：`0>=-0`、`-0>=-0`）；② `[{category:"a",amount:-0},{category:"b",amount:0},{category:"c",amount:5}]`；`{max:0}` → `[a,b]`（`max:0` 含边界 + truthy 门判别锚点） |
| A15 | `[{category:"  ",amount:1},{category:"a",amount:2}]`；`{category:"  "}` | `[X[0]]`（纯空白类目 summarize 合法 + 不 trim 双钉定） |
| A16 | `[{category:"x",amount:-4,extra:true},{category:"y",amount:9}]`；`{min:-5,max:0}` | `[X[0]]`（entry 额外键被谓词忽略） |
| A17 | `filterLedger(E1, {category:"b",min:2})` 调用后 | E1 deep 快照不变、length 3（输入不被修改专项） |
| A18 | `filterLedger(E1, [])` | deepEqual E1（**数组 options 合法**，键集空 → 全量，F008 先例） |
| A19 | `filterLedger(E1, {category:undefined})` | deepEqual E1 且 `result !== entries`（**显式 undefined 值键 = 缺省**，D5/D8 gate+filter 两侧） |
| A20 | `filterLedger(E1, {min:undefined})` | deepEqual E1 且 `result !== entries`（D6/D8 两侧） |
| A21 | `filterLedger(E1, {max:undefined})` | deepEqual E1 且 `result !== entries`（D6/D8 两侧） |
| A22 | amounts `[1,2,3]`（AMOUNTS）；`{min:undefined, max:2}` | `[c1, c2]`（混合：undefined 条件跳过，max:2 生效） |

### TypeError 向量 T1–T36（entries = summarize 委托逐字；options = 自产 MT 逐字）

| ID | 输入 | 期望（类型 + 消息逐字） |
|----|------|--------------------------|
| T1 | `filterLedger(42)` | TypeError `summarize: entries must be an array, got number` |
| T2 | `filterLedger(null)` | TypeError `summarize: entries must be an array, got object`（typeof null = object） |
| T3 | `[{category:"a",amount:1}, null]` | TypeError `summarize: entries[1] must be a non-null object (not array), got object`（**index>0 守卫**） |
| T4 | `[{category:"a",amount:1},{category:"b",amount:2},[1]]` | TypeError `summarize: entries[2] must be a non-null object (not array), got object` |
| T5 | `[{category:"",amount:1}]` | TypeError `summarize: entries[0].category must be a non-empty string` |
| T6 | `[{category:"a",amount:1},{category:"b",amount:NaN}]` | TypeError `summarize: entries[1].amount must be a finite number`（**index>0 守卫**） |
| T7 | `[{category:"a",amount:Infinity}]` | TypeError `summarize: entries[0].amount must be a finite number` |
| T8 | 合法 entries + `options=null` | TypeError `filterLedger: options must be an object (if provided), got null` |
| T9 | `options=42` | TypeError MT1 `got number` |
| T10 | `options="x"` | TypeError MT1 `got string` |
| T11 | `options=()=>{}` | TypeError MT1 `got function` |
| T12 | `options=true` | TypeError MT1 `got boolean` |
| T13 | `{category:5}` | TypeError `filterLedger: options.category must be a string` |
| T14 | `{category:null}` | TypeError 同 MT3 逐字 |
| T15 | `{min:"5"}` | TypeError `filterLedger: options.min must be a finite number` |
| T16 | `{min:NaN}` | TypeError 同 MT4 逐字 |
| T17 | `{min:Infinity}` | TypeError 同 MT4 逐字 |
| T18 | `{max:NaN}` | TypeError `filterLedger: options.max must be a finite number` |
| T19 | `filterLedger(42, {min:"x"})` | TypeError **summarize** 消息（D7 ①：entries 先于 options） |
| T20 | `{category:5, min:"x", max:NaN}` | TypeError **MT3**（D7 ④：category 先于 min/max） |
| T21 | `{min:"x", max:NaN}` | TypeError **MT4**（D7 ⑤：min 先于 max） |
| T22 | `filterLedger()`（无参，got undefined） | TypeError `summarize: entries must be an array, got undefined`（D2 输入类守卫） |
| T23 | `filterLedger("x")`（got string） | TypeError `summarize: entries must be an array, got string`（D2 输入类守卫） |
| T24 | `filterLedger(42, null)` | TypeError **summarize** `got number`（D7 ①：entries 先于 ② options 门） |
| T25 | `filterLedger(42, {foo:1})` | TypeError **summarize** `got number`（D7 ①：entries 先于 ③ 未知键门） |
| T26 | `filterLedger(42, {category:5})` | TypeError **summarize** `got number`（D7 ①：entries 先于 ④ category 门） |
| T27 | `{min:Infinity, max:1}` | TypeError **MT4**（D7 ⑤：min 门先于 ⑦ min>max 门） |
| T28 | `{min:5, max:-Infinity}` | TypeError **MT5**（D7 ⑥：max 门先于 ⑦；兼 max −Infinity 有限门） |
| T29 | `{min:-Infinity}` | TypeError MT4（min 有限门：−Infinity） |
| T30 | `{max:Infinity}` | TypeError MT5（max 有限门：+Infinity） |
| T31 | `{max:-Infinity}` | TypeError MT5（max 有限门：−Infinity） |
| T32 | `{category:true}` | TypeError MT3（category 类型门：boolean） |
| T33 | `{min:null}` | TypeError MT4（min 类型门：null 不静默跳过） |
| T34 | `{min:true}` | TypeError MT4（min 类型门：boolean） |
| T35 | `{max:null}` | TypeError MT5（max 类型门：null 不静默跳过） |
| T36 | `{max:true}` | TypeError MT5（max 类型门：boolean） |

### RangeError 向量 R1–R7

| ID | 输入 | 期望（消息逐字） |
|----|------|------------------|
| R1 | `{foo:1}` | `filterLedger: unknown option key(s): "foo"` |
| R2 | `{z:1, a:2, min:3}` | `filterLedger: unknown option key(s): "z", "a"`（**Object.keys 插入序**，合法键 `min` 不列出） |
| R3 | `filterLedger(合法 entries, [1])` | `filterLedger: unknown option key(s): "0"`（数组索引键为字符串） |
| R4 | `{min:3,max:1}` | `filterLedger: options.min must be <= options.max, got min=3, max=1` |
| R5 | `{min:0.5,max:-0.5}` | `filterLedger: options.min must be <= options.max, got min=0.5, max=-0.5` |
| R6 | `{foo:1, category:5}` | RangeError **MT2**（D7 ③：未知键门先于 category 值门） |
| R7 | `{"2":1, foo:1}` | `filterLedger: unknown option key(s): "2", "foo"`（**整数样键 JS 枚举升序前置**，fresh 实测 Object.keys 序） |

## Mutation 计划 M1–M26（全部必须独立转红后还原复绿）

| M | 变异 | 预期转红（以实测为准，如实记录） |
|---|------|----------------------------------|
| M1 | category 比较 filter 侧 `.trim()` 化（`e.category === options.category.trim()`） | A5（a 断言）/ A15（实测；A5b 幂等不红，如实注记） |
| M2 | min `>=` → `>` | A6 / A8 / A14（min 断言；实测；A9/A13 区间内仍真不红，如实注记） |
| M3 | max `<=` → `<` | A7 / A8 / A14 / A22（max 断言；**实测 fail 4**，三方一致；A9/A13 区间内仍真不红，如实注记） |
| M4 | AND → OR | A8 / A9（实测；A4/A10 单条件 OR≡AND 不红，如实注记） |
| M5 | 返回原数组引用（`return entries`） | A1 / A2 / A3 等引用断言向量（**实测 fail 19**——npm test 组级，coder / reviewer / acceptor 三方独立一致） |
| M6 | 输出 re-sort（`slice().sort()`） | A1 / A2 / A18（判别形态 = 带比较器 re-sort，**实测 fail 8** 三方一致；A4 过滤结果 b,b 双同键 stable sort 不变序，由 A1 判别；**裸 `.sort()`（无比较器）在对象上 String 全等 → stable no-op，实测 fail 0 不转红**（M6b 注记），补充守卫不计数） |
| M7 | 删未知键门 | R1 / R2 / R3 / R6 / R7 |
| M8 | 删 min>max 门 | R4 / R5 |
| M9 | 删 entries 委托（去 summarize 调用，无校验直过滤） | T1–T7 + T19 / T22–T26 + 委托逐字一致测试全红（**实测 fail 14**，三方一致） |
| M10 | options 默认参数删除（`options = {}` → `options`） | A1 / A3（undefined 直接崩，非 MT 逐字） |
| M11 | 删 options 对象门 | T8–T12（实测：null 走 Object.keys 崩非 MT1；number/function/boolean Object.keys 返回空 → 静默全量拷贝非 MT1；string 键集非空 → 未知键 RangeError 非 MT1） |
| M12 | 条件门 `!== undefined` → truthy（`if (options.min)`） | A12 / A14 / A16（filter 侧口径**实测 fail 3**，三方一致：`category:""` 与 `max:0` 为 falsy → 条件被跳过 → 全量泄漏；`min:-0` 跳过与 IEEE 结果恰同不判别，由 max:0 断言判别；acceptance 全门 truthy 口径 8 fail 亦全红——变异形式差异如实注记） |
| M13 | 交换门序（未知键门移到 category 门之后） | R6（实测恰 R6 抓红：MT3 抢先非 MT2；R7 无值门交互不红，如实注记） |
| M14 | 破坏 F001 sum（`src/index.js` `a+b→a-b` 历史形态，回归探针） | F001 既有（3 fail） |

> **实测注记（completion truth sync；F008 M8 / F013 M1–M2 先例）**：「预期转红」列为设计时点准绳，实测以本注记为准——M1 2 / M2 4 / M3 4（含 A22）/ M4 4 / M5 19 / M6 8（M6b 裸 sort fail 0 no-op）/ M7 6 / M8 3 / M9 14 / M10 2 / M11 6 / M12 3（filter 侧）/ M13 恰 R6 / M14 3，coder quality_gate / reviewer verdict / acceptor acceptance 三方独立一致；M15–M26 实测（M15 3 / M16 1 / M17 2 / M18 3 / M19 3 / M20–M21 各 1 / M22 1 / M23 1 / M24 1 / M25·M25a·M25b 各 4 / M26 1）见 gate 记录。acceptance 独立复现 26/26 全红（M4/M12/M22/M24 采用更宽形态：14/8/5/3，均全红，变异形式差异如实记录，F012 M6 9-vs-8 先例）；差异均不占 65 向量计数。
| M15 | ① entries 门（`summarize(entries)`）移到 ④ category 门之后 | T24 / T25 / T26（实测：各落 ②/③/④ 门消息非 summarize） |
| M16 | ⑥↔⑦ 交换（min>max 门移到 max 门之前） | T28（实测恰 T28：MT6 非 MT5） |
| M17 | ⑤↔⑦ 交换（min>max 门移到 min 门之前） | T27 / T28（实测：T27 必红；T28 因 min>max 先触发亦红） |
| M18 | min 有限门 `!Number.isFinite` → `Number.isNaN`（放行 ±Infinity） | T17 / T27 / T29（实测） |
| M19 | max 有限门 `!Number.isFinite` → `Number.isNaN`（放行 ±Infinity） | T28 / T30 / T31（实测） |
| M20 | category 门放行 boolean | T32（实测恰 T32） |
| M21 | min 门 `min !== undefined` → `min != null`（放行 null） | T33（实测恰 T33） |
| M22 | min 门放行 boolean（finiteness 仅对 number 生效） | T34（实测恰 T34） |
| M23 | max 门 `max !== undefined` → `max != null`（放行 null） | T35（实测恰 T35） |
| M24 | max 门放行 boolean（finiteness 仅对 number 生效） | T36（实测恰 T36） |
| M25 | 6 处 `!== undefined` → `'key' in options`（D5/D6/D8 显式 undefined 值键） | A19 / A20 / A21 / A22（实测；仅门侧 3 处 / 仅过滤侧 3 处各单独亦恰 A19–A22 全红） |
| M26 | entries 默认参数（`entries = []`） | T22（实测恰 T22） |

补充守卫（不计数，doc 声明参照 F012 先例）：symbol 键 options
`{[Symbol("x")]: 1, min: 2}` 行为 = `{min: 2}`（Object.keys 不枚举 symbol → 全量过滤，
Risks R2）；各接受向量内嵌输入不变断言。

## 测试设计

- **层级与真实入口**：单元向量逐字（`test/ledger-filter.test.js`，node:test）+
  count-lock 测试（断言 22+36+7=65）。纯函数无 CLI / 前端面（F002 / F003 / F008 / F011
  先例）→ **真实入口 = npm test**（真实 node 进程跑真实模块 import）。
- **README 验证**：`src/ledger-filter.js` 模块段示例（≥4 条）以 node 直跑逐字比对。
- **失败判据（= review 回路条款）**：任何向量 / 类型 / 消息 / 边界不符，或 M1–M26 任一
  不转红，或计数四处（doc 声明 / doc 表 / test count-lock / quality_gate）不一致 →
  **changes_requested**。
- **AC 覆盖映射**：AC-2←A 组；AC-3←T/R 组；AC-4←T19/T20/T21/T24/T25/T26/T27/T28/R6/R7+
  M13/M15/M16/M17；AC-5←T2/T22/T23/T3/T4/T6+ 委托一致性 + M9/M26；AC-6←A1/A2/A3/A4/A17/A18+
  M5/M6；AC-7←A6–A14/A22+M2/M3/M4/M12；AC-8←T8–T18/T29–T36/R1–R5+ A19–A21 +
  M7/M8/M10/M11/M18–M25；AC-9←count-lock+三命令；AC-10←README+diff 边界。

## 验收标准（AC×10）

- [x] **AC-1** `docs/features/F015-ledger-filter.md` + BACKLOG F015 行随分支（status /
      勾选 / BACKLOG done 留 completion 真相同步）。
- [x] **AC-2** 接受向量 A1–A22 逐字断言（含拷贝语义 / 保序 / 引用 / 输入不变 / -0 /
      空串查询 / 数组 options / 显式 undefined 值键）。
- [x] **AC-3** 拒绝向量 T1–T36 + R1–R7 逐项类型 + 消息逐字（entries 委托 = `summarize:`
      前缀逐字；自产 = `filterLedger:` 前缀逐字）。
- [x] **AC-4** D7 七步校验顺序钉定 + 顺序守卫向量（T19 / T20 / T21 / T24 / T25 / T26 /
      T27 / T28 / R6 / R7）+ M13 / M15 / M16 / M17 转红。
- [x] **AC-5** entries 委托逐字继承含 index>0（T3 / T4 / T6）——F007 M7 教训前置钉定，
      M9 转红。
- [x] **AC-6** 拷贝语义：新数组 + 同引用 + 保序 + 输入不变（A1 / A2 / A3 / A4 / A17 /
      A18 + M5 / M6 转红）。
- [x] **AC-7** AND 组合 + 双端含边界 + 负数 / -0 区间（A6–A14 + M2 / M3 / M4 / M12 转红）。
- [x] **AC-8** options 门族：对象门 / 未知键 / category / min / max / min>max
      （T8–T18 / T29–T36 / R1–R5 + A19–A22 + M7 / M8 / M10 / M11 / M18–M25 转红）。
- [x] **AC-9** `npm test` exit=0 全绿含 F001–F014 全回归 + count-lock 65=22/36/7 四处一致；
      `npm run check` / `npm run build` exit=0。
- [x] **AC-10** README `src/ledger-filter.js` 模块段 + 示例（≥4）node 直跑逐字一致；
      `origin/main...HEAD` 恰 5 文件（BACKLOG / README / 本 doc / src/ledger-filter.js /
      test/ledger-filter.test.js）；零依赖；治理面零改动；`git diff --check` 干净。

## 验收记录（rework）

- **退回（第 1 次）**：operator seq 384 将 F015 首轮 acceptance 退回——退回理由：README 链接的使用入口
  `docs/guides/percent-and-money.md` 未同步 `filterLedger`（guide 仅覆盖 `formatPercent` /
  `parseMoney` / `formatMoney`），入口不完整/失真；`acceptance_gate` 重录为 `changes_requested`
  （seq 386，取代 seq 382 对验收状态的声明；seq 383 `completion_gate` 一并作废待重录）。
- **修复（本 PR）**：`docs/guides/percent-and-money.md` 新增 `filterLedger(entries, options = {}) — 账目过滤`
  小节（用法示例逐条 node 直跑核验 + 抛错规则 MT1–MT6 / 委托 MT-D + 校验顺序 D7 + 边界注记 + 链接本 doc）+
  本验收记录；零代码改动（`src/` / `test/` / 计数 65 = 22/36/7 / `status: done` / BACKLOG done 行零触碰）。
- **重验**：由 acceptor 在隔离环境独立重验后，以 thread `acceptance_gate` / `completion_gate`
  重录记录为准（本 doc 不预写重验结论）。

## Risks

- **R1 空串 category 查询合法（钉定声明）**：vacuous query 恒 `[]`（A12 + D5）。
  与 entry 侧「category 非空」不同面：过滤值是查询谓词，不是数据创建。
  **防 review 误判：不得以「边界漏洞」退回本钉定项**；如需收紧属契约变更另立微 feature。
- **R2 symbol 键 options 静默忽略**：`Object.keys` 不枚举 symbol 键（JS 语义）→
  行为等同无该键；以补充守卫测试钉定（不占向量计数）。
- **R3 未知键列表的枚举序**：字符串键按插入序、整数样键按 JS 规范升序前置
  （R7 已钉定 `"2","foo"` 序）；确定性成立但顺序非直觉，已如实声明。
- **R4 委托成本**：入口多一次 O(n) summarize 聚合遍历（结果丢弃）——纯函数库可忽略；
  换来 entries 校验语义与消息的**永久逐字继承**（summarize 演进自动跟随）。
- **R5 既有遗留**：AGENTS.md / yaml commands 双源无自动一致性校验（F001 起遗留 R3）
  ——本 feature 不触发。

## 范围外（显式声明）

无 CLI / 文件 IO；无正则 / 通配 / 前缀 category 匹配（仅精确 `===`）；不深拷贝
entry（浅拷贝）；不排序 / 分页 / limit / offset；不输出统计（聚合归 summarize）；
无 i18n collation（UTF-16 原生序不属于本函数语义面——本函数不排序）；不支持自定义
谓词函数（仅钉定三条件 AND）；`category` 空串不拒绝（D5 / R1）。

## 修订注记（errata）

- **errata 1（对表发现，coder seq 361；architect 裁决采纳方案 a 并落盘）**：A14 原字面
  输入 `[{c:"a",...},...]` 误用字段名 `c`（无 `category` 字段）——按 D2（entries 校验
  委托 `summarize` 逐字继承）该输入在进入过滤前即被 entries 门拒绝（fresh 实测：
  `TypeError: summarize: entries[0].category must be a non-empty string`），与 A14
  接受向量期望不可兼容。**处置：仅修正字段名 `c` → `category`**（① ② 两处输入共 3 个
  entry 对象），**语义与期望零变化、计数保持 46 = 18/21/7（历史口径；复审修订 1 后现计数
  65 = 22/36/7）、M2 / M3 / M12 红名单不变**
  （fresh 复核：M2 经 A14 ① `-0 > -0 === false` 判别转红；M3 经 `-0<0` / `0<0` 转红；
  M12 经 ② `max:0` falsy 锚点转红——`min:-0` 与 IEEE 结果恰同不判别，doc M12 行原注记
  仍成立）。同轮顺手修正 D8 交叉引用笔误：`min === max` 单值区间向量实为 **A8**
  （`{min:2,max:2}`），非 A13（负数区间 `{min:-5,max:-1}`）。
- **复审修订 1（review 回路：reviewer changes_requested @ `782f38c`，5×P2 守卫缺口）**：
  首轮实现行为正确，但 5 处钉定契约边界零判别守卫（① entries 门序；⑤⑥⑦ 门序；D6
  有限性边界/类型类；D5–D8 显式 undefined 值键；D2 entries 输入类）。**处置：仅补向量 +
  test + 计数 + 守卫变异** —— A19–A22（显式 undefined 值键全量拷贝，含混合 A22）；
  T22/T23（entries 输入类）；T24–T26（① 先于 ②③④）；T27/T28（⑤⑥ 先于 ⑦）；
  T29–T36（有限性/类型类）；M15–M26 守卫变异全部独立转红；`src/ledger-filter.js` 仅头注释
  计数 46→65（**零逻辑改动**，行为面与已审 `782f38c` 连续）。计数 **46 → 65 = 22/36/7**
  （A 22 / T 36 / R 7），四处一致；旧 verdict @ `782f38c` 不可变，复审以新 HEAD 开新
  review request。

## 流程与下一棒

- **Lane**：标准 feature（非 hotfix、非 mechanical）。
- **design_gate**：本 doc 即设计真相；无待 operator 拍板项（operator seq 356 已给方向与
  校验清单，消息逐字钉定归本 doc）。
- **下一棒**：coder-agent——worktree `/home/ming/agent/SuperFinaceTeam-f015`
  @ 本 revision，TDD 必须（先 RED 后 GREEN），M1–M26 全部转红留证，计数四处一致
  **65 = 22/36/7**（kickoff / design_gate 时为 46 = 18/21/7；复审修订 1 后为 65）；
  quality_gate → 非作者 review（reviewer-agent，exact HEAD）→
  coder 为 merge owner routine merge → acceptor acceptance（**acceptance 复测场景：
  可能退回一次，按 F008 先例如实处理**）→ completion。
