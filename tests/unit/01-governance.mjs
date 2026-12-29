import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { generateMapaMarkdown } from '../../scripts/generate-mapa.mjs';
import { syncSchema } from '../../scripts/sync-schema.mjs';
import {
  ROOT,
  walkFiles,
  assertPureAsciiFile,
  extractMainScript,
  extractFunctionMap,
  loadSchemaFromFile,
  readSrc
} from './_helpers.mjs';

export function register(test) {
  // 1. Governance: scripts/test.mjs and tests/unit/*.mjs must be pure ASCII and <= 800 lines
  test('Governance: scripts/test.mjs and tests/unit/*.mjs are pure ASCII and <= 800 lines', () => {
    const runnerPath = path.join(ROOT, 'scripts', 'test.mjs');
    const unitFiles = walkFiles(path.join(ROOT, 'tests', 'unit')).filter(f => f.endsWith('.mjs'));
    const allTestFiles = [runnerPath, ...unitFiles];
    assert.ok(unitFiles.length >= 5, `Expected modular unit test files, found ${unitFiles.length}`);
    for (const file of allTestFiles) {
      assertPureAsciiFile(file);
      const lines = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n').length;
      const rel = path.relative(ROOT, file);
      assert.ok(lines <= 800, `${rel} has ${lines} lines (max 800)`);
    }
  });

  // 2. Governance: src/ file ceiling (<= 1300 lines per file)
  test('Governance: every file in src/ is <= 1300 lines', () => {
    const srcFiles = walkFiles(path.join(ROOT, 'src')).filter(f => !/\.(png|jpg|jpeg|webp|ico)$/i.test(f));
    assert.ok(srcFiles.length >= 10, `Expected modular src/ files, found ${srcFiles.length}`);
    for (const file of srcFiles) {
      const lines = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n').length;
      const rel = path.relative(ROOT, file);
      assert.ok(lines <= 1300, `${rel} has ${lines} lines (max 1300)`);
    }
  });

  // 3. Governance: SCHEMA_PL40 v3.0.0 auto-synced and unified App version 3.7.0 across repo
  test('Governance: SCHEMA_PL40 v3.0.0 auto-synced and unified App version 3.7.0 across package, schema, SW, UI, CHANGELOG', () => {
    const pkg = JSON.parse(readSrc('package.json'));
    assert.equal(pkg.version, '3.7.0');
    assert.ok(String(pkg.engines && pkg.engines.node || '').includes('24'), 'engines.node must require Node 24');
    assert.ok(String(pkg.scripts.typecheck || '').includes('tsc --noEmit'), 'package.json typecheck must run base strict tsc');
    assert.ok(!String(pkg.scripts.typecheck || '').includes('tsconfig.strict.json'), 'package.json typecheck must not reference obsolete tsconfig.strict.json');
    assert.ok(String(pkg.scripts.typecheck || '').includes('tsconfig.science.json'), 'package.json typecheck must run tsconfig.science.json');
    assert.ok(String(pkg.scripts.typecheck || '').includes('tsconfig.sw.json'), 'package.json typecheck must run tsconfig.sw.json');
    assert.ok(String(pkg.scripts.typecheck || '').includes('tsconfig.scripts.json'), 'package.json typecheck must run tsconfig.scripts.json');
    assert.ok(String(pkg.scripts.typecheck || '').includes('tsconfig.tests.json'), 'package.json typecheck must run tsconfig.tests.json');
    assert.ok(String(pkg.scripts.typecheck || '').includes('scripts/typecheck-gas.mjs'), 'package.json typecheck must run scripts/typecheck-gas.mjs');
    assert.equal(pkg.scripts.smoke, 'node scripts/smoke-check.mjs', 'package.json must expose smoke script');
    assert.ok(String(pkg.scripts.verify || '').includes('npm run typecheck'), 'npm run verify must enforce typecheck');
    assert.ok(pkg.devDependencies && /^\d+\.\d+\.\d+$/.test(pkg.devDependencies.typescript), 'typescript devDependency must be exact-pinned');
    assert.equal(pkg.dependencies, undefined, 'Runtime dependencies must stay empty (Zero-CDN bundle)');

    const schemaSyncCheck = syncSchema({ checkOnly: true });
    assert.equal(schemaSyncCheck.inSync, true, 'SCHEMA_PL40 in Code.gs diverged from src/data/schema.js. Run: npm run schema:sync');

    const schemaSrc = readSrc('src/data/schema.js');
    assert.ok(schemaSrc.includes("const APP_VERSION = '3.7.0';"), 'APP_VERSION in schema.js must match package.json 3.7.0');

    const frontSchema = loadSchemaFromFile('src/data/schema.js');
    const gasSchema = loadSchemaFromFile('apps-script/Code.gs');
    assert.deepEqual(frontSchema, gasSchema);
    assert.equal(frontSchema.version, '3.0.0');
    assert.equal(frontSchema.spreadsheetId, undefined, 'Public SCHEMA_PL40 must not leak spreadsheetId');
    assert.equal(frontSchema.tables.hipertrofia.sheet, 'Hipertrofia');
    assert.equal(frontSchema.tables.hipertrofia.minDataRow, 2);
    assert.equal(frontSchema.tables.hipertrofia.columns.length, 10);
    assert.equal(frontSchema.tables.sessoes.sheet, 'Sessoes');
    assert.equal(frontSchema.tables.sessoes.columns.length, 7);
    assert.equal(frontSchema.tables.hiit4x4.sheet, 'HIIT');
    assert.equal(frontSchema.tables.hiit4x4.columns.length, 15);
    assert.equal(frontSchema.tables.zona2.sheet, 'Zona2');
    assert.equal(frontSchema.tables.zona2.columns.length, 14);
    assert.equal(frontSchema.tables.impedancia.sheet, 'Impedancia');
    assert.equal(frontSchema.tables.impedancia.columns.length, 9);
    assert.equal(frontSchema.tables.prontidao.sheet, 'Prontidao');
    assert.equal(frontSchema.tables.prontidao.columns.length, 8);
    assert.equal(frontSchema.legacyV2.tables.hipertrofia.startCol, 2);
    assert.equal(frontSchema.legacyV2.tables.hipertrofia.minDataRow, 10);
    assert.equal(frontSchema.legacyV2.tables.hiit4x4.startCol, 10);
    assert.equal(frontSchema.legacyV2.tables.zona2.startCol, 18);
    assert.equal(frontSchema.legacyV2.tables.impedancia.minDataRow, 2);

    const shellHtml = readSrc('src/ui/shell.html');
    const modalsHtml = readSrc('src/ui/modals.html');
    assert.ok(shellHtml.includes(`v${pkg.version}`), `UI shell must display unified version v${pkg.version}`);
    assert.ok(modalsHtml.includes(`v${pkg.version}`), `UI modals must display unified version v${pkg.version}`);
    const changelog = readSrc('CHANGELOG.md');
    assert.ok(changelog.includes(`## [${pkg.version}]`), `CHANGELOG.md must document release ${pkg.version}`);
    const distSw = fs.readFileSync(path.join(ROOT, 'dist', 'sw.js'), 'utf8');
    const escapedVer = pkg.version.replace(/\./g, '\\.');
    assert.ok(new RegExp(`pulselift40-shell-${escapedVer}-[0-9a-f]{8}`).test(distSw), 'dist/sw.js must carry versioned build hash cache name');
  });

  // 4. Governance: dist/index.html hygiene, CSP, no Code.gs embedded, no window.name, no gviz, no token= in URL
  test('Build artifact & security hygiene: CSP meta, no Code.gs in dist, zero window.name/gviz/token=', () => {
    const distPath = path.join(ROOT, 'dist', 'index.html');
    assert.ok(fs.existsSync(distPath), 'dist/index.html missing (run npm run build)');
    const html = fs.readFileSync(distPath, 'utf8');
    assert.ok(html.includes('GENERATED FILE: dist/index.html'), 'Missing generated file banner');
    assert.ok(html.startsWith('<!DOCTYPE html>'), 'Must start with <!DOCTYPE html>');
    assert.ok(html.trimEnd().endsWith('</html>'), 'Must end with </html>');
    assert.ok(!html.includes('/* __INJECT_CSS__ */'), 'Unreplaced CSS placeholder');
    assert.ok(!html.includes('/* __INJECT_JS__ */'), 'Unreplaced JS placeholder');
    assert.ok(!html.includes('<!-- __INJECT_CSP__ -->'), 'Unreplaced CSP placeholder');
    assert.ok(!html.includes('__INJECT_APPS_SCRIPT_JSON__'), 'Unreplaced Apps Script placeholder');
    assert.ok(!/mode:\s*['"]no-cors['"]/.test(html), 'Forbidden mode: no-cors found');

    // 5.2 CSP meta tag checks
    assert.ok(html.includes('http-equiv="Content-Security-Policy"'), 'Missing CSP meta tag');
    assert.ok(html.includes("default-src 'self'"), 'CSP missing default-src self');
    assert.ok(html.includes('connect-src \'self\' https://script.google.com https://script.googleusercontent.com'), 'CSP missing connect-src whitelist');
    assert.ok(html.includes("img-src 'self' data: blob:"), 'CSP missing img-src');
    assert.ok(html.includes("base-uri 'none'"), 'CSP missing base-uri none');
    assert.ok(html.includes("form-action 'none'"), 'CSP missing form-action none');
    assert.ok(html.includes("object-src 'none'"), 'CSP missing object-src none');

    // 5.10 Code.gs must not be embedded in dist/index.html
    assert.ok(!html.includes('function doGet('), 'Code.gs must not be embedded in dist/index.html');
    assert.ok(html.includes('apps-script/Code.gs'), 'UI must link to apps-script/Code.gs in repo');

    // 5.3 No token= in query strings, 5.9 no window.name or #pl40= hash persistence, P.2 no gviz
    const srcFiles = walkFiles(path.join(ROOT, 'src')).filter(f => !/\.(png|jpg|jpeg|webp|ico)$/i.test(f));
    for (const f of srcFiles) {
      const content = fs.readFileSync(f, 'utf8');
      const rel = path.relative(ROOT, f);
      assert.ok(!content.includes("toISOString().split('T')[0]"), `UTC date bug found in ${rel}`);
      assert.ok(!/\bwindow\.name\b/.test(content), `Forbidden window.name found in ${rel}`);
      assert.ok(!content.includes('#pl40='), `Forbidden location.hash health snapshot found in ${rel}`);
      assert.ok(!/gviz/i.test(content), `Dead gviz reference found in ${rel}`);
      assert.ok(!/[?&]token=/.test(content), `Token in query string found in ${rel}`);
    }
    assert.ok(!/[?&]token=/.test(html), 'Token in query string found in dist/index.html');

    const frontOnlySrc = srcFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n');
    assert.ok(!/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}/.test(frontOnlySrc), 'Personal webhook URL must not be hardcoded in src/');
    assert.ok(!/spreadsheets\/d\/[A-Za-z0-9_-]{20,}/.test(frontOnlySrc), 'Personal spreadsheetId must not be hardcoded in src/');

    const { js } = extractMainScript(html);
    new Function(js);

    const fnMap = extractFunctionMap(js);
    const dups = Object.entries(fnMap).filter(([, arr]) => arr.length > 1);
    assert.equal(dups.length, 0, `Duplicate functions found: ${JSON.stringify(dups)}`);

    const handlerRe = /\bon(?:click|change|input|submit|keydown|keyup)="([^"]+)"/g;
    const missing = [];
    let m;
    while ((m = handlerRe.exec(html)) !== null) {
      const call = m[1].match(/^([A-Za-z0-9_$]+)\s*\(/);
      if (call && call[1] !== 'if' && !fnMap[call[1]]) {
        missing.push(call[1]);
      }
    }
    assert.deepEqual(missing, [], `Missing inline handlers: ${missing.join(', ')}`);
  });

  // 5. Governance: 7 inviolable negative constraints
  test('Product rules: all 7 strict negative constraints hold in dist/index.html', () => {
    const html = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
    assert.ok(!/AudioContext|webkitAudioContext|new Audio|playSound/i.test(html), 'Forbidden Audio API found');
    assert.ok(!/restTimer|startTimer|janela de almo/i.test(html), 'Forbidden rest timer / lunch window found');
    assert.ok(!/2[.,]5\s*kg|adjustWeight\([^,]+,\s*-?2\.5/i.test(html), 'Forbidden 2.5 kg increment found');
    assert.ok(!/Bi-set\s*[^\w\s]\s*\d/i.test(html), 'Forbidden Bi-set counter badge found');
    assert.ok(!/setInterval\s*\(/i.test(html), 'Forbidden setInterval found in dist/index.html');
    assert.ok(!/<header[^>]*\b(sticky|fixed)\b/i.test(html), 'Header must be static (relative), never sticky/fixed');
    assert.ok(/overflow-x:\s*clip/.test(html), 'Missing overflow-x: clip');
    assert.ok(!/overflow-x:\s*hidden/.test(html), 'Forbidden overflow-x: hidden found');
  });

  // 6. Governance (Wave 6): P.8 auto-generated MAPA.md, P.9 @ts-check in src/core/, 6.1 single / 30, 6.3 zero 166, 6.11 no hrr60 < 60
  test('Governance Wave 6: MAPA.md up to date, @ts-check in core/, single estimate1RM, zero 166, clean HRR60', () => {
    // P.8: docs/MAPA.md must match scripts/generate-mapa.mjs output
    const currentMapa = readSrc('docs/MAPA.md').replace(/\r\n/g, '\n');
    const expectedMapa = generateMapaMarkdown();
    assert.equal(currentMapa, expectedMapa, 'docs/MAPA.md is out of date. Run: npm run mapa');

    // P.9 / Wave 12: every app bundle JS file in src/{data,core,ui,charts}/ must opt into // @ts-check
    const checkedDirs = ['data', 'core', 'ui', 'charts'];
    let checkedCount = 0;
    for (const dirName of checkedDirs) {
      const dirFiles = walkFiles(path.join(ROOT, 'src', dirName)).filter(f => f.endsWith('.js'));
      checkedCount += dirFiles.length;
      for (const f of dirFiles) {
        const content = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
        const rel = path.relative(ROOT, f);
        assert.ok(content.startsWith('// @ts-check'), `${rel} must start with // @ts-check`);
      }
    }
    assert.ok(checkedCount >= 24, `Expected >= 24 @ts-check JS modules in src/, found ${checkedCount}`);
    const tsconfig = JSON.parse(readSrc('tsconfig.json'));
    assert.equal(tsconfig.compilerOptions.checkJs, true, 'tsconfig.json must enable checkJs');
    assert.equal(tsconfig.compilerOptions.noEmit, true, 'tsconfig.json must enable noEmit');
    assert.ok(Array.isArray(tsconfig.include) && tsconfig.include.includes('src/ui/*.js') && tsconfig.include.includes('src/charts/*.js') && tsconfig.include.includes('src/data/*.js'), 'tsconfig.json must cover data, core, ui, and charts');

    // 6.1: / 30 appears in exactly one place across all of src/ (estimate1RM in physiology.js)
    const srcCodeFiles = walkFiles(path.join(ROOT, 'src')).filter(f => /\.(js|html)$/.test(f));
    const div30Hits = [];
    const literal166Hits = [];
    for (const f of srcCodeFiles) {
      const lines = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').split('\n');
      const rel = path.relative(ROOT, f).replace(/\\/g, '/');
      lines.forEach((line, idx) => {
        if (line.includes('/ 30')) div30Hits.push(`${rel}:L${idx + 1}`);
        if (/\b166\b/.test(line)) literal166Hits.push(`${rel}:L${idx + 1}`);
      });
    }
    assert.equal(div30Hits.length, 1, `Expected exactly 1 '/ 30' in src/ (estimate1RM), found: ${div30Hits.join(', ')}`);
    assert.ok(div30Hits[0].startsWith('src/core/physiology.js:'), `Single '/ 30' must live in src/core/physiology.js, found ${div30Hits[0]}`);
    assert.deepEqual(literal166Hits, [], `Hardcoded 166 bpm must not appear in src/: ${literal166Hits.join(', ')}`);

    // 6.11: ambiguous HRR60 heuristic removed
    const physioSrc = readSrc('src/core/physiology.js');
    assert.ok(!/hrr60\s*<\s*60/.test(physioSrc), 'Ambiguous hrr60 < 60 heuristic must be removed from physiology.js');
  });
}
