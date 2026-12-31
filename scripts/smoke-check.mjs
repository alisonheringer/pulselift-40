import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

/**
 * Extract the script-src directive from a CSP meta tag inside HTML.
 * @param {string} html
 * @returns {string}
 */
export function extractScriptSrcDirective(html) {
  const m = String(html || '').match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  if (!m) return '';
  const dir = m[1].split(';').map(s => s.trim()).find(s => /^script-src\b/i.test(s));
  return dir || '';
}

/**
 * Extract baked DEFAULT_WEBHOOK_URL (Apps Script /exec) from built HTML, if present.
 * @param {string} html
 * @returns {string}
 */
export function extractWebhookUrl(html) {
  const m = String(html || '').match(/DEFAULT_WEBHOOK_URL\s*=\s*['"](https:\/\/script\.google\.com\/macros\/s\/[^'"]+\/exec)['"]/);
  return m ? m[1] : '';
}

/**
 * Validate production index.html against security, Zero-CDN, CSP, and version invariants.
 * @param {string} html
 * @param {string} expectedVersion
 */
export function validateIndexHtml(html, expectedVersion) {
  const text = String(html || '');
  const errors = [];
  if (!text.startsWith('<!DOCTYPE html>')) errors.push('HTML missing <!DOCTYPE html> header');
  if (expectedVersion && !text.includes(`v${expectedVersion}`)) {
    errors.push(`HTML does not contain expected version v${expectedVersion}`);
  }
  if (!text.includes('id="cloudHistoryModal"')) {
    errors.push('HTML missing #cloudHistoryModal');
  }
  const scriptSrc = extractScriptSrcDirective(text);
  if (!scriptSrc) {
    errors.push('Missing CSP script-src directive');
  } else {
    if (!/'sha256-[A-Za-z0-9+/=]+'/.test(scriptSrc)) {
      errors.push('CSP script-src missing SHA-256 hash');
    }
    if (scriptSrc.includes('unsafe-inline')) {
      errors.push('CSP script-src must not contain unsafe-inline');
    }
  }
  const markupOnly = text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const inlineOnMatches = markupOnly.match(/\bon(?:click|change|input|submit|keydown|keyup)=/gi) || [];
  if (inlineOnMatches.length > 0) {
    errors.push(`Found ${inlineOnMatches.length} forbidden inline on*= attribute(s)`);
  }
  if (/cdn\.tailwindcss\.com|unpkg\.com|fonts\.googleapis\.com/i.test(text)) {
    errors.push('Found forbidden external CDN URL in HTML');
  }
  if (text.includes('function doGet(')) {
    errors.push('Apps Script Code.gs must not be embedded in HTML');
  }
  return {
    ok: errors.length === 0,
    errors,
    sizeKB: Number((Buffer.byteLength(text, 'utf8') / 1024).toFixed(1)),
    webhookUrl: extractWebhookUrl(text)
  };
}

/**
 * Validate Service Worker file contents and versioned cache name.
 * @param {string} swText
 * @param {string} expectedVersion
 */
export function validateServiceWorker(swText, expectedVersion) {
  const text = String(swText || '');
  const errors = [];
  const escapedVer = String(expectedVersion || '').replace(/\./g, '\\.');
  const re = expectedVersion
    ? new RegExp(`pulselift40-shell-${escapedVer}-[0-9a-f]{8}`)
    : /pulselift40-shell-[0-9]+\.[0-9]+\.[0-9]+-[0-9a-f]{8}/;
  const m = text.match(re);
  if (!m) {
    errors.push(`sw.js cache name does not match expected version ${expectedVersion || 'semver'}`);
  }
  return { ok: errors.length === 0, errors, cacheName: m ? m[0] : '' };
}

/**
 * Validate manifest.webmanifest JSON payload.
 * @param {string} manifestText
 */
export function validateManifest(manifestText) {
  const errors = [];
  /** @type {Record<string, any> | null} */
  let parsed = null;
  try {
    parsed = JSON.parse(String(manifestText || ''));
  } catch (err) {
    errors.push(`Invalid manifest JSON: ${err && err.message ? err.message : String(err)}`);
    return { ok: false, errors, name: '' };
  }
  if (!parsed || !String(parsed.name || '').includes('PulseLift 40')) {
    errors.push('manifest.name must include PulseLift 40');
  }
  if (parsed && parsed.display !== 'standalone') {
    errors.push(`manifest.display expected standalone, got ${parsed.display}`);
  }
  return { ok: errors.length === 0, errors, name: parsed ? String(parsed.name || '') : '' };
}

/**
 * Validate HTTP edge security headers on Cloudflare Workers responses.
 * Ensures clickjacking/MIME/referrer/HSTS hardening without injecting a conflicting script-src CSP.
 * @param {Headers | Record<string, string> | null | undefined} headers
 */
export function validateSecurityHeaders(headers) {
  const errors = [];
  /** @param {string} key */
  const get = (key) => {
    if (!headers) return '';
    if (typeof (/** @type {any} */ (headers).get) === 'function') {
      return String(/** @type {Headers} */ (headers).get(key) || '');
    }
    const lower = key.toLowerCase();
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === lower) return String(v || '');
    }
    return '';
  };

  if (get('x-content-type-options').toLowerCase() !== 'nosniff') {
    errors.push('Missing or invalid X-Content-Type-Options: nosniff');
  }
  if (get('x-frame-options').toUpperCase() !== 'DENY') {
    errors.push('Missing or invalid X-Frame-Options: DENY');
  }
  if (get('referrer-policy').toLowerCase() !== 'no-referrer') {
    errors.push('Missing or invalid Referrer-Policy: no-referrer');
  }
  if (!/max-age=\d+/i.test(get('strict-transport-security'))) {
    errors.push('Missing Strict-Transport-Security header');
  }
  const csp = get('content-security-policy');
  if (!/frame-ancestors\s+'none'/i.test(csp)) {
    errors.push("Missing HTTP Content-Security-Policy frame-ancestors 'none'");
  }
  if (/\bscript-src\b/i.test(csp)) {
    errors.push('HTTP Content-Security-Policy must not define script-src (would conflict with build SHA-256 meta CSP)');
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Verify Cloudflare Access fail-closed enforcement on unauthenticated requests.
 * Every probed path must return HTTP 302 redirecting to *.cloudflareaccess.com/cdn-cgi/access/login/.
 * @param {string} baseUrl
 * @param {number} [timeoutMs]
 * @param {typeof fetch} [fetchImpl]
 */
export async function checkAccessFailClosed(baseUrl, timeoutMs = 15000, fetchImpl = fetch) {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const paths = ['', 'sw.js', 'manifest.webmanifest', '.env'];
  const checked = [];

  for (const rel of paths) {
    const target = `${normalizedBase}${rel}`;
    const res = await fetchWithTimeout(target, { method: 'GET', redirect: 'manual' }, timeoutMs, fetchImpl);
    const loc = res.headers && typeof res.headers.get === 'function' ? String(res.headers.get('location') || '') : '';
    const isAccessLogin = res.status === 302 && loc.includes('.cloudflareaccess.com/cdn-cgi/access/login/');
    if (!isAccessLogin) {
      throw new Error(`Cloudflare Access fail-closed violation on /${rel}: expected 302 to *.cloudflareaccess.com/cdn-cgi/access/login/, got HTTP ${res.status} (Location: ${loc})`);
    }
    checked.push(`/${rel}`);
  }
  return { ok: true, checked };
}

function parseArgs(argv) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const opts = {
    url: process.env.PAGES_URL || 'https://alisonheringer.github.io/pulselift-40/',
    expectedVersion: pkg.version,
    webhook: process.env.SMOKE_WEBHOOK_URL || '',
    requireAccess: false,
    skipGas: false,
    accessClientId: process.env.CF_ACCESS_CLIENT_ID || '',
    accessClientSecret: process.env.CF_ACCESS_CLIENT_SECRET || '',
    retries: 4,
    delayMs: 4000,
    timeoutMs: 15000
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url' && argv[i + 1]) opts.url = argv[++i];
    else if (a === '--expected-version' && argv[i + 1]) opts.expectedVersion = argv[++i];
    else if (a === '--webhook' && argv[i + 1]) opts.webhook = argv[++i];
    else if (a === '--require-access') opts.requireAccess = true;
    else if (a === '--skip-gas') opts.skipGas = true;
    else if (a === '--access-client-id' && argv[i + 1]) opts.accessClientId = argv[++i];
    else if (a === '--access-client-secret' && argv[i + 1]) opts.accessClientSecret = argv[++i];
    else if (a === '--retries' && argv[i + 1]) opts.retries = Math.max(1, parseInt(argv[++i], 10) || 4);
    else if (a === '--delay-ms' && argv[i + 1]) opts.delayMs = Math.max(250, parseInt(argv[++i], 10) || 4000);
    else if (a === '--timeout-ms' && argv[i + 1]) opts.timeoutMs = Math.max(2000, parseInt(argv[++i], 10) || 15000);
  }
  if (!opts.url.endsWith('/')) opts.url += '/';
  return opts;
}

async function fetchWithTimeout(url, options, timeoutMs, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Probe Apps Script Web App GET ping + fail-closed unauthenticated POST endpoints (sync + batchDeleteRows).
 * @param {string} webhookUrl
 * @param {number} [timeoutMs]
 * @param {typeof fetch} [fetchImpl]
 */
export async function checkAppsScriptEndpoint(webhookUrl, timeoutMs = 15000, fetchImpl = fetch) {
  const pingRes = await fetchWithTimeout(webhookUrl, { method: 'GET', redirect: 'follow' }, timeoutMs, fetchImpl);
  if (!pingRes.ok) {
    throw new Error(`Apps Script GET ping HTTP ${pingRes.status}`);
  }
  const pingJson = JSON.parse(await pingRes.text());
  if (pingJson.status !== 'ok' || pingJson.ping !== true) {
    throw new Error(`Apps Script GET ping unexpected payload: ${JSON.stringify(pingJson)}`);
  }

  const postRes = await fetchWithTimeout(webhookUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'sync' })
  }, timeoutMs, fetchImpl);
  if (!postRes.ok) {
    throw new Error(`Apps Script unauth POST HTTP ${postRes.status}`);
  }
  const postJson = JSON.parse(await postRes.text());
  if (postJson.status !== 'error' || postJson.code !== 'UNAUTHORIZED') {
    throw new Error(`Apps Script fail-closed violation: expected UNAUTHORIZED, got ${JSON.stringify(postJson)}`);
  }

  const batchRes = await fetchWithTimeout(webhookUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'batchDeleteRows',
      operations: [{ target: 'hipertrofia', ids: ['00000000-0000-4000-8000-000000000000'] }]
    })
  }, timeoutMs, fetchImpl);
  if (!batchRes.ok) {
    throw new Error(`Apps Script unauth batchDeleteRows HTTP ${batchRes.status}`);
  }
  const batchJson = JSON.parse(await batchRes.text());
  if (batchJson.status !== 'error' || batchJson.code !== 'UNAUTHORIZED') {
    throw new Error(`Apps Script batchDeleteRows fail-closed violation: expected UNAUTHORIZED, got ${JSON.stringify(batchJson)}`);
  }

  return {
    schemaVersion: pingJson.schemaVersion || '',
    failClosed: postJson.code,
    batchDeleteFailClosed: batchJson.code
  };
}

async function runCli() {
  const opts = parseArgs(process.argv.slice(2));
  let lastErrors = [];
  /** @type {ReturnType<typeof validateIndexHtml> | null} */
  let htmlCheck = null;
  /** @type {ReturnType<typeof validateServiceWorker> | null} */
  let swCheck = null;
  /** @type {ReturnType<typeof validateManifest> | null} */
  let manifestCheck = null;

  let accessSummary = 'disabled';
  if (opts.requireAccess) {
    let accessOk = false;
    let lastAccessErr = '';
    for (let attempt = 1; attempt <= opts.retries; attempt++) {
      try {
        const fc = await checkAccessFailClosed(opts.url, opts.timeoutMs);
        accessSummary = `fail-closed:302(${fc.checked.length})`;
        accessOk = true;
        break;
      } catch (err) {
        lastAccessErr = err && err.message ? err.message : String(err);
        if (attempt < opts.retries) {
          console.log(`smoke-check access attempt ${attempt}/${opts.retries} pending edge propagation (${lastAccessErr}); retrying in ${opts.delayMs}ms...`);
          await sleep(opts.delayMs);
        }
      }
    }
    if (!accessOk) {
      console.error(`FAIL smoke-check (Cloudflare Access): ${lastAccessErr}`);
      process.exit(1);
    }

    if (!opts.accessClientId || !opts.accessClientSecret) {
      console.log(`OK smoke-check | access=${accessSummary} | auth-content=skipped(no service token)`);
      return;
    }
  }

  /** @type {Record<string, string>} */
  const baseHeaders = { 'Cache-Control': 'no-cache' };
  if (opts.requireAccess && opts.accessClientId && opts.accessClientSecret) {
    baseHeaders['CF-Access-Client-Id'] = opts.accessClientId;
    baseHeaders['CF-Access-Client-Secret'] = opts.accessClientSecret;
  }
  /** @type {RequestRedirect} */
  const redirectMode = opts.requireAccess ? 'manual' : 'follow';

  for (let attempt = 1; attempt <= opts.retries; attempt++) {
    lastErrors = [];
    const cacheBust = `?smoke=${Date.now()}-${attempt}`;
    try {
      const [idxRes, swRes, manRes] = await Promise.all([
        fetchWithTimeout(`${opts.url}${cacheBust}`, { method: 'GET', headers: baseHeaders, redirect: redirectMode }, opts.timeoutMs),
        fetchWithTimeout(`${opts.url}sw.js${cacheBust}`, { method: 'GET', headers: baseHeaders, redirect: redirectMode }, opts.timeoutMs),
        fetchWithTimeout(`${opts.url}manifest.webmanifest${cacheBust}`, { method: 'GET', headers: baseHeaders, redirect: redirectMode }, opts.timeoutMs)
      ]);
      if (idxRes.status !== 200) lastErrors.push(`index.html HTTP ${idxRes.status}`);
      if (swRes.status !== 200) lastErrors.push(`sw.js HTTP ${swRes.status}`);
      if (manRes.status !== 200) lastErrors.push(`manifest.webmanifest HTTP ${manRes.status}`);

      if (opts.requireAccess && lastErrors.length === 0) {
        const hdrCheck = validateSecurityHeaders(idxRes.headers);
        if (!hdrCheck.ok) lastErrors.push(...hdrCheck.errors);

        const probeRes = await fetchWithTimeout(`${opts.url}.env`, { method: 'GET', headers: baseHeaders, redirect: 'manual' }, opts.timeoutMs);
        const probeJson = await probeRes.json().catch(() => ({}));
        if (probeRes.status !== 403 || (probeJson && probeJson.error) !== 'FORBIDDEN_PROBE') {
          lastErrors.push(`Edge probe guard /.env expected 403 FORBIDDEN_PROBE, got HTTP ${probeRes.status}`);
        }
      }

      if (lastErrors.length === 0) {
        const [html, swText, manText] = await Promise.all([idxRes.text(), swRes.text(), manRes.text()]);
        htmlCheck = validateIndexHtml(html, opts.expectedVersion);
        swCheck = validateServiceWorker(swText, opts.expectedVersion);
        manifestCheck = validateManifest(manText);
        if (!htmlCheck.ok) lastErrors.push(...htmlCheck.errors);
        if (!swCheck.ok) lastErrors.push(...swCheck.errors);
        if (!manifestCheck.ok) lastErrors.push(...manifestCheck.errors);
      }
    } catch (err) {
      lastErrors.push(`Network error: ${err && err.message ? err.message : String(err)}`);
    }

    if (lastErrors.length === 0) break;
    if (attempt < opts.retries) {
      console.log(`smoke-check attempt ${attempt}/${opts.retries} pending CDN propagation (${lastErrors[0]}); retrying in ${opts.delayMs}ms...`);
      await sleep(opts.delayMs);
    }
  }

  if (lastErrors.length > 0) {
    console.error(`FAIL smoke-check (${opts.url}):\n- ${lastErrors.join('\n- ')}`);
    process.exit(1);
  }

  let gasSummary = 'skipped';
  const webhookUrl = opts.skipGas ? '' : (opts.webhook || (htmlCheck && htmlCheck.webhookUrl) || '');
  if (webhookUrl) {
    try {
      const gas = await checkAppsScriptEndpoint(webhookUrl, opts.timeoutMs);
      gasSummary = `ping:ok(schema:${gas.schemaVersion}),fail-closed:${gas.failClosed},batchDelete:${gas.batchDeleteFailClosed}`;
    } catch (err) {
      console.error(`FAIL smoke-check (Apps Script): ${err && err.message ? err.message : String(err)}`);
      process.exit(1);
    }
  }

  const sizeKB = htmlCheck ? htmlCheck.sizeKB : '0.0';
  const cacheName = swCheck ? swCheck.cacheName : 'unknown';
  const accessPart = opts.requireAccess ? ` | access=${accessSummary},edge-guard=403` : '';
  console.log(
    `OK smoke-check | pages=200 (v${opts.expectedVersion}, ${sizeKB}KB) | csp=strict-sha256 | sw=${cacheName} | manifest=OK${accessPart} | gas=${gasSummary}`
  );
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  runCli();
}
