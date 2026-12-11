/*
 * Testes de ponta a ponta: o site no navegador (Edge/Chrome sem janela) ligado ao backend PHP + MySQL.
 * Simula o que um membro faz: entrar, registar-se, concluir um treino, criar o My Plan, mudar de idioma, usar no telemóvel e sair.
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
  if ((await page.text()).includes('Instalar a app Strongym')) await page.click('Agora não');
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

test('registo pelo formulário e treino concluído ficam guardados no MySQL', async () => {
  const name = uniqueName('site');
  await register(name);
  await dismissInstallPrompt();
  assert.equal(await page.eval(`document.querySelectorAll('[data-route="classes"], [data-route="checkin"]').length`), 0, 'sem aulas nem check-in');
  await page.click('Vamos treinar');
  await page.waitFor(`location.hash === '#workout'`, 'a página do treino');
  await completeWorkout();
  await page.waitText('Treino de hoje concluído');
  // Recarregar a página: a sessão (cookie) e os dados vêm do servidor.
  await page.reload();
  await page.waitText('Treino de hoje concluído');
});

async function completeWorkout() {
  await page.waitFor(`document.querySelector('[data-exercise]')`, 'os exercícios');
  const total = await page.eval(`document.querySelectorAll('[data-exercise]').length`);
  for (let i = 0; i < total; i++) await page.click(`[data-exercise="${i}"]`);
  await page.click('[data-action="finish-workout"]');
}

test('My Plan: dados, local e objetivo criam treino e 3 opções por refeição', async () => {
  const name = uniqueName('plano');
  await register(name);
  await dismissInstallPrompt();
  await page.goto(SITE + '#my_plan');
  await page.waitText('Vamos conhecer-te');
  await page.fill('height', '178');
  await page.fill('weight', '75');
  await page.fill('age', '24');
  await page.submit('form[data-form="myplan.data"]');
  await page.waitText('Onde vais treinar?');
  await page.submit('form[data-form="myplan.place"]');
  await page.waitText('Qual é o teu objetivo?');
  await page.fill('goal', 'quero ganhar massa muscular, 4 dias por semana');
  await page.submit('form[data-form="myplan.goal"]');
  await page.waitText('O teu plano está pronto');
  const options = await page.eval(`[...document.querySelectorAll('.mp-meal')].map(m => m.querySelectorAll('.mp-option').length)`);
  assert.ok(options.length >= 4 && options.every(n => n === 3), JSON.stringify(options));
  const first = await page.eval(`document.querySelector('.mp-meal .mp-option h4').textContent`);
  await page.click('[data-action="mp-more-food"]');
  await page.waitFor(`document.querySelector('.mp-meal .mp-option h4').textContent !== ${JSON.stringify(first)}`, 'outras opções');
  await page.goto(SITE + '#dashboard');
  await page.waitText('Ver o My Plan');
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
  await page.waitText('Workouts this week');
  await page.goto(SITE + '#workout');
  await completeWorkout();
  await page.waitText("Today's workout done");
  await page.goto(SITE + '#account');
  await page.waitText('Everything in Monthly');
  await page.click('button[data-action="toggle-lang"]');
  await page.waitText('Tudo do plano Mensal');
});

test('no telemóvel aparece a barra de navegação inferior', async () => {
  const name = uniqueName('movel');
  await page.viewport(375, 812, true);
  try {
    await register(name);
    await dismissInstallPrompt();
    const visible = await page.eval(`(() => { const nav = document.querySelector('.bottom-nav'); return !!nav && getComputedStyle(nav).display !== 'none' && nav.getBoundingClientRect().bottom <= innerHeight + 1; })()`);
    assert.ok(visible, 'barra inferior visível');
    await page.click('.bottom-nav [data-route="workout"]');
    await page.waitFor(`location.hash === '#workout'`, 'a página do treino');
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
  assert.equal((await page.text()).includes('Instalar a app Strongym'), false);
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
