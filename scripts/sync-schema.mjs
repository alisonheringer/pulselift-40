import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const SCHEMA_SRC_PATH = path.join(ROOT, 'src', 'data', 'schema.js');
const CODE_GS_PATH = path.join(ROOT, 'apps-script', 'Code.gs');
const BEGIN_MARKER = '// <SCHEMA_PL40:BEGIN>';
const END_MARKER = '// <SCHEMA_PL40:END>';

export function readFrontSchema() {
  const code = fs.readFileSync(SCHEMA_SRC_PATH, 'utf8');
  const sandbox = {};
  vm.runInNewContext(`${code}\nthis.__EXPORT_SCHEMA__ = JSON.stringify(SCHEMA_PL40);`, sandbox);
  return JSON.parse(sandbox.__EXPORT_SCHEMA__);
}

export function formatGasSchemaBlock(schemaObj) {
  const serialized = JSON.stringify(schemaObj, null, 2);
  return `${BEGIN_MARKER}\nvar SCHEMA_PL40 = ${serialized};\n${END_MARKER}`;
}

export function syncSchema({ checkOnly = false } = {}) {
  const schemaObj = readFrontSchema();
  const expectedBlock = formatGasSchemaBlock(schemaObj);
  const rawGas = fs.readFileSync(CODE_GS_PATH, 'utf8');
  const hasCRLF = rawGas.includes('\r\n');
  const normalizedGas = rawGas.replace(/\r\n/g, '\n');

  const startIdx = normalizedGas.indexOf(BEGIN_MARKER);
  const endIdx = normalizedGas.indexOf(END_MARKER);
  if (startIdx < 0 || endIdx < 0 || endIdx < startIdx) {
    throw new Error(`Missing ${BEGIN_MARKER} ... ${END_MARKER} markers in apps-script/Code.gs`);
  }

  const currentBlock = normalizedGas.slice(startIdx, endIdx + END_MARKER.length);
  const inSync = currentBlock === expectedBlock;

  if (checkOnly) {
    return { inSync, version: schemaObj.version, currentBlock, expectedBlock };
  }

  if (!inSync) {
    const updated =
      normalizedGas.slice(0, startIdx) +
      expectedBlock +
      normalizedGas.slice(endIdx + END_MARKER.length);
    fs.writeFileSync(CODE_GS_PATH, hasCRLF ? updated.replace(/\n/g, '\r\n') : updated, 'utf8');
  }

  return { inSync, updated: !inSync, version: schemaObj.version };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const checkOnly = process.argv.includes('--check');
  const res = syncSchema({ checkOnly });
  if (checkOnly) {
    if (!res.inSync) {
      console.error('SCHEMA_PL40 in apps-script/Code.gs is out of sync with src/data/schema.js. Run: npm run schema:sync');
      process.exit(1);
    }
    console.log(`SCHEMA_PL40 v${res.version} is in sync.`);
  } else {
    console.log(res.updated
      ? `Synced SCHEMA_PL40 v${res.version} into apps-script/Code.gs.`
      : `SCHEMA_PL40 v${res.version} already up to date in apps-script/Code.gs.`);
  }
}
