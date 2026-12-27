import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const TARGET_DIRS = ['src', 'test', 'scripts'];

function collectJsFiles(dir) {
  const entries = readdirSync(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && /\.(js|mjs)$/.test(entry.name))
    .map((entry) => join(entry.parentPath ?? entry.path, entry.name))
    .sort();
}

let failed = 0;
const checked = [];

for (const target of TARGET_DIRS) {
  let files;
  try {
    files = collectJsFiles(join(ROOT, target));
  } catch {
    console.error(`check: directory missing: ${target}/`);
    failed += 1;
    continue;
  }
  for (const file of files) {
    const rel = relative(ROOT, file);
    const result = spawnSync(process.execPath, ['--check', file], {
      encoding: 'utf8',
    });
    if (result.status !== 0) {
      failed += 1;
      console.error(`check: FAIL ${rel}`);
      if (result.stderr) process.stderr.write(result.stderr);
    } else {
      checked.push(rel);
    }
  }
}

if (failed > 0) {
  console.error(`check: ${failed} file(s) failed syntax check`);
  process.exit(1);
}

console.log(`check: OK — ${checked.length} file(s) passed syntax check:`);
for (const rel of checked) console.log(`  ${rel}`);
