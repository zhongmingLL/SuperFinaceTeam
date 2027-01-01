// F018: 多币种账目报表 CLI —— node scripts/ledger-currency-report.mjs <file.csv> <base> [rates.json]
// 契约（docs/features/F018-multi-currency-ledger-summary.md D12 + C1–C9）：
//   参数数 ≠2 且 ≠3 → usage 单行 stderr（无前缀）+ exit 2；
//   CSV 读失败 → stderr "ledger-currency-report: cannot read file: <err.message>" + exit 1；
//   rates 读失败 → stderr "ledger-currency-report: cannot read rates: <err.message>" + exit 1；
//   rates JSON 非法 → stderr "ledger-currency-report: invalid rates JSON: <err.message>" + exit 1；
//   parse / summarize / render 抛错 → stderr "ledger-currency-report: <err.message>"
//   （委托消息逐字内嵌）+ exit 1；
//   成功 → stdout 报表（逐字节）+ exit 0；无 stdin 模式（两个必选位置参数）。
import { readFileSync } from 'node:fs';
import { parseLedgerCurrencyCsv, renderLedgerCurrencyReport } from '../src/ledger-currency.js';

function fail(message, code) {
  console.error(message);
  process.exitCode = code;
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 2 && args.length !== 3) {
    fail('usage: node scripts/ledger-currency-report.mjs <file.csv> <base> [rates.json]', 2);
    return;
  }

  const [csvPath, base, ratesPath] = args;

  let csvText;
  try {
    csvText = readFileSync(csvPath, 'utf8');
  } catch (error) {
    fail(`ledger-currency-report: cannot read file: ${error.message}`, 1);
    return;
  }

  const options = { base };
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
    report = renderLedgerCurrencyReport(parseLedgerCurrencyCsv(csvText), options);
  } catch (error) {
    fail(`ledger-currency-report: ${error.message}`, 1);
    return;
  }

  process.stdout.write(report);
}

main();
