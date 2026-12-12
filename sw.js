// Offline support: serve from cache, refresh the cache in the background.
const CACHE = "tools-v3";
const CORE = [
  "./", "index.html", "css/app.css", "js/app.js", "js/registry.js", "js/ui.js",
  "js/tools/logs.js", "js/tools/json.js", "js/tools/text.js", "js/tools/encode.js", "js/tools/convert.js",
  "js/tools/generate.js", "js/tools/web.js", "js/tools/triage.js", "js/tools/report.js", "js/tools/images.js", "js/tools/multi-diff.js", "js/tools/diff.js", "js/vendor/js-yaml.mjs",
  "assets/icon.svg", "manifest.webmanifest",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      const net = fetch(e.request)
        .then((res) => {
          if (res.ok) cache.put(e.request, res.clone());
          return res;
        })
        .catch(() => hit);
      return hit || net;
    }),
  );
});
