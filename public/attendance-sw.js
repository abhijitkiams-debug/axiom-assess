// Opens the attendance page without signal (time-and-exit FR-C3). It touches that one page and nothing else, and stores no page with anyone's details.
const PAGE = "/attendance-offline.html", STORE = "attendance-1", PATIENCE = 8000;
const kept = () => caches.match(PAGE, { cacheName: STORE });

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(STORE).then((c) => c.add(new Request(PAGE, { cache: "reload" }))));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(Promise.all([self.clients.claim(), caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith("attendance-") && k !== STORE).map((k) => caches.delete(k))))]));
});
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate" || e.request.method !== "GET" || new URL(e.request.url).pathname !== "/my/attendance") return;
  const online = fetch(e.request).then((r) => (r.status >= 502 ? Promise.reject(new Error("down")) : r));
  // Signal too weak to answer is no signal.
  const slow = new Promise((_, no) => setTimeout(no, PATIENCE));
  e.respondWith(Promise.race([online, slow]).catch(async () => (await kept()) ?? online));
});
