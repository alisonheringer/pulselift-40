import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readSrc, cloneRealm } from './_helpers.mjs';

function createMockGasEnvV3({ apiToken = 'secret-v3-token', initialTabs = {} } = {}) {
  const sheets = {};
  const makeSheet = (name, rows = []) => {
    const data = rows.map(r => r.slice());
    return {
      getName: () => name,
      getLastRow: () => data.length,
      getLastColumn: () => data.reduce((m, r) => Math.max(m, r.length), 0),
      getRange: (row, col, numRows = 1, numCols = 1) => ({
        getValues: () => {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const srcRow = data[row - 1 + r] || [];
            const slice = [];
            for (let c = 0; c < numCols; c++) {
              slice.push(srcRow[col - 1 + c] !== undefined ? srcRow[col - 1 + c] : '');
            }
            out.push(slice);
          }
          return out;
        },
        getDisplayValues: () => {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const srcRow = data[row - 1 + r] || [];
            const slice = [];
            for (let c = 0; c < numCols; c++) {
              const v = srcRow[col - 1 + c];
              slice.push(v === undefined || v === null ? '' : String(v));
            }
            out.push(slice);
          }
          return out;
        },
        setValues: (vals) => {
          for (let r = 0; r < vals.length; r++) {
            const targetIdx = row - 1 + r;
            while (data.length <= targetIdx) data.push([]);
            for (let c = 0; c < vals[r].length; c++) {
              data[targetIdx][col - 1 + c] = vals[r][c];
            }
          }
        },
        setNumberFormat: () => {}
      }),
      deleteRow: (rowNum) => {
        const idx = rowNum - 1;
        if (idx >= 0 && idx < data.length) data.splice(idx, 1);
      },
      _data: data
    };
  };

  Object.keys(initialTabs).forEach(name => {
    sheets[name] = makeSheet(name, initialTabs[name]);
  });

  const props = { API_TOKEN: apiToken, SPREADSHEET_ID: 'sheet-v3-test' };
  const cacheStore = {};
  const sandbox = {
    SpreadsheetApp: {
      openById: () => ({
        getSheetByName: (name) => sheets[name] || null,
        getSheets: () => Object.values(sheets)
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in props ? props[k] : null),
        setProperty: (k, v) => { props[k] = String(v); }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (k in cacheStore ? cacheStore[k] : null),
        put: (k, v) => { cacheStore[k] = String(v); }
      })
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {},
        releaseLock: () => {}
      })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({
        _text: txt,
        setMimeType() { return this; },
        getContent() { return this._text; }
      })
    },
    Utilities: {
      getUuid: () => '00000000-0000-4000-8000-000000000099',
      newBlob: (t) => ({ getBytes: () => Buffer.from(String(t), 'utf8') })
    },
    console
  };

  vm.runInNewContext(readSrc('apps-script/Code.gs'), sandbox);
  const callPost = (bodyObj) => {
    const out = sandbox.doPost({ postData: { contents: JSON.stringify(bodyObj) } });
    return JSON.parse(out.getContent());
  };
  return { sandbox, sheets, callPost };
}

export function register(test) {
  test('11B.1: Code.gs updateRow and deleteRows by UUID enforce auth, v3 schema, formula escape, bottom-up delete and idempotency', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const schemaBox = {};
    vm.runInNewContext(`${schemaSrc}\nthis.__SCHEMA = SCHEMA_PL40;`, schemaBox);
    const colsHip = schemaBox.__SCHEMA.tables.hipertrofia.columns;

    const env = createMockGasEnvV3({
      apiToken: 'tok-11b',
      initialTabs: {
        Meta: [['chave', 'valor'], ['schema_version', '3.0.0']],
        Hipertrofia: [
          colsHip.slice(),
          ['uuid-1', '20/12/2026', 'sess-1', 'Serie 1', 'Arm curl', 30, 10, 2, 300, 40],
          ['uuid-2', '20/12/2026', 'sess-1', 'Serie 2', 'Leg press', 75, 10, 2, 750, 100],
          ['uuid-3', '21/12/2026', 'sess-2', 'Serie 1', 'Lat machine', 55, 10, 1, 550, 73.3]
        ]
      }
    });

    // Unauthorized blocked
    const unauth = env.callPost({ token: 'wrong', action: 'deleteRows', target: 'hipertrofia', ids: ['uuid-1'] });
    assert.equal(unauth.status, 'error');
    assert.equal(unauth.code, 'UNAUTHORIZED');

    // updateRow updates in-place + escapes formula injection
    const updatedRow = ['uuid-2', '20/12/2026', 'sess-1', 'Serie 2', '=HYPERLINK("bad")', 80, 10, 1, 800, 106.7];
    const updRes = env.callPost({
      token: 'tok-11b',
      action: 'updateRow',
      target: 'hipertrofia',
      id: 'uuid-2',
      row: updatedRow,
      requestId: 'req-upd-1'
    });
    assert.equal(updRes.status, 'ok');
    assert.equal(updRes.updated, 1);
    assert.equal(updRes.row, 3);
    assert.equal(env.sheets.Hipertrofia._data[2][4], '\'=HYPERLINK("bad")');
    assert.equal(env.sheets.Hipertrofia._data[2][5], 80);

    // Idempotent replay for updateRow
    const updDup = env.callPost({
      token: 'tok-11b',
      action: 'updateRow',
      target: 'hipertrofia',
      id: 'uuid-2',
      row: updatedRow,
      requestId: 'req-upd-1'
    });
    assert.equal(updDup.status, 'ok');
    assert.equal(updDup.duplicate, true);

    // Non-existent UUID returns ROW_NOT_FOUND without duplicating
    const missingUpd = env.callPost({
      token: 'tok-11b',
      action: 'updateRow',
      target: 'hipertrofia',
      id: 'uuid-missing',
      row: updatedRow,
      requestId: 'req-upd-missing'
    });
    assert.equal(missingUpd.status, 'error');
    assert.equal(missingUpd.code, 'ROW_NOT_FOUND');
    assert.equal(env.sheets.Hipertrofia._data.length, 4);

    // deleteRows deletes multiple rows bottom-up without index shift
    const delRes = env.callPost({
      token: 'tok-11b',
      action: 'deleteRows',
      target: 'hipertrofia',
      ids: ['uuid-1', 'uuid-3', 'uuid-ghost'],
      requestId: 'req-del-1'
    });
    assert.equal(delRes.status, 'ok');
    assert.equal(delRes.deleted, 2);
    assert.equal(delRes.notFound, 1);
    assert.equal(env.sheets.Hipertrofia._data.length, 2);
    assert.equal(env.sheets.Hipertrofia._data[1][0], 'uuid-2');

    // Idempotent replay for deleteRows
    const delDup = env.callPost({
      token: 'tok-11b',
      action: 'deleteRows',
      target: 'hipertrofia',
      ids: ['uuid-1'],
      requestId: 'req-del-1'
    });
    assert.equal(delDup.status, 'ok');
    assert.equal(delDup.duplicate, true);

    // v2 sheet rejects UUID CRUD cleanly
    const envV2 = createMockGasEnvV3({
      apiToken: 'tok-11b',
      initialTabs: { Treinos: [['Data']] }
    });
    const v2Del = envV2.callPost({
      token: 'tok-11b',
      action: 'deleteRows',
      target: 'hipertrofia',
      ids: ['uuid-1'],
      requestId: 'req-v2-del'
    });
    assert.equal(v2Del.status, 'error');
    assert.equal(v2Del.code, 'SCHEMA_V3_REQUIRED');
  });

  test('11B.2: Bell (2023) volume-based deload preserves 5kg plate loads, cuts 33-50% Sets and supports 6s Undo', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const physioLoadSrc = readSrc('src/core/physiology-load.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const hypSrc = readSrc('src/ui/hypertrophy.js');

    /** @type {any} */
    let capturedToastOpts = null;
    const sandbox = {
      window: { innerWidth: 390 },
      document: { getElementById: () => null },
      navigator: {},
      appState: {
        sets: [],
        collapsedBisets: {},
        customBaseSets: [],
        activePreset: 'suggested'
      },
      dashboardData: { hypertrophySessions: [] },
      lastMotorReadiness: { tier: 'amarelo', score: 62, label: 'Amarelo' },
      SUGGESTED_WORKOUT_SETS: [],
      renderBisets: () => {},
      syncState: () => {},
      safeCreateIcons: () => {},
      showToast: (_msg, opts) => { capturedToastOpts = opts || null; },
      console
    };

    vm.runInNewContext(
      `${schemaSrc}\n${physioSrc}\n${physioLoadSrc}\n${utilsSrc}\n${hypSrc}\nthis.__BASE = DEFAULT_BASE_SETS;`,
      sandbox
    );

    // Light load (10kg) and heavy load (85kg) preserve exact 5kg plate load
    const tLight = cloneRealm(sandbox.computeDeloadSetTarget(10, 12));
    assert.equal(tLight.weight, 10);
    assert.equal(tLight.reps, 9);
    assert.equal(tLight.rirTarget, 3);

    const tProt = cloneRealm(sandbox.computeDeloadSetTarget(75, 12, { rirTarget: 4 }));
    assert.equal(tProt.weight, 75);
    assert.equal(tProt.reps, 8);
    assert.equal(tProt.rirTarget, 4);

    // Session plan on 7-Set DEFAULT_BASE_SETS cuts Sets within 33-50% while keeping plate weights intact
    const plan = cloneRealm(sandbox.computeDeloadSessionPlan(sandbox.__BASE, { tier: 'amarelo', score: 62 }));
    assert.equal(plan.originalSetCount, 7);
    assert.equal(plan.keptSetCount, 4);
    assert.equal(plan.removedSetCount, 3);
    assert.equal(plan.rirTarget, 3);
    assert.ok(plan.volumeReductionPct >= 33 && plan.volumeReductionPct <= 70);
    plan.sets.forEach(st => {
      assert.equal(st.weight % 5, 0);
      assert.equal(st.rir, 3);
      assert.equal(st.badge, 'Deload Vol.');
    });

    // Protection tier uses RIR 4
    const recProt = cloneRealm(sandbox.computeDeloadRecommendation({ tier: 'protecao', score: 48, label: 'Protecao', vagalDropBpm: 20 }));
    assert.equal(recProt.active, true);
    assert.equal(recProt.rirTarget, 4);
    assert.equal(recProt.mode, 'volume');

    // executeSmartDeload applies plan and Undo callback restores exact snapshot
    sandbox.appState.sets = JSON.parse(JSON.stringify(sandbox.__BASE));
    const origCount = sandbox.appState.sets.length;
    sandbox.executeSmartDeload();
    assert.ok(sandbox.appState.sets.length < origCount);
    assert.ok(capturedToastOpts && capturedToastOpts.actionLabel === 'Desfazer' && capturedToastOpts.durationMs === 6000);
    capturedToastOpts.onAction();
    assert.equal(sandbox.appState.sets.length, origCount);
  });

  test('11B.3: RFC-4180 CSV v3 export enforces SCHEMA_PL40 headers and blocks spreadsheet formula injection', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const crudSrc = readSrc('src/core/history-crud.js');

    const sandbox = {
      dashboardData: {
        hypertrophySessions: [
          {
            dateISO: '2026-12-26',
            sessionId: 'sess-1',
            sets: [
              { id: 'hip-1', sessionId: 'sess-1', order: 'Serie 1', machine: '=CMD|"calc"', weight: 45, reps: 10, rir: 2 }
            ]
          }
        ],
        sessions: [{ id: 'sess-1', dateISO: '2026-12-26', type: 'hipertrofia', durationMin: 45, srpe: 8, load: 360, notes: 'Treino "forte", sem dor' }],
        hiitSessions: [{ id: 'hiit-1', dateISO: '2026-12-25', speedTiro: 12.5, speedDesc: 6.0, fcMedia: 162, fcFinal: 174, hrr60: 145, notes: '+SUM(A1:A2)' }],
        z2Sessions: [{ id: 'z2-1', dateISO: '2026-12-24', dist: 5.5, timeMin: 40, speed: 8.3, fc: 140, fcMax: 148, notes: 'Rua' }],
        bioHistory: [{ id: 'bio-1', date: '2026-12-26', weight: 81.4, bmi: 26.0, fat: 19.5, muscle: 41.2, rm: 1780, age: 38, visceral: 9 }],
        readinessHistory: [{ id: 'pron-1', dateISO: '2026-12-26', restingHr: 56, rmssd: 52, sleepHours: 7.5, sleepQuality: 4, soreness: 2, energy: 4 }]
      },
      console
    };

    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${utilsSrc}\n${crudSrc}\nthis.__SCHEMA = SCHEMA_PL40;`, sandbox);

    // Formula-injection neutralization + RFC-4180 quoting
    assert.equal(sandbox.escapeCsvCell('=1+1'), '\'=1+1');
    assert.equal(sandbox.escapeCsvCell('+2+2'), '\'+2+2');
    assert.equal(sandbox.escapeCsvCell('-3+3'), '\'-3+3');
    assert.equal(sandbox.escapeCsvCell('@SUM(A1)'), '\'@SUM(A1)');
    assert.equal(sandbox.escapeCsvCell(-4.5), '-4.5');
    assert.equal(sandbox.escapeCsvCell('a, "b"'), '"a, ""b"""');

    // Exact SCHEMA_PL40 headers for all 6 v3 tables
    Object.keys(sandbox.__SCHEMA.tables).forEach(tableKey => {
      const csv = sandbox.buildCsvForTableV3(tableKey, sandbox.dashboardData, { withBom: false });
      const lines = csv.split('\r\n');
      const expectedHeader = sandbox.__SCHEMA.tables[tableKey].columns.map(c => sandbox.escapeCsvCell(c)).join(',');
      assert.equal(lines[0], expectedHeader, `Header mismatch for ${tableKey}`);
      assert.equal(lines.length, 2, `Expected 1 data row for ${tableKey}`);
    });

    const hipCsv = sandbox.buildCsvForTableV3('hipertrofia', sandbox.dashboardData, { withBom: false });
    assert.ok(hipCsv.includes('"\'=CMD|""calc"""'));

    const unified = sandbox.buildUnifiedHistoryCsvV3(sandbox.dashboardData, { withBom: false });
    assert.ok(unified.startsWith('tabela,id,data,titulo,resumo\r\n'));
    assert.ok(unified.includes('Hipertrofia,hip-1'));
    assert.ok(unified.includes('Impedancia,bio-1'));
  });

  test('11B.4: Local history CRUD, 6s Undo cancel (0 cloud delete), expiration dispatch and offline queueing', async () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const crudSrc = readSrc('src/core/history-crud.js');
    const histUiSrc = readSrc('src/ui/history.js');

    const posted = [];
    const queued = [];
    const timers = [];
    /** @type {any} */
    let toastArgs = null;

    const fakeModal = {
      open: true,
      dataset: {},
      returnValue: '',
      listeners: {},
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
      showModal() { this.open = true; },
      close() { this.open = false; if (this.listeners.close) this.listeners.close(); }
    };
    const fakeEl = () => ({ className: '', textContent: '', innerHTML: '', value: '', classList: { add() {}, remove() {}, toggle() {} } });
    const domMap = {
      cloudHistoryModal: fakeModal,
      cloudHistoryList: fakeEl(),
      cloudHistoryCountLabel: fakeEl(),
      cloudHistoryStatusBanner: fakeEl(),
      cloudHistoryUndoBar: fakeEl(),
      cloudHistoryUndoText: fakeEl(),
      cloudHistoryUndoBtn: fakeEl()
    };

    const sandbox = {
      document: { getElementById: (id) => domMap[id] || null, activeElement: null },
      navigator: { onLine: true },
      appState: { sheetsWebhookUrl: 'https://script.google.com/macros/s/abc/exec' },
      dashboardData: {
        hypertrophySessions: [],
        sessions: [],
        hiitSessions: [],
        z2Sessions: [],
        bioHistory: [
          { id: 'bio-uuid-1', date: '2026-12-25', weight: 82.0, bmi: 26.2, fat: 20.0, muscle: 40.5, rm: 1790, age: 39, visceral: 10 },
          { id: 'bio-uuid-2', date: '2026-12-26', weight: 81.2, bmi: 25.9, fat: 19.4, muscle: 41.0, rm: 1785, age: 38, visceral: 9 }
        ],
        readinessHistory: []
      },
      postToSheetsWebhook: async (payload) => { posted.push(payload); return { status: 'ok' }; },
      enqueuePendingSync: (payload) => { queued.push(payload); return payload; },
      classifySyncError: () => 'TRANSIENT',
      saveCloudHistoryCache: () => {},
      updateMotorReadinessUI: () => {},
      renderDashboard: () => {},
      updateSummaryMetrics: () => {},
      safeCreateIcons: () => {},
      showToast: (msg, opts) => { toastArgs = { msg, opts }; },
      setTimeout: (fn, delay) => { const id = timers.length + 1; timers.push({ id, fn, delay, cleared: false }); return id; },
      clearTimeout: (id) => { const t = timers.find(x => x.id === id); if (t) t.cleared = true; },
      console
    };

    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${utilsSrc}\n${crudSrc}\n${histUiSrc}`, sandbox);

    // Local update produces exact 9-col row for impedancia
    const upd = cloneRealm(sandbox.applyLocalHistoryUpdate('impedancia', 'bio-uuid-2', { weight: '80.5', fat: '18.9' }));
    assert.equal(upd.ok, true);
    assert.equal(upd.row.length, 9);
    assert.equal(upd.row[0], 'bio-uuid-2');
    assert.equal(upd.row[2], 80.5);

    // Delete + Undo within 6s restores record and sends 0 deleteRows calls
    sandbox.requestDeleteHistoryRecord('impedancia', 'bio-uuid-1');
    assert.equal(sandbox.dashboardData.bioHistory.length, 1);
    assert.equal(posted.length, 0);
    sandbox.undoPendingHistoryDelete();
    assert.equal(sandbox.dashboardData.bioHistory.length, 2);
    assert.equal(posted.length, 0);

    // Delete + expire sends deleteRows with UUID
    sandbox.requestDeleteHistoryRecord('impedancia', 'bio-uuid-1');
    const activeTimer = timers[timers.length - 1];
    assert.equal(activeTimer.delay, 6000);
    activeTimer.fn();
    await Promise.resolve();
    assert.equal(posted.length, 1);
    assert.equal(posted[0].action, 'deleteRows');
    assert.equal(posted[0].target, 'impedancia');
    assert.deepEqual(cloneRealm(posted[0].ids), ['bio-uuid-1']);

    // Offline update queues payload instead of failing
    sandbox.navigator.onLine = false;
    const offlineRes = await sandbox.sendCloudRowUpdate('impedancia', 'bio-uuid-2', upd.row);
    assert.equal(offlineRes.ok, true);
    assert.equal(offlineRes.queued, true);
    assert.equal(queued.length, 1);
    assert.equal(queued[0].action, 'updateRow');

    // Closing modal while delete is pending promotes Undo to toast
    sandbox.navigator.onLine = true;
    sandbox.requestDeleteHistoryRecord('impedancia', 'bio-uuid-2');
    sandbox.closeCloudHistoryModal();
    assert.ok(toastArgs && toastArgs.opts && toastArgs.opts.actionLabel === 'Desfazer');
  });

  test('11B.5: Governance, strict CSP, native <dialog> and @ts-check for Wave 11B modules', () => {
    const modalsHtml = readSrc('src/ui/modals.html');
    const eventsJs = readSrc('src/core/events.js');
    const crudJs = readSrc('src/core/history-crud.js');
    const histJs = readSrc('src/ui/history.js');

    assert.ok(crudJs.startsWith('// @ts-check'), 'history-crud.js must start with // @ts-check');
    assert.ok(modalsHtml.includes('<dialog id="cloudHistoryModal" closedby="any" aria-labelledby="cloudHistoryModalTitle"'));
    assert.ok(!/role="dialog"|aria-modal="true"/.test(modalsHtml), 'Native <dialog> must not use redundant role/aria-modal');
    assert.ok(!/\son[a-z]+\s*=/i.test(modalsHtml) && !/\son[a-z]+\s*=/i.test(histJs), 'No inline event handlers allowed');

    [
      'openCloudHistoryModal',
      'closeCloudHistoryModal',
      'setHistoryModalTable',
      'startEditHistoryRecord',
      'cancelEditHistoryRecord',
      'saveEditHistoryRecord',
      'requestDeleteHistoryRecord',
      'undoPendingHistoryDelete',
      'exportHistoryCsvV3',
      'exportActiveHistoryTableCsv',
      'setHistoryModalQuery'
    ].forEach(act => {
      assert.ok(eventsJs.includes(`'${act}'`), `events.js must register ${act}`);
    });
  });
}
