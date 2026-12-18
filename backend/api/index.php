<?php
/*
 * Strongym — ponto de entrada da API (o único ficheiro PHP acessível pela web).
 * O frontend chama, por exemplo:
 *   POST ../backend/api/index.php/login     {"username": "...", "password": "..."}
 *   GET  ../backend/api/index.php/state
 *   POST ../backend/api/index.php/action    {"action": "class.book", "id": "..."}   (cabeçalho X-CSRF-Token)
 * Também: GET health (o backend e o MySQL estão ligados?) e GET version (recarregamento automático do site).
 */
declare(strict_types=1);

// O WampServer vem com display_errors ligado: um aviso do PHP escrito na resposta estragaria o JSON.
// Os erros continuam a ficar no registo (C:\wamp64\logs\php_error.log).
ini_set('display_errors', '0');

// O backend usa funções do PHP 8.1. Sem esta verificação, uma versão mais antiga dava uma página de erro ilegível.
if (PHP_VERSION_ID < 80100) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'O backend precisa do PHP 8.1 ou superior. No WampServer, escolhe uma versão mais recente do PHP.'], JSON_UNESCAPED_UNICODE);
    exit;
}

require __DIR__ . '/../src/helpers.php';
require __DIR__ . '/../src/Database.php';
require __DIR__ . '/../src/StrongGym.php';
require __DIR__ . '/../src/FoodScanner.php';
require __DIR__ . '/../src/Assistant.php';
$config = require __DIR__ . '/../config.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: same-origin');

function respond(int $status, array $body, ?string $cookie = null): never
{
    http_response_code($status);
    if ($cookie !== null) {
        header('Set-Cookie: ' . $cookie, false);
    }
    echo encode($body);
    exit;
}

/** Muda sempre que um ficheiro do site muda: a página recarrega sozinha (startLiveReload no app.js). */
function frontend_version(string $dir): string
{
    $files = array_filter(array_merge(glob($dir . '/*') ?: [], glob($dir . '/icons/*') ?: []),
        fn ($file) => is_file($file) && preg_match('/\.(html|js|css|json|svg|png)$/i', $file));
    return (string) max(array_map('filemtime', $files) ?: [0]);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$route = trim((string) ($_SERVER['PATH_INFO'] ?? ($_GET['r'] ?? '')), '/');

try {
    // Só aceita pedidos do próprio site (proteção contra outros sites a usar a sessão do utilizador).
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '') {
        $parts = parse_url($origin) ?: [];
        $originHost = ($parts['host'] ?? '') . (isset($parts['port']) ? ':' . $parts['port'] : '');
        need(strcasecmp($originHost, $_SERVER['HTTP_HOST'] ?? '') === 0, 'Origem do pedido não autorizada.', 403);
    }
    if ($method === 'GET' && $route === 'version') {
        respond(200, ['version' => frontend_version($config['frontend_dir'])]);
    }
    need(in_array($method, ['GET', 'POST'], true), 'Método não permitido.', 405);

    $data = [];
    if ($method === 'POST') {
        need(str_starts_with(strtolower($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json'), 'Utiliza application/json.', 415);
        $length = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
        need($length > 0 && $length <= 1000000, 'Pedido vazio ou demasiado grande.', 413);
        try {
            $data = json_decode((string) file_get_contents('php://input'), true, 64, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            throw new ApiError('JSON inválido.');
        }
        need(is_array($data) && ($data === [] || !array_is_list($data)), 'O pedido deve ser um objeto JSON.');
    }

    try {
        $db = Database::connect($config);
    } catch (PDOException $error) {
        error_log('Strongym: sem ligação ao MySQL: ' . $error->getMessage());
        respond(503, ['error' => 'A base de dados MySQL não está a responder. Confirma no WampServer que o MySQL está ligado.', 'code' => 'database_unavailable']);
    }
    if ($method === 'GET' && $route === 'health') {
        respond(200, ['ok' => true, 'database' => 'mysql']);
    }

    $cookiePath = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/') ?: '/';
    $app = new StrongGym($db, $config, $cookiePath);
    $token = $_COOKIE['stronggym_session'] ?? null;
    if ($method === 'POST' && $route === 'food-scan') {
        [$status, $body] = $app->foodScan($data, is_string($token) ? $token : null, (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''));
        respond($status, $body);
    }
    if ($method === 'POST' && $route === 'assistant') {
        [$status, $body] = $app->assistant($data, is_string($token) ? $token : null, (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''));
        respond($status, $body);
    }
    [$status, $body, $cookie] = $app->handle($method, $route, $data, is_string($token) ? $token : null,
        (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''), (string) ($_SERVER['REMOTE_ADDR'] ?? 'local'));
    respond($status, $body, $cookie);
} catch (ApiError $error) {
    $body = ['error' => $error->getMessage()];
    if ($error->errorCode !== null) {
        $body['code'] = $error->errorCode;
    }
    respond($error->status, $body);
} catch (Throwable $error) {
    error_log('Strongym: ' . $error);
    respond(500, ['error' => 'Erro interno. Tenta novamente.']);
}
