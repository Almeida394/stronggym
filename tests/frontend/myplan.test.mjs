/* Frontend: My Plan, que lê o objetivo escrito pelo membro (PT e EN) e cria o plano de treino e alimentar. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Os objetos vêm de outro contexto (vm): converte-os para comparar.
const plain = value => JSON.parse(JSON.stringify(value));
import { loadMyPlan } from './load.mjs';

const profile = { age: 25, sex: 'm', height: 180, weight: 80 };
const pt = loadMyPlan('pt');
const parse = text => pt.mpParse(text, profile);

test('percebe o objetivo, os dias por semana e o local (português)', () => {
  const r = parse('quero ganhar massa muscular, treino 4 dias por semana no ginásio');
  assert.deepEqual([r.goal, r.days, r.place], ['gain', 4, 'gym']);
  const home = parse('treino em casa com halteres 3x por semana');
  assert.deepEqual([home.days, home.place], [3, 'home']);
  assert.ok(home.equipment.length > 0);
});

test('percebe o objetivo em inglês', () => {
  const r = loadMyPlan('en').mpParse('I want to lose weight, 3 days a week at home', profile);
  assert.deepEqual([r.goal, r.days, r.place], ['lose', 3, 'home']);
});

test('peso-alvo e prazo em semanas; "em 30 dias" não conta como dias de treino por semana', () => {
  const target = parse('quero perder 5 kg em 30 dias');
  assert.deepEqual([target.goal, target.target, target.days], ['lose', 75, null]);
  assert.equal(parse('quero perder peso daqui a 10 dias tenho um casamento').days, null);
  const weeks = parse('quero ganhar massa em 12 semanas, 5 dias por semana');
  assert.deepEqual([weeks.weeks, weeks.days], [12, 5]);
});

test('zonas a treinar, lesões, dieta e alergias', () => {
  assert.deepEqual(plain(parse('foco nas costas e ombros').focus), ['back', 'shoulders']);
  const hurt = parse('tenho as costas magoadas, quero treinar pernas');
  assert.deepEqual(plain(hurt.focus), ['legs']);
  assert.deepEqual(plain(hurt.injuries), ['back']);
  const food = parse('sou vegetariano e alérgico a amendoim');
  assert.deepEqual(plain([food.diet, food.allergies]), [['vegetarian'], ['peanut']]);
});

test('cria um plano completo: metas, treino semanal e alimentação', () => {
  const plan = pt.mpBuild(profile, 'quero ganhar massa muscular, treino 4 dias por semana', null, 'gym');
  for (const key of ['r', 'met', 'training', 'nutrition']) assert.ok(key in plan, key);
  assert.equal(plan.training.length, 4);
  assert.ok(plan.training.every(day => day.items.length > 0));
  assert.ok(plan.met.kcal > plan.met.tdee, 'para ganhar massa, mais calorias do que o gasto diário');
  const lose = pt.mpBuild(profile, 'quero perder peso', null, 'gym');
  assert.ok(lose.met.kcal < lose.met.tdee, 'para perder peso, menos calorias do que o gasto diário');
});
