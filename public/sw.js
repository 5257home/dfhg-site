// 鳳陽儀隊網站 Service Worker：讓網站可以安裝成 App，並在斷線時顯示看過的公開頁面
const CACHE = "dfhg-v4";
const PRIVATE = /^\/(Admin|Attendance|Equipment)(\.html)?$/;   // 內部資料頁不快取

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(["/", "/Common.css", "/auth.js", "/firebase-config.js", "/dfhglogo.png", "/icon-192.png", "/slider.js", "/slides/slide1.jpg"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || PRIVATE.test(url.pathname)) return;
  if (req.mode === "navigate" || /\.(js|css|webmanifest)$/.test(url.pathname)) {
    // 頁面與程式：先抓最新版，斷線才用快取
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match("/"))));
  } else {
    // 圖片、影片、文件：有快取就先用
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => {
      if (res.ok && res.status === 200 && !/\.(mp4|mov|webm)$/i.test(url.pathname)) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});
