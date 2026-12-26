import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

  // 3. Governance: SCHEMA_PL40 synchronized and unified version 2.1.0 across repo
  test('Governance: SCHEMA_PL40 synchronized and unified version 2.1.0 across package, schema, SW, UI', () => {
    const pkg = JSON.parse(readSrc('package.json'));
    assert.equal(pkg.version, '2.1.0');
    assert.ok(String(pkg.engines && pkg.engines.node || '').includes('24'), 'engines.node must require Node 24');

    const frontSchema = loadSchemaFromFile('src/data/schema.js');
    const gasSchema = loadSchemaFromFile('apps-script/Code.gs');
    assert.deepEqual(frontSchema, gasSchema);
    assert.equal(frontSchema.version, '2.1.0');
    assert.equal(frontSchema.spreadsheetId, undefined, 'Public SCHEMA_PL40 must not leak spreadsheetId');
    assert.equal(frontSchema.tables.hipertrofia.startCol, 2);
    assert.equal(frontSchema.tables.hipertrofia.minDataRow, 10);
    assert.equal(frontSchema.tables.hiit4x4.startCol, 10);
    assert.equal(frontSchema.tables.hiit4x4.columns.length, 7);
    assert.equal(frontSchema.tables.zona2.startCol, 18);
    assert.equal(frontSchema.tables.zona2.columns.length, 7);
    assert.equal(frontSchema.tables.impedancia.startCol, 1);
    assert.equal(frontSchema.tables.impedancia.minDataRow, 2);
    assert.equal(frontSchema.tables.impedancia.columns.length, 8);

    const shellHtml = readSrc('src/ui/shell.html');
    assert.ok(shellHtml.includes('v2.1.0'), 'UI shell must display unified version v2.1.0');
    const distSw = fs.readFileSync(path.join(ROOT, 'dist', 'sw.js'), 'utf8');
    assert.ok(/pulselift40-shell-2\.1\.0-[0-9a-f]{8}/.test(distSw), 'dist/sw.js must carry versioned build hash cache name');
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
}
