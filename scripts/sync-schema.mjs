import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { buildGas } from './build-gas.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const SCHEMA_SRC_PATH = path.join(ROOT, 'src', 'data', 'schema.js');
const GAS_SCHEMA_SRC_PATH = path.join(ROOT, 'gas-src', '01-schema-config.gs');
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
  const rawGasMod = fs.readFileSync(GAS_SCHEMA_SRC_PATH, 'utf8');
  const hasCRLF = rawGasMod.includes('\r\n');
  const normalizedGasMod = rawGasMod.replace(/\r\n/g, '\n');

  const startIdx = normalizedGasMod.indexOf(BEGIN_MARKER);
  const endIdx = normalizedGasMod.indexOf(END_MARKER);
  if (startIdx < 0 || endIdx < 0 || endIdx < startIdx) {
    throw new Error(`Missing ${BEGIN_MARKER} ... ${END_MARKER} markers in apps-script/src/01-schema-config.gs`);
  }

  const currentBlock = normalizedGasMod.slice(startIdx, endIdx + END_MARKER.length);
  const schemaModInSync = currentBlock === expectedBlock;

  if (checkOnly) {
    const gasBuild = buildGas({ checkOnly: true });
    return {
      inSync: schemaModInSync && gasBuild.inSync,
      schemaModInSync,
      gasBuildInSync: gasBuild.inSync,
      version: schemaObj.version,
      currentBlock,
      expectedBlock
    };
  }

  if (!schemaModInSync) {
    const updated =
      normalizedGasMod.slice(0, startIdx) +
      expectedBlock +
      normalizedGasMod.slice(endIdx + END_MARKER.length);
    fs.writeFileSync(GAS_SCHEMA_SRC_PATH, hasCRLF ? updated.replace(/\n/g, '\r\n') : updated, 'utf8');
  }

  const gasBuild = buildGas({ checkOnly: false });
  return {
    inSync: schemaModInSync && gasBuild.inSync,
    updated: !schemaModInSync || gasBuild.updated,
    version: schemaObj.version
  };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const checkOnly = process.argv.includes('--check');
  const res = syncSchema({ checkOnly });
  if (checkOnly) {
    if (!res.inSync) {
      console.error('SCHEMA_PL40 or apps-script/Code.gs is out of sync. Run: npm run schema:sync');
      process.exit(1);
    }
    console.log(`SCHEMA_PL40 v${res.version} and apps-script/Code.gs are in sync.`);
  } else {
    console.log(res.updated
      ? `Synced SCHEMA_PL40 v${res.version} and assembled apps-script/Code.gs.`
      : `SCHEMA_PL40 v${res.version} and apps-script/Code.gs already up to date.`);
  }
}
