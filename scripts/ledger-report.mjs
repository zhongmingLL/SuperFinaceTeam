// F012: 账目报表 CLI —— node scripts/ledger-report.mjs [file.csv]
// 契约（docs/features/F012-ledger-report.md D7 + C1–C10）：
//   >1 参 → usage 单行 stderr（无前缀 MT2）+ exit 2；
//   无参 → stdin 全量同步读（readFileSync(0)）；1 参 → 读文件；
//   读失败 → stderr MT3 "ledger-report: cannot read input: <err.message>" + exit 1；
//   parseLedgerCsv / renderLedgerReport 抛错 → stderr MT4 "ledger-report: <err.message>"
//   （委托消息逐字内嵌）+ exit 1；
//   成功 → stdout 报表（逐字节）+ exit 0；空输入 → 最小报表（D1）。
import { readFileSync } from 'node:fs';
import { parseLedgerCsv } from '../src/ledger-csv.js';
import { renderLedgerReport } from '../src/ledger-report.js';

function fail(message, code) {
  console.error(message);
  process.exitCode = code;
}

function main() {
  const args = process.argv.slice(2);
  if (args.length > 1) {
    fail('usage: node scripts/ledger-report.mjs [file.csv]', 2);
    return;
  }

  let text;
  try {
    text = args.length === 1 ? readFileSync(args[0], 'utf8') : readFileSync(0, 'utf8');
  } catch (error) {
    fail(`ledger-report: cannot read input: ${error.message}`, 1);
    return;
  }

  let report;
  try {
    report = renderLedgerReport(parseLedgerCsv(text));
  } catch (error) {
    fail(`ledger-report: ${error.message}`, 1);
    return;
  }

  process.stdout.write(report);
}

main();
