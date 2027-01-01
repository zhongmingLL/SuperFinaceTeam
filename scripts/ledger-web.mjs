// F020: 账目汇总 Web 面板 CLI —— node scripts/ledger-web.mjs [--data <csv>] [--base <CUR>]
//   [--rates <rates.json>] [--port <n>] [--host <addr>]
// 契约（docs/features/F020-web-panel.md D2/D3）：
//   参数文法错（exit 2，stderr 单行）：unknown option / duplicate option / requires a value /
//     invalid port（1–65535 整数）。
//   启动错误（exit 1，stderr）：cannot read data / cannot read rates / invalid rates JSON /
//     CSV 解析失败（`ledger-web: <lib.message>`，fail-fast 不监听）/ cannot listen on <host>:<port>。
//   成功 stdout 单行：`ledger-web: serving http://<host>:<port> (entries=<N>, base=<CUR>)`。
//   SIGINT / SIGTERM → server.close() 后 exit 0。
// 本脚本只做 flag 解析 + 文件读取 + 启动 + 信号；零业务计算（全部委托既有库）。
import { readFileSync } from 'node:fs';
import {
  createLedgerWebServer,
  DEFAULT_HOST,
  DEFAULT_PORT,
} from '../src/ledger-web.js';
import { parseLedgerCurrencyCsv } from '../src/ledger-currency.js';

const DEFAULT_DATA_PATH = 'examples/web-sample-ledger.csv';
const FLAG_NAMES = new Set(['data', 'base', 'rates', 'port', 'host']);

function fail(message, code) {
  console.error(message);
  process.exitCode = code;
}

function parseArgs(args) {
  const parsed = {
    data: undefined,
    base: undefined,
    rates: undefined,
    port: undefined,
    host: undefined,
  };
  const seen = new Set();

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    const name = token.startsWith('--') ? token.slice(2) : null;
    if (name === null || !FLAG_NAMES.has(name)) {
      return { error: `ledger-web: unknown option: ${token}` };
    }
    if (seen.has(token)) {
      return { error: `ledger-web: duplicate option: ${token}` };
    }
    if (i + 1 >= args.length) {
      return { error: `ledger-web: option ${token} requires a value` };
    }
    seen.add(token);
    parsed[name] = args[i + 1]; // 原样取下一 token（F019 CLI 先例：可为 -- 开头）
    i += 1;
  }

  if (parsed.port !== undefined) {
    const rawPort = parsed.port;
    const port = /^\d+$/.test(rawPort) ? Number(rawPort) : NaN;
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return { error: `ledger-web: invalid port: ${rawPort}` };
    }
    parsed.port = port;
  } else {
    parsed.port = DEFAULT_PORT;
  }

  if (parsed.host === undefined) parsed.host = DEFAULT_HOST;
  if (parsed.data === undefined) parsed.data = DEFAULT_DATA_PATH;
  return { parsed };
}

function main() {
  const { parsed, error } = parseArgs(process.argv.slice(2));
  if (error !== undefined) {
    fail(error, 2);
    return;
  }

  let csvText;
  try {
    csvText = readFileSync(parsed.data, 'utf8');
  } catch (readError) {
    fail(`ledger-web: cannot read data: ${readError.message}`, 1);
    return;
  }

  let rates = {};
  if (parsed.rates !== undefined) {
    let ratesText;
    try {
      ratesText = readFileSync(parsed.rates, 'utf8');
    } catch (readError) {
      fail(`ledger-web: cannot read rates: ${readError.message}`, 1);
      return;
    }
    try {
      rates = JSON.parse(ratesText);
    } catch (jsonError) {
      fail(`ledger-web: invalid rates JSON: ${jsonError.message}`, 1);
      return;
    }
  }

  let entries;
  try {
    entries = parseLedgerCurrencyCsv(csvText);
  } catch (parseError) {
    fail(`ledger-web: ${parseError.message}`, 1);
    return;
  }

  const base = parsed.base !== undefined
    ? parsed.base
    : entries.length > 0
      ? entries[0].currency
      : 'USD';

  const server = createLedgerWebServer({ entries, base, rates });
  const address = `http://${parsed.host}:${parsed.port}`;

  server.on('error', (listenError) => {
    console.error(
      `ledger-web: cannot listen on ${parsed.host}:${parsed.port}: ${listenError.message}`,
    );
    process.exit(1);
  });

  server.listen(parsed.port, parsed.host, () => {
    process.stdout.write(
      `ledger-web: serving ${address} (entries=${entries.length}, base=${base})\n`,
    );

    const shutdown = () => {
      server.close(() => {
        process.exit(0);
      });
      if (typeof server.closeIdleConnections === 'function') {
        server.closeIdleConnections();
      }
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  });
}

main();
