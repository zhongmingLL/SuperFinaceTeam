// F018: 多币种账目报表 CLI —— node scripts/ledger-currency-report.mjs <file.csv> <base> [rates.json]
// F019: 尾置 flag —— [--category <X>] [--sort <asc|desc>]（docs/features/F019-multi-currency-filter-sort.md D6/D7）
//   参数文法（exit 2）：位置参数 = 首个 -- 前全部 token，数 ≠2 且 ≠3 或 flag 区杂散 token → usage 单行（逐字节不变）；
//     flag 区未知 option → `ledger-currency-report: unknown option: <token>`；
//     缺值 → `ledger-currency-report: option --<name> requires a value`；
//     重复 → `ledger-currency-report: duplicate option: --<name>`；flag 值 = 下一 token 原样（可为 -- 开头）。
//   值语义（exit 1）：--sort 非法值等交库门（render），stderr 前缀 `ledger-currency-report: ` 一层包装。
//   F018 既有：参数数 ≠2 且 ≠3 → usage 单行 stderr（无前缀）+ exit 2；
//     CSV 读失败 → stderr "ledger-currency-report: cannot read file: <err.message>" + exit 1；
//     rates 读失败 → stderr "ledger-currency-report: cannot read rates: <err.message>" + exit 1；
//     rates JSON 非法 → stderr "ledger-currency-report: invalid rates JSON: <err.message>" + exit 1；
//     parse / filter / render 抛错 → stderr "ledger-currency-report: <err.message>" + exit 1；
//     成功 → stdout 报表（逐字节）+ exit 0；无 stdin 模式（两个必选位置参数）。
//   D7 应用顺序：parseLedgerCurrencyCsv →（有 --category 时）filterLedger → renderLedgerCurrencyReport
//   （无 flag 时不调用 filterLedger，纯 F018 路径逐字节不变）。
import { readFileSync } from 'node:fs';
import { parseLedgerCurrencyCsv, renderLedgerCurrencyReport } from '../src/ledger-currency.js';
import { filterLedger } from '../src/ledger-filter.js';

const USAGE = 'usage: node scripts/ledger-currency-report.mjs <file.csv> <base> [rates.json]';

function fail(message, code) {
  console.error(message);
  process.exitCode = code;
}

function main() {
  const args = process.argv.slice(2);

  // D6：位置参数 = 首个 `--` 开头 token 之前的全部 tokens；flag 区只收 --category / --sort 配对
  const firstFlagIndex = args.findIndex((token) => token.startsWith('--'));
  const flagStart = firstFlagIndex === -1 ? args.length : firstFlagIndex;
  const positional = args.slice(0, flagStart);
  if (positional.length !== 2 && positional.length !== 3) {
    fail(USAGE, 2);
    return;
  }

  const flags = args.slice(flagStart);
  const parsed = { category: undefined, sort: undefined };
  const seenFlags = new Set();
  for (let i = 0; i < flags.length; i += 1) {
    const token = flags[i];
    if (!token.startsWith('--')) {
      fail(USAGE, 2);
      return;
    }
    if (token !== '--category' && token !== '--sort') {
      fail(`ledger-currency-report: unknown option: ${token}`, 2);
      return;
    }
    if (seenFlags.has(token)) {
      fail(`ledger-currency-report: duplicate option: ${token}`, 2);
      return;
    }
    if (i + 1 >= flags.length) {
      fail(`ledger-currency-report: option ${token} requires a value`, 2);
      return;
    }
    seenFlags.add(token);
    const value = flags[i + 1]; // 原样取下一 token（可为 -- 开头）
    if (token === '--category') parsed.category = value;
    else parsed.sort = value;
    i += 1;
  }

  const [csvPath, base, ratesPath] = positional;

  let csvText;
  try {
    csvText = readFileSync(csvPath, 'utf8');
  } catch (error) {
    fail(`ledger-currency-report: cannot read file: ${error.message}`, 1);
    return;
  }

  const options = { base };
  if (parsed.sort !== undefined) options.sort = parsed.sort;
  if (ratesPath !== undefined) {
    let ratesText;
    try {
      ratesText = readFileSync(ratesPath, 'utf8');
    } catch (error) {
      fail(`ledger-currency-report: cannot read rates: ${error.message}`, 1);
      return;
    }
    try {
      options.rates = JSON.parse(ratesText);
    } catch (error) {
      fail(`ledger-currency-report: invalid rates JSON: ${error.message}`, 1);
      return;
    }
  }

  let report;
  try {
    let entries = parseLedgerCurrencyCsv(csvText);
    if (parsed.category !== undefined) {
      entries = filterLedger(entries, { category: parsed.category });
    }
    report = renderLedgerCurrencyReport(entries, options);
  } catch (error) {
    fail(`ledger-currency-report: ${error.message}`, 1);
    return;
  }

  process.stdout.write(report);
}

main();
