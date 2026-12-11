<?php
/*
 * Leitor de comida: reconhece os alimentos de uma fotografia e estima as quantidades, com o Claude (API da Anthropic).
 * O modelo, as instruções e o formato da resposta estão em frontend/food-ai.json (os mesmos do site online).
 * A chave da API fica só no servidor: backend/config.local.php  ->  ['anthropic_api_key' => 'sk-ant-...']
 * (ou na variável de ambiente ANTHROPIC_API_KEY). Sem chave, o leitor funciona como antes (ingredientes escritos).
 */
declare(strict_types=1);

final class FoodScanner
{
    private const API_URL = 'https://api.anthropic.com/v1/messages';
    private const MAX_IMAGE_BYTES = 700000;   // a app envia fotografias JPEG de ~1024 px (100–300 KB)
    private const MAX_ITEMS = 15;

    public static function enabled(array $config): bool
    {
        return trim((string) ($config['anthropic_api_key'] ?? '')) !== '';
    }

    /** Recebe {image: "data:image/jpeg;base64,...", lang: "pt"|"en", hint?: "..."} e devolve {is_food, dish, confidence, items, notes}. */
    public static function scan(array $config, array $data): array
    {
        need(self::enabled($config), 'O reconhecimento automático não está configurado neste servidor.', 503, 'food_ai_off');
        need(function_exists('curl_init'), 'Ativa a extensão curl do PHP no WampServer para usar o reconhecimento automático.', 503, 'food_ai_off');

        $image = is_string($data['image'] ?? null) ? $data['image'] : '';
        need((bool) preg_match('#^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$#', $image, $m), 'Fotografia inválida.');
        [, $mediaType, $base64] = $m;
        $bytes = base64_decode($base64, true);
        need($bytes !== false && strlen($bytes) > 0 && strlen($bytes) <= self::MAX_IMAGE_BYTES, 'A fotografia é demasiado grande.', 413);
        $lang = ($data['lang'] ?? 'pt') === 'en' ? 'en' : 'pt';
        $hint = is_string($data['hint'] ?? null) ? mb_substr(trim($data['hint']), 0, 500) : '';

        $spec = decode((string) file_get_contents($config['frontend_dir'] . '/food-ai.json'));
        $text = $spec['instructions'][$lang] . ($hint !== '' ? "\n\n" . $spec['hint_label'][$lang] . $hint : '');
        $body = [
            'model' => $config['food_ai_model'] ?? $spec['model'],
            'max_tokens' => $spec['max_tokens'],
            'system' => $spec['system'],
            'output_config' => ['effort' => $spec['effort'], 'format' => ['type' => 'json_schema', 'schema' => $spec['schema']]],
            // Se o modelo recusar a fotografia por engano, a API tenta outro modelo no mesmo pedido.
            'fallbacks' => 'default',
            'messages' => [['role' => 'user', 'content' => [
                ['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $mediaType, 'data' => $base64]],
                ['type' => 'text', 'text' => $text],
            ]]],
        ];

        $curl = curl_init(self::API_URL);
        $options = [
            CURLOPT_POST => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 15,
            CURLOPT_TIMEOUT => 120,
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/json',
                'x-api-key: ' . trim((string) $config['anthropic_api_key']),
                'anthropic-version: 2026-10-21',
                'anthropic-beta: server-side-fallback-2026-07-01',
            ],
            CURLOPT_POSTFIELDS => encode($body),
        ];
        if (!empty($config['curl_ca_file'])) {
            $options[CURLOPT_CAINFO] = $config['curl_ca_file'];
        }
        curl_setopt_array($curl, $options);
        $raw = curl_exec($curl);
        $errno = curl_errno($curl);
        $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        curl_close($curl);

        if ($raw === false) {
            error_log("Strongym: leitor de comida sem ligação à API (curl $errno)");
            need($errno !== 60 && $errno !== 77, 'O PHP não consegue validar o certificado HTTPS da API. Indica o ficheiro cacert.pem em curl.cainfo (php.ini) ou em curl_ca_file (config.local.php).', 502);
            throw new ApiError('Sem ligação ao serviço de reconhecimento. Tenta novamente.', 502);
        }
        $response = json_decode((string) $raw, true);
        if ($status !== 200 || !is_array($response)) {
            error_log('Strongym: leitor de comida, resposta ' . $status . ': ' . substr((string) $raw, 0, 500));
            need($status !== 401 && $status !== 403, 'A chave da API configurada no servidor não é válida.', 502);
            need($status !== 429 && $status !== 529, 'O serviço de reconhecimento está ocupado. Tenta daqui a um minuto.', 503);
            throw new ApiError('O serviço de reconhecimento não respondeu. Tenta novamente.', 502);
        }
        return self::result($response);
    }

    /** Lê o JSON da resposta do Claude e garante tipos e limites (o site volta a validar). */
    public static function result(array $response): array
    {
        need(($response['stop_reason'] ?? '') !== 'refusal', 'Não foi possível analisar esta fotografia. Escreve os ingredientes.', 422);
        need(($response['stop_reason'] ?? '') !== 'max_tokens', 'A análise ficou incompleta. Tenta novamente.', 502);
        $text = '';
        foreach ($response['content'] ?? [] as $block) {
            if (($block['type'] ?? '') === 'text') {
                $text .= $block['text'];
            }
        }
        $out = json_decode($text, true);
        need(is_array($out) && is_array($out['items'] ?? null), 'A resposta do reconhecimento não veio no formato esperado. Tenta novamente.', 502);
        $num = fn ($v, float $max) => is_numeric($v) ? max(0.0, min($max, (float) $v)) : 0.0;
        $items = [];
        foreach (array_slice($out['items'], 0, self::MAX_ITEMS) as $item) {
            if (!is_array($item) || !is_string($item['name'] ?? null) || trim($item['name']) === '') {
                continue;
            }
            $items[] = [
                'name' => mb_substr(trim($item['name']), 0, 60),
                'grams' => $num($item['grams'] ?? 0, 3000),
                'kcal' => $num($item['kcal'] ?? 0, 900),
                'protein' => $num($item['protein'] ?? 0, 100),
                'carbs' => $num($item['carbs'] ?? 0, 100),
                'sugars' => $num($item['sugars'] ?? 0, 100),
                'fat' => $num($item['fat'] ?? 0, 100),
                'saturated' => $num($item['saturated'] ?? 0, 100),
                'fibre' => $num($item['fibre'] ?? 0, 100),
                'sodium_mg' => $num($item['sodium_mg'] ?? 0, 40000),
            ];
        }
        return [
            'is_food' => (bool) ($out['is_food'] ?? false) && $items !== [],
            'dish' => mb_substr(trim((string) ($out['dish'] ?? '')), 0, 80),
            'confidence' => in_array($out['confidence'] ?? '', ['high', 'medium', 'low'], true) ? $out['confidence'] : 'medium',
            'items' => $items,
            'notes' => mb_substr(trim((string) ($out['notes'] ?? '')), 0, 300),
        ];
    }
}
