/* Backend: proteções do pedido HTTP (origem, tipo de conteúdo, JSON, métodos). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { API, Client, member } from './client.mjs';

test('pedidos de outro site (Origin diferente) são recusados', async () => {
  const r = await new Client().call('POST', 'login', { username: 'x', password: 'y' }, { Origin: 'https://evil.example' });
  assert.equal(r.status, 403);
  assert.equal(r.data.error, 'Origem do pedido não autorizada.');
});

test('só aceita JSON: tipo errado, JSON inválido, lista ou corpo vazio', async () => {
  const c = new Client();
  assert.equal((await c.call('POST', 'login', 'username=x', { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await c.call('POST', 'login', '{isto não é json', { 'Content-Type': 'application/json' })).status, 400);
  assert.equal((await c.call('POST', 'login', '[1,2]', { 'Content-Type': 'application/json' })).status, 400);
  const empty = await fetch(`${API}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' } });
  assert.equal(empty.status, 413);
});

test('métodos e rotas desconhecidos', async () => {
  const m = await member('rotas');
  assert.equal((await m.call('PUT', 'state', {})).status, 405);
  assert.equal((await m.call('POST', 'inventada', {})).status, 404);
  assert.equal((await m.call('GET', 'inventada')).status, 404);
});

test('respostas da API não ficam em cache e têm cabeçalhos de segurança', async () => {
  const res = await fetch(`${API}/health`);
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
});

test('valores que não são texto são recusados e a resposta continua a ser JSON', async () => {
  const m = await member('tipos');
  for (const payload of [{ action: 'class.book', id: [1] }, { action: 'subscription.change', plan: { x: 1 } }, { action: 'challenge.join', id: true }]) {
    const r = await m.call('POST', 'action', payload);
    assert.ok(r.data, `resposta sem JSON em ${payload.action}`);
    assert.equal(r.status, 400, `${payload.action}: ${JSON.stringify(r.data)}`);
  }
});

test('o limite de tentativas de login não se contorna escrevendo o nome com acentos', async () => {
  const m = await member('acentos');
  for (let i = 0; i < 8; i++) assert.equal((await new Client().login(m.username, 'errada')).status, 401);
  assert.equal((await new Client().login(m.username.replace('e', 'é'), 'errada')).status, 429);
});

test('um cookie de sessão malformado pede login em vez de dar erro interno', async () => {
  const r = await new Client().call('GET', 'state', undefined, { Cookie: 'stronggym_session[]=x' });
  assert.equal(r.status, 401, JSON.stringify(r.data));
});
