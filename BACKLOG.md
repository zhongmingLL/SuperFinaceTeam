---
title: SuperFinaceTeam backlog
doc_kind: note
---

# Backlog

> Project-local feature index. Fxxx numbers belong to this project only; keep done rows and update status.

| ID | Name | Status | Owner | Link |
|----|------|--------|-------|------|
| F001 | 项目骨架初始化（README / package.json / test / check / build） | done | architect | docs/features/F001-project-skeleton.md |
| F002 | 百分比格式化工具 formatPercent | done | architect | docs/features/F002-percent-format.md |
| F003 | 金额字符串解析 parseMoney | done | architect | docs/features/F003-money-parse.md |
| F004 | CSV 行解析 parseCsvLine | done | architect | docs/features/F004-csv-parse.md |
| F005 | 百分比/金额工具使用文档（docs fast lane） | done | architect | docs/features/F005-percent-money-guide.md |
| F006 | fix/hotfix: formatPercent 超大数 → RangeError 守卫 | done | architect | docs/features/F006-hotfix-percent-range-guard.md |
| F007 | 财务汇总 CLI（summarize + ledger-cli 脚本，plan doc 场景） | done | architect | docs/features/F007-ledger-summary.md |
| F008 | 金额格式化 formatMoney（acceptance rework 场景） | done | architect | docs/features/F008-money-format.md |
| F009 | package.json scripts 键序规范化（mechanical fast lane） | done | architect | docs/features/F009-scripts-keyorder.md |
| F010 | 财务账目 CSV 导入 parseLedgerCsv + summarizeLedgerCsv（F130 回传验证场景） | done | architect | docs/features/F010-ledger-csv-import.md |
| F011 | 百分比解析 parsePercent（与 F002 formatPercent 互逆；严格 review 回路场景） | done | architect | docs/features/F011-percent-parse.md |
| F012 | 账目报表渲染 renderLedgerReport + ledger-report CLI（F129 长 turn 场景） | done | architect | docs/features/F012-ledger-report.md |
| F013 | fix/hotfix: parseMoney 超过 MAX_SAFE_INTEGER 静默丢精度 → RangeError 安全整数门 | done | architect | docs/features/F013-hotfix-parse-money-safe-int.md |
| F014 | 多币种换算 convertCurrency（design_gate 开放问题 → operator 拍板场景） | done | architect | docs/features/F014-currency-convert.md |
| F015 | 账目过滤 filterLedger（acceptance rework 复测场景） | done | architect | docs/features/F015-ledger-filter.md |
| F016 | 使用指南补全 F010–F014 新原语使用小节（docs fast lane） | done | architect | docs/features/F016-guide-completion.md |
| F017 | 机械改写 F012 doc frontmatter 键序规范化（mechanical fast lane） | done | architect | docs/features/F017-f012-frontmatter-keyorder.md |
| F018 | 多币种账目汇总 summarizeLedgerCurrency / renderLedgerCurrencyReport / parseLedgerCurrencyCsv（operator 拍板 1A–5A；review approved，PR #34 merged，acceptance 通过） | done | architect | docs/features/F018-multi-currency-ledger-summary.md |
| F019 | 多币种账目汇总的过滤与排序（filterLedger 组合 + sortLedgerCurrency + sort 选项 + CLI --category/--sort；operator 拍板 1A–5A；review approved 无 P1/P2，PR #36 merged，acceptance 通过） | done | architect | docs/features/F019-multi-currency-filter-sort.md |
| F020 | 账目汇总 Web 面板（零依赖 HTTP API + 静态前端；复用 F018/F019 原语；operator 拍板 1A–5A；review approved 无 P1/P2，PR #38 merged，acceptance 通过） | done | architect | docs/features/F020-web-panel.md |
| F021 | 账目 Web 面板 · 新增账目（表单 + parseMoney 校验 + 实时刷新；POST /api/entries + /money.js 前端复用；operator 拍板 Q1=1A 内存写入 / Q2=2A 常驻卡片；review approved 无 P1/P2，PR #40 merged，acceptance 通过） | done | architect | docs/features/F021-web-panel-add-entry.md |
| F022 | 账目 Web 面板 · 编辑与删除账目（PATCH/DELETE /api/entries/:id + canonical index 寻址 + expect 并发守卫 + 行内删除确认 + 实时刷新；operator 拍板 Q1=1A 内存语义 / Q2=2A 行内确认 / Q3=3A 复用表单卡片；review approved @ 5bd7af7d 无 P1/P2，PR #42 merged @ 4cb67ab，acceptance 通过） | done | architect | docs/features/F022-web-panel-edit-delete.md |
