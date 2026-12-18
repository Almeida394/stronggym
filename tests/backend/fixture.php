<?php
/*
 * Ajuda os testes a preparar dados na base de dados de TESTE (nome terminado em _test).
 * Só corre na linha de comandos:  php tests/backend/fixture.php <comando> [argumentos]
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/../../backend/src/helpers.php';
require __DIR__ . '/../../backend/src/Database.php';
require __DIR__ . '/../../backend/src/Assistant.php';
$config = require __DIR__ . '/../../backend/config.php';
if (!str_ends_with($config['db_name'], '_test')) {
    fwrite(STDERR, "Recusado: os testes só usam bases de dados terminadas em _test (STRONGGYM_DB_NAME).\n");
    exit(2);
}

$command = $argv[1] ?? '';
$arg = fn (int $i) => $argv[$i] ?? throw new InvalidArgumentException("Falta o argumento $i de $command");

if ($command === 'drop') {
    $server = new PDO(sprintf('mysql:host=%s;port=%d', $config['db_host'], $config['db_port']), $config['db_user'], $config['db_pass']);
    $server->exec('DROP DATABASE IF EXISTS `' . str_replace('`', '', $config['db_name']) . '`');
    exit(0);
}

$db = Database::connect($config);
$userId = function (string $login) use ($db): string {
    $query = $db->prepare('SELECT id FROM users WHERE username = ?');
    $query->execute([$login]);
    return $query->fetchColumn() ?: throw new RuntimeException("Utilizador $login não existe");
};

switch ($command) {
    case 'promote': // torna um utilizador administrador
        $db->prepare("UPDATE users SET data = JSON_SET(data, '$.role', 'admin') WHERE username = ?")->execute([$arg(2)]);
        break;
    case 'web-user': // conta com palavra-passe no formato do site online (como os donos)
        $salt = bin2hex(random_bytes(16));
        Database::createUser($db, $arg(2), $arg(2), null, 'member', null, 'web:' . $salt . ':' . hash_pbkdf2('sha256', $arg(3), $salt, 100000, 64));
        break;
    case 'owners-sync': // aplica uma palavra-passe dos donos (vazia = sem palavra-passe no .env)
        Database::ensureOwners($db, ['owner_password' => $argv[2] ?? ''] + $config);
        break;
    case 'owner-web': // dono com o antigo hash "web:" (que esteve público no GitHub)
        $salt = bin2hex(random_bytes(16));
        $db->prepare('UPDATE users SET password = ? WHERE username = ?')
            ->execute(['web:' . $salt . ':' . hash_pbkdf2('sha256', $arg(3), $salt, 100000, 64), $arg(2)]);
        break;
    case 'assistant-url': // o endereço da API do assistente aceite ou recusado (a chave só viaja por HTTPS)
        try {
            echo Assistant::endpoint(['anthropic_api_url' => $argv[2] ?? '']);
        } catch (ApiError $error) {
            echo 'recusado ', $error->status, ' ', $error->errorCode;
        }
        break;
    case 'assistant-off': // sem chave no .env o assistente responde 503 assistant_off, antes de qualquer pedido de rede
        try {
            Assistant::chat(['anthropic_api_key' => '', 'assistant_file' => __DIR__ . '/../../backend/assistant-ai.json'], ['messages' => [['role' => 'user', 'content' => 'Olá']]]);
            echo 'respondeu';
        } catch (ApiError $error) {
            echo $error->status, ' ', $error->errorCode;
        }
        break;
    case 'assistant-parity': // o resumo e as mensagens das entradas de um ficheiro JSON, para comparar com o servidor intermédio
        $input = decode((string) file_get_contents($arg(2)));
        $out = ['contexts' => [], 'conversations' => []];
        foreach ($input['contexts'] as $context) {
            $out['contexts'][] = is_array($context) ? Assistant::contextLines($context) : [];
        }
        foreach ($input['conversations'] as $conversation) {
            try {
                $out['conversations'][] = Assistant::messages($conversation);
            } catch (ApiError $error) {
                $out['conversations'][] = 'recusado';
            }
        }
        echo encode($out);
        break;
    case 'assistant-context': // o resumo do cliente que entra nas instruções (JSON no argumento 2)
        echo encode(Assistant::contextLines(decode($arg(2))));
        break;
    case 'assistant-messages': // as mensagens que seguem para o modelo, ou o erro (JSON no argumento 2)
        try {
            echo encode(Assistant::messages(json_decode($arg(2), true)));
        } catch (ApiError $error) {
            echo 'recusado ', $error->status;
        }
        break;
    case 'hash': // tipo de hash guardado (web: ou $2y$)
        $query = $db->prepare('SELECT password FROM users WHERE username = ?');
        $query->execute([$arg(2)]);
        echo substr((string) $query->fetchColumn(), 0, 4);
        break;
    case 'owners':
        $rows = $db->query("SELECT username, LEFT(password, 4) AS hash, data FROM users WHERE username IN ('RodrigoAlmeida', 'GuilhermeSantos') ORDER BY seq")->fetchAll();
        echo encode(array_map(fn ($r) => ['username' => $r['username'], 'hash' => $r['hash']] + decode($r['data']), $rows));
        break;
    case 'class': // cria uma aula a partir de JSON (pode ser no passado)
        $class = decode($arg(2));
        Database::put($db, 'classes', (string) $class['id'], $class);
        break;
    case 'book': // reserva direta, mesmo numa aula passada
        $db->prepare('INSERT IGNORE INTO bookings (user_id, class_id) VALUES (?, ?)')->execute([$userId($arg(2)), $arg(3)]);
        break;
    case 'capacity':
        $db->prepare("REPLACE INTO settings (k, v) VALUES ('capacity', ?)")->execute([$arg(2)]);
        break;
    case 'completion': // treino concluído noutro dia
        $db->prepare('INSERT IGNORE INTO completions (user_id, day) VALUES (?, ?)')->execute([$userId($arg(2)), $arg(3)]);
        break;
    case 'clear-attempts':
        $db->exec('DELETE FROM attempts');
        break;
    case 'close-visits':
        $db->prepare('UPDATE visits SET exited = ? WHERE exited IS NULL')->execute([now_iso()]);
        break;
    default:
        fwrite(STDERR, "Comando desconhecido: $command\n");
        exit(2);
}
