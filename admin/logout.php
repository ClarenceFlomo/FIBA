<?php
require_once __DIR__ . '/../includes/config.php';
start_secure_session();
$cookie = session_get_cookie_params();
$_SESSION = [];
setcookie(session_name(), '', [
    'expires' => time() - 42000,
    'path' => $cookie['path'],
    'domain' => $cookie['domain'],
    'secure' => $cookie['secure'],
    'httponly' => $cookie['httponly'],
    'samesite' => $cookie['samesite'] ?? 'Lax',
]);
session_destroy();
header('Location: login.html');
exit;
