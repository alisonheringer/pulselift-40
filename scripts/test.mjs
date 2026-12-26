import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`[FAIL] ${name}`);
    console.error(`       ${err.message}`);
    failed++;
  }
}

function walkFiles(dirPath) {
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

function extractMainScript(htmlText) {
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

function extractFunctionMap(jsText) {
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

function loadSchemaFromFile(relPath) {
  const code = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const sandbox = {};
  vm.runInNewContext(`${code}\nthis.__EXPORT_SCHEMA__ = JSON.stringify(SCHEMA_PL40);`, sandbox);
  return JSON.parse(sandbox.__EXPORT_SCHEMA__);
}

function cloneRealm(value) {
  return JSON.parse(JSON.stringify(value));
}

// 1. Governance: scripts/test.mjs must be pure ASCII
test('Governance: scripts/test.mjs is pure ASCII', () => {
  const buf = fs.readFileSync(__filename);
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] > 0x7f) {
      throw new Error(`Non-ASCII byte 0x${buf[i].toString(16)} at offset ${i}`);
    }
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

// 3. Governance: SCHEMA_PL40 synchronized between src/data/schema.js and apps-script/Code.gs
test('Governance: SCHEMA_PL40 is synchronized across front-end and Apps Script', () => {
  const frontSchema = loadSchemaFromFile('src/data/schema.js');
  const gasSchema = loadSchemaFromFile('apps-script/Code.gs');
  assert.deepEqual(frontSchema, gasSchema);
  assert.equal(frontSchema.version, '2.0.0');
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
});

// 4. Governance: dist/index.html exists, valid JS syntax, zero duplicates, zero no-cors, zero UTC split bug
test('Build artifact: dist/index.html is valid, free of duplicates, no-cors, and UTC date bugs', () => {
  const distPath = path.join(ROOT, 'dist', 'index.html');
  assert.ok(fs.existsSync(distPath), 'dist/index.html missing (run npm run build)');
  const html = fs.readFileSync(distPath, 'utf8');
  assert.ok(html.includes('GENERATED FILE: dist/index.html'), 'Missing generated file banner');
  assert.ok(html.startsWith('<!DOCTYPE html>'), 'Must start with <!DOCTYPE html>');
  assert.ok(html.trimEnd().endsWith('</html>'), 'Must end with </html>');
  assert.ok(!html.includes('/* __INJECT_CSS__ */'), 'Unreplaced CSS placeholder');
  assert.ok(!html.includes('/* __INJECT_JS__ */'), 'Unreplaced JS placeholder');
  assert.ok(!html.includes('__INJECT_APPS_SCRIPT_JSON__'), 'Unreplaced Apps Script placeholder');
  assert.ok(!/mode:\s*['"]no-cors['"]/.test(html), 'Forbidden mode: no-cors found');

  // Check zero toISOString().split('T')[0] in src/
  for (const f of walkFiles(path.join(ROOT, 'src'))) {
    const content = fs.readFileSync(f, 'utf8');
    assert.ok(!content.includes("toISOString().split('T')[0]"), `UTC date bug found in ${path.relative(ROOT, f)}`);
  }

  // Privacy hygiene for public GitHub Pages (outside the copied Apps Script fallback)
  const frontOnlySrc = walkFiles(path.join(ROOT, 'src'))
    .map(f => fs.readFileSync(f, 'utf8'))
    .join('\n');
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
  assert.ok(!/setInterval\s*\([^)]*60000|60\s*\*\s*1000/i.test(html), 'Forbidden 60s polling loop found');
  assert.ok(!/<header[^>]*\b(sticky|fixed)\b/i.test(html), 'Header must be static (relative), never sticky/fixed');
  assert.ok(/overflow-x:\s*clip/.test(html), 'Missing overflow-x: clip');
  assert.ok(!/overflow-x:\s*hidden/.test(html), 'Forbidden overflow-x: hidden found');
});

// 6. Parity check against canonical 96 legacy functions (CI + local monolith oracle)
test('Refactor parity: all 96 functions from legacy monolith exist in dist/index.html', () => {
  const oraclePath = path.join(ROOT, 'scripts', 'legacy-functions.json');
  assert.ok(fs.existsSync(oraclePath), 'Canonical legacy function oracle missing at scripts/legacy-functions.json');
  const canonicalFns = JSON.parse(fs.readFileSync(oraclePath, 'utf8'));
  assert.equal(canonicalFns.length, 96, `Expected 96 legacy functions in oracle, found ${canonicalFns.length}`);

  const distHtml = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
  const distFns = new Set(Object.keys(extractFunctionMap(extractMainScript(distHtml).js)));
  const missing = canonicalFns.filter(fn => !distFns.has(fn));
  assert.deepEqual(missing, [], `Functions lost during modularization: ${missing.join(', ')}`);

  const legacyPath = path.join(ROOT, 'docs', 'archive', 'v0-monolith', 'apple_fitness_performance_tracker.html');
  if (!process.env.CI) {
    assert.ok(fs.existsSync(legacyPath), 'Local legacy monolith missing at docs/archive/v0-monolith/apple_fitness_performance_tracker.html');
  }
  if (fs.existsSync(legacyPath)) {
    const legacyHtml = fs.readFileSync(legacyPath, 'utf8');
    const legacyFns = Object.keys(extractFunctionMap(extractMainScript(legacyHtml).js));
    assert.deepEqual(legacyFns, canonicalFns, 'Canonical oracle scripts/legacy-functions.json drifted from local legacy monolith');
  }
});

// 7. Pure domain unit tests (progression, BRT local date, Zone 2 metrics, payloads)
test('Unit tests: progression, BRT local date, Zone 2 metrics, and 4 payload contracts', () => {
  const schemaSrc = fs.readFileSync(path.join(ROOT, 'src', 'data', 'schema.js'), 'utf8');
  const utilsSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'utils.js'), 'utf8');
  const physioSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'physiology.js'), 'utf8');
  const persistSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'persistence.js'), 'utf8');
  const syncSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'sync.js'), 'utf8')
    .replace('__INJECT_APPS_SCRIPT_JSON__', '""');

  const fakeInputs = {
    workoutDate: { value: '2026-11-27' },
    hiitDate: { value: '2026-11-27' },
    hiitSpeedTiro: { value: '11.8' },
    hiitSpeedDesc: { value: '8.5' },
    hiitFcMedia: { value: '162' },
    hiitFcFinal: { value: '165' },
    hiitHrr60: { value: '135' },
    hiitNotes: { value: 'Esteira 1%' },
    z2Date: { value: '2026-11-27' },
    z2Dist: { value: '5.0' },
    z2Speed: { value: '10.4' },
    z2Fc: { value: '138' },
    z2FcMax: { value: '144' },
    z2Notes: { value: 'Karvonen limpa' },
    bioDate: { value: '2026-11-27' },
    bioWeight: { value: '76.4' },
    bioBmi: { value: '24.4' },
    bioFat: { value: '33.5' },
    bioMuscle: { value: '29.1' },
    bioRm: { value: '1554' },
    bioAge: { value: '36' },
    bioVisceral: { value: '5' }
  };

  const sandbox = {
    window: {},
    document: { getElementById: (id) => fakeInputs[id] || null },
    console
  };
  vm.runInNewContext(`${schemaSrc}\n${utilsSrc}\n${physioSrc}\n${persistSrc}\n${syncSrc}`, sandbox);

  // Calibrated double progression rules (5 kg plates strictly: >=40 kg jumps at 12 reps; <40 kg consolidates 14 reps)
  assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(40, 12)), { weight: 45, reps: 10, badge: '+5 kg' });
  assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(40, 11)), { weight: 40, reps: 12, badge: '+1 rep' });
  assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(30, 8)), { weight: 30, reps: 10, badge: '+2 reps' });
  assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(30, 10)), { weight: 30, reps: 12, badge: '+2 reps' });
  assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(30, 11)), { weight: 30, reps: 13, badge: '+2 reps' });
  assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(30, 12)), { weight: 30, reps: 14, badge: '+2 reps' });
  assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(30, 13)), { weight: 30, reps: 14, badge: '+1 rep' });
  assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(30, 14)), { weight: 35, reps: 10, badge: '+5 kg' });
  assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(30, 7)), { weight: 30, reps: 8, badge: '+1 rep' });

  // Local BRT date (23:30 local must stay on same calendar day)
  const lateNight = new Date(2026, 10, 27, 23, 30, 0);
  assert.equal(sandbox.getLocalISODate(lateNight), '2026-11-27');

  // Date normalization
  assert.equal(sandbox.normalizeToISODate('Date(2026, 10, 11)'), '2026-11-11');
  assert.equal(sandbox.normalizeToISODate('2026-11-11'), '2026-11-11');
  assert.equal(sandbox.normalizeToISODate('11/11/2026'), '2026-11-11');
  assert.equal(sandbox.normalizeToISODate('11/11', '2026'), '2026-11-11');
  assert.equal(sandbox.normalizeToISODate('46337'), '2026-11-11');

  // Zone 2 metrics
  const z2m = cloneRealm(sandbox.computeZone2Metrics(5.0, 10.4));
  assert.equal(z2m.timeMin, 28.85);
  assert.equal(z2m.paceStr, '5:46 min/km');
  assert.equal(z2m.timeLabel, '28m 51s');

  // Payload 1: Hipertrofia (7 cols, startCol 2)
  vm.runInNewContext(`appState.sets = [
    { biset: 1, machine: 'Arm curl', weight: 30, reps: 10, completed: true },
    { biset: 2, machine: 'Leg press', weight: 80, reps: 12, completed: false }
  ];`, sandbox);
  const pHip = cloneRealm(sandbox.buildPayloadForTarget('hipertrofia'));
  assert.equal(pHip.sheet, 'Treinos');
  assert.equal(pHip.startCol, 2);
  assert.equal(pHip.rows.length, 1);
  assert.equal(pHip.rows[0].length, 7);
  assert.equal(pHip.rows[0][0], '27/11/2026');
  assert.ok(pHip.requestId.startsWith('pl40_hipertrofia_'));

  // Payload 2: 4x4 (7 cols in km/h, zero min/km strings, startCol 10)
  const p4x4 = cloneRealm(sandbox.buildPayloadForTarget('4x4'));
  assert.equal(p4x4.sheet, 'Treinos');
  assert.equal(p4x4.startCol, 10);
  assert.equal(p4x4.rows[0].length, 7);
  assert.equal(p4x4.rows[0][1], 11.8);
  assert.equal(p4x4.rows[0][2], 8.5);
  assert.ok(!JSON.stringify(p4x4.rows[0]).includes('min/km'), '4x4 must never export min/km strings');

  // Payload 3: Zona 2 (7 real cols R:X, startCol 18)
  const pZ2 = cloneRealm(sandbox.buildPayloadForTarget('z2'));
  assert.equal(pZ2.sheet, 'Treinos');
  assert.equal(pZ2.startCol, 18);
  assert.equal(pZ2.rows[0].length, 7);
  assert.deepEqual(pZ2.rows[0], ['27/11/2026', 5.0, 28.85, '5:46 min/km', 138, 144, 'Karvonen limpa']);

  // Payload 4: Impedancia (8 cols A:H, startCol 1)
  const pBio = cloneRealm(sandbox.buildPayloadForTarget('impedancia'));
  assert.equal(pBio.sheet, 'P\u00e1gina1');
  assert.equal(pBio.startCol, 1);
  assert.equal(pBio.rows[0].length, 8);
  assert.deepEqual(pBio.rows[0], ['27/11/2026', 76.4, 24.4, 33.5, 29.1, 1554, 36, 5]);
});

// 8. Apps Script end-to-end simulation (LockService, CacheService, validation, coercion, doGet)
test('Apps Script: Code.gs doPost/doGet lock, idempotency, validation, 7-col Zona 2, and sync', () => {
  const gsCode = fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps-script', 'appsscript.json'), 'utf8'));
  assert.equal(manifest.timeZone, 'America/Sao_Paulo');
  assert.equal(manifest.runtimeVersion, 'V8');

  const cacheStore = {};
  const scriptProps = { API_TOKEN: 'secret-test-token' };
  let lockAcquiredCount = 0;
  let lockReleasedCount = 0;

  // In-memory sheet grid helper
  function createMockSheet(initialRows) {
    const grid = initialRows.map(r => r.slice());
    const formats = {};
    return {
      grid,
      formats,
      getLastRow: () => grid.length,
      getRange: (row, col, numRows, numCols) => ({
        getValues: () => {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const src = grid[row - 1 + r] || [];
            const line = [];
            for (let c = 0; c < numCols; c++) {
              line.push(src[col - 1 + c] !== undefined ? src[col - 1 + c] : '');
            }
            out.push(line);
          }
          return out;
        },
        getDisplayValues: () => {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const src = grid[row - 1 + r] || [];
            const line = [];
            for (let c = 0; c < numCols; c++) {
              const v = src[col - 1 + c];
              if (v instanceof Date) {
                const dd = String(v.getDate()).padStart(2, '0');
                const mm = String(v.getMonth() + 1).padStart(2, '0');
                line.push(`${dd}/${mm}/${v.getFullYear()}`);
              } else {
                line.push(v !== undefined && v !== null ? String(v) : '');
              }
            }
            out.push(line);
          }
          return out;
        },
        setValues: (vals) => {
          for (let r = 0; r < vals.length; r++) {
            const idx = row - 1 + r;
            if (!grid[idx]) grid[idx] = [];
            for (let c = 0; c < vals[r].length; c++) {
              grid[idx][col - 1 + c] = vals[r][c];
            }
          }
        },
        setNumberFormat: (fmt) => {
          formats[`R${row}C${col}`] = fmt;
        }
      })
    };
  }

  // Row 10 of Treinos: Hipertrofia 11/11 + 4x4 10/11 + Zona 2 "Referencia" (must be skipped!)
  // Row 11 of Treinos: Hipertrofia 09/11 (out of order to test chronological lastDate!) + Zona 2 real 12/11
  const treinosRows = new Array(11).fill(null).map(() => new Array(24).fill(''));
  treinosRows[9][1] = '11/11/2026'; treinosRows[9][2] = 'Serie 1'; treinosRows[9][3] = 'Leg press'; treinosRows[9][4] = 80; treinosRows[9][5] = 12;
  treinosRows[9][9] = '10/11/2026'; treinosRows[9][10] = '11,5'; treinosRows[9][11] = '6'; treinosRows[9][12] = 149; treinosRows[9][13] = 172; treinosRows[9][14] = 142;
  treinosRows[9][17] = 'Referencia'; treinosRows[9][18] = 5.0; treinosRows[9][19] = 28.75; treinosRows[9][20] = '5:45 min/km'; treinosRows[9][21] = 135; treinosRows[9][22] = 143;

  treinosRows[10][1] = '09/11/2026'; treinosRows[10][2] = 'Serie 1'; treinosRows[10][3] = 'Arm curl'; treinosRows[10][4] = 30; treinosRows[10][5] = 8;
  treinosRows[10][17] = '12/11/2026'; treinosRows[10][18] = 5.0; treinosRows[10][19] = 28.85; treinosRows[10][20] = '5:46 min/km'; treinosRows[10][21] = 138; treinosRows[10][22] = 144;

  const bioRows = [
    ['Data', 'Peso (kg)', 'BMI (IMC)', 'Body Fat (%)', 'Muscle (%)', 'RM (kcal)', 'Body Age', 'Visceral Fat'],
    ['12/11/2026', '76,4', '24,4', '33,5', '29,1', '1554', '36', '5']
  ];

  const mockTreinos = createMockSheet(treinosRows);
  const mockBio = createMockSheet(bioRows);

  const gasSandbox = {
    console,
    Date,
    SpreadsheetApp: {
      openById: () => ({
        getSheetByName: (n) => (n === 'Treinos' ? mockTreinos : (n === 'P\u00e1gina1' ? mockBio : null)),
        getSheets: () => [mockBio, mockTreinos]
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k) => scriptProps[k] || null })
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => { lockAcquiredCount++; },
        releaseLock: () => { lockReleasedCount++; }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => cacheStore[k] || null,
        put: (k, v) => { cacheStore[k] = v; }
      })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({
        _txt: txt,
        setMimeType() { return this; }
      })
    }
  };
  vm.runInNewContext(gsCode, gasSandbox);

  // A. Unauthorized rejected
  const unauthRes = JSON.parse(gasSandbox.doPost({
    postData: { contents: JSON.stringify({ target: 'zona2', rows: [['27/11/2026', 5, 28.85, '5:46 min/km', 138, 144, 'ok']] }) }
  })._txt);
  assert.equal(unauthRes.status, 'error');
  assert.equal(unauthRes.code, 'UNAUTHORIZED');

  // B. Wrong column count rejected (5 cols instead of 7 for Zona 2)
  const badColsRes = JSON.parse(gasSandbox.doPost({
    postData: { contents: JSON.stringify({ token: 'secret-test-token', target: 'zona2', rows: [['27/11/2026', 5, 10.4, 138, 'old5col']] }) }
  })._txt);
  assert.equal(badColsRes.status, 'error');
  assert.equal(badColsRes.code, 'INVALID_COLUMNS');

  // C. Valid 7-col Zona 2 write at row 12 (next empty row in col R after R11)
  const okPostPayload = {
    token: 'secret-test-token',
    target: 'zona2',
    requestId: 'req_z2_1',
    rows: [['27/11/2026', '5,0', '28,85', '5:46 min/km', '138', '144', 'ok']]
  };
  const okRes = JSON.parse(gasSandbox.doPost({ postData: { contents: JSON.stringify(okPostPayload) } })._txt);
  assert.equal(okRes.status, 'ok');
  assert.equal(okRes.duplicate, false);
  assert.equal(okRes.row, 12);
  assert.equal(lockAcquiredCount, 1);
  assert.equal(lockReleasedCount, 1);
  assert.ok(mockTreinos.grid[11][17] instanceof Date, 'Date cell must be coerced to real Date');
  assert.equal(mockTreinos.grid[11][18], 5);
  assert.equal(mockTreinos.grid[11][19], 28.85);
  assert.equal(mockTreinos.grid[11][21], 138);
  assert.equal(mockTreinos.formats.R12C18, 'dd/mm/yyyy');

  // D. Duplicate requestId blocked without double-writing
  const dupRes = JSON.parse(gasSandbox.doPost({ postData: { contents: JSON.stringify(okPostPayload) } })._txt);
  assert.equal(dupRes.status, 'ok');
  assert.equal(dupRes.duplicate, true);
  assert.equal(dupRes.row, 12);
  assert.equal(mockTreinos.grid.length, 12);

  // E. doGet?action=sync reads chronologically, skips Referencia, derives Z2 speed
  const syncRes = JSON.parse(gasSandbox.doGet({ parameter: { action: 'sync', token: 'secret-test-token' } })._txt);
  assert.equal(syncRes.status, 'ok');
  assert.equal(syncRes.lastDate, '11/11/2026', 'lastDate must be chronologically latest (11/11, not physical last row 09/11)');
  assert.equal(syncRes.allHiit.length, 1);
  assert.equal(syncRes.allHiit[0].speedTiro, 11.5);
  assert.equal(syncRes.allZ2.length, 2, 'Referencia row must be skipped; 12/11 + 27/11 returned');
  assert.equal(syncRes.allZ2[0].speed, 10.4);
  assert.equal(syncRes.allBio.length, 1);
  assert.equal(syncRes.allBio[0].weight, 76.4);

  // F. fixSheetFormulasOnce updates Dashboard + Treinos KPI ranges (including v2.0 mirrored KPIs)
  const dashFormulas = {};
  const dashValues = {};
  const treinosFormulas = {};
  const treinosValues = {};
  const formulaMockSS = {
    getSheetByName: (name) => {
      if (name === 'Dashboard') {
        return {
          getRange: (a1) => ({
            setFormula: (f) => { dashFormulas[a1] = f; },
            setValue: (v) => { dashValues[a1] = v; }
          })
        };
      }
      if (name === 'Treinos') {
        return {
          getRange: (a1) => ({
            setFormula: (f) => { treinosFormulas[a1] = f; },
            setValue: (v) => { treinosValues[a1] = v; }
          })
        };
      }
      return null;
    }
  };
  gasSandbox.SpreadsheetApp.openById = () => formulaMockSS;
  const fixRes = cloneRealm(gasSandbox.fixSheetFormulasOnce());
  assert.equal(fixRes.status, 'ok');
  assert.equal(dashFormulas.B6, "=INDEX('P\u00e1gina1'!B2:B, COUNTA('P\u00e1gina1'!B2:B))");
  assert.equal(dashFormulas.J6, '=IFERROR(MAX(Treinos!H10:H), 0)');
  assert.equal(dashFormulas.P6, '=IFERROR(ROUND(B6*(F6/100), 2), 0)');
  assert.ok(dashFormulas.R6.includes('Treinos!S10:S*1000'), 'Dashboard R6 must compute Zona 2 EF');
  assert.equal(dashFormulas.T6, '=IFERROR(COUNTIF(G11:G22, ">0"), 0)');
  assert.equal(dashFormulas.C11, '=COUNTIF(Treinos!$D$10:$D, B11)');
  assert.equal(dashFormulas.C23, '=IFERROR(SUM(C11:C22), 0)');
  assert.equal(dashValues.P5, 'MASSA MAGRA (KG)');
  assert.equal(treinosFormulas.B6, '=IFERROR(SUM(G10:G), 0)');
  assert.equal(treinosFormulas.T6, '=IFERROR(SUM(FILTER(T10:T, ISNUMBER(R10:R), T10:T>0)), 0)');
  assert.equal(treinosFormulas.V6, '=IFERROR(AVERAGE(FILTER(V10:V, ISNUMBER(R10:R), V10:V>0)), "-")');
  assert.ok(treinosFormulas.Y6.includes('S10:S*1000'), 'Treinos Y6 must compute Zona 2 EF average');
});

// 9. PWA, Zero-CDN, Mobile-Native, iOS Safe Area, UTF-8 hash codec, and WCAG checks
test('PWA, Zero-CDN, Mobile-Native, iOS Safari, UTF-8 codec, and WCAG checks', () => {
  const distHtml = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
  assert.ok(distHtml.includes('.pb-safe'), 'Missing .pb-safe CSS rule');
  assert.ok(distHtml.includes('env(safe-area-inset-bottom'), 'Missing safe-area-inset-bottom');
  assert.ok(!distHtml.includes('py-0.2'), 'Invalid Tailwind class py-0.2 found');
  assert.ok(!/user-scalable=no|maximum-scale=1/.test(distHtml), 'Viewport must not block WCAG pinch zoom');
  assert.ok(distHtml.includes('interactive-widget=resizes-content'), 'Viewport should include interactive-widget=resizes-content');
  assert.ok(!distHtml.includes('cdn.tailwindcss.com'), 'Zero-CDN violation: cdn.tailwindcss.com still present');
  assert.ok(!distHtml.includes('unpkg.com'), 'Zero-CDN violation: unpkg.com still present');
  assert.ok(!/<script[^>]+src=["']https?:\/\//i.test(distHtml), 'Zero-CDN violation: external <script src> found');
  assert.ok(!/<link[^>]+rel=["']stylesheet["'][^>]+href=["']https?:\/\//i.test(distHtml), 'Zero-CDN violation: external stylesheet found');
  assert.ok(distHtml.includes('@media (pointer: coarse)'), 'Missing pointer: coarse 16px anti-zoom rule');
  assert.ok(distHtml.includes('font-size: 16px'), 'Missing 16px input font-size rule for coarse pointers');
  assert.ok(distHtml.includes('@media (hover: hover) and (pointer: fine)'), 'Hover rules must be gated behind (hover: hover) and (pointer: fine)');
  assert.ok(distHtml.includes('@media (prefers-reduced-motion: reduce)'), 'Missing prefers-reduced-motion support');
  assert.ok(distHtml.includes('--ease-out: cubic-bezier(0.23, 1, 0.32, 1)'), 'Missing --ease-out physics token');
  assert.ok(distHtml.includes('inputmode="decimal"') && distHtml.includes('inputmode="numeric"'), 'Missing mobile inputmode attributes');
  assert.ok(distHtml.includes('role="dialog"') && distHtml.includes('aria-modal="true"'), 'Modals need ARIA dialog roles');
  assert.ok(distHtml.includes('role="status"') && distHtml.includes('aria-live="polite"'), 'Toast needs aria-live status');
  assert.ok(!/\b(?:unescape|escape)\s*\(/.test(distHtml), 'Deprecated escape/unescape found');
  assert.ok(distHtml.includes('manifest.webmanifest'), 'Missing PWA manifest link');

  // Ensure zero transition-all in src/ and all static data-lucide icons exist in LUCIDE_ICONS
  const iconsSrc = fs.readFileSync(path.join(ROOT, 'src', 'data', 'icons.js'), 'utf8');
  const iconSandbox = {};
  vm.runInNewContext(`${iconsSrc}\nthis.__ICONS__ = LUCIDE_ICONS;`, iconSandbox);
  const iconKeys = new Set(Object.keys(iconSandbox.__ICONS__ || {}));
  for (const f of walkFiles(path.join(ROOT, 'src'))) {
    const content = fs.readFileSync(f, 'utf8');
    assert.ok(!content.includes('transition-all'), `Avoid transition-all in ${path.relative(ROOT, f)}`);
    for (const m of content.matchAll(/data-lucide=["']([a-z0-9-]+)["']/g)) {
      assert.ok(iconKeys.has(m[1]), `Missing inline SVG icon '${m[1]}' in src/data/icons.js`);
    }
    for (const m of content.matchAll(/icon:\s*['"]([a-z0-9-]+)['"]/g)) {
      assert.ok(iconKeys.has(m[1]), `Missing alert inline SVG icon '${m[1]}' in src/data/icons.js`);
    }
  }

  // Verify PWA files exist in dist/ and are valid
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.background_color, '#000000');
  assert.equal(manifest.start_url, './');
  const swText = fs.readFileSync(path.join(ROOT, 'dist', 'sw.js'), 'utf8');
  assert.ok(swText.includes('script.google.com'), 'Service Worker must bypass Apps Script API calls');
  const svgIcon = fs.readFileSync(path.join(ROOT, 'dist', 'icon.svg'), 'utf8');
  assert.ok(svgIcon.startsWith('<svg') && svgIcon.includes('#FA114F'), 'Invalid PWA SVG icon');

  // Test UTF-8 round-trip of encodeSnapshotToHash / decodeSnapshotFromHash
  const schemaSrc = fs.readFileSync(path.join(ROOT, 'src', 'data', 'schema.js'), 'utf8');
  const utilsSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'utils.js'), 'utf8');
  const physioSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'physiology.js'), 'utf8');
  const persistSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'persistence.js'), 'utf8');
  const sandbox = { window: {}, console, TextEncoder, TextDecoder, btoa, atob };
  vm.runInNewContext(`${schemaSrc}\n${utilsSrc}\n${physioSrc}\n${persistSrc}`, sandbox);
  const sample = { title: 'Hipertrofia \u2022 Sugest\u00e3o \u2022 P\u00e1gina1', sets: [{ machine: 'Supino', weight: 40, reps: 10 }] };
  const encoded = sandbox.encodeSnapshotToHash(sample);
  assert.ok(encoded.length > 10, 'Encoded hash snapshot should be non-empty');
  assert.deepEqual(cloneRealm(sandbox.decodeSnapshotFromHash(encoded)), sample);
});

// 10. Dashboard SVG tooltips & adaptive X-axis (<= 390px) unit tests
test('Dashboard SVG: adaptive X-axis (<= 390px) and interactive tooltip markup', () => {
  const schemaSrc = fs.readFileSync(path.join(ROOT, 'src', 'data', 'schema.js'), 'utf8');
  const utilsSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'utils.js'), 'utf8');
  const physioSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'physiology.js'), 'utf8');
  const persistSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'persistence.js'), 'utf8');
  const bentoSrc = fs.readFileSync(path.join(ROOT, 'src', 'charts', 'bento.js'), 'utf8');
  const svgSrc = fs.readFileSync(path.join(ROOT, 'src', 'charts', 'svg-engine.js'), 'utf8');
  const dashSrc = fs.readFileSync(path.join(ROOT, 'src', 'charts', 'dashboard.js'), 'utf8');
  const sandbox = { window: { innerWidth: 390 }, document: { getElementById: () => null }, console };
  vm.runInNewContext(`${schemaSrc}\n${utilsSrc}\n${physioSrc}\n${persistSrc}\n${bentoSrc}\n${svgSrc}\n${dashSrc}`, sandbox);

  const narrowBioCfg = cloneRealm(sandbox.computeChartLayoutConfig(8, 390, true));
  assert.equal(narrowBioCfg.isNarrow, true);
  assert.equal(narrowBioCfg.w, 360);
  assert.equal(narrowBioCfg.rotateXLabels, true);
  assert.equal(narrowBioCfg.xStride, 1, 'Bio chart must never hide X-axis dates');

  const deskHipCfg = cloneRealm(sandbox.computeChartLayoutConfig(12, 1280, false));
  assert.equal(deskHipCfg.isNarrow, false);
  assert.equal(deskHipCfg.w, 560);
  assert.equal(deskHipCfg.rotateXLabels, false);

  const hipSvg = sandbox.buildDualComboChartSVG(
    [{ label: '09/11', tonnage: 6470, peak1RM: 112 }, { label: '11/11', tonnage: 6980, peak1RM: 113.3 }],
    'tonnage', 'peak1RM', '#FA114F', '#00F5EA', 'Vazio', '', { chartId: 'hip', viewportWidth: 390 }
  );
  assert.ok(hipSvg.includes('viewBox="0 0 360 '), 'Narrow viewport must use 360 viewBox');
  assert.ok(hipSvg.includes('class="chart-hit-target"'), 'Dual chart must render interactive hit targets');
  assert.ok(hipSvg.includes('class="chart-scrubber-line"'), 'Dual chart must render scrubber lines');
  assert.ok(hipSvg.includes('data-chart-tooltip="hip"'), 'Dual chart must render tooltip container');

  const bioPts = [
    { label: '01/11', muscle: 29.1, fat: 33.4, weight: 76.1 },
    { label: '03/11', muscle: 29.3, fat: 33.1, weight: 76.3 },
    { label: '05/11', muscle: 29.4, fat: 32.9, weight: 76.5 },
    { label: '07/11', muscle: 29.6, fat: 32.6, weight: 76.8 },
    { label: '09/11', muscle: 30.0, fat: 32.0, weight: 77.4 },
    { label: '10/11', muscle: 30.1, fat: 31.9, weight: 77.2 },
    { label: '11/11', muscle: 30.0, fat: 32.0, weight: 77.4 }
  ];
  const bioSvg = sandbox.buildBioColumnsAndWeightLineSVG(bioPts, 'Vazio', { chartId: 'bio', viewportWidth: 390 });
  assert.ok(bioSvg.includes('rotate(-35 '), 'Bio chart with >6 points on 390px must rotate X-axis labels');
  assert.ok(bioSvg.includes('>10/11<') && bioSvg.includes('>11/11<'), 'Bio chart must preserve 10/11 and 11/11 dates');
  assert.ok(bioSvg.includes('data-chart-tooltip="bio"'), 'Bio chart must render tooltip container');
});

// 11. Machine stagnation detection (3 consecutive sessions without load or rep gain)
test('Hypertrophy analytics: detectMachineStagnation covers plateau, load jump, multi-set, and regression', () => {
  const schemaSrc = fs.readFileSync(path.join(ROOT, 'src', 'data', 'schema.js'), 'utf8');
  const utilsSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'utils.js'), 'utf8');
  const sandbox = { window: {}, console };
  vm.runInNewContext(`${schemaSrc}\n${utilsSrc}`, sandbox);

  // Less than 3 sessions -> no stagnation
  assert.deepEqual(cloneRealm(sandbox.detectMachineStagnation([
    { dateISO: '2026-11-09', sets: [{ machine: 'Arm curl', weight: 30, reps: 9 }] },
    { dateISO: '2026-11-11', sets: [{ machine: 'Arm curl', weight: 30, reps: 9 }] }
  ])), []);

  // 3 sessions:
  // - Arm curl: 30x9 -> 30x9 -> 30x9 (plateau -> FLAGGED)
  // - Lat machine: 55x10 -> 55x9 -> 55x9 (regression -> FLAGGED)
  // - Leg press: 80x12 -> 85x10 -> 85x10 (weight gain on S2 -> NOT flagged)
  // - Leg extension: multi-set per session, peak improves on S3 (40x10 -> 40x10 -> 40x11 -> NOT flagged)
  const sessions = [
    {
      dateISO: '2026-11-13',
      sets: [
        { machine: 'Arm curl', weight: 30, reps: 9 },
        { machine: 'Lat machine', weight: 55, reps: 9 },
        { machine: 'Leg press', weight: 85, reps: 10 },
        { machine: 'Leg extension', weight: 40, reps: 9 },
        { machine: 'Leg extension', weight: 40, reps: 11 }
      ]
    },
    {
      dateISO: '2026-11-09',
      sets: [
        { machine: 'arm curl', weight: 30, reps: 9 },
        { machine: 'Lat machine', weight: 55, reps: 10 },
        { machine: 'Leg press', weight: 80, reps: 12 },
        { machine: 'Leg extension', weight: 40, reps: 10 }
      ]
    },
    {
      dateISO: '2026-11-11',
      sets: [
        { machine: 'Arm curl', weight: 30, reps: 9 },
        { machine: 'Lat machine', weight: 55, reps: 9 },
        { machine: 'Leg press', weight: 85, reps: 10 },
        { machine: 'Leg extension', weight: 40, reps: 10 }
      ]
    }
  ];

  const flagged = cloneRealm(sandbox.detectMachineStagnation(sessions, 3));
  assert.equal(flagged.length, 2);
  assert.equal(flagged[0].machine, 'Lat machine');
  assert.equal(flagged[0].lastWeight, 55);
  assert.equal(flagged[0].lastReps, 9);
  assert.equal(flagged[1].machine, 'Arm curl');
  assert.equal(flagged[1].lastWeight, 30);
  assert.equal(flagged[1].lastReps, 9);
  assert.equal(flagged[1].sinceDateISO, '2026-11-09');
  assert.equal(flagged[1].lastDateISO, '2026-11-13');
});

// 12. 1-click JSON backup & restore validation (never exports API_TOKEN, includes userProfile)
test('Backup & restore JSON: sanitizes inputs, preserves userProfile, and excludes API_TOKEN', () => {
  const schemaSrc = fs.readFileSync(path.join(ROOT, 'src', 'data', 'schema.js'), 'utf8');
  const utilsSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'utils.js'), 'utf8');
  const physioSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'physiology.js'), 'utf8');
  const persistSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'persistence.js'), 'utf8');
  const sandbox = { window: {}, document: { getElementById: () => null }, console };
  vm.runInNewContext(`${schemaSrc}\n${utilsSrc}\n${physioSrc}\n${persistSrc}`, sandbox);

  vm.runInNewContext(`
    appState.sheetsApiToken = 'top-secret-token-xyz';
    appState.sheetsWebhookUrl = 'https://script.google.com/macros/s/example-valid/exec';
    appState.userProfile = { heightCm: 180, birthYear: 1984, restingHr: 55, maxHr: 184 };
    MACHINE_CATALOG = ['Arm curl', 'Supino custom'];
    appState.customBaseSets = [{ serie: 1, biset: 1, axis: 'Superior', machine: 'Supino custom', weight: 60, reps: 10, badge: '' }];
  `, sandbox);

  const exported = cloneRealm(sandbox.buildConfigBackupPayload());
  const exportedJson = JSON.stringify(exported);
  assert.equal(exported.app, 'PulseLift40');
  assert.ok(!exportedJson.includes('top-secret-token-xyz'), 'Backup JSON must NEVER export API_TOKEN');
  assert.equal(exported.catalog.length, 2);
  assert.equal(exported.customBaseSets[0].weight, 60);
  assert.equal(exported.userProfile.heightCm, 180);
  assert.equal(exported.userProfile.restingHr, 55);

  // Reject malformed JSON and wrong app marker
  assert.equal(sandbox.parseAndValidateConfigBackup('{broken').ok, false);
  assert.equal(sandbox.parseAndValidateConfigBackup('{"app":"Other"}').ok, false);

  // Sanitize unsafe webhook URL, duplicate machines, and userProfile bounds
  const messy = JSON.stringify({
    app: 'PulseLift40',
    catalog: ['  Leg press  ', 'leg press', '', 'Remada'],
    customBaseSets: [{ biset: 1, axis: 'Inferior', machine: 'Leg press', weight: 90, reps: 12 }],
    userProfile: { heightCm: 178, birthYear: 1985, restingHr: 56, maxHr: 186 },
    settings: { activePreset: 'base', cardioMode: 'z2', dashboardPeriod: '6m', sheetsWebhookUrl: 'javascript:alert(1)' }
  });
  const validated = cloneRealm(sandbox.parseAndValidateConfigBackup(messy));
  assert.equal(validated.ok, true);
  assert.deepEqual(validated.data.catalog, ['Leg press', 'Remada']);
  assert.equal(validated.data.settings.sheetsWebhookUrl, '', 'Non-HTTPS webhook URL must be stripped');
  assert.equal(validated.data.settings.dashboardPeriod, '6m');
  assert.equal(validated.data.userProfile.heightCm, 178);
  assert.equal(validated.data.userProfile.maxHr, 186);

  // Apply restored backup and verify state update
  sandbox.applyConfigBackupObject(validated.data);
  const after = cloneRealm(vm.runInNewContext('({ catalog: MACHINE_CATALOG, baseW: appState.customBaseSets[0].weight, height: appState.userProfile.heightCm })', sandbox));
  assert.deepEqual(after.catalog, ['Leg press', 'Remada']);
  assert.equal(after.baseW, 90);
  assert.equal(after.height, 178);
});

// 13. CI/CD workflow verification for GitHub Pages and automatic Apps Script deploy
test('CI/CD workflow: Pages deploy and pinned clasp push + in-place redeploy guards', () => {
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci-deploy.yml'), 'utf8');
  assert.ok(wf.includes('actions/checkout@v7') && !wf.includes('actions/checkout@v4'), 'CI must use Node 24 actions/checkout@v7');
  assert.ok(wf.includes('actions/setup-node@v7') && !wf.includes('actions/setup-node@v4'), 'CI must use Node 24 actions/setup-node@v7');
  assert.ok(wf.includes('actions/upload-pages-artifact@v5') && !wf.includes('actions/upload-pages-artifact@v3'), 'CI must use Node 24 actions/upload-pages-artifact@v5');
  assert.ok(wf.includes('actions/deploy-pages@v5') && !wf.includes('actions/deploy-pages@v4'), 'Missing GitHub Pages deploy step (actions/deploy-pages@v5)');
  assert.ok(wf.includes('@google/clasp@3.4.1'), 'clasp version must be pinned in CI');
  assert.ok(wf.includes('chmod 600 ~/.clasprc.json'), 'CI must protect .clasprc.json permissions');
  assert.ok(wf.includes('clasp status'), 'CI must verify clasp status before pushing');
  assert.ok(wf.includes('clasp push --force'), 'CI must push Apps Script sources');
  assert.ok(wf.includes('clasp deploy -i "$CLASP_DEPLOYMENT_ID"'), 'CI must redeploy Web App in place');

  const claspIgnore = fs.readFileSync(path.join(ROOT, '.claspignore'), 'utf8');
  assert.ok(claspIgnore.includes('**/**'), '.claspignore must use **/** compatible with clasp v3');
  assert.ok(!/^\*\*\/\*$/m.test(claspIgnore), '.claspignore must not use **/* (hides apps-script/ in clasp v3)');
  assert.ok(claspIgnore.includes('!Code.gs') && claspIgnore.includes('!appsscript.json'), '.claspignore must allow rootDir files');
  assert.ok(claspIgnore.includes('!apps-script/Code.gs') && claspIgnore.includes('!apps-script/appsscript.json'), '.claspignore must allow apps-script/ paths');
  assert.ok(wf.includes('CLASP_DEPLOYMENT_ID: ${{ secrets.CLASP_DEPLOYMENT_ID }}'), 'CI build step must receive CLASP_DEPLOYMENT_ID for auto webhook injection');
  assert.ok(wf.includes('node-version: "24"') && !wf.includes('node-version: "20"') && !wf.includes('node-version: "22"'), 'CI must use Node 24 so global WebSocket and current LTS are available');
  assert.ok(wf.includes('npm run test:e2e'), 'CI must run offline E2E + CWV/A11y suite');
  const e2eSrc = fs.readFileSync(path.join(ROOT, 'tests', 'e2e-browser.mjs'), 'utf8');
  assert.ok(e2eSrc.includes("defineProperty(Navigator.prototype, 'onLine'"), 'E2E suite must force offline navigator.onLine to avoid live webhook calls in CI');
});

// 14. Auto-injected webhook resolution, sync error visibility, and doGet try/catch safety
test('Auto webhook URL resolution, sync error reporting, and doGet error handling', () => {
  const buildSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'build.mjs'), 'utf8');
  assert.ok(buildSrc.includes('resolveBuildWebhookUrl'), 'build.mjs must support CI webhook URL injection');
  assert.ok(buildSrc.includes('https://script.google.com/macros/s/${deployId}/exec'), 'build.mjs must compose /exec URL from CLASP_DEPLOYMENT_ID');

  const gasSrc = fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8');
  const doGetIdx = gasSrc.indexOf('function doGet(e)');
  const doPostIdx = gasSrc.indexOf('function doPost(e)');
  assert.ok(doGetIdx >= 0 && doPostIdx > doGetIdx, 'doGet and doPost must exist in Code.gs');
  const doGetBody = gasSrc.slice(doGetIdx, doPostIdx);
  assert.ok(doGetBody.includes('try {') && doGetBody.includes("code: 'INTERNAL_ERROR'"), 'doGet must wrap execution in try/catch returning JSON errors');

  const schemaSrc = fs.readFileSync(path.join(ROOT, 'src', 'data', 'schema.js'), 'utf8');
  const utilsSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'utils.js'), 'utf8');
  const physioSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'physiology.js'), 'utf8');
  const persistSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'persistence.js'), 'utf8');
  const syncSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'sync.js'), 'utf8')
    .replace('__INJECT_APPS_SCRIPT_JSON__', '""');

  const toasts = [];
  const elements = {
    dashSyncStatusText: { textContent: '' },
    dashSyncPulseDot: { className: '' },
    sheetsStatusDot: { className: '' },
    syncFromSheetsIcon: { classList: { add() {}, remove() {} } }
  };

  const sandbox = {
    window: {},
    document: { getElementById: (id) => elements[id] || null },
    navigator: { onLine: true },
    localStorage: { _m: {}, getItem(k) { return this._m[k] || null; }, setItem(k, v) { this._m[k] = String(v); } },
    showToast: (msg) => toasts.push(msg),
    renderDashboard: () => {},
    renderBisets: () => {},
    renderCatalogList: () => {},
    updatePresetHeaderCards: () => {},
    updateSummaryMetrics: () => {},
    updateHiitAnalysis: () => {},
    updateBioAnalysis: () => {},
    hasOngoingWorkoutProgress: () => false,
    applySessionPresetData: () => {},
    Date,
    Math,
    JSON,
    Number,
    String,
    Array,
    Object,
    Set,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    encodeURIComponent,
    setTimeout,
    clearTimeout
  };
  vm.runInNewContext([schemaSrc, utilsSrc, physioSrc, persistSrc, syncSrc].join('\n'), sandbox);

  // Case 1: Brand new device picks up CI URL automatically
  const r1 = cloneRealm(sandbox.resolveInitialWebhookUrl('https://script.google.com/macros/s/AKfycb12345678901234567890/exec', '', ''));
  assert.equal(r1.url, 'https://script.google.com/macros/s/AKfycb12345678901234567890/exec');
  assert.equal(r1.source, 'auto');
  assert.equal(r1.shouldPersistCiMarker, true);

  // Case 2: Existing device with old broken URL auto-upgrades when CI deploys new URL
  const r2 = cloneRealm(sandbox.resolveInitialWebhookUrl(
    'https://script.google.com/macros/s/AKfycbNEWDEPLOYMENT12345678/exec',
    'https://script.google.com/macros/s/OLD_BROKEN_URL/exec',
    ''
  ));
  assert.equal(r2.url, 'https://script.google.com/macros/s/AKfycbNEWDEPLOYMENT12345678/exec');
  assert.equal(r2.shouldPersistCiMarker, true);

  // Case 3: Custom manual URL is preserved while CI URL stays the same
  const r3 = cloneRealm(sandbox.resolveInitialWebhookUrl(
    'https://script.google.com/macros/s/AKfycbNEWDEPLOYMENT12345678/exec',
    'https://script.google.com/macros/s/CUSTOM_MANUAL_URL_12345678/exec',
    'https://script.google.com/macros/s/AKfycbNEWDEPLOYMENT12345678/exec'
  ));
  assert.equal(r3.url, 'https://script.google.com/macros/s/CUSTOM_MANUAL_URL_12345678/exec');
  assert.equal(r3.source, 'custom');

  // Case 4: UNAUTHORIZED error surfaces visible status and is NOT overwritten by "Cache Local"
  sandbox.fetch = () => Promise.resolve({
    ok: true,
    status: 200,
    text: () => Promise.resolve(JSON.stringify({ status: 'error', code: 'UNAUTHORIZED', message: 'Token invalido.' }))
  });
  vm.runInNewContext(`
    appState.sheetsWebhookUrl = 'https://script.google.com/macros/s/AKfycb12345678901234567890/exec';
    appState.sheetsApiToken = '';
    updateRecurringSyncStatusUI('Cache Local', 'Informe seu API_TOKEN no icone da nuvem.');
  `, sandbox);
  assert.ok(elements.dashSyncStatusText.textContent.includes('API_TOKEN'), 'Dashboard sync bar must show explicit sync error');
  assert.ok(elements.dashSyncPulseDot.className.includes('bg-iosAmber'), 'Dashboard sync dot must turn amber on sync error');
  assert.ok(syncSrc.includes('if (syncErrorMessage)'), 'syncFromGoogleSheets must surface syncErrorMessage to user');
  assert.ok(syncSrc.includes("syncErrorCode === 'UNAUTHORIZED'"), 'syncFromGoogleSheets must detect UNAUTHORIZED specifically');
});

// 15. Wave 2 Synapse Physiology Engine unit tests (EWMA, FFMI, Karvonen, VO2, Z2 EF, 3rd Ring, Readiness 0-100)
test('Physiology Engine 2.0: EWMA, FFMI, Karvonen, ACSM VO2, Z2 EF, relative 3rd ring, and Readiness 0-100', () => {
  const schemaSrc = fs.readFileSync(path.join(ROOT, 'src', 'data', 'schema.js'), 'utf8');
  const utilsSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'utils.js'), 'utf8');
  const physioSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'physiology.js'), 'utf8');
  const sandbox = { window: {}, console };
  vm.runInNewContext(`${schemaSrc}\n${utilsSrc}\n${physioSrc}`, sandbox);

  // Default profile preserves exact 177 cm, Karvonen 134-147 bpm, and 4x4 157-176 bpm
  const defZones = cloneRealm(sandbox.computeKarvonenZones());
  assert.equal(defZones.heightCm, 177);
  assert.equal(defZones.z2Min, 134);
  assert.equal(defZones.z2Max, 147);
  assert.equal(defZones.hiitMin, 157);
  assert.equal(defZones.hiitMax, 176);

  // EWMA (alpha = 0.25): first value unchanged, subsequent smoothed
  const ewma = cloneRealm(sandbox.computeEWMA([22.0, 23.0, 22.2, 22.6], 0.25));
  assert.equal(ewma[0], 22.0);
  assert.equal(ewma[1], 22.25);
  assert.equal(ewma[2], 22.24);
  assert.equal(ewma[3], 22.33);

  // FFMI & Muscle/Fat ratio
  const ffmi = cloneRealm(sandbox.computeFFMI(77.4, 32.0, 177));
  assert.equal(ffmi.leanMassKg, 52.63);
  assert.equal(ffmi.ffmi, 16.8);
  assert.equal(sandbox.computeMuscleToFatRatio(30.0, 32.0), 0.94);

  // ACSM Operational VO2 at 1% incline (11.5 km/h, 172 bpm)
  const vo2 = cloneRealm(sandbox.computeOperationalVO2(11.5, 172));
  assert.ok(vo2.vo2Interval > 43.0 && vo2.vo2Interval < 44.2, `Unexpected VO2 interval: ${vo2.vo2Interval}`);
  assert.ok(vo2.vo2MaxEst > 47.0 && vo2.vo2MaxEst < 49.5, `Unexpected VO2max est: ${vo2.vo2MaxEst}`);

  // Zone 2 Efficiency Factor & Decision Card
  const z2Good = cloneRealm(sandbox.computeZone2Efficiency(10.4, 136, 143));
  assert.equal(z2Good.ef, 1.27);
  assert.equal(z2Good.drift, 7);
  assert.equal(z2Good.status, 'progress');
  assert.equal(z2Good.suggestedNextSpeed, 10.6);

  const z2High = cloneRealm(sandbox.computeZone2Efficiency(10.2, 168, 180));
  assert.equal(z2High.status, 'above');
  assert.equal(z2High.inZone, false);

  const z2Drift = cloneRealm(sandbox.computeZone2Efficiency(10.4, 140, 156));
  assert.equal(z2Drift.status, 'drift');
  assert.equal(z2Drift.drift, 16);

  // Relative 3rd Ring (Superacao Index against historical peak of exact scheduled machines)
  const histSessions = [
    {
      dateISO: '2026-11-25',
      sets: [
        { machine: 'Leg press', weight: 90, reps: 12 }, // 1RM = 126
        { machine: 'Arm curl', weight: 25, reps: 10 }   // 1RM = 33.33
      ]
    }
  ];
  const curMatching = [
    { machine: 'Leg press', weight: 90, reps: 12 },
    { machine: 'Arm curl', weight: 25, reps: 10 }
  ];
  const relEqual = cloneRealm(sandbox.computeRelativeStrengthIndex(curMatching, histSessions, []));
  assert.equal(relEqual.indexPct, 100);
  assert.equal(relEqual.ratio, 1);

  const curPR = [
    { machine: 'Leg press', weight: 95, reps: 10 }, // 126.67 > 126
    { machine: 'Arm curl', weight: 25, reps: 12 }   // 35.0 > 33.33
  ];
  const relPR = cloneRealm(sandbox.computeRelativeStrengthIndex(curPR, histSessions, []));
  assert.ok(relPR.indexPct > 100, `Expected >100% on PR circuit, got ${relPR.indexPct}`);
  assert.equal(relPR.ratio, 1);
  assert.equal(relPR.prCount, 2);

  // Integrated Motor Readiness Score (0-100 across 4 systems) + Vagal fatigue safety override (<18 bpm)
  const greenState = cloneRealm(sandbox.computeMotorReadinessScore({
    bioHistory: [
      { date: '2026-02-24', weight: 75.6, fat: 33.5, muscle: 28.9, visceral: 5 },
      { date: '2026-11-09', weight: 77.4, fat: 32.0, muscle: 30.0, visceral: 5 }
    ],
    hiitSessions: [{ dateISO: '2026-11-10', speedTiro: 11.5, fcFinal: 170, hrr60: 138, dropBpm: 32 }],
    z2Sessions: [{ dateISO: '2026-11-12', speed: 10.4, fc: 136, fcMax: 143 }],
    hypertrophySessions: [
      { dateISO: '2026-11-09', tonnage: 6400, sets: [{ machine: 'Leg press', weight: 80, reps: 12 }] },
      { dateISO: '2026-11-11', tonnage: 6980, sets: [{ machine: 'Leg press', weight: 85, reps: 10 }] }
    ]
  }));
  assert.equal(greenState.systems.length, 4);
  assert.ok(greenState.score >= 80 && greenState.score <= 100, `Expected green score >=80, got ${greenState.score}`);
  assert.equal(greenState.tier, 'verde');

  const vagalFatigued = cloneRealm(sandbox.computeMotorReadinessScore({
    bioHistory: [{ date: '2026-11-09', weight: 77.4, fat: 32.0, muscle: 30.0, visceral: 5 }],
    hiitSessions: [{ dateISO: '2026-11-14', speedTiro: 11.5, fcFinal: 172, hrr60: 155, dropBpm: 17 }],
    z2Sessions: [{ dateISO: '2026-11-12', speed: 10.4, fc: 136, fcMax: 143 }],
    hypertrophySessions: [{ dateISO: '2026-11-11', tonnage: 6980, sets: [{ machine: 'Leg press', weight: 85, reps: 10 }] }]
  }));
  assert.equal(vagalFatigued.vagalDropBpm, 17);
  assert.notEqual(vagalFatigued.tier, 'verde', 'HRR60 drop < 18 bpm must cap tier below verde');
});

// 16. Wave 3 SVG Engine 2.0 & Bento Cockpit OLED unit tests
test('SVG Engine 2.0 & Bento Cockpit: monotonic splines, 84d heatmap, 6-axis radar, dual lenses, drill-down', () => {
  const schemaSrc = fs.readFileSync(path.join(ROOT, 'src', 'data', 'schema.js'), 'utf8');
  const utilsSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'utils.js'), 'utf8');
  const physioSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'physiology.js'), 'utf8');
  const persistSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'persistence.js'), 'utf8');
  const bentoSrc = fs.readFileSync(path.join(ROOT, 'src', 'charts', 'bento.js'), 'utf8');
  const svgSrc = fs.readFileSync(path.join(ROOT, 'src', 'charts', 'svg-engine.js'), 'utf8');
  const dashSrc = fs.readFileSync(path.join(ROOT, 'src', 'charts', 'dashboard.js'), 'utf8');
  const sandbox = { window: { innerWidth: 390 }, document: { getElementById: () => null }, console };
  vm.runInNewContext(`${schemaSrc}\n${utilsSrc}\n${physioSrc}\n${persistSrc}\n${bentoSrc}\n${svgSrc}\n${dashSrc}`, sandbox);

  // Fritsch-Carlson monotonic cubic spline: zero overshoot on flat-peak-flat step
  const stepPts = [
    { x: 0, y: 100 },
    { x: 50, y: 100 },
    { x: 100, y: 20 },
    { x: 150, y: 20 },
    { x: 200, y: 80 }
  ];
  const tangents = cloneRealm(sandbox.computeMonotonicTangents(stepPts));
  assert.equal(tangents.length, 5);
  assert.equal(tangents[0], 0, 'Flat initial segment must have zero tangent');
  assert.equal(tangents[1], 0, 'Corner before step must clamp tangent to 0 (no overshoot)');
  assert.equal(tangents[2], 0, 'Peak corner must clamp tangent to 0 (no overshoot)');
  assert.equal(tangents[3], 0, 'Flat plateau end must clamp tangent to 0 (no overshoot)');

  const splineD = sandbox.buildMonotonicSplinePath(stepPts);
  assert.ok(splineD.startsWith('M 0.0 100.0 C '), 'Monotonic spline must emit cubic Bezier C commands');
  const areaD = sandbox.buildMonotonicAreaPath(stepPts, 140);
  assert.ok(areaD.endsWith('L 200.0 140.0 L 0.0 140.0 Z'), 'Monotonic area path must close cleanly to baseline');

  // 12-week Consistency Heatmap (84 days exact)
  const hm = cloneRealm(sandbox.computeConsistencyHeatmapData({
    hypertrophySessions: [{ dateISO: '2026-11-09' }, { dateISO: '2026-11-11' }],
    hiitSessions: [{ dateISO: '2026-11-10' }],
    z2Sessions: [{ dateISO: '2026-11-11' }],
    bioHistory: [{ date: '2026-11-08' }]
  }, new Date('2026-11-11T12:00:00')));
  assert.equal(hm.days.length, 84, 'Consistency heatmap must have exactly 84 days (12 weeks)');
  assert.equal(hm.activeDays, 3, 'Expected 3 active workout days (09/11, 10/11, 11/11)');
  const comboDay = hm.days.find(d => d.iso === '2026-11-11');
  const bioOnlyDay = hm.days.find(d => d.iso === '2026-11-08');
  assert.equal(comboDay.level, 3, 'Double-modality day must hit max level 3');
  assert.equal(bioOnlyDay.level, 1, 'Bio-only day must register level 1');

  // 6-Axis Biomechanical Radar
  assert.equal(sandbox.classifyMachineAxis('Chest press'), 'push_h');
  assert.equal(sandbox.classifyMachineAxis('Shoulder press'), 'push_v');
  assert.equal(sandbox.classifyMachineAxis('Lat machine'), 'pull_v');
  assert.equal(sandbox.classifyMachineAxis('Low row'), 'pull_h');
  assert.equal(sandbox.classifyMachineAxis('Leg press'), 'quad');
  assert.equal(sandbox.classifyMachineAxis('Leg curl'), 'hip');
  const radarData = cloneRealm(sandbox.computeBiomechanicalRadarData([
    {
      dateISO: '2026-11-11',
      sets: [
        { machine: 'Chest press', weight: 55, reps: 10 },
        { machine: 'Shoulder press', weight: 30, reps: 10 },
        { machine: 'Lat machine', weight: 55, reps: 10 },
        { machine: 'Low row', weight: 70, reps: 10 },
        { machine: 'Leg press', weight: 80, reps: 12 },
        { machine: 'Leg press', weight: 80, reps: 12 },
        { machine: 'Leg curl', weight: 35, reps: 10 }
      ]
    }
  ]));
  assert.equal(radarData.axes.length, 6);
  assert.equal(radarData.totalSets, 7);
  assert.equal(radarData.strongest.key, 'quad');
  const radarHtml = sandbox.buildBiomechanicalRadarSVG(radarData);
  assert.ok(radarHtml.includes('<polygon') && radarHtml.includes('pl40RadarGrad'), 'Radar SVG must render gradient polygon');

  // Dual Lenses SVGs (Zone 2 EF + Bio kg EWMA)
  const z2Svg = sandbox.buildZone2LensChartSVG(
    [
      { label: '08/11', ef: 1.24, fc: 138, speed: 10.2 },
      { label: '12/11', ef: 1.28, fc: 136, speed: 10.5 }
    ],
    { z2Min: 134, z2Max: 147 },
    'Vazio',
    { chartId: 'cardio', viewportWidth: 390 }
  );
  assert.ok(z2Svg.includes('pl40GradZ2Ef') && z2Svg.includes(' C '), 'Zone 2 lens SVG must render monotonic EF spline and OLED gradient');

  const bioKgSvg = sandbox.buildBioKgEwmaChartSVG(
    [
      { label: '01/11', muscleKg: 22.1, fatKg: 25.4, ewmaMuscleKg: 22.1 },
      { label: '03/11', muscleKg: 22.4, fatKg: 25.1, ewmaMuscleKg: 22.18 },
      { label: '05/11', muscleKg: 22.6, fatKg: 24.9, ewmaMuscleKg: 22.29 },
      { label: '07/11', muscleKg: 22.8, fatKg: 24.8, ewmaMuscleKg: 22.42 },
      { label: '09/11', muscleKg: 23.2, fatKg: 24.7, ewmaMuscleKg: 22.61 },
      { label: '10/11', muscleKg: 23.1, fatKg: 24.6, ewmaMuscleKg: 22.73 },
      { label: '11/11', muscleKg: 23.2, fatKg: 24.7, ewmaMuscleKg: 22.85 }
    ],
    'Vazio',
    { chartId: 'bio', viewportWidth: 390 }
  );
  assert.ok(bioKgSvg.includes('pl40GradBioEwma') && bioKgSvg.includes('rotate(-35 '), 'Bio kg+EWMA SVG must render EWMA spline and rotated dates on 390px');

  // Per-machine Drill-Down series
  const drillSeries = cloneRealm(sandbox.buildMachineDrilldownSeries([
    { dateISO: '2026-11-11', sets: [{ machine: 'Leg press', weight: 85, reps: 10 }, { machine: 'Leg press', weight: 85, reps: 12 }] },
    { dateISO: '2026-11-09', sets: [{ machine: 'Leg press', weight: 80, reps: 12 }] }
  ], 'Leg press'));
  assert.equal(drillSeries.length, 2);
  assert.equal(drillSeries[0].dateISO, '2026-11-09');
  assert.equal(drillSeries[1].dateISO, '2026-11-11');
  assert.equal(drillSeries[1].isPR, true);
  assert.equal(drillSeries[1].peak1RM, 119);
});

// 17. Wave 4 Biomechanical Catalog, PR Glow OLED & Haptic Guard
test('Wave 4: Biomechanical catalog overrides, PR detection, haptic guard, and PR Glow CSS', () => {
  const schemaSrc = fs.readFileSync(path.join(ROOT, 'src', 'data', 'schema.js'), 'utf8');
  const utilsSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'utils.js'), 'utf8');
  const physioSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'physiology.js'), 'utf8');
  const persistSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'persistence.js'), 'utf8');
  const bentoSrc = fs.readFileSync(path.join(ROOT, 'src', 'charts', 'bento.js'), 'utf8');
  const catalogSrc = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'catalog.js'), 'utf8');
  const hypSrc = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'hypertrophy.js'), 'utf8');

  const vibrateCalls = [];
  const store = {};
  const sandbox = {
    window: { innerWidth: 390, name: '', location: { protocol: 'file:', hash: '' } },
    document: { getElementById: () => null },
    navigator: { vibrate: (ms) => vibrateCalls.push(ms) },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    showToast: () => {},
    safeCreateIcons: () => {},
    renderDashboard: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
    console
  };
  vm.runInNewContext(
    `${schemaSrc}\n${utilsSrc}\n${physioSrc}\n${persistSrc}\n${bentoSrc}\n${catalogSrc}\n${hypSrc}\nthis.__getAppState = () => appState; this.__getDashboardData = () => dashboardData;`,
    sandbox
  );

  // Editable biomechanical axis override updates classifyMachineAxis + 6-Axis Radar + Backup JSON
  assert.equal(sandbox.classifyMachineAxis('Maquina Custom X'), null);
  sandbox.setMachineAxisTag('Maquina Custom X', 'pull_v');
  assert.equal(sandbox.classifyMachineAxis('Maquina Custom X'), 'pull_v');

  const radar = cloneRealm(sandbox.computeBiomechanicalRadarData([
    { dateISO: '2026-11-11', sets: [{ machine: 'Maquina Custom X', weight: 60, reps: 10 }] }
  ]));
  const pullVAxis = radar.axes.find(a => a.key === 'pull_v');
  assert.equal(pullVAxis.sets, 1, 'Custom axis override must feed directly into 6-Axis Radar');

  sandbox.__getAppState().sheetsApiToken = 'secret-never-export';
  const backup = cloneRealm(sandbox.buildConfigBackupPayload());
  assert.equal(backup.machineAxisOverrides['maquina custom x'], 'pull_v');
  assert.ok(!JSON.stringify(backup).includes('secret-never-export'), 'Backup JSON must never include API_TOKEN');
  const validated = cloneRealm(sandbox.parseAndValidateConfigBackup(JSON.stringify(backup)));
  assert.equal(validated.ok, true);
  assert.equal(validated.data.machineAxisOverrides['maquina custom x'], 'pull_v');

  // Historical PR detection + haptic micro-vibration (10ms)
  sandbox.__getDashboardData().hypertrophySessions = [
    { dateISO: '2026-11-09', sets: [{ machine: 'Leg press', weight: 80, reps: 12 }] }
  ];
  const bestPr = cloneRealm(sandbox.getMachineBestPR('Leg press'));
  assert.equal(bestPr.weight, 80);
  assert.equal(bestPr.reps, 12);
  assert.equal(bestPr.e1rm, 112);

  assert.equal(sandbox.isSetHistoricalPR({ machine: 'Leg press', weight: 80, reps: 12 }), false);
  assert.equal(sandbox.isSetHistoricalPR({ machine: 'Leg press', weight: 85, reps: 12 }), true);

  sandbox.triggerPRHaptic();
  assert.deepEqual(vibrateCalls, [10], 'triggerPRHaptic must invoke navigator.vibrate(10)');

  // Specular PR Glow CSS compiled in dist/index.html + reduced-motion protected
  const distHtml = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
  assert.ok(distHtml.includes('@keyframes pl40PrGlow'), 'Missing @keyframes pl40PrGlow in dist/index.html');
  assert.ok(distHtml.includes('.pr-glow-pulse'), 'Missing .pr-glow-pulse class in dist/index.html');
  assert.ok(distHtml.includes('.pr-record-row'), 'Missing .pr-record-row class in dist/index.html');
});

// 18. v2.1 Smart Deload (5kg plates), Z2 Surface Filter, Cloud Prefs, Remote Maintenance & Zero Unused Icons
test('v2.1: Deload 5kg math, Z2 surface tag, cloud prefs sync, Apps Script maintenance & PWA PNG icons', () => {
  const schemaSrc = fs.readFileSync(path.join(ROOT, 'src', 'data', 'schema.js'), 'utf8');
  const utilsSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'utils.js'), 'utf8');
  const physioSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'physiology.js'), 'utf8');
  const persistSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'persistence.js'), 'utf8');
  const syncCfgSrc = fs.readFileSync(path.join(ROOT, 'src', 'core', 'sync-config.js'), 'utf8');

  const store = {};
  const sandbox = {
    window: { innerWidth: 390, name: '', location: { protocol: 'file:', hash: '' } },
    document: { getElementById: () => null },
    navigator: { onLine: false },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    showToast: () => {},
    safeCreateIcons: () => {},
    renderDashboard: () => {},
    renderCatalogList: () => {},
    updatePresetHeaderCards: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
    console
  };
  vm.runInNewContext(
    `${schemaSrc}\n${utilsSrc}\n${physioSrc}\n${persistSrc}\n${syncCfgSrc}\nthis.__getAppState = () => appState; this.__getCatalog = () => MACHINE_CATALOG;`,
    sandbox
  );

  // Deload strict 5kg plate rounding
  const d85 = cloneRealm(sandbox.computeDeloadSetTarget(85, 12));
  assert.equal(d85.weight, 75);
  assert.equal(d85.weight % 5, 0);
  assert.equal(d85.reps, 10);

  const d40 = cloneRealm(sandbox.computeDeloadSetTarget(40, 12));
  assert.equal(d40.weight, 35);
  assert.equal(d40.weight % 5, 0);

  const d10 = cloneRealm(sandbox.computeDeloadSetTarget(10, 12));
  assert.equal(d10.weight, 10);
  assert.equal(d10.reps, 10);

  assert.equal(sandbox.computeDeloadRecommendation({ tier: 'verde', score: 86, vagalDropBpm: 30 }).active, false);
  assert.equal(sandbox.computeDeloadRecommendation({ tier: 'amarelo', score: 72, vagalDropBpm: 16, label: 'Amarelo' }).active, true);
  assert.equal(sandbox.computeDeloadRecommendation({ tier: 'protecao', score: 50, vagalDropBpm: 22, label: 'Protecao' }).active, true);

  // Zone 2 surface detection & formatting
  assert.equal(sandbox.detectZone2Surface('Corrida na rua.'), 'rua');
  assert.equal(sandbox.detectZone2Surface('Zona 2 Karvonen limpa'), 'esteira');
  assert.equal(sandbox.detectZone2Surface(sandbox.formatZone2NotesWithSurface('Zona 2 Karvonen limpa', 'rua')), 'rua');
  assert.equal(sandbox.detectZone2Surface(sandbox.formatZone2NotesWithSurface('[Rua] Corrida na rua', 'esteira')), 'esteira');

  // Cloud preferences payload & timestamp merge (never leaks API_TOKEN)
  sandbox.__getAppState().sheetsApiToken = 'top-secret-token-v21';
  const prefsOut = cloneRealm(sandbox.buildCloudPrefsPayload(2000));
  assert.ok(!JSON.stringify(prefsOut).includes('top-secret-token-v21'), 'Cloud prefs must never contain API_TOKEN');
  assert.equal(prefsOut.updatedAt, 2000);

  const applied = sandbox.applyCloudPreferencesIfNewer({
    version: 1,
    updatedAt: 5000,
    userProfile: { heightCm: 181, birthYear: 1985, restingHr: 54, maxHr: 186 },
    machineAxisOverrides: { 'leg press': 'quad' },
    catalog: ['Leg press', 'Remada Cloud v21']
  });
  assert.equal(applied, true, 'Newer cloud prefs must be applied');
  assert.equal(sandbox.__getAppState().userProfile.heightCm, 181);
  assert.ok(sandbox.__getCatalog().includes('Remada Cloud v21'));
  const ignoredStale = sandbox.applyCloudPreferencesIfNewer({ version: 1, updatedAt: 4000, userProfile: { heightCm: 160 } });
  assert.equal(ignoredStale, false, 'Older cloud prefs must not overwrite newer local prefs');

  // Apps Script savePrefs, fixFormulas & userPrefs in doGet
  const gasCode = fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8');
  const propsMap = { API_TOKEN: 'unit-tok' };
  const formulaWrites = {};
  const makeRange = (sheetName, a1) => ({
    setValue: (v) => { formulaWrites[`${sheetName}!${a1}:val`] = v; },
    setFormula: (f) => { formulaWrites[`${sheetName}!${a1}`] = f; },
    getValues: () => [[]],
    getDisplayValues: () => [[]],
    setValues: () => {},
    setNumberFormat: () => {}
  });
  const fakeSheet = (name) => ({
    getLastRow: () => 12,
    getRange: (a1) => makeRange(name, a1)
  });
  const gasSandbox = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in propsMap ? propsMap[k] : null),
        setProperty: (k, v) => { propsMap[k] = String(v); }
      })
    },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput: (txt) => ({ setMimeType: () => ({ getContent: () => txt }) })
    },
    SpreadsheetApp: {
      openById: () => ({
        getSheetByName: (n) => fakeSheet(n),
        getSheets: () => [fakeSheet('Pagina1')]
      })
    },
    console
  };
  vm.runInNewContext(gasCode, gasSandbox);

  // Unauthorized blocked
  const unauthFix = JSON.parse(gasSandbox.doPost({ postData: { contents: JSON.stringify({ action: 'fixFormulas', token: 'wrong' }) } }).getContent());
  assert.equal(unauthFix.code, 'UNAUTHORIZED');

  // Authorized fixFormulas updates Dashboard H11:I22 + Treinos ISNUMBER filter
  const okFix = JSON.parse(gasSandbox.doPost({ postData: { contents: JSON.stringify({ action: 'fixFormulas', token: 'unit-tok' }) } }).getContent());
  assert.equal(okFix.status, 'ok');
  assert.ok(formulaWrites['Treinos!R6'].includes('ISNUMBER(R10:R)'), 'Treinos!R6 must filter out non-date Referencia row');
  assert.ok(formulaWrites['Dashboard!H11'].includes('>=14'), 'Dashboard!H11 must use v2.0 <40kg->14r / >=40kg->12r double progression');
  assert.ok(formulaWrites['Dashboard!R6'].includes('ISNUMBER(Treinos!R10:R)'), 'Dashboard!R6 must filter out non-date Referencia row');

  // Authorized savePrefs + doGet?action=sync round-trip
  const saveRes = JSON.parse(gasSandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'savePrefs', token: 'unit-tok', prefs: { updatedAt: 9999, userProfile: { heightCm: 179 } } }) }
  }).getContent());
  assert.equal(saveRes.status, 'ok');
  assert.equal(saveRes.saved, true);
  const syncGet = JSON.parse(gasSandbox.doGet({ parameter: { action: 'sync', token: 'unit-tok' } }).getContent());
  assert.equal(syncGet.status, 'ok');
  assert.equal(syncGet.userPrefs.userProfile.heightCm, 179);

  // Zero unused icons in src/data/icons.js
  const iconsSrc = fs.readFileSync(path.join(ROOT, 'src', 'data', 'icons.js'), 'utf8');
  const iconKeys = [...iconsSrc.matchAll(/^\s*'([a-z0-9-]+)':/gm)].map(m => m[1]);
  const allSrcText = walkFiles(path.join(ROOT, 'src'))
    .filter(f => /\.(html|js)$/.test(f) && !f.endsWith('icons.js'))
    .map(f => fs.readFileSync(f, 'utf8'))
    .join('\n');
  const unused = iconKeys.filter(k => !allSrcText.includes(k));
  assert.deepEqual(unused, [], `Unused icons found in src/data/icons.js: ${unused.join(', ')}`);

  // PWA PNG icons present in dist/ & manifest.webmanifest
  for (const asset of ['icon-180.png', 'icon-192.png', 'icon-512.png']) {
    const p = path.join(ROOT, 'dist', asset);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 500, `Missing PWA icon in dist/: ${asset}`);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'manifest.webmanifest'), 'utf8'));
  assert.ok(manifest.icons.some(ic => ic.sizes === '192x192' && ic.type === 'image/png'), 'Manifest must include 192x192 PNG');
  assert.ok(manifest.icons.some(ic => ic.sizes === '512x512' && ic.type === 'image/png'), 'Manifest must include 512x512 PNG');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
