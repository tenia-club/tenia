// 오프라인 캐시. 앱을 고쳐서 올릴 때마다 CACHE 버전을 올린다.
const CACHE = 'tenia-v10';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/logo.jpg',
  'js/store.js',
  'js/core/time.js', 'js/core/rng.js', 'js/core/score.js', 'js/core/stats.js', 'js/core/ranking.js',
  'js/core/partners.js', 'js/core/schedule.js', 'js/core/session-ops.js', 'js/core/roster.js', 'js/core/fees.js', 'js/core/levels.js', 'js/core/import.js', 'js/ui/tab-fees.js', 'js/core/pin.js',
  'js/ui/app.js', 'js/ui/picker.js', 'js/ui/util.js', 'js/ui/tab-members.js', 'js/ui/tab-records.js',
  'js/ui/tab-bracket.js', 'js/ui/tab-partners.js', 'js/ui/share-image.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  // 새 버전은 기다림 상태로 둔다. 앱이 "지금 적용"을 누를 때 넘어간다.
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname.includes('/tests/')) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
