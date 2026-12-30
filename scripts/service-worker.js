// The template of public/sw.js. `npm run build` fills in the two values below, so every release has a cache of its own.
const VERSION = "__VERSION__";
const FILES = /*__FILES__*/ [];
const PAGES = /*__PAGES__*/ [];

const CACHE = `deceng-${VERSION}`;
// Next.js asks for the data of a page with a header, at the address of the page. Both need a place in the cache.
const dataKey = (path) => `${path}?__rsc`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(FILES);
      await Promise.all(
        PAGES.map(async (path) => {
          const [page, data] = await Promise.all([fetch(path, { cache: "reload" }), fetch(path, { cache: "reload", headers: { RSC: "1" } })]);
          if (!page.ok || !data.ok) throw new Error(`Could not store ${path}`);
          await Promise.all([cache.put(path, page), cache.put(dataKey(path), data)]);
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = (await caches.keys()).filter((name) => name.startsWith("deceng-") && name !== CACHE);
      // The release before this one stays for tabs that are still open on it.
      await Promise.all(names.slice(0, -1).map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

async function fromNetworkFirst(request, key) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok && !response.redirected) await cache.put(key, response.clone());
    return response;
  } catch (error) {
    const stored = await cache.match(key, { ignoreVary: true });
    if (stored) return stored;
    if (request.mode === "navigate") {
      const home = await cache.match("/", { ignoreVary: true });
      if (home) return home;
    }
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Only reads from this site. Anything else, account requests included, goes past the cache.
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname === "/sw.js" || url.pathname.startsWith("/auth/")) return;

  if (request.mode === "navigate") {
    if (PAGES.includes(url.pathname)) event.respondWith(fromNetworkFirst(request, url.pathname));
    return;
  }
  if (request.headers.get("RSC") === "1") {
    if (PAGES.includes(url.pathname)) {
      // Prefetched data may be only a part of the page, so it does not replace what is stored.
      if (request.headers.has("Next-Router-Prefetch")) event.respondWith(fetch(request).catch(async () => (await caches.match(dataKey(url.pathname), { ignoreVary: true })) ?? Response.error()));
      else event.respondWith(fromNetworkFirst(request, dataKey(url.pathname)));
    }
    return;
  }
  // These files have a hash or a version in their address, so a stored copy is never out of date.
  event.respondWith(
    (async () => {
      const stored = await caches.match(request, { ignoreVary: true });
      if (stored) return stored;
      const response = await fetch(request);
      if (response.ok && url.pathname.startsWith("/pdfjs/")) await (await caches.open(CACHE)).put(request, response.clone());
      return response;
    })(),
  );
});
