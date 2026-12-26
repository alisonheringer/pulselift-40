import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT = path.resolve(__dirname, '..', '..');

export function walkFiles(dirPath) {
  const out = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

export function assertPureAsciiFile(filePath) {
  const buf = fs.readFileSync(filePath);
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] > 0x7f) {
      throw new Error(`Non-ASCII byte 0x${buf[i].toString(16)} at offset ${i} in ${path.relative(ROOT, filePath)}`);
    }
  }
}

export function extractMainScript(htmlText) {
  const lines = htmlText.replace(/\r\n/g, '\n').split('\n');
  const startIdx = lines.findIndex((l, i) => i > 100 && /<script>/.test(l));
  const endIdx = lines.lastIndexOf('  </script>');
  assert.ok(startIdx > 0 && endIdx > startIdx, 'Main <script> block not found');
  return {
    lines,
    startIdx,
    endIdx,
    js: lines.slice(startIdx + 1, endIdx).join('\n')
  };
}

export function extractFunctionMap(jsText) {
  const map = {};
  const lines = jsText.split('\n');
  lines.forEach((line, idx) => {
    const m = line.match(/^\s*(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/);
    if (m) {
      if (!map[m[1]]) map[m[1]] = [];
      map[m[1]].push(idx + 1);
    }
  });
  return map;
}

export function loadSchemaFromFile(relPath) {
  const code = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const sandbox = {};
  vm.runInNewContext(`${code}\nthis.__EXPORT_SCHEMA__ = JSON.stringify(SCHEMA_PL40);`, sandbox);
  return JSON.parse(sandbox.__EXPORT_SCHEMA__);
}

export function cloneRealm(value) {
  return JSON.parse(JSON.stringify(value));
}

export function readSrc(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}
