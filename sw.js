// Chatroom service worker: shows push notifications, even when the app is closed.
// Keep this file in the same folder as the chatroom page.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "Chatroom", body: e.data ? e.data.text() : "" }; }
  e.waitUntil((async () => {
    // if the app is open and in front, it already shows its own toast
    const cs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (cs.some((c) => c.visibilityState === "visible" && c.focused)) return;
    await self.registration.showNotification(d.title || "Chatroom", {
      body: d.body || "",
      tag: d.tag || undefined,
      data: d.data || {},
      renotify: !!d.tag,
    });
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const sender = e.notification.data && e.notification.data.sender;
  e.waitUntil((async () => {
    const cs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (cs.length) {
      const c = cs[0];
      await c.focus();
      c.postMessage({ type: "open-dm", sender });
      return;
    }
    await self.clients.openWindow(self.registration.scope + (sender ? "?dm=" + sender : ""));
  })());
});
