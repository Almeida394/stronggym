/*
 * Controla o Edge/Chrome sem janela (modo headless) pelo protocolo DevTools, sem instalar nada.
 * Usado pelos testes de ponta a ponta: abre o site, preenche formulários, carrega em botões e lê o ecrã.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function launch() {
  const exe = process.env.STRONGGYM_TEST_BROWSER;
  const profile = mkdtempSync(path.join(tmpdir(), 'stronggym-e2e-'));
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
  const port = readFileSync(portFile, 'utf8').split('\n')[0].trim();
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = new Page(targets.find(t => t.type === 'page').webSocketDebuggerUrl, proc, profile);
  await page.open();
  return page;
}

class Page {
  constructor(url, proc, profile) {
    Object.assign(this, { url, proc, profile, nextId: 1, pending: new Map(), listeners: [], errors: [] });
  }

  async open() {
    this.ws = new WebSocket(this.url);
    await new Promise((resolve, reject) => { this.ws.onopen = resolve; this.ws.onerror = reject; });
    this.ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      } else if (msg.method) {
        if (msg.method === 'Runtime.exceptionThrown') this.errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
        this.listeners = this.listeners.filter(l => !(l.method === msg.method && (l.resolve(msg.params), true)));
      }
    };
    await this.send('Page.enable');
    await this.send('Runtime.enable');
  }

  send(method, params = {}) {
    const id = this.nextId++;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  waitEvent(method) { return new Promise(resolve => this.listeners.push({ method, resolve })); }

  /** Abre um endereço. Se só mudar o # (mesma página), não há novo carregamento: basta a navegação interna. */
  async goto(url) {
    const done = Promise.race([this.waitEvent('Page.loadEventFired'), this.waitEvent('Page.navigatedWithinDocument'), sleep(15000)]);
    await this.send('Page.navigate', { url });
    await done;
  }

  /** Recarrega a página por completo (como F5). */
  async reload() {
    const done = Promise.race([this.waitEvent('Page.loadEventFired'), sleep(15000)]);
    await this.send('Page.reload', { ignoreCache: true });
    await done;
  }

  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }

  /** Espera até a expressão ser verdadeira (por exemplo, até aparecer um texto). */
  async waitFor(expression, what = expression, timeout = 10000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (await this.eval(expression).catch(() => false)) return;
      await sleep(100);
    }
    const text = await this.eval('document.body.innerText.slice(0, 600)').catch(() => '');
    throw new Error(`Esperei por: ${what}\nNo ecrã:\n${text}`);
  }

  waitText(text, timeout) { return this.waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`, `o texto "${text}"`, timeout); }
  text() { return this.eval('document.body.innerText'); }

  /** Carrega no primeiro botão ou ligação visível com este texto (ou que corresponde ao seletor CSS). */
  async click(target) {
    const ok = await this.eval(`(() => {
      const t = ${JSON.stringify(target)};
      const visible = el => el.offsetParent !== null || getComputedStyle(el).position === 'fixed';
      let el = null;
      try { el = [...document.querySelectorAll(t)].find(visible); } catch {}
      el = el || [...document.querySelectorAll('button, a, [role=tab]')].find(b => visible(b) && b.innerText.trim() === t)
              || [...document.querySelectorAll('button, a, [role=tab]')].find(b => visible(b) && b.innerText.includes(t));
      if (!el) return false;
      el.click();
      return true;
    })()`);
    if (!ok) throw new Error(`Não encontrei o botão "${target}". No ecrã:\n${(await this.text()).slice(0, 600)}`);
  }

  /** Preenche um campo pelo atributo name, como se o utilizador escrevesse. */
  async fill(name, value) {
    const ok = await this.eval(`(() => {
      const el = document.querySelector('[name=${JSON.stringify(name)}]');
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
      setter.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!ok) throw new Error(`Não encontrei o campo "${name}"`);
  }

  /** Apaga os cookies (termina a sessão), como um navegador acabado de abrir. */
  clearCookies() { return this.send('Network.clearBrowserCookies'); }

  submit(selector = 'form') { return this.eval(`document.querySelector(${JSON.stringify(selector)}).requestSubmit()`); }

  /** Tamanho do ecrã: telemóvel (375×812) ou computador (1280×900). */
  viewport(width, height, mobile = false) {
    return this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  }

  async close() {
    try { this.ws.close(); } catch {}
    this.proc.kill();
    for (let i = 0; i < 20; i++) {
      try { rmSync(this.profile, { recursive: true, force: true }); return; } catch { await sleep(200); }
    }
  }
}
