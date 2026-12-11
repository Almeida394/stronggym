<?php
/* Ligação ao MySQL (PDO) e instalação automática da base de dados no primeiro pedido. */
declare(strict_types=1);

final class Database
{
    public const SCHEMA_VERSION = '2';

    /** Contas dos donos, iguais às da versão online (demo.js). A palavra-passe está em PALAVRA-PASSE-DONOS.txt. */
    public const OWNERS = [['RodrigoAlmeida', 'Rodrigo Almeida'], ['GuilhermeSantos', 'Guilherme Santos']];
    public const OWNER_PASSWORD_HASH = 'web:0b7d054547275cc9d3a9b80b8becbf79:a07caf7ca747d75da411c99033a19cbd056d516b2c2cf4856cedf2761961b56a';
    public const OWNER_PLAN = ['id' => 'owner', 'name' => 'Dono', 'price' => 0, 'hidden' => true,
        'features' => ['Acesso total e gratuito', 'Área de membro e de administração', 'My Plan completo (ginásio e casa)', 'Leitor de comida no telemóvel, sem instalar a app']];

    /** Abre a ligação e, se for preciso, cria a base de dados, as tabelas e os dados iniciais. */
    public static function connect(array $config): PDO
    {
        $options = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ];
        $server = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $config['db_host'], $config['db_port']);
        try {
            $db = new PDO($server . ';dbname=' . $config['db_name'], $config['db_user'], $config['db_pass'], $options);
        } catch (PDOException $error) {
            if ((int) ($error->errorInfo[1] ?? 0) !== 1049) { // 1049 = a base de dados ainda não existe
                throw $error;
            }
            $db = new PDO($server, $config['db_user'], $config['db_pass'], $options);
            $name = str_replace('`', '', $config['db_name']);
            $db->exec("CREATE DATABASE IF NOT EXISTS `$name` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
            $db->exec("USE `$name`");
        }
        $db->exec("SET time_zone = '+00:00'");
        if (self::installedVersion($db) !== self::SCHEMA_VERSION) {
            self::install($db, $config);
        }
        return $db;
    }

    private static function installedVersion(PDO $db): ?string
    {
        try {
            $value = $db->query("SELECT v FROM settings WHERE k = 'schema_version'")->fetchColumn();
            return $value === false ? null : (string) $value;
        } catch (PDOException) {
            return null; // a tabela ainda não existe
        }
    }

    private static function install(PDO $db, array $config): void
    {
        // Evita que dois pedidos ao mesmo tempo instalem a base de dados em simultâneo.
        $db->query("SELECT GET_LOCK('stronggym_install', 30)")->fetchColumn();
        try {
            if (self::installedVersion($db) === self::SCHEMA_VERSION) {
                return;
            }
            $sql = file_get_contents(__DIR__ . '/../database/schema.sql');
            $sql = preg_replace('/^\s*--.*$/m', '', $sql);
            foreach (array_filter(array_map('trim', explode(';', $sql))) as $statement) {
                $db->exec($statement);
            }
            $db->beginTransaction();
            self::seed($db, $config);
            self::catalog($db, $config);
            self::ensureOwners($db);
            $db->prepare("REPLACE INTO settings (k, v) VALUES ('schema_version', ?)")->execute([self::SCHEMA_VERSION]);
            $db->commit();
        } catch (Throwable $error) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $error;
        } finally {
            $db->query("SELECT RELEASE_LOCK('stronggym_install')")->fetchColumn();
        }
    }

    /** Como na versão online: a base de dados começa com a lotação (os planos e os desafios vêm do catalog). */
    private static function seed(PDO $db, array $config): void
    {
        if ($db->query("SELECT 1 FROM settings WHERE k = 'initialized'")->fetchColumn()) {
            return;
        }
        $seed = is_file($config['seed_file']) ? decode(file_get_contents($config['seed_file'])) : [];
        $capacity = (int) ($seed['occupancy']['capacity'] ?? 80);
        $db->prepare('INSERT INTO settings (k, v) VALUES (?, ?), (?, ?)')->execute(['capacity', (string) $capacity, 'initialized', now_iso()]);
    }

    /** Assinaturas e desafios do demo-seed.json: criados na instalação e atualizados quando a versão muda. */
    private static function catalog(PDO $db, array $config): void
    {
        $seed = is_file($config['seed_file']) ? decode(file_get_contents($config['seed_file'])) : [];
        foreach (['plans', 'challenges'] as $kind) {
            foreach ($seed[$kind] ?? [] as $record) {
                unset($record['booked'], $record['joined'], $record['progress'], $record['current']);
                self::put($db, $kind, (string) $record['id'], $record);
            }
        }
    }

    private static function ensureOwners(PDO $db): void
    {
        self::put($db, 'plans', self::OWNER_PLAN['id'], self::OWNER_PLAN);
        $exists = $db->prepare('SELECT 1 FROM users WHERE username = ?');
        foreach (self::OWNERS as [$login, $name]) {
            $exists->execute([$login]);
            if (!$exists->fetchColumn()) {
                self::createUser($db, $login, $name, null, 'admin', 'owner', self::OWNER_PASSWORD_HASH);
            }
        }
    }

    public static function put(PDO $db, string $kind, string $id, array $data): void
    {
        $db->prepare('INSERT INTO records (kind, id, data) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)')
            ->execute([$kind, $id, encode($data)]);
    }

    /** Cria uma conta e devolve o perfil público (sem a palavra-passe). */
    public static function createUser(PDO $db, string $login, string $name, ?string $password, string $role = 'member', ?string $plan = null, ?string $storedHash = null): array
    {
        if ($plan === null) {
            $plan = 'basic';
            foreach ($db->query("SELECT data FROM records WHERE kind = 'plans' ORDER BY seq") as $row) {
                $candidate = decode($row['data']);
                if (empty($candidate['hidden'])) {
                    $plan = (string) $candidate['id'];
                    break;
                }
            }
        }
        $id = new_id();
        $user = ['id' => $id, 'username' => $login, 'name' => $name, 'email' => '', 'phone' => '', 'goal' => 'Melhorar a forma física',
            'plan' => $plan, 'role' => $role, 'memberSince' => today()];
        $db->prepare('INSERT INTO users (id, username, password, data) VALUES (?, ?, ?, ?)')
            ->execute([$id, $login, $storedHash ?? password_hash((string) $password, PASSWORD_DEFAULT), encode($user)]);
        return $user;
    }
}
