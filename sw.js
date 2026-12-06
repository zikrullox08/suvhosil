// SuvHosil service worker: lets the installed app open with weak or no internet.
// Pages: try the network first (so updates show at once), fall back to the saved copy
// after 4 seconds or when offline. Weather: same, so the last forecast still shows.
// Fonts: saved once. Sign-in, bot API, AI and Google/Telegram always go to the network.
const V = "suvhosil-v1";
const SHELL = ["./", "index.html", "app.html", "privacy.html", "favicon.svg", "manifest.webmanifest", "icon-192.png", "icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

function networkFirst(req, waitMs) {
  return caches.open(V).then((cache) => new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done && r) { done = true; resolve(r); } };
    const fromCache = () => cache.match(req, { ignoreSearch: true });
    const timer = setTimeout(() => fromCache().then(finish), waitMs);
    fetch(req).then((r) => {
      clearTimeout(timer);
      if (r && r.ok) cache.put(req, r.clone());
      finish(r);
    }).catch(() => {
      clearTimeout(timer);
      fromCache().then((r) => finish(r || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } })));
    });
  }));
}
function cacheFirst(req) {
  return caches.open(V).then((cache) => cache.match(req).then((hit) => hit || fetch(req).then((r) => {
    if (r && (r.ok || r.type === "opaque")) cache.put(req, r.clone());
    return r;
  })));
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) { e.respondWith(networkFirst(req, 4000)); return; }
  if (url.hostname === "api.open-meteo.com") { e.respondWith(networkFirst(req, 8000)); return; }
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") { e.respondWith(cacheFirst(req)); return; }
  // everything else (bot API, sign-in, AI, Google, Telegram) goes straight to the network
});
