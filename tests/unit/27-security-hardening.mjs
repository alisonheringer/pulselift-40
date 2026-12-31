import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { checkAppsScriptEndpoint } from '../../scripts/smoke-check.mjs';
import { ROOT, readSrc, walkFiles } from './_helpers.mjs';

/**
 * Create an isolated GAS VM sandbox backed by compiled apps-script/Code.gs.
 * @param {{ props?: Record<string, string>, failCache?: boolean }} [options]
 */
function createGasSecurityEnv(options = {}) {
  /** @type {Record<string, string>} */
  const props = {
    API_TOKEN: 'sec-token-wave-l1',
    SCHEMA_VERSION: '3.0.0',
    SPREADSHEET_ID: 'mock-sheet-id',
    ...(options.props || {})
  };
  /** @type {Record<string, string>} */
  const cacheStore = {};
  /** @type {Record<string, number>} */
  const cacheTtls = {};
  const spy = {
    openByIdCalls: 0,
    driveCalls: 0,
    lockWaitCalls: 0,
    lockGetCalls: 0
  };

  const mockCache = {
    get(k) {
      if (options.failCache) throw new Error('Cache unavailable');
      return Object.prototype.hasOwnProperty.call(cacheStore, k) ? cacheStore[k] : null;
    },
    put(k, v, ttl) {
      if (options.failCache) throw new Error('Cache unavailable');
      cacheStore[k] = String(v);
      cacheTtls[k] = Number(ttl || 0);
    },
    remove(k) {
      if (options.failCache) throw new Error('Cache unavailable');
      delete cacheStore[k];
      delete cacheTtls[k];
    }
  };

  const emptySheet = {
    getLastRow: () => 1,
    getMaxColumns: () => 15,
    getRange: () => ({
      getValues: () => [[]],
      getDisplayValues: () => [[]]
    })
  };

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (Object.prototype.hasOwnProperty.call(props, k) ? props[k] : null),
        setProperty: (k, v) => { props[k] = String(v); }
      })
    },
    ContentService: {
      MimeType: { JSON: 'application/json', TEXT: 'text/plain' },
      createTextOutput: (text) => ({
        _text: text,
        setMimeType() { return this; },
        getContent() { return this._text; }
      })
    },
    Utilities: {
      getUuid: () => '00000000-0000-4000-8000-000000000001',
      newBlob: (str) => ({ getBytes: () => Array.from(Buffer.from(String(str || ''), 'utf8')) }),
      formatDate: () => '2026-12-31'
    },
    LockService: {
      getScriptLock: () => {
        spy.lockGetCalls++;
        return {
          waitLock: () => { spy.lockWaitCalls++; },
          tryLock: () => true,
          releaseLock: () => {}
        };
      }
    },
    CacheService: {
      getScriptCache: () => mockCache
    },
    SpreadsheetApp: {
      openById: () => {
        spy.openByIdCalls++;
        return {
          getSheetByName: () => emptySheet,
          getSheets: () => [emptySheet]
        };
      },
      flush: () => {}
    },
    DriveApp: {
      getFileById: () => { spy.driveCalls++; throw new Error('DriveApp should not be called'); },
      getFolderById: () => { spy.driveCalls++; throw new Error('DriveApp should not be called'); }
    }
  };

  vm.createContext(sandbox);
  vm.runInContext(readSrc('apps-script/Code.gs'), sandbox);

  const callGet = () => JSON.parse(sandbox.doGet({ parameter: {} }).getContent());
  const callPostRaw = (rawContents) => JSON.parse(sandbox.doPost({ postData: { contents: rawContents } }).getContent());
  const callPost = (payload) => callPostRaw(JSON.stringify(payload));

  return { sandbox, props, cacheStore, cacheTtls, spy, callGet, callPostRaw, callPost };
}

export function register(test) {
  // L1.1 No hardcoded Google Drive/Sheets IDs in public GAS modules or compiled Code.gs
  test('Onda L1.1: GAS modules and Code.gs contain zero hardcoded fallback Drive/Sheets IDs', () => {
    const configSrc = readSrc('gas-src/01-schema-config.gs');
    const compiledGas = readSrc('apps-script/Code.gs');

    for (const [label, content] of [['gas-src/01-schema-config.gs', configSrc], ['apps-script/Code.gs', compiledGas]]) {
      assert.match(content, /var\s+FALLBACK_SPREADSHEET_ID\s*=\s*''\s*;/, `${label} must keep FALLBACK_SPREADSHEET_ID empty`);
      assert.match(content, /var\s+FALLBACK_BACKUP_FOLDER_ID\s*=\s*''\s*;/, `${label} must keep FALLBACK_BACKUP_FOLDER_ID empty`);
      assert.match(content, /var\s+FALLBACK_GARMIN_FOLDER_ID\s*=\s*''\s*;/, `${label} must keep FALLBACK_GARMIN_FOLDER_ID empty`);
      assert.ok(!/FALLBACK_[A-Z_]+_ID\s*=\s*['"][A-Za-z0-9_-]+['"]/.test(content), `${label} must not contain any non-empty FALLBACK_*_ID`);
    }

    const allGasFiles = walkFiles(path.join(ROOT, 'gas-src')).filter(f => f.endsWith('.gs'));
    for (const f of allGasFiles) {
      const content = fs.readFileSync(f, 'utf8');
      const rel = path.relative(ROOT, f);
      assert.ok(!/FALLBACK_[A-Z_]+_ID\s*=\s*['"][A-Za-z0-9_-]+['"]/.test(content), `${rel} leaks non-empty FALLBACK_*_ID`);
    }

    // Verify getters return empty string when ScriptProperties are absent, and fail-closed on backup/garmin
    const envEmpty = createGasSecurityEnv({ props: { SPREADSHEET_ID: '', BACKUP_FOLDER_ID: '', GARMIN_FOLDER_ID: '' } });
    assert.equal(envEmpty.sandbox.getSpreadsheetId_(), '');
    assert.equal(envEmpty.sandbox.getGarminFolderId_(), '');
    assert.throws(() => envEmpty.sandbox.createWeeklyBackup(), /BACKUP_FOLDER_ID/);
    const garminRes = envEmpty.sandbox.syncGarminFromDrive_({});
    assert.equal(garminRes.status, 'ok');
    assert.equal(garminRes.scanned, 0);
    assert.equal(envEmpty.spy.driveCalls, 0);

    // Verify getters read configured ScriptProperties
    const envSet = createGasSecurityEnv({ props: { SPREADSHEET_ID: 'prop-sheet-123', GARMIN_FOLDER_ID: 'prop-garmin-456' } });
    assert.equal(envSet.sandbox.getSpreadsheetId_(), 'prop-sheet-123');
    assert.equal(envSet.sandbox.getGarminFolderId_(), 'prop-garmin-456');
  });

  // L1.2 Kill-switch PL40_API_ENABLED and 128 KB payload cap before JSON.parse
  test('Onda L1.2: GAS kill-switch (API_DISABLED) and 128 KB payload cap (PAYLOAD_TOO_LARGE) before JSON.parse', () => {
    const env = createGasSecurityEnv();

    // Default (property absent): API enabled, doGet ping touches no Sheets/Drive/Lock
    const ping = env.callGet();
    assert.equal(ping.status, 'ok');
    assert.equal(ping.ping, true);
    assert.equal(ping.schemaVersion, '3.0.0');
    assert.equal(env.spy.openByIdCalls, 0, 'doGet must not open SpreadsheetApp');
    assert.equal(env.spy.driveCalls, 0, 'doGet must not touch DriveApp');
    assert.equal(env.spy.lockGetCalls, 0, 'doGet must not touch LockService');

    // Kill-switch = '0' blocks doPost even with valid token
    env.props.PL40_API_ENABLED = '0';
    const disabled0 = env.callPost({ token: 'sec-token-wave-l1', action: 'sync' });
    assert.equal(disabled0.status, 'error');
    assert.equal(disabled0.code, 'API_DISABLED');

    // Kill-switch = 'false' (case/space insensitive) also blocks
    env.props.PL40_API_ENABLED = ' FALSE ';
    const disabledFalse = env.callPostRaw('{not-even-json');
    assert.equal(disabledFalse.status, 'error');
    assert.equal(disabledFalse.code, 'API_DISABLED');

    // Re-enable API
    env.props.PL40_API_ENABLED = '1';

    // Oversized ASCII payload (> 131072 bytes), intentionally invalid JSON to prove check runs BEFORE JSON.parse
    const bigAscii = '{invalid_json_' + 'a'.repeat(131073);
    const tooLargeAscii = env.callPostRaw(bigAscii);
    assert.equal(tooLargeAscii.status, 'error');
    assert.equal(tooLargeAscii.code, 'PAYLOAD_TOO_LARGE');

    // Oversized UTF-8 payload (character length < 131072, UTF-8 byte length > 131072)
    const bigUtf8 = '\u00e1'.repeat(70000); // 140000 UTF-8 bytes
    const tooLargeUtf8 = env.callPostRaw(bigUtf8);
    assert.equal(tooLargeUtf8.status, 'error');
    assert.equal(tooLargeUtf8.code, 'PAYLOAD_TOO_LARGE');
  });

  // L1.3 Anti-brute-force lockout (15 UNAUTHORIZED in 5 min -> RATE_LIMITED, reset on valid auth)
  test('Onda L1.3: GAS anti-brute-force lockout triggers RATE_LIMITED after 15 failures and resets on valid auth', async () => {
    const env = createGasSecurityEnv();

    // 10 failures followed by 1 valid request must clear the failure counter
    for (let i = 0; i < 10; i++) {
      const r = env.callPost({ token: 'wrong-token', action: 'sync' });
      assert.equal(r.status, 'error');
      assert.equal(r.code, 'UNAUTHORIZED');
    }
    assert.equal(env.cacheStore.pl40_auth_fail_count, '10');
    assert.equal(env.cacheTtls.pl40_auth_fail_count, 300);

    const okSync = env.callPost({ token: 'sec-token-wave-l1', action: 'sync' });
    assert.equal(okSync.status, 'ok');
    assert.equal(env.cacheStore.pl40_auth_fail_count, undefined, 'Valid auth must clear failure counter');

    // 15 consecutive UNAUTHORIZED failures -> 16th returns RATE_LIMITED even with valid token
    for (let i = 1; i <= 15; i++) {
      const r = env.callPost({ token: 'bad-' + i, action: 'sync' });
      assert.equal(r.status, 'error');
      assert.equal(r.code, 'UNAUTHORIZED');
    }
    assert.equal(env.cacheStore.pl40_auth_fail_count, '15');

    const lockedValid = env.callPost({ token: 'sec-token-wave-l1', action: 'sync' });
    assert.equal(lockedValid.status, 'error');
    assert.equal(lockedValid.code, 'RATE_LIMITED');

    const lockedBadJson = env.callPostRaw('{broken');
    assert.equal(lockedBadJson.status, 'error');
    assert.equal(lockedBadJson.code, 'RATE_LIMITED', 'RATE_LIMITED must run before JSON.parse');

    // Once cache TTL expires, valid token works again
    delete env.cacheStore.pl40_auth_fail_count;
    const afterExpiry = env.callPost({ token: 'sec-token-wave-l1', action: 'sync' });
    assert.equal(afterExpiry.status, 'ok');

    // Smoke-check compatibility against live hardened doGet/doPost
    const smokeFetch = async (_url, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const bodyText = method === 'GET'
        ? env.sandbox.doGet({ parameter: {} }).getContent()
        : env.sandbox.doPost({ postData: { contents: String(init.body || '') } }).getContent();
      return { ok: true, status: 200, text: async () => bodyText };
    };
    const smokeRes = await checkAppsScriptEndpoint('https://script.google.com/macros/s/mock/exec', 5000, /** @type {any} */ (smokeFetch));
    assert.equal(smokeRes.schemaVersion, '3.0.0');
    assert.equal(smokeRes.failClosed, 'UNAUTHORIZED');
    assert.equal(smokeRes.batchDeleteFailClosed, 'UNAUTHORIZED');

    // Fail-open resilience if CacheService throws
    const envBrokenCache = createGasSecurityEnv({ failCache: true });
    const resilientRes = envBrokenCache.callPost({ token: 'sec-token-wave-l1', action: 'sync' });
    assert.equal(resilientRes.status, 'ok');
  });

  // L1.4 Service Worker normalizes query strings (?v=...) to prevent Cache Storage explosion
  test('Onda L1.4: Service Worker normalizes navigation and static asset cache keys ignoring query strings', async () => {
    const swText = fs.readFileSync(path.join(ROOT, 'dist', 'sw.js'), 'utf8');
    /** @type {Record<string, (ev: any) => void>} */
    const listeners = {};
    /** @type {Map<string, any>} */
    const cacheMap = new Map();
    /** @type {string[]} */
    const putKeys = [];
    /** @type {string[]} */
    const matchKeys = [];
    let networkOnline = true;
    let fetchCount = 0;

    const toKey = (k) => (typeof k === 'string' ? k : String(k && k.url ? k.url : k));

    const swSandbox = {
      URL,
      AbortController,
      Response: class MockResponse {
        constructor(body, init) {
          this.body = body;
          this.status = (init && init.status) || 200;
          this.ok = this.status >= 200 && this.status < 300;
        }
        clone() { return this; }
      },
      setTimeout,
      clearTimeout,
      fetch: (req) => {
        fetchCount++;
        if (!networkOnline) return Promise.reject(new Error('Offline'));
        const res = { ok: true, status: 200, sourceUrl: req.url, clone() { return this; } };
        return Promise.resolve(res);
      },
      caches: {
        open: () => Promise.resolve({
          addAll: () => Promise.resolve(),
          put: (key, res) => {
            const norm = toKey(key);
            putKeys.push(norm);
            cacheMap.set(norm, res);
            return Promise.resolve();
          }
        }),
        match: (key) => {
          const norm = toKey(key);
          matchKeys.push(norm);
          return Promise.resolve(cacheMap.has(norm) ? cacheMap.get(norm) : undefined);
        },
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
    assert.equal(typeof listeners.fetch, 'function');

    /**
     * @param {{ method: string, mode: string, url: string }} request
     * @returns {Promise<any>}
     */
    const dispatchFetch = async (request) => {
      /** @type {any} */
      let responsePromise = null;
      listeners.fetch({
        request,
        respondWith: (p) => { responsePromise = p; }
      });
      if (!responsePromise) return null;
      const res = await responsePromise;
      await new Promise((r) => setTimeout(r, 15));
      return res;
    };

    // Navigation with ?v=1 and ?v=99999 must both write under './index.html'
    const nav1 = await dispatchFetch({ method: 'GET', mode: 'navigate', url: 'https://alisonheringer.github.io/pulselift-40/?v=1' });
    const nav2 = await dispatchFetch({ method: 'GET', mode: 'navigate', url: 'https://alisonheringer.github.io/pulselift-40/index.html?v=99999' });
    assert.ok(nav1 && nav2);
    assert.equal(nav1.status, 200);
    assert.equal(nav2.status, 200);
    assert.deepEqual(putKeys.slice(0, 2), ['./index.html', './index.html']);
    assert.equal(cacheMap.size, 1, 'Navigation query strings must collapse into 1 cache entry');

    // Offline navigation with new query string ?v=42 must resolve from './index.html'
    networkOnline = false;
    const navOffline = await dispatchFetch({ method: 'GET', mode: 'navigate', url: 'https://alisonheringer.github.io/pulselift-40/?v=42' });
    assert.ok(navOffline);
    assert.equal(navOffline.status, 200);
    assert.equal(matchKeys[matchKeys.length - 1], './index.html');

    // Static assets with ?v=1 and ?v=99999 must collapse to origin + pathname
    networkOnline = true;
    const asset1 = await dispatchFetch({ method: 'GET', mode: 'cors', url: 'https://alisonheringer.github.io/pulselift-40/manifest.webmanifest?v=1' });
    const asset2 = await dispatchFetch({ method: 'GET', mode: 'cors', url: 'https://alisonheringer.github.io/pulselift-40/manifest.webmanifest?v=99999' });
    assert.ok(asset1 && asset2);
    assert.equal(asset1.status, 200);
    assert.equal(asset2.status, 200);
    assert.equal(cacheMap.has('https://alisonheringer.github.io/pulselift-40/manifest.webmanifest'), true);
    assert.equal(cacheMap.size, 2, 'Static asset query strings must not create extra cache entries');
    assert.equal(asset2.sourceUrl, 'https://alisonheringer.github.io/pulselift-40/manifest.webmanifest?v=1', 'Second asset request should hit normalized cache');

    // Cross-origin and Apps Script requests must not be intercepted or cached
    const prevFetchCount = fetchCount;
    const crossRes = await dispatchFetch({ method: 'GET', mode: 'cors', url: 'https://example.com/asset.png?v=1' });
    const gasRes = await dispatchFetch({ method: 'GET', mode: 'cors', url: 'https://script.google.com/macros/s/abc/exec?ping=1' });
    assert.equal(crossRes, null);
    assert.equal(gasRes, null);
    assert.equal(fetchCount, prevFetchCount);
    assert.equal(cacheMap.size, 2);
  });
}
