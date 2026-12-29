import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderLedgerReport } from '../src/ledger-report.js';

// 钉定契约向量表（docs/features/F012-ledger-report.md @ 8c2238b + errata 1 @ 69044fe
// + 复审修订（review round @ a95e2fe changes_requested 的 5×P2 守卫缺口）
// + F013 knock-on（architect 对表裁决方案 A：C8 total 溢出夹具 + C10 HM1 CLI 传播））——唯一对表基准。
// 接受 A1–A18（18）+ TypeError T1–T11（11）+ RangeError R1–R4（4）= 33 函数级
// + CLI 冒烟 C1–C10（10，spawnSync 真进程）= 43 向量，逐字断言（期望含 \n）。
// 自产错误消息 = MT1–MT4 逐字；委托错误（summarize / formatMoney / formatPercent /
// parseLedgerCsv）逐字传播，不包装。

// ===== 接受向量 A1–A18 =====
const ACCEPT = [
  ['A1', [{ category: 'b', amount: 2 }, { category: 'a', amount: 1 }], undefined,
    'Ledger Report\n  a: ¥1.00\n  b: ¥2.00\n  Total: ¥3.00\n'],
  ['A2', [], undefined,
    'Ledger Report\n  Total: ¥0.00\n'],
  ['A3', [{ category: 'a', amount: 1 }, { category: 'a', amount: 2 }], undefined,
    'Ledger Report\n  a: ¥3.00\n  Total: ¥3.00\n'],
  ['A4', [{ category: 'a', amount: -1 }, { category: 'b', amount: 2 }], undefined,
    'Ledger Report\n  a: -¥1.00\n  b: ¥2.00\n  Total: ¥1.00\n'],
  ['A5', [{ category: 'a', amount: 1.5 }], { digits: 0 },
    'Ledger Report\n  a: ¥2\n  Total: ¥2\n'],
  ['A6', [{ category: 'a', amount: 1 }], { symbol: false },
    'Ledger Report\n  a: 1.00\n  Total: 1.00\n'],
  ['A7', [{ category: 'a', amount: 1 }, { category: 'b', amount: 3 }], { shares: true },
    'Ledger Report\n  a: ¥1.00 (25.00%)\n  b: ¥3.00 (75.00%)\n  Total: ¥4.00\n'],
  ['A8', [{ category: 'a', amount: 0 }], { shares: true },
    'Ledger Report\n  a: ¥0.00 (0.00%)\n  Total: ¥0.00\n'],
  ['A9', [], { shares: true },
    'Ledger Report\n  Total: ¥0.00\n'],
  ['A10', [{ category: 'a', amount: 1 }, { category: 'b', amount: 2 }], { shares: true },
    'Ledger Report\n  a: ¥1.00 (33.33%)\n  b: ¥2.00 (66.67%)\n  Total: ¥3.00\n'],
  // A11 errata 1（architect 裁决 @ 69044fe，采纳 coder 对表发现 msg seq 277）：doc 原期望
  // (-25.00% / 75.00%) 为设计期按 total=4 份额计算的算术笔误（与同行 Total: ¥2.00 矛盾）；
  // 按 D4（share = amount / total）与输入 total=2 修正为 -1/2 = -50.00%、3/2 = 150.00%。
  ['A11', [{ category: 'a', amount: -1 }, { category: 'b', amount: 3 }], { shares: true },
    'Ledger Report\n  a: -¥1.00 (-50.00%)\n  b: ¥3.00 (150.00%)\n  Total: ¥2.00\n'],
  ['A12', [{ category: 'a', amount: 1 }, { category: 'b', amount: 3 }],
    { shares: true, symbol: false, digits: 0 },
    'Ledger Report\n  a: 1 (25.00%)\n  b: 3 (75.00%)\n  Total: 4\n'],
  ['A13', [{ category: '中', amount: 1 }, { category: 'B', amount: 2 }, { category: '_x', amount: 3 }, { category: 'a', amount: 4 }], undefined,
    'Ledger Report\n  B: ¥2.00\n  _x: ¥3.00\n  a: ¥4.00\n  中: ¥1.00\n  Total: ¥10.00\n'],
  ['A14', [{ category: '2', amount: 20 }, { category: '10', amount: 100 }, { category: 'a', amount: 1 }], undefined,
    'Ledger Report\n  2: ¥20.00\n  10: ¥100.00\n  a: ¥1.00\n  Total: ¥121.00\n'],
  ['A15', [{ category: 'a', amount: 1 }, { category: 'b', amount: -1 }], { shares: true },
    'Ledger Report\n  a: ¥1.00 (0.00%)\n  b: -¥1.00 (0.00%)\n  Total: ¥0.00\n'],
  ['A16', [{ category: 'a', amount: 1e16 }, { category: 'b', amount: 1 }, { category: 'a', amount: -1e16 }], { shares: true },
    'Ledger Report\n  a: ¥0.00 (0.00%)\n  b: ¥1.00 (0.00%)\n  Total: ¥0.00\n'],
  ['A17', [{ category: '__proto__', amount: 5 }], undefined,
    'Ledger Report\n  __proto__: ¥5.00\n  Total: ¥5.00\n'],
  ['A18', [{ category: 'a', amount: 9.99e18 }], undefined,
    'Ledger Report\n  a: ¥9,990,000,000,000,000,000.00\n  Total: ¥9,990,000,000,000,000,000.00\n'],
];

describe('renderLedgerReport — 接受向量 A1–A18（18 条）逐字', () => {
  for (const [id, entries, options, expected] of ACCEPT) {
    it(`${id}: ${JSON.stringify(entries)}${options === undefined ? '' : ` ${JSON.stringify(options)}`}`, () => {
      // options 为 undefined 的向量按默认参数调用（不显式传 undefined 第二参）
      const actual = options === undefined
        ? renderLedgerReport(entries)
        : renderLedgerReport(entries, options);
      assert.equal(actual, expected);
    });
  }

  it('D1 输出形态：恒以 \\n 收尾，分类行两空格缩进，Total 行不带占比', () => {
    const report = renderLedgerReport([{ category: 'a', amount: 1 }, { category: 'b', amount: 3 }], { shares: true });
    assert.equal(report.endsWith('\n'), true);
    assert.equal(report, 'Ledger Report\n  a: ¥1.00 (25.00%)\n  b: ¥3.00 (75.00%)\n  Total: ¥4.00\n');
    assert.deepEqual(report.split('\n'), [
      'Ledger Report',
      '  a: ¥1.00 (25.00%)',
      '  b: ¥3.00 (75.00%)',
      '  Total: ¥4.00',
      '',
    ]);
  });

  it('A1 输入不被修改（renderLedgerReport 只读 entries）', () => {
    const entries = [{ category: 'b', amount: 2 }, { category: 'a', amount: 1 }];
    const snapshot = JSON.stringify(entries);
    renderLedgerReport(entries, { shares: true });
    assert.equal(JSON.stringify(entries), snapshot);
  });
});

// ===== TypeError 向量 T1–T11 =====
const REJECT_TYPE = [
  ['T1', 'entries 非数组（委托 summarize）', () => renderLedgerReport('x'),
    'summarize: entries must be an array, got string'],
  ['T2', 'entry 非 null 对象（委托 summarize）', () => renderLedgerReport([null]),
    'summarize: entries[0] must be a non-null object (not array), got object'],
  ['T3', 'category 空串（委托 summarize）', () => renderLedgerReport([{ category: '', amount: 1 }]),
    'summarize: entries[0].category must be a non-empty string'],
  ['T4', 'amount 非有限 number（委托 summarize）', () => renderLedgerReport([{ category: 'a', amount: '1' }]),
    'summarize: entries[0].amount must be a finite number'],
  ['T5', 'options null（自产 MT1）', () => renderLedgerReport([], null),
    'renderLedgerReport: options must be an object (if provided), got null'],
  ['T6', 'options number（自产 MT1）', () => renderLedgerReport([], 42),
    'renderLedgerReport: options must be an object (if provided), got number'],
  ['T7', '校验顺序：entries 先于 options（非 MT1）', () => renderLedgerReport('x', null),
    'summarize: entries must be an array, got string'],
  ['T8', 'options string（自产 MT1，原始类型门）', () => renderLedgerReport([], 'x'),
    'renderLedgerReport: options must be an object (if provided), got string'],
  ['T9', 'options function（自产 MT1，原始类型门）', () => renderLedgerReport([], () => {}),
    'renderLedgerReport: options must be an object (if provided), got function'],
  ['T10', 'options boolean（自产 MT1，原始类型门）', () => renderLedgerReport([], true),
    'renderLedgerReport: options must be an object (if provided), got boolean'],
  ['T11', '校验顺序：options 先于渲染期委托（非 formatMoney RangeError）',
    () => renderLedgerReport([{ category: 'a', amount: 1e19 }], null),
    'renderLedgerReport: options must be an object (if provided), got null'],
];

describe('renderLedgerReport — TypeError 向量 T1–T11（11 条，类型 + 消息逐字）', () => {
  for (const [id, label, call, message] of REJECT_TYPE) {
    it(`${id}: ${label}`, () => {
      assert.throws(call, (err) => {
        assert.ok(err instanceof TypeError, `${id} 应为 TypeError，实得 ${err?.constructor?.name}`);
        assert.equal(err.message, message);
        return true;
      });
    });
  }
});

// ===== RangeError 向量 R1–R4（渲染期委托 formatMoney 逐字） =====
const REJECT_RANGE = [
  ['R1', 'digits 非法整数 9（空 entries 末行 formatMoney(0) 仍触发）', () => renderLedgerReport([], { digits: 9 }),
    'formatMoney: digits must be an integer between 0 and 6'],
  ['R2', 'digits 非整数 2.5（消息无 got 后缀）', () => renderLedgerReport([], { digits: 2.5 }),
    'formatMoney: digits must be an integer between 0 and 6'],
  ['R3', 'amount >= 1e19 渲染期守卫', () => renderLedgerReport([{ category: 'a', amount: 1e19 }]),
    'formatMoney: amount exceeds supported precision range (|amount| >= 1e19), got 10000000000000000000'],
  ['R4', 'digits: null 不静默默认 2（!== undefined 守卫，交 formatMoney 校验）',
    () => renderLedgerReport([], { digits: null }),
    'formatMoney: digits must be an integer between 0 and 6'],
];

describe('renderLedgerReport — RangeError 向量 R1–R4（4 条，委托 formatMoney 消息逐字）', () => {
  for (const [id, label, call, message] of REJECT_RANGE) {
    it(`${id}: ${label}`, () => {
      assert.throws(call, (err) => {
        assert.ok(err instanceof RangeError, `${id} 应为 RangeError，实得 ${err?.constructor?.name}`);
        assert.equal(err.message, message);
        return true;
      });
    });
  }
});

// ===== 非钉定向量补充守卫（D4/D5/D6 语义细节，不计入 43 向量计数） =====
describe('D4/D5/D6 补充守卫（非钉定向量）', () => {
  it('D4 shares 仅 === true 启用：{shares:1} / {shares:"true"} 不追加占比', () => {
    const expected = 'Ledger Report\n  a: ¥1.00\n  b: ¥2.00\n  Total: ¥3.00\n';
    const entries = [{ category: 'a', amount: 1 }, { category: 'b', amount: 2 }];
    assert.equal(renderLedgerReport(entries, { shares: 1 }), expected);
    assert.equal(renderLedgerReport(entries, { shares: 'true' }), expected);
  });

  it('D5 symbol 仅 === false 关闭：{symbol:0} 仍保留 ¥', () => {
    assert.equal(
      renderLedgerReport([{ category: 'a', amount: 1 }], { symbol: 0 }),
      'Ledger Report\n  a: ¥1.00\n  Total: ¥1.00\n',
    );
  });

  it('D5 {digits: undefined} 走默认 2（值为 undefined 时才不写入 moneyOptions）', () => {
    assert.equal(
      renderLedgerReport([{ category: 'a', amount: 1234.5 }], { digits: undefined }),
      'Ledger Report\n  a: ¥1,234.50\n  Total: ¥1,234.50\n',
    );
  });

  it('D6 options 数组按 F008 先例视为合法 object', () => {
    assert.equal(renderLedgerReport([], []), 'Ledger Report\n  Total: ¥0.00\n');
  });

  it('D5 其余 options 键忽略（summarize 额外键也不影响渲染）', () => {
    assert.equal(
      renderLedgerReport([{ category: 'a', amount: 1, note: 'ignored' }], { unknown: true, shares: false }),
      'Ledger Report\n  a: ¥1.00\n  Total: ¥1.00\n',
    );
  });
});

// ===== 层级 2：CLI 冒烟向量 C1–C10（spawnSync 真进程 = 真实入口 E2E） =====
// cliPath 用 import.meta.url 锚定（不依赖 cwd）；tmpdir 隔离文件；stdin 用 spawn input 传。
const cliPath = fileURLToPath(new URL('../scripts/ledger-report.mjs', import.meta.url));
const tmpDir = mkdtempSync(join(tmpdir(), 'ledger-report-'));
after(() => rmSync(tmpDir, { recursive: true, force: true }));

let fileSeq = 0;
function writeFixture(content) {
  fileSeq += 1;
  const filePath = join(tmpDir, `fixture-${fileSeq}.csv`);
  writeFileSync(filePath, content, 'utf8');
  return filePath;
}

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8', ...options });
}

const USAGE = 'usage: node scripts/ledger-report.mjs [file.csv]\n';
const REPORT_AB = 'Ledger Report\n  a: ¥1.00\n  b: ¥2.00\n  Total: ¥3.00\n';
const REPORT_EMPTY = 'Ledger Report\n  Total: ¥0.00\n';

const CLI_TESTS = [
  ['C1: 文件输入 → exit 0 + stdout 逐字节报表 + stderr 空', () => {
    const file = writeFixture('b,2\na,1\n');
    const result = runCli([file]);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, REPORT_AB);
  }],
  ['C2: stdin 输入（无 argv）→ exit 0 + stdout 同 C1', () => {
    const result = runCli([], { input: 'b,2\na,1\n' });
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, REPORT_AB);
  }],
  ['C3: 空文件 → exit 0 + 最小报表', () => {
    const file = writeFixture('');
    const result = runCli([file]);
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, REPORT_EMPTY);
  }],
  ['C4: stdin 空 → exit 0 + 最小报表（同 C3）', () => {
    const result = runCli([], { input: '' });
    assert.equal(result.status, 0);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout, REPORT_EMPTY);
  }],
  ['C5: CSV 非法（委托消息逐字内嵌 MT4）→ exit 1', () => {
    const file = writeFixture('a\n');
    const result = runCli([file]);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(
      result.stderr,
      'ledger-report: parseLedgerCsv: line 1 expects exactly 2 columns (category,amount), got 1\n',
    );
  }],
  ['C6: 文件不存在（MT3 读失败）→ exit 1 + cannot read input', () => {
    const result = runCli(['/nonexistent/f012-nope.csv']);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^ledger-report: cannot read input: .+\n$/);
  }],
  ['C7: 多参 usage（MT2）→ exit 2 + usage 单行 stderr', () => {
    const result = runCli(['a.csv', 'b.csv']);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, USAGE);
  }],
  // F013 knock-on（architect 对表裁决方案 A）：单 amount > MAX_SAFE_INTEGER 经 CLI 在 parse 期
  // 即被 F013 守卫拒绝（见 C10）；渲染期 formatMoney(amount>=1e19) 在 CLI 路径唯一可达形态 =
  // total 溢出（每行 ≤ MAX、合计 ≥ 1e19）。1111 行恰 MAX_SAFE_INTEGER，原生浮点累加得
  // String(total) = "10006998372017240000"（fresh 实测）。
  ['C8: renderLedgerReport 抛错（D7 渲染期失败 MT4；total 溢出路径）→ exit 1', () => {
    const lines = [];
    for (let i = 0; i < 1111; i += 1) lines.push(`c${i},9007199254740991`);
    const file = writeFixture(`${lines.join('\n')}\n`);
    const result = runCli([file]);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(
      result.stderr,
      'ledger-report: formatMoney: amount exceeds supported precision range (|amount| >= 1e19), got 10006998372017240000\n',
    );
  }],
  ['C9: 三参 usage（>1 参非仅 2 参）→ exit 2 + usage 单行 stderr', () => {
    const result = runCli(['a.csv', 'b.csv', 'c.csv']);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, USAGE);
  }],
  // F013 knock-on（architect 对表裁决方案 A）：F013 安全整数范围门经 CLI 的 parse 期传播；
  // 委托消息逐字内嵌 MT4（D7），exit 1 / stdout 空。
  ['C10: parse 期拒绝（F013 HM1 经 CLI 逐字内嵌 MT4）→ exit 1', () => {
    const file = writeFixture('a,10000000000000000000\n');
    const result = runCli([file]);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(
      result.stderr,
      'ledger-report: parseMoney: amount exceeds safe integer range in "10000000000000000000"\n',
    );
  }],
];

describe('scripts/ledger-report.mjs — CLI 冒烟向量 C1–C10（10 条，spawnSync 真进程）', () => {
  for (const [name, fn] of CLI_TESTS) it(name, fn);
});

// ===== 计数锁：18 + 11 + 4 = 33 函数级 + 10 CLI = 43 =====
describe('钉定向量计数四处一致（F004 P2#1 / F007 教训）', () => {
  it('接受 18 / TypeError 11 / RangeError 4 / CLI 10 = 43', () => {
    assert.equal(ACCEPT.length, 18);
    assert.equal(REJECT_TYPE.length, 11);
    assert.equal(REJECT_RANGE.length, 4);
    assert.equal(CLI_TESTS.length, 10);
    assert.equal(ACCEPT.length + REJECT_TYPE.length + REJECT_RANGE.length, 33);
    assert.equal(ACCEPT.length + REJECT_TYPE.length + REJECT_RANGE.length + CLI_TESTS.length, 43);
  });
});
