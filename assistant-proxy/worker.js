/*
 * Servidor intermédio do assistente (Cloudflare Worker).
 *
 * O site online (GitHub Pages), o telemóvel e as apps falam com este servidor, e só ele tem a chave da Anthropic
 * (segredo ANTHROPIC_API_KEY da Cloudflare, nunca no código nem no GitHub). Como o site online não tem contas verificadas
 * pelo servidor, a proteção é: só aceita pedidos vindos dos endereços do site (ALLOWED_ORIGINS), valida tudo, fixa o
 * modelo e o tamanho da resposta, e limita os pedidos por pessoa (IP) e por dia.
 *
 * Instalação: ver "Assistente online" no README.
 */
import { ApiError, MESSAGES, allow, ask, buildRequest, enabled, endpoint, LIMITS } from './core.js';

const HOUR = 3600;
const DAY = 86400;

const allowedOrigins = env => String(env?.ALLOWED_ORIGINS ?? '').split(',').map(o => o.trim().replace(/\/+$/, '').toLowerCase()).filter(Boolean);
const originOf = request => (request.headers.get('Origin') ?? '').trim().replace(/\/+$/, '').toLowerCase();

function reply(status, body, origin = null) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers.Vary = 'Origin';
  }
  return new Response(JSON.stringify(body), { status, headers });
}

const number = (value, fallback) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback);

async function handle(request, env) {
  const url = new URL(request.url);
  const origin = originOf(request);
  const originOk = origin !== '' && allowedOrigins(env).includes(origin);

  if (request.method === 'GET' && url.pathname === '/health') {
    return reply(200, { ok: true, assistant: enabled(env) }, originOk ? origin : null);
  }
  if (url.pathname !== '/' && url.pathname !== '/assistant') throw new ApiError(MESSAGES.notFound, 404);

  if (request.method === 'OPTIONS') {
    if (!originOk) throw new ApiError(MESSAGES.origin, 403);
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400',
      },
    });
  }
  if (request.method !== 'POST') throw new ApiError(MESSAGES.method, 405);
  if (!originOk) throw new ApiError(MESSAGES.origin, 403);
  try {
    return await post(request, env, origin);
  } catch (error) {
    if (error instanceof ApiError) return reply(error.status, { error: error.message, ...(error.code ? { code: error.code } : {}) }, origin);
    throw error;
  }
}

async function post(request, env, origin) {
  if (!(request.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/json')) throw new ApiError(MESSAGES.json, 415);
  const length = Number(request.headers.get('Content-Length') ?? 0);
  if (length > LIMITS.maxBodyBytes) throw new ApiError(MESSAGES.tooBig, 413);
  const text = await request.text();
  if (text.length === 0 || new TextEncoder().encode(text).length > LIMITS.maxBodyBytes) throw new ApiError(MESSAGES.tooBig, 413);
  let data;
  try { data = JSON.parse(text); } catch { throw new ApiError(MESSAGES.badJson); }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new ApiError(MESSAGES.notObject);

  if (!enabled(env)) throw new ApiError(MESSAGES.off, 503, 'assistant_off');
  endpoint(env); // recusa um endereço inseguro antes de gastar limites
  const body = buildRequest(env, data); // valida a conversa e o resumo; erros dão 400 e não contam para o limite

  const ip = request.headers.get('CF-Connecting-IP') ?? 'desconhecido';
  if (!(await allow(env, `ip:${ip}`, number(env.ASSISTANT_HOURLY_LIMIT, 30), HOUR))) throw new ApiError(MESSAGES.hourLimit, 429);
  if (!(await allow(env, 'dia', number(env.ASSISTANT_DAILY_LIMIT, 300), DAY))) throw new ApiError(MESSAGES.dayLimit, 429);

  return reply(200, await ask(env, body), origin);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (error) {
      if (error instanceof ApiError) return reply(error.status, { error: error.message });
      console.error('Strongym: erro interno do assistente');
      return reply(500, { error: MESSAGES.internal });
    }
  },
};
