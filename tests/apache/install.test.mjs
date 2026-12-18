/*
 * Instalação no WampServer (Apache + PHP + MySQL), em http://localhost/stronggym/.
 * Só faz pedidos de leitura: não cria contas nem altera a base de dados verdadeira.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const URL_BASE = process.env.STRONGGYM_APACHE_URL;
const status = async path => (await fetch(URL_BASE + path, { redirect: 'manual' })).status;

test('o Apache serve o site e a API PHP está ligada ao MySQL', async () => {
  assert.equal(await status('/'), 200);
  assert.match(await (await fetch(URL_BASE + '/')).text(), /location\.replace\('frontend\/'/);
  for (const file of ['/frontend/', '/frontend/app.js', '/frontend/config.js', '/frontend/styles.css', '/frontend/manifest.json', '/frontend/sw.js', '/frontend/icons/icon-192.png']) {
    assert.equal(await status(file), 200, file);
  }
  const health = await fetch(URL_BASE + '/backend/api/index.php/health');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, database: 'mysql' });
});

test('o código do backend, a configuração e os ficheiros privados não são acessíveis', async () => {
  for (const file of ['/backend/config.php', '/backend/config.local.php', '/backend/src/StrongGym.php', '/backend/src/Assistant.php', '/backend/assistant-ai.json', '/assistant-proxy/worker.js', '/assistant-proxy/wrangler.toml', '/backend/src/Database.php',
    '/backend/database/schema.sql', '/backend/', '/backend/src/', '/PALAVRA-PASSE-DONOS.txt', '/README.md', '/.git/config', '/.gitignore', '/.env', '/.env.example',
    '/.htaccess', '/tests/backend/fixture.php', '/tests/run-tests.mjs', '/frontend/desktop/main.go', '/package.json', '/frontend/icons/',
    '/backend/api/../config.php', '/backend/%61pi/../config.php']) {
    assert.ok([403, 404].includes(await status(file)), file);
  }
});

test('a API do Apache usa um cookie limitado à pasta da API e recusa outras origens', async () => {
  const res = await fetch(URL_BASE + '/backend/api/index.php/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{}' });
  assert.equal(res.status, 403);
  const state = await fetch(URL_BASE + '/backend/api/index.php/state');
  assert.equal(state.status, 401);
  assert.equal(state.headers.get('cache-control'), 'no-store');
  const config = await (await fetch(URL_BASE + '/frontend/config.js')).text();
  assert.match(config, /\.\.\/backend\/api\/index\.php/);
});
