/* Backend: área de administração (CRM, equipa, turnos, avisos, aulas e planos de treino). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { admin, lisbonDate, member, uniqueName } from './client.mjs';

test('o administrador vê o painel de gestão com todos os membros', async () => {
  const boss = await admin();
  const m = await member('visto');
  const s = await boss.state();
  for (const key of ['members', 'leads', 'staff', 'shifts', 'tickets', 'visits', 'revenue']) assert.ok(Array.isArray(s.admin[key]), key);
  assert.ok(s.admin.members.some(u => u.id === m.user.id));
  assert.ok(s.admin.members.some(u => u.username === 'RodrigoAlmeida' && u.role === 'admin'));
  assert.equal(JSON.stringify(s.admin).includes('password'), false);
});

test('CRM: leads novas e mudança de estado', async () => {
  const boss = await admin();
  await boss.ok('admin.lead.add', { name: 'Joana Silva', email: 'Joana@Example.com', interest: 'Premium' });
  const lead = (await boss.state()).admin.leads[0];
  assert.deepEqual([lead.name, lead.email, lead.stage], ['Joana Silva', 'joana@example.com', 'Novo']);
  await boss.ok('admin.lead.update', { id: lead.id, stage: 'Contactado' });
  assert.equal((await boss.state()).admin.leads.find(l => l.id === lead.id).stage, 'Contactado');
  assert.equal((await boss.act('admin.lead.update', { id: lead.id, stage: 'Inventado' })).status, 400);
  assert.equal((await boss.act('admin.lead.add', { name: 'X Y', email: 'sem-arroba', interest: 'Elite' })).status, 400);
});

test('equipa e turnos: não deixa sobrepor turnos do mesmo funcionário', async () => {
  const boss = await admin();
  const name = uniqueName('Joao');
  await boss.ok('admin.staff.add', { name, email: 'joao@example.com', role: 'Treinador' });
  const staff = (await boss.state()).admin.staff.find(s => s.name === name);
  const date = lisbonDate(1);
  await boss.ok('admin.shift.add', { staffId: staff.id, date, start: '09:00', end: '17:00' });
  assert.equal((await boss.act('admin.shift.add', { staffId: staff.id, date, start: '16:00', end: '20:00' })).status, 409);
  assert.equal((await boss.act('admin.shift.add', { staffId: staff.id, date, start: '18:00', end: '17:00' })).status, 400);
  assert.equal((await boss.act('admin.shift.add', { staffId: staff.id, date, start: '25:00', end: '26:00' })).status, 400);
  await boss.ok('admin.shift.add', { staffId: staff.id, date, start: '17:00', end: '20:00' });
});

test('avisos: aparecem aos membros e ficam lidos', async () => {
  const boss = await admin();
  const m = await member('avisos');
  const title = uniqueName('Horário especial ');
  await boss.ok('admin.notice.add', { title, body: 'Fechamos às 20 horas.' });
  let notices = (await m.state()).notices;
  assert.equal(notices[0].title, title);
  assert.equal(notices[0].read, false);
  await m.ok('notifications.read');
  notices = (await m.state()).notices;
  assert.ok(notices.every(n => n.read));
});

test('aulas: não se criam no passado nem com a sala ou o instrutor ocupados', async () => {
  const boss = await admin();
  const date = lisbonDate(3);
  const room = uniqueName('Sala'), trainer = uniqueName('Mariana');
  const base = { title: 'Yoga', category: 'Yoga', trainer, date, time: '21:00', duration: 60, capacity: 12, room };
  await boss.ok('admin.class.add', base);
  assert.equal((await boss.act('admin.class.add', { ...base, room: uniqueName('Outra'), time: '21:30' })).status, 409);
  assert.equal((await boss.act('admin.class.add', { ...base, trainer: uniqueName('Outro'), time: '21:15' })).status, 409);
  assert.equal((await boss.act('admin.class.add', { ...base, date: lisbonDate(-1) })).status, 400);
  assert.equal((await boss.act('admin.class.add', { ...base, duration: 5 })).status, 400);
  assert.equal((await boss.act('admin.class.add', { ...base, capacity: 1.5 })).status, 400);
  await boss.ok('admin.class.add', { ...base, room: uniqueName('Outra'), trainer: uniqueName('Outro'), time: '21:30' });
});

test('plano de treino atribuído pela administração aparece ao membro', async () => {
  const boss = await admin();
  const m = await member('plano');
  const exercises = [{ name: 'Agachamento', sets: 4, reps: '10', rest: '90 s' }];
  await boss.ok('admin.plan.assign', { memberId: m.user.id, title: 'Treino Personalizado', subtitle: 'Força', exercises });
  const w = (await m.state()).workout;
  assert.equal(w.title, 'Treino Personalizado');
  assert.deepEqual(w.exercises, exercises);
  assert.equal(w.trainer, boss.username);
  assert.equal((await boss.act('admin.plan.assign', { memberId: 'nao-existe', title: 'X Y Z', exercises })).status, 404);
  assert.equal((await boss.act('admin.plan.assign', { memberId: m.user.id, title: 'X Y Z', exercises: [] })).status, 400);
  assert.equal((await boss.act('admin.plan.assign', { memberId: m.user.id, title: 'X Y Z', exercises: [{ name: 'A', sets: 0 }] })).status, 400);
});

test('plano de treino: repetições e descanso têm de ser texto ou número', async () => {
  const boss = await admin();
  const m = await member('listas');
  const r = await boss.act('admin.plan.assign', { memberId: m.user.id, title: 'Treino X', exercises: [{ name: 'Agachamento', sets: 3, reps: [1, 2], rest: '60 s' }] });
  assert.equal(r.status, 400, JSON.stringify(r.data));
});
