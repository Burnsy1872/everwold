/* Network-first: online always gets current files; offline serves the last good
   copy. Only same-origin GETs are cached; Supabase and Strava are left alone. */

const CACHE = "everwold-v50";

const SHELL = [
  "./",
  "index.html",
  "css/base.css?v=45",
  "js/config.js?v=45",
  "js/auth.js?v=45",
  "js/strava.js?v=45",
  "js/account.js?v=45",
  "js/app.js?v=45",
  "data/content.json",
  "assets/fonts/fonts.css?v=45",
  "assets/fonts/alegreya-400.woff2",
  "assets/fonts/alegreya-400-italic.woff2",
  "assets/fonts/alegreya-500.woff2",
  "assets/fonts/alegreya-600.woff2",
  "assets/fonts/cinzel-600.woff2",
  "assets/fonts/cinzel-700.woff2",
  "assets/fonts/cinzel-decorative-700.woff2",
  "assets/fonts/eb-garamond-400.woff2",
  "assets/fonts/eb-garamond-400-italic.woff2",
  "assets/fonts/eb-garamond-600.woff2",
  "assets/icon.svg",
  "assets/icon-192.png",
  "assets/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request, { cache: "reload" })
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") {
          return (await caches.match("index.html")) ?? Response.error();
        }
        return Response.error();
      }),
  );
});
