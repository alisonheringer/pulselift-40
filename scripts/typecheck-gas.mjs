#!/usr/bin/env node
/**
 * Strict TypeScript check for Google Apps Script (`apps-script/Code.gs`).
 *
 * `tsc` rejects the `.gs` extension directly (`TS6054`), so this zero-dependency
 * runner copies `apps-script/Code.gs` into an ephemeral temp directory in
 * `os.tmpdir()` as `Code.js`, typechecks it against `types/gas.d.ts` with all
 * 5 strict flags enabled, remaps diagnostics to `apps-script/Code.gs`, and
 * cleans up the temp directory in `finally` without touching `apps-script/`.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAS_SRC = path.join(ROOT, 'apps-script', 'Code.gs');
const GAS_DTS = path.join(ROOT, 'types', 'gas.d.ts');
const TSC_BIN = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');

if (!fs.existsSync(TSC_BIN)) {
  console.error('FAIL typecheck:gas: TypeScript not installed. Run: npm ci');
  process.exit(1);
}
if (!fs.existsSync(GAS_SRC)) {
  console.error('FAIL typecheck:gas: missing apps-script/Code.gs');
  process.exit(1);
}
if (!fs.existsSync(GAS_DTS)) {
  console.error('FAIL typecheck:gas: missing types/gas.d.ts');
  process.exit(1);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl40-gas-tc-'));
try {
  const stagedJs = path.join(tmpDir, 'Code.js');
  fs.copyFileSync(GAS_SRC, stagedJs);

  const tsconfigPath = path.join(tmpDir, 'tsconfig.json');
  const tsconfig = {
    compilerOptions: {
      target: 'ES2020',
      lib: ['ES2020'],
      allowJs: true,
      checkJs: true,
      noEmit: true,
      strict: false,
      strictNullChecks: true,
      strictFunctionTypes: true,
      strictBindCallApply: true,
      noImplicitThis: true,
      noFallthroughCasesInSwitch: true,
      noImplicitAny: false,
      skipLibCheck: true
    },
    files: [
      GAS_DTS.replace(/\\/g, '/'),
      stagedJs.replace(/\\/g, '/')
    ]
  };
  fs.writeFileSync(tsconfigPath, JSON.stringify(tsconfig, null, 2), 'utf8');

  const res = spawnSync(process.execPath, [TSC_BIN, '-p', tsconfigPath, '--noEmit'], {
    cwd: ROOT,
    env: process.env,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024
  });

  const remap = (text) => String(text || '')
    .replaceAll(stagedJs, 'apps-script/Code.gs')
    .replaceAll(stagedJs.replace(/\\/g, '/'), 'apps-script/Code.gs')
    .replace(/[^\s(:]*pl40-gas-tc-[^/\\\s(:]+[/\\]Code\.js(?=\(\d+,\d+\):)/g, 'apps-script/Code.gs')
    .replace(/(^|\s)Code\.js(\(\d+,\d+\):)/gm, '$1apps-script/Code.gs$2');

  const out = remap(res.stdout).trim();
  const err = remap(res.stderr).trim();
  if (out) console.log(out);
  if (err) console.error(err);

  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
