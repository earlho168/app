// 極簡無痛記帳 service worker（v76）
// 策略：頁面 network-first（連網永遠拿最新版，不會被舊快取卡住），
// 成功時更新離線快取；離線時用最後一次成功載入的版本。
// 之後只換 index.html 也沒關係，離線快取會在下次連網開啟時自動跟上。
const CACHE = 'easy-ledger-v76';
const PRECACHE = ['./manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-180.png'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 逐個加，缺一個圖示不讓整個安裝失敗
    await Promise.allSettled(PRECACHE.map((u) => cache.add(u)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isPage = req.mode === 'navigate' ||
    (req.headers.get('accept') || '').includes('text/html');

  if (isPage) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          cache.put(req, fresh.clone());
          // 也存一份固定鍵，離線用資料夾網址或 index.html 開都找得到
          cache.put(new URL('./index.html', self.registration.scope), fresh.clone());
        }
        return fresh;
      } catch (e) {
        const hit = (await cache.match(req, { ignoreSearch: true })) ||
          (await cache.match(new URL('./index.html', self.registration.scope))) ||
          (await cache.match(new URL('./', self.registration.scope)));
        if (hit) return hit;
        throw e;
      }
    })());
    return;
  }

  // manifest / 圖示：先給快取，背景更新
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    const network = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => hit);
    return hit || network;
  })());
});
