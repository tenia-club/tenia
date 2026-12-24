// 오프라인 캐시. 앱을 고쳐서 올릴 때마다 CACHE 버전을 올린다.
const CACHE = 'tenia-v31';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/logo.jpg', 'icons/croc.png',
  'js/store.js', 'js/cloud.js', 'js/sync.js', 'js/mirror.js', 'js/viewer.js', 'js/firebase-config.js',
  'js/core/time.js', 'js/core/rng.js', 'js/core/score.js', 'js/core/stats.js', 'js/core/ranking.js',
  'js/core/partners.js', 'js/core/schedule.js', 'js/core/session-ops.js', 'js/core/roster.js', 'js/core/fees.js', 'js/core/export.js', 'js/core/xlsx.js', 'js/core/levels.js', 'js/core/import.js', 'js/core/merge.js', 'js/core/pieces.js', 'js/ui/tab-fees.js', 'js/core/pin.js',
  'js/ui/app.js', 'js/ui/picker.js', 'js/ui/util.js', 'js/ui/tab-members.js', 'js/ui/tab-records.js',
  'js/ui/tab-bracket.js', 'js/ui/tab-partners.js', 'js/ui/characters.js', 'js/ui/share-image.js', 'js/ui/export.js', 'js/ui/saver.js', 'js/ui/walk.js',
];

self.addEventListener('install', (e) => {
  // 브라우저가 10분쯤 갖고 있는 옛 파일이 새 버전에 섞이지 않게 인터넷에서 새로 받는다
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
  // 새 버전은 기다림 상태로 둔다. 앱이 "지금 적용"을 누를 때 넘어간다.
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // 귀여운 글꼴(Google Fonts)은 한 번 받으면 저장해 두고 인터넷이 없어도 쓴다
  // Firebase 프로그램 파일(주소에 버전이 들어 있어 내용이 안 바뀜)도 같다
  if (url.host === 'fonts.googleapis.com' || url.host === 'fonts.gstatic.com' || (url.host === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'))) {
    e.respondWith(caches.open(CACHE).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((res) => { if (res.ok || res.type === 'opaque') c.put(e.request, res.clone()); return res; }).catch(() => hit))));
    return;
  }
  if (url.origin !== location.origin || url.pathname.includes('/tests/')) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
