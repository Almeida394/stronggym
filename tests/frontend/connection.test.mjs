/* Ligação frontend ↔ backend: config.js escolhe o backend e o site, o demo.js e a API PHP falam a mesma "língua". */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { loadConfig, read, root } from './load.mjs';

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
  assert.ok(used.size >= 12, [...used].join(', '));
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

test('nenhuma palavra-passe, hash ou chave de API está no repositório: os segredos vão para o .env', () => {
  let files;
  try { files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean); } catch { return; }
  assert.ok(!files.includes('.env'), 'o .env nunca pode estar no Git');
  assert.ok(files.includes('.env.example'));
  const secrets = [[/sk-ant-[A-Za-z0-9_-]{20,}/, 'chave da Anthropic'], [/\b[0-9a-f]{32}:[0-9a-f]{64}\b/, 'hash PBKDF2 (sal:hash)'],
    [/\bweb:[0-9a-f]{16,}:[0-9a-f]{64}\b/, 'hash web:'], [/\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}/, 'hash bcrypt']];
  for (const file of files.filter(f => !/\.(png|ico|exe|jpg|jpeg|gif|woff2?)$/i.test(f))) {
    // DUMMY_HASH é um hash falso, usado só para o login demorar o mesmo tempo quando o utilizador não existe.
    const text = read(file).split('\n').filter(line => !line.includes('DUMMY_HASH')).join('\n');
    for (const [pattern, what] of secrets) assert.ok(!pattern.test(text), `${file} tem ${what}`);
  }
  const example = read('.env.example');
  for (const name of ['STRONGGYM_OWNER_PASSWORD', 'ANTHROPIC_API_KEY']) assert.match(example, new RegExp(`^${name}=$`, 'm'), `${name} no .env.example tem de ficar vazio`);
  assert.match(read('.gitignore'), /^\.env$/m);
  assert.match(read('.gitignore'), /^!\.env\.example$/m);
});

test('o backend lê os segredos do .env e não do código', () => {
  const config = read('backend/config.php');
  for (const name of ['STRONGGYM_OWNER_PASSWORD', 'ANTHROPIC_API_KEY', 'STRONGGYM_DB_PASS']) assert.ok(config.includes(`'${name}'`), name);
  assert.ok(config.includes("/../.env"));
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
