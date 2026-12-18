/* Backend: contas, sessões, donos e limites de tentativas. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client, fixture, member, uniqueName } from './client.mjs';

test('health e version respondem sem sessão', async () => {
  const c = new Client();
  assert.deepEqual((await c.call('GET', 'health')).data, { ok: true, database: 'mysql' });
  const version = await c.call('GET', 'version');
  assert.equal(version.status, 200);
  assert.match(version.data.version, /^\d+$/);
});

test('registo: regras do nome de utilizador e da palavra-passe', async () => {
  fixture('clear-attempts');
  const c = new Client();
  for (const bad of ['ab', 'com espaço', 'emoji😀', 'a'.repeat(31), '', null]) {
    assert.equal((await c.register(bad, 'segura123')).status, 400, String(bad));
  }
  assert.equal((await c.register(uniqueName('curta'), '1234')).status, 400);
  assert.equal((await c.call('POST', 'register', { username: uniqueName('x') })).status, 400);
});

test('registo cria um membro no primeiro plano visível, com cookie seguro', async () => {
  fixture('clear-attempts');
  const c = new Client();
  const name = uniqueName('novo');
  const r = await c.register(name, 'segura123');
  assert.equal(r.status, 200);
  assert.equal(r.data.user.username, name);
  assert.equal(r.data.user.role, 'member');
  assert.equal(r.data.user.plan, 'essential');
  assert.match(r.data.csrf, /^[0-9a-f]{64}$/);
  assert.match(c.setCookie, /HttpOnly/);
  assert.match(c.setCookie, /SameSite=Lax/);
  assert.match(c.setCookie, /Path=\/backend\/api/);
  assert.equal(JSON.stringify(r.data).includes('password'), false);
});

test('nome de utilizador repetido (sem distinguir maiúsculas) dá 409', async () => {
  const m = await member('dup');
  const r = await new Client().register(m.username.toUpperCase(), 'outra123');
  assert.equal(r.status, 409);
  assert.match(r.data.error, /Já existe uma conta/);
});

test('login: códigos de erro iguais aos do modo online e sem distinguir maiúsculas', async () => {
  const m = await member('login');
  const c = new Client();
  let r = await c.login('ninguem' + Date.now(), 'x');
  assert.equal(r.status, 404);
  assert.equal(r.data.code, 'user_not_found');
  r = await c.login(m.username, 'errada');
  assert.equal(r.status, 401);
  assert.equal(r.data.code, 'wrong_password');
  assert.equal(r.data.error, 'Palavra-passe incorreta.');
  r = await c.login(m.username.toUpperCase(), 'segura123');
  assert.equal(r.status, 200);
  assert.equal((await c.state()).user.username, m.username);
});

test('state exige sessão e não mostra palavras-passe', async () => {
  assert.equal((await new Client().call('GET', 'state')).status, 401);
  const m = await member('estado');
  const s = await m.state();
  for (const key of ['user', 'plans', 'classes', 'bookings', 'visits', 'workout', 'progress', 'challenges', 'notices', 'tickets', 'occupancy', 'stats', 'csrf']) {
    assert.ok(key in s, key);
  }
  assert.equal('admin' in s, false);
  assert.equal(JSON.stringify(s).includes('password'), false);
  assert.equal(s.workout.id, 'starter');
  assert.deepEqual(s.stats, { weeklyVisits: 0, weeklyGoal: 4, points: 0, streak: 0 });
});

test('logout termina a sessão no servidor e apaga o cookie', async () => {
  const m = await member('sair');
  const old = m.cookie;
  assert.equal((await m.logout()).status, 200);
  assert.match(m.setCookie, /Max-Age=0/);
  const again = new Client();
  again.cookie = old;
  assert.equal((await again.call('GET', 'state')).status, 401);
});

test('CSRF: ações sem token ou com token errado são recusadas', async () => {
  const m = await member('csrf');
  assert.equal((await m.call('POST', 'action', { action: 'checkin.toggle' }, { 'X-CSRF-Token': '' })).status, 403);
  assert.equal((await m.call('POST', 'action', { action: 'checkin.toggle' }, { 'X-CSRF-Token': 'a'.repeat(64) })).status, 403);
  assert.equal((await m.call('POST', 'logout', {}, { 'X-CSRF-Token': 'x' })).status, 403);
});

test('donos: RodrigoAlmeida e GuilhermeSantos são administradores com o plano oculto "Dono"', async () => {
  const owners = JSON.parse(fixture('owners'));
  assert.deepEqual(owners.map(o => o.username), ['RodrigoAlmeida', 'GuilhermeSantos']);
  for (const o of owners) {
    assert.equal(o.role, 'admin');
    assert.equal(o.plan, 'owner');
    assert.equal(o.hash, '$2y$', 'bcrypt, nunca o antigo hash "web:" que esteve público');
  }
  const s = await (await member('planos')).state();
  assert.deepEqual(s.plans.find(p => p.id === 'owner')?.hidden, true);
});

const OWNER_PASSWORD = process.env.STRONGGYM_OWNER_PASSWORD;

test('os donos entram com a palavra-passe do .env; ao mudá-la a antiga deixa de servir e as sessões fecham', async () => {
  assert.ok(OWNER_PASSWORD && OWNER_PASSWORD.length >= 12, 'o teste precisa de STRONGGYM_OWNER_PASSWORD');
  fixture('clear-attempts');
  assert.equal((await new Client().login('RodrigoAlmeida', 'errada')).status, 401);
  const open = new Client();
  assert.equal((await open.login('RodrigoAlmeida', OWNER_PASSWORD)).status, 200);
  const nova = 'Nova-' + OWNER_PASSWORD;
  fixture('owners-sync', nova);
  try {
    assert.equal((await open.call('GET', 'state')).status, 401, 'a sessão aberta fecha');
    assert.equal((await new Client().login('RodrigoAlmeida', OWNER_PASSWORD)).status, 401);
    assert.equal((await new Client().login('RodrigoAlmeida', nova)).status, 200);
  } finally {
    fixture('owners-sync', OWNER_PASSWORD);
  }
  assert.equal((await new Client().login('RodrigoAlmeida', OWNER_PASSWORD)).status, 200);
});

test('sem palavra-passe no .env, um dono com o antigo hash "web:" fica bloqueado', async () => {
  fixture('clear-attempts');
  fixture('owner-web', 'GuilhermeSantos', 'a-palavra-passe-antiga');
  try {
    fixture('owners-sync', '');
    assert.equal(fixture('hash', 'GuilhermeSantos'), '!');
    assert.equal((await new Client().login('GuilhermeSantos', 'a-palavra-passe-antiga')).status, 401);
  } finally {
    fixture('owners-sync', OWNER_PASSWORD);
  }
  assert.equal((await new Client().login('GuilhermeSantos', OWNER_PASSWORD)).status, 200);
});

test('palavras-passe do site online (web:) funcionam e passam a bcrypt', async () => {
  fixture('clear-attempts');
  const name = uniqueName('web');
  fixture('web-user', name, 'Segredo-Web-1');
  assert.equal(fixture('hash', name), 'web:');
  const c = new Client();
  assert.equal((await c.login(name, 'errada')).status, 401);
  assert.equal((await c.login(name, 'Segredo-Web-1')).status, 200);
  assert.equal(fixture('hash', name), '$2y$');
  assert.equal((await new Client().login(name, 'Segredo-Web-1')).status, 200);
});

test('8 tentativas erradas bloqueiam esse utilizador (429), mas não os outros', async () => {
  const victim = await member('alvo');
  const other = await member('outro');
  const attacker = new Client();
  for (let i = 0; i < 8; i++) assert.equal((await attacker.login(victim.username, 'errada' + i)).status, 401);
  const blocked = await attacker.login(victim.username, 'segura123');
  assert.equal(blocked.status, 429);
  assert.match(blocked.data.error, /Demasiadas tentativas/);
  assert.equal((await new Client().login(other.username, 'segura123')).status, 200);
  fixture('clear-attempts');
});

test('no máximo 10 contas novas por hora a partir do mesmo IP', async () => {
  fixture('clear-attempts');
  for (let i = 0; i < 10; i++) assert.equal((await new Client().register(uniqueName('lim'))).status, 200);
  const r = await new Client().register(uniqueName('lim'));
  assert.equal(r.status, 429);
  fixture('clear-attempts');
});
