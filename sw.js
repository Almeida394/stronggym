/* O site passou para a pasta frontend/ (com o seu próprio service worker).
   Este ficheiro só existe para os telemóveis e computadores que ainda têm o service worker antigo
   instalado na raiz: remove-o e apaga as cópias antigas, para o site atualizar sozinho. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => /^stronggym-v[1-8]$/.test(k)).map(k => caches.delete(k))))
    .then(() => self.registration.unregister()));
});
