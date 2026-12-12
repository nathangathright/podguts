const prefix = "pod-guts-shell-";
const version = prefix + "__BUILD_ID__";
const assets = new Set(__SHELL_FILES__);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll([...assets].map(path => new Request(path, { cache: "reload" })))));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== version) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  const home = req.mode === "navigate" && url.pathname === "/";
  if (home || (assets.has(url.pathname) && !url.search)) {
    // Module and font requests can send Origin. The precached public files
    // are identical for every request, including behind a Vary: Origin proxy.
    event.respondWith(caches.open(version).then(async cache =>
      (await cache.match(url.pathname, { ignoreVary: true })) || fetch(req)));
  }
});
