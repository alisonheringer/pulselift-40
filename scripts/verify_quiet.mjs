#!/usr/bin/env node
/**
 * Gate silencioso — `npm run verify:quiet` (e `--e2e` opcional)
 * Emite 1 linha verde no sucesso ou apenas o recorte de erro na falha.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const includeE2E = process.argv.includes('--e2e');
const t0 = Date.now();

function runStep(name, args) {
  const start = Date.now();
  const res = spawnSync(process.execPath, args, {
    cwd: ROOT,
    env: process.env,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024
  });
  return {
    name,
    ok: res.status === 0,
    status: res.status ?? 1,
    ms: Date.now() - start,
    stdout: (res.stdout || '').replace(/\r\n/g, '\n'),
    stderr: (res.stderr || '').replace(/\r\n/g, '\n')
  };
}

function printFailure(step) {
  console.error(`FAIL verify:quiet [${step.name}] (exit ${step.status}, ${(step.ms / 1000).toFixed(2)}s):`);
  const lines = `${step.stderr}\n${step.stdout}`.split('\n').filter(Boolean);
  const relevant = lines.filter((l) => /\[FAIL\]|AssertionError|Error:|FAIL|FALH|^\s+at\s+/i.test(l));
  const slice = (relevant.length > 0 ? relevant : lines.slice(-30)).slice(0, 40);
  for (const line of slice) console.error(`  ${line}`);
}

const tscBin = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
const steps = [
  { name: 'typecheck', args: [tscBin, '--noEmit'] },
  { name: 'typecheck:science', args: [tscBin, '-p', 'tsconfig.science.json', '--noEmit'] },
  { name: 'typecheck:sw', args: [tscBin, '-p', 'tsconfig.sw.json', '--noEmit'] },
  { name: 'typecheck:scripts', args: [tscBin, '-p', 'tsconfig.scripts.json', '--noEmit'] },
  { name: 'typecheck:tests', args: [tscBin, '-p', 'tsconfig.tests.json', '--noEmit'] },
  { name: 'typecheck:gas', args: ['scripts/typecheck-gas.mjs'] },
  { name: 'build', args: ['scripts/build.mjs'] },
  { name: 'test', args: ['scripts/test.mjs'] }
];
if (includeE2E) {
  steps.push({ name: 'e2e', args: ['tests/e2e-browser.mjs'] });
}

const results = {};
for (const step of steps) {
  if (step.name.startsWith('typecheck') && !fs.existsSync(tscBin)) {
    console.error('FAIL verify:quiet [typecheck]: TypeScript not installed. Run: npm ci');
    process.exit(1);
  }
  const res = runStep(step.name, step.args);
  results[step.name] = res;
  if (!res.ok) {
    printFailure(res);
    process.exit(res.status || 1);
  }
}

const distPath = path.join(ROOT, 'dist', 'index.html');
const distKb = fs.existsSync(distPath) ? `${(fs.statSync(distPath).size / 1024).toFixed(1)}KB` : '?';
const mPass = results.test.stdout.match(/Summary:\s*(\d+)\s+passed,\s*(\d+)\s+failed/i);
const testSummary = mPass ? `${mPass[1]}/${Number(mPass[1]) + Number(mPass[2])} PASS` : 'PASS';
const e2eSummary = includeE2E ? ' | e2e=PASS' : '';
const sec = ((Date.now() - t0) / 1000).toFixed(2);

const typecheckCount = steps.filter((s) => s.name.startsWith('typecheck')).length;
console.log(`OK verify:quiet | typecheck=OK(${typecheckCount}/${typecheckCount}) | build=OK (${distKb}) | tests=${testSummary}${e2eSummary} | ${sec}s`);
