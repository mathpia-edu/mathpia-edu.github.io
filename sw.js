// 서비스 워커: 앱 설치와 빠른 실행(화면 파일 저장)
// 앱 파일을 고쳐서 올릴 때마다 아래 번호를 하나 올려 주세요. (v1 → v2)
const CACHE = 'mathpia-app-v36';
const SHELL = ['./', 'index.html', 'style.css', 'config.js', 'app.js', 'js/api-supabase.js', 'js/vendor/supabase.min.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/logo.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// 앱 화면 파일: 인터넷 먼저, 안 되면 저장본 (고친 내용이 바로 반영되도록)
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
