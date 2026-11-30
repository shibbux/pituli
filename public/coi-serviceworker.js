/* eslint-disable no-restricted-globals */
/**
 * Pituli Cross-Origin Isolation fallback Service Worker.
 * Automatically injects COOP/COEP headers on static hosts that do not configure
 * custom HTTP response headers, enabling SharedArrayBuffer and the browser Node.js runtime.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') {
    return;
  }

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Only add isolation headers to same-origin requests (never interfere with external APIs or CDNs)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Skip GitHub OAuth callback so window.opener.postMessage continues working
  if (url.pathname.startsWith('/auth/github/callback')) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((response) => {
        if (response.status === 0 || response.type === 'opaque') {
          return response;
        }
        const headers = new Headers(response.headers);
        headers.set('Cross-Origin-Opener-Policy', 'same-origin');
        headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
        headers.set('Cross-Origin-Resource-Policy', 'cross-origin');

        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      })
      .catch((err) => {
        throw err;
      })
  );
});
