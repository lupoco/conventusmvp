/* Yalnız kabuğu (HTML/CSS/JS/yazı tipi) önbelleğe alır; veri ve kimlik isteklerine hiç dokunmaz. */
var C = "cv-yon-v1.0";
var SHELL = ["/yonetim/", "/assets/css/cv-base.css?v=1.0", "/assets/css/giris.css?v=1.0", "/assets/css/yonetim.css?v=1.0",
  "/assets/js/tema.js?v=1.0", "/assets/js/cv-config.js?v=1.0", "/assets/vendor/supabase/supabase.js?v=2.118.0",
  "/yonetim/yonetim-i18n.js?v=1.0", "/yonetim/yonetim.js?v=1.0"];
self.addEventListener("install", function (e) { e.waitUntil(caches.open(C).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener("activate", function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== C; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener("fetch", function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;   // Supabase isteklerine dokunma
  e.respondWith(fetch(e.request).then(function (r) { var cp = r.clone(); caches.open(C).then(function (c) { c.put(e.request, cp); }); return r; })
    .catch(function () { return caches.match(e.request); }));
});
