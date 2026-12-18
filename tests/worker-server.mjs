/*
 * O servidor intermédio do assistente (assistant-proxy/worker.js) a correr como servidor normal, só para os testes no
 * navegador:  node tests/worker-server.mjs <porta> <API da Anthropic de mentira> <endereço do site permitido>
 * Faz o papel da Cloudflare: converte o pedido HTTP num Request, chama o worker e devolve a resposta.
 */
import http from 'node:http';
import worker from '../assistant-proxy/worker.js';

const [port, fakeAi, origin] = [Number(process.argv[2]), process.argv[3], process.argv[4]];
const env = {
  ANTHROPIC_API_KEY: 'sk-ant-teste-intermedio',
  ANTHROPIC_URL: `${fakeAi}/v1/messages`,
  ALLOWED_ORIGINS: origin,
  ASSISTANT_HOURLY_LIMIT: '100000',
  ASSISTANT_DAILY_LIMIT: '1000000',
};

http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const headers = { ...req.headers, 'cf-connecting-ip': req.socket.remoteAddress ?? '' };
  const response = await worker.fetch(new Request(`http://127.0.0.1:${port}${req.url}`, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), env);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, '127.0.0.1');
