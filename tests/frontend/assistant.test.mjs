/* Frontend: assistente de treino e nutrição (assistant.js). Sem servidor: a API do site é simulada. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { read, memoryStorage } from './load.mjs';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** assistant.js (com o My Plan, de que depende) e o mínimo do app.js: e(), icon(), heading(), render() e api. */
function loadAssistant({ lang = 'pt', user = { id: 'u1', role: 'member' }, assistantAi = true, reply = async () => ({ reply: 'Olá!' }), demo = false, url = '', fetchImpl = null } = {}) {
  const SG = { lang, L: (pt, en) => (lang === 'en' ? en : pt), t: x => x, locale: () => (lang === 'en' ? 'en-GB' : 'pt-PT') };
  const calls = [];
  const fetches = [];
  const renders = { count: 0 };
  const context = vm.createContext({
    SG, console, Intl, localStorage: memoryStorage(), sessionStorage: memoryStorage(),
    state: { user, assistantAi, progress: [] },
    e: escapeHtml,
    icon: name => `<i data-icon="${name}"></i>`,
    heading: (title, sub, actions, eyebrow) => `<h1>${title}</h1><p>${sub}</p><div class="actions">${actions}</div><small>${eyebrow}</small>`,
    render: () => { renders.count++; },
    isDemo: demo,
    fetch: async (...args) => { fetches.push(args); return context.__fetch(...args); },
    api: { request: async (path, body) => { calls.push({ path, body: JSON.parse(JSON.stringify(body)) }); return context.__reply(path, body); } },
  });
  context.__reply = reply;
  context.__fetch = fetchImpl ?? (async () => new Response(JSON.stringify({ reply: 'Resposta do servidor intermédio' }), { status: 200 }));
  context.window = context;
  context.STRONGGYM_ASSISTANT_URL = url;
  vm.runInContext(read('frontend/myplan.js') + '\n' + read('frontend/myplan-food.js') + '\n' + read('frontend/assistant.js')
    + '\n;this.AS = AS; this.mpKey = mpKey; this.asOn = asOn;', context);
  return Object.assign(context, { calls, renders, fetches });
}

const plain = value => JSON.parse(JSON.stringify(value));
const savePlan = (ctx, goalText = 'quero ganhar massa muscular, sou vegano, alérgico a amendoim, 4 dias') =>
  ctx.localStorage.setItem(ctx.mpKey(), JSON.stringify({ profile: { age: 25, sex: 'm', height: 178, weight: 80 }, goalText, where: { place: 'gym', equipment: [] } }));

/* ---------- texto da resposta ---------- */

test('a resposta é escapada: HTML e scripts viram texto, sem tags nem ligações', () => {
  const { asFormat } = loadAssistant();
  const attacks = [
    '<script>alert(1)</script>', '<img src=x onerror="alert(1)">', '<a href="javascript:alert(1)">clica</a>', '[clica](javascript:alert(1))',
    '**<b onmouseover=alert(1)>x</b>**', '"><svg/onload=alert(1)>', '</p><iframe src=//evil.example></iframe>',
  ];
  for (const attack of attacks) {
    const html = asFormat(attack);
    assert.ok(!/<(script|img|a|svg|iframe|b)\b/i.test(html), `${attack} -> ${html}`);
    assert.ok(!/\son\w+=/.test(html.replace(/&quot;|&#39;/g, '')) || !/<[^>]*\son\w+=/.test(html), `${attack} -> atributo perigoso: ${html}`);
  }
  assert.equal(asFormat('[clica](javascript:alert(1))'), '<p>[clica](javascript:alert(1))</p>', 'o markdown de ligações não é interpretado');
});

test('parágrafos, listas, negrito e títulos', () => {
  const { asFormat } = loadAssistant();
  assert.equal(asFormat('Primeiro.\n\nSegundo **forte** aqui.'), '<p>Primeiro.</p><p>Segundo <strong>forte</strong> aqui.</p>');
  assert.equal(asFormat('Duas linhas\nno mesmo bloco'), '<p>Duas linhas<br>no mesmo bloco</p>');
  assert.equal(asFormat('- ovos\n- **aveia**\n* leite'), '<ul><li>ovos</li><li><strong>aveia</strong></li><li>leite</li></ul>');
  assert.equal(asFormat('1. aquecer\n2) treinar\n3. alongar'), '<ol><li>aquecer</li><li>treinar</li><li>alongar</li></ol>');
  assert.equal(asFormat('## Plano\nTexto'), '<p><strong>Plano</strong><br>Texto</p>');
  assert.equal(asFormat('Antes:\n\n- a\n- b\n\nDepois.'), '<p>Antes:</p><ul><li>a</li><li>b</li></ul><p>Depois.</p>');
  assert.equal(asFormat('Lista mista\n- a\nnão é lista'), '<p>Lista mista<br>- a<br>não é lista</p>');
  assert.equal(asFormat(''), '');
  assert.equal(asFormat(null), '');
  assert.equal(asFormat('   \n\n  '), '');
  assert.equal(asFormat('a < b e c > d & "e"'), '<p>a &lt; b e c &gt; d &amp; &quot;e&quot;</p>');
});

/* ---------- resumo do cliente ---------- */

test('sem My Plan não há resumo; com My Plan o resumo tem o objetivo, a dieta, as alergias e as metas', () => {
  const ctx = loadAssistant();
  assert.deepEqual(plain(ctx.asContext()), {});
  savePlan(ctx);
  const c = plain(ctx.asContext());
  assert.equal(c.goal, 'Ganhar massa muscular');
  assert.equal(c.place, 'gym');
  assert.equal(c.diet, 'Vegano');
  assert.equal(c.allergies, 'amendoim');
  assert.equal(c.days, 4);
  assert.deepEqual([c.age, c.sex, c.height, c.weight], [25, 'm', 178, 80]);
  assert.ok(c.kcal > 2000 && c.kcal < 4500, `kcal ${c.kcal}`);
  assert.ok(c.protein >= 100 && c.protein <= 250, `proteína ${c.protein}`);
});

test('o resumo vai sempre em português, mesmo com o site em inglês, e o último peso registado tem prioridade', () => {
  const ctx = loadAssistant({ lang: 'en' });
  savePlan(ctx);
  ctx.state.progress = [{ weight: 82 }, { weight: 78.5 }];
  const c = plain(ctx.asContext());
  assert.equal(c.goal, 'Ganhar massa muscular');
  assert.equal(c.weight, 78.5);
});

test('só o peso registado também conta, e dados estragados não deitam nada abaixo', () => {
  const ctx = loadAssistant();
  ctx.state.progress = [{ weight: 70 }];
  assert.deepEqual(plain(ctx.asContext()), { weight: 70 });
  ctx.localStorage.setItem(ctx.mpKey(), '{"profile": 5, "goalText": {}, "where": []}');
  assert.doesNotThrow(() => ctx.asContext());
  ctx.localStorage.setItem(ctx.mpKey(), 'não é JSON');
  assert.doesNotThrow(() => ctx.asContext());
  ctx.state = null;
  assert.doesNotThrow(() => ctx.asContext());
});

/* ---------- enviar mensagens ---------- */

test('enviar: o pedido leva as últimas mensagens, o resumo e o idioma; a resposta entra na conversa e fica guardada', async () => {
  const ctx = loadAssistant();
  savePlan(ctx);
  await ctx.asSend('  Que treino faço hoje?  ');
  assert.equal(ctx.calls.length, 1);
  const call = ctx.calls[0];
  assert.equal(call.path, '/api/assistant');
  assert.deepEqual(call.body.messages, [{ role: 'user', content: 'Que treino faço hoje?' }]);
  assert.equal(call.body.lang, 'pt');
  assert.equal(call.body.context.goal, 'Ganhar massa muscular');
  assert.deepEqual(plain(ctx.AS.messages), [{ role: 'user', content: 'Que treino faço hoje?' }, { role: 'assistant', content: 'Olá!' }]);
  assert.equal(ctx.AS.busy, false);
  assert.equal(ctx.AS.error, '');
  assert.ok(ctx.renders.count >= 2, 'desenhou ao enviar e ao receber');
  assert.deepEqual(JSON.parse(ctx.sessionStorage.getItem('stronggym-assistant-u1')), plain(ctx.AS.messages));
  assert.equal(ctx.localStorage.getItem('stronggym-assistant-u1'), null, 'a conversa não fica guardada para sempre');
});

test('em inglês o pedido diz lang "en"', async () => {
  const ctx = loadAssistant({ lang: 'en' });
  await ctx.asSend('hello');
  assert.equal(ctx.calls[0].body.lang, 'en');
});

test('só as últimas 12 mensagens seguem para o servidor e só 30 ficam guardadas', async () => {
  const ctx = loadAssistant();
  const old = [];
  for (let i = 0; i < 25; i++) old.push({ role: 'user', content: `p${i}` }, { role: 'assistant', content: `r${i}` });
  ctx.sessionStorage.setItem('stronggym-assistant-u1', JSON.stringify(old));
  await ctx.asSend('a última');
  assert.equal(ctx.calls[0].body.messages.length, 12);
  assert.deepEqual(ctx.calls[0].body.messages.at(-1), { role: 'user', content: 'a última' });
  assert.ok(ctx.AS.messages.length <= 30, `${ctx.AS.messages.length} mensagens guardadas`);
  assert.equal(ctx.AS.messages.at(-1).role, 'assistant');
});

test('texto vazio, só espaços, assistente desligado ou mensagem enorme não enviam nada', async () => {
  const ctx = loadAssistant();
  for (const text of ['', '   ', '\n\t', null, undefined]) await ctx.asSend(text);
  assert.equal(ctx.calls.length, 0);
  await ctx.asSend('x'.repeat(2001));
  assert.equal(ctx.calls.length, 0);
  assert.match(ctx.AS.error, /demasiado longa/);
  assert.equal(ctx.AS.messages.length, 0);
  const off = loadAssistant({ assistantAi: false });
  await off.asSend('olá');
  assert.equal(off.calls.length, 0);
});

test('enquanto espera a resposta, uma segunda mensagem é ignorada', async () => {
  let release;
  const ctx = loadAssistant({ reply: () => new Promise(resolve => { release = () => resolve({ reply: 'ok' }); }) });
  const first = ctx.asSend('primeira');
  await new Promise(r => setImmediate(r));
  assert.equal(ctx.AS.busy, true);
  await ctx.asSend('segunda');
  release();
  await first;
  assert.equal(ctx.calls.length, 1);
  assert.deepEqual(plain(ctx.AS.messages).map(m => m.content), ['primeira', 'ok']);
});

test('erro: a mensagem do cliente fica, aparece o erro e "Tentar de novo" repete sem duplicar', async () => {
  let attempt = 0;
  const ctx = loadAssistant({ reply: async () => { if (++attempt === 1) throw new Error('O assistente está ocupado. Tenta daqui a um minuto.'); return { reply: 'Já consigo responder.' }; } });
  await ctx.asSend('olá');
  assert.equal(ctx.AS.error, 'O assistente está ocupado. Tenta daqui a um minuto.');
  assert.deepEqual(plain(ctx.AS.messages), [{ role: 'user', content: 'olá' }]);
  assert.equal(ctx.AS.busy, false);
  ctx.asHandleAction('as-retry', {});
  await new Promise(r => setTimeout(r, 10));
  assert.equal(ctx.calls.length, 2);
  assert.deepEqual(ctx.calls[1].body.messages, [{ role: 'user', content: 'olá' }], 'a mensagem não foi duplicada');
  assert.deepEqual(plain(ctx.AS.messages), [{ role: 'user', content: 'olá' }, { role: 'assistant', content: 'Já consigo responder.' }]);
  assert.equal(ctx.AS.error, '');
});

test('"Tentar de novo" sem mensagem pendente do cliente não faz nada', async () => {
  const ctx = loadAssistant();
  await ctx.asSend('olá');
  ctx.calls.length = 0;
  ctx.asHandleAction('as-retry', {});
  await new Promise(r => setTimeout(r, 10));
  assert.equal(ctx.calls.length, 0);
});

test('resposta vazia ou sem texto é tratada como erro', async () => {
  for (const answer of [{ reply: '' }, { reply: '   ' }, {}, null]) {
    const ctx = loadAssistant({ reply: async () => answer });
    await ctx.asSend('olá');
    assert.match(ctx.AS.error, /não respondeu/);
    assert.equal(ctx.AS.messages.length, 1);
  }
});

test('"Nova conversa" apaga a conversa e a sugestão envia a pergunta', async () => {
  const ctx = loadAssistant();
  await ctx.asSend('olá');
  ctx.asHandleAction('as-new', {});
  assert.deepEqual(plain(ctx.AS.messages), []);
  assert.deepEqual(JSON.parse(ctx.sessionStorage.getItem('stronggym-assistant-u1')), []);
  ctx.asHandleAction('as-suggest', { dataset: { text: 'Que treino posso fazer hoje?' } });
  await new Promise(r => setTimeout(r, 10));
  assert.equal(ctx.calls.at(-1).body.messages.at(-1).content, 'Que treino posso fazer hoje?');
});

/* ---------- cada conta tem a sua conversa ---------- */

test('a conversa é de cada conta, apaga-se ao terminar a sessão e uma resposta tardia não passa para outra conta', async () => {
  const ctx = loadAssistant();
  await ctx.asSend('pergunta da Ana');
  assert.equal(ctx.AS.messages.length, 2);

  ctx.state = { user: { id: 'u2', role: 'member' }, assistantAi: true, progress: [] };
  ctx.asLoad();
  assert.deepEqual(plain(ctx.AS.messages), [], 'outra conta começa vazia');

  ctx.state = { user: { id: 'u1', role: 'member' }, assistantAi: true, progress: [] };
  ctx.asLoad();
  assert.equal(ctx.AS.messages.length, 2, 'a conta original recupera a conversa');

  ctx.asReset();
  assert.equal(ctx.sessionStorage.getItem('stronggym-assistant-u1'), null);
  ctx.asLoad();
  assert.deepEqual(plain(ctx.AS.messages), []);

  // resposta que chega depois de a pessoa ter saído
  let release;
  const slow = loadAssistant({ reply: () => new Promise(resolve => { release = () => resolve({ reply: 'resposta tardia' }); }) });
  const pending = slow.asSend('olá');
  await new Promise(r => setImmediate(r));
  slow.asReset();
  slow.state = { user: { id: 'u2', role: 'member' }, assistantAi: true, progress: [] };
  slow.asLoad();
  release();
  await pending;
  assert.deepEqual(plain(slow.AS.messages), [], 'a resposta não entra na conversa de outra conta');
  assert.equal(slow.AS.error, '');
  assert.equal(slow.AS.busy, false);
});

/* ---------- o ecrã ---------- */

test('o ecrã: saudação, sugestões e formulário; depois da primeira mensagem só a conversa', async () => {
  const ctx = loadAssistant();
  let html = ctx.assistantPage();
  assert.match(html, /data-form="assistant\.send"/);
  assert.match(html, /<textarea id="as-input" name="text" rows="2" maxlength="2000" required/);
  assert.equal((html.match(/data-action="as-suggest"/g) || []).length, 4);
  assert.match(html, /Olá! Sou o assistente de treino e nutrição/);
  assert.doesNotMatch(html, /data-action="as-new"/, 'sem conversa não há "Nova conversa"');
  assert.match(html, /não substituem um médico/);

  await ctx.asSend('olá <b>negrito</b>');
  html = ctx.assistantPage();
  assert.equal((html.match(/data-action="as-suggest"/g) || []).length, 0);
  assert.match(html, /data-action="as-new"/);
  assert.match(html, /olá &lt;b&gt;negrito&lt;\/b&gt;/, 'a mensagem do cliente é escapada');
  assert.doesNotMatch(html, /Olá! Sou o assistente/);
});

test('o ecrã durante a espera e com erro', async () => {
  const ctx = loadAssistant({ reply: async () => { throw new Error('Sem ligação ao assistente. Tenta novamente.'); } });
  ctx.AS.messages.push({ role: 'user', content: 'olá' });
  ctx.AS.owner = 'u1';
  ctx.AS.busy = true;
  let html = ctx.assistantPage();
  assert.match(html, /class="as-bubble as-typing"/);
  assert.match(html, /<textarea[^>]* disabled/);
  assert.match(html, /<button class="btn btn-primary" type="submit" disabled>/);
  ctx.AS.busy = false;
  ctx.AS.error = 'Sem ligação <b>ao</b> assistente.';
  html = ctx.assistantPage();
  assert.match(html, /role="alert"/);
  assert.match(html, /Sem ligação &lt;b&gt;ao&lt;\/b&gt; assistente\./);
  assert.match(html, /data-action="as-retry"/);
});

test('o rascunho escrito não se perde quando o ecrã é desenhado de novo', () => {
  const ctx = loadAssistant();
  ctx.asLoad();
  ctx.AS.draft = 'a minha "pergunta" <a>';
  assert.match(ctx.assistantPage(), /<textarea[^>]*>a minha &quot;pergunta&quot; &lt;a&gt;<\/textarea>/);
});

test('com o assistente desligado: a equipa vê como o ligar, os membros só veem que não está disponível', () => {
  const admin = loadAssistant({ assistantAi: false, user: { id: 'a', role: 'admin' } }).assistantPage();
  assert.match(admin, /ANTHROPIC_API_KEY=sk-ant-…/);
  assert.match(admin, /\.env/);
  assert.doesNotMatch(admin, /<textarea/);
  const member = loadAssistant({ assistantAi: false }).assistantPage();
  assert.doesNotMatch(member, /ANTHROPIC_API_KEY|\.env/);
  assert.match(member, /ainda não está disponível/);
  assert.doesNotMatch(member, /<textarea/);
});

test('o ecrã em inglês', () => {
  const html = loadAssistant({ lang: 'en' }).assistantPage();
  assert.match(html, /<h1>Assistant<span/);
  assert.match(html, /Hi! I am the Strongym training and nutrition assistant/);
  assert.match(html, /placeholder="Write your question…"/);
  assert.doesNotMatch(html, /Olá|Escreve|Enviar/);
});

/* ---------- ligação ao resto do site ---------- */

test('app.js: separador no menu em todo o lado (também online), barra do telemóvel, rota, eventos, rascunho e fim de sessão', () => {
  const app = read('frontend/app.js');
  assert.match(app, /\['assistant','message','Assistente'\]/);
  assert.match(app, /const memberItems=\(\)=>memberNav\.filter\(x=>x\[0\]!=='food'\|\|sgFoodOn\(\)\)/, 'o menu só esconde o leitor de comida (computador); o assistente aparece sempre');
  assert.doesNotMatch(app, /route==='assistant'&&isDemo/, 'online #assistant já não volta ao painel');
  assert.match(app, /function bottomNav\(\)\{const items=\[[^\n]*\['assistant','message','Assistente'\]\]/, 'o telemóvel tem o Assistente na barra de baixo');
  assert.match(app, /assistant:assistantPage/);
  assert.match(app, /case'as-new':case'as-retry':case'as-suggest':asHandleAction\(action,el\)/);
  assert.match(app, /action==='assistant\.send'\)\{asHandleSubmit\(p\)/);
  assert.match(app, /ev\.target\.id==='as-input'\)AS\.draft=ev\.target\.value/);
  assert.match(app, /function resetTransient\(\)\{if\(typeof asReset==='function'\)asReset\(\)/);
  assert.match(app, /if\(route==='assistant'\)asAfterRender\(\)/);
  assert.match(read('frontend/styles.css'), /\.bottom-nav\{display:grid;grid-auto-flow:column;grid-auto-columns:minmax\(0,1fr\)/, 'a barra aguenta 6 separadores');
});

test('o assistente é carregado antes do app.js e fica guardado para funcionar sem internet', () => {
  const html = read('frontend/index.html');
  assert.ok(html.indexOf('./assistant.js') > html.indexOf('./myplan.js'), 'depois do My Plan, de que depende');
  assert.ok(html.indexOf('./assistant.js') < html.indexOf('./app.js'));
  assert.match(read('frontend/sw.js'), /'\.\/assistant\.js'/);
});

test('o assistente não está no site online: o demo.js não tem rota para ele', () => {
  assert.doesNotMatch(read('frontend/demo.js'), /assistant/i);
});

test('no assistant.js: nada é escrito com innerHTML a partir de texto da IA sem passar por e()', () => {
  const src = read('frontend/assistant.js');
  assert.doesNotMatch(src, /innerHTML\s*=/);
  assert.doesNotMatch(src, /\beval\(|new Function|document\.write/);
  assert.match(src, /const inline=s=>e\(s\)/, 'o texto da resposta é sempre escapado antes do negrito');
});

/* ---------- site online (GitHub Pages, telemóvel e apps): fala com o servidor intermédio ---------- */

const PROXY = 'https://stronggym-assistant.exemplo.workers.dev';

test('online: só está ligado se existir o endereço do servidor intermédio; no backend não conta', () => {
  assert.equal(loadAssistant({ demo: true, url: PROXY }).asOn(), true);
  assert.equal(loadAssistant({ demo: true, url: '' }).asOn(), false);
  assert.equal(loadAssistant({ demo: true, url: PROXY, assistantAi: false }).asOn(), true, 'o state do backend é ignorado online');
  assert.equal(loadAssistant({ demo: false, url: PROXY, assistantAi: false }).asOn(), false, 'com o backend manda o servidor PHP');
  assert.equal(loadAssistant({ demo: false, url: '', assistantAi: true }).asOn(), true);
});

test('online: o pedido vai para o servidor intermédio, sem cookies nem código CSRF, com a conversa, o resumo e o idioma', async () => {
  const ctx = loadAssistant({ demo: true, url: PROXY });
  savePlan(ctx);
  await ctx.asSend('Que treino faço hoje?');
  assert.equal(ctx.calls.length, 0, 'não passou pela API PHP');
  assert.equal(ctx.fetches.length, 1);
  const [url, init] = ctx.fetches[0];
  assert.equal(url, PROXY);
  assert.equal(init.method, 'POST');
  assert.deepEqual(plain(init.headers), { 'Content-Type': 'application/json' }, 'só o tipo de conteúdo: nada de sessão nem CSRF');
  assert.equal(init.credentials, 'omit', 'não envia cookies');
  const body = JSON.parse(init.body);
  assert.deepEqual(Object.keys(body).sort(), ['context', 'lang', 'messages']);
  assert.deepEqual(body.messages, [{ role: 'user', content: 'Que treino faço hoje?' }]);
  assert.equal(body.lang, 'pt');
  assert.equal(body.context.goal, 'Ganhar massa muscular');
  assert.deepEqual(plain(ctx.AS.messages), [{ role: 'user', content: 'Que treino faço hoje?' }, { role: 'assistant', content: 'Resposta do servidor intermédio' }]);
  assert.equal(ctx.AS.error, '');
});

test('online: erros do servidor intermédio aparecem com a mensagem dele; falhas de rede e respostas estragadas têm mensagem própria', async () => {
  const cases = [
    [async () => new Response(JSON.stringify({ error: 'Atingiste o limite de mensagens ao assistente nesta hora. Tenta mais tarde.' }), { status: 429 }), /limite de mensagens/],
    [async () => new Response(JSON.stringify({ error: 'O assistente está ocupado. Tenta daqui a um minuto.' }), { status: 503 }), /ocupado/],
    [async () => { throw new TypeError('Failed to fetch'); }, /Sem ligação ao assistente/],
    [async () => new Response('<html>erro</html>', { status: 502 }), /não respondeu/],
    [async () => new Response('isto não é JSON', { status: 200 }), /não respondeu/],
    [async () => new Response('null', { status: 200 }), /não respondeu/],
    [async () => new Response(JSON.stringify({ reply: '   ' }), { status: 200 }), /não respondeu/],
    [async () => new Response(JSON.stringify({}), { status: 200 }), /não respondeu/],
  ];
  for (const [fetchImpl, message] of cases) {
    const ctx = loadAssistant({ demo: true, url: PROXY, fetchImpl });
    await ctx.asSend('olá');
    assert.match(ctx.AS.error, message);
    assert.deepEqual(plain(ctx.AS.messages), [{ role: 'user', content: 'olá' }], 'a pergunta fica para tentar de novo');
    assert.equal(ctx.AS.busy, false);
  }
});

test('online: "Tentar de novo" repete o pedido ao servidor intermédio sem duplicar a pergunta', async () => {
  let attempt = 0;
  const ctx = loadAssistant({ demo: true, url: PROXY, fetchImpl: async () => (++attempt === 1 ? new Response('{}', { status: 503 }) : new Response(JSON.stringify({ reply: 'Agora sim' }), { status: 200 })) });
  await ctx.asSend('olá');
  assert.ok(ctx.AS.error);
  ctx.asHandleAction('as-retry', {});
  await new Promise(r => setTimeout(r, 10));
  assert.equal(ctx.fetches.length, 2);
  assert.deepEqual(JSON.parse(ctx.fetches[1][1].body).messages, [{ role: 'user', content: 'olá' }]);
  assert.deepEqual(plain(ctx.AS.messages).map(m => m.content), ['olá', 'Agora sim']);
});

test('online: o ecrã mostra o chat quando há servidor intermédio e, sem ele, explica como ligar (só à equipa)', () => {
  assert.match(loadAssistant({ demo: true, url: PROXY }).assistantPage(), /data-form="assistant\.send"/);
  const admin = loadAssistant({ demo: true, url: '', user: { id: 'a', role: 'admin' } }).assistantPage();
  assert.match(admin, /STRONGGYM_ASSISTANT_URL/);
  assert.match(admin, /assistant-proxy/);
  assert.doesNotMatch(admin, /<textarea/);
  const member = loadAssistant({ demo: true, url: '' }).assistantPage();
  assert.doesNotMatch(member, /STRONGGYM_ASSISTANT_URL|assistant-proxy|\.env/);
  assert.match(member, /ainda não está disponível/);
  const server = loadAssistant({ demo: false, assistantAi: false, user: { id: 'a', role: 'admin' } }).assistantPage();
  assert.match(server, /ANTHROPIC_API_KEY=sk-ant-…/, 'com o backend a nota continua a falar do .env');
  assert.doesNotMatch(server, /STRONGGYM_ASSISTANT_URL/);
});

test('config.js: o endereço do servidor intermédio é público, vem vazio e pode ser definido de fora', () => {
  const config = read('frontend/config.js');
  assert.match(config, /window\.STRONGGYM_ASSISTANT_URL = window\.STRONGGYM_ASSISTANT_URL \|\| ''/);
  assert.doesNotMatch(config, /sk-ant-/);
  const w = { };
  const context = vm.createContext({ window: w, location: { hostname: 'almeida394.github.io', protocol: 'https:', href: 'https://almeida394.github.io/stronggym/frontend/' }, URL });
  vm.runInContext(config, context);
  assert.equal(w.STRONGGYM_DEMO, true);
  assert.equal(w.STRONGGYM_ASSISTANT_URL, '');
  const preset = { STRONGGYM_ASSISTANT_URL: PROXY };
  vm.runInContext(config, vm.createContext({ window: preset, location: { hostname: 'x.github.io', protocol: 'https:', href: 'https://x.github.io/' }, URL }));
  assert.equal(preset.STRONGGYM_ASSISTANT_URL, PROXY);
});
