/* Backend: leitor de comida (POST food-scan). Nunca chama a API da Anthropic: só testa sessão, segurança e validação. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client, member } from './client.mjs';

const photo = 'data:image/jpeg;base64,' + Buffer.from('não é uma fotografia a sério').toString('base64');

test('food-scan exige sessão e o token CSRF', async () => {
  assert.equal((await new Client().call('POST', 'food-scan', { image: photo })).status, 401);
  const m = await member('comida');
  await m.state();
  assert.equal((await m.call('POST', 'food-scan', { image: photo }, { 'X-CSRF-Token': 'errado' })).status, 403);
});

test('o state diz se o reconhecimento automático está ligado; sem chave, food-scan responde food_ai_off', async () => {
  const m = await member('comida');
  const s = await m.state();
  assert.equal(typeof s.foodAi, 'boolean');
  if (s.foodAi) {
    // Com chave configurada: uma imagem inválida é recusada antes de qualquer pedido à API.
    const bad = await m.call('POST', 'food-scan', { image: 'data:text/plain;base64,AAAA' });
    assert.equal(bad.status, 400);
    return;
  }
  const r = await m.call('POST', 'food-scan', { image: photo, lang: 'pt' });
  assert.equal(r.status, 503);
  assert.equal(r.data.code, 'food_ai_off');
});
