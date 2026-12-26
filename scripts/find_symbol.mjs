#!/usr/bin/env node
/**
 * Localizador cirurgico de simbolos e secoes — `npm run index:find -- <termo>`
 * Escaneia src/, apps-script/, scripts/ e tests/ ao vivo (<30 ms), sem arquivo gerado.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEARCH_DIRS = ['src', 'apps-script', 'scripts', 'tests'];
const ALLOWED_EXT = new Set(['.js', '.mjs', '.gs', '.html', '.css']);
const MAX_RESULTS = 35;

const rawArgs = process.argv.slice(2).filter(Boolean);
const term = rawArgs.join(' ').trim();

if (!term) {
  console.log('Uso: npm run index:find -- <termo>  (ex.: computeMotorReadinessScore, sheetsConfigModal, Deload)');
  process.exit(0);
}

const needle = term.toLowerCase();

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(full));
    } else if (ALLOWED_EXT.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

const symbolMatches = [];
const textMatches = [];

for (const sub of SEARCH_DIRS) {
  for (const full of walk(path.join(ROOT, sub))) {
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    const lines = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.toLowerCase().includes(needle)) continue;
      const trimmed = line.trim();
      const ln = i + 1;
      const isSymbol =
        /^(?:export\s+)?(?:async\s+)?function\s+/.test(trimmed) ||
        /^(?:const|let|var)\s+[A-Za-z0-9_$]+\s*=/.test(trimmed) ||
        /^test\s*\(/.test(trimmed) ||
        /\bid="[^"]+"/.test(trimmed) ||
        /^<!--.*-->$/.test(trimmed) ||
        /^\/\//.test(trimmed);

      const entry = `${rel}:L${ln} | ${trimmed.slice(0, 100)}`;
      if (isSymbol) symbolMatches.push(entry);
      else textMatches.push(entry);
    }
  }
}

const combined = [...symbolMatches, ...textMatches];
if (combined.length === 0) {
  console.log(`Nenhum resultado para "${term}".`);
  process.exit(0);
}

const shown = combined.slice(0, MAX_RESULTS);
for (const row of shown) console.log(row);
if (combined.length > MAX_RESULTS) {
  console.log(`... (+${combined.length - MAX_RESULTS} ocorrencias; refine o termo)`);
}
