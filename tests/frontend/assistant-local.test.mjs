/*
 * Assistente em modo básico (sem IA): versões saudáveis das refeições que o cliente tem vontade de comer, melhoria do plano
 * de treino e dúvidas comuns. Usa o motor do My Plan (myplan.js e myplan-food.js).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { read, memoryStorage } from './load.mjs';

const plain = value => JSON.parse(JSON.stringify(value));
/* O plano guardado sem a chave "tweaks" quando está vazia, para comparar antes e depois de desfazer. */
const norm = value => { const o = plain(value); if (o.tweaks === null) delete o.tweaks; return JSON.stringify(o); };

function load({ lang = 'pt', goalText = 'quero perder 6 kg em 3 meses, 3 vezes por semana no ginásio, sou iniciante', where = { place: 'gym', equipment: [] }, profile = { age: 25, sex: 'm', height: 178, weight: 82 }, plan = 'essential' } = {}) {
  const SG = { lang, L: (pt, en) => (lang === 'en' ? en : pt), t: x => x, locale: () => (lang === 'en' ? 'en-GB' : 'pt-PT') };
  const context = vm.createContext({
    SG, console, Intl, localStorage: memoryStorage(),
    state: { user: { id: 'u1', role: 'member', plan }, progress: [], plans: [{ id: 'essential', name: 'Essential' }, { id: 'app', name: 'Mensal', appOnly: true }] },
  });
  context.window = context;
  vm.runInContext(['myplan.js', 'myplan-food.js', 'assistant-local.js'].map(f => read('frontend/' + f)).join('\n')
    + '\n;this.alReply = alReply; this.alAct = alAct; this.alReview = alReview; this.alApply = alApply; this.alPlan = alPlan; this.AL_CRAVINGS = AL_CRAVINGS; this.AL_FAQ = AL_FAQ;'
    + 'this.alFindCraving = alFindCraving; this.alCravingReply = alCravingReply; this.mpKey = mpKey; this.mpLoad = mpLoad; this.mpPlan = mpPlan; this.MP_FOODS = MP_FOODS; this.alNorm = alNorm;', context);
  if (goalText) context.localStorage.setItem(context.mpKey(), JSON.stringify({ profile, goalText, where, plan: true }));
  return context;
}

/* ---------- vontades: versão saudável ---------- */

const CRAVING_PHRASES = {
  pizza: ['apetece-me uma pizza', 'quero pizza', 'tenho vontade de pizzas', 'I want pizza'],
  burger: ['quero um hambúrguer', 'apetece-me um cheeseburger', 'I fancy a burger'],
  lasagna: ['quero lasanha', 'I want lasagna'],
  francesinha: ['apetece-me uma francesinha'],
  cod: ['quero bacalhau à Brás', 'apetece-me bacalhau com natas', 'salt cod please'],
  fries: ['quero batatas fritas', 'apetecem-me fritas', 'I want french fries', 'some chips please'],
  nuggets: ['quero nuggets', 'apetece-me frango frito', 'fried chicken please', 'frango panado'],
  icecream: ['quero um gelado', 'apetece-me sorvete', 'I want ice cream'],
  chocolate: ['quero chocolate', 'apetece-me uns bombons', 'I need chocolate'],
  cake: ['quero um bolo', 'apetece-me um brownie', 'a slice of cake', 'queria um muffin'],
  cookies: ['quero bolachas', 'apetecem-me biscoitos', 'I want cookies'],
  pastel: ['quero um pastel de nata', 'apetece-me pastelaria'],
  ricepudding: ['quero arroz doce', 'rice pudding please'],
  mousse: ['quero mousse', 'apetece-me uma sobremesa', 'tenho vontade de doces', 'I want a dessert'],
  pancakes: ['quero panquecas', 'apetece-me waffles', 'I want pancakes', 'crepes por favor'],
  croissant: ['quero um croissant', 'apetece-me um donut', 'uma bola de berlim'],
  kebab: ['quero um kebab', 'I want a shawarma'],
  sushi: ['quero sushi', 'apetece-me sashimi', 'I want poke'],
  tacos: ['quero tacos', 'apetece-me um burrito', 'nachos please'],
  cheesecake: ['quero cheesecake', 'I fancy a cheesecake'],
  hotdog: ['quero um cachorro', 'apetece-me um hot dog', 'salsichas'],
  carbonara: ['quero carbonara', 'apetece-me massa cremosa', 'mac and cheese'],
  milkshake: ['quero um milkshake', 'apetece-me um batido', 'a chocolate smoothie'],
  sandwich: ['quero uma bifana', 'apetece-me um prego', 'quero uma sandes', 'a sandwich please'],
  stew: ['quero feijoada', 'apetece-me cozido', 'arroz de pato'],
};

test('todas as vontades são reconhecidas, com várias maneiras de as dizer, em português e inglês', () => {
  const ctx = load();
  assert.deepEqual(Object.keys(CRAVING_PHRASES).sort(), plain(ctx.AL_CRAVINGS.map(c => c.id)).sort(), 'o teste cobre todas as vontades');
  for (const [id, phrases] of Object.entries(CRAVING_PHRASES)) {
    for (const phrase of phrases) assert.equal(ctx.alFindCraving(ctx.alNorm(phrase))?.id, id, phrase);
  }
});

test('perguntas que não são vontades não são confundidas com uma vontade', () => {
  const ctx = load();
  for (const phrase of ['quanta proteína devo comer?', 'como perco a barriga?', 'quantas calorias por dia', 'melhora o meu plano de treino', 'quero treinar 4 dias por semana',
    'how much water should I drink', 'I want to train 5 days a week', 'olá', 'obrigado', 'como funciona o descanso entre séries', 'preciso de dormir mais']) {
    assert.equal(ctx.alFindCraving(ctx.alNorm(phrase)), null, phrase);
  }
});

const FORBIDDEN = {
  vegan: /Frango|Peru\b|vaca|Febras|Salmão|Pescada|Bacalhau|Camarão|\bOvo|Claras|Leite|Iogurte|Queijo|Mozarela|Whey|\bMel\b|Fiambre|Atum|chicken|turkey|beef|pork|salmon|hake|cod\b|prawn|\bEgg|yoghurt|cheese|mozzarella|milk|honey|ham\b|tuna/i,
  vegetarian: /Frango|Peru\b|vaca|Febras|Salmão|Pescada|Bacalhau|Camarão|Fiambre|Atum|chicken|turkey|beef|pork|salmon|hake|cod\b|prawn|ham\b|tuna/i,
  gluten: /integral|Granola|Seitan|Aveia\b(?! certificada)|Massa integral|wholemeal|wholewheat|granola|seitan/i,
  nuts: /Amêndoas|Granola|almonds|granola/i,
  peanut: /amendoim|peanut/i,
  soy: /Tofu|soja|Edamame|soy|tofu/i,
  egg: /\bOvo|Claras|\bEgg/i,
  fish: /Salmão|Pescada|Bacalhau|Atum|salmon|hake|cod\b|tuna/i,
  dairy: /Leite|Iogurte|Queijo|Mozarela|Whey|milk|yoghurt|cheese|mozzarella|quark/i,
};
const PROFILES = [
  ['sem restrições', 'quero perder peso', null], ['vegano', 'quero ganhar massa, sou vegano', 'vegan'], ['vegetariano', 'quero tonificar, sou vegetariano', 'vegetarian'],
  ['sem glúten', 'quero perder peso, sem glúten', 'gluten'], ['alergia a frutos secos', 'quero ganhar força, alérgico a frutos secos', 'nuts'],
  ['alergia a amendoim', 'quero perder peso, alérgico a amendoim', 'peanut'], ['alergia a soja', 'quero ganhar massa, alérgico a soja', 'soy'],
  ['alergia a ovos', 'quero perder peso, alérgico a ovos', 'egg'], ['alergia a peixe', 'quero perder peso, alérgico a peixe', 'fish'],
  ['alergia a leite', 'quero ganhar massa, alérgico a leite', 'dairy'], ['vegano sem soja', 'quero perder peso, sou vegano, alérgico a soja', 'vegan'],
];

test('para cada vontade e cada dieta ou alergia: uma versão que a pessoa pode comer, ou uma resposta honesta; nunca um ingrediente proibido', () => {
  const unavailable = [], problems = [];
  const check = (ok, message) => { if (!ok) problems.push(message); };
  for (const [label, goalText, rule] of PROFILES) {
    const ctx = load({ goalText });
    const plan = ctx.alPlan().plan;
    for (const craving of ctx.AL_CRAVINGS) {
      const out = ctx.alCravingReply(craving, 0);
      assert.ok(out.reply && out.reply.length > 20, `${label}/${craving.id}`);
      if (out.craving) {
        const ingredients = out.reply.split('**Ingredientes**')[1].split('**Como fazer**')[0];
        if (rule) check(!FORBIDDEN[rule].test(ingredients), `${label}/${craving.id}: ingrediente proibido\n${ingredients}`);
        if (label === 'vegano sem soja') check(!FORBIDDEN.soy.test(ingredients), `${label}/${craving.id}: soja`);
        // alergia ao leite: nada de "sem lactose" (continua a ter proteína do leite)
        if (rule === 'dairy') check(!/lactose/i.test(ingredients), `${label}/${craving.id}: sem lactose com alergia ao leite`);
        // as calorias da versão ficam perto da parte do dia que a refeição ocupa
        const kcal = Number(/≈ (\d+) kcal/.exec(out.reply)[1]);
        const target = plan.met.kcal * craving.share;
        // refeições principais: -22% a +20%; sobremesas e lanches pequenos têm alimentos à unidade (uma banana inteira), por isso mais folga
        const [low, high] = craving.share >= 0.25 ? [0.78, 1.2] : [0.8, 1.5];
        check(kcal >= target * low && kcal <= target * high, `${label}/${craving.id}: ${kcal} kcal para uma meta de ${Math.round(target)}`);
        const protein = Number(/\*\*(\d+) g de proteína\*\*/.exec(out.reply)[1]);
        check(protein >= plan.met.protein * craving.share * 0.5, `${label}/${craving.id}: só ${protein} g de proteína (meta ${Math.round(plan.met.protein * craving.share)})`);
      } else {
        unavailable.push(`${label}/${craving.id}`);
        assert.match(out.reply, /Não encontrei uma versão/, `${label}/${craving.id}`);
        assert.ok(out.actions.some(a => a.act === 'go:my_plan'));
      }
    }
  }
  assert.deepEqual(problems, []);
  // sem restrições há sempre uma versão; vegano ainda tem pelo menos 10 das 24 vontades
  assert.ok(!unavailable.some(x => x.startsWith('sem restrições/')), 'quem não tem restrições tem sempre versão');
  const veganOnes = unavailable.filter(x => x.startsWith('vegano/')).length;
  assert.ok(veganOnes <= 12, `um vegano ficaria sem versão em ${veganOnes} vontades`);
});

test('sem lactose usa as versões sem lactose e sem glúten usa pão e massa sem glúten', () => {
  const lactose = load({ goalText: 'quero perder peso, sem lactose' });
  const a = lactose.alCravingReply(lactose.AL_CRAVINGS.find(c => c.id === 'milkshake'), 0).reply;
  assert.match(a, /sem lactose/i);
  assert.doesNotMatch(a, /Leite meio-gordo/);
  const gluten = load({ goalText: 'quero perder peso, sem glúten' });
  const b = gluten.alCravingReply(gluten.AL_CRAVINGS.find(c => c.id === 'pizza'), 0).reply;
  assert.match(b, /sem glúten/i);
  assert.doesNotMatch(b, /Pão pita integral/);
});

test('as quantidades acompanham as metas: o mesmo prato é maior para quem precisa de mais calorias', () => {
  const kcalOf = goalText => Number(/≈ (\d+) kcal/.exec(load({ goalText }).alReply('quero pizza').reply)[1]);
  const lose = kcalOf('quero perder 8 kg, 3 dias');
  const gain = kcalOf('quero ganhar massa muscular, 5 dias');
  assert.ok(gain > lose * 1.2, `ganhar ${gain} kcal e perder ${lose} kcal`);
  const small = Number(/≈ (\d+) kcal/.exec(load({ goalText: 'quero perder peso', profile: { age: 40, sex: 'f', height: 160, weight: 58 } }).alReply('quero pizza').reply)[1]);
  assert.ok(small < lose, 'uma pessoa mais pequena recebe uma porção mais pequena');
});

test('a resposta tem ingredientes com quantidades, como fazer, porque é melhor e uma dica para o objetivo', () => {
  const out = load().alReply('quero um hambúrguer');
  assert.match(out.reply, /^\*\*Hambúrguer, versão saudável:\*\* /);
  assert.match(out.reply, /Cabe nas tuas metas: \*\*≈ \d+ kcal\*\* e \*\*\d+ g de proteína\*\* \(cerca de \d+% do teu dia\)/);
  assert.match(out.reply, /\*\*Ingredientes\*\*\n\n- .+ — \d+/);
  assert.match(out.reply, /\*\*Como fazer\*\*\n\n.{30,}/);
  assert.match(out.reply, /\*\*Porque é melhor:\*\* .{20,}/);
  assert.match(out.reply, /Para perder peso/);
  assert.ok(!/Ainda não tens o My Plan/.test(out.reply));
  assert.ok(out.actions.some(a => a.act.startsWith('say:')));
});

test('em inglês toda a resposta vem em inglês', () => {
  const out = load({ lang: 'en' }).alReply('I want pizza');
  assert.match(out.reply, /Pizza, healthy version/);
  assert.match(out.reply, /It fits your goals/);
  assert.match(out.reply, /\*\*Ingredients\*\*/);
  assert.match(out.reply, /\*\*How to make it\*\*/);
  assert.doesNotMatch(out.reply, /[ãçõéíóúâê]|versão|Ingredientes|Como fazer|Cabe nas/, 'sem português à mistura');
  assert.equal(out.actions[0].label, 'Another version');
});

test('"outra versão" mostra a alternativa e depois volta à primeira; sem vontade anterior não inventa nada', () => {
  const ctx = load();
  const first = ctx.alReply('quero pizza');
  const second = ctx.alReply('outra versão', first.craving);
  assert.notEqual(first.reply.split('\n')[0], second.reply.split('\n')[0]);
  assert.match(second.reply, /tofu/i);
  const third = ctx.alReply('outra', second.craving);
  assert.notEqual(third.reply.split('\n')[0], second.reply.split('\n')[0]);
  const lonely = ctx.alReply('outra versão', null);
  assert.match(lonely.reply, /Posso ajudar-te com/);
});

test('sem My Plan usa metas médias, diz isso e oferece criar o plano', () => {
  const out = load({ goalText: null }).alReply('quero um gelado');
  assert.match(out.reply, /Ainda não tens o My Plan, por isso usei metas médias/);
  assert.ok(out.actions.some(a => a.act === 'go:my_plan'));
  assert.match(out.reply, /\*\*Ingredientes\*\*/);
});

test('a resposta nunca repete o texto do cliente (sem HTML injetado) e aguenta entradas estranhas', () => {
  const ctx = load();
  const attack = 'quero pizza <img src=x onerror=alert(1)> <script>x</script>';
  const out = ctx.alReply(attack);
  assert.doesNotMatch(out.reply, /<img|<script|onerror/);
  for (const weird of ['', '   ', null, undefined, 5, {}, [], '\u0000‮', '😀'.repeat(500), 'a'.repeat(100000), 'pizza '.repeat(10000)]) {
    assert.doesNotThrow(() => ctx.alReply(weird), String(weird).slice(0, 20));
    assert.ok(ctx.alReply(weird).reply);
  }
});

test('as expressões não ficam lentas com textos enormes (sem backtracking catastrófico)', () => {
  const ctx = load();
  const start = Date.now();
  for (const text of ['a'.repeat(50000), 'melhora o meu plano '.repeat(2000), 'quero '.repeat(8000), ('x '.repeat(20000)) + 'perder peso', 'treinar '.repeat(8000) + '4 dias']) ctx.alReply(text);
  assert.ok(Date.now() - start < 3000, `demorou ${Date.now() - start} ms`);
});

/* ---------- melhorar o plano de treino ---------- */

test('"melhora o meu plano" analisa o plano, sugere mudanças e oferece botões', () => {
  const out = load().alReply('melhora o meu plano de treino');
  assert.match(out.reply, /\*\*O teu plano agora:\*\* 3 treinos por semana/);
  assert.match(out.reply, /Séries por semana: /);
  assert.match(out.reply, /\*\*O que eu mudava:\*\*/);
  assert.ok(out.actions.length >= 3 && out.actions.length <= 5);
  for (const a of out.actions) assert.match(a.act, /^(d[+-]1|lvl[+-]1|min:\d+|focus:\w+|place:(home|gym))$/);
  assert.ok(out.actions.some(a => a.act === 'place:home'), 'quem está no ginásio pode passar para casa');
  for (const phrase of ['melhora o meu plano', 'podes ajustar o meu treino?', 'quero melhorar o meu plano de treino', 'o que devo mudar no meu treino', 'improve my plan', 'can you review my workout', 'what should I change']) {
    assert.match(load().alReply(phrase).reply, /O teu plano agora|Your plan right now/, phrase);
  }
});

test('a análise propõe mais volume quando falta (ganhar massa) e menos dias a quem começa com demasiados', () => {
  const gain = load({ goalText: 'quero ganhar massa muscular, 3 dias por semana, intermédio' }).alReply('melhora o meu plano');
  assert.match(gain.reply, /Mais um dia de treino/);
  assert.ok(gain.actions.some(a => a.act === 'd+1'));
  const beginner = load({ goalText: 'quero perder peso, sou iniciante, 6 dias por semana' }).alReply('melhora o meu plano');
  assert.match(beginner.reply, /Menos dias para começar/);
  assert.ok(beginner.actions.some(a => a.act === 'd-1'));
  const long = load({ goalText: 'quero ganhar massa, treinos de 90 minutos' }).alReply('melhora o meu plano');
  assert.match(long.reply, /Treinos mais curtos/);
  const home = load({ where: { place: 'home', equipment: [] } }).alReply('melhora o meu plano');
  assert.ok(home.actions.some(a => a.act === 'place:gym'), 'quem treina em casa pode passar para o ginásio');
  assert.ok(!home.actions.some(a => a.act === 'place:home'));
});

test('pedidos concretos aplicam-se logo ao My Plan guardado e o plano muda a sério', () => {
  const ctx = load();
  const days = () => ctx.mpPlan(ctx.mpLoad(), 0).r.days;
  assert.equal(days(), 3);
  let out = ctx.alReply('quero treinar 5 dias por semana');
  assert.match(out.reply, /^Feito! Ajustei o teu My Plan/);
  assert.match(out.reply, /treinos por semana: 3 → \*\*5\*\*/);
  assert.equal(days(), 5);
  assert.equal(ctx.mpPlan(ctx.mpLoad(), 0).training.length, 5, 'o plano tem mesmo 5 treinos');
  out = ctx.alReply('treinos de 30 minutos');
  assert.match(out.reply, /duração: 45 → \*\*30 min\*\*/);
  assert.equal(ctx.mpPlan(ctx.mpLoad(), 0).r.minutes, 30);
  out = ctx.alReply('quero foco em glúteos');
  assert.match(out.reply, /foco em \*\*glúteos\*\*/);
  assert.deepEqual(plain(ctx.mpPlan(ctx.mpLoad(), 0).r.focus), ['glutes']);
  out = ctx.alReply('passa para treino em casa');
  assert.match(out.reply, /local: ginásio → \*\*casa\*\*/);
  assert.equal(ctx.mpPlan(ctx.mpLoad(), 0).r.place, 'home');
  assert.equal(ctx.mpPlan(ctx.mpLoad(), 0).training.every(d => d.where === 'Casa'), true);
  out = ctx.alReply('quero um treino mais difícil');
  assert.match(out.reply, /nível: iniciante → \*\*intermédio\*\*/);
  assert.equal(ctx.mpPlan(ctx.mpLoad(), 0).r.level, 'intermediate');
  assert.equal(ctx.mpLoad().goalText.startsWith('quero perder 6 kg'), true, 'o texto do cliente nunca é reescrito');
});

test('os ajustes também mudam as refeições e as calorias do plano (mais dias = mais gasto)', () => {
  const ctx = load({ goalText: 'quero ganhar massa muscular, 3 dias por semana' });
  const kcal = () => ctx.mpPlan(ctx.mpLoad(), 0).met.kcal;
  const before = kcal();
  ctx.alReply('quero treinar 6 dias por semana');
  assert.ok(kcal() > before, `${before} -> ${kcal()}`);
});

test('mais e menos um dia respeitam os limites (2 a 6)', () => {
  const ctx = load({ goalText: 'quero perder peso, 6 dias por semana' });
  let out = ctx.alReply('quero mais um dia de treino');
  assert.match(out.reply, /máximo de 6 treinos/);
  assert.equal(ctx.mpPlan(ctx.mpLoad(), 0).r.days, 6);
  assert.equal(ctx.mpLoad().tweaks, undefined, 'nada foi gravado');
  const low = load({ goalText: 'quero perder peso, 2 dias por semana' });
  out = low.alReply('quero menos um dia de treino');
  assert.match(out.reply, /mínimo de 2 treinos/);
  const mid = load();
  mid.alReply('quero mais um dia de treino');
  assert.equal(mid.mpPlan(mid.mpLoad(), 0).r.days, 4);
  mid.alReply('menos um dia de treino');
  assert.equal(mid.mpPlan(mid.mpLoad(), 0).r.days, 3);
  assert.match(mid.alReply('quero treinar 3 dias').reply, /já está assim/i, 'pedir o que já está não altera nada');
});

test('os botões ajustam o plano e "Desfazer" repõe exatamente o que estava', () => {
  const ctx = load();
  const original = JSON.stringify(plain(ctx.mpLoad()));
  const review = ctx.alReply('melhora o meu plano');
  let last;
  for (const act of review.actions.map(a => a.act)) {
    if (act === 'go:my_plan') continue;
    const before = JSON.stringify(plain(ctx.mpLoad()));
    const out = ctx.alAct(act);
    assert.ok(out && out.reply, act);
    if (/^Feito/.test(out.reply)) {
      const undo = out.actions.find(a => a.act === 'undo');
      assert.ok(undo && undo.snap, `${act}: tem Desfazer`);
      assert.notEqual(JSON.stringify(plain(ctx.mpLoad())), before, `${act}: alterou o plano`);
      const undone = ctx.alAct('undo', undo.snap);
      assert.match(undone.reply, /Desfeito/);
      assert.equal(norm(ctx.mpLoad()), norm(JSON.parse(before)), `${act}: desfazer repõe o plano`);
      last = act;
    }
  }
  assert.ok(last, 'pelo menos um botão aplicou um ajuste');
  assert.equal(norm(ctx.mpLoad()), norm(JSON.parse(original)));
  assert.match(ctx.alAct('undo', null).reply, /nada para desfazer/);
  assert.equal(ctx.alAct('coisa-que-nao-existe'), null);
});

test('o foco acumula e "Repor o plano original" do My Plan limpa os ajustes', () => {
  const ctx = load();
  ctx.alReply('foco em glúteos');
  ctx.alReply('foco em braços');
  assert.deepEqual(plain(ctx.mpPlan(ctx.mpLoad(), 0).r.focus).sort(), ['arms', 'glutes']);
  ctx.alReply('foco em corpo inteiro');
  assert.deepEqual(plain(ctx.mpPlan(ctx.mpLoad(), 0).r.focus), ['full']);
  const saved = ctx.mpLoad();
  assert.ok(saved.tweaks.focus.length >= 3);
  const reset = { ...saved, tweaks: null };
  assert.deepEqual(plain(ctx.mpPlan(reset, 0).r.focus), [], 'sem ajustes volta ao original');
});

test('quem tem a assinatura só para casa não passa para o ginásio', () => {
  const ctx = load({ plan: 'app', where: { place: 'home', equipment: [] } });
  const out = ctx.alReply('passa para o ginásio');
  assert.match(out.reply, /só para treino em casa/);
  assert.equal(ctx.mpPlan(ctx.mpLoad(), 0).r.place, 'home');
});

test('sem My Plan, melhorar o plano pede para o criar', () => {
  const ctx = load({ goalText: null });
  for (const phrase of ['melhora o meu plano de treino', 'quero treinar 4 dias por semana', 'foco em glúteos']) {
    const out = ctx.alReply(phrase);
    assert.ok(out.reply.length > 20, phrase);
  }
  const review = ctx.alReply('melhora o meu plano');
  assert.match(review.reply, /Ainda não tens um plano de treino/);
  assert.ok(review.actions.some(a => a.act === 'go:my_plan'));
  assert.equal(ctx.mpLoad().tweaks, undefined);
});

test('uma frase com vontade e números ("pizza 3 vezes por semana") não muda o treino', () => {
  const ctx = load();
  const out = ctx.alReply('apetece-me pizza 3 vezes por semana');
  assert.match(out.reply, /Pizza, versão saudável/);
  assert.equal(ctx.mpLoad().tweaks, undefined);
  const out2 = ctx.alReply('quero um bolo para os meus 5 dias de dieta');
  assert.match(out2.reply, /Bolo, versão saudável/);
  assert.equal(ctx.mpLoad().tweaks, undefined);
});

test('pedidos de treino em inglês também funcionam', () => {
  const ctx = load({ lang: 'en' });
  assert.match(ctx.alReply('I want to train 5 days a week').reply, /^Done! I adjusted your My Plan/);
  assert.equal(ctx.mpPlan(ctx.mpLoad(), 0).r.days, 5);
  assert.match(ctx.alReply('switch to home training').reply, /place: gym → \*\*home\*\*/);
  assert.match(ctx.alReply('focus on abs').reply, /focus on \*\*abs\*\*/);
  assert.match(ctx.alReply('make it harder').reply, /level: beginner → \*\*intermediate\*\*/);
  assert.match(ctx.alReply('shorter workouts please').reply, /duration: \d+ → \*\*\d+ min\*\*/);
});

/* ---------- dúvidas comuns ---------- */

const FAQ_PHRASES = [
  ['pt', 'quanta proteína devo comer?', /1,4 a 2,0 g de proteína por kg/],
  ['en', 'how much protein do I need', /1\.4 to 2\.0 g of protein per kg/],
  ['pt', 'quantas calorias devo comer por dia', /As calorias dependem/],
  ['en', 'how many calories a day', /Calories depend/],
  ['pt', 'quanta água devo beber', /litros por dia/],
  ['en', 'how much water should I drink', /litres a day/],
  ['pt', 'como perco a barriga?', /Não é possível escolher de onde se perde gordura/],
  ['en', 'how do I lose belly fat', /cannot choose where fat comes off/],
  ['pt', 'como ganhar massa muscular', /4 coisas/],
  ['en', 'how to build muscle', /4 things/],
  ['pt', 'quero perder peso de forma saudável', /défice moderado/],
  ['en', 'how can I lose weight', /moderate calorie deficit/],
  ['pt', 'tenho de emagrecer', /défice moderado/],
  ['pt', 'devo tomar creatina?', /mais estudados/],
  ['en', 'is creatine safe', /most studied/],
  ['pt', 'preciso de suplementos?', /não são necessários/],
  ['en', 'are bcaa worth it', /not required/],
  ['pt', 'quanto descanso entre séries', /2 a 3 minutos/],
  ['en', 'how long should I rest between sets', /2 to 3 minutes/],
  ['pt', 'preciso de dias de descanso?', /48 horas/],
  ['en', 'how many rest days', /48 hours/],
  ['pt', 'dormir ajuda a ganhar músculo?', /7 a 9 horas/],
  ['en', 'how important is sleep', /7 to 9 hours/],
  ['pt', 'tenho dores musculares depois do treino', /agulhas/],
  ['en', 'why am I sore after training', /soreness/],
  ['pt', 'como devo aquecer?', /5 a 10 minutos/],
  ['en', 'how to warm up', /5 to 10 minutes/],
  ['pt', 'devo alongar?', /alonga/i], ['en', 'should I stretch', /Stretch/],
  ['pt', 'cardio ou pesos para emagrecer', /Os dois/],
  ['en', 'cardio or weights', /Both/],
  ['pt', 'jejum intermitente funciona?', /não tem efeito mágico/],
  ['en', 'is intermittent fasting good', /no magic effect/],
  ['pt', 'posso comer à noite?', /não engorda por si só/],
  ['en', 'is eating at night bad', /does not make you fat/],
  ['pt', 'quantas refeições por dia', /3 a 5 refeições/],
  ['en', 'how many meals a day', /3 to 5 meals/],
  ['pt', 'o que comer antes do treino', /Antes\*\* \(1 a 3 horas\)/],
  ['en', 'what to eat after training', /After\*\* \(within 2 hours\)/],
  ['pt', 'fiz batota na dieta', /Uma refeição não estraga o plano/],
  ['en', 'I ruined my diet', /One meal does not ruin the plan/],
  ['pt', 'posso beber cerveja?', /álcool/i], ['en', 'is alcohol bad for gains', /Alcohol/],
  ['pt', 'quantas vezes devo treinar por semana', /3 a 5 dias por semana/],
  ['en', 'how often should I train', /3 to 5 days a week/],
  ['pt', 'estagnei, não evoluo', /Quando a evolução pára/],
  ['en', 'I am stuck, no progress', /progress stalls/],
  ['pt', 'sou iniciante, como começar', /2 a 3 treinos por semana de corpo inteiro/],
  ['en', 'I am a beginner how to start', /2 to 3 full-body workouts/],
  ['pt', 'as mulheres ficam musculadas com pesos?', /não deixa as mulheres/],
  ['en', 'will women get bulky lifting', /bulky/],
  ['pt', 'treinar sem material em casa', /só com o peso do corpo/],
  ['en', 'no equipment workouts', /just your bodyweight/],
  ['pt', 'como fazer o agachamento', /pés à largura dos ombros/],
  ['en', 'squat technique', /feet shoulder-width/],
  ['pt', 'como fazer flexões', /corpo em linha reta/],
  ['en', 'push-up form', /straight line/],
  ['pt', 'como chegar às elevações na barra', /negativas/],
  ['en', 'how to do my first pull-up', /negatives/],
  ['pt', 'o que é sobrecarga progressiva', /um pouco mais ao longo do tempo/],
  ['en', 'progressive overload explained', /a little more over time/],
  ['pt', 'tenho uma lesão no joelho', /dói/],
  ['en', 'my shoulder hurts', /hurts/],
  ['pt', 'quanto açúcar posso comer', /10%/],
  ['en', 'how much sugar is too much', /10%/],
  ['pt', 'quanta fibra devo comer', /25 a 30 g de fibra/],
  ['en', 'how much fibre', /25 to 30 g of fibre/],
  ['pt', 'a balança não desce', /oscila/],
  ['en', 'my weight fluctuates on the scale', /fluctuates/],
  ['pt', 'sou velho para treinar?', /em qualquer idade/],
  ['en', 'am I too old to train', /at any age/],
  ['pt', 'estou grávida e posso treinar', /gravidez/],
  ['en', 'I take medication can I train', /pregnancy, breastfeeding, illness or medication/],
  ['pt', 'sou vegano e quero proteína', /vitamina B12/],
  ['en', 'vegetarian protein sources', /vitamin B12/],
  ['pt', 'posso beber café antes do treino', /alguns cafés por dia/],
  ['en', 'is coffee ok', /a few coffees/],
  ['pt', 'ideias de lanches saudáveis', /iogurte grego com fruta/i], ['en', 'healthy snack ideas', /Greek yoghurt with fruit/],
  ['pt', 'estou sem motivação', /hábito/],
  ['en', 'I have no motivation', /habit/],
  ['pt', 'quais os melhores exercícios', /compostos/],
  ['en', 'what are the best exercises', /compound/],
];

test('as dúvidas comuns têm resposta certa, em português e inglês, com o aviso de informação geral', () => {
  for (const [lang, phrase, expected] of FAQ_PHRASES) {
    const out = load({ lang }).alReply(phrase);
    assert.match(out.reply, expected, `${lang}: "${phrase}"\n${out.reply.slice(0, 160)}`);
    assert.match(out.reply, lang === 'pt' ? /Informação geral: não substitui um profissional de saúde\./ : /General information: it does not replace a health professional\./, phrase);
    if (lang === 'en') assert.doesNotMatch(out.reply, /[ãçõéíóúâêà]/, `inglês com português: ${phrase}`);
  }
});

test('as respostas usam os números do plano quando há plano e avisam quando não há', () => {
  const withPlan = load();
  const m = withPlan.mpPlan(withPlan.mpLoad(), 0).met;
  assert.match(withPlan.alReply('quanta proteína devo comer?').reply, new RegExp(`No teu plano são \\*\\*${m.protein} g por dia\\*\\*`));
  assert.match(withPlan.alReply('quantas calorias por dia').reply, new RegExp(`\\*\\*${m.kcal} kcal por dia\\*\\*`));
  assert.match(withPlan.alReply('quanta água devo beber').reply, /cerca de \*\*\d,\d litros por dia\*\*/);
  assert.match(withPlan.alReply('quantas vezes devo treinar').reply, /O teu plano tem \*\*3 dias\*\*/);
  const without = load({ goalText: null });
  assert.match(without.alReply('quanta proteína devo comer?').reply, /Com o teu My Plan eu digo-te o número certo/);
  assert.doesNotMatch(without.alReply('quantas calorias por dia').reply, /No teu plano são/);
});

test('as respostas de saúde não prometem nada e mandam para um profissional quando é caso disso', () => {
  const ctx = load();
  for (const phrase of ['tenho uma lesão no joelho', 'estou grávida', 'tenho diabetes', 'devo tomar creatina', 'preciso de suplementos', 'jejum intermitente']) {
    const text = ctx.alReply(phrase).reply;
    assert.match(text, /médico|fisioterapeuta|profissional|nutricionista/i, phrase);
    assert.doesNotMatch(text, /garantid|milagre|cura |100% eficaz|sem esforço/i, phrase);
  }
});

test('conversa: cumprimentos, agradecimentos, ajuda e o que não percebe', () => {
  const ctx = load();
  assert.match(ctx.alReply('olá').reply, /Sou o teu assistente de treino e nutrição[\s\S]*Posso ajudar-te com/);
  assert.match(ctx.alReply('Bom dia!').reply, /Posso ajudar-te com/);
  assert.match(ctx.alReply('hello').reply, /I can help you with|Posso ajudar-te com/);
  assert.match(ctx.alReply('obrigado').reply, /De nada/);
  assert.match(ctx.alReply('o que sabes fazer?').reply, /Refeições que te apetecem/);
  const unknown = ctx.alReply('qual é a capital da França?');
  assert.match(unknown.reply, /Ainda não percebi bem esse pedido \(estou no modo básico, sem IA\)/);
  assert.match(unknown.reply, /Refeições que te apetecem[\s\S]*O teu plano de treino[\s\S]*Dúvidas de fitness e nutrição/);
  const en = load({ lang: 'en' }).alReply('what is the capital of France');
  assert.match(en.reply, /I did not quite get that/);
  assert.doesNotMatch(en.reply, /Ainda|Posso/);
});

test('todas as dúvidas têm texto em português e em inglês diferentes e completos', () => {
  const ctx = load();
  assert.ok(ctx.AL_FAQ.length >= 40, `${ctx.AL_FAQ.length} dúvidas`);
  for (const [re, answer] of ctx.AL_FAQ) {
    const [pt, en] = answer();
    assert.ok(pt.length > 60 && en.length > 60, String(re));
    assert.notEqual(pt, en, String(re));
    assert.doesNotMatch(en, /[ãçõéíóúâêà]/, `inglês com português: ${String(re)}`);
  }
});

test('o assistente não mete a pessoa em risco: nunca dá doses, dietas extremas nem diagnósticos', () => {
  const ctx = load();
  const all = ctx.AL_FAQ.map(([, answer]) => answer().join(' ')).concat(ctx.AL_CRAVINGS.flatMap(c => [c.why.join(' '), ...c.v.map(v => (v.how || []).join(' '))])).join('\n');
  assert.doesNotMatch(all, /\b\d+\s*(mg|mcg|µg|g de creatina)\b/i, 'sem doses');
  assert.equal((/\b(diagnostica|receito|receitar)/i.exec(all) || [])[0], undefined, 'sem diagnósticos nem receitas médicas');
  assert.doesNotMatch(all, /(jejum de \d+ dias|menos de 1200|500 kcal por dia)/i);
});
