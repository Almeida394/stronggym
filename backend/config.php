<?php
/*
 * Configuração do backend.
 *
 * Os SEGREDOS (palavra-passe do MySQL, chave da Anthropic, palavra-passe dos donos) NÃO ficam no código:
 * vêm do ficheiro .env, na raiz do projeto. O .env nunca vai para o GitHub (está no .gitignore) e o Apache
 * não o serve. Para o criar, copia o .env.example para .env e preenche os valores.
 * As variáveis de ambiente do sistema têm prioridade sobre o .env.
 *
 * Os valores de origem servem para o WampServer/XAMPP: MySQL em 127.0.0.1:3306, utilizador root sem palavra-passe.
 */

/** Lê um ficheiro .env simples (CHAVE=valor, # comentários, aspas opcionais). */
$readEnv = static function (string $file): array {
    $values = [];
    if (!is_file($file)) {
        return $values;
    }
    foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
        $line = trim(ltrim($line, "\xEF\xBB\xBF"));
        if ($line === '' || $line[0] === '#' || !str_contains($line, '=')) {
            continue;
        }
        [$name, $value] = explode('=', $line, 2);
        $name = trim(preg_replace('/^export\s+/', '', trim($name)));
        $value = trim($value);
        if (strlen($value) >= 2 && ($value[0] === '"' || $value[0] === "'") && $value[-1] === $value[0]) {
            $value = substr($value, 1, -1);
        }
        $values[$name] = $value;
    }
    return $values;
};

$envFile = __DIR__ . '/../.env';
$fromFile = $readEnv($envFile);
$env = static function (string $name, string $default = '') use ($fromFile): string {
    $value = getenv($name);
    if ($value !== false && $value !== '') {
        return $value;
    }
    return ($fromFile[$name] ?? '') !== '' ? $fromFile[$name] : $default;
};

$config = [
    'db_host' => $env('STRONGGYM_DB_HOST', '127.0.0.1'),
    'db_port' => (int) $env('STRONGGYM_DB_PORT', '3306'),
    'db_name' => $env('STRONGGYM_DB_NAME', 'stronggym'),
    'db_user' => $env('STRONGGYM_DB_USER', 'root'),
    'db_pass' => $env('STRONGGYM_DB_PASS'),
    // true só quando o site é servido por HTTPS (STRONGGYM_SECURE_COOKIE=1).
    'secure_cookie' => in_array(strtolower($env('STRONGGYM_SECURE_COOKIE')), ['1', 'true', 'yes'], true),
    // Palavra-passe das contas dos donos (administradores). Sem ela, essas contas não existem / ficam bloqueadas.
    'owner_password' => $env('STRONGGYM_OWNER_PASSWORD'),
    // Planos, desafios e lotação iniciais (os mesmos da versão online).
    'seed_file' => __DIR__ . '/../frontend/demo-seed.json',
    // Pasta do site, para o recarregamento automático quando um ficheiro muda.
    'frontend_dir' => __DIR__ . '/../frontend',
    // Ficheiro .env (a data dele diz à base de dados quando as palavras-passe dos donos mudaram).
    'env_file' => $envFile,
    // Leitor de comida: chave da API da Anthropic (Claude) para reconhecer a comida pela fotografia.
    // Vazia = o cliente escreve os ingredientes, como antes.
    'anthropic_api_key' => $env('ANTHROPIC_API_KEY'),
    // Assistente de treino e nutrição: instruções e modelo (o modelo pode ser trocado com STRONGGYM_ASSISTANT_MODEL).
    'assistant_file' => __DIR__ . '/assistant-ai.json',
    'assistant_model' => $env('STRONGGYM_ASSISTANT_MODEL'),
    // Só para testes ou para um proxy: endereço da API (tem de ser HTTPS, ou http://localhost). Vazio = API da Anthropic.
    'anthropic_api_url' => $env('STRONGGYM_ANTHROPIC_URL'),
    // Só se o PHP não validar o HTTPS (erro de certificado): caminho para o ficheiro cacert.pem.
    'curl_ca_file' => $env('STRONGGYM_CURL_CA_FILE'),
];
return $config;
