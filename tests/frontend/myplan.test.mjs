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

/* ---------- Plano alimentar ---------- */
const menus = (text, extra = profile) => pt.mpBuild(extra, text, null, null).nutrition;
const keysOf = nutrition => new Set(nutrition.flatMap(m => m.options.flatMap(o => o.keys)));
const MILK = ['milk', 'greek', 'cottage', 'freshcheese', 'mozzarella', 'cheese', 'whey'];

test('há sempre 3 opções por refeição, em todos os objetivos, dietas e alergias', () => {
  const goals = ['quero perder peso', 'ganhar massa muscular', 'ganhar força', 'melhorar a resistência', 'tonificar', 'saúde'];
  const diets = ['', 'sou vegetariano', 'sou vegano', 'sou pescetariano', 'sou vegano, sem glúten'];
  const allergies = ['', 'alérgico a frutos secos', 'alérgico a amendoim', 'alérgico a soja', 'alérgico a ovos', 'alérgico a leite', 'sem lactose', 'sem glúten'];
  for (const goal of goals) for (const diet of diets) for (const allergy of allergies) {
    const text = `${goal}. ${diet}. ${allergy}. 6 refeições`;
    for (const meal of menus(text)) {
      assert.equal(meal.options.length, 3, `${text}: ${meal.label}`);
      assert.equal(new Set(meal.options.map(o => o.title)).size, 3, `${text}: opções repetidas em ${meal.label}`);
    }
  }
});

test('dietas e alergias são respeitadas; a alergia ao leite não usa "sem lactose"', () => {
  const none = (text, banned) => {
    const used = keysOf(menus(`quero perder peso. ${text}. 6 refeições`));
    assert.deepEqual(banned.filter(k => used.has(k)), [], text);
  };
  none('alérgico a leite', MILK);
  none('sou vegano', [...MILK, 'chicken', 'turkey', 'beefmince', 'steak', 'pork', 'ham', 'salmon', 'tuna', 'cod', 'hake', 'shrimp', 'egg', 'eggwhite', 'honey']);
  none('alérgico a frutos secos', ['almonds', 'granola', 'peanutbutter']);
  none('alérgico a peixe', ['salmon', 'tuna', 'cod', 'hake']);
  none('não gosto de frango', ['chicken']);
  const lactose = menus('quero perder peso, sem lactose. 6 refeições').flatMap(m => m.options.flatMap(o => o.items.map(i => i.name)));
  assert.equal(lactose.includes('Leite meio-gordo'), false);
});

test('as quantidades ficam perto das calorias do plano e a proteína é suficiente', () => {
  for (const [text, who] of [['quero perder peso', profile], ['ganhar massa muscular', profile], ['tonificar', { age: 40, sex: 'f', height: 160, weight: 58 }]]) {
    const plan = pt.mpBuild(who, text, null, null);
    for (let column = 0; column < 3; column++) {
      const sum = key => plan.nutrition.reduce((total, meal) => total + meal.options[column][key], 0);
      assert.ok(Math.abs(sum('kcal') - plan.met.kcal) / plan.met.kcal < 0.08, `${text}: ${sum('kcal')} em vez de ${plan.met.kcal} kcal`);
      assert.ok(sum('protein') >= plan.met.protein * 0.9, `${text}: só ${sum('protein')} g de proteína`);
    }
  }
});

test('"Ver outras opções" mostra pratos diferentes', () => {
  const titles = page => pt.mpBuild(profile, 'quero perder peso', null, null, page).nutrition[1].options.map(o => o.title);
  assert.notDeepEqual(plain(titles(0)), plain(titles(1)));
});

/* ---------- Treino ---------- */
test('cada exercício explica a execução e há aquecimento, progressão e séries por semana', () => {
  for (const [text, where] of [['ganhar massa, 4 dias', { place: 'gym', equipment: [] }], ['tonificar, 3 dias', { place: 'home', equipment: [] }], ['ganhar força, 6 dias', { place: 'home', equipment: ['d', 'b', 'p'] }]]) {
    const plan = pt.mpBuild(profile, text, null, where);
    for (const day of plan.training.filter(d => !d.cardio)) {
      assert.ok(day.warmup, text);
      for (const x of day.items.filter(i => !i.finisher)) assert.ok(x.cue, `sem explicação: ${x.name}`);
    }
    assert.equal(plan.progression.length, 5);
    assert.ok(plan.volume.length >= 4);
  }
});

test('um iniciante não recebe os exercícios mais técnicos no ginásio', () => {
  const names = pt.mpBuild(profile, 'sou iniciante, ganhar massa, 4 dias', null, { place: 'gym', equipment: [] }).training.flatMap(d => d.items.map(i => i.name));
  for (const hard of ['Agachamento com barra', 'Peso morto convencional', 'Remada com barra']) assert.equal(names.includes(hard), false, hard);
});

test('um prazo impossível é avisado e a data prevista segue o ritmo do plano', () => {
  const plan = pt.mpBuild(profile, 'quero perder 15 kg em 4 semanas', null, null);
  assert.ok(plan.eta > 20, `eta ${plan.eta}`);
  assert.ok(plan.warnings.some(w => w.includes('não é realista')));
});

/* ---------- Treinos por semana: o cliente diz quantos faz e pode mudar ---------- */

const planOf = (saved, extra = {}) => pt.mpPlan({ profile, goalText: 'quero ganhar massa muscular, no ginásio', where: { place: 'gym', equipment: [] }, plan: true, ...saved }, 0);

test('os treinos por semana que o cliente escolhe mandam: o plano tem exatamente esse número de treinos', () => {
  for (const days of [2, 3, 4, 5, 6]) {
    const plan = planOf({ days });
    assert.equal(plan.r.days, days);
    assert.equal(plan.training.length, days, `${days} treinos escolhidos`);
    assert.equal(new Set(plan.training.map(d => d.weekday)).size, days, 'em dias diferentes da semana');
  }
});

test('a escolha vale mais do que o que o cliente escreveu no objetivo', () => {
  const plan = planOf({ days: 3, goalText: 'quero ganhar massa muscular, 6 dias por semana' });
  assert.equal(plan.r.days, 3);
  assert.equal(plan.training.length, 3);
  assert.equal(planOf({ goalText: 'quero ganhar massa muscular, 6 dias por semana' }).r.days, 6, 'sem escolha (planos antigos) usa o texto');
  assert.equal(planOf({ goalText: 'quero ganhar massa muscular' }).r.days, 4, 'e sem texto o valor por omissão');
});

test('valores inválidos de treinos por semana são ignorados', () => {
  const base = planOf({ goalText: 'quero perder peso, 5 dias por semana' }).r.days;
  for (const days of [0, 1, 7, 9, -3, 2.5, '4', 'quatro', null, undefined, NaN, Infinity, {}, [4]]) {
    assert.equal(planOf({ days }).r.days, planOf({}).r.days, String(days));
    assert.equal(pt.mpDays({ days }), null, String(days));
  }
  assert.equal(base, 5);
  assert.deepEqual(plain(pt.MP_DAYS_OPTIONS), [2, 3, 4, 5, 6]);
});

test('os ajustes do assistente valem mais do que a escolha, e voltar ao original repõe a escolha do cliente', () => {
  const saved = { profile, goalText: 'quero perder peso', where: { place: 'gym', equipment: [] }, plan: true, days: 3 };
  assert.equal(pt.mpPlan({ ...saved, tweaks: { days: 5 } }, 0).r.days, 5);
  assert.equal(pt.mpPlan({ ...saved, tweaks: { minutes: 30 } }, 0).r.days, 3, 'ajustes que não são de dias mantêm a escolha');
  assert.equal(pt.mpPlan({ ...saved, tweaks: null }, 0).r.days, 3);
});

test('mudar os treinos por semana ajusta o treino, as calorias e as refeições do plano', () => {
  const two = planOf({ days: 2 }), six = planOf({ days: 6 });
  assert.ok(six.met.kcal > two.met.kcal, `${two.met.kcal} kcal com 2 treinos e ${six.met.kcal} com 6`);
  assert.ok(six.training.length > two.training.length);
  for (const plan of [two, six]) {
    assert.ok(plan.nutrition.length >= 4);
    for (const meal of plan.nutrition) assert.equal(meal.options.length, 3, 'continuam a ser 3 opções por refeição');
    assert.ok(plan.volume.length >= 4, 'séries por grupo muscular');
  }
  const kcal = [2, 3, 4, 5, 6].map(days => planOf({ days }).met.kcal);
  assert.deepEqual([...kcal].sort((a, b) => a - b), kcal, 'mais treinos nunca baixam as calorias: ' + kcal);
});

test('cada treino semanal escolhido cabe no tempo e o plano de cada número de dias é diferente', () => {
  const plans = [2, 3, 4, 5, 6].map(days => JSON.stringify(plain(planOf({ days }).training.map(d => d.title))));
  assert.equal(new Set(plans).size, 5, 'cada número de dias tem a sua divisão');
});
