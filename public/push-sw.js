/* Service worker des notifications de l'administration (Web Push).
 * Reçoit les alertes envoyées par le serveur, même onglet fermé, et ouvre la bonne page au clic. */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Boutique INP-HB';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      tag: data.tag || 'boutique',
      renotify: true,
      icon: '/favicon.ico',
      badge: '/favicon.ico',
      lang: 'fr',
      // Les rappels restent affichés jusqu'à ce qu'on les traite.
      requireInteraction: data.tag === 'stock-reminder',
      data: { url: data.url || '/admin' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/admin', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const admin = windows.find((w) => new URL(w.url).pathname.startsWith('/admin'));
      if (admin) return admin.focus().then((w) => (w && 'navigate' in w ? w.navigate(target) : w));
      return self.clients.openWindow(target);
    }),
  );
});
