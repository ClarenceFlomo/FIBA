<?php
require_once __DIR__ . '/../includes/config.php';

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$username = trim((string) (getenv('FIBA_ADMIN_USERNAME') ?: ($argv[1] ?? '')));
if ($username === '') {
    fwrite(STDOUT, "Admin username or email: ");
    $username = trim((string) fgets(STDIN));
}
if ($username === '' || strlen($username) > 80) {
    fwrite(STDERR, "Enter an admin username up to 80 characters.\n");
    exit(1);
}

$password = bin2hex(random_bytes(24)) . 'A7!';

try {
    $pdo = db();
    $existing = $pdo->prepare("SELECT id FROM users WHERE username = ? AND role = 'admin' LIMIT 1");
    $existing->execute([$username]);
    if ($existing->fetchColumn()) {
        fwrite(STDERR, "That administrator username already exists.\n");
        exit(1);
    }

    $statement = $pdo->prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)');
    $statement->execute([$username, password_hash($password, PASSWORD_DEFAULT), 'admin']);
    fwrite(STDOUT, "Administrator account created.\n");
    fwrite(STDOUT, "Username: {$username}\n");
    fwrite(STDOUT, "Password (save it now): {$password}\n");
} catch (Throwable $error) {
    error_log('FIBA administrator creation failed: ' . $error->getMessage());
    fwrite(STDERR, "Could not create the administrator account. Check MySQL settings and confirm the schema is imported.\n");
    exit(1);
}
