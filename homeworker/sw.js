// Offline und schneller: Programmteile kommen aus dem Speicher (ihre Namen ändern sich mit jeder Version),
// Seiten zuerst frisch aus dem Netz, bei schlechtem Empfang nach 2,5 Sekunden aus dem Speicher.
const CACHE = 'homeworker-v2', BASE = '/homeworker/';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k); await self.clients.claim(); })()));
const trim = async (c) => { const ks = await c.keys(); if (ks.length > 160) for (const k of ks.slice(0, ks.length - 160)) await c.delete(k); };
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(BASE) || /version\.json|drucker\.sh|sw\.js|\/edge\//.test(u.pathname)) return;
  if (/\/_next\/static\/|\.(png|svg|woff2?)$|demo-glyphs/.test(u.pathname)) {
    e.respondWith((async () => { const c = await caches.open(CACHE), hit = await c.match(r); if (hit) return hit; const n = await fetch(r); if (n.ok) { await c.put(r, n.clone()); trim(c); } return n; })()); return;
  }
  if (r.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE), key = u.pathname.endsWith('/') ? u.pathname : `${u.pathname}/`;
      const net = fetch(r).then((n) => { if (n.ok) c.put(key, n.clone()); return n; }), hit = await c.match(key);
      if (!hit) return net.catch(async () => (await c.match(BASE)) || Response.error());
      return Promise.race([net.catch(() => hit), new Promise((s) => setTimeout(() => s(hit), 2500))]);
    })());
  }
});

self.addEventListener('push', (event) => {
  let data = { title: 'Hausaufgaben', body: '' , url: '/' };
  try { data = { ...data, ...event.data.json() }; } catch {}
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body, icon: '/homeworker/icon-192.png', badge: '/homeworker/icon-192.png', data: { url: data.url },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let url = event.notification.data?.url || '/homeworker/';
  if (url.startsWith('/') && !url.startsWith('/homeworker')) url = '/homeworker' + url;
  event.waitUntil(clients.matchAll({ type: 'window' }).then((list) => {
    for (const c of list) if ('focus' in c) { c.navigate(url); return c.focus(); }
    return clients.openWindow(url);
  }));
});
