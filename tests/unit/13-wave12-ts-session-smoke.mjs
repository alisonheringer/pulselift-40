import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, cloneRealm, readSrc } from './_helpers.mjs';
import {
  validateIndexHtml,
  validateServiceWorker,
  validateManifest
} from '../../scripts/smoke-check.mjs';

/**
 * @param {{ online?: boolean, webhookUrl?: string, fetchImpl?: ((url: any, opts?: any) => Promise<any>) | null }} [opts]
 */
function buildHistorySandbox({ online = true, webhookUrl = '', fetchImpl = null } = {}) {
  const files = [
    'src/data/schema.js',
    'src/core/physiology.js',
    'src/core/utils.js',
    'src/core/persistence.js',
    'src/core/sync-config.js',
    'src/core/sync-payload.js',
    'src/core/sync.js',
    'src/core/history-crud.js',
    'src/ui/history.js'
  ];
  const store = {};
  const toasts = [];
  const fetchCalls = [];
  const sandbox = {
    window: {},
    document: {
      getElementById: () => null,
      activeElement: null
    },
    navigator: { onLine: online },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    fetch: (url, opts) => {
      fetchCalls.push({ url, opts, body: opts && opts.body ? JSON.parse(opts.body) : null });
      if (fetchImpl) return fetchImpl(url, opts);
      return Promise.resolve({
        ok: true,
        status: 200,
        text: () => Promise.resolve(JSON.stringify({ status: 'ok', deleted: 2 }))
      });
    },
    showToast: (msg) => toasts.push(msg),
    renderDashboard: () => {},
    renderBisets: () => {},
    updateSummaryMetrics: () => {},
    updateBioAnalysis: () => {},
    updateHiitAnalysis: () => {},
    updateZ2Analysis: () => {},
    safeCreateIcons: () => {},
    crypto: globalThis.crypto,
    AbortController,
    Date, Math, JSON, Number, String, Array, Object, Set, Map, RegExp, Error, Promise,
    parseInt, parseFloat, isNaN, encodeURIComponent, setTimeout, clearTimeout, console
  };
  vm.runInNewContext(files.map(readSrc).join('\n'), sandbox);
  vm.runInNewContext(`
    appState.sheetsWebhookUrl = ${JSON.stringify(webhookUrl)};
    appState.sheetsApiToken = 'tok-wave12';
  `, sandbox);
  return { sandbox, fetchCalls, toasts };
}

export function register(test) {
  // 12.1 Full-src @ts-check coverage, trimmed ambient globals.d.ts, and 3 tsc-caught bug regressions
  test('Wave 12.1: full-src @ts-check, trimmed globals.d.ts, and tsc-caught bug fixes', () => {
    const globalsDts = readSrc('src/core/globals.d.ts');
    assert.ok(!globalsDts.includes('declare function '), 'globals.d.ts must not duplicate real module function declarations');
    assert.ok(!globalsDts.includes('declare const '), 'globals.d.ts must not duplicate real module const declarations');
    assert.ok(globalsDts.includes('interface Document'), 'globals.d.ts must keep browser ambient Document.ariaNotify');
    assert.ok(globalsDts.includes('interface Navigator'), 'globals.d.ts must keep browser ambient Navigator.bluetooth');

    const bioSrc = readSrc('src/ui/bio.js');
    assert.ok(bioSrc.includes('let lastMotorReadiness = null;'), 'bio.js must maintain lastMotorReadiness cache');
    assert.ok(bioSrc.includes('function getLatestMotorReadiness()'), 'bio.js must define getLatestMotorReadiness()');

    const dashCardsSrc = readSrc('src/charts/dashboard-cards.js');
    assert.ok(dashCardsSrc.includes('fcFirstHalf: lastRec.fcFirstHalf ?? null'), 'dashboard-cards.js must preserve fcFirstHalf on z2Buckets');
    assert.ok(dashCardsSrc.includes('fcSecondHalf: lastRec.fcSecondHalf ?? null'), 'dashboard-cards.js must preserve fcSecondHalf on z2Buckets');
  });

  // 12.2 Grouped hypertrophy session deletion by sessionId + legacy dateISO fallback + cloud batch deleteRows + offline queue
  test('Wave 12.2: grouped hypertrophy session delete by sessionId, linked Sessoes cleanup, Undo restore, and batch deleteRows', async () => {
    const { sandbox, fetchCalls } = buildHistorySandbox({
      online: true,
      webhookUrl: 'https://script.google.com/macros/s/AKfycb12345678901234567890/exec'
    });

    vm.runInNewContext(`
      dashboardData.hypertrophySessions = [
        {
          dateISO: '2026-12-27',
          date: '27/12/2026',
          sessionId: 'sess-uuid-A',
          tonnage: 2200,
          sets: [
            { id: 'set-a1', dateISO: '2026-12-27', sessionId: 'sess-uuid-A', order: 'Serie 1', machine: 'Leg press', weight: 100, reps: 10, rir: 2 },
            { id: 'set-a2', dateISO: '2026-12-27', sessionId: 'sess-uuid-A', order: 'Serie 2', machine: 'Supino', weight: 60, reps: 20, rir: 2 }
          ]
        },
        {
          dateISO: '2026-12-20',
          date: '20/12/2026',
          sessionId: '',
          tonnage: 1500,
          sets: [
            { id: 'set-b1', dateISO: '2026-12-20', sessionId: '', order: 'Serie 1', machine: 'Remada', weight: 50, reps: 15, rir: null },
            { id: 'set-b2', dateISO: '2026-12-20', sessionId: '', order: 'Serie 2', machine: 'Leg press', weight: 75, reps: 10, rir: null }
          ]
        }
      ];
      dashboardData.sessions = [
        { id: 'sess-uuid-A', dateISO: '2026-12-27', type: 'hipertrofia', durationMin: 45, srpe: 7, load: 315, notes: '' },
        { id: 'sess-legacy-B', dateISO: '2026-12-20', type: 'hipertrofia', durationMin: 40, srpe: 6, load: 240, notes: '' }
      ];
    `, sandbox);

    const flatRecords = cloneRealm(sandbox.getHistoryRecordsForTable('hipertrofia'));
    const groups = cloneRealm(sandbox.groupHypertrophyHistoryRecords(flatRecords));
    assert.equal(groups.length, 2, 'Must group 4 sets into 2 distinct hypertrophy sessions');
    assert.equal(groups[0].groupKey, 'sid:sess-uuid-A');
    assert.equal(groups[0].seriesCount, 2);
    assert.equal(groups[0].totalTonnage, 2200);
    assert.equal(groups[1].groupKey, 'date:2026-12-20');
    assert.equal(groups[1].seriesCount, 2);
    assert.equal(groups[1].totalTonnage, 1500);

    // Delete Session A by sessionId
    const delA = cloneRealm(sandbox.applyLocalHypertrophySessionDelete('sid:sess-uuid-A'));
    assert.equal(delA.ok, true);
    assert.deepEqual(delA.seriesIds, ['set-a1', 'set-a2']);
    assert.deepEqual(delA.linkedSessionIds, ['sess-uuid-A']);
    assert.equal(delA.removedSeriesCount, 2);
    assert.equal(vm.runInContext('dashboardData.hypertrophySessions.length', sandbox), 1);
    assert.equal(vm.runInContext('dashboardData.sessions.length', sandbox), 1);

    // Undo restores full pre-delete snapshot
    sandbox.restoreLocalHistorySnapshot(delA.prevSnapshot);
    assert.equal(vm.runInContext('dashboardData.hypertrophySessions.length', sandbox), 2);
    assert.equal(vm.runInContext('dashboardData.sessions.length', sandbox), 2);

    // Cloud atomic batchDeleteRows dispatches Hipertrofia + Sessoes in 1 round-trip
    const cloudRes = cloneRealm(await sandbox.sendCloudHypertrophySessionDelete(delA.seriesIds, delA.linkedSessionIds));
    assert.equal(cloudRes.ok, true);
    assert.equal(cloudRes.cloud, true);
    assert.equal(fetchCalls.length, 1, 'Must call atomic batchDeleteRows once for hipertrofia + sessoes');
    assert.equal(fetchCalls[0].body.action, 'batchDeleteRows');
    assert.equal(fetchCalls[0].body.operations.length, 2);
    assert.equal(fetchCalls[0].body.operations[0].target, 'hipertrofia');
    assert.deepEqual(fetchCalls[0].body.operations[0].ids, ['set-a1', 'set-a2']);
    assert.equal(fetchCalls[0].body.operations[1].target, 'sessoes');
    assert.deepEqual(fetchCalls[0].body.operations[1].ids, ['sess-uuid-A']);

    // Legacy fallback delete by dateISO (empty sessionId)
    const delB = cloneRealm(sandbox.applyLocalHypertrophySessionDelete('date:2026-12-20'));
    assert.equal(delB.ok, true);
    assert.deepEqual(delB.seriesIds, ['set-b1', 'set-b2']);
    assert.deepEqual(delB.linkedSessionIds, ['sess-legacy-B']);

    // Offline fallback queues 1 atomic batchDeleteRows mutation
    const offlineCtx = buildHistorySandbox({
      online: false,
      webhookUrl: 'https://script.google.com/macros/s/AKfycb12345678901234567890/exec'
    });
    const offRes = cloneRealm(await offlineCtx.sandbox.sendCloudHypertrophySessionDelete(['set-a1', 'set-a2'], ['sess-uuid-A']));
    assert.equal(offRes.ok, true);
    assert.equal(offRes.queued, true);
    const queued = cloneRealm(offlineCtx.sandbox.getPendingSyncQueue());
    assert.equal(queued.length, 1, 'Offline session delete must enqueue 1 atomic batchDeleteRows payload');
    assert.equal(queued[0].action, 'batchDeleteRows');
    assert.equal(queued[0].operations[0].target, 'hipertrofia');
    assert.equal(queued[0].operations[1].target, 'sessoes');
  });

  // 12.3 Post-deploy smoke-check validators (dist artifact pass + regression failure detection)
  test('Wave 12.3: scripts/smoke-check.mjs validates built dist/ and rejects CSP/CDN/version regressions', () => {
    const pkg = JSON.parse(readSrc('package.json'));
    const distHtml = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
    const distSw = fs.readFileSync(path.join(ROOT, 'dist', 'sw.js'), 'utf8');
    const distManifest = fs.readFileSync(path.join(ROOT, 'dist', 'manifest.webmanifest'), 'utf8');

    const htmlOk = validateIndexHtml(distHtml, pkg.version);
    assert.equal(htmlOk.ok, true, `Expected valid dist/index.html: ${htmlOk.errors.join('; ')}`);
    const swOk = validateServiceWorker(distSw, pkg.version);
    assert.equal(swOk.ok, true, `Expected valid dist/sw.js: ${swOk.errors.join('; ')}`);
    const manOk = validateManifest(distManifest);
    assert.equal(manOk.ok, true, `Expected valid dist/manifest.webmanifest: ${manOk.errors.join('; ')}`);

    // Failure detection checks
    const badHtml = '<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="script-src \'unsafe-inline\'"><button onclick="x()"></button><script src="https://cdn.tailwindcss.com"></script>function doGet(){}';
    const htmlFail = validateIndexHtml(badHtml, '9.9.9');
    assert.equal(htmlFail.ok, false);
    assert.ok(htmlFail.errors.some(e => e.includes('v9.9.9')));
    assert.ok(htmlFail.errors.some(e => e.includes('unsafe-inline')));
    assert.ok(htmlFail.errors.some(e => e.includes('on*=')));
    assert.ok(htmlFail.errors.some(e => e.includes('CDN')));
    assert.ok(htmlFail.errors.some(e => e.includes('Code.gs')));

    const swFail = validateServiceWorker("const CACHE_NAME = 'pulselift40-shell-1.0.0-aaaaaaaa';", '3.2.0');
    assert.equal(swFail.ok, false);

    const manFail = validateManifest('{broken json');
    assert.equal(manFail.ok, false);
  });
}
