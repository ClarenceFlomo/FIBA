<?php
require_once __DIR__ . '/includes/config.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function respond(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload);
    exit;
}

function field(string $name, int $maxLength): string {
    $value = trim((string) ($_POST[$name] ?? ''));
    if (strlen($value) > $maxLength) {
        respond(422, ['ok' => false, 'message' => 'One or more fields are too long. Please shorten your response.']);
    }
    return $value;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    start_secure_session();
    respond(200, ['ok' => true, 'csrf_token' => csrf_token()]);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: GET, POST');
    respond(405, ['ok' => false, 'message' => 'Use the form to submit your enquiry.']);
}

start_secure_session();
if (!empty($_POST['website'])) {
    respond(200, ['ok' => true, 'message' => 'Thank you. Your enquiry has been received.']);
}
if (!verify_csrf_token($_POST['csrf_token'] ?? null)) {
    respond(400, ['ok' => false, 'message' => 'Your form session expired. Reload the page and try again.']);
}
$startedAt = filter_var($_POST['form_started'] ?? null, FILTER_VALIDATE_INT);
if (!$startedAt || time() - $startedAt < 2 || time() - $startedAt > 86400) {
    respond(422, ['ok' => false, 'message' => 'Please reload the page and try submitting again.']);
}

$type = (string) ($_POST['type'] ?? '');
$name = field($type === 'admission' ? 'student' : 'name', 160);
$guardian = field('guardian', 160);
$email = field('email', 160);
$message = field('message', 5000);
$phone = field('phone', 30);
$classApplied = field('class', 80);
$dateOfBirth = field('date_of_birth', 10);
$gender = field('gender', 32);

if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respond(422, ['ok' => false, 'message' => 'Please enter a name and a valid email address.']);
}
if ($type === 'admission' && $dateOfBirth !== '') {
    $birthDate = DateTimeImmutable::createFromFormat('!Y-m-d', $dateOfBirth);
    $dateErrors = DateTimeImmutable::getLastErrors();
    if ($birthDate === false || ($dateErrors !== false && ($dateErrors['warning_count'] || $dateErrors['error_count'])) || $birthDate->format('Y-m-d') !== $dateOfBirth || $birthDate > new DateTimeImmutable('today')) {
        respond(422, ['ok' => false, 'message' => 'Please enter a valid date of birth.']);
    }
}
if ($type === 'admission' && $gender !== '' && !in_array($gender, ['female', 'male', 'other', 'prefer_not_to_say'], true)) {
    respond(422, ['ok' => false, 'message' => 'Please select a valid gender option.']);
}
function clean_header_value(string $value): string {
    return trim(str_replace(["\r", "\n"], '', $value));
}

function send_enquiry_email(string $type, string $name, string $email, string $guardian, string $phone, string $classApplied, string $message, string $dateOfBirth = '', string $gender = ''): bool {
    $recipient = clean_header_value(app_config('FIBA_MAIL_TO', 'clarenceflomo876@gmail.com'));
    if (!filter_var($recipient, FILTER_VALIDATE_EMAIL)) {
        error_log('FIBA enquiry email not configured: invalid recipient address.');
        return false;
    }

    $siteHost = preg_replace('/[^a-z0-9.-]/i', '', $_SERVER['HTTP_HOST'] ?? 'localhost');
    $senderDomain = $siteHost && $siteHost !== 'localhost' ? $siteHost : 'localhost';
    $sender = clean_header_value(app_config('FIBA_MAIL_FROM', 'noreply@' . $senderDomain));
    if (!filter_var($sender, FILTER_VALIDATE_EMAIL)) {
        $sender = 'noreply@localhost';
    }

    $subjectName = clean_header_value($name);
    $subject = ($type === 'admission' ? 'New admission enquiry from ' : 'New website message from ') . $subjectName;
    if ($type === 'admission') {
        $body = "New admission enquiry\n\n";
        $body .= "Student: {$name}\nDate of birth: " . ($dateOfBirth !== '' ? $dateOfBirth : 'Not provided') . "\nGender: " . ($gender !== '' ? $gender : 'Not provided') . "\nGuardian: {$guardian}\nClass: {$classApplied}\nEmail: {$email}\nPhone: " . ($phone !== '' ? $phone : 'Not provided') . "\nMessage: " . ($message !== '' ? $message : 'Not provided') . "\n";
    } else {
        $body = "New contact message\n\n";
        $body .= "Name: {$name}\nEmail: {$email}\nPhone: " . ($phone !== '' ? $phone : 'Not provided') . "\nMessage: {$message}\n";
    }

    $headers = [
        'From: FIBA Website <' . $sender . '>',
        'Reply-To: ' . clean_header_value($email),
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'X-Mailer: PHP/' . phpversion(),
    ];

    return @mail($recipient, $subject, $body, implode("\r\n", $headers));
}

if ($type === 'admission' && ($guardian === '' || $classApplied === '')) {
    respond(422, ['ok' => false, 'message' => 'Please provide the guardian name and class applying for.']);
}
if ($type === 'contact' && $message === '') {
    respond(422, ['ok' => false, 'message' => 'Please enter a message.']);
}
if (!in_array($type, ['contact', 'admission'], true)) {
    respond(400, ['ok' => false, 'message' => 'This form is not configured correctly.']);
}

try {
    $pdo = db();
    $ipHash = hash_hmac('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown'), app_config('FIBA_APP_KEY', app_config('FIBA_SESSION_SECRET', app_config('FIBA_DB_NAME', 'fiba_school'))));
    $pdo->beginTransaction();
    $limit = $pdo->prepare('INSERT IGNORE INTO submission_limits (ip_hash, last_submitted_at) VALUES (?, CURRENT_TIMESTAMP)');
    $limit->execute([$ipHash]);
    $newLimit = $limit->rowCount() === 1;
    $lock = $pdo->prepare('SELECT last_submitted_at FROM submission_limits WHERE ip_hash = ? FOR UPDATE');
    $lock->execute([$ipHash]);
    $lastSubmitted = strtotime((string) $lock->fetchColumn());
    if (!$newLimit && $lastSubmitted !== false && time() - $lastSubmitted < 30) {
        $pdo->rollBack();
        respond(429, ['ok' => false, 'message' => 'Please wait a little before sending another enquiry.']);
    }

    if ($type === 'admission') {
        $insert = $pdo->prepare('INSERT INTO admissions (student_name, date_of_birth, gender, guardian_name, email, phone, class_applied, message) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $insert->execute([$name, $dateOfBirth ?: null, $gender ?: null, $guardian, $email, $phone ?: null, $classApplied, $message ?: null]);
    } else {
        $insert = $pdo->prepare('INSERT INTO contact_messages (name, email, phone, message) VALUES (?, ?, ?, ?)');
        $insert->execute([$name, $email, $phone ?: null, $message]);
    }
    $updateLimit = $pdo->prepare('UPDATE submission_limits SET last_submitted_at = CURRENT_TIMESTAMP WHERE ip_hash = ?');
    $updateLimit->execute([$ipHash]);
    $pdo->commit();

    $emailSent = send_enquiry_email($type, $name, $email, $guardian, $phone, $classApplied, $message, $dateOfBirth, $gender);
    if (!$emailSent) {
        error_log('FIBA enquiry saved, but its email notification could not be sent.');
    }

    respond(200, ['ok' => true, 'email_sent' => $emailSent, 'message' => 'Thank you. Your enquiry has been received. The FIBA team will be in touch.']);
} catch (Throwable $error) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('FIBA enquiry submission failed: ' . $error->getMessage());
    $message = app_config('FIBA_DB_PASS', '') === 'REPLACE_WITH_YOUR_MYSQL_PASSWORD'
        ? 'Set FIBA_DB_PASS in .env to your MySQL password before submitting this form.'
        : 'We could not save your enquiry right now. Please try again later or contact the school directly.';
    respond(503, ['ok' => false, 'message' => $message]);
}
