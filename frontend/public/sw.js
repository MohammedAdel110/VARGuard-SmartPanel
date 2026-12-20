/* VARGuard Smart Panel — Engineer Mobile PWA Service Worker */

const CACHE_NAME = 'varguard-static-v6';
const STATIC_PRECACHE = ['/varguard-icon.svg', '/icon-192.png', '/icon-512.png', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_PRECACHE))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function defaultPathForCategory(category) {
  const cat = String(category || 'GENERAL').toUpperCase();
  if (cat === 'FIRE' || cat === 'MAINTENANCE') return '/mobile?tab=safety';
  if (cat === 'HEALTH') return '/mobile?tab=assets';
  return '/mobile?tab=alerts';
}

function sanitizeInternalUrl(rawUrl, fallback = '/mobile?tab=alerts') {
  if (typeof rawUrl === 'string' && rawUrl.startsWith('/') && !rawUrl.startsWith('//')) {
    try {
      const parsed = new URL(rawUrl, self.location.origin);
      if (parsed.origin === self.location.origin) {
        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
      }
    } catch {
      // fall through to safe fallback
    }
  }
  return fallback;
}

function shouldBypassCache(url, request) {
  if (request.method !== 'GET') return true;
  if (url.origin !== self.location.origin) return true;
  if (request.headers && request.headers.has('Authorization')) return true;
  const p = url.pathname;
  // NEVER cache live API endpoints, WebSockets, uploads, or health checks (strict network-only)
  if (
    p === '/api' ||
    p.startsWith('/api/') ||
    p === '/ws' ||
    p.startsWith('/ws/') ||
    p.startsWith('/uploads/') ||
    p.startsWith('/health')
  ) {
    return true;
  }
  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (shouldBypassCache(url, request)) {
    return;
  }

  // Network-First for HTML document navigations so fresh deployments always load
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() =>
          caches.match('/').then(
            (cached) =>
              cached ||
              new Response(
                '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VARGuard — Offline</title></head><body style="font-family:system-ui,sans-serif;background:#060B18;color:#F1F5F9;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center;padding:24px"><div><h1 style="margin:0 0 8px;font-size:1.25rem">VARGuard Smart Panel Offline</h1><p style="margin:0;opacity:.8;font-size:.875rem">Unable to reach the panel backend. Please check your connection and retry.</p></div></body></html>',
                { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
              ),
          ),
        ),
    );
    return;
  }

  // Cache static hashed Vite assets and icons only on successful 200 responses
  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname === '/varguard-icon.svg' ||
    url.pathname === '/icon-192.png' ||
    url.pathname === '/icon-512.png' ||
    url.pathname === '/manifest.json';

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        });
      }),
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'VARGuard Smart Panel Alert',
    body: 'New notification received from panel.',
    category: 'GENERAL',
    severity: 'INFO',
    url: '/mobile?tab=alerts',
    tag: 'varguard-alert',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        const category = String(parsed.category || 'GENERAL').toUpperCase();
        const severity = String(parsed.severity || 'INFO').toUpperCase();
        const defaultUrl = defaultPathForCategory(category);
        const isFirePush = category === 'FIRE';
        const baseTag = String(parsed.tag || `varguard-${category.toLowerCase()}`);
        const uniqueTag = isFirePush
          ? `${baseTag}-${parsed.id || Date.now()}`
          : baseTag;
        payload = {
          title: String(parsed.title || payload.title),
          body: String(parsed.message || parsed.body || payload.body),
          category,
          severity,
          url: sanitizeInternalUrl(parsed.url, defaultUrl),
          tag: uniqueTag,
        };
      }
    } catch {
      try {
        const text = event.data.text();
        if (text) payload.body = text;
      } catch {
        // fallback defaults
      }
    }
  }

  const isCritical = payload.category === 'FIRE' || payload.severity === 'CRITICAL';
  const vibrate = isCritical ? [500, 150, 500, 150, 500, 150, 700] : [180, 80, 180];

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag: payload.tag,
        renotify: isCritical,
        requireInteraction: isCritical,
        silent: false,
        timestamp: Date.now(),
        vibrate,
        data: {
          url: payload.url,
          category: payload.category,
          severity: payload.severity,
        },
      }),
      payload.category === 'FIRE'
        ? self.clients
            .matchAll({ type: 'window', includeUncontrolled: true })
            .then((clients) => {
              for (const client of clients) {
                try {
                  const parsed = new URL(client.url);
                  if (parsed.origin === self.location.origin && parsed.pathname.startsWith('/mobile')) {
                    client.postMessage({ type: 'VARGUARD_FIRE_PUSH', url: payload.url });
                  }
                } catch {
                  // ignore
                }
              }
            })
            .catch(() => undefined)
        : Promise.resolve(),
    ]),
  );
});

async function focusAndRouteClient(client, targetUrl, targetPath) {
  let activeClient = client;

  // Check if the open client is already on /mobile (same SPA route; only ?tab= differs).
  // Avoiding client.navigate() on an already-open /mobile client prevents a full document reload,
  // preserving the unlocked Web AudioContext so the fire alarm siren plays automatically!
  let isAlreadyOnMobilePath = false;
  try {
    const currentParsed = new URL(activeClient.url);
    const targetParsed = new URL(targetUrl);
    isAlreadyOnMobilePath =
      currentParsed.origin === targetParsed.origin &&
      currentParsed.pathname.replace(/\/+$/, '') === targetParsed.pathname.replace(/\/+$/, '');
  } catch {
    isAlreadyOnMobilePath = false;
  }

  let postedViaSpa = false;
  if (isAlreadyOnMobilePath) {
    if ('focus' in activeClient) {
      try {
        await activeClient.focus();
      } catch {
        // ignore focus errors
      }
    }
    try {
      activeClient.postMessage({ type: 'VARGUARD_NAVIGATE', url: targetPath });
      postedViaSpa = true;
    } catch {
      postedViaSpa = false;
    }
  }

  // Only call client.navigate() when the client is on a different path OR postMessage failed
  const needsNavigate =
    'navigate' in activeClient && activeClient.url !== targetUrl && !postedViaSpa;

  if (needsNavigate) {
    try {
      const navigated = await activeClient.navigate(targetUrl);
      if (navigated) {
        activeClient = navigated;
      }
    } catch {
      // Some standalone PWA browsers disallow or fail client.navigate(); postMessage handles routing
    }
    if ('focus' in activeClient) {
      try {
        await activeClient.focus();
      } catch {
        // ignore focus errors
      }
    }
    try {
      activeClient.postMessage({ type: 'VARGUARD_NAVIGATE', url: targetPath });
    } catch {
      // ignore postMessage errors
    }
  }

  return activeClient;
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const defaultPath = defaultPathForCategory(data.category);
  const targetPath = sanitizeInternalUrl(data.url, defaultPath);

  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      const mobileClient = clientList.find((client) => {
        try {
          const parsed = new URL(client.url);
          return parsed.origin === self.location.origin && parsed.pathname.startsWith('/mobile');
        } catch {
          return false;
        }
      });

      if (mobileClient) {
        return focusAndRouteClient(mobileClient, targetUrl, targetPath);
      }

      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }

      const fallbackClient = clientList.find((client) => 'focus' in client);
      if (fallbackClient) {
        return focusAndRouteClient(fallbackClient, targetUrl, targetPath);
      }
      return undefined;
    }),
  );
});
