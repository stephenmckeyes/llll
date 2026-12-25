// Service worker: only shows push notifications and opens the right page when
// one is tapped. It deliberately caches nothing, so the app never goes stale.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // Show the generic notice below.
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Mission", {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/badge-96.png",
      tag: data.tag,
      data: { url: data.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  // Never leave the app.
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (open) => {
      const client = open[0];
      if (client) {
        await client.focus();
        if ("navigate" in client) return client.navigate(url).catch(() => undefined);
        return undefined;
      }
      return self.clients.openWindow(url);
    })
  );
});
