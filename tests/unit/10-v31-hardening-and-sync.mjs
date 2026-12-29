import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, cloneRealm, extractMainScript, readSrc, walkFiles } from './_helpers.mjs';

export function register(test) {
  // 10.1 Strict CSP with SHA-256 script hash (zero script-src unsafe-inline) and zero inline HTML on* handlers
  test('Onda 10: Strict CSP SHA-256 script-src, worker-src self, and zero inline HTML event handlers', () => {
    const distPath = path.join(ROOT, 'dist', 'index.html');
    const html = fs.readFileSync(distPath, 'utf8');
    const metaMatch = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"\s*\/?>/);
    assert.ok(metaMatch, 'CSP meta tag must exist in dist/index.html');
    const csp = metaMatch[1];

    assert.ok(/script-src 'sha256-[A-Za-z0-9+/=]+'/.test(csp), 'CSP must enforce SHA-256 hash on script-src');
    assert.ok(!/script-src[^;]*unsafe-inline/.test(csp), 'CSP script-src must NOT contain unsafe-inline');
    assert.ok(csp.includes("worker-src 'self'"), 'CSP must allow same-origin Service Worker via worker-src self');

    const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(scriptMatch, 'Main <script> block must exist in dist/index.html');
    const expectedHash = crypto.createHash('sha256').update(scriptMatch[1], 'utf8').digest('base64');
    assert.ok(csp.includes(`'sha256-${expectedHash}'`), 'CSP script-src SHA-256 hash must match exact inline <script> body');

    // Scan src/ files for inline HTML event handler attributes (onclick=, onchange=, oninput=, onkeydown=, onmouseenter=, onfocus=)
    const inlineAttrRe = /\s(?:onclick|onchange|oninput|onkeydown|onkeyup|onsubmit|onmouseenter|onmouseleave|onfocus|onblur)\s*=\s*["']/i;
    const srcFiles = walkFiles(path.join(ROOT, 'src')).filter(f => /\.(html|js)$/i.test(f));
    for (const f of srcFiles) {
      const content = fs.readFileSync(f, 'utf8');
      const rel = path.relative(ROOT, f);
      assert.ok(!inlineAttrRe.test(content), `Inline HTML event handler attribute found in ${rel}`);
    }
    const htmlWithoutScript = html.replace(/<script>[\s\S]*?<\/script>/g, '');
    assert.ok(!inlineAttrRe.test(htmlWithoutScript), 'Inline HTML event handler attribute found in dist/index.html markup');
  });

  // 10.2 Declarative event delegation module dispatches click, change, input, Enter, and heatmap inspect
  test('Onda 10: Declarative events.js dispatches click, change, input, keydown Enter, and heatmap inspect', () => {
    const eventsSrc = readSrc('src/core/events.js');
    const listeners = {};
    const calls = [];
    const sb = {
      document: {
        addEventListener: (type, fn) => { listeners[type] = fn; }
      },
      switchTab: (arg) => calls.push(['switchTab', arg]),
      adjustWeight: (idx, delta) => calls.push(['adjustWeight', idx, delta]),
      stepBioField: (f, d, dec) => calls.push(['stepBioField', f, d, dec]),
      setExactWeight: (idx, v) => calls.push(['setExactWeight', idx, v]),
      updateHiitAnalysis: () => calls.push(['updateHiitAnalysis']),
      addCatalogExercise: () => calls.push(['addCatalogExercise']),
      inspectHeatmapCell: (el) => calls.push(['inspectHeatmapCell', el.getAttribute('data-date')]),
      parseInt,
      parseFloat,
      console
    };
    vm.runInNewContext(eventsSrc, sb);
    sb.initEventDelegation();

    const makeEl = (attrs, val = '') => ({
      value: val,
      getAttribute: (k) => (k in attrs ? attrs[k] : null),
      closest: (sel) => {
        if (sel === '[data-act]' && attrs['data-act']) return makeEl(attrs, val);
        if (sel === '[data-chg]' && attrs['data-chg']) return makeEl(attrs, val);
        if (sel === '[data-inp]' && attrs['data-inp']) return makeEl(attrs, val);
        if (sel === '[data-enter]' && attrs['data-enter']) return makeEl(attrs, val);
        if (sel === '[data-heatmap-cell="1"]' && attrs['data-heatmap-cell'] === '1') return makeEl(attrs, val);
        return null;
      }
    });

    listeners.click({ target: makeEl({ 'data-act': 'switchTab', 'data-arg': 'dashboard' }) });
    listeners.click({ target: makeEl({ 'data-act': 'adjustWeight', 'data-arg': '2', 'data-arg2': '5' }) });
    listeners.click({ target: makeEl({ 'data-act': 'stepBioField', 'data-arg': 'bioWeight', 'data-arg2': '-0.1', 'data-arg3': '1' }) });
    listeners.change({ target: makeEl({ 'data-chg': 'setExactWeight', 'data-arg': '3' }, '85') });
    listeners.input({ target: makeEl({ 'data-inp': 'updateHiitAnalysis' }) });
    listeners.keydown({ key: 'Enter', isComposing: false, target: makeEl({ 'data-enter': 'addCatalogExercise' }) });
    listeners.mouseover({ target: makeEl({ 'data-heatmap-cell': '1', 'data-date': '2026-12-26' }) });

    assert.deepEqual(calls, [
      ['switchTab', 'dashboard'],
      ['adjustWeight', 2, 5],
      ['stepBioField', 'bioWeight', -0.1, 1],
      ['setExactWeight', 3, '85'],
      ['updateHiitAnalysis'],
      ['addCatalogExercise'],
      ['inspectHeatmapCell', '2026-12-26']
    ]);
  });

  // 10.3 GAS fixSheetFormulasOnce v3 uses batch setFormulas on C11:I22 + continuous e1RM + v3 tabs
  test('Onda 10: Code.gs fixSheetFormulasOnce v3 writes v3 Dashboard KPIs and batched C11:I22 continuous e1RM formulas', () => {
    const gasSrc = readSrc('apps-script/Code.gs');
    const dashFormulas = {};
    const dashValues = {};
    /** @type {any} */
    let batchMatrix = null;
    const mockSS = {
      getSheetByName: (name) => {
        if (name === 'Hipertrofia') return { getName: () => 'Hipertrofia' };
        if (name === 'Dashboard') {
          return {
            getRange: (a1) => ({
              setFormula: (f) => { dashFormulas[a1] = f; },
              setFormulas: (m) => { batchMatrix = m; },
              setValue: (v) => { dashValues[a1] = v; }
            })
          };
        }
        return null;
      }
    };
    const sb = {
      SpreadsheetApp: { openById: () => mockSS },
      PropertiesService: { getScriptProperties: () => ({ getProperty: () => '3.0.0' }) },
      Date, Math, JSON, Number, String, Array, Object, RegExp, Error, parseInt, parseFloat, isNaN, console
    };
    vm.runInNewContext(gasSrc, sb);

    const res = cloneRealm(sb.fixSheetFormulasOnce());
    assert.equal(res.status, 'ok');
    assert.equal(res.schemaVersion, '3.0.0');
    assert.equal(dashFormulas.B6, '=IFERROR(INDEX(Impedancia!C2:C, COUNTA(Impedancia!C2:C)), 0)');
    assert.equal(dashFormulas.D6, '=IFERROR(INDEX(Impedancia!E2:E, COUNTA(Impedancia!E2:E)), 0)');
    assert.equal(dashFormulas.F6, '=IFERROR(INDEX(Impedancia!F2:F, COUNTA(Impedancia!F2:F)), 0)');
    assert.equal(dashFormulas.H6, '=IFERROR(SUM(Hipertrofia!I2:I), 0)');
    assert.equal(dashFormulas.J6, '=IFERROR(MAX(Hipertrofia!J2:J), 0)');
    assert.equal(dashFormulas.L6, '=IFERROR(COUNTA(Hipertrofia!E2:E), 0)');
    assert.equal(dashFormulas.N6, '=IFERROR(INDEX(Impedancia!G2:G, COUNTA(Impedancia!G2:G)), 0)');
    assert.ok(dashFormulas.R6.includes('Zona2!D2:D*1000'));
    assert.ok(Array.isArray(batchMatrix) && batchMatrix.length === 12 && batchMatrix[0].length === 7, 'C11:I22 must be written via single batch setFormulas (12x7)');
    assert.equal(batchMatrix[0][0], '=COUNTIF(Hipertrofia!$E$2:$E, B11)');
    assert.ok(batchMatrix[0][5].includes('D11*(1+E11/30)>=(D11+5)*(1+10/30)'), 'Progression target must use continuous e1RM equivalence');
    assert.ok(batchMatrix[0][5].includes('kg x 8 reps'), 'Jump target must reset to 8 reps');
    assert.equal(dashValues.P5, 'MASSA MUSCULAR ESQ. (KG)');
  });

  // 10.4 GAS incremental sync (since) + client incremental merge preserving historical sessions
  test('Onda 10: Incremental sync (since) filters GAS v3 rows while preserving lastSets and merging on client', async () => {
    const gasSrc = readSrc('apps-script/Code.gs');
    const tablesData = {
      Hipertrofia: [
        ['id', 'Data', 'Sessao ID', 'Ordem', 'Exercicio', 'Carga (kg)', 'Reps', 'RIR', 'Tonelagem (kg)', 'e1RM (kg)'],
        ['h-old', new Date(2026, 10, 10), 'forca-old', 'Serie 1', 'Leg press', 75, 10, 2, 750, 105],
        ['h-new', new Date(2026, 11, 25), 'forca-new', 'Serie 1', 'Leg press', 85, 10, 1, 850, 116.2]
      ],
      Sessoes: [
        ['id', 'Data', 'Tipo', 'Duracao (min)', 'sRPE (0-10)', 'Carga sRPE', 'Observacoes'],
        ['s-old', new Date(2026, 10, 10), 'forca', 40, 7, 280, 'old'],
        ['s-new', new Date(2026, 11, 25), 'forca', 45, 8, 360, 'new']
      ],
      HIIT: [['id', 'Data', 'Sessao ID', 'Vel. tiro', 'Vel. descanso', 'FC media', 'FC pico', 'FC final', 'HRR60', 'HRR60 fonte', 'HRR60 protocolo', 'Picos por tiro', 'Tempo >= 85% FCmax (s)', 'Fonte FC', 'Observacoes']],
      Zona2: [['id', 'Data', 'Sessao ID', 'Distancia', 'Tempo', 'Vel. media', 'FC media', 'FC 1a metade', 'FC 2a metade', 'Drift (%)', 'FC max', 'Tempo em zona (s)', 'Fonte FC', 'Observacoes']],
      Impedancia: [
        ['id', 'Data', 'Peso (kg)', 'BMI (IMC)', 'Body Fat (%)', 'Muscle (%)', 'RM (kcal)', 'Body Age', 'Visceral Fat'],
        ['b-old', new Date(2026, 10, 1), 77.5, 24.7, 33.0, 29.5, 1560, 38, 6],
        ['b-new', new Date(2026, 11, 26), 76.2, 24.3, 31.8, 30.2, 1575, 36, 5]
      ],
      Prontidao: [
        ['id', 'Data', 'FC repouso', 'RMSSD (ms)', 'Sono (h)', 'Qualidade do sono 1-5', 'Dor 1-5', 'Energia 1-5'],
        ['p-new', new Date(2026, 11, 26), 55, 58.2, 7.5, 4, 2, 4]
      ]
    };
    const makeSheet = (rows) => ({
      getLastRow: () => rows.length,
      getRange: (r, c, nr, nc) => ({
        getValues: () => rows.slice(r - 1, r - 1 + nr).map(row => row.slice(c - 1, c - 1 + nc))
      })
    });
    const gasSb = {
      SpreadsheetApp: { openById: () => ({ getSheetByName: (n) => (tablesData[n] ? makeSheet(tablesData[n]) : null) }) },
      PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k === 'API_TOKEN' ? 'tok' : (k === 'SCHEMA_VERSION' ? '3.0.0' : '')) }) },
      LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
      ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: (t) => ({ _txt: t, setMimeType() { return this; } }) },
      Utilities: { newBlob: (s) => ({ getBytes: () => Buffer.from(String(s), 'utf8') }) },
      Date, Math, JSON, Number, String, Array, Object, RegExp, Error, parseInt, parseFloat, isNaN, console
    };
    vm.runInNewContext(gasSrc, gasSb);

    // Incremental read since 2026-12-20 returns only recent rows, and lastSets stays intact even if since is in the future
    const incRes = JSON.parse(gasSb.doPost({
      postData: { contents: JSON.stringify({ action: 'sync', token: 'tok', since: '2026-12-20' }) }
    })._txt);
    assert.equal(incRes.status, 'ok');
    assert.equal(incRes.incremental, true);
    assert.equal(incRes.since, '2026-12-20');
    assert.equal(incRes.allHypertrophy.length, 1);
    assert.equal(incRes.allHypertrophy[0].dateISO, '2026-12-25');
    assert.equal(incRes.allSessions.length, 1);
    assert.equal(incRes.allBio.length, 1);
    assert.equal(incRes.allReadiness.length, 1);

    const futureInc = JSON.parse(gasSb.doPost({
      postData: { contents: JSON.stringify({ action: 'sync', token: 'tok', since: '2027-01-01' }) }
    })._txt);
    assert.equal(futureInc.allHypertrophy.length, 0);
    assert.equal(futureInc.lastDateISO, '2026-12-25', 'Incremental sync must still return latest lastDateISO/lastSets');
    assert.equal(futureInc.lastSets.length, 1);

    // Client incremental merge preserves older cached records and sends `since` on auto-sync (omits on manual full sync)
    const sentPayloads = [];
    const clientSb = {
      window: {},
      document: { getElementById: () => null },
      navigator: { onLine: true },
      localStorage: { _m: {}, getItem(k) { return this._m[k] || null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } },
      fetch: (_url, opts) => {
        const body = JSON.parse(opts.body);
        sentPayloads.push(body);
        return Promise.resolve({
          ok: true,
          status: 200,
          text: () => Promise.resolve(JSON.stringify(incRes))
        });
      },
      showToast: () => {},
      saveCatalog: () => {},
      renderDashboard: () => {},
      renderBisets: () => {},
      renderCatalogList: () => {},
      updatePresetHeaderCards: () => {},
      updateSummaryMetrics: () => {},
      updateHiitAnalysis: () => {},
      updateBioAnalysis: () => {},
      updateSheetsConnectorIndicator: () => {},
      updateRecurringSyncStatusUI: () => {},
      hasOngoingWorkoutProgress: () => false,
      applySessionPresetData: () => {},
      crypto: globalThis.crypto,
      Date, Math, JSON, Number, String, Array, Object, Set, RegExp, Error, Promise,
      parseInt, parseFloat, isNaN, setTimeout, clearTimeout, console
    };
    vm.runInNewContext([
      readSrc('src/data/schema.js'),
      readSrc('src/core/physiology.js'),
      readSrc('src/core/utils.js'),
      readSrc('src/core/persistence.js'),
      readSrc('src/core/sync-config.js'),
      readSrc('src/core/sync-payload.js'),
      readSrc('src/core/sync.js')
    ].join('\n'), clientSb);

    vm.runInNewContext(`
      appState.sheetsWebhookUrl = 'https://script.google.com/macros/s/AKfycb12345678901234567890/exec';
      appState.sheetsApiToken = 'tok';
      appState.remoteSchemaVersion = '3.0.0';
      dashboardData.hypertrophySessions = [{ dateISO: '2026-11-10', date: '10/11/2026', sets: [{ id: 'h-old', machine: 'Leg press', weight: 75, reps: 10, rir: 2 }] }];
      dashboardData.bioHistory = [{ id: 'b-old', date: '2026-11-01', weight: 77.5 }];
    `, clientSb);

    await clientSb.syncFromGoogleSheets(false);
    assert.equal(sentPayloads.length, 1);
    assert.equal(sentPayloads[0].since, '2026-11-03', 'Auto sync must send 7-day lookback since');
    const hypAfterInc = vm.runInNewContext('dashboardData.hypertrophySessions.length', clientSb);
    const bioAfterInc = vm.runInNewContext('dashboardData.bioHistory.length', clientSb);
    assert.equal(hypAfterInc, 2, 'Incremental merge must keep older cached hypertrophy session');
    assert.equal(bioAfterInc, 2, 'Incremental merge must keep older cached bio entry');

    await clientSb.syncFromGoogleSheets(true);
    assert.equal(sentPayloads.length, 2);
    assert.equal(sentPayloads[1].since, undefined, 'Manual full sync must omit since for authoritative reconcile');
  });

  // 10.5 Backup JSON v3 exports and restores RIR, Sessoes (sRPE), Prontidao, cardio and bio without API_TOKEN
  test('Onda 10: Backup JSON v3 exports and restores historyV3 (RIR, sRPE, Prontidao) while excluding API_TOKEN', () => {
    const sb = {
      window: {},
      document: { getElementById: () => null },
      localStorage: { _m: {}, getItem(k) { return this._m[k] || null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } },
      showToast: () => {},
      saveCatalog: () => {},
      renderDashboard: () => {},
      renderBisets: () => {},
      renderCatalogList: () => {},
      updatePresetHeaderCards: () => {},
      updateSheetsConnectorIndicator: () => {},
      updateHiitAnalysis: () => {},
      updateZ2Analysis: () => {},
      updateBioAnalysis: () => {},
      updateMotorReadinessUI: () => {},
      hasOngoingWorkoutProgress: () => false,
      applySessionPresetData: () => {},
      syncPreferencesToCloud: () => {},
      Date, Math, JSON, Number, String, Array, Object, Set, RegExp, Error, parseInt, parseFloat, isNaN, console
    };
    vm.runInNewContext([
      readSrc('src/data/schema.js'),
      readSrc('src/core/physiology.js'),
      readSrc('src/core/utils.js'),
      readSrc('src/core/persistence.js'),
      readSrc('src/core/sync-payload.js'),
      readSrc('src/core/sync.js')
    ].join('\n'), sb);

    vm.runInNewContext(`
      appState.sheetsApiToken = 'do-not-export-token-999';
      dashboardData.hypertrophySessions = [
        { dateISO: '2026-12-26', date: '26/12/2026', sessionId: 'sess-1', sets: [{ id: 's1', machine: 'Leg press', weight: 90, reps: 10, rir: 2 }] }
      ];
      dashboardData.sessions = [
        { id: 'sess-1', dateISO: '2026-12-26', type: 'forca', durationMin: 45, srpe: 8, load: 360, notes: 'Forte' }
      ];
      dashboardData.readinessHistory = [
        { id: 'pron-1', dateISO: '2026-12-26', restingHr: 54, rmssd: 61.5, sleepHours: 7.5, sleepQuality: 4, soreness: 2, energy: 4 }
      ];
    `, sb);

    const exported = cloneRealm(sb.buildConfigBackupPayload());
    const exportedJson = JSON.stringify(exported);
    assert.equal(exported.backupVersion, 3);
    assert.ok(!exportedJson.includes('do-not-export-token-999'), 'Backup v3 must never export API_TOKEN');
    assert.equal(exported.historyV3.hypertrophySessions[0].sets[0].rir, 2);
    assert.equal(exported.historyV3.sessions[0].srpe, 8);
    assert.equal(exported.historyV3.readinessHistory[0].rmssd, 61.5);

    // Wipe local history and restore from exported v3 JSON
    vm.runInNewContext(`
      dashboardData.hypertrophySessions = [];
      dashboardData.sessions = [];
      dashboardData.readinessHistory = [];
    `, sb);

    const validated = cloneRealm(sb.parseAndValidateConfigBackup(exportedJson));
    assert.equal(validated.ok, true);
    assert.equal(validated.data.backupVersion, 3);
    sb.applyConfigBackupObject(validated.data);

    const restoredHyp = vm.runInNewContext('dashboardData.hypertrophySessions', sb);
    const restoredSess = vm.runInNewContext('dashboardData.sessions', sb);
    const restoredPron = vm.runInNewContext('dashboardData.readinessHistory', sb);
    assert.equal(restoredHyp.length, 1);
    assert.equal(restoredHyp[0].sets[0].rir, 2);
    assert.equal(restoredSess.length, 1);
    assert.equal(restoredSess[0].load, 360);
    assert.equal(restoredPron.length, 1);
    assert.equal(restoredPron[0].rmssd, 61.5);
  });
}
