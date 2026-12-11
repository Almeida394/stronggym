/* Leitor de comida: a resposta do reconhecimento automático (IA) passa a lista de ingredientes e entra nas contas. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { read, memoryStorage } from './load.mjs';

function loadFood(lang = 'pt') {
  const SG = { lang, L: (pt, en) => (lang === 'en' ? en : pt), t: x => x, locale: () => (lang === 'en' ? 'en-GB' : 'pt-PT') };
  const context = vm.createContext({ SG, localStorage: memoryStorage(), console, state: null, Intl });
  context.window = context;
  vm.runInContext(read('frontend/food.js') + '\n;this.FD = FD; this.fdAiApply = fdAiApply; this.fdAiParse = fdAiParse; this.fdAnalyse = fdAnalyse; this.fdAiName = fdAiName; this.fdAiOn = fdAiOn;', context);
  return context;
}

const reply = {
  is_food: true, dish: 'Bife com ovo e batatas fritas', confidence: 'high', notes: 'Pode ter óleo da fritura.',
  items: [
    { name: 'Bife de vaca grelhado', grams: 150, kcal: 217, protein: 26, carbs: 0, sugars: 0, fat: 12, saturated: 4.8, fibre: 0, sodium_mg: 60 },
    { name: 'Ovo estrelado', grams: 50, kcal: 196, protein: 13.6, carbs: 0.8, sugars: 0.4, fat: 15, saturated: 4.3, fibre: 0, sodium_mg: 200 },
    { name: 'Batatas fritas', grams: 120, kcal: 312, protein: 3.4, carbs: 41, sugars: 0.3, fat: 15, saturated: 2.3, fibre: 3.8, sodium_mg: 210 },
    { name: 'Arroz com feijão', grams: 100, kcal: 120, protein: 4, carbs: 22, sugars: 0.3, fat: 1, saturated: 0.2, fibre: 3, sodium_mg: 150 },
  ],
};

test('a resposta da IA vira uma lista de ingredientes editável e as contas usam os valores da IA', () => {
  const fd = loadFood();
  assert.equal(fd.fdAiApply(reply), true);
  assert.equal(fd.FD.ai.dish, 'Bife com ovo e batatas fritas');
  assert.equal(fd.FD.text.split('\n').length, 4);
  assert.match(fd.FD.text, /^150 g Bife de vaca grelhado$/m);
  // "com" e "e" separariam a linha em duas: o nome fica "Arroz c/ feijão".
  assert.match(fd.FD.text, /^100 g Arroz c\/ feijão$/m);
  const r = fd.fdAnalyse(fd.FD.text);
  assert.equal(r.known, 4);
  assert.equal(r.unknown.length, 0);
  assert.ok(r.items.every(i => i.food.ai));
  const kcal = 217 * 1.5 + 196 * 0.5 + 312 * 1.2 + 120;
  assert.ok(Math.abs(r.total.kcal - kcal) < 0.01, String(r.total.kcal));
  assert.equal(r.total.grams, 420);
});

test('o cliente pode corrigir as quantidades e acrescentar alimentos da tabela local', () => {
  const fd = loadFood();
  fd.fdAiApply(reply);
  const r = fd.fdAnalyse('200 g Bife de vaca grelhado\n2 ovos estrelados\n1 colher de sopa de azeite');
  assert.equal(r.known, 3);
  assert.equal(r.items[0].grams, 200);
  assert.ok(r.items[0].food.ai);
  // "2 ovos estrelados" usa a porção da IA (50 g por unidade); o azeite vem da tabela local.
  assert.equal(r.items[1].grams, 100);
  assert.equal(r.items[2].food.en, 'Olive oil');
  assert.ok(!r.items[2].food.ai);
});

test('sem comida na fotografia, ou com valores estranhos, nada entra nas contas', () => {
  const fd = loadFood();
  assert.equal(fd.fdAiApply({ is_food: false, dish: '', confidence: 'low', notes: '', items: [] }), false);
  assert.equal(fd.FD.extra.length, 0);
  fd.FD.text = '';
  assert.equal(fd.fdAiApply({ is_food: true, dish: 'x', confidence: 'nope', notes: '', items: [{ name: '<b>Pão</b>', grams: -5, kcal: 'x' }, { name: '1', grams: 100 }] }), false);
  const ok = fd.fdAiApply({ is_food: true, dish: 'Sopa', confidence: 'nope', notes: '', items: [{ name: 'Sopa', grams: 99999, kcal: 5000, protein: -3 }] });
  assert.equal(ok, true);
  assert.equal(fd.FD.ai.confidence, 'medium');
  assert.equal(fd.FD.extra[0].u, 3000);
  assert.deepEqual([...fd.FD.extra[0].n.slice(0, 2)], [900, 0]);
});

test('lê a resposta da API e trata recusas e respostas cortadas', () => {
  const fd = loadFood();
  const out = fd.fdAiParse({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(reply) }] });
  assert.equal(out.items.length, 4);
  assert.throws(() => fd.fdAiParse({ stop_reason: 'refusal', content: [] }), /Escreve os ingredientes/);
  assert.throws(() => fd.fdAiParse({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"is_fo' }] }), /incompleta/);
  assert.throws(() => fd.fdAiParse({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'olá' }] }), /formato/);
});

test('food-ai.json: modelo, formato da resposta e instruções nas duas línguas', () => {
  const spec = JSON.parse(read('frontend/food-ai.json'));
  assert.equal(spec.model, 'claude-opus-5-5');
  assert.deepEqual(Object.keys(spec.instructions).sort(), ['en', 'pt']);
  assert.equal(spec.schema.additionalProperties, false);
  const item = spec.schema.properties.items.items;
  assert.deepEqual([...item.required].sort(), Object.keys(item.properties).sort());
  assert.equal(item.additionalProperties, false);
});

test('o reconhecimento só liga com chave (site online) ou com o servidor configurado', () => {
  const fd = loadFood();
  fd.STRONGGYM_DEMO = true;
  assert.equal(fd.fdAiOn(), false);
  fd.localStorage.setItem('stronggym-ai-key', 'sk-ant-test');
  assert.equal(fd.fdAiOn(), true);
  fd.STRONGGYM_DEMO = false;
  fd.state = { foodAi: false };
  assert.equal(vm.runInContext('state = {foodAi: false}; fdAiOn()', fd), false);
  assert.equal(vm.runInContext('state = {foodAi: true}; fdAiOn()', fd), true);
});
