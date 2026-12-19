/// <reference lib="webworker" />

const CACHE_NAME = 'ntsm-url-v6';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const STATIC_ASSETS = [
    '/surl/',
    '/surl/index.html',
    '/surl/404.html',
    '/surl/report.html',
    '/surl/static-config.js',
    '/surl/static-api.js',
    '/surl/boot-fallback.js',
    '/surl/favicon.svg',
    '/surl/manifest.json',
    '/surl/og-image.svg',
    '/surl/og-image.png',
    '/surl/icon-192.png',
    '/surl/icon-512.png',
    '/surl/robots.txt',
    '/surl/sitemap.xml',
];

function isCacheable(url) {
    return url.protocol === 'http:' || url.protocol === 'https:';
}

function isApiCall(url) {
    return (
        url.hostname.includes('script.google.com') ||
        url.hostname.includes('script.googleusercontent.com')
    );
}

function isRuntimeConfig(url) {
    return url.pathname === '/surl/static-config.js';
}

async function putWithTimestamp(cache, request, response) {
    const headers = new Headers(response.headers);
    headers.set('x-ntsm-cache-time', String(Date.now()));
    const body = await response.clone().blob();
    await cache.put(
        request,
        new Response(body, {
            status: response.status,
            statusText: response.statusText,
            headers,
        }),
    );
}

async function safeCachePut(cache, request, response) {
    try {
        await putWithTimestamp(cache, request, response);
    } catch (error) {
        console.warn('[sw] cache write skipped:', error);
    }
}

async function matchFresh(cache, request) {
    const cached = await cache.match(request);
    if (!cached) return null;

    const cachedAt = Number(cached.headers.get('x-ntsm-cache-time') || '0');
    if (!cachedAt || Date.now() - cachedAt > CACHE_TTL_MS) {
        await cache.delete(request);
        return null;
    }

    return cached;
}

async function fallbackNavigation(cache, request, url) {
    const cached = await matchFresh(cache, request);
    if (cached) return cached;

    if (url.pathname.startsWith('/surl/') && url.pathname !== '/surl/') {
        return (
            (await matchFresh(cache, '/surl/404.html')) ||
            (await matchFresh(cache, '/surl/index.html')) ||
            Response.error()
        );
    }

    return (
        (await matchFresh(cache, '/surl/index.html')) ||
        (await matchFresh(cache, '/surl/404.html')) ||
        Response.error()
    );
}

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)));
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            const keys = await caches.keys();
            await Promise.all(
                keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
            );
            const cache = await caches.open(CACHE_NAME);
            const requests = await cache.keys();
            await Promise.all(requests.map((request) => matchFresh(cache, request)));
        })(),
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;

    const url = new URL(event.request.url);

    if (url.origin !== self.location.origin || !url.pathname.startsWith('/surl/')) return;
    if (!isCacheable(url) || isApiCall(url)) return;

    if (isRuntimeConfig(url)) {
        event.respondWith(
            caches.open(CACHE_NAME).then(async (cache) => {
                try {
                    const response = await fetch(event.request);
                    if (response.ok) {
                        await safeCachePut(cache, event.request, response);
                    }
                    return response;
                } catch (_) {
                    return (await matchFresh(cache, event.request)) || Response.error();
                }
            }),
        );
        return;
    }

    if (event.request.mode === 'navigate') {
        event.respondWith(
            fetch(event.request)
                .then(async (response) => {
                    if (response.ok) {
                        const cache = await caches.open(CACHE_NAME);
                        await safeCachePut(cache, event.request, response);
                    }
                    return response;
                })
                .catch(async () => {
                    const cache = await caches.open(CACHE_NAME);
                    return fallbackNavigation(cache, event.request, url);
                }),
        );
        return;
    }

    event.respondWith(
        caches.open(CACHE_NAME).then(async (cache) => {
            const cached = await matchFresh(cache, event.request);
            if (cached) return cached;

            try {
                const response = await fetch(event.request);
                if (response.ok && isCacheable(url)) {
                    await safeCachePut(cache, event.request, response);
                }
                return response;
            } catch (_) {
                return (await matchFresh(cache, event.request)) || Response.error();
            }
        }),
    );
});
