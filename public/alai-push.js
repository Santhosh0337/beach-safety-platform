self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Alai · Prototype', {
    body: 'Check your inbox for updates. No emergency dispatch.',
    tag: 'alai-updates'
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/tourist#notifications'));
});
