// F007: 财务汇总 CLI —— node scripts/ledger-cli.mjs <file.json>
// 契约（docs/features/F007-ledger-summary.md D8 + C1–C9）：
//   argv 恰 1 → 否则 usage 单行 stderr + exit 2；
//   读文件失败 → stderr "ledger-cli: cannot read file: <err.message>" + exit 1；
//   JSON 非法 → stderr "ledger-cli: invalid JSON: <err.message>" + exit 1；
//   summarize TypeError → stderr "ledger-cli: invalid data: <TypeError.message>" + exit 1；
//   成功 → stdout JSON.stringify(summary, null, 2) + "\n"，exit 0。
import { readFileSync } from 'node:fs';
import { summarize } from '../src/ledger.js';

function fail(message, code) {
  console.error(message);
  process.exitCode = code;
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    fail('usage: node scripts/ledger-cli.mjs <file.json>', 2);
    return;
  }

  let text;
  try {
    text = readFileSync(args[0], 'utf8');
  } catch (error) {
    fail(`ledger-cli: cannot read file: ${error.message}`, 1);
    return;
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    fail(`ledger-cli: invalid JSON: ${error.message}`, 1);
    return;
  }

  let summary;
  try {
    summary = summarize(data);
  } catch (error) {
    if (error instanceof TypeError) {
      fail(`ledger-cli: invalid data: ${error.message}`, 1);
      return;
    }
    throw error;
  }

  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

main();
