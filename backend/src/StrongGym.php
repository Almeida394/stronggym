<?php
/*
 * Lógica da API da Strongym: contas e sessões, dados de cada membro (state) e ações (action).
 * Responde aos mesmos pedidos que o modo online do site (frontend/demo.js):
 *   POST login, register, logout, action  ·  GET state
 */
declare(strict_types=1);

final class StrongGym
{
    private const SESSION_SECONDS = 86400;
    private const LOGIN_LIMIT_PER_USER = 8;    // tentativas falhadas por utilizador e IP, em 15 minutos
    private const LOGIN_LIMIT_PER_IP = 40;     // tentativas falhadas por IP, em 15 minutos
    private const REGISTER_LIMIT_PER_IP = 10;  // contas novas por IP, numa hora
    private const FOOD_SCANS_PER_HOUR = 30;    // fotografias analisadas pela IA, por membro
    private const ASSISTANT_MESSAGES_PER_HOUR = 30; // mensagens ao assistente de treino e nutrição, por membro
    // Hash bcrypt de um valor aleatório: faz o login de um utilizador inexistente demorar o mesmo tempo.
    private const DUMMY_HASH = '$2y$10$DbZ6wfyqvezonwW.BbhNa.U3IbsxLC3pE14pvedZ.7EpJgORu5Zti';
    private const STARTER_WORKOUT = ['id' => 'starter', 'title' => 'Treino de adaptação', 'subtitle' => 'Plano inicial · corpo inteiro', 'trainer' => 'Equipa Strongym',
        'exercises' => [['name' => 'Agachamento', 'sets' => 3, 'reps' => '12', 'rest' => '60 s'], ['name' => 'Remada', 'sets' => 3, 'reps' => '12', 'rest' => '60 s'], ['name' => 'Prancha', 'sets' => 3, 'reps' => '30 s', 'rest' => '45 s']]];
    private const LEAD_STAGES = ['Novo', 'Contactado', 'Visita marcada', 'Convertido', 'Perdido'];

    public function __construct(private PDO $db, private array $config, private string $cookiePath = '/')
    {
    }

    /**
     * Trata um pedido e devolve [estado HTTP, corpo, cabeçalho Set-Cookie ou null].
     * As alterações correm numa transação e uma de cada vez (GET_LOCK), para a lotação das aulas
     * e do ginásio nunca ser ultrapassada por dois pedidos ao mesmo tempo.
     */
    public function handle(string $method, string $route, array $data, ?string $token, string $csrf, string $client): array
    {
        $write = $method !== 'GET';
        $locked = false;
        try {
            if ($write) {
                $locked = (int) $this->db->query("SELECT GET_LOCK('stronggym_write', 15)")->fetchColumn() === 1;
                need($locked, 'O servidor está ocupado. Tenta novamente.', 503);
            }
            $this->db->beginTransaction();
            $result = $this->route($method, $route, $data, $token, $csrf, $client);
            $this->db->commit();
            return $result;
        } catch (ApiError $error) {
            $this->rollBack();
            $body = ['error' => $error->getMessage()];
            if ($error->errorCode !== null) {
                $body['code'] = $error->errorCode;
            }
            return [$error->status, $body, null];
        } catch (PDOException $error) {
            $this->rollBack();
            if ((int) ($error->errorInfo[1] ?? 0) === 1062) { // chave duplicada
                return [409, ['error' => 'Este registo já existe ou foi alterado. Atualiza a página.'], null];
            }
            throw $error;
        } finally {
            if ($locked) {
                $this->db->query("SELECT RELEASE_LOCK('stronggym_write')")->fetchColumn();
            }
        }
    }

    /**
     * Leitor de comida: POST food-scan {image, lang, hint}. Fica fora de handle() porque a resposta da IA
     * demora alguns segundos e não deve prender o GET_LOCK nem uma transação da base de dados.
     */
    public function foodScan(array $data, ?string $token, string $csrf): array
    {
        [$user, $sessionCsrf] = $this->session($token);
        need($csrf !== '' && hash_equals($sessionCsrf, $csrf), 'Pedido de segurança inválido. Atualiza a página.', 403);
        $key = 'food:' . $user['id'];
        need($this->attempts($key, 3600) < self::FOOD_SCANS_PER_HOUR, 'Atingiste o limite de fotografias analisadas nesta hora. Tenta mais tarde ou escreve os ingredientes.', 429);
        $this->addAttempt($key);
        return [200, FoodScanner::scan($this->config, $data), null];
    }

    /**
     * Assistente de treino e nutrição: POST assistant {messages, context, lang}. Fora de handle() pelo mesmo motivo do
     * leitor de comida: a resposta da IA demora e não deve prender o GET_LOCK nem uma transação.
     */
    public function assistant(array $data, ?string $token, string $csrf): array
    {
        [$user, $sessionCsrf] = $this->session($token);
        need($csrf !== '' && hash_equals($sessionCsrf, $csrf), 'Pedido de segurança inválido. Atualiza a página.', 403);
        need(Assistant::enabled($this->config), 'O assistente não está configurado neste servidor.', 503, 'assistant_off');
        $key = 'assistant:' . $user['id'];
        need($this->attempts($key, 3600) < self::ASSISTANT_MESSAGES_PER_HOUR, 'Atingiste o limite de mensagens ao assistente nesta hora. Tenta mais tarde.', 429);
        $this->addAttempt($key);
        return [200, Assistant::chat($this->config, $data), null];
    }

    private function rollBack(): void
    {
        if ($this->db->inTransaction()) {
            $this->db->rollBack();
        }
    }

    private function route(string $method, string $route, array $data, ?string $token, string $csrf, string $client): array
    {
        if ($method === 'POST' && ($route === 'login' || $route === 'register')) {
            return $this->authenticate($route, $data, $client);
        }
        [$user, $sessionCsrf, $tokenHash] = $this->session($token);
        if ($method === 'GET' && $route === 'state') {
            $result = $this->state($user);
            $result['csrf'] = $sessionCsrf;
            $result['foodAi'] = FoodScanner::enabled($this->config);
            $result['assistantAi'] = Assistant::enabled($this->config);
            return [200, $result, null];
        }
        need($method === 'POST', 'Endpoint não encontrado.', 404);
        need($csrf !== '' && hash_equals($sessionCsrf, $csrf), 'Pedido de segurança inválido. Atualiza a página.', 403);
        if ($route === 'logout') {
            $this->db->prepare('DELETE FROM sessions WHERE token_hash = ?')->execute([$tokenHash]);
            return [200, ['ok' => true], $this->cookie('', 0)];
        }
        need($route === 'action', 'Endpoint não encontrado.', 404);
        $message = $this->action($user, $data);
        return [200, ['ok' => true, 'message' => $message ?? 'Guardado com sucesso.'], null];
    }

    // ---------- Contas e sessões ----------

    private function cookie(string $value, int $maxAge): string
    {
        $cookie = "stronggym_session=$value; Path={$this->cookiePath}; Max-Age=$maxAge; HttpOnly; SameSite=Lax";
        return empty($this->config['secure_cookie']) ? $cookie : $cookie . '; Secure';
    }

    private function session(?string $token): array
    {
        need(is_string($token) && $token !== '', 'Inicia sessão para continuar.', 401);
        $query = $this->db->prepare('SELECT s.token_hash, s.csrf, u.data FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires > ?');
        $query->execute([hash('sha256', $token), time()]);
        $row = $query->fetch();
        need($row !== false, 'Sessão expirada. Inicia sessão novamente.', 401);
        return [decode($row['data']), $row['csrf'], $row['token_hash']];
    }

    private function startSession(array $user): array
    {
        $token = bin2hex(random_bytes(32));
        $csrf = bin2hex(random_bytes(32));
        $this->db->prepare('DELETE FROM sessions WHERE expires < ?')->execute([time()]);
        $this->db->prepare('INSERT INTO sessions (token_hash, user_id, csrf, expires) VALUES (?, ?, ?, ?)')
            ->execute([hash('sha256', $token), $user['id'], $csrf, time() + self::SESSION_SECONDS]);
        return [200, ['user' => $user, 'csrf' => $csrf], $this->cookie($token, self::SESSION_SECONDS)];
    }

    private function attempts(string $key, int $seconds): int
    {
        $query = $this->db->prepare('SELECT COUNT(*) FROM attempts WHERE k = ? AND at > ?');
        $query->execute([$key, microtime(true) - $seconds]);
        return (int) $query->fetchColumn();
    }

    private function addAttempt(string $key): void
    {
        $this->db->prepare('INSERT INTO attempts (k, at) VALUES (?, ?)')->execute([$key, microtime(true)]);
    }

    private static function password(mixed $value, int $min, int $max): string
    {
        // A palavra-passe não é alterada (sem trim): conta exatamente como foi escrita.
        $length = is_string($value) ? mb_strlen($value) : -1;
        need($length >= $min && $length <= $max, "Palavra-passe: indique entre $min e $max caracteres.");
        return $value;
    }

    private function authenticate(string $route, array $data, string $client): array
    {
        $this->db->prepare('DELETE FROM attempts WHERE at < ?')->execute([microtime(true) - 3600]);
        if ($route === 'register') {
            $login = username($data['username'] ?? null);
            $password = self::password($data['password'] ?? null, 5, 200);
            need($this->attempts("register|$client", 3600) < self::REGISTER_LIMIT_PER_IP,
                'Foram criadas demasiadas contas a partir deste dispositivo. Tenta novamente mais tarde.', 429);
            $exists = $this->db->prepare('SELECT 1 FROM users WHERE username = ?');
            $exists->execute([$login]);
            need(!$exists->fetchColumn(), 'Já existe uma conta com este nome de utilizador. Escolhe outro.', 409);
            $this->addAttempt("register|$client");
            return $this->startSession(Database::createUser($this->db, $login, $login, $password));
        }
        $login = text($data['username'] ?? null, 'Nome de utilizador', 1, 254);
        $password = self::password($data['password'] ?? null, 1, 256);
        $userKey = "login|$client|" . mb_strtolower($login);
        $ipKey = "loginip|$client";
        need($this->attempts($userKey, 900) < self::LOGIN_LIMIT_PER_USER && $this->attempts($ipKey, 900) < self::LOGIN_LIMIT_PER_IP,
            'Demasiadas tentativas. Tenta novamente dentro de 15 minutos.', 429);
        $query = $this->db->prepare('SELECT id, password, data FROM users WHERE username = ?');
        $query->execute([$login]);
        $row = $query->fetch();
        $valid = password_matches($password, $row ? $row['password'] : self::DUMMY_HASH);
        if (!$row || !$valid) {
            // As tentativas falhadas ficam gravadas mesmo com o pedido a dar erro.
            $this->addAttempt($userKey);
            $this->addAttempt($ipKey);
            $this->db->commit();
            $this->db->beginTransaction();
            need((bool) $row, "O utilizador \"$login\" não existe. Para entrares, tens primeiro de te registar com um nome de utilizador e uma palavra-passe.", 404, 'user_not_found');
            throw new ApiError('Palavra-passe incorreta.', 401, 'wrong_password');
        }
        $this->db->prepare('DELETE FROM attempts WHERE k = ?')->execute([$userKey]);
        if (str_starts_with($row['password'], 'web:') || password_needs_rehash($row['password'], PASSWORD_DEFAULT)) {
            // Passa a palavra-passe para o formato atual do PHP (bcrypt).
            $this->db->prepare('UPDATE users SET password = ? WHERE id = ?')->execute([password_hash($password, PASSWORD_DEFAULT), $row['id']]);
        }
        return $this->startSession(decode($row['data']));
    }

    // ---------- Leitura de dados ----------

    private function records(string $kind, bool $newestFirst = false): array
    {
        $query = $this->db->prepare('SELECT data FROM records WHERE kind = ? ORDER BY seq ' . ($newestFirst ? 'DESC' : 'ASC'));
        $query->execute([$kind]);
        return array_map(fn ($row) => decode($row['data']), $query->fetchAll());
    }

    private function record(string $kind, mixed $id): array
    {
        $query = $this->db->prepare('SELECT data FROM records WHERE kind = ? AND id = ?');
        $query->execute([$kind, scalar_text($id)]);
        $data = $query->fetchColumn();
        need($data !== false, 'Registo não encontrado.', 404);
        return decode($data);
    }

    private function column(string $sql, array $params = []): array
    {
        $query = $this->db->prepare($sql);
        $query->execute($params);
        return $query->fetchAll(PDO::FETCH_COLUMN);
    }

    private function value(string $sql, array $params = []): mixed
    {
        $query = $this->db->prepare($sql);
        $query->execute($params);
        return $query->fetchColumn();
    }

    private function capacity(): int
    {
        return (int) ($this->value("SELECT v FROM settings WHERE k = 'capacity'") ?: 80);
    }

    private static function isWorkoutUnit(array $challenge): bool
    {
        return in_array($challenge['unit'] ?? '', ['treinos', 'workouts'], true);
    }

    /** Tudo o que o site precisa de mostrar ao membro (e, se for administrador, o painel de gestão). */
    private function state(array $user): array
    {
        $uid = $user['id'];
        $today = today();
        $booked = [];
        foreach ($this->db->query('SELECT class_id, COUNT(*) AS n FROM bookings GROUP BY class_id') as $row) {
            $booked[$row['class_id']] = (int) $row['n'];
        }
        $classes = array_map(fn ($c) => $c + ['booked' => $booked[(string) $c['id']] ?? 0], $this->records('classes'));
        $query = $this->db->prepare('SELECT id, entered, exited FROM visits WHERE user_id = ? ORDER BY entered DESC');
        $query->execute([$uid]);
        $visits = array_map(fn ($v) => ['id' => $v['id'], 'date' => substr($v['entered'], 0, 10), 'entered' => $v['entered'], 'exited' => $v['exited']], $query->fetchAll());
        $completed = $this->column('SELECT day FROM completions WHERE user_id = ? ORDER BY day', [$uid]);
        $saved = $this->value('SELECT data FROM workouts WHERE user_id = ?', [$uid]);
        $workout = $saved !== false ? decode($saved) : self::STARTER_WORKOUT;
        $workout['completedDates'] = $completed;

        $visitDays = array_values(array_unique(array_column($visits, 'date')));
        $active = array_flip(array_merge($visitDays, $completed));
        $monday = date('Y-m-d', strtotime('monday this week', strtotime($today)));
        $weekly = count(array_filter($visitDays, fn ($d) => $d >= $monday && $d <= $today));
        $cursor = new DateTimeImmutable($today);
        if (!isset($active[$cursor->format('Y-m-d')])) {
            $cursor = $cursor->modify('-1 day');
        }
        $streak = 0;
        while (isset($active[$cursor->format('Y-m-d')])) {
            $streak++;
            $cursor = $cursor->modify('-1 day');
        }
        $points = count($visitDays) * 25 + count($completed) * 50
            + (int) $this->value('SELECT COALESCE(SUM(points), 0) FROM challenge_rewards WHERE user_id = ?', [$uid]);

        $month = substr($today, 0, 7);
        $joined = array_flip($this->column('SELECT challenge_id FROM challenge_joins WHERE user_id = ?', [$uid]));
        $challenges = array_map(function ($c) use ($joined, $completed, $visitDays, $month) {
            $days = self::isWorkoutUnit($c) ? $completed : $visitDays;
            return $c + ['joined' => isset($joined[(string) $c['id']]), 'current' => count(array_filter($days, fn ($d) => substr($d, 0, 7) === $month))];
        }, $this->records('challenges'));
        $reads = array_flip($this->column('SELECT notice_id FROM notice_reads WHERE user_id = ?', [$uid]));
        $notices = array_map(fn ($n) => $n + ['read' => isset($reads[(string) $n['id']])], $this->records('notices', true));

        $result = [
            'user' => $user,
            'plans' => $this->records('plans'),
            'classes' => $classes,
            'bookings' => $this->column('SELECT class_id FROM bookings WHERE user_id = ?', [$uid]),
            'visits' => $visits,
            'workout' => $workout,
            'progress' => array_map('decode', $this->column('SELECT data FROM progress WHERE user_id = ? ORDER BY day', [$uid])),
            'products' => [],
            'orders' => [],
            'challenges' => $challenges,
            'notices' => $notices,
            'tickets' => array_map('decode', $this->column('SELECT data FROM tickets WHERE user_id = ? ORDER BY seq DESC', [$uid])),
            'occupancy' => ['current' => (int) $this->value('SELECT COUNT(*) FROM visits WHERE exited IS NULL'), 'capacity' => $this->capacity()],
            'stats' => ['weeklyVisits' => $weekly, 'weeklyGoal' => 4, 'points' => $points, 'streak' => $streak],
        ];
        if (($user['role'] ?? '') === 'admin') {
            $members = array_map('decode', $this->column('SELECT data FROM users ORDER BY seq'));
            $names = array_column($members, 'name', 'id');
            $tickets = [];
            foreach ($this->db->query('SELECT user_id, data FROM tickets ORDER BY seq DESC') as $row) {
                $tickets[] = decode($row['data']) + ['memberId' => $row['user_id'], 'memberName' => $names[$row['user_id']] ?? 'Membro'];
            }
            $allVisits = [];
            foreach ($this->db->query('SELECT id, user_id, entered, exited FROM visits ORDER BY entered DESC LIMIT 500') as $v) {
                $allVisits[] = ['id' => $v['id'], 'memberId' => $v['user_id'], 'name' => $names[$v['user_id']] ?? 'Membro',
                    'date' => substr($v['entered'], 0, 10), 'entered' => $v['entered'], 'exited' => $v['exited']];
            }
            $result['admin'] = ['members' => $members, 'leads' => $this->records('leads', true), 'staff' => $this->records('staff'),
                'shifts' => $this->records('shifts'), 'tickets' => $tickets, 'visits' => $allVisits, 'revenue' => []];
        }
        return $result;
    }

    /** Regista uma vez por mês o prémio de cada desafio em que o membro participa e que já cumpriu. */
    private function awardChallenges(string $uid): void
    {
        $month = substr(today(), 0, 7);
        $visits = (int) $this->value('SELECT COUNT(DISTINCT SUBSTRING(entered, 1, 10)) FROM visits WHERE user_id = ? AND SUBSTRING(entered, 1, 7) = ?', [$uid, $month]);
        $workouts = (int) $this->value('SELECT COUNT(*) FROM completions WHERE user_id = ? AND SUBSTRING(day, 1, 7) = ?', [$uid, $month]);
        $joined = array_flip($this->column('SELECT challenge_id FROM challenge_joins WHERE user_id = ?', [$uid]));
        $insert = $this->db->prepare('INSERT IGNORE INTO challenge_rewards (user_id, challenge_id, month, points) VALUES (?, ?, ?, ?)');
        foreach ($this->records('challenges') as $challenge) {
            $current = self::isWorkoutUnit($challenge) ? $workouts : $visits;
            if (isset($joined[(string) $challenge['id']]) && $current >= (int) $challenge['target']) {
                $insert->execute([$uid, (string) $challenge['id'], $month, (int) $challenge['points']]);
            }
        }
    }

    // ---------- Ações ----------

    private function saveUser(array $user): void
    {
        $this->db->prepare('UPDATE users SET data = ? WHERE id = ?')->execute([encode($user), $user['id']]);
    }

    private function action(array $user, array $data): ?string
    {
        $action = text($data['action'] ?? null, 'Ação', 1, 80);
        $uid = $user['id'];
        if (str_starts_with($action, 'admin.')) {
            need(($user['role'] ?? '') === 'admin', 'Esta ação requer acesso de administração.', 403);
        }
        $id = scalar_text($data['id'] ?? '');

        switch ($action) {
            case 'account.update':
                $user['name'] = text($data['name'] ?? null, 'Nome', 2, 100);
                $user['phone'] = text($data['phone'] ?? '', 'Telefone', 0, 30);
                $user['goal'] = text($data['goal'] ?? '', 'Objetivo', 0, 300);
                $this->saveUser($user);
                return 'Alteração guardada.';

            case 'subscription.change':
                $plan = $this->record('plans', $data['plan'] ?? '');
                need(empty($plan['hidden']) || ($user['role'] ?? '') === 'admin', 'Este plano não está disponível.', 403);
                $user['plan'] = $plan['id'];
                $this->saveUser($user);
                return 'Plano atualizado. Não foi efetuada qualquer cobrança.';

            case 'class.book':
            case 'class.cancel':
                $item = $this->record('classes', $id);
                need(class_start($item) > new DateTimeImmutable(), 'Esta aula já começou.', 409);
                if ($action === 'class.cancel') {
                    $this->db->prepare('DELETE FROM bookings WHERE user_id = ? AND class_id = ?')->execute([$uid, $id]);
                    return 'Reserva cancelada.';
                }
                need(!$this->value('SELECT 1 FROM bookings WHERE user_id = ? AND class_id = ?', [$uid, $id]), 'Já tens uma reserva nesta aula.', 409);
                need((int) $this->value('SELECT COUNT(*) FROM bookings WHERE class_id = ?', [$id]) < (int) $item['capacity'], 'Esta aula está esgotada.', 409);
                foreach ($this->column('SELECT class_id FROM bookings WHERE user_id = ?', [$uid]) as $otherId) {
                    $other = $this->value("SELECT data FROM records WHERE kind = 'classes' AND id = ?", [$otherId]);
                    need($other === false || !classes_overlap($item, decode($other)), 'Já tens uma aula reservada neste horário.', 409);
                }
                $this->db->prepare('INSERT INTO bookings (user_id, class_id) VALUES (?, ?)')->execute([$uid, $id]);
                return 'Lugar reservado. Bom treino!';

            case 'checkin.toggle':
                $activeVisit = $this->value('SELECT id FROM visits WHERE user_id = ? AND exited IS NULL', [$uid]);
                if ($activeVisit !== false) {
                    $this->db->prepare('UPDATE visits SET exited = ? WHERE id = ?')->execute([now_iso(), $activeVisit]);
                    return 'Check-out registado. Até ao próximo treino!';
                }
                need((int) $this->value('SELECT COUNT(*) FROM visits WHERE exited IS NULL') < $this->capacity(), 'Lotação máxima atingida. Aguarda uma vaga.', 409);
                $this->db->prepare('INSERT INTO visits (id, user_id, entered) VALUES (?, ?, ?)')->execute([new_id(), $uid, now_iso()]);
                $this->awardChallenges($uid);
                return 'Check-in registado. Bem-vindo à Strongym!';

            case 'workout.complete':
                need(!$this->value('SELECT 1 FROM completions WHERE user_id = ? AND day = ?', [$uid, today()]), 'O treino de hoje já foi concluído.', 409);
                $this->db->prepare('INSERT INTO completions (user_id, day) VALUES (?, ?)')->execute([$uid, today()]);
                $this->awardChallenges($uid);
                return 'Treino concluído. Ganhaste 50 pontos!';

            case 'progress.add':
                $measured = day($data['date'] ?? today());
                need($measured <= today(), 'A data não pode ser futura.');
                $entry = ['id' => new_id(), 'date' => $measured, 'weight' => number($data['weight'] ?? null, 'Peso', 20, 400),
                    'bodyFat' => number($data['bodyFat'] ?? null, 'Gordura corporal', 1, 70), 'waist' => number($data['waist'] ?? null, 'Cintura', 30, 250)];
                $existing = $this->value('SELECT id FROM progress WHERE user_id = ? AND day = ?', [$uid, $measured]);
                if ($existing !== false) {
                    $entry['id'] = $existing;
                    $this->db->prepare('UPDATE progress SET data = ? WHERE id = ?')->execute([encode($entry), $existing]);
                } else {
                    $this->db->prepare('INSERT INTO progress (id, user_id, day, data) VALUES (?, ?, ?, ?)')->execute([$entry['id'], $uid, $measured, encode($entry)]);
                }
                return null;

            case 'challenge.join':
                $this->record('challenges', $id);
                $this->db->prepare('INSERT IGNORE INTO challenge_joins (user_id, challenge_id) VALUES (?, ?)')->execute([$uid, $id]);
                $this->awardChallenges($uid);
                return 'Estás no desafio. Vamos a isso!';

            case 'notifications.read':
                $insert = $this->db->prepare('INSERT IGNORE INTO notice_reads (user_id, notice_id) VALUES (?, ?)');
                foreach ($this->records('notices') as $notice) {
                    $insert->execute([$uid, (string) $notice['id']]);
                }
                return null;

            case 'ticket.create':
                $ticket = ['id' => 'SUP-' . strtoupper(new_id(4)), 'subject' => text($data['subject'] ?? null, 'Assunto', 3, 120),
                    'message' => text($data['message'] ?? null, 'Mensagem', 5, 3000), 'status' => 'Aberto', 'date' => now_iso(), 'reply' => ''];
                $this->db->prepare('INSERT INTO tickets (id, user_id, data) VALUES (?, ?, ?)')->execute([$ticket['id'], $uid, encode($ticket)]);
                return 'Pedido enviado. A equipa irá responder aqui.';

            case 'admin.lead.add':
                $lead = ['id' => new_id(8), 'name' => text($data['name'] ?? null, 'Nome', 2, 100), 'email' => email($data['email'] ?? null),
                    'interest' => text($data['interest'] ?? null, 'Interesse', 2, 150), 'stage' => 'Novo', 'date' => today()];
                Database::put($this->db, 'leads', $lead['id'], $lead);
                return null;

            case 'admin.lead.update':
                $lead = $this->record('leads', $id);
                $stage = text($data['stage'] ?? null, 'Estado', 1, 50);
                need(in_array($stage, self::LEAD_STAGES, true), 'Estado de lead inválido.');
                $lead['stage'] = $stage;
                Database::put($this->db, 'leads', $id, $lead);
                return null;

            case 'admin.staff.add':
                $staff = ['id' => new_id(8), 'name' => text($data['name'] ?? null, 'Nome', 2, 100), 'email' => email($data['email'] ?? null),
                    'role' => text($data['role'] ?? null, 'Função', 2, 80)];
                Database::put($this->db, 'staff', $staff['id'], $staff);
                return null;

            case 'admin.shift.add':
                $staffId = text($data['staffId'] ?? null, 'Funcionário', 1, 100);
                $this->record('staff', $staffId);
                $shift = ['id' => new_id(8), 'staffId' => $staffId, 'date' => day($data['date'] ?? null),
                    'start' => clock($data['start'] ?? null), 'end' => clock($data['end'] ?? null)];
                need($shift['start'] < $shift['end'], 'A hora de fim deve ser posterior à hora de início.');
                foreach ($this->records('shifts') as $other) {
                    need(!($other['staffId'] === $staffId && $other['date'] === $shift['date'] && $shift['start'] < $other['end'] && $other['start'] < $shift['end']),
                        'Este funcionário já tem um turno neste horário.', 409);
                }
                Database::put($this->db, 'shifts', $shift['id'], $shift);
                return null;

            case 'admin.notice.add':
                $notice = ['id' => new_id(8), 'title' => text($data['title'] ?? null, 'Título', 3, 120), 'body' => text($data['body'] ?? null, 'Aviso', 3, 2000), 'date' => now_iso()];
                Database::put($this->db, 'notices', $notice['id'], $notice);
                return null;

            case 'admin.ticket.reply':
                $saved = $this->value('SELECT data FROM tickets WHERE id = ?', [$id]);
                need($saved !== false, 'Pedido não encontrado.', 404);
                $ticket = decode($saved);
                $ticket['reply'] = text($data['reply'] ?? null, 'Resposta', 3, 3000);
                $ticket['status'] = 'Respondido';
                $this->db->prepare('UPDATE tickets SET data = ? WHERE id = ?')->execute([encode($ticket), $id]);
                return null;

            case 'admin.plan.assign':
                $memberId = text($data['memberId'] ?? null, 'Membro', 1, 100);
                need((bool) $this->value('SELECT 1 FROM users WHERE id = ?', [$memberId]), 'Membro não encontrado.', 404);
                $exercises = $data['exercises'] ?? null;
                need(is_array($exercises) && array_is_list($exercises) && count($exercises) >= 1 && count($exercises) <= 30, 'Adiciona entre 1 e 30 exercícios.');
                $valid = [];
                foreach ($exercises as $exercise) {
                    need(is_array($exercise), 'Exercício inválido.');
                    $valid[] = ['name' => text($exercise['name'] ?? null, 'Exercício', 2, 120), 'sets' => number($exercise['sets'] ?? null, 'Séries', 1, 20, true),
                        'reps' => text(scalar_text($exercise['reps'] ?? ''), 'Repetições', 1, 50), 'rest' => text(scalar_text($exercise['rest'] ?? ''), 'Descanso', 1, 50)];
                }
                $plan = ['id' => new_id(8), 'title' => text($data['title'] ?? null, 'Título', 3, 120), 'subtitle' => text($data['subtitle'] ?? '', 'Descrição', 0, 300),
                    'trainer' => $user['name'], 'exercises' => $valid];
                $this->db->prepare('INSERT INTO workouts (user_id, data) VALUES (?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)')->execute([$memberId, encode($plan)]);
                return null;

            case 'admin.class.add':
                $class = ['id' => new_id(8), 'title' => text($data['title'] ?? null, 'Título', 2, 100), 'category' => text($data['category'] ?? null, 'Categoria', 2, 50),
                    'trainer' => text($data['trainer'] ?? null, 'Instrutor', 2, 100), 'date' => day($data['date'] ?? null), 'time' => clock($data['time'] ?? null),
                    'duration' => number($data['duration'] ?? null, 'Duração', 10, 240, true), 'capacity' => number($data['capacity'] ?? null, 'Lotação', 1, 200, true),
                    'room' => text($data['room'] ?? null, 'Sala', 1, 80)];
                need(class_start($class) > new DateTimeImmutable(), 'Não é possível criar uma aula no passado.');
                foreach ($this->records('classes') as $other) {
                    $sameRoom = mb_strtolower($other['room']) === mb_strtolower($class['room']);
                    $sameTrainer = mb_strtolower($other['trainer']) === mb_strtolower($class['trainer']);
                    need(!(($sameRoom || $sameTrainer) && classes_overlap($class, $other)), 'A sala ou o instrutor já tem uma aula neste horário.', 409);
                }
                Database::put($this->db, 'classes', $class['id'], $class);
                return null;

            case 'admin.access.exit':
                $update = $this->db->prepare('UPDATE visits SET exited = ? WHERE id = ? AND exited IS NULL');
                $update->execute([now_iso(), $id]);
                need($update->rowCount() > 0, 'Entrada ativa não encontrada.', 404);
                return null;
        }
        throw new ApiError('Ação não encontrada.', 404);
    }
}
