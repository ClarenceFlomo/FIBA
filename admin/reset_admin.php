<?php
require_once __DIR__ . '/../includes/config.php';

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$username = trim((string) ($argv[1] ?? ''));
if ($username === '') {
    fwrite(STDOUT, "Admin username or email to reset: ");
    $username = trim((string) fgets(STDIN));
}
if ($username === '' || strlen($username) > 80) {
    fwrite(STDERR, "Enter an admin username up to 80 characters.\n");
    exit(1);
}

try {
    $pdo = db();
    $lookup = $pdo->prepare("SELECT id FROM users WHERE username = ? AND role = 'admin' LIMIT 1");
    $lookup->execute([$username]);
    $adminId = $lookup->fetchColumn();
    if (!$adminId) {
        fwrite(STDERR, "No administrator account was found with that username.\n");
        exit(1);
    }

    $password = bin2hex(random_bytes(24)) . 'A7!';
    $update = $pdo->prepare("UPDATE users SET password_hash = ? WHERE id = ? AND role = 'admin'");
    $update->execute([password_hash($password, PASSWORD_DEFAULT), $adminId]);
    fwrite(STDOUT, "Administrator password reset.\n");
    fwrite(STDOUT, "Username: {$username}\n");
    fwrite(STDOUT, "New password (save it now): {$password}\n");
} catch (Throwable $error) {
    error_log('FIBA administrator password reset failed: ' . $error->getMessage());
    fwrite(STDERR, "Could not reset the administrator password. Check MySQL settings and try again.\n");
    exit(1);
}
