// Sieć najpierw (aktualizacje od razu), pamięć podręczna gdy brak zasięgu. Dane użytkownika są w IndexedDB, nie tutaj.
const CACHE = 'home-finance-v3-shops';
const ASSETS = ['./', 'index.html', 'manifest.webmanifest', 'css/styles.css', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/db.js', 'js/ui.js', 'js/charts.js',
  ...['util', 'categories', 'categorize', 'shops', 'csv', 'importer', 'loans', 'finance', 'backup', 'demo'].map(n => `js/core/${n}.js`),
  ...['dashboard', 'transactions', 'analytics', 'budget', 'home', 'settings', 'import'].map(n => `js/views/${n}.js`)];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(url => new Request(new URL(url, self.registration.scope), { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('home-finance-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
