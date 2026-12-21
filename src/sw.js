// VeloFeeds service worker: gør appen installerbar. Den gemmer bevidst intet offline,
// så man altid får den nyeste udgave og egne data direkte fra serveren.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
