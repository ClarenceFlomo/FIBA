<?php
function load_app_env(): void {
    $envPath = dirname(__DIR__) . DIRECTORY_SEPARATOR . '.env';
    if (!is_readable($envPath)) return;

    foreach (file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#' || !str_contains($line, '=')) continue;
        [$name, $value] = explode('=', $line, 2);
        $name = trim($name);
        $value = trim($value);
        if ($name === '' || getenv($name) !== false) continue;
        if (strlen($value) >= 2 && (($value[0] === '"' && substr($value, -1) === '"') || ($value[0] === "'" && substr($value, -1) === "'"))) {
            $value = substr($value, 1, -1);
        }
        putenv($name . '=' . $value);
        $_ENV[$name] = $value;
    }
}

load_app_env();

function app_config(string $name, string $default): string {
    $value = getenv($name);
    return $value === false ? $default : $value;
}

function db(): PDO {
    static $pdo;
    if (!$pdo) {
        $host = app_config('FIBA_DB_HOST', '127.0.0.1');
        $port = app_config('FIBA_DB_PORT', '3306');
        $database = app_config('FIBA_DB_NAME', 'fiba_school');
        $username = app_config('FIBA_DB_USER', 'root');
        $password = app_config('FIBA_DB_PASS', '');
        if ($password === 'REPLACE_WITH_YOUR_MYSQL_PASSWORD') {
            throw new RuntimeException('Replace FIBA_DB_PASS in .env with your MySQL password.');
        }
        $pdo = new PDO('mysql:host=' . $host . ';port=' . $port . ';dbname=' . $database . ';charset=utf8mb4', $username, $password, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }
    return $pdo;
}

function start_secure_session(): void {
    if (session_status() === PHP_SESSION_NONE) {
        session_set_cookie_params(['httponly' => true, 'samesite' => 'Lax', 'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off']);
        session_start();
    }
}

function csrf_token(): string {
    start_secure_session();
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function verify_csrf_token(?string $token): bool {
    start_secure_session();
    return isset($_SESSION['csrf_token']) && is_string($token) && hash_equals($_SESSION['csrf_token'], $token);
}

function is_local_request(): bool {
    return in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true);
}

function ensure_local_admin_session(): bool {
    if (!is_local_request()) return false;

    start_secure_session();
    if (($_SESSION['role'] ?? '') !== 'admin') {
        session_regenerate_id(true);
        $_SESSION['role'] = 'admin';
        $_SESSION['username'] = 'Local administrator';
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return true;
}

function require_admin(): void {
    require_role('admin');
}

function require_role(string $role): void {
    if ($role === 'admin') {
        if (!ensure_local_admin_session()) {
            http_response_code(403);
            exit('Admin access is available only from this computer.');
        }
        return;
    }

    start_secure_session();
    if (($_SESSION['role'] ?? '') !== $role) {
        $appDirectory = basename(dirname(__DIR__));
        $appBase = '/' . $appDirectory . '/';
        header('Location: ' . $appBase . ($role === 'admin' ? 'admin/login.html' : 'index.html'));
        exit;
    }
}
