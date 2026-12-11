/* Frontend: ficheiros do site, PWA (app instalável), reencaminhamento do GitHub Pages e app de computador. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { read, root } from './load.mjs';

const exists = file => existsSync(path.join(root, file));

test('index.html: todos os scripts, estilos e ícones existem e o config.js vem primeiro', () => {
  const html = read('frontend/index.html');
  const refs = [...html.matchAll(/(?:src|href)="\.\/([^"#?]+)"/g)].map(m => m[1]);
  assert.ok(refs.length >= 10);
  for (const ref of refs) assert.ok(exists('frontend/' + ref), ref);
  const scripts = [...html.matchAll(/<script src="\.\/([^"]+)"/g)].map(m => m[1]);
  assert.equal(scripts[0], 'config.js');
  assert.ok(scripts.indexOf('demo.js') < scripts.indexOf('app.js'));
});

test('PWA: manifest válido com ícones existentes', () => {
  const manifest = JSON.parse(read('frontend/manifest.json'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.scope, './');
  for (const icon of manifest.icons) assert.ok(exists('frontend/' + icon.src), icon.src);
  assert.ok(manifest.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'));
});

test('service worker: os ficheiros guardados para funcionar offline existem e a API nunca fica em cache', () => {
  const sw = read('frontend/sw.js');
  const shell = JSON.parse(/const SHELL = (\[[^\]]+\])/.exec(sw)[1].replace(/'/g, '"'));
  for (const file of shell) assert.ok(file === './' || exists('frontend/' + file.slice(2)), file);
  assert.ok(shell.includes('./config.js'));
  assert.match(sw, /url\.pathname\.includes\('\/api\/'\)/);
  assert.match(sw, /url\.pathname\.includes\('\/backend\/'\)/);
});

test('o service worker antigo da raiz só apaga caches antigas, nunca a atual', () => {
  const current = /const CACHE = '([^']+)'/.exec(read('frontend/sw.js'))[1];
  const pattern = new RegExp(/\/(\^stronggym-v\[1-8\]\$)\//.exec(read('sw.js'))[1]);
  assert.equal(pattern.test(current), false, current);
  assert.ok(pattern.test('stronggym-v8'));
});

test('GitHub Pages: a raiz reencaminha para frontend/ mantendo ?app=desktop e o #', () => {
  const html = read('index.html');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  let target = null;
  const location = { search: '?app=desktop', hash: '#dashboard', replace: url => { target = url; } };
  vm.runInContext(script, vm.createContext({ location }));
  assert.equal(target, 'frontend/?app=desktop#dashboard');
  assert.match(html, /http-equiv="refresh" content="0; url=frontend\/"/);
  assert.match(read('_config.yml'), /- backend/);
});

test('app de computador (main.go): abre o frontend do WampServer e testa o backend em /health', () => {
  const go = read('frontend/desktop/main.go');
  const url = name => new URL(new RegExp(`${name}\\s*=\\s*"([^"]+)"`).exec(go)[1]);
  const local = url('localURL'), health = url('healthURL'), online = url('onlineURL');
  assert.equal(local.pathname, '/stronggym/frontend/');
  assert.equal(local.searchParams.get('app'), 'desktop');
  assert.equal(health.pathname, '/stronggym/backend/api/index.php/health');
  assert.ok(exists('backend/api/index.php'));
  assert.equal(online.host, 'almeida394.github.io');
  assert.match(read('frontend/index.html') + read('frontend/app.js'), /\.\/download\/stronggym\.exe/);
});

test('não ficaram referências ao servidor Python antigo nem ao XAMPP', () => {
  for (const file of ['frontend/app.js', 'frontend/food.js', 'frontend/demo.js', 'frontend/sw.js', 'frontend/index.html', 'frontend/i18n-en.js', 'frontend/desktop/main.go', 'frontend/desktop/COMPILAR.md']) {
    const text = read(file);
    for (const old of ['server.py', '__version', 'Iniciar_StrongGym', 'XAMPP', ':8000']) assert.equal(text.includes(old), false, `${file}: ${old}`);
  }
});

test('Apache: o .htaccess protege o código do backend e os ficheiros privados', () => {
  assert.match(read('backend/.htaccess'), /AuthMerging And/);
  assert.match(read('backend/.htaccess'), /backend\/api\/\(index\\\.php/);
  const root = read('.htaccess');
  assert.match(root, /Options -Indexes/);
  for (const blocked of ['tests/', 'frontend/desktop/', 'txt', 'md', 'sql']) assert.ok(root.includes(blocked), blocked);
  assert.match(read('.gitignore'), /PALAVRA-PASSE-DONOS\.txt/);
  assert.match(read('.gitignore'), /backend\/config\.local\.php/);
});

test('iniciador: o duplo clique testa o backend, liga o WampServer e abre o site', () => {
  const bat = read('Iniciar_StrongGym.bat');
  assert.match(bat, /http:\/\/127\.0\.0\.1\/stronggym\/backend\/api\/index\.php\/health/);
  assert.match(bat, /http:\/\/localhost\/stronggym\//);
  assert.match(bat, /wampmanager\.exe/);
  assert.ok([...bat].every(c => c.charCodeAt(0) < 128), 'o .bat não pode ter acentos (o cmd.exe baralha as linhas)');
  assert.match(read('.gitattributes'), /\*\.bat text eol=crlf/);
});
