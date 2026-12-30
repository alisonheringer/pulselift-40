import assert from 'node:assert/strict';
import vm from 'node:vm';
import { cloneRealm, readSrc } from './_helpers.mjs';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function register(test) {
  // Pure domain unit tests (progression, BRT local date, Zone 2 metrics, UUID requestId, same-day cardio, payloads)
  test('Unit tests: progression, BRT date, UUID requestId, same-day cardio merge, and 4 payloads', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const persistSrc = readSrc('src/core/persistence.js');
    const syncPayloadSrc = readSrc('src/core/sync-payload.js');
    const syncSrc = readSrc('src/core/sync.js');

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
      crypto: globalThis.crypto,
      console
    };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${utilsSrc}\n${persistSrc}\n${syncPayloadSrc}\n${syncSrc}`, sandbox);

    // 6.2 Strict 8-10-12 double progression (ceiling 12 reps, floor 8 reps, strict 5kg steps)
    assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(40, 12)), { weight: 45, reps: 8, badge: '+5 kg' });
    assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(40, 11)), { weight: 40, reps: 12, badge: '+1 rep' });
    assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(60, 12)), { weight: 65, reps: 8, badge: '+5 kg' });
    assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(100, 10)), { weight: 100, reps: 11, badge: '+1 rep' });
    assert.deepEqual(cloneRealm(sandbox.computeProgressionStep(100, 12)), { weight: 105, reps: 8, badge: '+5 kg' });

    const lateNight = new Date(2026, 10, 27, 23, 30, 0);
    assert.equal(sandbox.getLocalISODate(lateNight), '2026-11-27');

    assert.equal(sandbox.normalizeToISODate('Date(2026, 10, 11)'), '2026-11-11');
    assert.equal(sandbox.normalizeToISODate('2026-11-11'), '2026-11-11');
    assert.equal(sandbox.normalizeToISODate('11/11/2026'), '2026-11-11');
    assert.equal(sandbox.normalizeToISODate('11/11', '2026'), '2026-11-11');
    assert.equal(sandbox.normalizeToISODate('46337'), '2026-11-11');

    // 5.8 Same-day cardio sessions preserved via dateISO + createdAt
    const z2Morning = { dateISO: '2026-11-12', createdAt: '2026-11-12T07:00:00.000Z', dist: 5.0, speed: 10.2, fc: 136 };
    const z2Evening = { dateISO: '2026-11-12', createdAt: '2026-11-12T18:30:00.000Z', dist: 6.0, speed: 10.5, fc: 140 };
    const mergedZ2 = cloneRealm(sandbox.mergeByKey([z2Morning], [z2Evening], 'dateISO'));
    assert.equal(mergedZ2.length, 2, 'Two Z2 sessions on the same day must both be preserved');
    assert.equal(mergedZ2[0].dist, 5.0);
    assert.equal(mergedZ2[1].dist, 6.0);

    const z2m = cloneRealm(sandbox.computeZone2Metrics(5.0, 10.4));
    assert.equal(z2m.timeMin, 28.85);
    assert.equal(z2m.paceStr, '5:46 min/km');
    assert.equal(z2m.timeLabel, '28m 51s');

    vm.runInNewContext(`appState.remoteSchemaVersion = '2.1.0';
      appState.sets = [
      { biset: 1, machine: 'Arm curl', weight: 30, reps: 10, completed: true },
      { biset: 2, machine: 'Leg press', weight: 80, reps: 12, completed: false }
    ];`, sandbox);
    const pHip = cloneRealm(sandbox.buildPayloadForTarget('hipertrofia'));
    assert.equal(pHip.sheet, 'Treinos');
    assert.equal(pHip.startCol, 2);
    assert.equal(pHip.rows.length, 1);
    assert.equal(pHip.rows[0].length, 7);
    assert.equal(pHip.rows[0][0], '27/11/2026');
    // 5.7 UUID v4 requestId
    assert.match(pHip.requestId, UUID_V4_RE, 'requestId must be a valid UUID v4');

    const p4x4 = cloneRealm(sandbox.buildPayloadForTarget('4x4'));
    assert.equal(p4x4.sheet, 'Treinos');
    assert.equal(p4x4.startCol, 10);
    assert.equal(p4x4.rows[0].length, 7);
    assert.equal(p4x4.rows[0][1], 11.8);
    assert.equal(p4x4.rows[0][2], 8.5);
    assert.ok(!JSON.stringify(p4x4.rows[0]).includes('min/km'), '4x4 must never export min/km strings');
    assert.match(p4x4.requestId, UUID_V4_RE);

    const pZ2 = cloneRealm(sandbox.buildPayloadForTarget('z2'));
    assert.equal(pZ2.sheet, 'Treinos');
    assert.equal(pZ2.startCol, 18);
    assert.equal(pZ2.rows[0].length, 7);
    assert.deepEqual(pZ2.rows[0], ['27/11/2026', 5.0, 28.85, '5:46 min/km', 138, 144, 'Karvonen limpa']);

    const pBio = cloneRealm(sandbox.buildPayloadForTarget('impedancia'));
    assert.equal(pBio.sheet, 'P\u00e1gina1');
    assert.equal(pBio.startCol, 1);
    assert.equal(pBio.rows[0].length, 8);
    assert.deepEqual(pBio.rows[0], ['27/11/2026', 76.4, 24.4, 33.5, 29.1, 1554, 36, 5]);
  });

  // Apps Script end-to-end simulation (fail-closed auth, POST sync, doGet ping, formula escape, 21600s TTL)
  test('Apps Script: fail-closed auth, POST sync, doGet ping, formula escape, and 21600s dedupe TTL', () => {
    const gsCode = readSrc('apps-script/Code.gs');
    const manifest = JSON.parse(readSrc('apps-script/appsscript.json'));
    assert.equal(manifest.timeZone, 'America/Sao_Paulo');
    assert.equal(manifest.runtimeVersion, 'V8');

    // Simulated clock cache supporting TTL verification (5.7)
    let simNowSec = 1000000;
    const cacheStore = {};
    const scriptProps = { API_TOKEN: 'secret-test-token' };
    let lockAcquiredCount = 0;
    let lockReleasedCount = 0;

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
        getScriptProperties: () => ({ getProperty: (k) => (k in scriptProps ? scriptProps[k] : null) })
      },
      LockService: {
        getScriptLock: () => ({
          waitLock: () => { lockAcquiredCount++; },
          releaseLock: () => { lockReleasedCount++; }
        })
      },
      CacheService: {
        getScriptCache: () => ({
          get: (k) => {
            const entry = cacheStore[k];
            if (!entry) return null;
            if (simNowSec >= entry.expiresAt) {
              delete cacheStore[k];
              return null;
            }
            return entry.val;
          },
          put: (k, v, ttlSec) => {
            cacheStore[k] = { val: v, ttl: ttlSec, expiresAt: simNowSec + (ttlSec || 600) };
          }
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

    // 5.4 Fail-closed: empty API_TOKEN in Script Properties must DENY access
    scriptProps.API_TOKEN = '';
    const failClosedRes = JSON.parse(gasSandbox.doPost({
      postData: { contents: JSON.stringify({ action: 'sync', token: '' }) }
    })._txt);
    assert.equal(failClosedRes.status, 'error');
    assert.equal(failClosedRes.code, 'UNAUTHORIZED', 'Empty API_TOKEN must fail closed');
    scriptProps.API_TOKEN = 'secret-test-token';

    // A. Unauthorized rejected when token missing or wrong
    const unauthRes = JSON.parse(gasSandbox.doPost({
      postData: { contents: JSON.stringify({ target: 'zona2', rows: [['27/11/2026', 5, 28.85, '5:46 min/km', 138, 144, 'ok']] }) }
    })._txt);
    assert.equal(unauthRes.status, 'error');
    assert.equal(unauthRes.code, 'UNAUTHORIZED');

    // B. Wrong column count rejected
    const badColsRes = JSON.parse(gasSandbox.doPost({
      postData: { contents: JSON.stringify({ token: 'secret-test-token', target: 'zona2', rows: [['27/11/2026', 5, 10.4, 138, 'old5col']] }) }
    })._txt);
    assert.equal(badColsRes.status, 'error');
    assert.equal(badColsRes.code, 'INVALID_COLUMNS');

    // 5.5 Formula injection escape after numeric coercion
    const coercedFormula = cloneRealm(gasSandbox.coerceRowForTable_('zona2', [
      '27/11/2026', '-5', '28,85', '=HYPERLINK("http://evil","x")', '138', '144', '@SUM(A1:A2)'
    ]));
    assert.equal(coercedFormula[1], -5, 'Negative number in numeric column must remain a number (-5)');
    assert.equal(coercedFormula[3], '\'=HYPERLINK("http://evil","x")', 'Formula string must be prefixed with single quote');
    assert.equal(coercedFormula[6], "'@SUM(A1:A2)", '@ formula string must be prefixed with single quote');

    const coercedTab = cloneRealm(gasSandbox.coerceRowForTable_('hipertrofia', [
      '27/11/2026', '+1', '\t=cmd', '80', '10', '800', '106.7'
    ]));
    assert.equal(coercedTab[1], "'+1");
    assert.equal(coercedTab[2], "'\t=cmd");

    // C. Valid 7-col Zona 2 write at row 12 with 21600s cache TTL
    const okPostPayload = {
      token: 'secret-test-token',
      target: 'zona2',
      requestId: '550e8400-e29b-41d4-a716-446655440000',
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
    assert.equal(cacheStore['pl40_req_550e8400-e29b-41d4-a716-446655440000'].ttl, 21600, 'Cache TTL must be 21600s (6h)');

    // 5.7 Replay after 11 minutes (660s) must still be deduplicated without double-writing
    simNowSec += 660;
    const dupRes = JSON.parse(gasSandbox.doPost({ postData: { contents: JSON.stringify(okPostPayload) } })._txt);
    assert.equal(dupRes.status, 'ok');
    assert.equal(dupRes.duplicate, true, 'Replay after 11 min must be blocked as duplicate');
    assert.equal(dupRes.row, 12);
    assert.equal(mockTreinos.grid.length, 12);

    // 5.3 doGet returns ping only (never leaks health data)
    const getPing = JSON.parse(gasSandbox.doGet({ parameter: { action: 'sync', token: 'secret-test-token' } })._txt);
    assert.equal(getPing.status, 'ok');
    assert.equal(getPing.ping, true, 'doGet must only return ping=true');
    assert.equal(getPing.allHypertrophy, undefined, 'doGet must never return health records');

    // 5.3 doPost action=sync reads chronologically, skips Referencia, derives Z2 speed
    const syncRes = JSON.parse(gasSandbox.doPost({
      postData: { contents: JSON.stringify({ action: 'sync', token: 'secret-test-token' }) }
    })._txt);
    assert.equal(syncRes.status, 'ok');
    assert.equal(syncRes.lastDate, '11/11/2026', 'lastDate must be chronologically latest');
    assert.equal(syncRes.allHiit.length, 1);
    assert.equal(syncRes.allHiit[0].speedTiro, 11.5);
    assert.equal(syncRes.allZ2.length, 2, 'Referencia row must be skipped; 12/11 + 27/11 returned');
    assert.equal(syncRes.allZ2[0].speed, 10.4);
    assert.equal(syncRes.allBio.length, 1);
    assert.equal(syncRes.allBio[0].weight, 76.4);

    // F. fixSheetFormulasOnce updates Dashboard + Treinos KPI ranges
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
    gasSandbox.SpreadsheetApp.openById = () => /** @type {any} */ (formulaMockSS);
    const fixRes = cloneRealm(gasSandbox.fixSheetFormulasOnce());
    assert.equal(fixRes.status, 'ok');
    assert.equal(dashFormulas.B6, "=INDEX('P\u00e1gina1'!B2:B, COUNTA('P\u00e1gina1'!B2:B))");
    assert.equal(dashFormulas.J6, '=IFERROR(MAX(Treinos!H10:H), 0)');
    assert.equal(dashFormulas.P6, '=IFERROR(ROUND(B6*(F6/100), 2), 0)');
    assert.ok(dashFormulas.R6.includes('Treinos!S10:S*1000'));
    assert.equal(dashFormulas.T6, '=IFERROR(COUNTIF(G11:G22, ">0"), 0)');
    assert.equal(dashFormulas.C11, '=COUNTIF(Treinos!$D$10:$D, B11)');
    assert.equal(dashFormulas.C23, '=IFERROR(SUM(C11:C22), 0)');
    assert.equal(dashValues.P5, 'MASSA MUSCULAR ESQ. (KG)');
    assert.equal(treinosFormulas.B6, '=IFERROR(SUM(G10:G), 0)');
    assert.equal(treinosFormulas.T6, '=IFERROR(SUM(FILTER(T10:T, ISNUMBER(R10:R), T10:T>0)), 0)');
    assert.equal(treinosFormulas.V6, '=IFERROR(AVERAGE(FILTER(V10:V, ISNUMBER(R10:R), V10:V>0)), "-")');
    assert.ok(treinosFormulas.Y6.includes('S10:S*1000'));
  });
}
