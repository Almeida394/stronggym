/* Carrega os scripts do frontend no Node (sem navegador) para os testar. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

export const root = path.resolve(import.meta.dirname, '..', '..');
export const read = file => readFileSync(path.join(root, file), 'utf8');

/** localStorage em memória. */
export function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k), clear: () => data.clear(), data };
}

/** Corre o config.js como se a página estivesse no endereço indicado. */
export function loadConfig(href) {
  const window = {};
  const context = vm.createContext({ window, location: new URL(href), URL });
  vm.runInContext(read('frontend/config.js'), context);
  return window;
}

/** O modo online (demo.js) com um navegador falso: localStorage em memória e fetch do demo-seed.json. */
export function loadDemo(storage = memoryStorage()) {
  const window = {};
  const fetch = async url => {
    if (!String(url).endsWith('demo-seed.json')) throw new Error('fetch inesperado: ' + url);
    const body = read('frontend/demo-seed.json');
    return { ok: true, json: async () => JSON.parse(body) };
  };
  const context = vm.createContext({ window, localStorage: storage, fetch, crypto: globalThis.crypto, TextEncoder, console });
  vm.runInContext(read('frontend/demo.js'), context);
  return { demo: window.StrongGymDemo, storage };
}

/** O My Plan (myplan.js) com o mínimo de que precisa. */
export function loadMyPlan(lang = 'pt') {
  const SG = { lang, L: (pt, en) => (lang === 'en' ? en : pt), t: x => x, locale: () => (lang === 'en' ? 'en-GB' : 'pt-PT') };
  const context = vm.createContext({ SG, localStorage: memoryStorage(), console, state: null });
  context.window = context;
  vm.runInContext(read('frontend/myplan.js') + '\n' + read('frontend/myplan-food.js') + '\n;this.mpParse = mpParse; this.mpBuild = mpBuild; this.mpPlan = mpPlan; this.mpDays = mpDays; this.MP_DAYS_OPTIONS = MP_DAYS_OPTIONS;', context);
  return context;
}
