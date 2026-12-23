// インターネットがつながっていないときも、家計簿を開けるようにするしくみ（サービスワーカー）
// ・家計簿のファイルを、このブラウザの中にしまっておきます（家計簿のデータとは別です）
// ・ふだんは新しいファイルを取りに行き、取れなかったときだけ、しまっておいたファイルを使います
// ・ファイルを足したり名前を変えたりしたときは、VERSION の数字を上げてください

const VERSION = 'kakeibo-v16';

const FILES = [
  './',
  'index.html',
  'manifest.json',
  'privacy.html',
  'css/style.css',
  'icons/favicon-32.png',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/allocations.js',
  'js/app.js',
  'js/applock.js',
  'js/assetchart.js',
  'js/assetcalc.js',
  'js/assets.js',
  'js/autobackup.js',
  'js/backup.js',
  'js/calculator.js',
  'js/cards.js',
  'js/categories.js',
  'js/charts.js',
  'js/components.js',
  'js/db.js',
  'js/dom.js',
  'js/money.js',
  'js/piggybank.js',
  'js/records.js',
  'js/savings.js',
  'js/state.js',
  'js/textsize.js',
  'js/theme.js',
  'js/transfers.js',
  'js/views/allocation.js',
  'js/views/assetCharts.js',
  'js/views/assets.js',
  'js/views/backup.js',
  'js/views/cardPayments.js',
  'js/views/cards.js',
  'js/views/categories.js',
  'js/views/charts.js',
  'js/views/comingsoon.js',
  'js/views/fields.js',
  'js/views/lock.js',
  'js/views/home.js',
  'js/views/piggyEdit.js',
  'js/views/piggybank.js',
  'js/views/recordEdit.js',
  'js/views/records.js',
  'js/views/save.js',
  'js/views/savingEdit.js',
  'js/views/settings.js',
  'js/views/transfers.js',
  'js/views/setup.js',
  'js/yearmonth.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // 古いファイルを使わないように、毎回新しく取りに行きます
    await cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // 前のバージョンのしまったファイルを消します
    for (const name of await caches.keys()) {
      if (name !== VERSION) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const response = await fetch(request, { cache: 'no-cache' });
      if (response.ok) cache.put(request, response.clone());
      return response;
    } catch (error) {
      // つながっていないとき：しまっておいたファイルを使います
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const page = await cache.match('index.html');
        if (page) return page;
      }
      throw error;
    }
  })());
});
