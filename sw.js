// Lets the site open without signal. It keeps a copy of the site's own files and nothing else:
// accounts and comic data are never stored here.
const NAME = "comic-stash-4";
const FILES = ["./", "style.css", "app.js", "profile.js", "accounts.js", "viewer.js", "recommend.js", "reading.js", "manifest.webmanifest", "fonts/bangers.woff2", "fonts/comic-neue-bold.woff2", "icons/192.png"];
const known = new Set(FILES.map(f => new URL(f, self.location).href));

let weakUntil = 0; // after one slow answer, stop waiting for the rest of the page

self.addEventListener("install", e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith("comic-stash-") && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url), key = url.origin + url.pathname;
  if (e.request.method !== "GET" || !known.has(key)) return;
  e.respondWith((async () => {
    const cache = await caches.open(NAME), saved = await cache.match(key);
    // Newest copy first. With a weak signal, give up after 2 seconds and use the saved one.
    const fresh = fetch(e.request).then(r => { if (r.ok && !r.redirected) e.waitUntil(cache.put(key, r.clone())); return r; });
    if (!saved) return fresh;
    fresh.catch(() => {});
    if (Date.now() < weakUntil) return saved;
    let done = false; fresh.finally(() => { done = true; }).catch(() => {});
    return Promise.race([fresh.then(r => r.ok ? r : saved, () => saved), new Promise(r => setTimeout(() => { if (!done) weakUntil = Date.now() + 20000; r(saved); }, 2000))]);
  })());
});
