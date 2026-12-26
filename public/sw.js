// Service worker: shows push notifications, keeps today's activity notices in
// step with what's actually done, and lets you complete one from its button.
// It deliberately caches nothing, so the app never goes stale.
//
// iPhone (checked in WebKit's source, Dec 2026): no buttons and no pinning on
// web notifications. There, tapping opens the one-tap Today screen instead.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const existing = () => self.registration.getNotifications().catch(() => []);

function show(d) {
  const activity = Boolean(d.instance);
  return self.registration.showNotification(d.title || "Mission", {
    body: d.body || "",
    icon: "/icon-192.png",
    badge: "/badge-96.png",
    tag: activity ? `act:${d.instance}` : d.tag,
    silent: d.silent === true,
    requireInteraction: activity,
    actions: activity && d.canComplete ? [{ action: "complete", title: "Complete" }] : [],
    data: { url: d.url || "/", instance: d.instance, day: d.day, name: d.title, body: d.body },
  });
}

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    // Show the generic notice below.
  }
  event.waitUntil(
    (async () => {
      for (const n of await existing()) {
        const o = n.data || {};
        // Replace this activity's older notice; clear out earlier days.
        if ((d.instance && o.instance === d.instance) || (d.day && o.day && o.day < d.day)) n.close();
      }
      await show(d);
    })()
  );
});

// Match the notices to today's list. `reshow` puts back ones swiped away early.
async function sync(reshow) {
  const res = await fetch("/api/today", { cache: "no-store" });
  if (!res.ok) return;
  const today = await res.json();
  const left = new Map(today.items.map((i) => [i.instance, i]));
  for (const n of await existing()) {
    const { instance, day } = n.data || {};
    if (!day) continue;
    if (day !== today.day || (instance && !left.has(instance))) n.close();
    else if (instance && left.get(instance).body === n.body) left.delete(instance);
  }
  if (!reshow || !today.notify) return;
  for (const i of [...left.values()].slice(0, 20)) {
    await show({ ...i, title: i.name, day: today.day, url: `/today?i=${i.instance}`, silent: true });
  }
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "today") {
    event.waitUntil(sync(event.data.reshow === true).catch(() => undefined));
  }
});

async function complete(d) {
  try {
    const res = await fetch("/api/today", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ instance: d.instance }),
    });
    if (!res.ok) throw new Error(String(res.status));
    const { item, day } = await res.json();
    // "2 of 3 done": stays until the last one.
    if (item) await show({ ...item, title: item.name, day, url: d.url, silent: true });
  } catch {
    await show({ ...d, title: d.name, body: "Couldn't save that. Tap to open Mission.", canComplete: true });
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const d = event.notification.data || {};
  if (event.action === "complete" && d.instance) {
    event.waitUntil(complete(d));
    return;
  }
  const target = new URL(d.url || "/", self.location.origin);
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
