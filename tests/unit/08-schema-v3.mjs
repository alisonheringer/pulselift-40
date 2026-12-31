import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, walkFiles, cloneRealm, readSrc } from './_helpers.mjs';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createFullMockSpreadsheet(initialSheets) {
  const sheets = {};
  const createdCopies = [];

  function makeSheet(name, initialRows = []) {
    const grid = initialRows.map(r => r.slice());
    const formats = {};
    let currentName = name;
    let frozenRows = 0;
    const obj = {
      grid,
      formats,
      getName: () => currentName,
      setName: (newName) => {
        delete sheets[currentName];
        currentName = newName;
        sheets[newName] = obj;
      },
      setFrozenRows: (n) => { frozenRows = n; },
      getFrozenRows: () => frozenRows,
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
    return obj;
  }

  Object.entries(initialSheets).forEach(([name, rows]) => {
    sheets[name] = makeSheet(name, rows);
  });

  const ss = {
    sheets,
    createdCopies,
    getSheetByName: (n) => sheets[n] || null,
    getSheets: () => Object.values(sheets),
    insertSheet: (n) => {
      sheets[n] = makeSheet(n, []);
      return sheets[n];
    },
    copy: (name) => {
      createdCopies.push(name);
      return { getName: () => name };
    }
  };
  return ss;
}

export function register(test) {
  // 8.2 Upsert by id + batched multi-table write + formula escape + v2 transition safety
  test('Onda 8 (8.2): Code.gs v3 upsert by id, batched multi-table write, and formula escape', () => {
    const gsCode = readSrc('apps-script/Code.gs');
    const scriptProps = { API_TOKEN: 'tok-v3', SCHEMA_VERSION: '3.0.0' };
    const cacheStore = {};
    let lockAcq = 0;
    let lockRel = 0;

    const ss = createFullMockSpreadsheet({
      Hipertrofia: [['id', 'Data', 'Sessao ID', 'Ordem', 'Exercicio', 'Carga (kg)', 'Reps', 'RIR', 'Tonelagem (kg)', 'e1RM (kg)']],
      Sessoes: [['id', 'Data', 'Tipo', 'Duracao (min)', 'sRPE (0-10)', 'Carga sRPE', 'Observacoes']],
      HIIT: [['id', 'Data', 'Sessao ID', 'Vel. tiro', 'Vel. descanso', 'FC media', 'FC pico', 'FC final', 'HRR60', 'HRR60 fonte', 'HRR60 protocolo', 'Picos por tiro', 'Tempo >= 85% FCmax (s)', 'Fonte FC', 'Observacoes']],
      Zona2: [['id', 'Data', 'Sessao ID', 'Distancia', 'Tempo', 'Vel. media', 'FC media', 'FC 1a metade', 'FC 2a metade', 'Drift (%)', 'FC max', 'Tempo em zona (s)', 'Fonte FC', 'Observacoes']],
      Impedancia: [['id', 'Data', 'Peso (kg)', 'BMI (IMC)', 'Body Fat (%)', 'Muscle (%)', 'RM (kcal)', 'Body Age', 'Visceral Fat']],
      Prontidao: [['id', 'Data', 'FC repouso', 'RMSSD (ms)', 'Sono (h)', 'Qualidade do sono 1-5', 'Dor 1-5', 'Energia 1-5']]
    });

    const sb = {
      console,
      Date,
      Utilities: {
        getUuid: () => '550e8400-e29b-41d4-a716-446655440099',
        formatDate: () => '2026-12-26'
      },
      SpreadsheetApp: { openById: () => ss },
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k) => (k in scriptProps ? scriptProps[k] : null),
          setProperty: (k, v) => { scriptProps[k] = String(v); }
        })
      },
      LockService: {
        getScriptLock: () => ({
          waitLock: () => { lockAcq++; },
          releaseLock: () => { lockRel++; }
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
        createTextOutput: (txt) => ({ _txt: txt, setMimeType() { return this; } })
      }
    };
    vm.runInNewContext(gsCode, sb);

    // 1. Batched multi-table write: hipertrofia + sessoes in single POST
    const hipId = '11111111-1111-4111-8111-111111111111';
    const sessId = '22222222-2222-4222-8222-222222222222';
    const post1 = JSON.parse(sb.doPost({
      postData: {
        contents: JSON.stringify({
          token: 'tok-v3',
          requestId: 'req-batch-1',
          rows: {
            hipertrofia: [[hipId, '26/12/2026', sessId, 'Serie 1 (Set 1)', 'Leg press', 85, 10, 2, 850, 119]],
            sessoes: [[sessId, '26/12/2026', 'forca', 45, 7, 315, '=HYPERLINK("http://bad","x")']]
          }
        })
      }
    })._txt);
    assert.equal(post1.status, 'ok');
    assert.equal(post1.schemaVersion, '3.0.0');
    assert.equal(post1.results.hipertrofia.inserted, 1);
    assert.equal(post1.results.sessoes.inserted, 1);
    assert.equal(lockAcq, 1);
    assert.equal(lockRel, 1);
    assert.equal(ss.sheets.Hipertrofia.grid.length, 2);
    assert.equal(ss.sheets.Sessoes.grid.length, 2);
    assert.equal(ss.sheets.Sessoes.grid[1][6], '\'=HYPERLINK("http://bad","x")', 'Formula injection must be escaped in v3');

    // 2. Replay same row id with a NEW requestId -> must UPDATE IN PLACE (0 duplicates!)
    const post2 = JSON.parse(sb.doPost({
      postData: {
        contents: JSON.stringify({
          token: 'tok-v3',
          requestId: 'req-batch-2',
          rows: {
            hipertrofia: [[hipId, '26/12/2026', sessId, 'Serie 1 (Set 1)', 'Leg press', 90, 10, 1, 900, 123]],
            sessoes: [[sessId, '26/12/2026', 'forca', 50, 8, 400, 'Atualizado']]
          }
        })
      }
    })._txt);
    assert.equal(post2.status, 'ok');
    assert.equal(post2.results.hipertrofia.updated, 1, 'Same id must update in place');
    assert.equal(post2.results.hipertrofia.inserted, 0, 'Same id must not insert a duplicate row');
    assert.equal(ss.sheets.Hipertrofia.grid.length, 2, 'Total rows must remain 2 (header + 1 data row)');
    assert.equal(ss.sheets.Hipertrofia.grid[1][5], 90, 'Updated weight must be written in place');
    assert.equal(ss.sheets.Hipertrofia.grid[1][7], 1, 'Updated RIR must be written in place');
    assert.equal(ss.sheets.Sessoes.grid.length, 2, 'Sessoes row must update in place');
    assert.equal(ss.sheets.Sessoes.grid[1][5], 400);

    // 3. Invalid column count in one table of batch must fail atomically before writing anything
    const badBatch = JSON.parse(sb.doPost({
      postData: {
        contents: JSON.stringify({
          token: 'tok-v3',
          rows: {
            hipertrofia: [['33333333-3333-4333-8333-333333333333', '26/12/2026', sessId, 'S1', 'Arm curl', 30, 10, 2, 300, 42]],
            sessoes: [['bad-row-too-short']]
          }
        })
      }
    })._txt);
    assert.equal(badBatch.status, 'error');
    assert.equal(badBatch.code, 'INVALID_COLUMNS');
    assert.equal(ss.sheets.Hipertrofia.grid.length, 2, 'Atomic batch validation must prevent partial writes');

    // 4. Read back via POST action=sync on v3 sheets
    const syncV3 = JSON.parse(sb.doPost({
      postData: { contents: JSON.stringify({ action: 'sync', token: 'tok-v3' }) }
    })._txt);
    assert.equal(syncV3.status, 'ok');
    assert.equal(syncV3.schemaVersion, '3.0.0');
    assert.equal(syncV3.allHypertrophy.length, 1);
    assert.equal(syncV3.allHypertrophy[0].sets[0].rir, 1);
    assert.equal(syncV3.allSessions.length, 1);
    assert.equal(syncV3.allSessions[0].load, 400);
  });

  // 8.3 Reversible migration migrateToV3_ (dryRun default, backup + copy, 1:1 counts, legacy preserved)
  test('Onda 8 (8.3): migrateToV3_ dryRun makes zero mutations, full migration preserves 1:1 data and legacy tabs', () => {
    const gsCode = readSrc('apps-script/Code.gs');
    const scriptProps = { API_TOKEN: 'tok-mig', SPREADSHEET_ID: 'sheet-mig-test', BACKUP_FOLDER_ID: 'backup-mig-test' };
    const madeCopies = [];

    const treinosRows = new Array(11).fill(null).map(() => new Array(24).fill(''));
    treinosRows[9][1] = new Date(2026, 10, 11); treinosRows[9][2] = 'Serie 1 (Set 1)'; treinosRows[9][3] = 'Leg press'; treinosRows[9][4] = 80; treinosRows[9][5] = 12; treinosRows[9][6] = 960; treinosRows[9][7] = 112;
    treinosRows[9][9] = new Date(2026, 10, 10); treinosRows[9][10] = 11.5; treinosRows[9][11] = 6.0; treinosRows[9][12] = 152; treinosRows[9][13] = 166; treinosRows[9][14] = 136; treinosRows[9][15] = '4x4 ok';
    treinosRows[9][17] = 'Referencia'; treinosRows[9][18] = 5;
    treinosRows[10][1] = new Date(2026, 10, 11); treinosRows[10][2] = 'Serie 2 (Set 1)'; treinosRows[10][3] = 'Arm curl'; treinosRows[10][4] = 30; treinosRows[10][5] = 10; treinosRows[10][6] = 300; treinosRows[10][7] = 40;
    treinosRows[10][17] = new Date(2026, 10, 12); treinosRows[10][18] = 5.0; treinosRows[10][19] = 28.85; treinosRows[10][20] = '5:46 min/km'; treinosRows[10][21] = 138; treinosRows[10][22] = 144; treinosRows[10][23] = 'Z2 ok';

    const bioRows = [
      ['Data', 'Peso (kg)', 'BMI (IMC)', 'Body Fat (%)', 'Muscle (%)', 'RM (kcal)', 'Body Age', 'Visceral Fat'],
      [new Date(2026, 10, 12), 76.4, 24.4, 33.5, 29.1, 1554, 36, 5]
    ];

    const ss = createFullMockSpreadsheet({ Treinos: treinosRows, 'P\u00e1gina1': bioRows });
    let uuidSeq = 0;
    const sb = {
      console,
      Date,
      Utilities: {
        getUuid: () => `00000000-0000-4000-8000-${String(++uuidSeq).padStart(12, '0')}`,
        formatDate: () => '2026-12-26'
      },
      DriveApp: {
        getFileById: () => ({
          makeCopy: (name) => { madeCopies.push(name); return { getName: () => name }; }
        }),
        getFolderById: () => ({
          getFiles: () => ({ hasNext: () => false })
        })
      },
      SpreadsheetApp: { openById: () => ss },
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k) => (k in scriptProps ? scriptProps[k] : null),
          setProperty: (k, v) => { scriptProps[k] = String(v); }
        })
      },
      LockService: {
        getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} })
      },
      CacheService: {
        getScriptCache: () => ({ get: () => null, put: () => {} })
      },
      ContentService: {
        MimeType: { JSON: 'application/json' },
        createTextOutput: (txt) => ({ _txt: txt, setMimeType() { return this; } })
      }
    };
    vm.runInNewContext(gsCode, sb);

    // 1. Unauthorized rejected
    const unauth = JSON.parse(sb.doPost({
      postData: { contents: JSON.stringify({ action: 'migrateV3', dryRun: false }) }
    })._txt);
    assert.equal(unauth.code, 'UNAUTHORIZED');

    // 2. Omitted dryRun defaults to dryRun=true -> ZERO mutations!
    const dryRes = JSON.parse(sb.doPost({
      postData: { contents: JSON.stringify({ action: 'migrateV3', token: 'tok-mig' }) }
    })._txt);
    assert.equal(dryRes.status, 'ok');
    assert.equal(dryRes.dryRun, true);
    assert.equal(dryRes.counts.hipertrofia, 2);
    assert.equal(dryRes.counts.hiit4x4, 1);
    assert.equal(dryRes.counts.zona2, 1);
    assert.equal(dryRes.counts.impedancia, 1);
    assert.equal(dryRes.counts.sessoes, 3);
    assert.equal(madeCopies.length, 0, 'dryRun must not create backup copies');
    assert.ok(ss.getSheetByName('Treinos'), 'dryRun must not rename Treinos');
    assert.equal(ss.getSheetByName('Hipertrofia'), null, 'dryRun must not create v3 sheets');
    assert.equal(scriptProps.SCHEMA_VERSION, undefined, 'dryRun must not set SCHEMA_VERSION');

    // 3. Full migration (dryRun: false)
    const migRes = JSON.parse(sb.doPost({
      postData: { contents: JSON.stringify({ action: 'migrateV3', token: 'tok-mig', dryRun: false }) }
    })._txt);
    assert.equal(migRes.status, 'ok');
    assert.equal(migRes.dryRun, false);
    assert.equal(migRes.schemaVersion, '3.0.0');
    assert.ok(madeCopies.length >= 2, 'Migration must run weekly backup + pre-v3 copy');
    assert.ok(ss.getSheetByName('Treinos_v2_legacy'), 'Treinos must be renamed to Treinos_v2_legacy, never deleted');
    assert.ok(ss.getSheetByName('Pagina1_v2_legacy'), 'Pagina1 must be renamed to Pagina1_v2_legacy, never deleted');
    assert.equal(ss.getSheetByName('Treinos'), null);
    assert.equal(scriptProps.SCHEMA_VERSION, '3.0.0');

    // Verify 1:1 row counts in destination tabs (header + rows)
    assert.equal(ss.sheets.Hipertrofia.grid.length, 1 + 2);
    assert.equal(ss.sheets.Sessoes.grid.length, 1 + 3);
    assert.equal(ss.sheets.HIIT.grid.length, 1 + 1);
    assert.equal(ss.sheets.Zona2.grid.length, 1 + 1);
    assert.equal(ss.sheets.Impedancia.grid.length, 1 + 1);
    assert.equal(ss.sheets.Prontidao.grid.length, 1);

    // Subsequent sync automatically reads v3 layout cleanly
    const syncAfter = JSON.parse(sb.doPost({
      postData: { contents: JSON.stringify({ action: 'sync', token: 'tok-mig' }) }
    })._txt);
    assert.equal(syncAfter.schemaVersion, '3.0.0');
    assert.equal(syncAfter.allHypertrophy.length, 1);
    assert.equal(syncAfter.allHypertrophy[0].sets.length, 2);
    assert.equal(syncAfter.allSessions.length, 3);
    assert.equal(syncAfter.allHiit.length, 1);
    assert.equal(syncAfter.allZ2.length, 1);
    assert.equal(syncAfter.allBio.length, 1);
  });

  // 8.4 Dual-read client (v2 & v3 fixtures) + v3 batched payload emission (including RIR, sRPE, Z2 halves)
  test('Onda 8 (8.4/8.5): Dual-read client parses v2 & v3 fixtures and builds v3 batched payloads', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const persistSrc = readSrc('src/core/persistence.js');
    const syncPayloadSrc = readSrc('src/core/sync-payload.js');
    const syncSrc = readSrc('src/core/sync.js');

    const fakeInputs = {
      workoutDate: { value: '2026-12-26' },
      hiitDate: { value: '2026-12-26' },
      hiitSpeedTiro: { value: '12.0' },
      hiitSpeedDesc: { value: '8.5' },
      hiitFcMedia: { value: '163' },
      hiitFcFinal: { value: '165' },
      hiitHrr60: { value: '134' },
      hiitNotes: { value: '4x4 v3' },
      z2Date: { value: '2026-12-26' },
      z2Dist: { value: '5.0' },
      z2Speed: { value: '10.5' },
      z2Fc: { value: '139' },
      z2FcMax: { value: '145' },
      z2FcFirstHalf: { value: '136' },
      z2FcSecondHalf: { value: '141' },
      z2Notes: { value: 'Esteira 1%' },
      bioDate: { value: '2026-12-26' },
      bioWeight: { value: '76.2' },
      bioBmi: { value: '24.3' },
      bioFat: { value: '31.8' },
      bioMuscle: { value: '30.2' },
      bioRm: { value: '1560' },
      bioAge: { value: '36' },
      bioVisceral: { value: '5' }
    };

    const sb = {
      window: {},
      document: { getElementById: (id) => fakeInputs[id] || null },
      crypto: globalThis.crypto,
      saveCatalog: () => {},
      renderCatalogList: () => {},
      updatePresetHeaderCards: () => {},
      hasOngoingWorkoutProgress: () => false,
      applySessionPresetData: () => {},
      renderBisets: () => {},
      updateSummaryMetrics: () => {},
      renderDashboard: () => {},
      showToast: () => {},
      setTimeout,
      clearTimeout,
      console
    };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${utilsSrc}\n${persistSrc}\n${syncPayloadSrc}\n${syncSrc}`, sb);

    // 1. Apply v2 fixture -> client switches to v2 write mode
    const resV2 = cloneRealm(sb.applyCloudSyncPayload({
      schemaVersion: '2.1.0',
      allHypertrophy: [{ dateISO: '2026-12-20', date: '20/12/2026', sets: [{ machine: 'Leg press', weight: 80, reps: 10 }] }],
      allHiit: [{ dateISO: '2026-12-21', speedTiro: 11.5, fcFinal: 164, hrr60: 134 }],
      allZ2: [{ dateISO: '2026-12-22', dist: 5, speed: 10.2, fc: 138 }],
      allBio: [{ date: '2026-12-22', weight: 76.5 }]
    }));
    assert.equal(resV2.isV3, false);
    assert.equal(vm.runInNewContext('appState.remoteSchemaVersion', sb), '2.1.0');
    const z2V2Payload = cloneRealm(sb.buildPayloadForTarget('z2'));
    assert.equal(z2V2Payload.sheet, 'Treinos');
    assert.equal(z2V2Payload.rows[0].length, 7);

    // 2. Apply v3 fixture -> client switches to v3 batched mode and loads sessions + RIR + Z2 halves
    const resV3 = cloneRealm(sb.applyCloudSyncPayload({
      schemaVersion: '3.0.0',
      allHypertrophy: [{ dateISO: '2026-12-25', date: '25/12/2026', sets: [{ id: 's1', machine: 'Leg press', weight: 85, reps: 10, rir: 2 }] }],
      allSessions: [{ id: 'sess-1', dateISO: '2026-12-25', type: 'forca', durationMin: 45, srpe: 7, load: 315 }],
      allHiit: [{ id: 'h1', dateISO: '2026-12-24', speedTiro: 12.0, fcFinal: 165, hrr60: 134, fonte: 'manual', protocolo: 'ativo' }],
      allZ2: [{ id: 'z1', dateISO: '2026-12-23', dist: 5, speed: 10.5, fc: 139, fcFirstHalf: 136, fcSecondHalf: 141, driftPct: 3.7 }],
      allBio: [{ id: 'b1', date: '2026-12-25', weight: 76.2 }],
      allReadiness: [{ id: 'p1', dateISO: '2026-12-25', restingHr: 56, rmssd: 62, sleepHours: 7.5 }]
    }));
    assert.equal(resV3.isV3, true);
    assert.equal(vm.runInNewContext('dashboardData.sessions.length', sb), 1);
    assert.equal(vm.runInNewContext('dashboardData.readinessHistory.length', sb), 1);
    assert.equal(vm.runInNewContext('dashboardData.z2Sessions[0].driftPct', sb), 3.7);

    // 3. Build v3 batched payload for hipertrofia with RIR + sRPE + duration
    vm.runInNewContext(`appState.sets = [
      { biset: 1, machine: 'Leg press', weight: 85, reps: 10, rir: 2, completed: true },
      { biset: 1, machine: 'Arm curl', weight: 30, reps: 10, rir: null, completed: true }
    ];`, sb);
    const hipV3 = cloneRealm(sb.buildPayloadForTarget('hipertrofia', { sessionMeta: { durationMin: 45, srpe: 7, notes: 'Solido' } }));
    assert.equal(hipV3.schemaVersion, '3.0.0');
    assert.equal(hipV3.sheet, 'Hipertrofia');
    assert.equal(hipV3.rows.hipertrofia.length, 2);
    assert.equal(hipV3.rows.hipertrofia[0].length, 10);
    assert.match(hipV3.rows.hipertrofia[0][0], UUID_V4_RE);
    assert.equal(hipV3.rows.hipertrofia[0][7], 2, 'RIR=2 must be exported in col 8');
    assert.equal(hipV3.rows.hipertrofia[1][7], '', 'Empty RIR must export empty string');
    assert.equal(hipV3.rows.sessoes.length, 1);
    assert.equal(hipV3.rows.sessoes[0].length, 7);
    assert.equal(hipV3.rows.sessoes[0][0], hipV3.rows.hipertrofia[0][2], 'Sessao ID must link hipertrofia and sessoes');
    assert.equal(hipV3.rows.sessoes[0][5], 315, 'Carga sRPE must equal duration * srpe');

    // 4. Build v3 batched payload for Z2 with half-HR drift
    const z2V3 = cloneRealm(sb.buildPayloadForTarget('z2', { sessionMeta: { srpe: 5 } }));
    assert.equal(z2V3.sheet, 'Zona2');
    assert.equal(z2V3.rows.zona2[0].length, 14);
    assert.equal(z2V3.rows.zona2[0][7], 136);
    assert.equal(z2V3.rows.zona2[0][8], 141);
    assert.equal(z2V3.rows.zona2[0][9], 3.68);
    assert.equal(z2V3.rows.sessoes[0].length, 7);
    assert.equal(z2V3.rows.sessoes[0][2], 'z2');
  });

  // 8.6 Weekly muscle volume (hard sets RIR <= 3 or empty, 10-20 target)
  test('Onda 8 (8.6): computeWeeklyMuscleVolume counts hard sets (RIR <= 3 or empty) with 10-20 target band', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const physioLoadSrc = readSrc('src/core/physiology-load.js');
    const sb = { console };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${physioLoadSrc}`, sb);

    const sessions = [
      // Outside 7-day window (10 days before anchor) -> must be ignored
      { dateISO: '2026-12-10', sets: [{ machine: 'Leg press', weight: 85, reps: 10, rir: 1 }] },
      // Inside 7-day window (anchor = 2026-12-20, window 12-14..12-20)
      {
        dateISO: '2026-12-15',
        sets: [
          ...new Array(6).fill({ machine: 'Leg press', weight: 85, reps: 10, rir: 2 }),
          { machine: 'Leg extension', weight: 40, reps: 10, rir: 4 }, // RIR 4 = warm-up, excluded from hard sets!
          ...new Array(4).fill({ machine: 'Arm curl', weight: 30, reps: 10, rir: null }) // Empty RIR counts as hard set!
        ]
      },
      {
        dateISO: '2026-12-19',
        sets: [
          ...new Array(6).fill({ machine: 'Leg extension', weight: 40, reps: 10, rir: 1 }),
          ...new Array(22).fill({ machine: 'Chest press', weight: 55, reps: 10, rir: 0 })
        ]
      }
    ];

    const vol = cloneRealm(sb.computeWeeklyMuscleVolume(sessions, '2026-12-20'));
    assert.equal(vol.windowStartISO, '2026-12-14');
    assert.equal(vol.windowEndISO, '2026-12-20');
    assert.equal(vol.sessionsCount, 2);

    const quad = vol.groups.find(g => g.key === 'quad');
    const arms = vol.groups.find(g => g.key === 'arms');
    const pushH = vol.groups.find(g => g.key === 'push_h');

    assert.equal(quad.hardSets, 12, 'Quad must have 12 hard sets (6 + 6, excluding RIR=4)');
    assert.equal(quad.totalSets, 13, 'Quad total sets includes warm-up set');
    assert.equal(quad.status, 'optimal', '12 hard sets must fall in 10-20 optimal band');

    assert.equal(arms.hardSets, 4, 'Empty RIR sets must count as hard sets');
    assert.equal(arms.status, 'low', '4 hard sets must be marked low (< 10)');

    assert.equal(pushH.hardSets, 22);
    assert.equal(pushH.status, 'high', '22 hard sets must be marked high (> 20)');
  });

  // 8.7 Session-RPE Load & Foster Monotony + scientific copy guardrail (no injury prediction claims)
  test('Onda 8 (8.7): computeSessionRpeLoad computes week vs 4w avg, Foster monotony/strain, and zero injury-prediction copy', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const physioLoadSrc = readSrc('src/core/physiology-load.js');
    const sb = { console };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${physioLoadSrc}`, sb);

    // 4 weeks ending 2026-12-28 (window 2026-12-01 .. 2026-12-28)
    const sessions = [
      // Week 1 (12-01..12-07): 300 AU
      { dateISO: '2026-12-02', type: 'forca', durationMin: 50, srpe: 6 },
      // Week 2 (12-08..12-14): 400 AU
      { dateISO: '2026-12-10', type: 'forca', durationMin: 50, srpe: 8 },
      // Week 3 (12-15..12-21): 500 AU
      { dateISO: '2026-12-17', type: 'forca', durationMin: 50, srpe: 6 },
      { dateISO: '2026-12-19', type: 'z2', durationMin: 40, srpe: 5 },
      // Current Week 4 (12-22..12-28): 315 + 200 + 285 = 800 AU across 3 days (4 rest days = 0)
      { dateISO: '2026-12-22', type: 'forca', durationMin: 45, srpe: 7 }, // 315
      { dateISO: '2026-12-24', type: 'z2', durationMin: 40, srpe: 5 },    // 200
      { dateISO: '2026-12-26', type: 'hiit', durationMin: 30, srpe: 9.5 } // 285
    ];

    const res = cloneRealm(sb.computeSessionRpeLoad(sessions, '2026-12-28'));
    assert.equal(res.hasData, true);
    assert.equal(res.weekLoad, 800);
    assert.equal(res.fourWeekAvg, 500, '(300 + 400 + 500 + 800) / 4 = 500');
    assert.equal(res.deltaPctVs4w, 60);
    assert.equal(res.sessionsInWeek, 3);
    assert.equal(res.sessionsIn28d, 7);
    assert.ok(res.monotony > 0.7 && res.monotony < 1.0, `Expected realistic monotony (~0.84), got ${res.monotony}`);
    assert.equal(res.strain, Math.round(res.weekLoad * res.monotony));

    // Edge case: identical daily load all 7 days -> stdev === 0 -> monotony must be null (no Infinity/NaN)
    const flatSessions = [22, 23, 24, 25, 26, 27, 28].map(d => ({
      dateISO: `2026-12-${d}`,
      type: 'z2',
      durationMin: 30,
      srpe: 5
    }));
    const flatRes = cloneRealm(sb.computeSessionRpeLoad(flatSessions, '2026-12-28'));
    assert.equal(flatRes.weekLoad, 1050);
    assert.equal(flatRes.monotony, null, 'Zero daily stdev must return null monotony instead of Infinity');
    assert.equal(flatRes.strain, null);

    // Scientific copy guardrail: src/ must never promise injury prediction or ACWR injury forecasting
    const srcFiles = walkFiles(path.join(ROOT, 'src')).filter(f => /\.(js|html)$/.test(f));
    for (const f of srcFiles) {
      const text = fs.readFileSync(f, 'utf8');
      const rel = path.relative(ROOT, f);
      assert.ok(!/prev[e\u00ea]r?\s+les[\u00e3a]o|risco\s+de\s+les[\u00e3a]o|acwr/i.test(text), `Unfounded injury-prediction / ACWR copy found in ${rel}`);
    }
  });
}
