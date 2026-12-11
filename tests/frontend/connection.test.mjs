/* Ligação frontend ↔ backend: config.js escolhe o backend e o site, o demo.js e a API PHP falam a mesma "língua". */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadConfig, read } from './load.mjs';

test('config.js: no GitHub Pages usa o modo online (sem servidor)', () => {
  assert.equal(loadConfig('https://almeida394.github.io/stronggym/frontend/').STRONGGYM_DEMO, true);
  assert.equal(loadConfig('file:///C:/stronggym/frontend/index.html').STRONGGYM_DEMO, true);
});

test('config.js: no WampServer e na app de computador usa a API PHP do backend', () => {
  for (const [href, api] of [
    ['http://localhost/stronggym/frontend/', 'http://localhost/stronggym/backend/api/index.php'],
    ['http://localhost/stronggym/frontend/index.html#dashboard', 'http://localhost/stronggym/backend/api/index.php'],
    ['http://127.0.0.1/stronggym/frontend/?app=desktop', 'http://127.0.0.1/stronggym/backend/api/index.php'],
    ['http://192.168.1.20/stronggym/frontend/', 'http://192.168.1.20/stronggym/backend/api/index.php'],
  ]) {
    const w = loadConfig(href);
    assert.equal(w.STRONGGYM_DEMO, false, href);
    assert.equal(w.STRONGGYM_API, api, href);
  }
});

test('app.js: os pedidos /api/... vão para o endereço da API do config.js', () => {
  const app = read('frontend/app.js');
  const line = /const apiUrl=.*;/.exec(app)[0];
  const ctx = vm.createContext({ window: { STRONGGYM_API: 'http://localhost/stronggym/backend/api/index.php' } });
  vm.runInContext(line + 'this.apiUrl = apiUrl;', ctx);
  assert.equal(ctx.apiUrl('/api/state'), 'http://localhost/stronggym/backend/api/index.php/state');
  assert.equal(ctx.apiUrl('/api/login'), 'http://localhost/stronggym/backend/api/index.php/login');
  assert.match(app, /fetch\(apiUrl\(path\)/);
  assert.match(app, /'X-CSRF-Token':state\?\.csrf/);
  assert.match(app, /credentials:'same-origin'/);
});

const actionNames = text => new Set([...text.matchAll(/'((?:account|subscription|class|checkin|workout|progress|challenge|notifications|ticket|admin)\.[a-z.]+)'/g)].map(m => m[1]));
const caseNames = text => new Set([...text.matchAll(/case\s*'([a-z]+\.[a-z.]+)'/g)].map(m => m[1]));

test('todas as ações usadas pelo site existem no backend PHP e no modo online', () => {
  const used = actionNames(read('frontend/app.js') + read('frontend/myplan.js') + read('frontend/food.js'));
  assert.ok(used.size >= 15, [...used].join(', '));
  const php = caseNames(read('backend/src/StrongGym.php'));
  const demo = caseNames(read('frontend/demo.js'));
  for (const action of used) {
    assert.ok(php.has(action), `backend/src/StrongGym.php não trata ${action}`);
    assert.ok(demo.has(action), `frontend/demo.js não trata ${action}`);
  }
});

test('os mesmos códigos de erro de login no backend, no modo online e no site', () => {
  for (const code of ['user_not_found', 'wrong_password']) {
    assert.ok(read('backend/src/StrongGym.php').includes(`'${code}'`), code);
    assert.ok(read('frontend/demo.js').includes(`'${code}'`), code);
  }
  assert.ok(read('frontend/app.js').includes("'user_not_found'"));
});

test('os donos têm a mesma palavra-passe no site online e no backend', () => {
  const demoHash = /const OWNER_PASSWORD_HASH = '([^']+)'/.exec(read('frontend/demo.js'))[1];
  const phpHash = /OWNER_PASSWORD_HASH = '([^']+)'/.exec(read('backend/src/Database.php'))[1];
  assert.equal(phpHash, 'web:' + demoHash);
  for (const owner of ['RodrigoAlmeida', 'GuilhermeSantos']) {
    assert.ok(read('frontend/demo.js').includes(`'${owner}'`));
    assert.ok(read('backend/src/Database.php').includes(`'${owner}'`));
  }
});

test('todas as mensagens fixas do backend têm tradução em inglês', () => {
  const php = read('backend/src/StrongGym.php') + read('backend/src/FoodScanner.php') + read('backend/src/helpers.php') + read('backend/api/index.php');
  const en = read('frontend/i18n-en.js');
  // Frases para o utilizador: começam por maiúscula e acabam em ponto (as do tipo "X: indique entre N e M caracteres." têm uma regra própria).
  const messages = new Set([...php.matchAll(/'([A-ZÀ-Ú][^'$]{6,}[.!])'/g)].map(m => m[1]).filter(m => !/: indique entre \d+ e \d+ caracteres\.$/.test(m)));
  messages.add('Plano atualizado. Não foi efetuada qualquer cobrança.');
  assert.ok(messages.size >= 25, String(messages.size));
  assert.ok(en.includes(String.raw`: indique entre (\d+) e (\d+) caracteres`), 'falta a regra de tradução de "indique entre N e M caracteres"');
  const missing = [...messages].filter(m => !en.includes(JSON.stringify(m)));
  assert.deepEqual(missing, []);
});
