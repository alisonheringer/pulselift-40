import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const UNIT_DIR = path.join(ROOT, 'tests', 'unit');

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

const suiteFiles = fs.readdirSync(UNIT_DIR)
  .filter(f => f.endsWith('.mjs') && !f.startsWith('_'))
  .sort();

for (const file of suiteFiles) {
  const mod = await import(pathToFileURL(path.join(UNIT_DIR, file)).href);
  if (typeof mod.register === 'function') {
    mod.register(test);
  }
}

let passed = 0;
let failed = 0;

for (const { name, fn } of tests) {
  try {
    await fn();
    console.log(`[PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`[FAIL] ${name}`);
    console.error(`       ${err && err.message ? err.message : String(err)}`);
    failed++;
  }
}

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
