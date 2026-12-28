import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// 真实入口 E2E：spawn 真实 node 进程运行 scripts/ledger-cli.mjs。
// cliPath 用 import.meta.url 锚定（不依赖 cwd）；临时文件 mkdtempSync(os.tmpdir())，测试后清理。
const cliPath = fileURLToPath(new URL('../scripts/ledger-cli.mjs', import.meta.url));

const tmpDir = mkdtempSync(join(tmpdir(), 'ledger-cli-'));
after(() => rmSync(tmpDir, { recursive: true, force: true }));

let fileSeq = 0;
function writeFixture(content) {
  fileSeq += 1;
  const filePath = join(tmpDir, `fixture-${fileSeq}.json`);
  writeFileSync(filePath, content, 'utf8');
  return filePath;
}

function runCli(...args) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });
}

const USAGE = 'usage: node scripts/ledger-cli.mjs <file.json>\n';

test('C1: 合法文件 → exit 0 + stdout 逐字节 pretty JSON + stderr 空', () => {
  const file = writeFixture(
    JSON.stringify([
      { category: 'b', amount: 3 },
      { category: 'a', amount: 1.5 },
      { category: 'b', amount: 0.25 },
    ]),
  );
  const result = runCli(file);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const expected = { byCategory: { a: 1.5, b: 3.25 }, total: 4.75 };
  assert.equal(result.stdout, `${JSON.stringify(expected, null, 2)}\n`);
});

test('C2: [] 文件 → exit 0 + pretty 空汇总', () => {
  const file = writeFixture('[]');
  const result = runCli(file);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const expected = { byCategory: {}, total: 0 };
  assert.equal(result.stdout, `${JSON.stringify(expected, null, 2)}\n`);
});

test('C3: 无参数 → exit 2 + usage 单行（stderr）', () => {
  const result = runCli();
  assert.equal(result.status, 2);
  assert.equal(result.stderr, USAGE);
  assert.equal(result.stdout, '');
});

test('C4: 2 个参数 → exit 2 + usage 单行（stderr）', () => {
  const file = writeFixture('[]');
  const result = runCli(file, file);
  assert.equal(result.status, 2);
  assert.equal(result.stderr, USAGE);
  assert.equal(result.stdout, '');
});

test('C5: 不存在的文件路径 → exit 1 + cannot read file（含真实 err.message 细节）', () => {
  const result = runCli(join(tmpDir, 'does-not-exist.json'));
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^ledger-cli: cannot read file: .+\n$/);
});

test('C6: 传入目录 → exit 1 + cannot read file（EISDIR，含真实 err.message 细节）', () => {
  const result = runCli(tmpDir);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^ledger-cli: cannot read file: .+\n$/);
});

test('C7: 非法 JSON 文件 → exit 1 + invalid JSON（含真实 err.message 细节）', () => {
  const file = writeFixture('{not valid json');
  const result = runCli(file);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^ledger-cli: invalid JSON: .+\n$/);
});

test('C8: 合法 JSON 但数据非法 → exit 1 + invalid data + summarize 原文', () => {
  const file = writeFixture(JSON.stringify([{ category: 'a' }]));
  const result = runCli(file);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(
    result.stderr,
    'ledger-cli: invalid data: summarize: entries[0].amount must be a finite number\n',
  );
});

test('C9: JSON 合法但非数组（{} / 42 / null）→ exit 1 + invalid data（entries 数组门）', () => {
  const cases = [
    ['{}', 'object'],
    ['42', 'number'],
    ['null', 'object'],
  ];
  for (const [content, typeName] of cases) {
    const file = writeFixture(content);
    const result = runCli(file);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(
      result.stderr,
      `ledger-cli: invalid data: summarize: entries must be an array, got ${typeName}\n`,
    );
  }
});
