// Service worker: để mở được app khi mất mạng. Network-first nên online luôn là bản mới nhất,
// cập nhật code không cần người dùng cài lại. Không bao giờ cache /api/pf (dữ liệu và phiên đăng nhập).
const CACHE = 'famfin-shell-v6';
const SHELL = ['/', '/parser.js', '/habits.js', '/md.js','/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  const cachedCopy = () => caches.match(req.mode === 'navigate' ? '/' : req, { ignoreSearch: true });
  // Mạng chậm quá 3 giây thì mở ngay bản đã lưu (lần sau có bản mới nhờ cập nhật nền)
  const slow = new Promise((resolve) => setTimeout(() => resolve(cachedCopy().then((r) => r || new Promise(() => {}))), 3000));
  e.respondWith(
    Promise.race([fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          // Mọi trang điều hướng (kể cả /index.html) dùng chung một bản '/'
          caches.open(CACHE).then((c) => c.put(req.mode === 'navigate' ? '/' : req, copy));
        }
        return res;
      })
      .catch(() => cachedCopy()), slow])
  );
});

// Thông báo đẩy: hiện thông báo, báo cho các tab đang mở tự làm mới, chạm vào thì mở đúng màn.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'FamFin', {
      body: d.body || '',
      icon: '/icons/icon-192.png',
      tag: d.tag || undefined,
      renotify: !!d.tag,
      data: { url: d.url || '/' },
    }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => cs.forEach((c) => c.postMessage({ type: 'push' }))),
  ]));
});

// Thử hiện thông báo ngay tại máy (không qua máy chủ/Apple): phân biệt lỗi cài đặt iPhone với lỗi gửi push.
self.addEventListener('message', (e) => {
  const m = e.data || {};
  if (m.type !== 'local-test') return;
  e.waitUntil(new Promise((resolve) => setTimeout(resolve, Math.min(Number(m.delay) || 0, 8000))).then(() =>
    self.registration.showNotification('Thông báo thử (tại máy)', { body: 'Nếu bạn thấy dòng này thì iPhone đã cho phép hiện thông báo 👍', icon: '/icons/icon-192.png', tag: 'local-test' })
  ));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
      const c = cs.find((x) => 'focus' in x);
      if (c) { c.postMessage({ type: 'go', url: url }); return c.focus(); }
      return self.clients.openWindow(url);
    })
  );
});
