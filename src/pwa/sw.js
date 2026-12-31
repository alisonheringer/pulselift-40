// @ts-check
const sw = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));
const CACHE_NAME = 'pulselift40-shell-__BUILD_HASH__';
const NETWORK_TIMEOUT_MS = 3000;
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
];

/**
 * @param {Request} request
 * @param {number} timeoutMs
 * @returns {Promise<Response>}
 */
function fetchWithTimeout(request, timeoutMs) {
  if (typeof AbortController === 'undefined') {
    return fetch(request);
  }
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timerId));
}

sw.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
});

sw.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    sw.skipWaiting();
  }
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => sw.clients.claim())
  );
});

/**
 * Normaliza a chave de cache para evitar explosao do Cache Storage por query strings (?v=...).
 * @param {Request} req
 * @param {URL} url
 * @returns {string}
 */
function getNormalizedCacheKey(req, url) {
  if (req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/')) {
    return './index.html';
  }
  return `${url.origin}${url.pathname}`;
}

/**
 * Garante que apenas respostas 200 da mesma origem (nunca redirects/HTML do Cloudflare Access) entrem no cache.
 * @param {Response | null | undefined} res
 * @param {string} cacheKey
 * @returns {boolean}
 */
function isCacheableSameOriginResponse(res, cacheKey) {
  if (!res || !res.ok || res.status !== 200) return false;
  if (res.redirected) return false;
  if (res.type && res.type !== 'basic' && res.type !== 'default') return false;
  if (res.url) {
    try {
      const finalUrl = new URL(res.url);
      if (finalUrl.origin !== sw.location.origin) return false;
      if (finalUrl.pathname.startsWith('/cdn-cgi/')) return false;
    } catch {
      return false;
    }
  }
  if (cacheKey === './index.html' && res.headers && typeof res.headers.get === 'function') {
    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('text/html')) return false;
  }
  return true;
}

sw.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Nunca faz cache de APIs do Google Apps Script, Google Sheets ou endpoints internos do Cloudflare Access
  if (
    url.hostname.includes('script.google.com')
    || url.hostname.includes('script.googleusercontent.com')
    || url.hostname.includes('docs.google.com')
    || url.pathname.startsWith('/cdn-cgi/')
  ) {
    return;
  }

  const isSameOrigin = url.origin === sw.location.origin;
  if (!isSameOrigin) return;

  const cacheKey = getNormalizedCacheKey(req, url);

  // Network-first com timeout de 3s para navegacoes HTML da mesma origem (so cacheia resposta 200 nao-redirecionada)
  if (cacheKey === './index.html') {
    event.respondWith(
      fetchWithTimeout(req, NETWORK_TIMEOUT_MS)
        .then((res) => {
          if (isCacheableSameOriginResponse(res, cacheKey)) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(cacheKey).then((fallback) => fallback || new Response('', { status: 503, statusText: 'Offline' })))
    );
    return;
  }

  // Stale-while-revalidate para ativos locais do app offline-first com chave normalizada (sem query string)
  event.respondWith(
    caches.match(cacheKey).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (isCacheableSameOriginResponse(res, cacheKey)) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached || new Response('', { status: 503, statusText: 'Offline' }));
      return cached || networkFetch;
    })
  );
});
