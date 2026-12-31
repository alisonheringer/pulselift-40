/**
 * Cloudflare Worker Entrypoint — PulseLift 40 (Onda M1: Static Assets + Edge Hardening)
 * ====================================================================================
 * Serve o bundle Zero-CDN compilado em `dist/` via `env.ASSETS`, bloqueia probes comuns
 * de scanners com 403 JSON minimo e injeta headers HTTP de seguranca sem conflitar com
 * a `<meta http-equiv="Content-Security-Policy">` SHA-256 gerada em `dist/index.html`.
 */

const BLOCKED_PROBE_PATTERNS = [
  /(?:^|\/)\.env(?:[./_-].*)?$/i,
  /(?:^|\/)\.git(?:\/|$)/i,
  /(?:^|\/)\.svn(?:\/|$)/i,
  /(?:^|\/)\.htaccess$/i,
  /^\/wp-login\.php(?:\/|$)/i,
  /^\/wp-admin(?:\/|$)/i,
  /^\/wp-content(?:\/|$)/i,
  /^\/wp-includes(?:\/|$)/i,
  /^\/xmlrpc\.php(?:\/|$)/i,
  /^\/phpmyadmin(?:\/|$)/i,
  /^\/admin\.php(?:\/|$)/i,
  /^\/actuator(?:\/|$)/i,
  /^\/cgi-bin(?:\/|$)/i,
  /\.(?:php|sql|bak)$/i
];

function safeDecodePath(pathname) {
  const raw = String(pathname || '');
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function isBlockedProbePath(pathname) {
  const raw = String(pathname || '').trim();
  if (!raw) return false;
  const decoded = safeDecodePath(raw);
  const candidates = raw === decoded ? [raw] : [raw, decoded];
  for (const candidate of candidates) {
    const normalized = candidate.replace(/\/{2,}/g, '/');
    if (BLOCKED_PROBE_PATTERNS.some((re) => re.test(normalized))) {
      return true;
    }
  }
  return false;
}

export function applySecurityHeaders(response, { isErrorJson = false, pathname = '' } = {}) {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  // Mantem Web Bluetooth habilitado para sensores BLE (Polar/Garmin HRM); bloqueia camera/mic/geo
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  if (isErrorJson) {
    headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    headers.set('Cache-Control', 'no-store');
  } else {
    // frame-ancestors nao pode ser aplicado via <meta>; nao injeta script-src para preservar o SHA-256 de dist/index.html
    headers.set('Content-Security-Policy', "frame-ancestors 'none'");
    if (pathname === '/' || pathname === '/index.html' || pathname === '/sw.js') {
      headers.set('Cache-Control', 'no-cache');
    }
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function jsonErrorResponse(status, error, extraHeaders = {}) {
  return applySecurityHeaders(
    new Response(JSON.stringify({ ok: false, error }), {
      status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...extraHeaders
      }
    }),
    { isErrorJson: true }
  );
}

export async function handleRequest(request, env) {
  const url = new URL(request.url);
  const method = String(request.method || 'GET').toUpperCase();

  if (isBlockedProbePath(url.pathname)) {
    return jsonErrorResponse(403, 'FORBIDDEN_PROBE');
  }

  if (method !== 'GET' && method !== 'HEAD') {
    return jsonErrorResponse(405, 'METHOD_NOT_ALLOWED', { Allow: 'GET, HEAD' });
  }

  if (!env || !env.ASSETS || typeof env.ASSETS.fetch !== 'function') {
    console.error(JSON.stringify({
      message: 'assets binding unavailable',
      method,
      path: url.pathname
    }));
    return jsonErrorResponse(503, 'ASSETS_UNAVAILABLE');
  }

  try {
    const assetResponse = await env.ASSETS.fetch(request);
    return applySecurityHeaders(assetResponse, { pathname: url.pathname });
  } catch (err) {
    console.error(JSON.stringify({
      message: 'assets fetch failed',
      method,
      path: url.pathname,
      error: err instanceof Error ? err.message : String(err)
    }));
    return jsonErrorResponse(503, 'ASSETS_FETCH_FAILED');
  }
}

export default {
  async fetch(request, env) {
    return handleRequest(request, env);
  }
};
