import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const pkgPath = join(ROOT, 'package.json');

let pkg;
try {
  pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
} catch (error) {
  console.error(`build: FAIL cannot parse package.json: ${error.message}`);
  process.exit(1);
}

if (!pkg.main || typeof pkg.main !== 'string') {
  console.error('build: FAIL package.json has no valid "main" entry');
  process.exit(1);
}

const mainPath = join(ROOT, pkg.main);
if (!existsSync(mainPath)) {
  console.error(`build: FAIL main entry not found: ${pkg.main}`);
  process.exit(1);
}

console.log('build: OK — package integrity verified');
console.log(`  name: ${pkg.name}`);
console.log(`  version: ${pkg.version}`);
console.log(`  main: ${pkg.main} (exists)`);
console.log('note: this is an integrity check, not an artifact build (pure JS, no compilation)');
