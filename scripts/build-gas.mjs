#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

export const GAS_SRC_DIR = path.join(ROOT, 'gas-src');
export const GAS_OUT_PATH = path.join(ROOT, 'apps-script', 'Code.gs');
export const MAX_LINES_PER_GAS_MODULE = 800;

export const GAS_MODULES = [
  '01-schema-config.gs',
  '02-storage-v3.gs',
  '03-sync-and-migration.gs',
  '04-handlers.gs',
  '05-dashboard-and-backup.gs',
  '06-garmin-sync.gs'
];

/**
 * Assemble deterministic `apps-script/Code.gs` from modular `gas-src/*.gs` files.
 * Keeps `apps-script/` and `.claspignore` strictly limited to `Code.gs` and `appsscript.json`.
 */
export function assembleGasCode() {
  const parts = [];
  for (const mod of GAS_MODULES) {
    const fullPath = path.join(GAS_SRC_DIR, mod);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Missing GAS module: gas-src/${mod}`);
    }
    const content = fs.readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n').trimEnd();
    const lineCount = content.split('\n').length;
    if (lineCount > MAX_LINES_PER_GAS_MODULE) {
      throw new Error(`Governance violation: gas-src/${mod} has ${lineCount} lines (limit ${MAX_LINES_PER_GAS_MODULE})`);
    }
    parts.push(`// === GAS MODULE: gas-src/${mod} ===\n${content}`);
  }
  const header = '// GENERATED FILE: apps-script/Code.gs - edit modules in gas-src/*.gs and run npm run build\n';
  return `${header}\n${parts.join('\n\n')}\n`;
}

/**
 * @param {{ checkOnly?: boolean }} [options]
 */
export function buildGas({ checkOnly = false } = {}) {
  const expected = assembleGasCode();
  const current = fs.existsSync(GAS_OUT_PATH)
    ? fs.readFileSync(GAS_OUT_PATH, 'utf8').replace(/\r\n/g, '\n')
    : '';
  const inSync = current === expected;

  if (checkOnly) {
    return { inSync, updated: false, modules: GAS_MODULES.length, lines: expected.split('\n').length - 1 };
  }

  if (!inSync) {
    fs.writeFileSync(GAS_OUT_PATH, expected, 'utf8');
  }
  return { inSync, updated: !inSync, modules: GAS_MODULES.length, lines: expected.split('\n').length - 1 };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const checkOnly = process.argv.includes('--check');
  const res = buildGas({ checkOnly });
  if (checkOnly) {
    if (!res.inSync) {
      console.error('apps-script/Code.gs is out of sync with apps-script/src/*.gs. Run: npm run build');
      process.exit(1);
    }
    console.log(`apps-script/Code.gs is in sync (${res.modules} modules, ${res.lines} lines).`);
  } else {
    console.log(res.updated
      ? `Assembled apps-script/Code.gs from ${res.modules} modules (${res.lines} lines).`
      : `apps-script/Code.gs already up to date (${res.modules} modules, ${res.lines} lines).`);
  }
}
