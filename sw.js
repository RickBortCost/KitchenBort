// Service worker: app installabile e consultabile offline.
// Interfaccia: prima la rete, in mancanza la copia salvata. L'API di Claude non passa mai dalla cache.
const CACHE = "kitchenbort-v26";
const SHELL = ["./", "index.html", "style.css", "kitchen.css", "motion.css", "motion.js", "app.js", "ai.js", "logic.js", "pdfplan.js", "foods.js", "chef.js", "diary.js", "sync.js", "sharelist.js", "tips.js", "sweets.js", "cookbook.js", "cook.js", "time.js", "bimby.js", "bimby-ui.js", "sweets-ui.js", "vendor/pdf.min.mjs", "vendor/pdf.worker.min.mjs", "theme-init.js", "vendor/anthropic-sdk.js",
  "fonts/inter-latin-wght-normal.woff2", "fonts/inter-latin-ext-wght-normal.woff2", "icon.svg", "icon-192.png", "icon-512.png", "icon-180.png", "manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  const key = new URL(req.url); key.search = "";
  try {
    const res = await Promise.race([fetch(req), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 4000))]);
    if (res.ok) cache.put(key.href, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(key.href);
    if (hit) return hit;
    throw err;
  }
}
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(networkFirst(e.request));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((cs) => cs[0]?.focus() ?? self.clients.openWindow("./")));
});
