<?php
/* Ligação ao MySQL (PDO) e instalação automática da base de dados no primeiro pedido. */
declare(strict_types=1);

final class Database
{
    public const SCHEMA_VERSION = '2';

    /** Contas dos donos. A palavra-passe NÃO está no código: vem de STRONGGYM_OWNER_PASSWORD, no ficheiro .env. */
    public const OWNERS = [['RodrigoAlmeida', 'Rodrigo Almeida'], ['GuilhermeSantos', 'Guilherme Santos']];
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
        if (self::installedVersion($db) !== self::expectedVersion($config)) {
            self::install($db, $config);
        }
        return $db;
    }

    /**
     * Versão da instalação: o esquema mais a data do .env. Quando o .env muda (por exemplo, nova palavra-passe
     * dos donos), a instalação corre outra vez, que é segura de repetir, e atualiza as contas dos donos.
     */
    private static function expectedVersion(array $config): string
    {
        $file = (string) ($config['env_file'] ?? '');
        $stamp = $file !== '' && is_file($file) ? (string) filemtime($file) : 'sem-env';
        return self::SCHEMA_VERSION . '|' . $stamp;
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
            if (self::installedVersion($db) === self::expectedVersion($config)) {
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
            self::ensureOwners($db, $config);
            $db->prepare("REPLACE INTO settings (k, v) VALUES ('schema_version', ?)")->execute([self::expectedVersion($config)]);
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

    /**
     * Cria as contas dos donos com a palavra-passe do .env e atualiza-as quando essa palavra-passe muda
     * (as sessões abertas fecham). Sem palavra-passe no .env, nenhuma conta de dono é criada e as que ainda
     * tenham o antigo hash do formato "web:" ficam bloqueadas: esse hash esteve público no GitHub.
     */
    public static function ensureOwners(PDO $db, array $config): void
    {
        self::put($db, 'plans', self::OWNER_PLAN['id'], self::OWNER_PLAN);
        $password = (string) ($config['owner_password'] ?? '');
        if ($password !== '' && strlen($password) < 12) {
            error_log('Strongym: STRONGGYM_OWNER_PASSWORD tem de ter pelo menos 12 caracteres; as contas dos donos não foram criadas.');
            $password = '';
        }
        $find = $db->prepare('SELECT id, password FROM users WHERE username = ?');
        $update = $db->prepare('UPDATE users SET password = ? WHERE id = ?');
        $logout = $db->prepare('DELETE FROM sessions WHERE user_id = ?');
        foreach (self::OWNERS as [$login, $name]) {
            $find->execute([$login]);
            $row = $find->fetch();
            if ($password === '') {
                if ($row && str_starts_with((string) $row['password'], 'web:')) {
                    $update->execute(['!', $row['id']]);
                    $logout->execute([$row['id']]);
                }
                continue;
            }
            if (!$row) {
                self::createUser($db, $login, $name, $password, 'admin', 'owner');
            } elseif (!password_matches($password, (string) $row['password'])) {
                $update->execute([password_hash($password, PASSWORD_DEFAULT), $row['id']]);
                $logout->execute([$row['id']]);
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
