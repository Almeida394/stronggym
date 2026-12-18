/*
 * Assistente de treino e nutrição no navegador (Edge/Chrome sem janela), ligado ao backend PHP e a MySQL.
 * O backend fala com a API da Anthropic de mentira (tests/fake-anthropic.mjs): nunca gasta a chave.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './browser.mjs';
import { fixture, uniqueName } from '../backend/client.mjs';

const BASE = process.env.STRONGGYM_TEST_URL;
const SITE = `${BASE}/frontend/`;
const FAKE = process.env.STRONGGYM_FAKE_AI;
if (!FAKE) throw new Error('Corre os testes com: npm test (a API de mentira é ligada por tests/run-tests.mjs)');
let page;

before(async () => { fixture('clear-attempts'); page = await launch(); });
after(async () => { await page?.close(); });

const fakeRequests = async () => (await fetch(`${FAKE}/__requests`)).json();
const resetFake = () => fetch(`${FAKE}/__reset`, { method: 'POST' });

async function portuguese() {
  await page.waitFor(`typeof SG === 'object' && typeof rerender === 'function'`, 'o site carregado');
  await page.eval(`SG.lang !== 'pt' && (SG.setLang('pt'), rerender())`);
}

async function register(name = uniqueName('chat'), password = 'segura123') {
  fixture('clear-attempts'); // o limite é de 10 registos por hora por IP e estes testes criam mais contas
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
  if ((await page.text()).includes('Instalar a app Strongym')) await page.click('Agora não');
  return name;
}

async function openAssistant() {
  await page.goto(SITE + '#assistant');
  await page.waitFor(`document.querySelector('#as-input')`, 'a caixa de texto do assistente');
}

/** Escreve na caixa e envia como o cliente (botão Enviar); espera pela resposta. */
async function ask(text) {
  const users = await page.eval(`document.querySelectorAll('.as-msg.as-user').length`);
  await page.fill('text', text);
  await page.submit('form.as-form');
  await page.waitFor(`(() => {
    const all = [...document.querySelectorAll('.as-msg')];
    return document.querySelectorAll('.as-msg.as-user').length === ${users + 1} && all.length && all.at(-1).classList.contains('as-bot') && !document.querySelector('.as-typing');
  })()`, `a resposta a "${text}"`);
}

/** Cria o My Plan pela interface (dados, local e objetivo). */
async function createPlan(goal = 'quero perder peso, sou iniciante, no ginásio', days = 3) {
  await page.goto(SITE + '#my_plan');
  await page.waitText('Vamos conhecer-te');
  await page.fill('height', '178');
  await page.fill('weight', '82');
  await page.fill('age', '24');
  await page.submit('form[data-form="myplan.data"]');
  await page.waitText('Onde vais treinar?');
  await page.submit('form[data-form="myplan.place"]');
  await page.waitText('Qual é o teu objetivo?');
  await page.eval(`document.querySelector('input[name="days"][value="${days}"]').click()`);
  await page.fill('goal', goal);
  await page.submit('form[data-form="myplan.goal"]');
  await page.waitText('O teu plano está pronto');
}
/** Põe o assistente em modo básico (sem IA), como num servidor sem chave. */
const basicMode = () => page.eval(`state.assistantAi = false; render();`);
/** Pergunta e espera pela resposta, venha da IA ou do modo básico. */
const botCount = () => page.eval(`document.querySelectorAll('.as-msg.as-bot').length`);
const thread = () => page.eval(`[...document.querySelectorAll('.as-msg')].map(m => (m.classList.contains('as-user') ? 'U|' : 'A|') + m.innerText.trim())`);

test('o menu tem o Assistente e a página começa com a saudação e as sugestões', async () => {
  await register();
  await resetFake();
  assert.ok((await page.eval(`[...document.querySelectorAll('.sidebar .nav-link')].map(b => b.textContent.trim())`)).includes('Assistente'));
  await page.click('Assistente');
  await page.waitFor(`location.hash === '#assistant'`, 'a página do assistente');
  await page.waitText('Posso tornar saudável uma refeição que te apetece');
  assert.equal(await page.eval(`document.querySelectorAll('.as-idea').length`), 6);
  assert.equal(await page.eval(`document.title`), 'Assistente · Strongym');
  assert.equal(await page.eval(`document.querySelectorAll('[data-action="as-new"]').length`), 0, 'sem conversa não há "Nova conversa"');
  assert.equal((await fakeRequests()).length, 0, 'abrir a página não gasta pedidos');
});

test('uma sugestão envia a pergunta e a resposta da IA aparece; o assistente recebe o My Plan, com os treinos e as refeições, e traz botões para o ajustar', async () => {
  await register();
  await createPlan('quero perder peso, sou vegetariano e alérgico a amendoim', 3);
  await resetFake();
  await openAssistant();
  await page.click('Melhora o meu plano de treino');
  await page.waitFor(`document.querySelectorAll('.as-msg').length === 2 && !document.querySelector('.as-typing')`, 'a resposta à sugestão');
  const messages = await thread();
  assert.ok(messages.some(m => m === 'U|Melhora o meu plano de treino'));
  assert.ok(messages.some(m => m.startsWith('A|Resposta de teste: Melhora o meu plano de treino')), 'a resposta da IA (seguida dos botões)');
  assert.equal(await page.eval(`document.querySelectorAll('.as-idea').length`), 0, 'as sugestões desaparecem depois da primeira pergunta');
  assert.ok(await page.eval(`document.querySelectorAll('.as-action').length`) >= 3, 'a resposta traz botões para ajustar o plano');
  const [sent] = await fakeRequests();
  assert.deepEqual(sent.body.messages, [{ role: 'user', content: 'Melhora o meu plano de treino' }]);
  assert.match(sent.body.system, /- Objetivo: Perder peso/);
  assert.match(sent.body.system, /- Dieta: Vegetariano/);
  assert.match(sent.body.system, /- Alergias e intolerâncias: amendoim/);
  assert.match(sent.body.system, /- Altura: 178 cm/);
  assert.match(sent.body.system, /- Calorias diárias do plano: \d{4} kcal/);
  assert.match(sent.body.system, /- Treino 1: Segunda-feira: .+ \(Ginásio\)\. .+\d×/);
  assert.match(sent.body.system, /- Treino 3: Sexta-feira: /);
  assert.match(sent.body.system, /- Refeição 1: Pequeno-almoço \d\d:\d\d: cerca de \d+ kcal e \d+ g de proteína/);
  assert.ok(sent.headers['x-api-key'].startsWith('sk-ant-teste-'), 'a chave segue do servidor, não do navegador');
  const pageSource = await page.eval(`document.documentElement.outerHTML + JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(Object.assign({}, sessionStorage))`);
  assert.ok(!pageSource.includes(sent.headers['x-api-key']), 'a chave nunca chega ao navegador');
});

test('Enter envia e Shift+Enter muda de linha; o cursor volta à caixa depois da resposta', async () => {
  await register();
  await openAssistant();
  await page.eval(`(() => {
    const input = document.querySelector('#as-input');
    input.value = 'primeira linha'; input.dispatchEvent(new Event('input', { bubbles: true }));
    const shift = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true });
    window.__shiftPrevented = !input.dispatchEvent(shift);
  })()`);
  assert.equal(await page.eval(`window.__shiftPrevented`), false, 'Shift+Enter não é bloqueado (muda de linha)');
  assert.equal(await page.eval(`document.querySelectorAll('.as-msg.as-user').length`), 0, 'e não envia');
  await page.fill('text', 'Quantas séries faço para as costas?');
  await page.eval(`document.querySelector('#as-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await page.waitFor(`document.querySelectorAll('.as-msg').length === 2 && !document.querySelector('.as-typing')`, 'a resposta ao Enter');
  assert.equal(await page.eval(`document.activeElement && document.activeElement.id`), 'as-input');
  assert.equal(await page.eval(`document.querySelector('#as-input').value`), '', 'a caixa fica vazia');
});

test('durante a espera aparece "a escrever" e a caixa fica bloqueada', async () => {
  await register();
  await openAssistant();
  await page.fill('text', 'uma pergunta normal');
  // o estado de espera dura pouco: vê-se o desenho do ecrã logo a seguir ao envio, antes da resposta
  await page.eval(`(() => {
    window.__sawTyping = false;
    const observer = new MutationObserver(() => {
      if (document.querySelector('.as-typing') && document.querySelector('#as-input')?.disabled && document.querySelector('.as-form button')?.disabled) window.__sawTyping = true;
    });
    observer.observe(document.body, { childList: true, subtree: true });
  })()`);
  await page.submit('form.as-form');
  await page.waitFor(`document.querySelectorAll('.as-msg').length === 2 && !document.querySelector('.as-typing')`, 'a resposta');
  assert.equal(await page.eval(`window.__sawTyping`), true);
});

test('HTML e scripts na resposta aparecem como texto e o negrito funciona', async () => {
  await register();
  await openAssistant();
  await ask('FAKE_HTML');
  assert.equal(await page.eval(`window.__xss === undefined`), true, 'nenhum script correu');
  assert.equal(await page.eval(`document.querySelectorAll('.as-bubble img, .as-bubble script').length`), 0);
  const html = await page.eval(`document.querySelector('.as-msg.as-bot:last-of-type .as-bubble').innerHTML`);
  assert.match(html, /&lt;img src=x onerror=/);
  assert.match(html, /<strong>negrito<\/strong>/);
});

test('a pergunta do cliente também é mostrada como texto', async () => {
  await register();
  await openAssistant();
  await ask('<img src=x onerror="window.__xss=3"> e <b>negrito</b>');
  assert.equal(await page.eval(`window.__xss === undefined`), true);
  assert.equal(await page.eval(`document.querySelectorAll('.as-user .as-bubble img, .as-user .as-bubble b').length`), 0);
});

test('erro da API: mostra a mensagem, mantém a pergunta e "Tentar de novo" repete sem duplicar', async () => {
  await register();
  await openAssistant();
  await resetFake();
  await page.fill('text', 'uma pergunta FAKE_429');
  await page.submit('form.as-form');
  await page.waitFor(`document.querySelector('.as-error')`, 'o aviso de erro');
  assert.match(await page.eval(`document.querySelector('.as-error').innerText`), /O assistente está ocupado/);
  assert.equal(await page.eval(`document.querySelectorAll('.as-msg.as-user').length`), 1, 'a pergunta ficou na conversa');
  assert.equal(await page.eval(`document.querySelector('#as-input').disabled`), false, 'pode escrever de novo');
  await page.click('Tentar de novo');
  await page.waitFor(`document.querySelector('.as-error') && !document.querySelector('.as-typing')`, 'o segundo erro');
  assert.equal(await page.eval(`document.querySelectorAll('.as-msg.as-user').length`), 1, 'a pergunta não foi duplicada');
  assert.equal((await fakeRequests()).length, 2, 'o pedido foi repetido uma vez');
  assert.ok(!(await page.text()).includes('rate_limit'), 'nada da API chega ao ecrã');
});

test('a conversa fica ao recarregar a página; "Nova conversa" apaga-a', async () => {
  await register();
  await openAssistant();
  await ask('primeira pergunta');
  await ask('segunda pergunta');
  await page.reload();
  await page.waitFor(`document.querySelector('#as-input')`, 'a página recarregada');
  assert.equal(await page.eval(`document.querySelectorAll('.as-msg.as-user').length`), 2, 'as duas perguntas continuam lá');
  await page.waitText('Resposta de teste: segunda pergunta');
  await page.click('Nova conversa');
  await page.waitFor(`document.querySelectorAll('.as-msg').length === 1`, 'a conversa vazia');
  assert.equal(await page.eval(`document.querySelectorAll('.as-idea').length`), 6);
  await page.reload();
  await page.waitFor(`document.querySelector('#as-input')`, 'a página recarregada');
  assert.equal(await page.eval(`document.querySelectorAll('.as-msg.as-user').length`), 0, 'continua vazia depois de recarregar');
});

test('a conversa envia só as últimas mensagens ao fim de muitas perguntas', async () => {
  await register();
  await openAssistant();
  await resetFake();
  for (let i = 1; i <= 8; i++) await ask(`pergunta número ${i}`);
  const sent = await fakeRequests();
  assert.equal(sent.length, 8);
  const last = sent.at(-1).body.messages;
  assert.ok(last.length <= 12, `${last.length} mensagens enviadas`);
  assert.equal(last[0].role, 'user');
  assert.deepEqual(last.at(-1), { role: 'user', content: 'pergunta número 8' });
  assert.equal(await page.eval(`document.querySelectorAll('.as-msg.as-user').length`), 8, 'o ecrã mostra a conversa toda');
});

test('terminar a sessão apaga a conversa: outra conta não a vê', async () => {
  const first = await register();
  await openAssistant();
  await ask('uma pergunta privada');
  const key = 'stronggym-assistant-' + await page.eval('state.user.id');
  assert.ok(await page.eval(`sessionStorage.getItem(${JSON.stringify(key)}) !== null`), 'a conversa estava guardada');
  await page.goto(SITE + '#account');
  await page.waitFor(`document.querySelector('[data-action="logout"]')`, 'o botão de terminar sessão');
  await page.click('[data-action="logout"]');
  await page.waitText('Bom ter-te de volta.');
  assert.equal(await page.eval(`sessionStorage.getItem(${JSON.stringify(key)})`), null, 'a conversa foi apagada ao terminar a sessão');
  await register();
  await openAssistant();
  assert.equal(await page.eval(`document.querySelectorAll('.as-msg.as-user').length`), 0);
  assert.ok(!(await page.text()).includes('uma pergunta privada'));
  assert.notEqual(first, null);
});

test('em inglês: ecrã, sugestões e pedido com lang "en"; o idioma pode mudar a meio da conversa', async () => {
  await register();
  await openAssistant();
  await ask('pergunta em português');
  await page.click('button[data-action="toggle-lang"]');
  await page.waitText('Talk to your fitness and nutrition assistant');
  assert.equal(await page.eval(`document.querySelector('.page-heading h1').innerText`), 'Assistant.');
  assert.equal(await page.eval(`document.querySelector('#as-input').placeholder`), 'Write your question…');
  assert.equal(await page.eval(`document.querySelectorAll('.as-msg.as-user').length`), 1, 'a conversa continua');
  await resetFake();
  await ask('a question in English');
  assert.equal((await fakeRequests())[0].body.system.includes('Reply in English.'), true);
  assert.equal(await page.eval(`document.title`), 'Assistant · Strongym');
  await page.click('button[data-action="toggle-lang"]');
  await page.waitText('Fala com o teu assistente de fitness e nutrição');
});

test('no telemóvel: sem barra de deslocamento lateral e com a caixa de texto utilizável', async () => {
  await register();
  await openAssistant();
  await ask('pergunta no telemóvel');
  await page.viewport(375, 812, true);
  await page.goto(SITE + '#assistant');
  await page.waitFor(`document.querySelector('#as-input')`, 'o assistente no telemóvel');
  assert.equal(await page.eval(`document.documentElement.scrollWidth <= window.innerWidth`), true, 'sem scroll horizontal');
  assert.equal(await page.eval(`document.querySelector('.as-form').getBoundingClientRect().width > 250`), true);
  await ask('outra pergunta no telemóvel');
  await page.viewport(1280, 900, false);
});

/* ---------- site online (GitHub Pages, telemóvel e apps): modo sem servidor + servidor intermédio ---------- */

const PROXY = process.env.STRONGGYM_ASSISTANT_PROXY;

/** Liga o modo online (o config.js escolhe-o pelo endereço github.io) e, se for caso disso, o endereço do servidor intermédio. */
async function onlineMode(proxyUrl, run) {
  const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `Object.defineProperty(window, 'STRONGGYM_DEMO', { get: () => true, set: () => {}, configurable: true }); window.STRONGGYM_ASSISTANT_URL = ${JSON.stringify(proxyUrl)};`,
  });
  try {
    await page.clearCookies();
    await page.goto(SITE + '?online=' + Date.now());
    await page.waitFor(`typeof SG === 'object' && typeof rerender === 'function'`, 'o site online carregado');
    await page.eval(`localStorage.removeItem('stronggym-online-v2')`);
    await page.goto(SITE + '?online=' + Date.now());
    await portuguese();
    await page.waitText('Bom ter-te de volta.');
    await page.click('Registar conta');
    await page.waitText('O teu próximo nível começa aqui.');
    const name = uniqueName('online');
    await page.fill('username', name);
    await page.fill('password', 'segura123');
    await page.fill('password2', 'segura123');
    await page.submit('form.login-form');
    await page.waitText(`Olá, ${name}.`);
    await run();
  } finally {
    await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    await page.eval(`localStorage.removeItem('stronggym-online-v2')`);
  }
}

test('site online com o servidor intermédio: o separador aparece e a conversa funciona de ponta a ponta (com CORS a sério)', async () => {
  assert.ok(PROXY, 'o servidor intermédio de teste está ligado');
  await onlineMode(PROXY, async () => {
    assert.equal(await page.eval(`window.STRONGGYM_DEMO`), true, 'modo online');
    assert.ok((await page.eval(`[...document.querySelectorAll('.sidebar .nav-link')].map(b => b.textContent.trim())`)).includes('Assistente'), 'no menu do computador');
    await resetFake();
    await page.click('Assistente');
    await page.waitFor(`location.hash === '#assistant' && document.querySelector('#as-input')`, 'a página do assistente online');
    await ask('Quantas séries faço para as costas?');
    assert.ok((await thread()).includes('A|Resposta de teste: Quantas séries faço para as costas?'));
    const [sent] = await fakeRequests();
    assert.equal(sent.headers['x-api-key'], 'sk-ant-teste-intermedio', 'a chave é a do servidor intermédio');
    assert.deepEqual(sent.body.messages, [{ role: 'user', content: 'Quantas séries faço para as costas?' }]);
    const stored = await page.eval(`document.documentElement.outerHTML + JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(Object.assign({}, sessionStorage))`);
    assert.ok(!stored.includes('sk-ant-teste'), 'a chave nunca chega ao navegador');
    // mais uma pergunta: a conversa anterior segue com ela
    await resetFake();
    await ask('E para o peito?');
    assert.deepEqual((await fakeRequests())[0].body.messages.map(m => m.content), ['Quantas séries faço para as costas?', 'Resposta de teste: Quantas séries faço para as costas?', 'E para o peito?']);
  });
});

test('site online: o servidor intermédio recusa quem não é o site e o navegador mostra uma mensagem simples', async () => {
  const refused = await fetch(PROXY, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'olá' }] }) });
  assert.equal(refused.status, 403);
  assert.equal(refused.headers.get('access-control-allow-origin'), null);
  const noOrigin = await fetch(PROXY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'olá' }] }) });
  assert.equal(noOrigin.status, 403);
  await onlineMode(PROXY + 'caminho-que-nao-existe', async () => {
    await openAssistant();
    await page.fill('text', 'olá');
    await page.submit('form.as-form');
    await page.waitFor(`document.querySelector('.as-error')`, 'o aviso de erro');
    assert.match(await page.eval(`document.querySelector('.as-error').innerText`), /não respondeu|Sem ligação/);
  });
});

test('site online: erros da API passam pelo servidor intermédio como mensagens simples, com "Tentar de novo"', async () => {
  await onlineMode(PROXY, async () => {
    await openAssistant();
    await page.fill('text', 'uma pergunta FAKE_429');
    await page.submit('form.as-form');
    await page.waitFor(`document.querySelector('.as-error')`, 'o aviso de erro');
    assert.match(await page.eval(`document.querySelector('.as-error').innerText`), /O assistente está ocupado/);
    assert.ok(!(await page.text()).includes('rate_limit'));
    await page.fill('text', 'depois já funciona');
    await page.submit('form.as-form');
    await page.waitFor(`!document.querySelector('.as-error') && document.querySelectorAll('.as-msg.as-bot').length >= 1`, 'a resposta a seguir');
  });
});

test('site online sem servidor intermédio configurado: o assistente funciona em modo básico, sem IA e sem rede', async () => {
  await onlineMode('', async () => {
    assert.ok((await page.eval(`[...document.querySelectorAll('.sidebar .nav-link')].map(b => b.textContent.trim())`)).includes('Assistente'));
    await page.eval(`location.hash = '#assistant'`);
    await page.waitFor(`document.querySelector('#as-input') && document.querySelector('.as-mode')`, 'o assistente em modo básico');
    assert.match(await page.eval(`document.querySelector('.as-mode').innerText`), /Modo básico/);
    assert.ok(!(await page.text()).includes('STRONGGYM_ASSISTANT_URL'), 'os clientes não veem instruções de configuração');
    await resetFake();
    await ask('tenho vontade de comer pizza');
    assert.match((await thread()).at(-1), /Pizza, versão saudável/);
    assert.equal((await fakeRequests()).length, 0, 'nada foi para a IA');
  });
});

test('no telemóvel o Assistente está na barra de baixo (site com servidor e site online) e cabe sem cortar nada', async () => {
  const check = async () => {
    await page.viewport(375, 812, true);
    await page.goto(SITE + '#dashboard');
    await page.waitFor(`document.querySelector('.bottom-nav')`, 'a barra de baixo');
    const info = await page.eval(`(() => {
      const items = [...document.querySelectorAll('.bottom-nav .bn-item')];
      return {
        labels: items.map(i => i.innerText.trim()),
        fits: document.documentElement.scrollWidth <= window.innerWidth,
        clipped: items.filter(i => [...i.querySelectorAll('span')].some(s => s.scrollWidth > s.clientWidth + 1 || i.getBoundingClientRect().right > window.innerWidth + 1)).map(i => i.innerText.trim()),
        widths: items.map(i => Math.round(i.getBoundingClientRect().width)),
      };
    })()`);
    assert.ok(info.labels.includes('Assistente'), JSON.stringify(info));
    assert.equal(info.labels.length, 6, 'Início, Treino, My Plan, Evolução/Comida, Assistente e Menu: ' + JSON.stringify(info.labels));
    assert.equal(info.fits, true, 'sem scroll horizontal');
    assert.deepEqual(info.clipped, [], 'nenhum nome cortado');
    assert.ok(info.widths.every(w => w >= 50), JSON.stringify(info.widths));
    await page.click('.bottom-nav [data-route="assistant"]');
    await page.waitFor(`location.hash === '#assistant' && document.querySelector('#as-input')`, 'o assistente aberto pela barra');
    assert.equal(await page.eval(`document.querySelector('.bottom-nav .bn-item.active').innerText.trim()`), 'Assistente', 'o separador fica marcado');
  };
  try {
    await register();
    await check();
    await onlineMode(PROXY, check);
  } finally {
    await page.viewport(1280, 900, false);
  }
});

test('site online: o dono regista-se com o seu nome e a sua palavra-passe e vê a administração; os outros nomes não', async () => {
  const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `Object.defineProperty(window, 'STRONGGYM_DEMO', { get: () => true, set: () => {}, configurable: true });`,
  });
  const open = async () => {
    await page.clearCookies();
    await page.goto(SITE + '?online=' + Date.now());
    await page.waitFor(`typeof SG === 'object' && typeof rerender === 'function'`, 'o site online carregado');
    await portuguese();
    await page.waitText('Bom ter-te de volta.');
  };
  const sign = async (name, password) => {
    await page.click('Registar conta');
    await page.waitText('O teu próximo nível começa aqui.');
    await page.fill('username', name);
    await page.fill('password', password);
    await page.fill('password2', password);
    await page.submit('form.login-form');
    await page.waitFor(`typeof state === 'object' && state && state.user && state.user.username === ${JSON.stringify(name)}`, `a conta ${name}`);
  };
  try {
    await open();
    await page.eval(`localStorage.removeItem('stronggym-online-v2')`);
    await open();
    await sign('RodrigoAlmeida', 'a-minha-palavra-passe');
    assert.equal(await page.eval(`state.user.role`), 'admin');
    assert.ok(await page.eval(`!!document.querySelector('select.mode-select, .sidebar-mode')`), 'tem o seletor da administração');
    await page.eval(`location.hash = '#admin'`);
    await page.waitText('Uma app. Toda a visão.');
    // terminar a sessão e voltar a entrar com as mesmas credenciais
    await page.eval(`location.hash = '#account'`);
    await page.waitFor(`document.querySelector('[data-action="logout"]')`, 'terminar sessão');
    await page.click('[data-action="logout"]');
    await page.waitText('Bom ter-te de volta.');
    await page.fill('username', 'RodrigoAlmeida');
    await page.fill('password', 'errada');
    await page.submit('form.login-form');
    await page.waitText('Palavra-passe incorreta.');
    await page.fill('password', 'a-minha-palavra-passe');
    await page.submit('form.login-form');
    await page.waitFor(`typeof state === 'object' && state && state.user && state.user.username === 'RodrigoAlmeida' && state.user.role === 'admin'`, 'o dono dentro da conta');
    // outro nome qualquer é só membro
    await page.eval(`localStorage.removeItem('stronggym-online-v2')`);
    await open();
    await sign('Rodrigo', 'a-minha-palavra-passe');
    assert.equal(await page.eval(`state.user.role`), 'member');
    assert.equal(await page.eval(`!!document.querySelector('select.mode-select, .sidebar-mode')`), false);
    await page.eval(`location.hash = '#admin'`);
    await page.waitFor(`!document.body.innerText.includes('Uma app. Toda a visão.')`, 'o membro não vê a administração');
  } finally {
    await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    await page.eval(`localStorage.removeItem('stronggym-online-v2')`);
  }
});

/* ---------- o que o cliente pediu: refeições saudáveis e melhorar o treino ---------- */

test('modo básico: pede uma refeição que te apetece e recebe uma versão saudável, com quantidades para as tuas metas e alergias', async () => {
  await register();
  await createPlan('quero ganhar massa muscular, sou vegano, alérgico a soja', 4);
  await openAssistant();
  await basicMode();
  await resetFake();
  await ask('Tenho vontade de comer pizza');
  const reply = (await thread()).at(-1);
  assert.match(reply, /Pizza, versão saudável: Pizza de pita com grão-de-bico e legumes/, 'vegano sem soja: grão-de-bico, não tofu');
  assert.match(reply, /Cabe nas tuas metas: ≈ \d+ kcal e \d+ g de proteína/);
  assert.match(reply, /Ingredientes/);
  assert.match(reply, /Grão-de-bico cozido — \d+ g/);
  assert.match(reply, /Como fazer/);
  assert.match(reply, /Porque é melhor/);
  const ingredients = reply.split('Ingredientes')[1].split('Como fazer')[0];
  assert.doesNotMatch(ingredients, /Tofu|Queijo|Mozarela|Frango|\bOvo|Claras|Leite|Iogurte|soja/i, 'nada que um vegano alérgico a soja não possa comer');
  assert.equal((await fakeRequests()).length, 0, 'tudo no modo básico, sem IA');
  await page.click('Outra versão');
  await page.waitFor(`document.querySelectorAll('.as-msg.as-bot').length === 2 && !document.querySelector('.as-typing')`, 'outra versão');
  await ask('quero um gelado');
  assert.match((await thread()).at(-1), /Gelado, versão saudável: Gelado de banana, frutos vermelhos e proteína/);
  await ask('apetece-me um hambúrguer');
  assert.match((await thread()).at(-1), /Hambúrguer de feijão e aveia/);
});

test('modo básico: pede "melhora o meu plano de treino", carrega num botão e o My Plan muda; desfazer repõe-no', async () => {
  await register();
  await createPlan('quero perder peso, sou iniciante, no ginásio', 3);
  await openAssistant();
  await basicMode();
  await ask('Melhora o meu plano de treino');
  const review = (await thread()).at(-1);
  assert.match(review, /O teu plano agora: 3 treinos por semana/);
  assert.match(review, /O que eu mudava/);
  const labels = await page.eval(`[...document.querySelectorAll('.as-action')].map(b => b.innerText.trim())`);
  assert.ok(labels.includes('Mais 1 dia de treino'), JSON.stringify(labels));
  assert.ok(labels.includes('Passar para treino em casa'));
  await page.click('Mais 1 dia de treino');
  await page.waitFor(`[...document.querySelectorAll('.as-msg.as-bot')].some(m => m.innerText.includes('Feito! Ajustei o teu My Plan'))`, 'o ajuste');
  assert.match((await thread()).at(-1), /treinos por semana: 3 → 4/);
  // o My Plan mostra 4 treinos e diz que foi o assistente
  await page.eval(`location.hash = '#my_plan'`);
  await page.waitText('Ajustado pelo assistente');
  assert.match(await page.text(), /Ajustado pelo assistente: 4 treinos por semana/);
  assert.equal(await page.eval(`document.querySelectorAll('.mp-week .mp-day').length`), 4, 'o plano tem 4 treinos');
  // voltar e desfazer
  await page.eval(`location.hash = '#assistant'`);
  await page.waitFor(`document.querySelector('.as-action')`, 'os botões continuam lá');
  await page.click('Desfazer');
  await page.waitFor(`[...document.querySelectorAll('.as-msg.as-bot')].some(m => m.innerText.includes('Desfeito'))`, 'desfazer');
  await page.eval(`location.hash = '#my_plan'`);
  await page.waitFor(`!document.body.innerText.includes('Ajustado pelo assistente') && document.querySelectorAll('.mp-week .mp-day').length === 3`, 'o plano original');
  // pedido escrito e o botão "Repor o plano original" do My Plan
  await page.eval(`location.hash = '#assistant'`);
  await page.waitFor(`document.querySelector('#as-input')`, 'o assistente');
  await ask('quero treinar 5 dias por semana e foco em glúteos');
  assert.match((await thread()).at(-1), /treinos por semana: 3 → 5/);
  assert.match((await thread()).at(-1), /foco em glúteos/);
  await page.eval(`location.hash = '#my_plan'`);
  await page.waitText('Repor o plano original');
  assert.equal(await page.eval(`document.querySelectorAll('.mp-week .mp-day').length`), 5);
  await page.click('Repor o plano original');
  await page.waitFor(`!document.body.innerText.includes('Ajustado pelo assistente') && document.querySelectorAll('.mp-week .mp-day').length === 3`, 'o plano original reposto');
});

test('com a IA ligada, um pedido de treino é feito no My Plan e a resposta sobre o plano traz botões que funcionam', async () => {
  await register();
  await createPlan('quero ganhar massa muscular, sou intermédio, no ginásio', 3);
  await openAssistant();
  await resetFake();
  await ask('quero treinar 4 dias por semana');
  assert.match((await thread()).at(-1), /^A\|Feito! Ajustei o teu My Plan/);
  assert.equal((await fakeRequests()).length, 0, 'o ajuste fez-se sem gastar a IA');
  await ask('Melhora o meu plano de treino');
  assert.equal((await fakeRequests()).length, 1, 'esta foi para a IA');
  assert.match((await thread()).at(-1), /Resposta de teste: Melhora o meu plano de treino/);
  const before = await page.eval(`JSON.parse(localStorage.getItem(mpKey())).tweaks.focus || []`);
  const label = await page.eval(`[...document.querySelectorAll('.as-action')].map(b => b.innerText.trim()).find(t => t.startsWith('Foco em'))`);
  assert.ok(label, 'há um botão de foco');
  await page.click(label);
  await page.waitFor(`[...document.querySelectorAll('.as-msg.as-bot')].some(m => m.innerText.includes('foco em'))`, 'o foco aplicado');
  const after = await page.eval(`JSON.parse(localStorage.getItem(mpKey())).tweaks.focus`);
  assert.ok(after.length > before.length, `${before} -> ${after}`);
});

test('modo básico: as dúvidas de ginásio e nutrição têm resposta e a conversa aguenta português e inglês', async () => {
  await register();
  await createPlan();
  await openAssistant();
  await basicMode();
  for (const [question, answer] of [['Como perco a barriga?', /Não é possível escolher de onde se perde gordura/], ['Quanta proteína devo comer?', /No teu plano são \d+ g por dia/],
    ['Devo tomar creatina?', /mais estudados/], ['Quanto descanso entre séries?', /2 a 3 minutos/], ['Estou sem motivação', /hábito/]]) {
    await ask(question);
    assert.match((await thread()).at(-1), answer, question);
  }
  await ask('qual é a capital da França?');
  assert.match((await thread()).at(-1), /Ainda não percebi bem esse pedido \(estou no modo básico, sem IA\)/);
  await page.click('button[data-action="toggle-lang"]');
  await page.waitText('Talk to your fitness and nutrition assistant');
  await ask('I really want a burger');
  assert.match((await thread()).at(-1), /Burger, healthy version/);
  assert.match(await page.eval(`document.querySelector('.as-mode').innerText`), /Basic mode/);
});

test('as respostas com botões cabem no telemóvel, sem barra lateral e com os botões utilizáveis', async () => {
  await register();
  await createPlan();
  await openAssistant();
  await basicMode();
  await page.viewport(375, 812, true);
  try {
    await page.goto(SITE + '#assistant');
    await page.waitFor(`document.querySelector('#as-input')`, 'o assistente no telemóvel');
    await ask('Melhora o meu plano de treino');
    await ask('Tenho vontade de comer pizza');
    const info = await page.eval(`(() => {
      const actions = [...document.querySelectorAll('.as-action')];
      return { fits: document.documentElement.scrollWidth <= window.innerWidth, buttons: actions.length,
        clipped: actions.filter(b => b.getBoundingClientRect().right > window.innerWidth + 1 || b.getBoundingClientRect().height < 30).map(b => b.innerText),
        bubble: [...document.querySelectorAll('.as-bubble')].every(b => b.getBoundingClientRect().right <= window.innerWidth + 1),
        mode: !!document.querySelector('.as-mode') };
    })()`);
    assert.equal(info.fits, true, 'sem scroll horizontal');
    assert.ok(info.buttons >= 1);
    assert.deepEqual(info.clipped, []);
    assert.equal(info.bubble, true);
    assert.equal(info.mode, true);
  } finally {
    await page.viewport(1280, 900, false);
  }
});

test('o assistente ajusta os treinos por semana por cima da escolha do cliente, e mudar a escolha no My Plan manda de novo', async () => {
  await register();
  await createPlan('quero perder peso, sou iniciante, no ginásio', 3);
  await openAssistant();
  await basicMode();
  await ask('quero treinar 5 dias por semana');
  assert.match((await thread()).at(-1), /treinos por semana: 3 → 5/);
  await page.eval(`location.hash = '#my_plan'`);
  await page.waitText('Ajustado pelo assistente');
  assert.equal(await page.eval(`document.querySelectorAll('.mp-week .mp-day').length`), 5);
  assert.equal(await page.eval(`document.querySelector('#mp-days').value`), '5');
  // o cliente muda os treinos no My Plan: a escolha dele passa a mandar e o aviso do assistente desaparece
  await page.eval(`(() => { const s = document.querySelector('#mp-days'); s.value = '2'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await page.waitFor(`document.querySelectorAll('.mp-week .mp-day').length === 2`, 'o plano com 2 treinos');
  assert.ok(!(await page.text()).includes('Ajustado pelo assistente'), 'sem ajustes do assistente');
  // "Repor o plano original" volta à escolha do cliente, nunca ao texto do objetivo
  await page.eval(`location.hash = '#assistant'`);
  await page.waitFor(`document.querySelector('#as-input')`, 'o assistente');
  await ask('quero um treino mais difícil');
  await page.eval(`location.hash = '#my_plan'`);
  await page.waitText('Repor o plano original');
  await page.click('Repor o plano original');
  await page.waitFor(`!document.body.innerText.includes('Ajustado pelo assistente')`, 'o plano original');
  assert.equal(await page.eval(`document.querySelectorAll('.mp-week .mp-day').length`), 2, 'a escolha do cliente fica');
});
