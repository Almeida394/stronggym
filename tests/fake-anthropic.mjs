/*
 * API da Anthropic de mentira, só para os testes:  node tests/fake-anthropic.mjs <porta>
 * O backend PHP fala com ela em vez da API a sério (STRONGGYM_ANTHROPIC_URL), por isso os testes nunca gastam a chave.
 *
 *   POST /v1/messages   responde como a API e guarda o pedido
 *   GET  /__requests    lista os pedidos recebidos (cabeçalhos e corpo)
 *   POST /__reset       apaga a lista
 *   GET  /__health      diz que está ligada
 *
 * Valida o formato do pedido como a API a sério faria (modelo, max_tokens, system, mensagens a começar no utilizador),
 * para os testes apanharem um pedido mal formado. A última mensagem do utilizador escolhe a resposta:
 *   FAKE_401 FAKE_429 FAKE_500   erros da API          FAKE_REFUSAL   o modelo recusa
 *   FAKE_EMPTY   resposta sem texto   FAKE_GARBAGE   resposta que não é JSON
 *   FAKE_HTML    resposta com HTML    FAKE_LONG      resposta enorme
 *   qualquer outra coisa             "Resposta de teste: <mensagem>"
 */
import http from 'node:http';

const port = Number(process.argv[2]);
const requests = [];

const send = (res, status, body, type = 'application/json') => {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(payload) });
  res.end(payload);
};
const invalid = (res, message) => send(res, 400, { type: 'error', error: { type: 'invalid_request_error', message } });

function lastUserText(messages) {
  const last = messages.at(-1);
  return typeof last?.content === 'string' ? last.content : (last?.content ?? []).map(b => b.text ?? '').join(' ');
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/__health') return send(res, 200, { ok: true });
  if (req.method === 'GET' && url.pathname === '/__requests') return send(res, 200, requests);
  if (req.method === 'POST' && url.pathname === '/__reset') { requests.length = 0; return send(res, 200, { ok: true }); }
  if (req.method !== 'POST' || url.pathname !== '/v1/messages') return send(res, 404, { error: 'não existe' });

  let raw = '';
  req.on('data', chunk => { raw += chunk; });
  req.on('end', () => {
    let body;
    try { body = JSON.parse(raw); } catch { return invalid(res, 'JSON inválido'); }
    requests.push({ headers: { 'x-api-key': req.headers['x-api-key'] ?? '', 'anthropic-version': req.headers['anthropic-version'] ?? '', 'content-type': req.headers['content-type'] ?? '' }, body });

    if (!req.headers['x-api-key']) return send(res, 401, { type: 'error', error: { type: 'authentication_error', message: 'x-api-key em falta' } });
    if (typeof body.model !== 'string' || !body.model) return invalid(res, 'model é obrigatório');
    if (!Number.isInteger(body.max_tokens) || body.max_tokens < 1) return invalid(res, 'max_tokens tem de ser um inteiro positivo');
    if (body.system !== undefined && typeof body.system !== 'string') return invalid(res, 'system tem de ser texto');
    if (!Array.isArray(body.messages) || body.messages.length === 0) return invalid(res, 'messages não pode estar vazio');
    if (body.messages[0].role !== 'user') return invalid(res, 'a primeira mensagem tem de ser do utilizador');
    for (const m of body.messages) {
      if (!['user', 'assistant'].includes(m.role)) return invalid(res, 'role inválido');
      if (typeof m.content !== 'string' || m.content.trim() === '') return invalid(res, 'content vazio');
    }

    const text = lastUserText(body.messages);
    if (text.includes('FAKE_401')) return send(res, 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key (segredo-da-api-que-nao-pode-chegar-ao-site)' } });
    if (text.includes('FAKE_429')) return send(res, 429, { type: 'error', error: { type: 'rate_limit_error', message: 'muitos pedidos' } });
    if (text.includes('FAKE_500')) return send(res, 500, 'erro interno do servidor de mentira', 'text/plain');
    if (text.includes('FAKE_GARBAGE')) return send(res, 200, 'isto não é JSON', 'text/plain');
    const reply = (content, stop = 'end_turn') => send(res, 200, { id: 'msg_teste', type: 'message', role: 'assistant', model: body.model, content, stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } });
    if (text.includes('FAKE_REFUSAL')) return reply([], 'refusal');
    if (text.includes('FAKE_EMPTY')) return reply([]);
    if (text.includes('FAKE_HTML')) return reply([{ type: 'text', text: 'Olá <img src=x onerror="window.__xss=1"> <script>window.__xss=2</script> **negrito**' }]);
    if (text.includes('FAKE_LONG')) return reply([{ type: 'text', text: 'palavra '.repeat(2000) }]);
    return reply([{ type: 'text', text: 'Resposta de teste: ' + text }]);
  });
});

server.listen(port, '127.0.0.1');
