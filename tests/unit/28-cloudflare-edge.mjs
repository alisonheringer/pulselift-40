import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  isBlockedProbePath,
  applySecurityHeaders,
  handleRequest
} from '../../worker/index.js';
import {
  checkAccessFailClosed,
  validateSecurityHeaders
} from '../../scripts/smoke-check.mjs';
import { ROOT, readSrc } from './_helpers.mjs';

/**
 * Strip line comments from JSONC while preserving URLs inside string literals.
 * @param {string} raw
 * @returns {Record<string, any>}
 */
function parseJsonc(raw) {
  const withoutComments = String(raw || '')
    .split('\n')
    .filter((line) => !/^\s*\/\//.test(line))
    .join('\n');
  return JSON.parse(withoutComments);
}

export function register(test) {
  // M1.1 Wrangler config and .claspignore boundary invariants
  test('Onda M1.1: wrangler.jsonc security/observability config and .claspignore boundary', () => {
    const cfg = parseJsonc(readSrc('wrangler.jsonc'));
    assert.equal(cfg.name, 'pulselift-40');
    assert.equal(cfg.main, './worker/index.js');
    assert.equal(cfg.preview_urls, false, 'Preview URLs must stay disabled so no unauthenticated URL is exposed');
    assert.equal(cfg.assets && cfg.assets.directory, './dist');
    assert.equal(cfg.assets && cfg.assets.binding, 'ASSETS');
    assert.equal(cfg.assets && cfg.assets.not_found_handling, 'single-page-application');
    assert.equal(cfg.observability && cfg.observability.enabled, true);
    assert.equal(cfg.observability && cfg.observability.logs && cfg.observability.logs.enabled, true);
    assert.equal(cfg.observability && cfg.observability.traces && cfg.observability.traces.enabled, true);
    assert.equal(cfg.limits, undefined, 'Workers Free rejects custom limits.cpu_ms with Error 100328');

    const claspIgnore = readSrc('.claspignore');
    assert.ok(claspIgnore.includes('**/**'), '.claspignore must deny all files by default');
    assert.ok(claspIgnore.includes('!apps-script/Code.gs'), '.claspignore must allow Code.gs');
    assert.ok(claspIgnore.includes('!apps-script/appsscript.json'), '.claspignore must allow appsscript.json');
    assert.ok(!claspIgnore.includes('worker'), '.claspignore must never whitelist Cloudflare worker files');
  });

  // M1.2 Worker probe blocking, method allowlist, security headers, and fail-closed ASSETS handling
  test('Onda M1.2: Worker blocks probes (403), rejects writes (405), injects edge headers without breaking meta CSP', async () => {
    let assetCalls = 0;
    const mockEnv = {
      ASSETS: {
        fetch: async (req) => {
          assetCalls++;
          const u = new URL(req.url);
          if (u.pathname === '/sw.js') {
            return new Response('/* sw */', { status: 200, headers: { 'Content-Type': 'application/javascript' } });
          }
          return new Response('<!DOCTYPE html><html></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          });
        }
      }
    };

    for (const badPath of ['/.env', '/.env.local', '/.git/config', '/wp-login.php', '/xmlrpc.php', '/%2e%65%6e%76', '/dump.sql', '/index.php']) {
      assert.equal(isBlockedProbePath(badPath), true, `Expected probe path blocked: ${badPath}`);
      const res = await handleRequest(new Request(`https://pulselift-40.alisonheringer.workers.dev${badPath}`), mockEnv);
      assert.equal(res.status, 403, `Expected 403 on ${badPath}`);
      const body = await res.json();
      assert.equal(body.ok, false);
      assert.equal(body.error, 'FORBIDDEN_PROBE');
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal(res.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'");
    }
    assert.equal(assetCalls, 0, 'Blocked probes must never hit env.ASSETS');

    // Non-GET/HEAD methods are rejected with 405
    const postRes = await handleRequest(new Request('https://pulselift-40.alisonheringer.workers.dev/', { method: 'POST' }), mockEnv);
    assert.equal(postRes.status, 405);
    assert.equal(postRes.headers.get('allow'), 'GET, HEAD');
    assert.equal(assetCalls, 0);

    // Valid GET / passes through env.ASSETS with security headers + no-cache + compatible CSP
    const htmlRes = await handleRequest(new Request('https://pulselift-40.alisonheringer.workers.dev/'), mockEnv);
    assert.equal(htmlRes.status, 200);
    assert.equal(assetCalls, 1);
    const hdrValidation = validateSecurityHeaders(htmlRes.headers);
    assert.equal(hdrValidation.ok, true, `Header check failed: ${hdrValidation.errors.join('; ')}`);
    assert.equal(htmlRes.headers.get('cache-control'), 'no-cache');
    assert.ok(!String(htmlRes.headers.get('permissions-policy') || '').includes('bluetooth'), 'Permissions-Policy must not disable Web Bluetooth');

    // Valid GET /sw.js receives no-cache and strict headers
    const swRes = await handleRequest(new Request('https://pulselift-40.alisonheringer.workers.dev/sw.js'), mockEnv);
    assert.equal(swRes.status, 200);
    assert.equal(swRes.headers.get('cache-control'), 'no-cache');
    assert.equal(validateSecurityHeaders(swRes.headers).ok, true);

    // Missing or failing ASSETS binding fails closed with 503 JSON
    const noAssetsRes = await handleRequest(new Request('https://pulselift-40.alisonheringer.workers.dev/'), {});
    assert.equal(noAssetsRes.status, 503);
    const noAssetsBody = await noAssetsRes.json();
    assert.equal(noAssetsBody.error, 'ASSETS_UNAVAILABLE');

    // Security header validator rejects conflicting script-src CSP header
    const badHeaders = applySecurityHeaders(new Response('ok'), { pathname: '/' }).headers;
    badHeaders.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; frame-ancestors 'none'");
    const badCheck = validateSecurityHeaders(badHeaders);
    assert.equal(badCheck.ok, false);
  });

  // M1.3 Service Worker never caches Cloudflare Access login redirects or /cdn-cgi/ responses
  test('Onda M1.3: Service Worker blocks caching Access redirects, cross-origin URLs, non-HTML shells, and bypasses /cdn-cgi/', async () => {
    const swText = fs.readFileSync(path.join(ROOT, 'dist', 'sw.js'), 'utf8');
    /** @type {Record<string, (ev: any) => void>} */
    const listeners = {};
    /** @type {Map<string, any>} */
    const cacheMap = new Map();
    /** @type {any} */
    let nextResponse = null;
    let fetchCalls = 0;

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
      fetch: () => {
        fetchCalls++;
        return Promise.resolve(nextResponse);
      },
      caches: {
        open: () => Promise.resolve({
          addAll: () => Promise.resolve(),
          put: (key, res) => {
            cacheMap.set(toKey(key), res);
            return Promise.resolve();
          }
        }),
        match: (key) => Promise.resolve(cacheMap.get(toKey(key))),
        keys: () => Promise.resolve([]),
        delete: () => Promise.resolve(true)
      },
      self: {
        location: { origin: 'https://pulselift-40.alisonheringer.workers.dev' },
        skipWaiting: () => {},
        clients: { claim: () => Promise.resolve() },
        addEventListener: (ev, cb) => { listeners[ev] = cb; }
      }
    };

    vm.runInNewContext(swText, swSandbox);

    /**
     * @param {{ method: string, mode: string, url: string }} request
     */
    const dispatch = async (request) => {
      /** @type {any} */
      let responsePromise = null;
      listeners.fetch({ request, respondWith: (p) => { responsePromise = p; } });
      if (!responsePromise) return null;
      const res = await responsePromise;
      await new Promise((r) => setTimeout(r, 15));
      return res;
    };

    // 1. Seed valid same-origin HTML shell into cache
    nextResponse = {
      ok: true,
      status: 200,
      redirected: false,
      type: 'basic',
      url: 'https://pulselift-40.alisonheringer.workers.dev/',
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      tag: 'valid-app-shell',
      clone() { return this; }
    };
    const seeded = await dispatch({ method: 'GET', mode: 'navigate', url: 'https://pulselift-40.alisonheringer.workers.dev/' });
    assert.equal(seeded.tag, 'valid-app-shell');
    assert.equal(cacheMap.get('./index.html').tag, 'valid-app-shell');

    // 2. Expired Access session returns redirected 200 HTML from cloudflareaccess.com -> must NOT overwrite cached shell
    nextResponse = {
      ok: true,
      status: 200,
      redirected: true,
      type: 'cors',
      url: 'https://frosty-morning-9875.cloudflareaccess.com/cdn-cgi/access/login/pulselift-40.alisonheringer.workers.dev',
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      tag: 'access-login-page',
      clone() { return this; }
    };
    const redirected = await dispatch({ method: 'GET', mode: 'navigate', url: 'https://pulselift-40.alisonheringer.workers.dev/' });
    assert.equal(redirected.tag, 'access-login-page', 'Online browser still receives login redirect response');
    assert.equal(cacheMap.get('./index.html').tag, 'valid-app-shell', 'Cached offline shell must never be poisoned by Access login HTML');

    // 3. Non-HTML response for ./index.html or opaque response must never overwrite cache
    nextResponse = {
      ok: true,
      status: 200,
      redirected: false,
      type: 'basic',
      url: 'https://pulselift-40.alisonheringer.workers.dev/',
      headers: new Headers({ 'content-type': 'application/json' }),
      tag: 'non-html-body',
      clone() { return this; }
    };
    await dispatch({ method: 'GET', mode: 'navigate', url: 'https://pulselift-40.alisonheringer.workers.dev/' });
    assert.equal(cacheMap.get('./index.html').tag, 'valid-app-shell');

    nextResponse = {
      ok: true,
      status: 200,
      redirected: false,
      type: 'opaque',
      url: 'https://pulselift-40.alisonheringer.workers.dev/manifest.webmanifest',
      tag: 'opaque-asset',
      clone() { return this; }
    };
    await dispatch({ method: 'GET', mode: 'cors', url: 'https://pulselift-40.alisonheringer.workers.dev/manifest.webmanifest' });
    assert.equal(cacheMap.has('https://pulselift-40.alisonheringer.workers.dev/manifest.webmanifest'), false);

    // 4. Same-origin /cdn-cgi/access/* callback/logout paths must bypass SW completely
    const prevCalls = fetchCalls;
    const authCb = await dispatch({ method: 'GET', mode: 'navigate', url: 'https://pulselift-40.alisonheringer.workers.dev/cdn-cgi/access/authorized?nonce=1' });
    const logoutCb = await dispatch({ method: 'GET', mode: 'navigate', url: 'https://pulselift-40.alisonheringer.workers.dev/cdn-cgi/access/logout' });
    assert.equal(authCb, null);
    assert.equal(logoutCb, null);
    assert.equal(fetchCalls, prevCalls);
  });

  // M1.4 Smoke-check Cloudflare Access fail-closed verifier
  test('Onda M1.4: smoke-check checkAccessFailClosed enforces 302 to Cloudflare Access login on all paths', async () => {
    const okFetch = async (url, init) => {
      assert.equal(init && init.redirect, 'manual');
      return {
        status: 302,
        headers: new Headers({
          location: `https://frosty-morning-9875.cloudflareaccess.com/cdn-cgi/access/login/pulselift-40.alisonheringer.workers.dev?from=${encodeURIComponent(String(url))}`
        })
      };
    };
    const res = await checkAccessFailClosed('https://pulselift-40.alisonheringer.workers.dev', 5000, /** @type {any} */ (okFetch));
    assert.equal(res.ok, true);
    assert.equal(res.checked.length, 4);

    // Must throw if any path leaks 200 without Access auth
    const leakFetch = async (url) => {
      if (String(url).endsWith('sw.js')) {
        return { status: 200, headers: new Headers() };
      }
      return {
        status: 302,
        headers: new Headers({ location: 'https://frosty-morning-9875.cloudflareaccess.com/cdn-cgi/access/login/x' })
      };
    };
    await assert.rejects(
      () => checkAccessFailClosed('https://pulselift-40.alisonheringer.workers.dev', 5000, /** @type {any} */ (leakFetch)),
      /fail-closed violation/i
    );

    const shellHtml = readSrc('src/ui/shell.html');
    assert.match(
      shellHtml,
      /<link[^>]+rel="manifest"[^>]+href="\.\/manifest\.webmanifest"[^>]+crossorigin="use-credentials"/,
      'Manifest link must include crossorigin="use-credentials" for Cloudflare Access PWA install'
    );
  });
}
