import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH || '',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean);

function findBrowserBinary() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No Chrome/Edge/Chromium binary found for E2E test.');
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function startStaticServer(port) {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png'
  };
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const full = path.join(DIST_DIR, rel);
      if (!full.startsWith(DIST_DIR) || !fs.existsSync(full)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(full);
      res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
    server.on('error', reject);
  });
}

async function waitForJson(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch (e) {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.exceptions = [];
    this.externalRequests = [];
    /** @type {WebSocket | null} */
    this.ws = null;
  }

  /** @returns {Promise<void>} */
  connect() {
    return new Promise((resolve, reject) => {
      if (typeof WebSocket !== 'function') {
        return reject(new Error('Global WebSocket not available in this Node runtime.'));
      }
      this.ws = new WebSocket(this.wsUrl);
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (err) => reject(err));
      this.ws.addEventListener('message', (evt) => {
        const msg = JSON.parse(String(evt.data));
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message));
          else res(msg.result);
        } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
          const txt = (msg.params.args || []).map(a => a.value || a.description || '').join(' ');
          this.consoleErrors.push(txt);
        } else if (msg.method === 'Runtime.exceptionThrown') {
          const d = msg.params.exceptionDetails;
          this.exceptions.push((d.exception && d.exception.description) || d.text || 'Unknown exception');
        } else if (msg.method === 'Network.requestWillBeSent') {
          const url = String(msg.params?.request?.url || '');
          if (url && !url.startsWith('http://127.0.0.1:') && !url.startsWith('data:') && !url.startsWith('blob:') && url !== 'about:blank') {
            this.externalRequests.push(url);
          }
        }
      });
    });
  }

  send(method, params = {}) {
    return new Promise((res, rej) => {
      if (!this.ws) return rej(new Error('CDP WebSocket not connected'));
      const id = ++this.id;
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJS(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    }
    return result.result ? result.result.value : undefined;
  }

  close() {
    try { if (this.ws) this.ws.close(); } catch (e) {}
  }
}

async function waitForCondition(cdp, expression, timeoutMs = 8000, intervalMs = 50) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await cdp.evalJS(expression);
    if (val) return val;
    await new Promise(r => setTimeout(r, intervalMs));
  }
  throw new Error(`Timed out waiting for condition: ${expression.slice(0, 120)}`);
}

async function dispatchCdpClick(cdp, x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

async function dispatchCdpEscape(cdp) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
}

/**
 * Spawn headless Chrome with CI-hardened flags and retry once on cold-start CDP timeout.
 * @param {string} browserPath
 * @param {string} baseUserDataDir
 */
async function launchChromeWithRetry(browserPath, baseUserDataDir) {
  const timeoutMs = process.env.CI ? 25000 : 18000;
  let lastErr = /** @type {Error | null} */ (null);
  for (let attempt = 1; attempt <= 2; attempt++) {
    const cdpPort = await getFreePort();
    const attemptDir = path.join(baseUserDataDir, `p${attempt}`);
    fs.mkdirSync(attemptDir, { recursive: true });
    const spawnEnv = { ...process.env };
    if (spawnEnv.DBUS_SESSION_BUS_ADDRESS !== undefined) {
      delete spawnEnv.DBUS_SESSION_BUS_ADDRESS;
    }
    let chromeStderr = '';
    const chrome = spawn(browserPath, [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-default-apps',
      '--disable-sync',
      '--disable-component-update',
      '--metrics-recording-only',
      '--mute-audio',
      '--disable-features=Translate',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-address=127.0.0.1',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${attemptDir}`,
      'about:blank'
    ], { stdio: ['ignore', 'ignore', 'pipe'], env: spawnEnv });
    if (chrome.stderr) chrome.stderr.on('data', (chunk) => { chromeStderr += String(chunk); });

    try {
      const targets = await waitForJson(`http://127.0.0.1:${cdpPort}/json/list`, timeoutMs);
      return { chrome, targets };
    } catch (waitErr) {
      const msg = waitErr instanceof Error ? waitErr.message : String(waitErr);
      lastErr = new Error(`${msg} (attempt ${attempt}/2) | browser stderr: ${chromeStderr.slice(0, 400)}`);
      try { chrome.kill('SIGKILL'); } catch (e) {}
    }
  }
  throw lastErr || new Error('Failed to launch headless Chrome');
}

async function run() {
  const browserPath = findBrowserBinary();
  const httpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl40-e2e-'));

  const server = await startStaticServer(httpPort);
  const { chrome, targets } = await launchChromeWithRetry(browserPath, userDataDir);

  /** @type {CDPClient | null} */
  let cdp = null;
  try {
    const pageTarget = targets.find(t => t.type === 'page') || targets[0];
    assert.ok(pageTarget && pageTarget.webSocketDebuggerUrl, 'No CDP page target found');

    cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `
        // Keep offline E2E deterministic even when CI injects DEFAULT_WEBHOOK_URL via CLASP_DEPLOYMENT_ID
        try {
          Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false, configurable: true });
        } catch (e) {
          try { Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true }); } catch (_) {}
        }
        window.__pl40Vibrations = [];
        try {
          Object.defineProperty(Navigator.prototype, 'vibrate', {
            value: (pattern) => { window.__pl40Vibrations.push(pattern); return true; },
            configurable: true,
            writable: true
          });
        } catch (e) {
          try { navigator.vibrate = (pattern) => { window.__pl40Vibrations.push(pattern); return true; }; } catch (_) {}
        }
        window.__pl40Cwv = { cls: 0, lcp: 0, fcp: 0, inp: 0, currentProbeMax: 0, eventCount: 0 };
        try {
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (!entry.hadRecentInput) window.__pl40Cwv.cls += entry.value;
            }
          }).observe({ type: 'layout-shift', buffered: true });
          new PerformanceObserver((list) => {
            const entries = list.getEntries();
            if (entries.length) window.__pl40Cwv.lcp = entries[entries.length - 1].startTime;
          }).observe({ type: 'largest-contentful-paint', buffered: true });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.name === 'first-contentful-paint') window.__pl40Cwv.fcp = entry.startTime;
            }
          }).observe({ type: 'paint', buffered: true });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.interactionId || entry.name === 'click' || entry.name === 'pointerup' || entry.name === 'keydown') {
                window.__pl40Cwv.eventCount += 1;
                if (entry.duration > window.__pl40Cwv.inp) window.__pl40Cwv.inp = entry.duration;
                if (entry.duration > window.__pl40Cwv.currentProbeMax) window.__pl40Cwv.currentProbeMax = entry.duration;
              }
            }
          }).observe({ type: 'event', durationThreshold: 16, buffered: true });
        } catch (e) {}
      `
    });

    // 1. Mobile viewport 390x844 + P.4 realistic 4x CPU throttling during initial load & INP probe
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 3,
      mobile: true
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/` });
    await waitForCondition(
      cdp,
      `typeof appState !== 'undefined' && document.querySelectorAll('#bisetsContainer > div').length >= 7 && document.querySelectorAll('i[data-lucide]').length === 0 && (window.__pl40Cwv && window.__pl40Cwv.lcp > 0)`
    );

    // P.4 / Onda 14.3 Real user interactions under 4x CPU throttling (median-of-3 INP probe via Event Timing API)
    const inpTargets = await cdp.evalJS(`(() => {
      const plusBtn = document.querySelector('#setRow-0 button[aria-label*="Aumentar carga"]');
      const cardioTab = document.getElementById('tabBtn-cardio');
      const bioTab = document.getElementById('tabBtn-impedancia');
      const hipTab = document.getElementById('tabBtn-hipertrofia');
      const center = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      };
      return { plusBtn: center(plusBtn), cardioTab: center(cardioTab), bioTab: center(bioTab), hipTab: center(hipTab) };
    })()`);
    assert.ok(inpTargets.plusBtn && inpTargets.cardioTab && inpTargets.bioTab && inpTargets.hipTab, 'Missing interactive elements for INP probe');
    const activeCdp = cdp;
    const measureInpClick = async (target, readyExpr) => {
      await activeCdp.evalJS(`window.__pl40Cwv.currentProbeMax = 0`);
      await dispatchCdpClick(activeCdp, target.x, target.y);
      await waitForCondition(activeCdp, readyExpr);
      await activeCdp.evalJS(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      return await activeCdp.evalJS(`Number(window.__pl40Cwv.currentProbeMax || 0)`);
    };
    const inpSamples = [
      await measureInpClick(inpTargets.cardioTab, `!document.getElementById('view-cardio')?.classList.contains('hidden')`),
      await measureInpClick(inpTargets.bioTab, `!document.getElementById('view-impedancia')?.classList.contains('hidden')`),
      await measureInpClick(inpTargets.hipTab, `!document.getElementById('view-hipertrofia')?.classList.contains('hidden')`)
    ];
    const sortedInpSamples = [...inpSamples].sort((a, b) => a - b);
    const inpMedian = sortedInpSamples[1];
    const inpMax = sortedInpSamples[2];
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

    // Check static header, zero overflow, initial render, compiled CSS & inline SVG icons
    const mobileInit = await cdp.evalJS(`(() => {
      const header = document.querySelector('header');
      const headerPos = header ? getComputedStyle(header).position : '';
      const headerBg = header ? getComputedStyle(header).backgroundColor : '';
      const bodyBg = getComputedStyle(document.body).backgroundColor;
      const w0 = Number(document.getElementById('weightInput-0')?.value || 0);
      const unconvertedIcons = document.querySelectorAll('i[data-lucide]').length;
      const svgIcons = document.querySelectorAll('svg[data-lucide]').length;
      return {
        title: document.title,
        headerPos,
        headerBg,
        bodyBg,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        w0,
        setsRendered: document.querySelectorAll('#bisetsContainer > div').length,
        unconvertedIcons,
        svgIcons,
        cwv: window.__pl40Cwv || { cls: 0, lcp: 0, fcp: 0 },
        a11y: (() => {
          const unnamedButtons = [...document.querySelectorAll('button')].filter(b => !(b.textContent || '').trim() && !b.getAttribute('aria-label') && !b.getAttribute('title')).length;
          const unlabeledInputs = [...document.querySelectorAll('input,select,textarea')].filter(el => {
            if (el.type === 'hidden') return false;
            const id = el.id;
            const hasLbl = id && document.querySelector('label[for="' + id + '"]');
            return !hasLbl && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby');
          }).length;
          const ids = [...document.querySelectorAll('[id]')].map(el => el.id);
          const duplicateIds = ids.length - new Set(ids).size;
          const h1Count = document.querySelectorAll('h1').length;
          const metaDesc = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
          const appleTouchHref = document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') || '';
          return { unnamedButtons, unlabeledInputs, duplicateIds, h1Count, metaDescLen: metaDesc.length, appleTouchHref };
        })()
      };
    })()`);

    assert.ok(mobileInit.headerPos === 'relative' || mobileInit.headerPos === 'static', `Header must not be sticky/fixed, got ${mobileInit.headerPos}`);
    assert.equal(mobileInit.bodyBg, 'rgb(0, 0, 0)', `Expected OLED body background rgb(0, 0, 0), got ${mobileInit.bodyBg}`);
    assert.equal(mobileInit.headerBg, 'rgb(28, 28, 30)', `Expected iosCard header background rgb(28, 28, 30), got ${mobileInit.headerBg}`);
    assert.equal(mobileInit.unconvertedIcons, 0, `Expected 0 unconverted <i data-lucide>, got ${mobileInit.unconvertedIcons}`);
    assert.ok(mobileInit.svgIcons >= 20, `Expected >= 20 inline SVG icons rendered, got ${mobileInit.svgIcons}`);
    assert.ok(mobileInit.scrollW <= mobileInit.innerW, `Mobile horizontal overflow: ${mobileInit.scrollW} > ${mobileInit.innerW}`);
    assert.ok(mobileInit.setsRendered >= 7, `Expected >= 7 sets rendered, got ${mobileInit.setsRendered}`);
    assert.ok(mobileInit.cwv.cls <= 0.05, `Mobile CLS regression: ${mobileInit.cwv.cls}`);
    assert.ok(mobileInit.cwv.lcp > 0, `P.4 CWV gate: LCP must be > 0 (got ${mobileInit.cwv.lcp})`);
    assert.ok(mobileInit.cwv.lcp <= 2500, `Mobile LCP regression under 4x CPU: ${mobileInit.cwv.lcp}ms`);
    assert.ok(inpMedian < 200, `P.4 INP median-of-3 regression under 4x CPU: median=${inpMedian}ms >= 200ms (samples=[${inpSamples.join(',')}])`);
    assert.ok(inpMax < 600, `P.4 INP max freeze under 4x CPU: max=${inpMax}ms >= 600ms (samples=[${inpSamples.join(',')}])`);
    assert.equal(mobileInit.a11y.unnamedButtons, 0, `Unnamed buttons found: ${mobileInit.a11y.unnamedButtons}`);
    assert.equal(mobileInit.a11y.unlabeledInputs, 0, `Unlabeled inputs found: ${mobileInit.a11y.unlabeledInputs}`);
    assert.equal(mobileInit.a11y.duplicateIds, 0, `Duplicate IDs found: ${mobileInit.a11y.duplicateIds}`);
    assert.ok(mobileInit.a11y.h1Count >= 1, 'Page must have at least one <h1>');
    assert.ok(mobileInit.a11y.metaDescLen >= 20, 'Page must have a valid meta description');
    assert.ok(mobileInit.a11y.appleTouchHref.endsWith('.png'), `apple-touch-icon must be PNG for iOS, got ${mobileInit.a11y.appleTouchHref}`);
    console.log(`[PASS] E2E Mobile 390x844 Zero-CDN + P.4 CWV/INP 4xCPU (CLS=${mobileInit.cwv.cls.toFixed(4)}, LCP=${Math.round(mobileInit.cwv.lcp)}ms, INP_med=${Math.round(inpMedian)}ms, INP_max=${Math.round(inpMax)}ms, ${mobileInit.svgIcons} SVGs)`);

    // 2. Stepper +5 kg + Set 1 completion (auto-collapse) + reload persistence (localStorage + IndexedDB, zero hash/window.name)
    const afterStep = await cdp.evalJS(`(async () => {
      adjustWeight(0, 5);
      toggleBisetCompleted(1);
      syncState(true);
      await new Promise(r => setTimeout(r, 150));
      const idbSnap = await loadFromIndexedDB();
      return {
        w0: Number(document.getElementById('weightInput-0')?.value || appState.sets[0].weight),
        ringPct: document.getElementById('ringCenterPct')?.textContent,
        collapsed1: Boolean(appState.collapsedBisets[1]),
        hasHash: window.location.hash.startsWith('#pl40='),
        hasWindowName: Boolean(window.name && window.name.startsWith('PL40_')),
        hasLS: Boolean(localStorage.getItem(SNAPSHOT_STORAGE_KEY)),
        hasIDB: Boolean(idbSnap && Array.isArray(idbSnap.sets) && idbSnap.sets.length > 0),
        vibrated15: Array.isArray(window.__pl40Vibrations) && window.__pl40Vibrations.includes(15)
      };
    })()`);

    assert.equal(afterStep.w0, mobileInit.w0 + 5, 'Weight stepper must increment by +5 kg');
    assert.equal(afterStep.collapsed1, true, 'Completing Set 1 must auto-collapse it');
    assert.equal(afterStep.vibrated15, true, 'Completing a Set must trigger navigator.vibrate(15) (7.7)');
    assert.ok(afterStep.ringPct !== '0%', 'SVG ring percentage must advance after completing Set 1');
    assert.equal(afterStep.hasHash, false, 'Health data must NOT be written to location.hash');
    assert.equal(afterStep.hasWindowName, false, 'Health data must NOT be written to window.name');
    assert.equal(afterStep.hasLS, true, 'Snapshot must persist in localStorage');
    assert.equal(afterStep.hasIDB, true, 'Snapshot must persist in IndexedDB');
    console.log(`[PASS] E2E Stepper +5kg, auto-collapse, vibrate(15), ring (${afterStep.ringPct}), localStorage+IDB persistence`);

    // Reload page and verify state survived across reload!
    await cdp.evalJS(`window.__pl40ReloadMarker = 'old'`);
    await cdp.send('Page.reload', { ignoreCache: false });
    await waitForCondition(
      cdp,
      `!window.__pl40ReloadMarker && typeof appState !== 'undefined' && document.querySelectorAll('#bisetsContainer > div').length >= 7 && document.querySelectorAll('i[data-lucide]').length === 0 && !isRestoringState`
    );
    const afterReload = await cdp.evalJS(`({
      w0: appState.sets[0]?.weight,
      completed0: appState.sets[0]?.completed,
      collapsed1: Boolean(appState.collapsedBisets[1])
    })`);
    assert.equal(afterReload.w0, mobileInit.w0 + 5, 'Weight +5kg must survive page reload');
    assert.equal(afterReload.completed0, true, 'Completed Set 1 must survive page reload');
    assert.equal(afterReload.collapsed1, true, 'Collapsed state must survive page reload');
    console.log('[PASS] E2E Persistence survived full page reload');

    // 3. Navigate all 5 tabs + Zona 2 7-col payload + Bio + Dashboard + Catalog + Modal Escape + Readiness Sheet + Profile
    const flowCheck = await cdp.evalJS(`(() => {
      const results = {};
      // Readiness Bottom Sheet (native <dialog closedby="any">) starts honest ("Sem dados") on empty state
      const badgeBtn = document.getElementById('motorStatusBadge');
      if (badgeBtn) badgeBtn.click();
      const sheetDlg = document.getElementById('readinessBottomSheet');
      results.sheetOpened = Boolean(sheetDlg && sheetDlg.open);
      results.sheetSystemsCount = document.querySelectorAll('#readinessSheetSystems > div').length;
      results.sheetNoDataHonest = document.getElementById('readinessSheetScore')?.textContent === '—'
        && document.getElementById('readinessSheetTier')?.textContent === 'SEM DADOS';
      closeReadinessBottomSheet();
      results.sheetClosed = Boolean(sheetDlg && !sheetDlg.open);

      // Tab 2: Cardio -> empty initial forms (6.4), then populate real values to test VO2 + Zona 2 v@FC-alvo
      switchTab('cardio', false);
      switchCardioMode('4x4', false);
      results.emptyInitialForms = (document.getElementById('hiitSpeedTiro')?.value === '')
        && (document.getElementById('hiitFcFinal')?.value === '')
        && (document.getElementById('hiitHrr60')?.value === '')
        && (document.getElementById('z2Speed')?.value === '')
        && (document.getElementById('bioWeight')?.value === '');
      document.getElementById('hiitSpeedTiro').value = '11.8';
      document.getElementById('hiitSpeedDesc').value = '8.5';
      document.getElementById('hiitFcMedia').value = '162';
      document.getElementById('hiitFcFinal').value = '164';
      document.getElementById('hiitHrr60').value = '134';
      updateHiitAnalysis();
      results.hiitVo2Shown = Boolean(document.getElementById('hiitVo2Badge')?.textContent.includes('VO2'));
      switchCardioMode('z2', false);
      document.getElementById('z2Dist').value = '5.0';
      document.getElementById('z2Speed').value = '10.4';
      document.getElementById('z2Fc').value = '138';
      setZone2Surface('rua', false);
      results.z2RuaTagged = Boolean(document.getElementById('z2Notes')?.value.includes('[Rua]'));
      document.getElementById('z2FcFirstHalf').value = '136';
      document.getElementById('z2FcSecondHalf').value = '141';
      results.z2V3PayloadCols = buildPayloadForTarget('z2', { schemaVersion: '3.0.0' }).rows.zona2[0].length;
      results.z2PayloadCols = buildPayloadForTarget('z2', { schemaVersion: '2.1.0' }).rows[0].length;
      setZone2Surface('esteira', false);
      results.z2EsteiraRestored = !Boolean(document.getElementById('z2Notes')?.value.includes('[Rua]'));
      document.getElementById('z2Fc').value = '170';
      updateZ2Analysis();
      const z2ThreshBadge = document.getElementById('z2ZoneStatusBadge');
      results.z2ThresholdBadgeShown = Boolean(z2ThreshBadge && !z2ThreshBadge.classList.contains('hidden') && z2ThreshBadge.textContent.includes('Limiar'));
      document.getElementById('z2Fc').value = '138';
      updateZ2Analysis();
      results.z2EfShown = Boolean(document.getElementById('z2EfBadge')?.textContent.includes('km/h'));
      results.z2DriftShown = Boolean(document.getElementById('z2EfBadge')?.textContent.includes('3,7%'));
      results.z2Overflow = document.documentElement.scrollWidth <= window.innerWidth;

      // Tab 3: Impedancia (populate real reading -> EWMA, FFMI, M/F, Recomp Semaphore)
      switchTab('impedancia', false);
      document.getElementById('bioWeight').value = '77.4';
      document.getElementById('bioFat').value = '32.0';
      document.getElementById('bioMuscle').value = '30.0';
      document.getElementById('bioVisceral').value = '5';
      updateBioAnalysis();
      results.bioMuscleKg = document.getElementById('bioCalcMuscleKg')?.textContent;
      results.bioFfmiShown = Number((document.getElementById('bioFfmiVal')?.textContent || '0').replace(',', '.')) > 10;
      results.bioRecompRendered = Boolean(document.getElementById('bioRecompText')?.textContent.includes('FFMI'));
      results.bioOverflow = document.documentElement.scrollWidth <= window.innerWidth;

      // Tab 4: Dashboard (30d, 6m, 12m) + interactive SVG tooltips + >=3 sessions & >=14d stagnation on 390x844
      const wdEl = document.getElementById('workoutDate');
      if (wdEl) wdEl.value = '2026-11-11';
      dashboardData.hypertrophySessions = [
        { dateISO: '2026-10-26', tonnage: 6400, reps: 140, setsCount: 14, peak1RM: 112.0, avg1RM: 60.0, sets: [{ machine: 'Arm curl', weight: 30, reps: 9 }, { machine: 'Leg press', weight: 80, reps: 12 }, { machine: 'Chest press', weight: 55, reps: 10 }] },
        { dateISO: '2026-11-03', tonnage: 6470, reps: 142, setsCount: 14, peak1RM: 112.0, avg1RM: 60.4, sets: [{ machine: 'Arm curl', weight: 30, reps: 9 }, { machine: 'Leg press', weight: 85, reps: 10 }, { machine: 'Lat machine', weight: 55, reps: 10 }] },
        { dateISO: '2026-11-11', tonnage: 6980, reps: 145, setsCount: 14, peak1RM: 113.3, avg1RM: 64.5, sets: [{ machine: 'Arm curl', weight: 30, reps: 9 }, { machine: 'Leg press', weight: 85, reps: 12 }, { machine: 'Leg curl', weight: 35, reps: 10 }, { machine: 'Shoulder press', weight: 30, reps: 10 }] }
      ];
      dashboardData.hiitSessions = [
        { dateISO: '2026-11-05', speedTiro: 11.0, speedDesc: 6.5, fcMedia: 144, fcFinal: 170, hrr60: 137, dropBpm: 33 },
        { dateISO: '2026-11-10', speedTiro: 11.5, speedDesc: 6.0, fcMedia: 149, fcFinal: 172, hrr60: 142, dropBpm: 30 }
      ];
      dashboardData.z2Sessions = [
        { dateISO: '2026-11-06', dist: 5.0, speed: 10.2, fc: 139, fcMax: 146, notes: 'Esteira 1%' },
        { dateISO: '2026-11-11', dist: 5.0, speed: 10.1, fc: 168, fcMax: 180, notes: 'Corrida na rua.' }
      ];
      dashboardData.bioHistory = [
        { date: '2026-11-01', weight: 76.1, bmi: 24.3, fat: 33.4, muscle: 29.1, rm: 1550, age: 35, visceral: 5 },
        { date: '2026-11-03', weight: 76.3, bmi: 24.4, fat: 33.1, muscle: 29.3, rm: 1552, age: 35, visceral: 5 },
        { date: '2026-11-05', weight: 76.5, bmi: 24.4, fat: 32.9, muscle: 29.4, rm: 1555, age: 35, visceral: 5 },
        { date: '2026-11-07', weight: 76.8, bmi: 24.5, fat: 32.6, muscle: 29.6, rm: 1560, age: 35, visceral: 5 },
        { date: '2026-11-09', weight: 77.4, bmi: 24.7, fat: 32.0, muscle: 30.0, rm: 1577, age: 35, visceral: 5 },
        { date: '2026-11-10', weight: 77.2, bmi: 24.6, fat: 31.9, muscle: 30.1, rm: 1575, age: 35, visceral: 5 },
        { date: '2026-11-11', weight: 77.4, bmi: 24.7, fat: 32.0, muscle: 30.0, rm: 1577, age: 35, visceral: 5 }
      ];
      switchTab('dashboard', false);
      setDashboardPeriod('30d', false);

      // Wave 3 Bento Cockpit assertions (Score ring, 84-day Heatmap, 6-axis Radar) + Evolution default lenses
      results.bentoScoreRendered = Boolean(document.querySelector('#dashBentoScore svg circle.ring-circle'));
      results.heatmapCellCount = document.querySelectorAll('#dashBentoHeatmap [data-heatmap-cell]').length;
      results.radarPolygonRendered = Boolean(document.querySelector('#dashBentoRadar svg polygon[fill="url(#pl40RadarGrad)"]'));
      results.execStripRendered = Boolean(
        document.querySelector('#dashExecPill-hip [data-exec-badge]')?.textContent
        && document.querySelector('#dashExecPill-cardio [data-exec-badge]')?.textContent
        && document.querySelector('#dashExecPill-bio [data-exec-badge]')?.textContent
      );
      results.evoDefaultLensesRendered = Boolean(
        document.getElementById('dashHipLens-evo')?.getAttribute('aria-selected') === 'true'
        && document.getElementById('dashCardioLens-vo2')?.getAttribute('aria-selected') === 'true'
        && document.getElementById('dashBioLens-evo')?.getAttribute('aria-selected') === 'true'
        && document.querySelector('#dashHipVerdictArea [data-evo-verdict]')
        && document.querySelector('#dashCardioVerdictArea [data-evo-verdict]')
        && document.querySelector('#dashBioVerdictArea [data-evo-verdict]')
        && document.querySelector('#dashWeeklyRingsSection [data-rings-human-line]')
        && document.querySelector('#dashSessionRpeLoad details[data-load-details]')
        && document.querySelector('#dashLongevityBenchmarks [data-longevity-overall]')
        && document.querySelectorAll('#dashLongevityBenchmarks [data-longevity-pill]').length === 4
      );
      results.dashEvoOverflow = document.documentElement.scrollWidth <= window.innerWidth;

      // Verify Evolution default charts activate .chart-scrubber-line, .chart-active-dot and tooltip
      const evoHipHit = document.querySelector('#dashChartHipertrofia .chart-hit-target[data-idx="1"]');
      const evoBioHit = document.querySelector('#dashChartBio .chart-hit-target[data-idx="2"]');
      if (evoHipHit) evoHipHit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      if (evoBioHit) evoBioHit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const evoHipScrub = document.querySelector('#dashChartHipertrofia .chart-scrubber-line[data-idx="1"]');
      const evoHipDot = document.querySelector('#dashChartHipertrofia .chart-active-dot[data-idx="1"]');
      const evoHipTip = document.querySelector('#dashChartHipertrofia [data-chart-tooltip]');
      const evoBioScrub = document.querySelector('#dashChartBio .chart-scrubber-line[data-idx="2"]');
      const evoBioDots = [...document.querySelectorAll('#dashChartBio .chart-active-dot[data-idx="2"]')];
      const evoBioTip = document.querySelector('#dashChartBio [data-chart-tooltip]');
      results.evoScrubberActive = Boolean(
        evoHipScrub?.getAttribute('opacity') === '0.9'
        && evoHipDot?.getAttribute('opacity') === '1'
        && Number.isFinite(Number(evoHipDot?.getAttribute('data-ratio-y')))
        && evoHipTip && !evoHipTip.classList.contains('hidden')
        && evoBioScrub?.getAttribute('opacity') === '0.9'
        && evoBioDots.length === 2
        && evoBioDots.every(d => d.getAttribute('opacity') === '1')
        && evoBioTip && !evoBioTip.classList.contains('hidden')
      );

      // Switch to Technical lenses and verify persistence in localStorage snapshot
      setDashboardHipLens('tech');
      setDashboardCardioLens('4x4');
      setDashboardBioLens('pct');
      const snapAfterLens = JSON.parse(localStorage.getItem(SNAPSHOT_STORAGE_KEY) || '{}');
      results.lensesPersistedInSnapshot = Boolean(
        snapAfterLens.dashboardHipLens === 'tech'
        && snapAfterLens.dashboardCardioLens === '4x4'
        && snapAfterLens.dashboardBioLens === 'pct'
      );

      const hipHit = document.querySelector('#dashChartHipertrofia .chart-hit-target[data-idx="2"]');
      const cardioHit = document.querySelector('#dashChartCardio .chart-hit-target[data-idx="1"]');
      const bioHit = document.querySelector('#dashChartBio .chart-hit-target[data-idx="5"]');
      if (hipHit) hipHit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      if (cardioHit) cardioHit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      if (bioHit) bioHit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const hipTip = document.querySelector('#dashChartHipertrofia [data-chart-tooltip]');
      const cardioTip = document.querySelector('#dashChartCardio [data-chart-tooltip]');
      const bioTip = document.querySelector('#dashChartBio [data-chart-tooltip]');
      results.hipTooltipActive = Boolean(hipTip && !hipTip.classList.contains('hidden') && hipTip.textContent.includes('11/11') && hipTip.textContent.includes('6.980'));
      results.cardioTooltipActive = Boolean(cardioTip && !cardioTip.classList.contains('hidden') && cardioTip.textContent.includes('11,5'));
      results.bioTooltipActive = Boolean(bioTip && !bioTip.classList.contains('hidden') && bioTip.textContent.includes('10/11') && bioTip.textContent.includes('30,1%'));
      results.bioRotatedOn390 = document.getElementById('dashChartBio').innerHTML.includes('rotate(-35 ');
      results.hipLiveReadoutUpdated = Boolean(document.getElementById('dashHipLiveReadout')?.textContent.includes('11/11'));

      // 1:1 Pointer scrubbing check on Hipertrofia chart
      const hipChartBox = document.getElementById('dashChartHipertrofia');
      if (hipChartBox) {
        const rect = hipChartBox.getBoundingClientRect();
        hipChartBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, pointerType: 'touch', clientX: rect.left + rect.width * 0.15, clientY: rect.top + 40 }));
        hipChartBox.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, button: 0, pointerId: 1, pointerType: 'touch', clientX: rect.left + rect.width * 0.5, clientY: rect.top + 40 }));
        hipChartBox.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1, pointerType: 'touch', clientX: rect.left + rect.width * 0.5, clientY: rect.top + 40 }));
      }
      results.scrubbingUpdatedReadout = Boolean(document.getElementById('dashHipLiveReadout')?.textContent.includes('03/11'));

      const hipAlertsBox = document.getElementById('dashAlertsHipertrofia');
      results.stagnationAlertShown = Boolean(hipAlertsBox && hipAlertsBox.textContent.includes('Estagna') && hipAlertsBox.textContent.includes('Arm curl'));
      results.hipAlertsCount = hipAlertsBox ? hipAlertsBox.children.length : 0;

      // Per-machine Drill-Down check
      setDashboardMachineFilter('Leg press');
      results.drilldownActive = Boolean(document.getElementById('dashHipCardTitle')?.textContent.includes('Leg press') && document.getElementById('dashHipMainVal')?.textContent.includes('85 kg'));
      results.drilldownAlertsCount = document.getElementById('dashAlertsHipertrofia')?.children.length || 0;
      setDashboardMachineFilter('');

      // Cardio Triple Lens (4x4 -> Zona 2 v@FC-alvo + Esteira/Rua -> VO2 & Z2)
      setDashboardCardioLens('z2');
      results.cardioZ2LensActive = Boolean(document.getElementById('dashCardioMainVal')?.textContent.includes('v@') && document.getElementById('dashChartCardio')?.innerHTML.includes('pl40GradZ2Ef'));
      results.cardioZ2SurfacePillsVisible = !document.getElementById('dashZ2SurfacePills')?.classList.contains('hidden');
      setDashboardZ2SurfaceFilter('esteira');
      results.cardioZ2EsteiraFiltered = Boolean(document.getElementById('dashCardioSubVal')?.textContent.includes('Esteira 1%'));
      setDashboardZ2SurfaceFilter('all');
      results.cardioZ2AlertsCount = document.getElementById('dashAlertsCardio')?.children.length || 0;
      setDashboardCardioLens('vo2');
      results.cardioVo2LensActive = Boolean(
        document.getElementById('dashCardioLens-vo2')?.getAttribute('aria-selected') === 'true'
        && document.getElementById('dashCardioCardTitle')?.textContent.includes('VO2')
        && document.getElementById('dashChartCardio')?.innerHTML.includes('<svg')
      );
      setDashboardCardioLens('4x4');

      // Bio Dual Lens (% -> kg + EWMA)
      setDashboardBioLens('kg');
      results.bioKgLensActive = Boolean(document.getElementById('dashBioMainVal')?.textContent.includes('kg') && document.getElementById('dashChartBio')?.innerHTML.includes('pl40GradBioEwma'));
      results.bioKgAlertsCount = document.getElementById('dashAlertsBio')?.children.length || 0;
      setDashboardBioLens('evo');
      setDashboardCardioLens('vo2');
      setDashboardHipLens('evo');

      setDashboardPeriod('6m', false);
      setDashboardPeriod('12m', false);
      results.dashOverflow = document.documentElement.scrollWidth <= window.innerWidth;

      // Tab 5: Exercicios CRUD + Biomechanical Tags + PR Badge + 1-Tap Chart Jump
      switchTab('exercicios', false);
      const legPrText = document.querySelector('[data-catalog-machine="Leg press"] [data-catalog-pr]')?.textContent || '';
      results.catalogShowsPR = legPrText.includes('85kg') && legPrText.includes('12');
      const inp = document.getElementById('newExerciseInput');
      inp.value = 'Supino articulado E2E';
      addCatalogExercise();
      results.catalogHasNew = MACHINE_CATALOG.includes('Supino articulado E2E');
      setMachineAxisTag('Supino articulado E2E', 'push_h');
      results.catalogAxisOverrideWorks = classifyMachineAxis('Supino articulado E2E') === 'push_h';
      const legIdx = MACHINE_CATALOG.indexOf('Leg press');
      openCatalogMachineChart(legIdx);
      results.catalogOneTapChart = appState.activeTab === 'dashboard' && Boolean(document.getElementById('dashHipCardTitle')?.textContent.includes('Leg press'));
      setDashboardMachineFilter('');

      // Tab 1: PR Glow OLED micro-celebration check (exceeding machine historical PR without forbidden labels)
      switchTab('hipertrofia', false);
      const legSetIdx = appState.sets.findIndex(s => s.machine === 'Leg press');
      if (legSetIdx >= 0) {
        appState.sets[legSetIdx].completed = false;
        appState.collapsedBisets[appState.sets[legSetIdx].biset] = false;
        appState.sets[legSetIdx].weight = 80;
        appState.sets[legSetIdx].reps = 10;
        renderBisets();
        adjustWeight(legSetIdx, 15);
        const prRow = document.getElementById('setRow-' + legSetIdx);
        const prBadge = document.getElementById('setPrBadge-' + legSetIdx);
        results.prGlowTriggered = Boolean(prRow && prRow.classList.contains('pr-glow-pulse') && prRow.classList.contains('pr-record-row') && prBadge && !prBadge.classList.contains('hidden'));
      }
      const bisetText = document.getElementById('bisetsContainer')?.textContent || '';
      results.noForbiddenCardLabels = !bisetText.includes('1RM:') && !bisetText.includes('Vol:') && !bisetText.includes('Volume Par:');

      // Smart Deload (Bell 2023 volume-based) banner when HRR60 drops <= 12 (Cole 1999 active recovery alert)
      dashboardData.hiitSessions.push({ dateISO: '2026-11-14', speedTiro: 11.5, speedDesc: 6.0, fcMedia: 149, fcFinal: 172, hrr60: 161, dropBpm: 11, protocolo: 'ativo' });
      const rdNow = updateMotorReadinessUI();
      results.sheetScoreValid = rdNow && typeof rdNow.score === 'number' && rdNow.score >= 0;
      results.deloadBannerShown = !document.getElementById('hypertrophyDeloadBanner')?.classList.contains('hidden');
      openReadinessBottomSheet();
      const sheetDeloadBox = document.getElementById('readinessSheetDeloadBox');
      results.sheetDeloadMultiTriggerShown = Boolean(sheetDeloadBox && !sheetDeloadBox.classList.contains('hidden') && (document.getElementById('readinessSheetDeloadTriggers')?.children.length || 0) >= 1);
      closeReadinessBottomSheet();
      appState.sets.forEach(s => { s.completed = false; });
      const beforeDeloadW = appState.sets[0]?.weight || 0;
      const beforeDeloadCount = appState.sets.length;
      const beforeDeloadTon = appState.sets.reduce((acc, s) => acc + ((Number(s.weight) || 0) * (Number(s.reps) || 0)), 0);
      applySmartDeloadSession();
      const afterDeloadTon = appState.sets.reduce((acc, s) => acc + ((Number(s.weight) || 0) * (Number(s.reps) || 0)), 0);
      const deloadOk = appState.sets.every(s => (Number(s.weight) || 0) % 5 === 0 && Number(s.rir) >= 3)
        && appState.sets[0].weight === beforeDeloadW
        && afterDeloadTon < beforeDeloadTon;
      const undoDeloadBtn = document.getElementById('toastActionBtn');
      if (undoDeloadBtn && !undoDeloadBtn.classList.contains('hidden')) undoDeloadBtn.click();
      results.deloadApplied5kg = deloadOk && appState.sets.length === beforeDeloadCount;

      // Cloud History v3 modal + RFC-4180 CSV v3 smoke
      openCloudHistoryModal('hiit4x4');
      const histDlg = document.getElementById('cloudHistoryModal');
      const histWasOpen = Boolean(histDlg && histDlg.open);
      const histRowsCount = document.querySelectorAll('#cloudHistoryList [data-hist-row]').length;
      const csvHiit = buildCsvForTableV3('hiit4x4', dashboardData, { withBom: false });
      closeCloudHistoryModal();
      results.historyModalOk = histWasOpen && Boolean(histDlg && !histDlg.open) && histRowsCount >= 1 && csvHiit.startsWith('id,Data,Sessao ID,');

      // Modal open + Remote Maintenance button + Local Profile save + JSON backup round-trip
      openSheetsConfigModal();
      const sheetsDlg = document.getElementById('sheetsConfigModal');
      const wasOpen = Boolean(sheetsDlg && sheetsDlg.open);
      results.hasRemoteFixBtn = Boolean(document.getElementById('btnFixSheetFormulas'));
      document.getElementById('profileHeightInput').value = '180';
      document.getElementById('profileRestingHrInput').value = '55';
      document.getElementById('profileMaxHrInput').value = '185';
      saveSheetsWebhookUrl();
      results.profileSavedHeight = appState.userProfile?.heightCm === 180;
      results.profileZ2Updated = Boolean(document.getElementById('z2KarvonenRangeText')?.textContent.includes('133 a 146'));
      openSheetsConfigModal();
      appState.sheetsApiToken = 'e2e-secret-token';
      const exportedBackup = buildConfigBackupPayload();
      results.backupNoToken = !JSON.stringify(exportedBackup).includes('e2e-secret-token');
      results.backupHasProfile = exportedBackup.userProfile?.heightCm === 180;
      results.backupHasAxisOverrides = exportedBackup.machineAxisOverrides?.['supino articulado e2e'] === 'push_h';
      const backupValidation = parseAndValidateConfigBackup(JSON.stringify({
        app: 'PulseLift40',
        catalog: ['Arm curl', 'Remada Restaurada E2E'],
        customBaseSets: [{ biset: 1, axis: 'Superior', machine: 'Remada Restaurada E2E', weight: 65, reps: 10 }],
        userProfile: { heightCm: 177, birthYear: 1986, restingHr: 58, maxHr: 185 },
        settings: { dashboardPeriod: '6m' }
      }));
      if (backupValidation.ok) applyConfigBackupObject(backupValidation.data);
      results.backupRestored = MACHINE_CATALOG.includes('Remada Restaurada E2E') && appState.customBaseSets[0]?.weight === 65 && appState.userProfile?.heightCm === 177;
      closeSheetsConfigModal();
      results.modalEsc = wasOpen && Boolean(sheetsDlg && !sheetsDlg.open);
      return results;
    })()`);

    assert.equal(flowCheck.sheetOpened, true, 'Clicking header motor pill must open Readiness Bottom Sheet dialog');
    assert.equal(flowCheck.sheetSystemsCount, 4, 'Readiness Bottom Sheet must render 4 physiological systems');
    assert.equal(flowCheck.sheetNoDataHonest, true, 'Readiness Bottom Sheet must show honest Sem dados on zero data');
    assert.equal(flowCheck.sheetScoreValid, true, 'Readiness Bottom Sheet must compute numeric 0-100 score when data exists');
    assert.equal(flowCheck.sheetDeloadMultiTriggerShown, true, 'Readiness Bottom Sheet must display active multi-trigger deload box and pills');
    assert.equal(flowCheck.sheetClosed, true, 'Readiness Bottom Sheet must close cleanly');
    assert.equal(flowCheck.emptyInitialForms, true, 'Fresh cardio/bio forms without history must start empty (6.4)');
    assert.equal(flowCheck.hiitVo2Shown, true, '4x4 card must render operational VO2 badge');
    assert.equal(flowCheck.z2RuaTagged, true, 'Zona 2 Rua pill must tag [Rua] in notes');
    assert.equal(flowCheck.z2EsteiraRestored, true, 'Zona 2 Esteira pill must clear [Rua] tag');
    assert.equal(flowCheck.z2V3PayloadCols, 14, 'Zona 2 v3 payload must export 14 columns');
    assert.equal(flowCheck.z2PayloadCols, 7, 'Zona 2 v2 legacy payload must export 7 columns');
    assert.equal(flowCheck.z2ThresholdBadgeShown, true, 'Zona 2 decision card must show Limiar badge when FC exceeds Z2 ceiling + 5 bpm');
    assert.equal(flowCheck.z2EfShown, true, 'Zona 2 decision card must display v@FC-alvo in km/h');
    assert.equal(flowCheck.z2DriftShown, true, 'Zona 2 decision card must display live real Drift % from half-HR inputs');
    assert.equal(flowCheck.z2Overflow, true, 'Zero overflow on Cardio/Zona 2');
    assert.ok(flowCheck.bioMuscleKg && flowCheck.bioMuscleKg.includes('kg'), 'Bio muscle kg rendered');
    assert.equal(flowCheck.bioFfmiShown, true, 'Bio summary strip must display FFMI');
    assert.equal(flowCheck.bioRecompRendered, true, 'Bio tab must render Natural Recomposition Semaphore + FFMI 40+ text');
    assert.equal(flowCheck.bioOverflow, true, 'Zero overflow on Impedancia');
    assert.equal(flowCheck.dashOverflow, true, 'Zero overflow on Dashboard');
    assert.equal(flowCheck.bentoScoreRendered, true, 'Bento Score Radial Ring must render');
    assert.equal(flowCheck.heatmapCellCount, 84, 'Bento Consistency Heatmap must render 84 days');
    assert.equal(flowCheck.radarPolygonRendered, true, 'Bento 6-Axis Biomechanical Radar must render');
    assert.equal(flowCheck.execStripRendered, true, 'Top Executive 3-pill summary strip must render');
    assert.equal(flowCheck.evoDefaultLensesRendered, true, 'All 3 Dashboard cards must open on Evolution lens with verdicts, human rings line, load details accordion and humanized Longevity 40+ pills');
    assert.equal(flowCheck.evoScrubberActive, true, 'Evolution default SVG charts must activate scrubber line, active dots with data-ratio-y, and tooltip on inspect');
    assert.equal(flowCheck.lensesPersistedInSnapshot, true, 'Selected Dashboard lenses must persist in localStorage snapshot');
    assert.equal(flowCheck.dashEvoOverflow, true, 'Zero horizontal overflow on Dashboard Evolution view');
    assert.equal(flowCheck.hipTooltipActive, true, 'Hipertrofia SVG tooltip must open with 11/11 and tonnage');
    assert.equal(flowCheck.cardioTooltipActive, true, 'Cardio SVG tooltip must open with 11,5 km/h');
    assert.equal(flowCheck.bioTooltipActive, true, 'Bio SVG tooltip must open with 10/11 and 30,1%');
    assert.equal(flowCheck.bioRotatedOn390, true, 'Bio X-axis labels must rotate on 390px with >6 points');
    assert.equal(flowCheck.hipLiveReadoutUpdated, true, 'Live Readout Header must update on chart selection');
    assert.equal(flowCheck.scrubbingUpdatedReadout, true, '1:1 Pointer scrubbing must update Live Readout Header');
    assert.equal(flowCheck.stagnationAlertShown, true, 'Stagnation alert for Arm curl must appear after 3 flat sessions');
    assert.ok(flowCheck.hipAlertsCount <= 2, `Hipertrofia must show at most 2 alerts, got ${flowCheck.hipAlertsCount}`);
    assert.equal(flowCheck.drilldownActive, true, 'Per-machine drill-down must switch Hipertrofia chart to Leg press');
    assert.ok(flowCheck.drilldownAlertsCount <= 2, 'Drill-down must show at most 2 alerts');
    assert.equal(flowCheck.cardioZ2LensActive, true, 'Cardio Dual Lens must toggle to Zona 2 EF spline');
    assert.equal(flowCheck.cardioZ2SurfacePillsVisible, true, 'Zona 2 surface filter pills must appear when outdoor run exists');
    assert.equal(flowCheck.cardioZ2EsteiraFiltered, true, 'Zona 2 Esteira 1% filter must isolate treadmill runs');
    assert.ok(flowCheck.cardioZ2AlertsCount <= 2, 'Cardio Zona 2 lens must show at most 2 alerts');
    assert.equal(flowCheck.cardioVo2LensActive, true, 'Cardio Triple Lens must toggle to VO2 & Z2 trend chart');
    assert.equal(flowCheck.bioKgLensActive, true, 'Bio Dual Lens must toggle to kg + EWMA spline');
    assert.ok(flowCheck.bioKgAlertsCount <= 2, 'Bio kg+EWMA lens must show at most 2 alerts');
    assert.equal(flowCheck.catalogShowsPR, true, 'Catalog must display historical PR badge for Leg press');
    assert.equal(flowCheck.catalogHasNew, true, 'Catalog CRUD added new exercise');
    assert.equal(flowCheck.catalogAxisOverrideWorks, true, 'Catalog editable axis tag must update classifyMachineAxis');
    assert.equal(flowCheck.catalogOneTapChart, true, 'Catalog 1-tap Chart button must jump to Dashboard drill-down');
    assert.equal(flowCheck.prGlowTriggered, true, 'Exceeding machine historical PR must trigger OLED PR Glow & badge');
    assert.equal(flowCheck.noForbiddenCardLabels, true, 'Exercise cards must never show forbidden 1RM:/Vol:/Volume Par: labels');
    assert.equal(flowCheck.deloadBannerShown, true, 'Smart Deload banner must appear when HRR60 <= 12');
    assert.equal(flowCheck.deloadApplied5kg, true, 'Smart Deload (Bell 2023) must preserve 5kg plate loads while cutting volume and setting RIR >= 3');
    assert.equal(flowCheck.historyModalOk, true, 'Cloud History v3 native dialog must open, list records, generate CSV v3 and close cleanly');
    assert.equal(flowCheck.hasRemoteFixBtn, true, 'Sheets Config Modal must include remote formula repair button');
    assert.equal(flowCheck.profileSavedHeight, true, 'Saving local profile must persist heightCm');
    assert.equal(flowCheck.profileZ2Updated, true, 'Saving local profile must recalculate Karvonen Z2 target');
    assert.equal(flowCheck.backupNoToken, true, 'Exported JSON backup must exclude API_TOKEN');
    assert.equal(flowCheck.backupHasProfile, true, 'Exported JSON backup must include userProfile');
    assert.equal(flowCheck.backupHasAxisOverrides, true, 'Exported JSON backup must include machineAxisOverrides');
    assert.equal(flowCheck.backupRestored, true, 'Restored JSON backup must update catalog, Base sets, and userProfile');
    assert.equal(flowCheck.modalEsc, true, 'Native modal opens and closes cleanly');
    console.log('[PASS] E2E Readiness Sheet, Local Profile, VO2/Z2 EF, Bio EWMA/FFMI, 5 tabs, Dashboard, CRUD & Backup');

    // 3B. Onda 7 E2E checks: 7.1 touch targets >= 44px across all 5 tabs, 7.2 6s Undo toast, 7.4 native <dialog> focus enter/Escape/return, 7.6 semantic ARIA, 7.7 per-tab scroll position
    const wave7Audit = await cdp.evalJS(`(() => {
      const collectSmallTargets = (contextLabel) => {
        const bad = [];
        const nodes = document.querySelectorAll('button, [role="button"]');
        nodes.forEach(el => {
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || el.offsetParent === null) return;
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return;
          if (r.width < 43.9 || r.height < 43.9) {
            bad.push({
              context: contextLabel,
              id: el.id || '',
              label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30),
              w: Number(r.width.toFixed(1)),
              h: Number(r.height.toFixed(1))
            });
          }
        });
        return bad;
      };

      const touchOffenders = [];
      const ariaChecks = {};

      // Tab 1
      switchTab('hipertrofia', false);
      touchOffenders.push(...collectSmallTargets('tab1-hipertrofia'));
      ariaChecks.navCurrentTab1 = document.querySelector('nav button[aria-current="page"]')?.id === 'tabBtn-hipertrofia';
      ariaChecks.presetSelected = document.querySelector('#view-hipertrofia [role="tablist"] [role="tab"][aria-selected="true"]')?.id || '';
      ariaChecks.ringsImg = document.getElementById('activityRingsSvg')?.getAttribute('role') === 'img'
        && Boolean(document.getElementById('activityRingsSvg')?.getAttribute('aria-label'));

      // 7.2 Undo Toast on exercise deletion in Tab 1
      const beforeLen = appState.sets.length;
      const targetIdx = Math.min(2, beforeLen - 1);
      const removedMachineName = appState.sets[targetIdx]?.machine;
      removeExerciseFromSet(targetIdx);
      const afterDeleteLen = appState.sets.length;
      const undoBtn = document.getElementById('toastActionBtn');
      const undoVisible = Boolean(undoBtn && !undoBtn.classList.contains('hidden') && undoBtn.textContent.trim() === 'Desfazer');
      if (undoBtn) undoBtn.click();
      const restoredLen = appState.sets.length;
      const restoredMachineName = appState.sets[targetIdx]?.machine;

      // Tab 2 (4x4 & Z2)
      switchTab('cardio', false);
      switchCardioMode('4x4', false);
      touchOffenders.push(...collectSmallTargets('tab2-4x4'));
      ariaChecks.navCurrentTab2 = document.querySelector('nav button[aria-current="page"]')?.id === 'tabBtn-cardio';
      ariaChecks.cardioTab4x4 = document.getElementById('cardioBtn-4x4')?.getAttribute('aria-selected') === 'true';
      switchCardioMode('z2', false);
      touchOffenders.push(...collectSmallTargets('tab2-z2'));
      ariaChecks.cardioTabZ2 = document.getElementById('cardioBtn-z2')?.getAttribute('aria-selected') === 'true';

      // Tab 3
      switchTab('impedancia', false);
      touchOffenders.push(...collectSmallTargets('tab3-bio'));

      // Tab 4 (Dashboard + SVG role="img" check)
      switchTab('dashboard', false);
      touchOffenders.push(...collectSmallTargets('tab4-dashboard'));
      const dashSvgs = [...document.querySelectorAll('#view-dashboard svg:not([data-lucide])')];
      ariaChecks.dashSvgCount = dashSvgs.length;
      ariaChecks.allDashSvgsLabeled = dashSvgs.length >= 4 && dashSvgs.every(s => s.getAttribute('role') === 'img' && Boolean(s.getAttribute('aria-label')));
      ariaChecks.liveReadouts = ['dashHipLiveReadout', 'dashCardioLiveReadout', 'dashBioLiveReadout'].every(id => document.getElementById(id)?.getAttribute('aria-live') === 'polite');

      // Tab 5 (Catalog + 7.2 Undo Toast on catalog delete)
      switchTab('exercicios', false);
      touchOffenders.push(...collectSmallTargets('tab5-exercicios'));
      const catBefore = MACHINE_CATALOG.length;
      const catFirst = MACHINE_CATALOG[0];
      removeCatalogExercise(0);
      const catAfterDelete = MACHINE_CATALOG.length;
      const catUndoBtn = document.getElementById('toastActionBtn');
      if (catUndoBtn) catUndoBtn.click();
      const catRestored = MACHINE_CATALOG.length === catBefore && MACHINE_CATALOG[0] === catFirst;

      // 7.7 Scroll position saved per tab
      switchTab('hipertrofia', true);
      window.scrollTo(0, 320);
      const scrolledTab1 = window.scrollY;
      switchTab('cardio', true);
      const scrollOnTab2 = window.scrollY;
      switchTab('hipertrofia', true);
      const restoredTab1Scroll = window.scrollY;
      window.scrollTo(0, 0);

      return {
        touchOffenders,
        ariaChecks,
        undoRow: {
          ok: afterDeleteLen === beforeLen - 1 && undoVisible && restoredLen === beforeLen && restoredMachineName === removedMachineName
        },
        undoCatalog: { ok: catAfterDelete === catBefore - 1 && catRestored },
        scrollMemory: { scrolledTab1, scrollOnTab2, restoredTab1Scroll }
      };
    })()`);

    assert.deepEqual(wave7Audit.touchOffenders, [], `7.1 Touch targets < 44x44px found: ${JSON.stringify(wave7Audit.touchOffenders)}`);
    assert.equal(wave7Audit.undoRow.ok, true, '7.2 Deleting exercise row and clicking Desfazer must restore exact row');
    assert.equal(wave7Audit.undoCatalog.ok, true, '7.2 Deleting catalog item and clicking Desfazer must restore item');
    assert.equal(wave7Audit.ariaChecks.navCurrentTab1, true, '7.6 Active nav tab must expose aria-current="page"');
    assert.equal(wave7Audit.ariaChecks.navCurrentTab2, true, '7.6 Switching tabs must move aria-current="page"');
    assert.ok(Boolean(wave7Audit.ariaChecks.presetSelected), '7.6 Preset tablist must mark active tab aria-selected="true"');
    assert.equal(wave7Audit.ariaChecks.cardioTab4x4, true, '7.6 Cardio 4x4 tab must set aria-selected="true"');
    assert.equal(wave7Audit.ariaChecks.cardioTabZ2, true, '7.6 Cardio Z2 tab must set aria-selected="true"');
    assert.equal(wave7Audit.ariaChecks.ringsImg, true, '7.6 Activity rings SVG must have role="img" + aria-label');
    assert.equal(wave7Audit.ariaChecks.allDashSvgsLabeled, true, `7.6 All dashboard SVG charts must have role="img" + aria-label (found ${wave7Audit.ariaChecks.dashSvgCount})`);
    assert.equal(wave7Audit.ariaChecks.liveReadouts, true, '7.6 Chart live readouts must declare aria-live="polite"');
    assert.ok(wave7Audit.scrollMemory.scrolledTab1 >= 250, `Expected Tab 1 to scroll >= 250px, got ${wave7Audit.scrollMemory.scrolledTab1}`);
    assert.equal(wave7Audit.scrollMemory.scrollOnTab2, 0, 'New tab without prior scroll should start at 0');
    assert.ok(wave7Audit.scrollMemory.restoredTab1Scroll >= 240, `7.7 Returning to Tab 1 must restore scroll position, got ${wave7Audit.scrollMemory.restoredTab1Scroll}`);

    // 7.4 Native <dialog> focus enter, real CDP Escape dismissal, and focus return to invoker
    const dlgOpenState = await cdp.evalJS(`(() => {
      const trigger = document.getElementById('sheetsStatusBtn');
      if (!trigger) return null;
      trigger.focus();
      trigger.click();
      const dlg = document.getElementById('sheetsConfigModal');
      return {
        isNativeDialog: dlg?.tagName === 'DIALOG',
        isOpen: Boolean(dlg && dlg.open),
        focusInside: Boolean(dlg && dlg.contains(document.activeElement)),
        activeId: document.activeElement?.id || ''
      };
    })()`);
    assert.equal(dlgOpenState.isNativeDialog, true, '7.4 sheetsConfigModal must be native <dialog>');
    assert.equal(dlgOpenState.isOpen, true, '7.4 sheetsConfigModal must open via showModal()');
    assert.equal(dlgOpenState.focusInside, true, `7.4 Focus must enter native <dialog>, got activeElement=${dlgOpenState.activeId}`);
    await dispatchCdpEscape(cdp);
    await waitForCondition(cdp, `!document.getElementById('sheetsConfigModal')?.open`);
    const dlgAfterEsc = await cdp.evalJS(`({
      isOpen: Boolean(document.getElementById('sheetsConfigModal')?.open),
      activeId: document.activeElement?.id || ''
    })`);
    assert.equal(dlgAfterEsc.isOpen, false, '7.4 Pressing real Escape must close native <dialog>');
    assert.equal(dlgAfterEsc.activeId, 'sheetsStatusBtn', `7.4 Focus must return to trigger button on dialog close, got ${dlgAfterEsc.activeId}`);
    console.log('[PASS] E2E Onda 7 (7.1 44x44px all tabs, 7.2 6s Desfazer, 7.4 native <dialog> focus+Esc+return, 7.6 ARIA/SVG, 7.7 scroll memory)');

    // 3C. Onda 8 E2E checks: RIR chips (0-4 empty default), sRPE finish modal (44px targets), Dual-Read v2/v3 fixtures, Weekly Volume & Foster sRPE cards
    const wave8Audit = await cdp.evalJS(`(() => {
      switchTab('hipertrofia', false);
      const rir0Before = appState.sets[0]?.rir;
      const rirBtn2 = document.getElementById('rirBtn-0-2');
      const rirRect = rirBtn2 ? rirBtn2.getBoundingClientRect() : { width: 0, height: 0 };
      if (rirBtn2) rirBtn2.click();
      const rirAfterSelect = appState.sets[0]?.rir;
      const rirPressedTrue = rirBtn2?.getAttribute('aria-pressed') === 'true';
      if (rirBtn2) rirBtn2.click();
      const rirAfterToggleOff = appState.sets[0]?.rir;

      // Mark first set complete and open Session Finish Modal (humanized 1-tap feeling + collapsible 0-10 + duration)
      appState.sets[0].completed = true;
      appState.sets[1].completed = true;
      openSessionFinishModal('hipertrofia');
      const finDlg = document.getElementById('sessionFinishModal');
      const finOpen = Boolean(finDlg && finDlg.open);
      const durInp = document.getElementById('finishDurationInput');
      if (durInp) { durInp.value = '45'; updateFinishModalLoadPreview(); }
      const feel8 = document.getElementById('finishFeelBtn-8');
      const feelRect = feel8 ? feel8.getBoundingClientRect() : { width: 0, height: 0 };
      if (feel8) feel8.click();
      const feelPreview = document.getElementById('finishSrpeLoadPreview')?.textContent || '';
      const exactDetails = document.getElementById('finishSrpeExactDetails');
      if (exactDetails) exactDetails.open = true;
      const srpe7 = document.getElementById('finishSrpeBtn-7');
      const srpeRect = srpe7 ? srpe7.getBoundingClientRect() : { width: 0, height: 0 };
      if (srpe7) srpe7.click();
      const loadPreview = document.getElementById('finishSrpeLoadPreview')?.textContent || '';
      closeSessionFinishModal();

      // Dual-read v2 then v3 fixtures
      const v2Res = applyCloudSyncPayload({
        schemaVersion: '2.1.0',
        allHypertrophy: [{ dateISO: '2026-12-20', date: '20/12/2026', sets: [{ machine: 'Leg press', weight: 80, reps: 10 }] }],
        allHiit: [{ dateISO: '2026-12-20', speedTiro: 11.5, fcFinal: 164, hrr60: 134 }],
        allZ2: [{ dateISO: '2026-12-20', dist: 5, speed: 10.2, fc: 138 }],
        allBio: [{ date: '2026-12-20', weight: 76.5 }]
      });
      const v3Res = applyCloudSyncPayload({
        schemaVersion: '3.0.0',
        allHypertrophy: [{ dateISO: '2026-12-26', date: '26/12/2026', sets: [{ id: 'e2e-1', machine: 'Leg press', weight: 85, reps: 10, rir: 2 }] }],
        allSessions: [{ id: 'e2e-s1', dateISO: '2026-12-26', type: 'forca', durationMin: 45, srpe: 7, load: 315 }],
        allHiit: [{ id: 'e2e-h1', dateISO: '2026-12-25', speedTiro: 12.0, fcFinal: 165, hrr60: 134 }],
        allZ2: [{ id: 'e2e-z1', dateISO: '2026-12-24', dist: 5, speed: 10.5, fc: 139, fcFirstHalf: 136, fcSecondHalf: 141, driftPct: 3.7 }],
        allBio: [{ id: 'e2e-b1', date: '2026-12-26', weight: 76.2 }]
      });
      switchTab('dashboard', false);
      renderDashboard();
      const volText = document.getElementById('dashWeeklyMuscleVolume')?.textContent || '';
      const srpeText = document.getElementById('dashSessionRpeLoad')?.textContent || '';
      const overflowDashV3 = document.documentElement.scrollWidth <= window.innerWidth;

      return {
        rirDefaultEmpty: rir0Before === null || rir0Before === undefined,
        rirChip44: rirRect.width >= 43.9 && rirRect.height >= 43.9,
        rirToggleCycle: rirAfterSelect === 2 && rirPressedTrue && rirAfterToggleOff === null,
        finishModalWorks: finOpen && feelRect.width >= 43.9 && feelRect.height >= 43.9 && feelPreview.includes('360') && srpeRect.width >= 43.9 && srpeRect.height >= 43.9 && loadPreview.includes('315'),
        dualReadOk: v2Res.isV3 === false && v3Res.isV3 === true,
        dashVolumeCardOk: volText.includes('Volume Semanal') && volText.includes('10–20'),
        dashSrpeCardOk: srpeText.includes('Carga sRPE') && srpeText.includes('315 UA'),
        overflowDashV3
      };
    })()`);
    assert.equal(wave8Audit.rirDefaultEmpty, true, '8.5 RIR must default to empty');
    assert.equal(wave8Audit.rirChip44, true, '8.5 RIR chips must be >= 44x44px');
    assert.equal(wave8Audit.rirToggleCycle, true, '8.5 RIR chips must toggle on and off cleanly');
    assert.equal(wave8Audit.finishModalWorks, true, '8.5 Session Finish modal must open with >=44px sRPE chips and live load preview');
    assert.equal(wave8Audit.dualReadOk, true, '8.4 Client must parse both v2 and v3 sync fixtures');
    assert.equal(wave8Audit.dashVolumeCardOk, true, '8.6 Dashboard must render Weekly Muscle Volume card');
    assert.equal(wave8Audit.dashSrpeCardOk, true, '8.7 Dashboard must render Foster sRPE Load card');
    assert.equal(wave8Audit.overflowDashV3, true, '8.x Dashboard must have zero horizontal overflow on 390px');
    console.log('[PASS] E2E Onda 8 (8.4 dual-read v2/v3, 8.5 RIR chips + sRPE modal >=44px, 8.6 volume, 8.7 Foster sRPE)');

    // 3F. Onda 9 E2E: Mocked Web Bluetooth 0x180D/0x2A37 live HR session, HRR60 ("Medindo..." no countdown/audio), auto-fill, Weekly Rings, FRIEND 2022 & Morning Readiness
    const wave9Audit = await cdp.evalJS(`(async () => {
      // Mock navigator.bluetooth with Heart Rate Service (0x180D / 0x2A37)
      let notifyHandler = null;
      const mockChar = {
        addEventListener: (evt, fn) => { if (evt === 'characteristicvaluechanged') notifyHandler = fn; },
        removeEventListener: () => {},
        startNotifications: async () => {},
        stopNotifications: async () => {}
      };
      const mockDevice = {
        name: 'Polar H10 E2E',
        addEventListener: () => {},
        removeEventListener: () => {},
        gatt: {
          connected: true,
          connect: async () => ({
            getPrimaryService: async () => ({
              getCharacteristic: async () => mockChar
            })
          }),
          disconnect: () => {}
        }
      };
      Object.defineProperty(navigator, 'bluetooth', {
        configurable: true,
        value: { requestDevice: async () => mockDevice }
      });

      switchTab('cardio', false);
      switchCardioMode('4x4', false);
      renderLiveHrPanel();

      const btnConnect = document.getElementById('btnBleConnect');
      const connectRect = btnConnect ? btnConnect.getBoundingClientRect() : { width: 0, height: 0 };
      if (btnConnect) btnConnect.click();
      await new Promise(r => setTimeout(r, 40));

      const emitHr = (bpm, rrRaw) => {
        if (!notifyHandler) return;
        const buf = new ArrayBuffer(rrRaw ? 4 : 2);
        const dv = new DataView(buf);
        dv.setUint8(0, rrRaw ? 0x10 : 0x00);
        dv.setUint8(1, bpm);
        if (rrRaw) dv.setUint16(2, rrRaw, true);
        notifyHandler({ target: { value: dv } });
      };

      // Emit effort samples & mark interval
      emitHr(165, 380);
      document.getElementById('btnBleNextInterval')?.click();
      emitHr(174, 360);
      const bpmShown = document.getElementById('liveHrBpmValue')?.textContent || '';
      const pctShown = document.getElementById('liveHrPctMax')?.textContent || '';

      // Trigger Fim do esforco -> passive HRR60 capture ("Medindo..." with ZERO countdown digits)
      document.getElementById('btnBleEffortEnd')?.click();
      const measuringText = document.getElementById('liveHrr60Status')?.textContent || '';

      // Inject t0+60s sample directly into liveHrState and finalize capture
      liveHrState.samples.push({ ts: liveHrState.effortEndTs + 60000, bpm: 141 });
      const hrrDone = finalizeAutoHrr60Capture();

      // Fill speed and auto-fill BLE aggregates into editable 4x4 form
      const speedEl = document.getElementById('hiitSpeedTiro');
      if (speedEl) speedEl.value = '12.0';
      await finishLiveBleSessionAndAutoFill();

      const autoFcFinal = document.getElementById('hiitFcFinal')?.value || '';
      const autoHrr60 = document.getElementById('hiitHrr60')?.value || '';
      const vo2BadgeText = document.getElementById('hiitVo2Badge')?.textContent || '';
      const payload4x4 = buildPayloadForTarget('4x4', { schemaVersion: '3.0.0' });
      const overflowCardioBle = document.documentElement.scrollWidth <= window.innerWidth;

      // Check Weekly Rings on Dashboard & optional Morning Readiness modal
      switchTab('dashboard', false);
      renderDashboard();
      const ringsText = document.getElementById('dashWeeklyRingsSection')?.textContent || '';
      const ringsSvgExists = Boolean(document.querySelector('#dashWeeklyRingsSection svg[role="img"]'));
      openMorningReadinessModal();
      const morningOpen = Boolean(document.getElementById('morningReadinessModal')?.open);
      closeMorningReadinessModal();
      const overflowDash9 = document.documentElement.scrollWidth <= window.innerWidth;

      return {
        connectBtn44: connectRect.width >= 43.9 && connectRect.height >= 43.9,
        bpmLiveOk: bpmShown.trim() === '174' && pctShown.includes('% FCmáx'),
        measuringNeutralNoCountdown: measuringText.includes('Medindo') && !/\b[0-5]?\d\s*s\b/.test(measuringText),
        hrrDropOk: Boolean(hrrDone && hrrDone.available && hrrDone.dropBpm === 33),
        autoFillEditableOk: autoFcFinal === '174' && autoHrr60 === '141',
        payloadSourceBle: payload4x4.rows?.hiit4x4?.[0]?.[13] === 'ble' && payload4x4.rows?.hiit4x4?.[0]?.[9] === 'ble',
        friendPercentileShown: vo2BadgeText.includes('FRIEND'),
        weeklyRingsOk: ringsText.includes('Anéis Semanais') && ringsSvgExists,
        morningModalOk: morningOpen,
        zeroOverflow: overflowCardioBle && overflowDash9
      };
    })()`);
    assert.equal(wave9Audit.connectBtn44, true, '9.3 Connect BLE HR button must be >= 44x44px');
    assert.equal(wave9Audit.bpmLiveOk, true, '9.3 Live BLE panel must display live BPM and %FCmax');
    assert.equal(wave9Audit.measuringNeutralNoCountdown, true, '9.3 HRR60 capture must show neutral "Medindo..." without countdown');
    assert.equal(wave9Audit.hrrDropOk, true, '9.2/9.3 Auto HRR60 must compute dropBpm = 33 bpm (174 - 141)');
    assert.equal(wave9Audit.autoFillEditableOk, true, '9.5 Auto-fill must populate editable 4x4 inputs');
    assert.equal(wave9Audit.payloadSourceBle, true, '9.5 Schema v3 payload must record Fonte FC = ble and HRR60 fonte = ble');
    assert.equal(wave9Audit.friendPercentileShown, true, '9.7 Cardio 4x4 must display FRIEND 2022 percentile badge');
    assert.equal(wave9Audit.weeklyRingsOk, true, '9.6 Dashboard must render Weekly Activity Rings SVG');
    assert.equal(wave9Audit.morningModalOk, true, '9.8 Optional Morning Readiness modal must open cleanly');
    assert.equal(wave9Audit.zeroOverflow, true, '9.x Live BLE and Dashboard must have zero horizontal overflow on 390px');
    console.log('[PASS] E2E Onda 9 (9.1-9.8 mocked BLE HR, HRR60 Medindo... sem countdown, auto-fill ble, Weekly Rings, FRIEND 2022, Prontidao)');

    // 3.9 Wave 12: Grouped hypertrophy session delete + 6s Undo inside #cloudHistoryModal
    const wave12Audit = await cdp.evalJS(`(() => {
      dashboardData.hypertrophySessions = [
        {
          dateISO: '2026-12-27',
          date: '27/12/2026',
          sessionId: 'e2e-sess-1',
          tonnage: 2200,
          sets: [
            { id: 'e2e-set-1', dateISO: '2026-12-27', sessionId: 'e2e-sess-1', order: 'Serie 1', machine: 'Leg press', weight: 100, reps: 10, rir: 2 },
            { id: 'e2e-set-2', dateISO: '2026-12-27', sessionId: 'e2e-sess-1', order: 'Serie 2', machine: 'Supino', weight: 60, reps: 20, rir: 2 }
          ]
        }
      ];
      dashboardData.sessions = [
        { id: 'e2e-sess-1', dateISO: '2026-12-27', type: 'hipertrofia', durationMin: 45, srpe: 7, load: 315, notes: '' }
      ];
      openCloudHistoryModal('hipertrofia');
      const secEl = document.querySelector('[data-hist-session="sid:e2e-sess-1"]');
      const delBtn = secEl ? secEl.querySelector('button[data-act="requestDeleteHistorySession"]') : null;
      const btnRect = delBtn ? delBtn.getBoundingClientRect() : { height: 0 };
      const hadSection = Boolean(secEl && delBtn);
      if (delBtn) delBtn.click();
      const afterDeleteSections = document.querySelectorAll('[data-hist-session="sid:e2e-sess-1"]').length;
      const afterDeleteSessions = (dashboardData.sessions || []).length;
      const undoVisible = !document.getElementById('cloudHistoryUndoBar')?.classList.contains('hidden');
      document.getElementById('cloudHistoryUndoBtn')?.click();
      const afterUndoSections = document.querySelectorAll('[data-hist-session="sid:e2e-sess-1"]').length;
      const afterUndoSets = (dashboardData.hypertrophySessions[0]?.sets || []).length;
      const afterUndoLinked = (dashboardData.sessions || []).length;
      closeCloudHistoryModal();
      return {
        hadSection,
        btnHeight44: btnRect.height >= 43.9,
        removedBoth: afterDeleteSections === 0 && afterDeleteSessions === 0,
        undoVisible,
        restoredAll: afterUndoSections === 1 && afterUndoSets === 2 && afterUndoLinked === 1
      };
    })()`);
    assert.equal(wave12Audit.hadSection, true, '12.2 History modal must group hypertrophy sets by sessionId');
    assert.equal(wave12Audit.btnHeight44, true, '12.2 Excluir sessao button must be >= 44px tall');
    assert.equal(wave12Audit.removedBoth, true, '12.2 Clicking Excluir sessao must remove session sets and linked Sessoes row');
    assert.equal(wave12Audit.undoVisible, true, '12.2 Session deletion must display 6s Undo bar');
    assert.equal(wave12Audit.restoredAll, true, '12.2 Clicking Desfazer must restore all session sets and linked Sessoes row');
    console.log('[PASS] E2E Onda 12 (Grouped hypertrophy session delete by sessionId + 6s Undo in #cloudHistoryModal)');

    // 3g. Onda 3 Audit: Longevity 40+ Benchmarks card, Core/Calves Radar chips & 1-tap + Core & Panturrilha
    const onda3Audit = await cdp.evalJS(`(() => {
      switchTab('hipertrofia', false);
      const beforeSets = appState.sets.length;
      const coreBtn = document.getElementById('btnAddCoreCalves');
      const btnH = coreBtn ? coreBtn.getBoundingClientRect().height : 0;
      coreBtn?.click();
      const addedTwo = appState.sets.length === beforeSets + 2;
      const lastTwo = appState.sets.slice(-2);
      const hasCalfAndCore = lastTwo.some(s => s.machine === 'Calf raise') && lastTwo.some(s => s.machine === 'Abdominal crunch');
      const weightsMultipleOf5 = lastTwo.every(s => Number(s.weight) % 5 === 0 && Number(s.reps) >= 8 && Number(s.reps) <= 12);

      switchTab('dashboard', false);
      const benchText = document.getElementById('dashLongevityBenchmarks')?.textContent || '';
      const hasLongevityTitle = benchText.includes('Benchmarks de Longevidade 40+');
      const hasPolicyNote = benchText.includes('pico pessoal');
      const hasRadarCoreChip = Boolean(document.querySelector('[data-radar-core-chip]'));
      const hasRadarCalvesChip = Boolean(document.querySelector('[data-radar-calves-chip]'));
      const mobileOverflow = document.documentElement.scrollWidth <= window.innerWidth;
      return { btnH44: btnH >= 43.9, addedTwo, hasCalfAndCore, weightsMultipleOf5, hasLongevityTitle, hasPolicyNote, hasRadarCoreChip, hasRadarCalvesChip, mobileOverflow };
    })()`);
    assert.equal(onda3Audit.btnH44, true, 'Onda 3: #btnAddCoreCalves must be >= 44px tall');
    assert.equal(onda3Audit.addedTwo, true, 'Onda 3: + Core & Panturrilha must append 1 bi-set (2 exercises)');
    assert.equal(onda3Audit.hasCalfAndCore, true, 'Onda 3: appended bi-set must contain Calf raise + Abdominal crunch');
    assert.equal(onda3Audit.weightsMultipleOf5, true, 'Onda 3: appended Core/Calves sets must respect 5 kg plates and 8-12 reps');
    assert.equal(onda3Audit.hasLongevityTitle, true, 'Onda 3: #dashLongevityBenchmarks must render title');
    assert.equal(onda3Audit.hasPolicyNote, true, 'Onda 3: #dashLongevityBenchmarks must explicitly separate machine personal peak from x BW');
    assert.equal(onda3Audit.hasRadarCoreChip, true, 'Onda 3: Radar must render Core status chip');
    assert.equal(onda3Audit.hasRadarCalvesChip, true, 'Onda 3: Radar must render Calves status chip');
    assert.equal(onda3Audit.mobileOverflow, true, 'Onda 3: Dashboard mobile 390x844 must have zero horizontal overflow');
    console.log('[PASS] E2E Onda 3 (Longevity 40+ Benchmarks card, Core/Calves Radar chips & 1-tap + Core & Panturrilha)');

    // 4. Desktop viewport 1280x800 check
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false
    });
    await new Promise(r => setTimeout(r, 300));
    const deskCheck = await cdp.evalJS(`(() => {
      switchTab('dashboard', false);
      const bentoCols = getComputedStyle(document.getElementById('dashBentoCockpit')).gridTemplateColumns.split(' ').length;
      const dashDeskOverflow = document.documentElement.scrollWidth <= window.innerWidth;
      switchTab('hipertrofia', false);
      const desktopMetricsGrid = document.getElementById('metricTonnageProjected')?.closest('.md\\\\:grid');
      const mobileSummaryCol = document.getElementById('mobileBisetsText')?.closest('.md\\\\:hidden');
      return {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        headerPos: getComputedStyle(document.querySelector('header')).position,
        desktopGridDisplay: desktopMetricsGrid ? getComputedStyle(desktopMetricsGrid).display : '',
        mobileColDisplay: mobileSummaryCol ? getComputedStyle(mobileSummaryCol).display : '',
        bentoCols,
        dashDeskOverflow
      };
    })()`);
    assert.ok(deskCheck.scrollW <= deskCheck.innerW, `Desktop overflow: ${deskCheck.scrollW} > ${deskCheck.innerW}`);
    assert.equal(deskCheck.dashDeskOverflow, true, 'Desktop Dashboard must have zero horizontal overflow');
    assert.equal(deskCheck.bentoCols, 12, `Desktop Bento Cockpit must use 12-col grid, got ${deskCheck.bentoCols}`);
    assert.ok(deskCheck.headerPos === 'relative' || deskCheck.headerPos === 'static');
    assert.equal(deskCheck.desktopGridDisplay, 'grid', `Desktop md:grid metrics panel must be visible, got ${deskCheck.desktopGridDisplay}`);
    assert.equal(deskCheck.mobileColDisplay, 'none', `Mobile md:hidden panel must be hidden on desktop, got ${deskCheck.mobileColDisplay}`);
    console.log('[PASS] E2E Desktop 1280x800 layout, responsive breakpoints & static header verified');

    // 5. Zero external CDN/network requests, zero runtime exceptions & zero console errors (including CSP violations)
    assert.deepEqual(cdp.externalRequests, [], `Zero-CDN E2E violation - external requests detected: ${JSON.stringify(cdp.externalRequests)}`);
    assert.deepEqual(cdp.exceptions, [], `Uncaught JS exceptions: ${JSON.stringify(cdp.exceptions)}`);
    assert.deepEqual(cdp.consoleErrors, [], `Console error messages: ${JSON.stringify(cdp.consoleErrors)}`);
    console.log('[PASS] E2E Zero external requests (100% offline Zero-CDN), zero uncaught JS exceptions, zero console.error');

    // 6. CSP enforcement probe: external fetch outside connect-src whitelist must be blocked
    const cspProbe = await cdp.evalJS(`(async () => {
      let violationDirective = '';
      const onViolation = (e) => { violationDirective = e.violatedDirective || e.effectiveDirective || 'csp'; };
      document.addEventListener('securitypolicyviolation', onViolation, { once: true });
      let fetchFailed = false;
      try {
        await fetch('https://example.com/csp-probe');
      } catch (e) {
        fetchFailed = true;
      }
      await new Promise(r => setTimeout(r, 80));
      document.removeEventListener('securitypolicyviolation', onViolation);
      return { fetchFailed, violationDirective };
    })()`);
    assert.equal(cspProbe.fetchFailed, true, 'CSP must block fetch to unauthorized external domain');
    assert.ok(cspProbe.violationDirective.includes('connect-src'), `Expected CSP connect-src violation, got: ${cspProbe.violationDirective}`);
    console.log('[PASS] E2E CSP meta enforced (0 app violations; unauthorized external fetch blocked by connect-src)');
  } finally {
    if (cdp) cdp.close();
    try { chrome.kill(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }
}

run().catch((err) => {
  console.error('[FAIL] E2E:', err.message);
  process.exit(1);
});
