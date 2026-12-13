self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
    var client = clients.find(function (item) { return item.url.indexOf(self.registration.scope) === 0; });
    return client ? client.focus() : self.clients.openWindow(self.registration.scope);
  }));
});
