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
