/* Service worker: makes the site installable and usable offline.
 * Network-first for same-origin GET requests, so updates show up immediately;
 * the cached copy is used only when the network fails. Every built file is precached so the app
 * works offline right after install; the list is generated at build time (tests/sw-shell.test.ts). GitHub API calls are not touched. */

const sw = self as unknown as ServiceWorkerGlobalScope;

const CACHE = "__CACHE__";
const ART = "watchlist-backdrops-v1";

// TMDB image paths are content-specific. Never persist opaque responses or API requests.
async function backdrop(req: Request): Promise<Response> {
  const cache = await caches.open(ART).catch(() => undefined);
  const hit = await cache?.match(req).catch(() => undefined);
  if (hit) return hit;
  const response = await fetch(req);
  if (cache && response.ok && response.headers.get("content-type")?.startsWith("image/")) {
    try {
      await cache.put(req, response.clone());
      const keys = await cache.keys();
      await Promise.all(keys.slice(0, Math.max(0, keys.length - 24)).map(key => cache.delete(key)));
    } catch { /* Still display the network response if storage is unavailable. */ }
  }
  return response;
}
// Filled in at build time from the Vite output (tools/sw-shell.ts via vite.config.ts); hashed names change every release.
const SHELL: string[] = ["__SHELL__"];

sw.addEventListener("install", (e: ExtendableEvent) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => sw.skipWaiting()));
});

sw.addEventListener("activate", (e: ExtendableEvent) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("watchlist-") && k !== CACHE && k !== ART).map((k) => caches.delete(k))))
      .then(() => sw.clients.claim())
  );
});

sw.addEventListener("fetch", (e: FetchEvent) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (req.destination === "image" && req.mode === "cors" && url.origin === "https://image.tmdb.org" &&
      !url.search && /^\/t\/p\/w1280\/[\w-]+\.(jpg|png|webp)$/.test(url.pathname)) {
    e.respondWith(backdrop(req));
    return;
  }
  if (url.origin !== sw.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || Response.error()))
  );
});
