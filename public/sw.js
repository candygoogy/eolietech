// Installed only on request from /offline/. No runtime writes: only responses verified by the
// download page are eligible for offline use. The marker changes after a complete download.
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function saved(url) {
  try {
    const marker = await caches.match("/offline-assets.json", { cacheName: "eolietech-offline" });
    const cacheName = marker?.headers.get("X-Tools-Cache");
    if (!cacheName) return;
    const response = await caches.match(url.pathname, { cacheName });
    // The OCR worker reads its engine URLs from location.search. An empty Response.url lets
    // the browser retain the actual request URL instead of replacing it with the cache key.
    if (response && url.search) return new Response(response.body, response);
    return response;
  } catch {
    // Storage can be disabled or evicted. The site still works online.
    return undefined;
  }
}

async function serve(request, url, immutable) {
  if (immutable) return (await saved(url)) ?? fetch(request);
  // Online navigations always see the deployed HTML and its own hashed dependencies.
  try {
    return await fetch(request);
  } catch (error) {
    const response = await saved(url);
    if (response) return response;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.cache === "no-store" || request.headers.has("Range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !/^https?:$/.test(url.protocol) || url.pathname.startsWith("/api/")) return;
  const immutable = /^\/(?:_astro|tessdata)\//.test(url.pathname);
  if (!immutable && request.mode !== "navigate" &&
      !/^\/(?:fonts\/|models\/[^/]+\/manifest\.json$|site\.webmanifest$|(?:apple-touch-icon|icon-[\w-]+|favicon|logo(?:-dark)?)\.)/.test(url.pathname)) return;
  event.respondWith(serve(request, url, immutable));
});
