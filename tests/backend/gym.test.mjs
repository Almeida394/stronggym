/* Backend: aulas, check-in, treinos, desafios, progresso, planos e suporte. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { admin, fixture, lisbonDate, member, uniqueName } from './client.mjs';

async function newClass(boss, extra = {}) {
  const title = uniqueName('Aula');
  await boss.ok('admin.class.add', { title, category: 'HIIT', trainer: uniqueName('Treinador'), date: lisbonDate(2), time: '18:00',
    duration: 45, capacity: 20, room: uniqueName('Sala'), ...extra });
  return (await boss.state()).classes.find(c => c.title === title);
}

test('reservar e cancelar uma aula; lugar repetido e aula esgotada dão 409', async () => {
  const boss = await admin();
  const a = await member('aula');
  const b = await member('aula');
  const c1 = await newClass(boss, { capacity: 1 });
  assert.equal(c1.booked, 0);
  await a.ok('class.book', { id: c1.id });
  assert.equal((await a.act('class.book', { id: c1.id })).status, 409);
  const full = await b.act('class.book', { id: c1.id });
  assert.equal(full.status, 409);
  assert.match(full.data.error, /esgotada/);
  const s = await a.state();
  assert.deepEqual(s.bookings, [c1.id]);
  assert.equal(s.classes.find(c => c.id === c1.id).booked, 1);
  await a.ok('class.cancel', { id: c1.id });
  await b.ok('class.book', { id: c1.id });
  assert.deepEqual((await a.state()).bookings, []);
});

test('não deixa reservar duas aulas ao mesmo tempo', async () => {
  const boss = await admin();
  const m = await member('horario');
  const first = await newClass(boss, { time: '19:00', duration: 60 });
  const second = await newClass(boss, { time: '19:30', duration: 45 });
  await m.ok('class.book', { id: first.id });
  const r = await m.act('class.book', { id: second.id });
  assert.equal(r.status, 409);
  assert.match(r.data.error, /neste horário/);
});

test('aulas que já começaram: não se reservam nem se cancelam', async () => {
  const m = await member('passado');
  const id = uniqueName('velha');
  fixture('class', JSON.stringify({ id, title: 'Antiga', category: 'HIIT', trainer: 'X', date: '2020-01-01', time: '10:00', duration: 45, capacity: 10, room: 'A' }));
  assert.equal((await m.act('class.book', { id })).status, 409);
  fixture('book', m.username, id);
  const r = await m.act('class.cancel', { id });
  assert.equal(r.status, 409);
  assert.equal(r.data.error, 'Esta aula já começou.');
  assert.ok((await m.state()).bookings.includes(id));
});

test('dois membros ao mesmo tempo no último lugar: só um consegue', async () => {
  const boss = await admin();
  const a = await member('corrida');
  const b = await member('corrida');
  const last = await newClass(boss, { capacity: 1 });
  const statuses = (await Promise.all([a.act('class.book', { id: last.id }), b.act('class.book', { id: last.id })])).map(r => r.status).sort();
  assert.deepEqual(statuses, [200, 409]);
  assert.equal((await a.state()).classes.find(c => c.id === last.id).booked, 1);
});

test('check-in e check-out, lotação máxima e saída registada pelo administrador', async () => {
  fixture('close-visits');
  fixture('capacity', '1');
  try {
    const boss = await admin();
    const a = await member('entrada');
    const b = await member('entrada');
    assert.match((await a.ok('checkin.toggle')).message, /Check-in registado/);
    assert.equal((await a.state()).occupancy.current, 1);
    const full = await b.act('checkin.toggle');
    assert.equal(full.status, 409);
    assert.match(full.data.error, /Lotação máxima/);
    const visit = (await boss.state()).admin.visits.find(v => v.memberId === a.user.id && !v.exited);
    await boss.ok('admin.access.exit', { id: visit.id });
    assert.equal((await boss.act('admin.access.exit', { id: visit.id })).status, 404);
    assert.equal((await a.state()).occupancy.current, 0);
    await b.ok('checkin.toggle');
    assert.match((await b.ok('checkin.toggle')).message, /Check-out/);
    const s = await b.state();
    assert.equal(s.stats.weeklyVisits, 1);
    assert.equal(s.stats.points, 25);
    assert.equal(s.stats.streak, 1);
    assert.equal(s.visits.length, 1);
  } finally {
    fixture('capacity', '100');
  }
});

test('treino concluído uma vez por dia (+50 pontos)', async () => {
  const m = await member('treino');
  assert.match((await m.ok('workout.complete')).message, /50 pontos/);
  assert.equal((await m.act('workout.complete')).status, 409);
  const s = await m.state();
  assert.equal(s.stats.points, 50);
  assert.deepEqual(s.workout.completedDates, [lisbonDate()]);
});

test('desafio mensal: o prémio conta uma única vez', async () => {
  // Desafio "ch2" do demo-seed.json: 8 treinos no mês valem 200 pontos.
  const m = await member('desafio');
  const today = lisbonDate();
  const otherDays = Array.from({ length: 28 }, (_, i) => today.slice(0, 8) + String(i + 1).padStart(2, '0')).filter(d => d !== today).slice(0, 7);
  for (const d of otherDays) fixture('completion', m.username, d);
  await m.ok('challenge.join', { id: 'ch2' });
  let s = await m.state();
  assert.deepEqual([s.challenges.find(c => c.id === 'ch2').current, s.stats.points], [7, 7 * 50]);
  await m.ok('workout.complete');
  s = await m.state();
  const ch2 = s.challenges.find(c => c.id === 'ch2');
  assert.deepEqual([ch2.joined, ch2.current], [true, 8]);
  assert.equal(s.stats.points, 8 * 50 + 200);
  await m.ok('challenge.join', { id: 'ch2' });
  assert.equal((await m.state()).stats.points, 8 * 50 + 200);
  assert.equal((await m.act('challenge.join', { id: 'nao-existe' })).status, 404);
});

test('progresso: uma medição por dia, valores validados e dados só do próprio membro', async () => {
  const a = await member('peso');
  const b = await member('peso');
  const day = lisbonDate(-1);
  await a.ok('progress.add', { date: day, weight: 75.5, bodyFat: 19, waist: 82 });
  await a.ok('progress.add', { date: day, weight: 75.2, bodyFat: 18.8, waist: 81 });
  const p = (await a.state()).progress;
  assert.equal(p.length, 1);
  assert.deepEqual([p[0].weight, p[0].bodyFat, p[0].waist, p[0].date], [75.2, 18.8, 81, day]);
  assert.deepEqual((await b.state()).progress, []);
  for (const bad of [{ weight: 'NaN' }, { weight: 10 }, { bodyFat: 90 }, { waist: true }, { date: lisbonDate(3) }, { date: '2026-02-30' }]) {
    assert.equal((await a.act('progress.add', { date: day, weight: 70, bodyFat: 20, waist: 80, ...bad })).status, 400, JSON.stringify(bad));
  }
});

test('planos: mudar de plano, plano inexistente e plano oculto "Dono"', async () => {
  const m = await member('plano');
  assert.match((await m.ok('subscription.change', { plan: 'elite' })).message, /Não foi efetuada qualquer cobrança/);
  assert.equal((await m.state()).user.plan, 'elite');
  assert.equal((await m.act('subscription.change', { plan: 'imaginario' })).status, 404);
  const hidden = await m.act('subscription.change', { plan: 'owner' });
  assert.equal(hidden.status, 403);
  assert.equal((await m.state()).user.plan, 'elite');
  const boss = await admin();
  await boss.ok('subscription.change', { plan: 'owner' });
});

test('perfil: o membro não se consegue promover a administrador', async () => {
  const m = await member('perfil');
  await m.ok('account.update', { name: 'Alex Teste', phone: '912345678', goal: 'Força', role: 'admin' });
  const s = await m.state();
  assert.equal(s.user.name, 'Alex Teste');
  assert.equal(s.user.role, 'member');
  assert.equal((await m.act('admin.notice.add', { title: 'Aviso', body: 'Não permitido' })).status, 403);
  assert.equal((await m.act('acao.inventada')).status, 404);
});

test('suporte: cada membro só vê os seus pedidos; só a administração responde', async () => {
  const a = await member('suporte');
  const b = await member('suporte');
  const boss = await admin();
  await a.ok('ticket.create', { subject: 'Plano de treino', message: 'Quero alterar o meu plano.' });
  const ticket = (await a.state()).tickets[0];
  assert.match(ticket.id, /^SUP-/);
  assert.equal(ticket.status, 'Aberto');
  assert.deepEqual((await b.state()).tickets, []);
  assert.equal((await a.act('admin.ticket.reply', { id: ticket.id, reply: 'Resposta indevida' })).status, 403);
  const inbox = (await boss.state()).admin.tickets.find(t => t.id === ticket.id);
  assert.equal(inbox.memberName, a.username);
  await boss.ok('admin.ticket.reply', { id: ticket.id, reply: 'A equipa irá acompanhar-te amanhã.' });
  const answered = (await a.state()).tickets[0];
  assert.equal(answered.status, 'Respondido');
  assert.match(answered.reply, /acompanhar/);
});
