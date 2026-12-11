<?php
/* Funções de apoio: erros da API, datas e validação dos dados recebidos. */
declare(strict_types=1);

date_default_timezone_set('Europe/Lisbon');

/** Erro devolvido ao site como JSON: {"error": "...", "code": "..."} com o estado HTTP indicado. */
final class ApiError extends Exception
{
    public function __construct(string $message, public readonly int $status = 400, public readonly ?string $errorCode = null)
    {
        parent::__construct($message);
    }
}

function need(bool $condition, string $message, int $status = 400, ?string $code = null): void
{
    if (!$condition) {
        throw new ApiError($message, $status, $code);
    }
}

function now_iso(): string
{
    return date('c');
}

function today(): string
{
    return date('Y-m-d');
}

function new_id(int $bytes = 10): string
{
    return bin2hex(random_bytes($bytes));
}

function encode(mixed $value): string
{
    return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
}

function decode(?string $json): mixed
{
    return $json === null ? null : json_decode($json, true, 512, JSON_THROW_ON_ERROR);
}

function text(mixed $value, string $label, int $min = 1, int $max = 500): string
{
    $value = is_string($value) ? trim($value) : null;
    $length = $value === null ? -1 : mb_strlen($value);
    need($value !== null && $length >= $min && $length <= $max, "$label: indique entre $min e $max caracteres.");
    return $value;
}

/** Um identificador ou valor curto: texto ou número. Listas, objetos e true/false são recusados. */
function scalar_text(mixed $value): string
{
    need(is_string($value) || is_int($value) || is_float($value), 'Pedido inválido.');
    return (string) $value;
}

function username(mixed $value): string
{
    $name = is_string($value) ? trim($value) : '';
    need(strlen($name) >= 3 && strlen($name) <= 30, 'Nome de utilizador: indique entre 3 e 30 caracteres.');
    need((bool) preg_match('/^[A-Za-z0-9._-]+$/', $name), 'O nome de utilizador só pode ter letras, números, pontos, hífens e underscores (sem espaços).');
    return $name;
}

function email(mixed $value): string
{
    $result = mb_strtolower(text($value, 'Email', 3, 254));
    need((bool) preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $result), 'Indique um email válido.');
    return $result;
}

function number(mixed $value, string $label, float $lower, float $upper, bool $integer = false): int|float
{
    $valid = (is_int($value) || is_float($value) || (is_string($value) && is_numeric(trim($value)))) && !is_bool($value);
    need($valid, "$label: valor inválido.");
    $result = (float) $value;
    $fmt = fn (float $n) => rtrim(rtrim(number_format($n, 2, '.', ''), '0'), '.');
    need(is_finite($result) && $result >= $lower && $result <= $upper && (!$integer || floor($result) === $result),
        "$label: indique um valor entre {$fmt($lower)} e {$fmt($upper)}.");
    return $integer ? (int) $result : $result;
}

function day(mixed $value): string
{
    $result = text($value, 'Data', 10, 10);
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $result);
    need($date !== false && $date->format('Y-m-d') === $result, 'Data inválida.');
    return $result;
}

function clock(mixed $value): string
{
    $result = text($value, 'Hora', 5, 5);
    need((bool) preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $result), 'Hora inválida.');
    return $result;
}

/** Início de uma aula, na hora de Lisboa. */
function class_start(array $item): DateTimeImmutable
{
    return new DateTimeImmutable($item['date'] . ' ' . $item['time']);
}

function classes_overlap(array $a, array $b): bool
{
    $startA = class_start($a)->getTimestamp();
    $startB = class_start($b)->getTimestamp();
    return $startA < $startB + (int) $b['duration'] * 60 && $startB < $startA + (int) $a['duration'] * 60;
}

/**
 * Palavras-passe novas usam password_hash (bcrypt).
 * As contas dos donos começam com o formato do site online (demo.js): "web:sal:hash",
 * PBKDF2-SHA256 com 100 000 iterações e o sal em texto.
 */
function password_matches(string $password, string $stored): bool
{
    if (str_starts_with($stored, 'web:')) {
        $parts = explode(':', $stored);
        if (count($parts) !== 3) {
            return false;
        }
        return hash_equals($parts[2], hash_pbkdf2('sha256', $password, $parts[1], 100000, 64));
    }
    return password_verify($password, $stored);
}
