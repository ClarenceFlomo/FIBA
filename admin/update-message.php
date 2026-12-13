<?php
require_once __DIR__ . '/../includes/config.php';
require_admin();
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !verify_csrf_token($_POST['csrf_token'] ?? null)) {
    http_response_code(400);
    exit('Invalid request. Return to the enquiries page and try again.');
}
$type = (string) ($_POST['type'] ?? '');
$id = filter_var($_POST['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$status = (string) ($_POST['status'] ?? '');
$tables = [
    'admission' => ['table' => 'admissions', 'statuses' => ['new', 'reviewing', 'accepted', 'declined']],
    'contact' => ['table' => 'contact_messages', 'statuses' => ['new', 'reviewing', 'resolved']],
];
if (!$id || !isset($tables[$type]) || !in_array($status, $tables[$type]['statuses'], true)) {
    http_response_code(422);
    exit('Invalid enquiry status.');
}
$statement = db()->prepare('UPDATE ' . $tables[$type]['table'] . ' SET status = ? WHERE id = ?');
$statement->execute([$status, $id]);
header('Location: messages.php');
exit;
