/* Frontend: modo online (GitHub Pages), em que o demo.js faz de backend dentro do navegador. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Os objetos vêm de outro contexto (vm): converte-os para comparar.
const plain = value => JSON.parse(JSON.stringify(value));
import { loadDemo, memoryStorage } from './load.mjs';

const rejects = async (promise, status, code) => {
  try { await promise; } catch (error) {
    assert.equal(error.status, status, error.message);
    if (code) assert.equal(error.code, code);
    return error;
  }
  assert.fail('devia ter dado erro ' + status);
};

test('começa sem contas, só com os planos (e o plano escondido dos donos) e os desafios; sem sessão dá 401', async () => {
  const { demo, storage } = loadDemo();
  await rejects(demo.request('/api/state'), 401);
  const db = JSON.parse(storage.getItem('stronggym-online-v2'));
  assert.deepEqual(plain(db.users), []);
  assert.deepEqual(db.plans.map(p => p.id), ['essential', 'premium', 'elite', 'app', 'owner']);
  assert.equal(db.plans.find(p => p.id === 'owner').hidden, true);
});

test('registo, login, erros com código e logout', async () => {
  const { demo } = loadDemo();
  await rejects(demo.request('/api/register', { username: 'ab', password: '12345' }), 400);
  await rejects(demo.request('/api/register', { username: 'novo.membro', password: '1234' }), 400);
  const r = await demo.request('/api/register', { username: 'novo.membro', password: 'segura1' });
  assert.equal(r.user.role, 'member');
  assert.equal(r.user.plan, 'essential');
  await rejects(demo.request('/api/register', { username: 'NOVO.MEMBRO', password: 'segura1' }), 409);
  await demo.request('/api/logout', {});
  await rejects(demo.request('/api/state'), 401);
  await rejects(demo.request('/api/login', { username: 'ninguem', password: 'x' }), 404, 'user_not_found');
  await rejects(demo.request('/api/login', { username: 'novo.membro', password: 'errada' }), 401, 'wrong_password');
  const again = await demo.request('/api/login', { username: 'Novo.Membro', password: 'segura1' });
  assert.equal(again.user.username, 'novo.membro');
});

test('as palavras-passe ficam guardadas com PBKDF2, nunca em texto', async () => {
  const { demo, storage } = loadDemo();
  await demo.request('/api/register', { username: 'cofre', password: 'segredo-123' });
  const raw = storage.getItem('stronggym-online-v2');
  assert.equal(raw.includes('segredo-123'), false);
  const user = JSON.parse(raw).users.find(u => u.username === 'cofre');
  assert.match(user.password, /^[0-9a-f]{32}:[0-9a-f]{64}$/);
});

test('os dados ficam guardados entre visitas (localStorage)', async () => {
  const storage = memoryStorage();
  const first = loadDemo(storage).demo;
  await first.request('/api/register', { username: 'persistente', password: 'segura1' });
  await first.request('/api/action', { action: 'checkin.toggle' });
  const second = loadDemo(storage).demo;
  const s = await second.request('/api/state');
  assert.equal(s.user.username, 'persistente');
  assert.equal(s.occupancy.current, 1);
});

test('regras iguais às do backend: plano oculto, admin, treino diário e erro sem alterar dados', async () => {
  const { demo } = loadDemo();
  await demo.request('/api/register', { username: 'regras', password: 'segura1' });
  await rejects(demo.request('/api/action', { action: 'subscription.change', plan: 'owner' }), 403);
  await rejects(demo.request('/api/action', { action: 'admin.notice.add', title: 'Aviso', body: 'Teste' }), 403);
  await demo.request('/api/action', { action: 'workout.complete' });
  await rejects(demo.request('/api/action', { action: 'workout.complete' }), 409);
  await rejects(demo.request('/api/action', { action: 'progress.add', date: '2020-01-01', weight: 5, bodyFat: 20, waist: 80 }), 400);
  const s = await demo.request('/api/state');
  assert.equal(s.stats.points, 50);
  assert.deepEqual(plain(s.progress), []);
  assert.equal(s.user.plan, 'essential');
});

test('quem já tinha dados guardados recebe as assinaturas e os desafios novos, sem perder a conta', async () => {
  const storage = memoryStorage();
  await loadDemo(storage).demo.request('/api/register', { username: 'antigo', password: 'segura1' });
  const old = JSON.parse(storage.getItem('stronggym-online-v2'));
  delete old.catalog;
  old.plans.find(p => p.id === 'premium').features = ['Todas as aulas de grupo'];
  old.challenges.find(c => c.id === 'ch1').unit = 'visitas';
  storage.setItem('stronggym-online-v2', JSON.stringify(old));
  const s = await loadDemo(storage).demo.request('/api/state');
  assert.equal(s.user.username, 'antigo');
  assert.equal(s.plans.find(p => p.id === 'premium').features.includes('Todas as aulas de grupo'), false);
  assert.equal(s.challenges.find(c => c.id === 'ch1').unit, 'treinos');
  const text = JSON.stringify(s.plans);
  for (const gym of ['aulas', 'Check-in', 'Acesso livre ao ginásio']) assert.equal(text.includes(gym), false, gym);
});

test('os nomes dos donos ficam administradores só neste navegador, com a palavra-passe que o dono escolhe ao registar-se', async () => {
  const { demo } = loadDemo();
  await rejects(demo.request('/api/login', { username: 'RodrigoAlmeida', password: 'qualquer-coisa' }), 404, 'user_not_found');
  const first = await demo.request('/api/register', { username: 'RodrigoAlmeida', password: 'a-minha-palavra-passe' });
  assert.equal(first.user.role, 'admin');
  assert.equal(first.user.plan, 'owner');
  await demo.request('/api/action', { action: 'admin.notice.add', title: 'Aviso do dono', body: 'Teste' });
  assert.equal((await demo.request('/api/state')).notices.some(n => n.title === 'Aviso do dono'), true, 'o administrador consegue publicar avisos');
  await demo.request('/api/logout', {});
  await rejects(demo.request('/api/login', { username: 'RodrigoAlmeida', password: 'errada' }), 401, 'wrong_password');
  const again = await demo.request('/api/login', { username: 'rodrigoalmeida', password: 'a-minha-palavra-passe' });
  assert.equal(again.user.role, 'admin', 'o nome não distingue maiúsculas');
  await demo.request('/api/logout', {});
  const second = await demo.request('/api/register', { username: 'GuilhermeSantos', password: 'outra-palavra-passe' });
  assert.deepEqual([second.user.role, second.user.plan], ['admin', 'owner']);
});

test('qualquer outro nome é só membro e não vê a administração', async () => {
  const { demo } = loadDemo();
  const member = await demo.request('/api/register', { username: 'Rodrigo', password: 'segura1' });
  assert.deepEqual([member.user.role, member.user.plan], ['member', 'essential']);
  await rejects(demo.request('/api/action', { action: 'admin.notice.add', title: 'Aviso', body: 'Teste' }), 403);
});

test('a conta de dono antiga (palavra-passe que esteve pública) é apagada uma vez; as novas ficam', async () => {
  const storage = memoryStorage();
  await loadDemo(storage).demo.request('/api/register', { username: 'normal', password: 'segura1' });
  const old = JSON.parse(storage.getItem('stronggym-online-v2'));
  delete old.ownersPurged;
  old.users.push({ id: 'dono1', username: 'RodrigoAlmeida', password: 'sal:hash-antigo', data: { username: 'RodrigoAlmeida', role: 'admin', plan: 'owner' } });
  old.session = 'dono1';
  storage.setItem('stronggym-online-v2', JSON.stringify(old));
  await rejects(loadDemo(storage).demo.request('/api/state'), 401);
  let db = JSON.parse(storage.getItem('stronggym-online-v2'));
  assert.deepEqual(plain(db.users.map(u => u.username)), ['normal']);
  assert.equal(db.session, null);
  assert.equal(db.ownersPurged, true);
  // o dono regista-se de novo e, nas visitas seguintes, a conta continua lá
  await loadDemo(storage).demo.request('/api/register', { username: 'RodrigoAlmeida', password: 'nova-palavra-passe' });
  const { demo } = loadDemo(storage);
  assert.equal((await demo.request('/api/state')).user.username, 'RodrigoAlmeida');
  db = JSON.parse(storage.getItem('stronggym-online-v2'));
  assert.deepEqual(plain(db.users.map(u => u.username)), ['normal', 'RodrigoAlmeida']);
});

test('quem já tinha uma conta com o nome de um dono como membro passa a administrador, com a mesma palavra-passe', async () => {
  const storage = memoryStorage();
  await loadDemo(storage).demo.request('/api/register', { username: 'GuilhermeSantos', password: 'a-minha-palavra' });
  const old = JSON.parse(storage.getItem('stronggym-online-v2'));
  old.users[0].data.role = 'member'; old.users[0].data.plan = 'essential';
  storage.setItem('stronggym-online-v2', JSON.stringify(old));
  const { demo } = loadDemo(storage);
  const state = await demo.request('/api/state');
  assert.deepEqual([state.user.role, state.user.plan], ['admin', 'owner']);
  await demo.request('/api/logout', {});
  assert.equal((await demo.request('/api/login', { username: 'GuilhermeSantos', password: 'a-minha-palavra' })).user.role, 'admin');
});
