/* Cliente HTTP da API para os testes: guarda o cookie de sessão e o token CSRF, como o navegador. */
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
export const BASE = process.env.STRONGGYM_TEST_URL;
export const API = `${BASE}/backend/api/index.php`;
if (!BASE) throw new Error('Corre os testes com: npm test (ou node tests/run-tests.mjs --backend)');

export class Client {
  constructor() { this.cookie = null; this.csrf = ''; this.setCookie = ''; }

  async call(method, route, body, headers = {}) {
    headers = { ...headers };
    if (body !== undefined && !('Content-Type' in headers)) headers['Content-Type'] = 'application/json';
    if (this.cookie) headers.Cookie = this.cookie;
    if (method === 'POST' && this.csrf && !('X-CSRF-Token' in headers)) headers['X-CSRF-Token'] = this.csrf;
    const res = await fetch(`${API}/${route}`, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    for (const cookie of res.headers.getSetCookie()) {
      const pair = cookie.split(';')[0];
      if (pair.startsWith('stronggym_session=')) { this.setCookie = cookie; this.cookie = pair.length > 'stronggym_session='.length ? pair : null; }
    }
    const data = await res.json().catch(() => null);
    if (data && typeof data.csrf === 'string') this.csrf = data.csrf;
    return { status: res.status, data };
  }

  register(username, password = 'segura123') { return this.call('POST', 'register', { username, password }); }
  login(username, password) { return this.call('POST', 'login', { username, password }); }
  logout() { return this.call('POST', 'logout', {}); }
  async state() { const r = await this.call('GET', 'state'); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; }
  act(action, payload = {}) { return this.call('POST', 'action', { action, ...payload }); }
  async ok(action, payload = {}) { const r = await this.act(action, payload); assert.equal(r.status, 200, `${action}: ${JSON.stringify(r.data)}`); return r.data; }
}

/** Corre tests/backend/fixture.php na base de dados de teste. */
export function fixture(...args) {
  const run = spawnSync(process.env.STRONGGYM_TEST_PHP, [path.join('tests', 'backend', 'fixture.php'), ...args],
    { cwd: root, env: process.env, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`fixture ${args[0]}: ${run.stderr || run.stdout}`);
  return run.stdout;
}

let counter = 0;
export const uniqueName = prefix => `${prefix}${Date.now().toString(36).slice(-5)}${(counter++).toString(36)}`;

/** Novo membro com sessão iniciada. */
export async function member(prefix = 'membro') {
  fixture('clear-attempts');
  const client = new Client();
  client.username = uniqueName(prefix);
  const r = await client.register(client.username);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  client.user = r.data.user;
  return client;
}

/** Novo administrador com sessão iniciada. */
export async function admin() {
  const client = await member('admin');
  fixture('promote', client.username);
  return client;
}

/** Data em Lisboa (AAAA-MM-DD), com dias de diferença em relação a hoje. */
export function lisbonDate(offsetDays = 0) {
  return new Date(Date.now() + offsetDays * 86400000).toLocaleDateString('en-CA', { timeZone: 'Europe/Lisbon' });
}
