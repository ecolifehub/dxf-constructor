// Fast DXF: Android Chrome tətbiq kimi quraşdırmaq üçün minimal service worker.
// Keş yoxdur — hər sorğu birbaşa şəbəkəyə gedir (köhnə versiya qalmasın).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
