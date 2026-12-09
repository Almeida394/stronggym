/* Ligação entre o frontend e o backend.
   - No GitHub Pages (*.github.io) não há PHP nem MySQL: o site funciona em modo online,
     com os dados guardados neste navegador (demo.js).
   - Em qualquer outro endereço, por exemplo no WampServer (http://localhost/stronggym/frontend/),
     o site usa a API PHP + MySQL que está em ../backend/api/index.php. */
window.STRONGGYM_DEMO = /(^|\.)github\.io$/i.test(location.hostname) || location.protocol === 'file:';
window.STRONGGYM_API = new URL('../backend/api/index.php', location.href).href;
