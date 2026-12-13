/* Deadeye Drifter service worker.
 * Cache-first for app assets, network-only for version.json.
 * VERSION and ASSETS are rewritten by tools/bump.mjs on every release. */
const VERSION = '1.7.1';
const CACHE = 'deadeye-' + VERSION;
const ASSETS = [
  /*ASSETS-START*/
  './',
  './css/fonts.css',
  './css/gallery.css',
  './css/main.css',
  './css/ui.css',
  './fonts/LICENSE-PixelifySans.txt',
  './fonts/LICENSE-PressStart2P.txt',
  './fonts/pixelify-sans-latin-400-normal.woff2',
  './fonts/pixelify-sans-latin-700-normal.woff2',
  './fonts/press-start-2p-latin-400-normal.woff2',
  './gallery.html',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './index.html',
  './js/data/art.js',
  './js/data/balance.js',
  './js/data/bossart.js',
  './js/data/economy.js',
  './js/data/enemies.js',
  './js/data/foeart.js',
  './js/data/foes.js',
  './js/data/liveops.js',
  './js/data/loot.js',
  './js/data/map.js',
  './js/data/perks.js',
  './js/data/rarity.js',
  './js/data/sprites.js',
  './js/data/styles.js',
  './js/engine/audio.js',
  './js/engine/color.js',
  './js/engine/font.js',
  './js/engine/fx.js',
  './js/engine/input.js',
  './js/engine/music.js',
  './js/engine/pixel.js',
  './js/gallery/arena.js',
  './js/gallery/gallery.js',
  './js/gallery/scenes.js',
  './js/gallery/uikit.js',
  './js/lab/lab.js',
  './js/main.js',
  './js/meta/economy.js',
  './js/meta/gear.js',
  './js/meta/liveops.js',
  './js/meta/save.js',
  './js/meta/saveio.js',
  './js/run/abilities.js',
  './js/run/ai.js',
  './js/run/bossfx.js',
  './js/run/bounty.js',
  './js/run/foes.js',
  './js/run/perkfx.js',
  './js/run/render.js',
  './js/run/stage.js',
  './js/run/world.js',
  './js/ui/casino.js',
  './js/ui/dom.js',
  './js/ui/ecoui.js',
  './js/ui/gearui.js',
  './js/ui/howto.js',
  './js/ui/hub.js',
  './js/ui/icons.js',
  './js/ui/liveui.js',
  './js/ui/loading.js',
  './js/ui/mapscene.js',
  './js/ui/runui.js',
  './js/ui/screens.js',
  './js/ui/smith.js',
  './js/ui/tips.js',
  './js/ui/town.js',
  './js/ui/townart.js',
  './js/ui/worldmap.js',
  './js/update.js',
  './js/version.js',
  './lab.html',
  './manifest.json',
  /*ASSETS-END*/
];

self.addEventListener('install', (event) => {
  // Fetch every asset fresh from the network (bypass HTTP cache) so a new
  // release never precaches stale files. Do NOT skipWaiting here: the page
  // decides when to activate (UPDATE NOW), so a run is never interrupted.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(ASSETS.map(async (url) => {
      const res = await fetch(new Request(url, { cache: 'reload' }));
      if (!res.ok) throw new Error('precache failed: ' + url + ' ' + res.status);
      await cache.put(url, res);
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('deadeye-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SKIP_WAITING') self.skipWaiting();
  if (msg.type === 'GET_VERSION' && event.ports[0]) event.ports[0].postMessage({ version: VERSION });
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // version.json: always network, never cached.
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(fetch(req, { cache: 'no-store' }).catch(() =>
      new Response('{"offline":true}', { status: 503, headers: { 'Content-Type': 'application/json' } })));
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    let hit = await cache.match(req, { ignoreSearch: true });
    if (!hit && req.mode === 'navigate') hit = await cache.match('./index.html');
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch (e) {
      if (req.mode === 'navigate') {
        const fallback = await cache.match('./index.html');
        if (fallback) return fallback;
      }
      throw e;
    }
  })());
});
