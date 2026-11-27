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
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];

function findBrowserBinary() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No Chrome/Edge binary found for E2E test.');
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
    '.svg': 'image/svg+xml'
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
  }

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
        }
      });
    });
  }

  send(method, params = {}) {
    return new Promise((res, rej) => {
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
    try { this.ws.close(); } catch (e) {}
  }
}

async function run() {
  const browserPath = findBrowserBinary();
  const httpPort = await getFreePort();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl40-e2e-'));

  const server = await startStaticServer(httpPort);
  let chromeStderr = '';
  const chrome = spawn(browserPath, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-address=127.0.0.1',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  chrome.stderr.on('data', (chunk) => { chromeStderr += String(chunk); });

  let cdp = null;
  try {
    let targets;
    try {
      targets = await waitForJson(`http://127.0.0.1:${cdpPort}/json/list`, 12000);
    } catch (waitErr) {
      throw new Error(`${waitErr.message} | browser stderr: ${chromeStderr.slice(0, 400)}`);
    }
    const pageTarget = targets.find(t => t.type === 'page') || targets[0];
    assert.ok(pageTarget && pageTarget.webSocketDebuggerUrl, 'No CDP page target found');

    cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    // 1. Mobile viewport 390x844
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 3,
      mobile: true
    });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/` });
    await new Promise(r => setTimeout(r, 1500));

    // Check static header, zero overflow, initial render
    const mobileInit = await cdp.evalJS(`(() => {
      const header = document.querySelector('header');
      const headerPos = header ? getComputedStyle(header).position : '';
      const w0 = Number(document.getElementById('weightInput-0')?.value || 0);
      return {
        title: document.title,
        headerPos,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        w0,
        setsRendered: document.querySelectorAll('#bisetsContainer > div').length
      };
    })()`);

    assert.ok(mobileInit.headerPos === 'relative' || mobileInit.headerPos === 'static', `Header must not be sticky/fixed, got ${mobileInit.headerPos}`);
    assert.ok(mobileInit.scrollW <= mobileInit.innerW, `Mobile horizontal overflow: ${mobileInit.scrollW} > ${mobileInit.innerW}`);
    assert.ok(mobileInit.setsRendered >= 7, `Expected >= 7 sets rendered, got ${mobileInit.setsRendered}`);
    console.log(`[PASS] E2E Mobile 390x844 render (${mobileInit.setsRendered} sets, header=${mobileInit.headerPos}, overflow=0)`);

    // 2. Stepper +5 kg + Set 1 completion (auto-collapse) + reload persistence
    const afterStep = await cdp.evalJS(`(() => {
      adjustWeight(0, 5);
      toggleBisetCompleted(1);
      syncState(true);
      return {
        w0: Number(document.getElementById('weightInput-0')?.value || appState.sets[0].weight),
        ringPct: document.getElementById('ringCenterPct')?.textContent,
        collapsed1: Boolean(appState.collapsedBisets[1]),
        hasHash: window.location.hash.startsWith('#pl40=')
      };
    })()`);

    assert.equal(afterStep.w0, mobileInit.w0 + 5, 'Weight stepper must increment by +5 kg');
    assert.equal(afterStep.collapsed1, true, 'Completing Set 1 must auto-collapse it');
    assert.ok(afterStep.ringPct !== '0%', 'SVG ring percentage must advance after completing Set 1');
    assert.equal(afterStep.hasHash, true, 'Deep sync must write #pl40= URL hash');
    console.log(`[PASS] E2E Stepper +5kg, auto-collapse, ring (${afterStep.ringPct}), and #pl40 hash`);

    // Reload page and verify state survived across reload!
    await cdp.send('Page.reload', { ignoreCache: false });
    await new Promise(r => setTimeout(r, 1200));
    const afterReload = await cdp.evalJS(`({
      w0: appState.sets[0]?.weight,
      completed0: appState.sets[0]?.completed,
      collapsed1: Boolean(appState.collapsedBisets[1])
    })`);
    assert.equal(afterReload.w0, mobileInit.w0 + 5, 'Weight +5kg must survive page reload');
    assert.equal(afterReload.completed0, true, 'Completed Set 1 must survive page reload');
    assert.equal(afterReload.collapsed1, true, 'Collapsed state must survive page reload');
    console.log('[PASS] E2E Persistence survived full page reload');

    // 3. Navigate all 5 tabs + Zona 2 7-col payload + Bio + Dashboard + Catalog + Modal Escape
    const flowCheck = await cdp.evalJS(`(() => {
      const results = {};
      // Tab 2: Cardio -> Zona 2
      switchTab('cardio', false);
      switchCardioMode('z2', false);
      updateZ2Analysis();
      results.z2PayloadCols = buildPayloadForTarget('z2').rows[0].length;
      results.z2Overflow = document.documentElement.scrollWidth <= window.innerWidth;

      // Tab 3: Impedancia
      switchTab('impedancia', false);
      updateBioAnalysis();
      results.bioMuscleKg = document.getElementById('bioCalcMuscleKg')?.textContent;
      results.bioOverflow = document.documentElement.scrollWidth <= window.innerWidth;

      // Tab 4: Dashboard (30d, 6m, 12m)
      switchTab('dashboard', false);
      setDashboardPeriod('30d', false);
      setDashboardPeriod('6m', false);
      setDashboardPeriod('12m', false);
      results.dashOverflow = document.documentElement.scrollWidth <= window.innerWidth;

      // Tab 5: Exercicios CRUD
      switchTab('exercicios', false);
      const inp = document.getElementById('newExerciseInput');
      inp.value = 'Supino articulado E2E';
      addCatalogExercise();
      results.catalogHasNew = MACHINE_CATALOG.includes('Supino articulado E2E');

      // Modal open + Escape close
      openSheetsConfigModal();
      const wasOpen = !document.getElementById('sheetsConfigModal').classList.contains('hidden');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      const isClosedAfterEsc = document.getElementById('sheetsConfigModal').classList.contains('hidden');
      results.modalEsc = wasOpen && isClosedAfterEsc;
      return results;
    })()`);

    assert.equal(flowCheck.z2PayloadCols, 7, 'Zona 2 must export 7 columns in live browser');
    assert.equal(flowCheck.z2Overflow, true, 'Zero overflow on Cardio/Zona 2');
    assert.ok(flowCheck.bioMuscleKg && flowCheck.bioMuscleKg.includes('kg'), 'Bio muscle kg rendered');
    assert.equal(flowCheck.bioOverflow, true, 'Zero overflow on Impedancia');
    assert.equal(flowCheck.dashOverflow, true, 'Zero overflow on Dashboard');
    assert.equal(flowCheck.catalogHasNew, true, 'Catalog CRUD added new exercise');
    assert.equal(flowCheck.modalEsc, true, 'Escape key closes open modal');
    console.log('[PASS] E2E All 5 tabs, Zona 2 (7 cols), Bio, Dashboard (30d/6m/12m), CRUD, and Escape modal');

    // 4. Desktop viewport 1280x800 check
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false
    });
    await new Promise(r => setTimeout(r, 300));
    const deskCheck = await cdp.evalJS(`(() => {
      switchTab('hipertrofia', false);
      return {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        headerPos: getComputedStyle(document.querySelector('header')).position
      };
    })()`);
    assert.ok(deskCheck.scrollW <= deskCheck.innerW, `Desktop overflow: ${deskCheck.scrollW} > ${deskCheck.innerW}`);
    assert.ok(deskCheck.headerPos === 'relative' || deskCheck.headerPos === 'static');
    console.log('[PASS] E2E Desktop 1280x800 layout & static header verified');

    // 5. Zero runtime exceptions & console errors (ignore external offline CDN fetch errors inside sandbox)
    const appErrors = cdp.consoleErrors.filter(e => !/cdn\.tailwindcss\.com|unpkg\.com|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|Failed to load resource/i.test(e));
    assert.deepEqual(cdp.exceptions, [], `Uncaught JS exceptions: ${JSON.stringify(cdp.exceptions)}`);
    assert.deepEqual(appErrors, [], `App console.error messages: ${JSON.stringify(appErrors)}`);
    console.log('[PASS] E2E Zero uncaught JS exceptions and zero app console.error');
  } finally {
    if (cdp) cdp.close();
    try { chrome.kill(); } catch (e) {}
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }
}

run().catch((err) => {
  console.error('[FAIL] E2E:', err.message);
  process.exit(1);
});
