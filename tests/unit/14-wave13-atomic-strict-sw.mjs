import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readSrc, cloneRealm } from './_helpers.mjs';

function createMockGasBatchEnv({ apiToken = 'tok-wave13', initialTabs = {} } = {}) {
  const sheets = {};
  let lockWaitCalls = 0;
  let lockReleaseCalls = 0;
  let flushCalls = 0;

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
        setValues: () => {},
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

  const props = { API_TOKEN: apiToken, SPREADSHEET_ID: 'sheet-wave13' };
  const cacheStore = {};
  const cacheTtls = {};

  const sandbox = {
    SpreadsheetApp: {
      openById: () => ({
        getSheetByName: (name) => sheets[name] || null,
        getSheets: () => Object.values(sheets)
      }),
      flush: () => { flushCalls += 1; }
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
        put: (k, v, ttl) => {
          cacheStore[k] = String(v);
          cacheTtls[k] = ttl;
        }
      })
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => { lockWaitCalls += 1; },
        releaseLock: () => { lockReleaseCalls += 1; }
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
      getUuid: () => '00000000-0000-4000-8000-000000000013',
      newBlob: (t) => ({ getBytes: () => Buffer.from(String(t), 'utf8') })
    },
    console
  };

  vm.runInNewContext(readSrc('apps-script/Code.gs'), sandbox);
  const callPost = (bodyObj) => {
    const out = sandbox.doPost({ postData: { contents: JSON.stringify(bodyObj) } });
    return JSON.parse(out.getContent());
  };

  return {
    sheets,
    cacheTtls,
    getMetrics: () => ({ lockWaitCalls, lockReleaseCalls, flushCalls }),
    callPost
  };
}

export function register(test) {
  // 13.1 Atomic batchDeleteRows in Apps Script (auth, validation, pre-check, single lock, idempotency, compat)
  test('Wave 13.1: Code.gs batchDeleteRows enforces auth, pre-validation, single lock/flush, idempotency and deleteRows compat', () => {
    const schemaBox = {};
    vm.runInNewContext(`${readSrc('src/data/schema.js')}\nthis.__SCHEMA = SCHEMA_PL40;`, schemaBox);
    const colsHip = schemaBox.__SCHEMA.tables.hipertrofia.columns;
    const colsSess = schemaBox.__SCHEMA.tables.sessoes.columns;

    // 1. Pre-validation all-or-nothing guard when second sheet is missing
    const partialEnv = createMockGasBatchEnv({
      initialTabs: {
        Meta: [['chave', 'valor'], ['schema_version', '3.0.0']],
        Hipertrofia: [
          colsHip.slice(),
          ['hip-1', '28/12/2026', 'sess-1', 'Serie 1', 'Arm curl', 30, 10, 2, 300, 40]
        ]
      }
    });
    const missingSheetRes = partialEnv.callPost({
      token: 'tok-wave13',
      action: 'batchDeleteRows',
      requestId: 'req-missing-sheet',
      operations: [
        { target: 'hipertrofia', ids: ['hip-1'] },
        { target: 'sessoes', ids: ['sess-1'] }
      ]
    });
    assert.equal(missingSheetRes.status, 'error');
    assert.equal(missingSheetRes.code, 'SHEET_NOT_FOUND');
    assert.equal(partialEnv.sheets.Hipertrofia._data.length, 2, 'Hipertrofia must NOT be mutated when Sessoes is missing');

    // 2. Full atomic execution across Hipertrofia + Sessoes
    const env = createMockGasBatchEnv({
      initialTabs: {
        Meta: [['chave', 'valor'], ['schema_version', '3.0.0']],
        Hipertrofia: [
          colsHip.slice(),
          ['hip-a1', '28/12/2026', 'sess-a', 'Serie 1', 'Arm curl', 30, 10, 2, 300, 40],
          ['hip-a2', '28/12/2026', 'sess-a', 'Serie 2', 'Leg press', 80, 10, 2, 800, 106.7],
          ['hip-b1', '29/12/2026', 'sess-b', 'Serie 1', 'Lat machine', 55, 10, 1, 550, 73.3]
        ],
        Sessoes: [
          colsSess.slice(),
          ['sess-a', '28/12/2026', 'hipertrofia', 45, 7, 315, 'ok'],
          ['sess-b', '29/12/2026', 'hipertrofia', 50, 8, 400, 'ok']
        ]
      }
    });

    // Fail-closed auth
    const unauth = env.callPost({
      token: 'wrong',
      action: 'batchDeleteRows',
      operations: [{ target: 'hipertrofia', ids: ['hip-a1'] }]
    });
    assert.equal(unauth.code, 'UNAUTHORIZED');

    // Validation errors before lock
    const emptyOps = env.callPost({ token: 'tok-wave13', action: 'batchDeleteRows', operations: [] });
    assert.equal(emptyOps.code, 'INVALID_OPERATIONS');

    const badTarget = env.callPost({
      token: 'tok-wave13',
      action: 'batchDeleteRows',
      operations: [{ target: 'unknown_tab', ids: ['hip-a1'] }]
    });
    assert.equal(badTarget.code, 'INVALID_TARGET');

    const badIds = env.callPost({
      token: 'tok-wave13',
      action: 'batchDeleteRows',
      operations: [{ target: 'hipertrofia', ids: ['   '] }]
    });
    assert.equal(badIds.code, 'INVALID_ID');

    const metricsBefore = env.getMetrics();
    assert.equal(metricsBefore.lockWaitCalls, 0, 'Validation errors must return before acquiring LockService');

    // Atomic delete of Session A across both sheets
    const okRes = env.callPost({
      token: 'tok-wave13',
      action: 'batchDeleteRows',
      requestId: 'req-atomic-a',
      operations: [
        { target: 'hipertrofia', ids: ['hip-a1', 'hip-a2', 'hip-a1'] },
        { target: 'sessoes', ids: ['sess-a'] }
      ]
    });
    assert.equal(okRes.status, 'ok');
    assert.equal(okRes.action, 'batchDeleteRows');
    assert.equal(okRes.deletedTotal, 3);
    assert.equal(okRes.notFoundTotal, 0);
    assert.equal(okRes.results.length, 2);
    assert.equal(okRes.results[0].target, 'hipertrofia');
    assert.equal(okRes.results[0].deleted, 2);
    assert.equal(okRes.results[1].target, 'sessoes');
    assert.equal(okRes.results[1].deleted, 1);

    assert.equal(env.sheets.Hipertrofia._data.length, 2, 'Only header + hip-b1 should remain');
    assert.equal(env.sheets.Hipertrofia._data[1][0], 'hip-b1');
    assert.equal(env.sheets.Sessoes._data.length, 2, 'Only header + sess-b should remain');
    assert.equal(env.sheets.Sessoes._data[1][0], 'sess-b');

    const metricsAfter = env.getMetrics();
    assert.equal(metricsAfter.lockWaitCalls, 1, 'Must acquire LockService exactly once');
    assert.equal(metricsAfter.lockReleaseCalls, 1, 'Must release LockService exactly once');
    assert.equal(metricsAfter.flushCalls, 1, 'Must call SpreadsheetApp.flush once');
    assert.equal(env.cacheTtls['pl40_req_req-atomic-a'], 21600, 'Idempotency TTL must be 21600s');

    // Idempotent replay
    const dupRes = env.callPost({
      token: 'tok-wave13',
      action: 'batchDeleteRows',
      requestId: 'req-atomic-a',
      operations: [
        { target: 'hipertrofia', ids: ['hip-b1'] }
      ]
    });
    assert.equal(dupRes.status, 'ok');
    assert.equal(dupRes.duplicate, true);
    assert.equal(dupRes.deletedTotal, 0);
    assert.equal(env.sheets.Hipertrofia._data.length, 2, 'Replay must not mutate sheets');

    // Backward compatibility of legacy deleteRows action
    const singleRes = env.callPost({
      token: 'tok-wave13',
      action: 'deleteRows',
      requestId: 'req-single-b',
      target: 'hipertrofia',
      ids: ['hip-b1']
    });
    assert.equal(singleRes.status, 'ok');
    assert.equal(singleRes.action, 'deleteRows');
    assert.equal(singleRes.deleted, 1);
    assert.equal(env.sheets.Hipertrofia._data.length, 1);
  });

  // 13.1b Frontend classification & single-table vs multi-table dispatch
  test('Wave 13.1: classifySyncError handles INVALID_OPERATIONS and single-table session delete uses deleteRows', async () => {
    const calls = [];
    const sandbox = {
      console,
      Date,
      Math,
      JSON,
      navigator: { onLine: true },
      localStorage: {
        _m: {},
        getItem(k) { return k in this._m ? this._m[k] : null; },
        setItem(k, v) { this._m[k] = String(v); },
        removeItem(k) { delete this._m[k]; }
      },
      fetch: async (_url, opts) => {
        const body = JSON.parse(opts.body);
        calls.push(body);
        return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok' }) };
      },
      document: { getElementById: () => null, querySelectorAll: () => [] },
      window: {}
    };
    vm.createContext(sandbox);
    for (const rel of ['src/data/schema.js', 'src/core/physiology.js', 'src/core/utils.js', 'src/core/persistence.js', 'src/core/sync-config.js', 'src/core/sync-payload.js', 'src/core/sync.js', 'src/core/history-crud.js']) {
      vm.runInContext(readSrc(rel), sandbox);
    }

    assert.equal(sandbox.classifySyncError({ code: 'INVALID_OPERATIONS' }), 'VALIDATION');
    vm.runInContext("appState.sheetsWebhookUrl = 'https://script.google.com/macros/s/AKfycb12345678901234567890/exec';", sandbox);

    const singleRes = cloneRealm(await sandbox.sendCloudHypertrophySessionDelete(['set-only-1'], []));
    assert.equal(singleRes.ok, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].action, 'deleteRows');
    assert.equal(calls[0].target, 'hipertrofia');

    const batchRes = cloneRealm(await sandbox.sendCloudHypertrophySessionDelete(['set-only-1'], ['sess-only-1']));
    assert.equal(batchRes.ok, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].action, 'batchDeleteRows');
    assert.equal(calls[1].operations.length, 2);
  });

  // 13.2 & 13.3 Static typecheck configs governance (strictNullChecks + SW + scripts, zero @ts-ignore)
  test('Wave 13.2/13.3: strictNullChecks, SW WebWorker and scripts tsconfigs are active with zero @ts-ignore', () => {
    const strictCfg = JSON.parse(readSrc('tsconfig.strict.json'));
    assert.equal(strictCfg.compilerOptions.strictNullChecks, true);
    assert.ok(strictCfg.include.includes('src/core/physiology.js'));
    assert.ok(strictCfg.include.includes('src/core/physiology-load.js'));
    assert.ok(strictCfg.include.includes('src/core/hr-analytics.js'));
    assert.ok(strictCfg.include.includes('src/core/ble-hr.js'));
    assert.ok(strictCfg.include.includes('src/core/history-crud.js'));

    const swCfg = JSON.parse(readSrc('tsconfig.sw.json'));
    assert.equal(swCfg.compilerOptions.strictNullChecks, true);
    assert.ok(swCfg.compilerOptions.lib.includes('WebWorker'));
    assert.ok(swCfg.include.includes('src/pwa/sw.js'));

    const swSrc = readSrc('src/pwa/sw.js');
    assert.ok(swSrc.startsWith('// @ts-check'), 'src/pwa/sw.js must start with // @ts-check');
    assert.ok(swSrc.includes("status: 503, statusText: 'Offline'"), 'sw.js must provide explicit 503 Response fallback');

    const scriptsCfg = JSON.parse(readSrc('tsconfig.scripts.json'));
    assert.equal(scriptsCfg.compilerOptions.strictNullChecks, true);
    assert.ok(scriptsCfg.include.includes('scripts/*.mjs'));

    for (const rel of ['src/pwa/sw.js', 'scripts/build.mjs', 'scripts/css-compiler.mjs', 'scripts/smoke-check.mjs', 'scripts/verify_quiet.mjs']) {
      const content = readSrc(rel);
      assert.ok(!/@ts-ignore|@ts-nocheck/.test(content), `${rel} must not contain @ts-ignore or @ts-nocheck`);
    }
  });
}
