import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, walkFiles, cloneRealm, readSrc } from './_helpers.mjs';

export function register(test) {
  // PWA, Zero-CDN, Mobile-Native, iOS Safe Area, SW cache-only-ok, and WCAG checks
  test('PWA, Zero-CDN, Mobile-Native, SW cache-only-res.ok, and WCAG checks', async () => {
    const distHtml = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
    assert.ok(distHtml.includes('.pb-safe'), 'Missing .pb-safe CSS rule');
    assert.ok(distHtml.includes('env(safe-area-inset-top'), 'Missing safe-area-inset-top');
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
    assert.ok(distHtml.includes('<dialog id="sheetsConfigModal"') && distHtml.includes('<dialog id="sessionProtectModal"') && distHtml.includes('<dialog id="readinessBottomSheet"'), 'All modals must use native <dialog>');
    assert.ok(distHtml.includes('role="status"') && distHtml.includes('aria-live="polite"'), 'Toast needs aria-live status');
    assert.ok(!/\b(?:unescape|escape)\s*\(/.test(distHtml), 'Deprecated escape/unescape found');
    assert.ok(distHtml.includes('manifest.webmanifest'), 'Missing PWA manifest link');

    const iconsSrc = readSrc('src/data/icons.js');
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

    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'manifest.webmanifest'), 'utf8'));
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.background_color, '#000000');
    assert.equal(manifest.start_url, './');
    const svgIcon = fs.readFileSync(path.join(ROOT, 'dist', 'icon.svg'), 'utf8');
    assert.ok(svgIcon.startsWith('<svg') && svgIcon.includes('#FA114F'), 'Invalid PWA SVG icon');

    // 5.11 Service Worker behavioral test: 404 is NOT cached, 200 IS cached, timeout 3s exists
    const swText = fs.readFileSync(path.join(ROOT, 'dist', 'sw.js'), 'utf8');
    assert.ok(swText.includes('script.google.com'), 'Service Worker must bypass Apps Script API calls');
    assert.ok(swText.includes('NETWORK_TIMEOUT_MS = 3000'), 'Service Worker must enforce 3s network timeout');

    const listeners = {};
    const cachePutCalls = [];
    /** @type {{ ok: boolean, status: number, clone: () => any } | null} */
    let fetchMockResponse = null;
    const swSandbox = {
      URL,
      AbortController,
      Response: class MockResponse { constructor(b, init) { this.status = (init && init.status) || 200; } },
      setTimeout,
      clearTimeout,
      fetch: () => Promise.resolve(fetchMockResponse),
      caches: {
        open: () => Promise.resolve({
          addAll: () => Promise.resolve(),
          put: (req, res) => { cachePutCalls.push({ url: req.url, status: res.status }); return Promise.resolve(); }
        }),
        match: () => Promise.resolve(null),
        keys: () => Promise.resolve([]),
        delete: () => Promise.resolve(true)
      },
      self: {
        location: { origin: 'https://alisonheringer.github.io' },
        skipWaiting: () => {},
        clients: { claim: () => Promise.resolve() },
        addEventListener: (ev, cb) => { listeners[ev] = cb; }
      }
    };
    vm.runInNewContext(swText, swSandbox);
    assert.equal(typeof listeners.fetch, 'function', 'SW must register fetch listener');

    // 404 response must NEVER enter cache
    fetchMockResponse = { ok: false, status: 404, clone() { return this; } };
    /** @type {any} */
    let responded404 = null;
    listeners.fetch({
      request: { method: 'GET', mode: 'navigate', url: 'https://alisonheringer.github.io/pulselift-40/index.html' },
      respondWith: (p) => { responded404 = p; }
    });
    const res404 = await responded404;
    await new Promise(r => setTimeout(r, 10));
    assert.equal(res404.status, 404);
    assert.equal(cachePutCalls.length, 0, '404 response must NOT be cached by SW');

    // 200 OK response MUST enter cache
    fetchMockResponse = { ok: true, status: 200, clone() { return this; } };
    /** @type {any} */
    let responded200 = null;
    listeners.fetch({
      request: { method: 'GET', mode: 'navigate', url: 'https://alisonheringer.github.io/pulselift-40/index.html' },
      respondWith: (p) => { responded200 = p; }
    });
    const res200 = await responded200;
    await new Promise(r => setTimeout(r, 10));
    assert.equal(res200.status, 200);
    assert.equal(cachePutCalls.length, 1, '200 OK response must be cached by SW');

    // bootstrap.js must trigger reg.update() on visibilitychange
    const bootSrc = readSrc('src/core/bootstrap.js');
    assert.ok(bootSrc.includes('pendingSwRegistration.update()'), 'visibilitychange must call reg.update()');
  });

  // 5.1 XSS hardening: malicious machine name renders as text without inline onclick interpolation
  test('XSS protection: malicious exercise name renders safely as text with delegated listener', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const persistSrc = readSrc('src/core/persistence.js');
    const bentoSrc = readSrc('src/charts/bento.js');
    const svgSrc = readSrc('src/charts/svg-engine.js');
    const dashSrc = readSrc('src/charts/dashboard.js');

    /** @type {any} */
    let delegatedClickHandler = null;
    const pillsEl = {
      dataset: {},
      innerHTML: '',
      addEventListener: (ev, cb) => { if (ev === 'click') delegatedClickHandler = cb; }
    };
    const sandbox = {
      window: { innerWidth: 390 },
      document: { getElementById: (id) => (id === 'dashHipMachinePills' ? pillsEl : null) },
      console
    };
    vm.runInNewContext(
      `${schemaSrc}\n${utilsSrc}\n${physioSrc}\n${persistSrc}\n${bentoSrc}\n${svgSrc}\n${dashSrc}\nthis.__getAppState = () => appState; this.__getDashData = () => dashboardData;`,
      sandbox
    );

    const maliciousName = "');alert(1)//";
    sandbox.__getDashData().hypertrophySessions = [
      { dateISO: '2026-11-11', tonnage: 300, reps: 10, setsCount: 1, peak1RM: 40, avg1RM: 40, sets: [{ machine: maliciousName, weight: 30, reps: 10 }] }
    ];
    sandbox.renderDashboardHypertrophyCard('30d', sandbox.__getDashData().hypertrophySessions, [], '30d', () => {});

    assert.ok(!pillsEl.innerHTML.includes('onclick='), 'Machine pills must NOT use inline onclick handlers');
    assert.ok(pillsEl.innerHTML.includes('&#39;);alert(1)//'), 'Malicious machine name must be HTML-escaped as text');
    assert.equal(typeof delegatedClickHandler, 'function', 'Machine pills container must attach delegated click listener');

    // Simulate delegated click on the malicious pill
    let capturedFilter = null;
    sandbox.setDashboardMachineFilter = (val) => { capturedFilter = val; };
    delegatedClickHandler({
      target: {
        closest: () => ({ getAttribute: (attr) => (attr === 'data-machine-pill' ? maliciousName : null) })
      }
    });
    assert.equal(capturedFilter, maliciousName, 'Delegated listener must pass literal machine name to filter');

    // SVG emptyMsg defense-in-depth escape
    const emptySvg = sandbox.buildDualComboChartSVG([], 'w', 'r', '#fff', '#fff', '<img src=x onerror=alert(1)>');
    assert.ok(!emptySvg.includes('<img '), 'SVG emptyMsg must escape HTML tags');
    assert.ok(emptySvg.includes('&lt;img src=x onerror=alert(1)&gt;'));
  });

  // Dashboard SVG tooltips & adaptive X-axis (<= 390px) unit tests
  test('Dashboard SVG: adaptive X-axis (<= 390px) and interactive tooltip markup', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const persistSrc = readSrc('src/core/persistence.js');
    const bentoSrc = readSrc('src/charts/bento.js');
    const svgSrc = readSrc('src/charts/svg-engine.js');
    const dashSrc = readSrc('src/charts/dashboard.js');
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

  // Machine stagnation detection (6.9: >= 3 sessions AND >= 14 days without e1RM gain > 2%)
  test('Hypertrophy analytics: detectMachineStagnation enforces >=3 sessions and >=14 days without >2% e1RM gain', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const physioLoadSrc = readSrc('src/core/physiology-load.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const sandbox = { window: {}, console };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${physioLoadSrc}\n${utilsSrc}`, sandbox);

    assert.deepEqual(cloneRealm(sandbox.detectMachineStagnation([
      { dateISO: '2026-11-01', sets: [{ machine: 'Arm curl', weight: 30, reps: 9 }] },
      { dateISO: '2026-11-20', sets: [{ machine: 'Arm curl', weight: 30, reps: 9 }] }
    ])), []);

    const sessions = [
      {
        dateISO: '2026-11-20',
        sets: [
          { machine: 'Arm curl', weight: 30, reps: 9 },
          { machine: 'Lat machine', weight: 55, reps: 9 },
          { machine: 'Leg press', weight: 85, reps: 11 },
          { machine: 'Leg extension', weight: 40, reps: 9 },
          { machine: 'Leg extension', weight: 40, reps: 11 }
        ]
      },
      {
        dateISO: '2026-11-01',
        sets: [
          { machine: 'arm curl', weight: 30, reps: 9 },
          { machine: 'Lat machine', weight: 55, reps: 10 },
          { machine: 'Leg press', weight: 80, reps: 12 },
          { machine: 'Leg extension', weight: 40, reps: 10 }
        ]
      },
      {
        dateISO: '2026-11-10',
        sets: [
          { machine: 'Arm curl', weight: 30, reps: 9 },
          { machine: 'Lat machine', weight: 55, reps: 9 },
          { machine: 'Leg press', weight: 85, reps: 10 },
          { machine: 'Leg extension', weight: 40, reps: 10 }
        ]
      }
    ];

    const flagged = cloneRealm(sandbox.detectMachineStagnation(sessions, 3, 14));
    assert.equal(flagged.length, 2);
    assert.equal(flagged[0].machine, 'Lat machine');
    assert.equal(flagged[1].machine, 'Arm curl');
    assert.equal(flagged[1].sinceDateISO, '2026-11-01');
    assert.equal(flagged[1].lastDateISO, '2026-11-20');
    assert.equal(flagged[1].spanDays, 19);
  });

  // 1-click JSON backup & restore validation
  test('Backup & restore JSON: sanitizes inputs, preserves userProfile, and excludes API_TOKEN', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const persistSrc = readSrc('src/core/persistence.js');
    const sandbox = { window: {}, document: { getElementById: () => null }, console };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${utilsSrc}\n${persistSrc}`, sandbox);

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

    assert.equal(sandbox.parseAndValidateConfigBackup('{broken').ok, false);
    assert.equal(sandbox.parseAndValidateConfigBackup('{"app":"Other"}').ok, false);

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

    sandbox.applyConfigBackupObject(validated.data);
    const after = cloneRealm(vm.runInNewContext('({ catalog: MACHINE_CATALOG, baseW: appState.customBaseSets[0].weight, height: appState.userProfile.heightCm })', sandbox));
    assert.deepEqual(after.catalog, ['Leg press', 'Remada']);
    assert.equal(after.baseW, 90);
    assert.equal(after.height, 178);
  });
}
