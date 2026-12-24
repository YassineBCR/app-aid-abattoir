import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// ── Réception d'une notification push ─────────────────────────────────────
self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? {};

  const title = data.title || 'Abattoir';
  const options = {
    body:    data.body  || 'Vous avez un nouveau message',
    icon:    '/pwa-192x192.png',
    badge:   '/pwa-192x192.png',
    vibrate: [200, 100, 200],
    tag:     data.tag   || 'default',
    renotify: true,
    data: { url: data.url || '/' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// ── Clic sur la notification ───────────────────────────────────────────────
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Seules les pages de l'application peuvent être ouvertes
  const cible = new URL(event.notification.data?.url || '/', self.location.origin);
  const url = cible.origin === self.location.origin ? cible.href : self.location.origin;

  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async (fenetres) => {
      if (fenetres.length === 0) return self.clients.openWindow(url);
      const fenetre = await fenetres[0].focus();
      if (fenetre.url !== url) await fenetre.navigate(url);
    })
  );
});
