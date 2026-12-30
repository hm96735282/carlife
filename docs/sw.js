// build.py が作るファイル。通信なしでも開けるように、画面のファイルを端末に保存する
const PREFIX = 'carlife-', CACHE = PREFIX + 'dbeb1b23aa2d';
const FILES = ["./", "icons/carlife-180.png", "icons/carlife-192.png", "icons/carlife-512.png", "js/app.js", "js/charts.js", "js/fuel.js", "js/guess.js", "js/kakeibo.js", "js/pack.js", "js/paper.js", "js/service.js", "js/store.js", "manifest.webmanifest", "style.css"];
const fill = () => caches.open(CACHE).then((c) => c.addAll(FILES.map((u) => new Request(u, { cache: 'reload' }))));
self.addEventListener('install', (e) => {
  e.waitUntil(fill().then(() => self.skipWaiting()));
});
// 同じ場所に置いた、ほかのアプリの保存分は消さない
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const page = e.request.mode === 'navigate',
    hit = caches.open(CACHE).then((c) => c.match(page ? './' : e.request));
  e.respondWith(hit.then((r) => r || fetch(e.request)));
  // 同じ場所のほかのアプリに保存分を消されていたら、開いたときに入れ直す
  if (page) e.waitUntil(hit.then((r) => r || fill()).catch(() => {}));
});
