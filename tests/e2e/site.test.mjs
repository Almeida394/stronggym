/*
 * Testes de ponta a ponta: o site no navegador (Edge/Chrome sem janela) ligado ao backend PHP + MySQL.
 * Simula o que um membro faz: entrar, registar-se, fazer check-in, mudar de idioma, usar no telemóvel e sair.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';
import { fixture, uniqueName } from '../backend/client.mjs';

const BASE = process.env.STRONGGYM_TEST_URL;
const SITE = `${BASE}/frontend/`;
let page;

before(async () => { fixture('clear-attempts'); page = await launch(); });
after(async () => { await page?.close(); });

async function register(name, password = 'segura123') {
  await page.clearCookies();
  await page.goto(SITE);
  await portuguese();
  await page.waitText('Bom ter-te de volta.');
  await page.click('Registar conta');
  await page.waitText('O teu próximo nível começa aqui.');
  await page.fill('username', name);
  await page.fill('password', password);
  await page.fill('password2', password);
  await page.submit('form.login-form');
  await page.waitFor(`location.hash === '#dashboard'`, 'o painel do membro');
  await page.waitText(`Olá, ${name}.`);
}

/** Volta a pôr o site em português (o idioma escolhido fica guardado no navegador). */
async function portuguese() {
  await page.waitFor(`typeof SG === 'object' && typeof rerender === 'function'`, 'o site carregado');
  await page.eval(`SG.lang !== 'pt' && (SG.setLang('pt'), rerender())`);
}

async function dismissInstallPrompt() {
  if ((await page.text()).includes('Instalar a app StrongGym')) await page.click('Agora não');
}

test('a raiz do projeto abre o site (frontend/)', async () => {
  await page.goto(`${BASE}/`);
  await page.waitFor(`location.pathname === '/frontend/'`, 'o endereço /frontend/');
  await page.waitText('Bom ter-te de volta.');
  assert.equal(await page.eval('window.STRONGGYM_DEMO'), false, 'com o backend o modo online fica desligado');
  assert.equal(await page.eval('window.STRONGGYM_API'), `${BASE}/backend/api/index.php`);
});

test('login com um utilizador que não existe mostra o erro e o atalho para registar', async () => {
  await page.clearCookies();
  await page.goto(SITE);
  await page.waitText('Bom ter-te de volta.');
  const name = uniqueName('fantasma');
  await page.fill('username', name);
  await page.fill('password', 'qualquer1');
  await page.submit('form.login-form');
  await page.waitText(`O utilizador "${name}" não existe.`);
  assert.ok(await page.eval(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('Registar conta') && b.closest('form'))`));
});

test('registo pelo formulário, check-in e check-out ficam guardados no MySQL', async () => {
  const name = uniqueName('site');
  await register(name);
  await dismissInstallPrompt();
  await page.click('Fazer check-in');
  await page.waitFor(`location.hash === '#checkin'`, 'a página de check-in');
  await page.click('#main button[data-action="toggle-checkin"]');
  await page.waitText('Check-in registado. Bem-vindo à StrongGym!');
  await page.waitText(`Bom treino, ${name}!`);
  // Recarregar a página: a sessão (cookie) e os dados vêm do servidor.
  await page.reload();
  await page.waitText(`Bom treino, ${name}!`);
  await page.click('Registar saída');
  await page.waitText('Check-out registado. Até ao próximo treino!');
});

test('palavra-passe errada e depois certa', async () => {
  const name = uniqueName('volta');
  await register(name, 'certa123');
  await dismissInstallPrompt();
  await page.click('Terminar sessão').catch(async () => { await page.goto(SITE + '#account'); await page.waitText('Terminar sessão'); await page.click('Terminar sessão'); });
  await page.waitText('Bom ter-te de volta.');
  await page.fill('username', name);
  await page.fill('password', 'errada99');
  await page.submit('form.login-form');
  await page.waitText('Palavra-passe incorreta.');
  await page.fill('password', 'certa123');
  await page.submit('form.login-form');
  await page.waitText(`Olá, ${name}.`);
});

test('mudar para inglês traduz a interface e as mensagens do servidor', async () => {
  const name = uniqueName('lang');
  await register(name);
  await dismissInstallPrompt();
  await page.click('button[data-action="toggle-lang"]');
  await page.waitText('Check in');
  await page.goto(SITE + '#checkin');
  await page.click('#main button[data-action="toggle-checkin"]');
  await page.waitText('Checked in. Welcome to StrongGym!');
  await page.click('button[data-action="toggle-lang"]');
  await page.waitText('Registar saída');
});

test('no telemóvel aparece a barra de navegação inferior', async () => {
  const name = uniqueName('movel');
  await page.viewport(375, 812, true);
  try {
    await register(name);
    await dismissInstallPrompt();
    const visible = await page.eval(`(() => { const nav = document.querySelector('.bottom-nav'); return !!nav && getComputedStyle(nav).display !== 'none' && nav.getBoundingClientRect().bottom <= innerHeight + 1; })()`);
    assert.ok(visible, 'barra inferior visível');
    await page.click('.bottom-nav [data-route="classes"]');
    await page.waitFor(`location.hash === '#classes'`, 'a página das aulas');
  } finally {
    await page.send('Emulation.clearDeviceMetricsOverride');
  }
});

test('app de computador (?app=desktop): não sugere instalar a app', async () => {
  const name = uniqueName('desk');
  await page.clearCookies();
  await page.goto(`${BASE}/?app=desktop`);
  await page.waitFor(`location.pathname === '/frontend/' && location.search === '?app=desktop'`, 'o reencaminhamento com ?app=desktop');
  await portuguese();
  await page.waitText('Bom ter-te de volta.');
  await page.click('Registar conta');
  await page.fill('username', name);
  await page.fill('password', 'segura123');
  await page.fill('password2', 'segura123');
  await page.submit('form.login-form');
  await page.waitText(`Olá, ${name}.`);
  await new Promise(r => setTimeout(r, 800));
  assert.equal((await page.text()).includes('Instalar a app StrongGym'), false);
  assert.equal(await page.eval(`sessionStorage.getItem('stronggym-desktop')`), '1');
});

test('administração: um administrador vê o painel de gestão e publica um aviso', async () => {
  const name = uniqueName('chefe');
  await register(name);
  fixture('promote', name);
  // Recarrega para o site receber a nova função (administrador) do servidor.
  await page.goto(SITE + '#admin-notices');
  await page.reload();
  await page.waitText('Comunicação');
  const title = uniqueName('Aviso ');
  await page.click('[data-action="new-notice"]');
  await page.waitFor(`document.querySelector('#modal [name=title]')`, 'o formulário do aviso');
  await page.fill('title', title);
  await page.fill('body', 'Aviso criado pelo teste automático.');
  await page.eval(`document.querySelector('[name=title]').form.requestSubmit()`);
  await page.waitText(title);
});

test('o site não teve erros de JavaScript', () => {
  assert.deepEqual(page.errors, []);
});
