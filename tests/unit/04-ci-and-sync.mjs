import assert from 'node:assert/strict';
import vm from 'node:vm';
import { cloneRealm, readSrc } from './_helpers.mjs';

export function register(test) {
  // P.5 & P.6: CI/CD SHA pinning, Dependabot, rollback.yml, clasp guards
  test('CI/CD workflow: SHA-pinned actions, Dependabot, rollback workflow, and clasp guards', () => {
    const wf = readSrc('.github/workflows/ci-deploy.yml');
    const usesLines = wf.match(/uses:\s+[^\s]+/g) || [];
    assert.ok(usesLines.length >= 6, 'Expected at least 6 action steps in ci-deploy.yml');
    for (const line of usesLines) {
      assert.match(line, /uses:\s+[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+@[0-9a-f]{40}$/, `Action must be pinned by full 40-char SHA: ${line}`);
    }
    assert.ok(wf.includes('@google/clasp@3.4.1'), 'clasp version must be pinned in CI');
    assert.ok(wf.includes('chmod 600 ~/.clasprc.json'), 'CI must protect .clasprc.json permissions');
    assert.ok(wf.includes('clasp status'), 'CI must verify clasp status before pushing');
    assert.ok(wf.includes('clasp push --force'), 'CI must push Apps Script sources');
    assert.ok(wf.includes('clasp deploy -i "$CLASP_DEPLOYMENT_ID"'), 'CI must redeploy Web App in place');
    assert.ok(wf.includes('CLASP_DEPLOYMENT_ID: ${{ secrets.CLASP_DEPLOYMENT_ID }}'));
    assert.ok(wf.includes('node-version: "24"'), 'CI must use Node 24');
    assert.ok(wf.includes('cache: "npm"'), 'CI must cache npm for deterministic typecheck installs');
    assert.ok(wf.includes('npm ci'), 'CI must install devDependencies with npm ci');
    assert.ok(wf.includes('npm run verify'), 'CI must run verify (typecheck + build + unit tests)');
    assert.ok(wf.includes('npm run test:e2e'), 'CI must run offline E2E + CWV/A11y suite');
    assert.ok(wf.includes('smoke-check:'), 'CI must include automated post-deploy smoke-check job');
    assert.ok(wf.includes('page_url: ${{ steps.deployment.outputs.page_url }}'), 'deploy-pages must expose page_url output for smoke-check');
    assert.ok(wf.includes('node scripts/smoke-check.mjs'), 'smoke-check job must invoke scripts/smoke-check.mjs');

    const dependabot = readSrc('.github/dependabot.yml');
    assert.ok(dependabot.includes('package-ecosystem: "github-actions"'), 'Dependabot must track github-actions');
    assert.ok(dependabot.includes('package-ecosystem: "npm"'), 'Dependabot must track npm devDependencies');

    const rollbackWf = readSrc('.github/workflows/rollback.yml');
    assert.ok(rollbackWf.includes('workflow_dispatch:'), 'rollback.yml must use workflow_dispatch');
    assert.ok(rollbackWf.includes('version:'), 'rollback.yml must accept version input');
    assert.ok(rollbackWf.includes('clasp deploy -i "$CLASP_DEPLOYMENT_ID" -V'), 'rollback.yml must redeploy pinned version');
    const rbUses = rollbackWf.match(/uses:\s+[^\s]+/g) || [];
    for (const line of rbUses) {
      assert.match(line, /uses:\s+[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+@[0-9a-f]{40}$/, `Rollback action must be SHA-pinned: ${line}`);
    }

    const claspIgnore = readSrc('.claspignore');
    assert.ok(claspIgnore.includes('**/**'));
    assert.ok(!/^\*\*\/\*$/m.test(claspIgnore));
    assert.ok(claspIgnore.includes('!Code.gs') && claspIgnore.includes('!appsscript.json'));
    assert.ok(claspIgnore.includes('!apps-script/Code.gs') && claspIgnore.includes('!apps-script/appsscript.json'));

    const e2eSrc = readSrc('tests/e2e-browser.mjs');
    assert.ok(e2eSrc.includes("defineProperty(Navigator.prototype, 'onLine'"));
  });

  // Suite 14 (behavioral): POST sync without token in URL, webhook resolution, UNAUTHORIZED reporting
  test('Sync behavior: POST sync with token in body, auto webhook resolution, and UNAUTHORIZED UI', async () => {
    const buildSrc = readSrc('scripts/build.mjs');
    assert.ok(buildSrc.includes('resolveBuildWebhookUrl'));
    assert.ok(buildSrc.includes('https://script.google.com/macros/s/${deployId}/exec'));

    const schemaSrc = readSrc('src/data/schema.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const persistSrc = readSrc('src/core/persistence.js');
    const syncCfgSrc = readSrc('src/core/sync-config.js');
    const syncPayloadSrc = readSrc('src/core/sync-payload.js');
    const syncSrc = readSrc('src/core/sync.js');

    const toasts = [];
    const fetchCalls = [];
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
      localStorage: { _m: {}, getItem(k) { return this._m[k] || null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } },
      fetch: (url, opts) => {
        fetchCalls.push({ url, opts });
        return Promise.resolve({
          ok: true,
          status: 200,
          text: () => Promise.resolve(JSON.stringify({ status: 'error', code: 'UNAUTHORIZED', message: 'Token invalido.' }))
        });
      },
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
      crypto: globalThis.crypto,
      AbortController,
      Date, Math, JSON, Number, String, Array, Object, Set, RegExp, Error, Promise,
      parseInt, parseFloat, isNaN, encodeURIComponent, setTimeout, clearTimeout, console
    };
    vm.runInNewContext([schemaSrc, physioSrc, utilsSrc, persistSrc, syncCfgSrc, syncPayloadSrc, syncSrc].join('\n'), sandbox);

    const r1 = cloneRealm(sandbox.resolveInitialWebhookUrl('https://script.google.com/macros/s/AKfycb12345678901234567890/exec', '', ''));
    assert.equal(r1.url, 'https://script.google.com/macros/s/AKfycb12345678901234567890/exec');
    assert.equal(r1.source, 'auto');
    assert.equal(r1.shouldPersistCiMarker, true);

    const r2 = cloneRealm(sandbox.resolveInitialWebhookUrl(
      'https://script.google.com/macros/s/AKfycbNEWDEPLOYMENT12345678/exec',
      'https://script.google.com/macros/s/OLD_BROKEN_URL/exec',
      ''
    ));
    assert.equal(r2.url, 'https://script.google.com/macros/s/AKfycbNEWDEPLOYMENT12345678/exec');
    assert.equal(r2.shouldPersistCiMarker, true);

    const r3 = cloneRealm(sandbox.resolveInitialWebhookUrl(
      'https://script.google.com/macros/s/AKfycbNEWDEPLOYMENT12345678/exec',
      'https://script.google.com/macros/s/CUSTOM_MANUAL_URL_12345678/exec',
      'https://script.google.com/macros/s/AKfycbNEWDEPLOYMENT12345678/exec'
    ));
    assert.equal(r3.url, 'https://script.google.com/macros/s/CUSTOM_MANUAL_URL_12345678/exec');
    assert.equal(r3.source, 'custom');

    vm.runInNewContext(`
      appState.sheetsWebhookUrl = 'https://script.google.com/macros/s/AKfycb12345678901234567890/exec';
      appState.sheetsApiToken = 'my-secret-token';
    `, sandbox);
    await sandbox.syncFromGoogleSheets(true);
    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].opts.method, 'POST', 'sync must use POST');
    assert.equal(fetchCalls[0].opts.headers['Content-Type'], 'text/plain;charset=utf-8', 'POST must use text/plain to avoid CORS preflight');
    assert.ok(!fetchCalls[0].url.includes('token='), 'sync URL must never include token query param');
    const sentBody = JSON.parse(fetchCalls[0].opts.body);
    assert.equal(sentBody.action, 'sync');
    assert.equal(sentBody.token, 'my-secret-token');
    assert.ok(elements.dashSyncStatusText.textContent.includes('API_TOKEN'));
    assert.ok(elements.dashSyncPulseDot.className.includes('bg-iosAmber'));
    assert.ok(toasts.some(t => /API_TOKEN/i.test(t)));
  });

  // 5.6 Resilient offline sync queue: lock, UNAUTHORIZED pause, 4xx dead-letter, 5xx backoff without setInterval
  test('Sync queue: flush lock, UNAUTHORIZED pause, 4xx dead-letter, and exponential backoff without setInterval', async () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const persistSrc = readSrc('src/core/persistence.js');
    const syncCfgSrc = readSrc('src/core/sync-config.js');
    const syncPayloadSrc = readSrc('src/core/sync-payload.js');
    const syncSrc = readSrc('src/core/sync.js');
    const bootSrc = readSrc('src/core/bootstrap.js');

    // Verify boot/online order: await flushPendingSyncQueue before syncFromGoogleSheets, and no setInterval
    assert.ok(bootSrc.includes('await flushPendingSyncQueue(true);\n      await syncFromGoogleSheets(false);'), 'Boot must await flushPendingSyncQueue before syncFromGoogleSheets');
    assert.ok(bootSrc.includes('await flushPendingSyncQueue(true);\n  await syncFromGoogleSheets(false);'), 'online event must await flushPendingSyncQueue before syncFromGoogleSheets');
    assert.ok(!persistSrc.includes('setInterval'), 'Queue backoff must never use setInterval');

    /** @type {(url?: any, opts?: any) => Promise<any>} */
    let fetchBehavior = () => Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{"status":"ok","row":12}') });
    const toasts = [];
    const store = {};
    const sandbox = {
      window: {},
      document: { getElementById: () => null },
      navigator: { onLine: true },
      localStorage: {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); }
      },
      fetch: (url, opts) => fetchBehavior(url, opts),
      showToast: (m) => toasts.push(m),
      crypto: globalThis.crypto,
      Date, Math, JSON, Number, String, Array, Object, Set, RegExp, Error, Promise,
      parseInt, parseFloat, isNaN, setTimeout, clearTimeout, console
    };
    vm.runInNewContext([schemaSrc, physioSrc, utilsSrc, persistSrc, syncCfgSrc, syncPayloadSrc, syncSrc].join('\n'), sandbox);
    vm.runInNewContext(`
      appState.sheetsWebhookUrl = 'https://script.google.com/macros/s/AKfycb12345678901234567890/exec';
      appState.sheetsApiToken = 'tok-123';
    `, sandbox);

    // 1. Backoff math: 2^n * 5s capped at 15 min (900000 ms)
    assert.equal(sandbox.computeSyncBackoffMs(0), 5000);
    assert.equal(sandbox.computeSyncBackoffMs(1), 10000);
    assert.equal(sandbox.computeSyncBackoffMs(2), 20000);
    assert.equal(sandbox.computeSyncBackoffMs(20), 900000);

    // 2. Concurrent flush lock (isFlushing)
    /** @type {any} */
    let releaseSlowFetch;
    const slowPromise = new Promise(r => { releaseSlowFetch = r; });
    fetchBehavior = () => slowPromise.then(() => ({ ok: true, status: 200, text: () => Promise.resolve('{"status":"ok","row":12}') }));
    sandbox.enqueuePendingSync({ target: 'zona2', sheet: 'Treinos', startCol: 18, rows: [['27/11/2026', 5, 28, '5:36 min/km', 138, 144, 'ok']] });
    const p1 = sandbox.flushPendingSyncQueue(true);
    const p2 = await sandbox.flushPendingSyncQueue(true);
    assert.equal(p2.skipped, true, 'Second concurrent flush must be skipped by isFlushing lock');
    releaseSlowFetch();
    const r1 = await p1;
    assert.equal(r1.sent, 1);
    assert.equal(sandbox.getPendingSyncQueue().length, 0);

    // 3. 4xx VALIDATION error moves item to dead-letter without blocking next item
    let callIdx = 0;
    fetchBehavior = () => {
      callIdx++;
      if (callIdx === 1) {
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify({ status: 'error', code: 'INVALID_COLUMNS', message: 'Bad cols' })) });
      }
      return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify({ status: 'ok', row: 15 })) });
    };
    sandbox.enqueuePendingSync({ target: 'zona2', sheet: 'Treinos', startCol: 18, rows: [['bad']] });
    sandbox.enqueuePendingSync({ target: 'impedancia', sheet: 'Pagina1', startCol: 1, rows: [['27/11/2026', 76, 24, 32, 30, 1550, 36, 5]] });
    const resVal = cloneRealm(await sandbox.flushPendingSyncQueue(true));
    assert.equal(resVal.deadLettered, 1);
    assert.equal(resVal.sent, 1);
    assert.equal(sandbox.getPendingSyncQueue().length, 0, '4xx item must leave active queue');
    const dl = cloneRealm(sandbox.getDeadLetterQueue());
    assert.equal(dl.length, 1, '4xx item must be stored in pulselift40_dead_letter_v1');
    assert.equal(dl[0].errorCode, 'INVALID_COLUMNS');
    sandbox.discardDeadLetterItem(0);
    assert.equal(sandbox.getDeadLetterQueue().length, 0);

    // 4. UNAUTHORIZED pauses queue immediately (does not hammer remaining items)
    let authCalls = 0;
    fetchBehavior = () => {
      authCalls++;
      return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify({ status: 'error', code: 'UNAUTHORIZED', message: 'Token invalido' })) });
    };
    sandbox.enqueuePendingSync({ target: 'zona2', rows: [['a']] });
    sandbox.enqueuePendingSync({ target: 'hiit4x4', rows: [['b']] });
    const resAuth = cloneRealm(await sandbox.flushPendingSyncQueue(true));
    assert.equal(resAuth.pausedAuth, true);
    assert.equal(authCalls, 1, 'UNAUTHORIZED must stop flush loop on first item');
    assert.equal(sandbox.getPendingSyncQueue().length, 2, 'Paused items must remain queued');

    // 5. Network/5xx error sets nextAttemptAt backoff and skips silent retry until due
    sandbox.savePendingSyncQueue([]);
    let netCalls = 0;
    fetchBehavior = () => {
      netCalls++;
      return Promise.reject(new Error('offline'));
    };
    sandbox.enqueuePendingSync({ target: 'zona2', rows: [['a']] });
    const resNet1 = cloneRealm(await sandbox.flushPendingSyncQueue(true));
    assert.equal(resNet1.remaining, 1);
    assert.equal(netCalls, 1);
    const queuedAfter = cloneRealm(sandbox.getPendingSyncQueue());
    assert.equal(queuedAfter[0].attempts, 1);
    assert.ok(queuedAfter[0].nextAttemptAt > Date.now(), 'Backoff must schedule nextAttemptAt in the future');

    // Immediate silent flush must skip due to backoff
    await sandbox.flushPendingSyncQueue(true);
    assert.equal(netCalls, 1, 'Silent flush before nextAttemptAt must skip item');
  });
}
