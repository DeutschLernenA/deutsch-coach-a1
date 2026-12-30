const CACHE = 'deutsch-coach-a1-v5-vocabulary-tab-fix';
const CORE = [
  './', './index.html', './manifest.webmanifest', './styles.css',
  './assets/icon.svg',
  './data-safety.js', './study-engine.js', './app.js', './phase2.js', './vocabulary-engine.js', './anki.js',
  './data/diagnostic.json', './data/lessons-a1.json', './data/roadmap.json',
  './data/explanations.json', './data/curriculum-a1-c1.json', './data/content-manifest.json',
  './data/lessons-expanded-batch1.json', './data/lessons-expanded-batch2.json',
  './data/anki-full-00.txt', './data/anki-full-01.txt', './data/anki-full-02.txt',
  './data/anki-full-03.txt', './data/anki-full-04.txt', './data/anki-full-05.txt'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('deutsch-coach-a1-') && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type !== 'opaque') await cache.put(request, response.clone());
      return response;
    } catch (error) {
      if (request.mode === 'navigate') {
        const shell = await cache.match('./index.html');
        if (shell) return shell;
      }
      return new Response('Tài nguyên chưa được lưu offline. Hãy mở ứng dụng khi có mạng để tải trước.', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }
  })());
});
