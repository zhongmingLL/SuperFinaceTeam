// F022 AC-9 acceptance: API outputs must equal lib composition on the mutated state.
// Server state right now (see curl-transcript.txt): CSV initial 12 entries, then
//   PATCH /api/entries/0 {amount:"50"} + note set/cleared (no note key), DELETE /api/entries/11.
// Replicate the exact server pipeline: filterLedger -> sortLedgerCurrency({base, rates}).
import { readFileSync } from 'node:fs';
import { filterLedger } from '../../../../src/ledger-filter.js';
import { parseLedgerCurrencyCsv, summarizeLedgerCurrency, sortLedgerCurrency } from '../../../../src/ledger-currency.js';

const B = 'http://127.0.0.1:3121';
const get = async (p) => await (await fetch(B + p)).text();

const csv = readFileSync(new URL('../../../../examples/web-sample-ledger.csv', import.meta.url), 'utf8');
const rates = JSON.parse(readFileSync(new URL('../../../../examples/web-sample-rates.json', import.meta.url), 'utf8'));
const base = 'CNY';
const entries = parseLedgerCurrencyCsv(csv);
// replicate server mutations: index0 amount->50 (note absent), DELETE index 11 (splice)
entries[0].amount = 50;
entries.splice(11, 1);

const filtered = filterLedger(entries, {});
const options = { base, rates };
const sorted = sortLedgerCurrency(filtered, options);

const libDefault = JSON.stringify({ entries: sorted }) + '\n';
console.log('GET /api/entries          == lib filter->sort:', libDefault === await get('/api/entries'));

const indexByEntry = new Map(entries.map((e, i) => [e, i]));
const libIndexed = JSON.stringify({ entries: sorted.map((e) => ({ index: indexByEntry.get(e), ...e })) }) + '\n';
console.log('GET /api/entries?index=1  == lib sorted + canonical index:', libIndexed === await get('/api/entries?index=1'));

const libSummary = JSON.stringify(summarizeLedgerCurrency(filtered, options)) + '\n';
console.log('GET /api/summary          == lib summarizeLedgerCurrency:', libSummary === await get('/api/summary'));

const meta = JSON.parse(await get('/api/meta'));
const libMetaOk = meta.entryCount === entries.length
  && JSON.stringify(meta.categories) === JSON.stringify([...new Set(entries.map((e) => e.category))].sort())
  && JSON.stringify(meta.currencies) === JSON.stringify([...new Set(entries.map((e) => e.currency))].sort())
  && meta.base === base;
console.log('GET /api/meta             == lib-derived meta:', libMetaOk, `(entryCount=${meta.entryCount}, lib=${entries.length})`);
