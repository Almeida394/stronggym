/*
 * Corre todos os testes da Strongym:  npm test   (ou: node tests/run-tests.mjs)
 *   --frontend  site, PWA, config.js, modo online (demo.js) e My Plan — só precisa do Node
 *   --backend   API PHP + MySQL (base de dados de teste "stronggym_test", criada e apagada aqui)
 *   --e2e       site e modo app no navegador (Edge ou Chrome, sem janela) ligados ao backend
 *   --apache    instalação no WampServer (http://localhost/stronggym/), só leitura
 * Sem opções corre tudo. Precisa do Node 22+, do PHP e do MySQL do WampServer ligado.
 */
import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const args = new Set(process.argv.slice(2));
const want = name => args.size === 0 || args.has('--' + name);
const results = [];

const testFiles = dir => readdirSync(path.join(root, 'tests', dir)).filter(f => f.endsWith('.test.mjs')).sort().map(f => path.join('tests', dir, f));

function runNodeTests(label, files, env = {}) {
  console.log(`\n=== ${label} ===`);
  const run = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-timeout=120000', ...files], { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });
  results.push([label, run.status === 0 ? 'OK' : 'FALHOU']);
}

function skip(label, reason) {
  console.log(`\n=== ${label} ===\nIgnorado: ${reason}`);
  results.push([label, 'IGNORADO (' + reason + ')']);
}

/** PHP do WampServer (a mesma versão do Apache), PHP_BIN ou o "php" do PATH. */
function findPhp() {
  if (process.env.PHP_BIN) return process.env.PHP_BIN;
  const base = 'C:/wamp64/bin/php';
  if (existsSync(base)) {
    let preferred = null;
    try { preferred = /phpVersion\s*=\s*"([^"]+)"/.exec(readFileSync('C:/wamp64/wampmanager.conf', 'utf8'))?.[1]; } catch {}
    const versions = readdirSync(base).filter(d => /^php\d/.test(d)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    for (const dir of preferred ? ['php' + preferred, ...versions] : versions) {
      const exe = path.join(base, dir, 'php.exe');
      if (existsSync(exe)) return exe;
    }
  }
  return 'php';
}

function findBrowser() {
  if (process.env.BROWSER_BIN) return process.env.BROWSER_BIN;
  return ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync) || null;
}

const freePort = () => new Promise(resolve => {
  const server = net.createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

async function waitFor(url, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const res = await fetch(url); return res; } catch { await new Promise(r => setTimeout(r, 200)); }
  }
  return null;
}

if (want('frontend')) runNodeTests('Frontend (site, PWA, modo online, My Plan)', testFiles('frontend'));

if (want('backend') || want('e2e')) {
  const php = findPhp();
  // Os testes usam a sua própria palavra-passe dos donos, gerada em cada execução (nunca a do .env).
  const dbEnv = { STRONGGYM_DB_NAME: process.env.STRONGGYM_TEST_DB || 'stronggym_test', STRONGGYM_OWNER_PASSWORD: randomBytes(12).toString('hex') };
  const phpOk = spawnSync(php, ['-r', "exit(extension_loaded('pdo_mysql') ? 0 : 1);"]).status === 0;
  if (!phpOk) {
    if (want('backend')) skip('Backend (API PHP + MySQL)', 'PHP com pdo_mysql não encontrado (define PHP_BIN)');
    if (want('e2e')) skip('Site no navegador (e2e)', 'PHP não encontrado');
  } else {
    const fixture = path.join('tests', 'backend', 'fixture.php');
    spawnSync(php, [fixture, 'drop'], { cwd: root, env: { ...process.env, ...dbEnv }, stdio: 'inherit' });
    // API da Anthropic de mentira (outro processo, porque os testes correm em spawnSync): o assistente nunca gasta a chave a sério.
    const fakePort = await freePort();
    const fake = spawn(process.execPath, [path.join('tests', 'fake-anthropic.mjs'), String(fakePort)], { cwd: root, stdio: 'ignore' });
    await waitFor(`http://127.0.0.1:${fakePort}/__health`);
    Object.assign(dbEnv, {
      STRONGGYM_ANTHROPIC_URL: `http://127.0.0.1:${fakePort}/v1/messages`,
      ANTHROPIC_API_KEY: 'sk-ant-teste-' + randomBytes(10).toString('hex'),
      STRONGGYM_FAKE_AI: `http://127.0.0.1:${fakePort}`,
    });
    const port = await freePort();
    // O servidor intermédio do assistente (o que o site online usa), ligado à API de mentira e só para o site deste teste.
    const workerPort = await freePort();
    const proxy = spawn(process.execPath, [path.join('tests', 'worker-server.mjs'), String(workerPort), `http://127.0.0.1:${fakePort}`, `http://127.0.0.1:${port}`], { cwd: root, stdio: 'ignore' });
    await waitFor(`http://127.0.0.1:${workerPort}/health`);
    dbEnv.STRONGGYM_ASSISTANT_PROXY = `http://127.0.0.1:${workerPort}/`;
    const server = spawn(php, ['-d', 'display_errors=1', '-S', `127.0.0.1:${port}`, '-t', root], { cwd: root, env: { ...process.env, ...dbEnv }, stdio: 'ignore' });
    const base = `http://127.0.0.1:${port}`;
    try {
      const health = await waitFor(`${base}/backend/api/index.php/health`);
      if (!health || health.status !== 200) {
        const reason = health ? 'o MySQL não está ligado (liga o WampServer)' : 'o servidor PHP não arrancou';
        if (want('backend')) { skip('Backend (API PHP + MySQL)', reason); results.at(-1)[1] = 'FALHOU (' + reason + ')'; }
        if (want('e2e')) skip('Site no navegador (e2e)', reason);
      } else {
        const env = { ...dbEnv, STRONGGYM_TEST_URL: base, STRONGGYM_TEST_PHP: php };
        if (want('backend')) runNodeTests('Backend (API PHP + MySQL)', testFiles('backend'), env);
        if (want('e2e')) {
          const browser = findBrowser();
          if (browser) runNodeTests('Site e app no navegador (e2e)', testFiles('e2e'), { ...env, STRONGGYM_TEST_BROWSER: browser });
          else skip('Site e app no navegador (e2e)', 'Edge/Chrome não encontrado (define BROWSER_BIN)');
        }
      }
    } finally {
      server.kill();
      fake.kill();
      proxy.kill();
      await new Promise(r => setTimeout(r, 300));
      spawnSync(php, [fixture, 'drop'], { cwd: root, env: { ...process.env, ...dbEnv }, stdio: 'inherit' });
    }
  }
}

if (want('apache')) {
  const url = (process.env.STRONGGYM_APACHE_URL || 'http://localhost/stronggym').replace(/\/$/, '');
  const health = await waitFor(`${url}/backend/api/index.php/health`, 3000);
  if (health && health.status === 200) runNodeTests('Instalação no WampServer (Apache)', testFiles('apache'), { STRONGGYM_APACHE_URL: url });
  else skip('Instalação no WampServer (Apache)', `${url} não responde (liga o WampServer)`);
}

console.log('\n=== Resumo ===');
for (const [label, status] of results) console.log(`${status.startsWith('OK') ? '✔' : status.startsWith('IGNORADO') ? '–' : '✖'} ${label}: ${status}`);
process.exit(results.some(([, s]) => s.startsWith('FALHOU')) ? 1 : 0);
