<?php
require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/admission_import.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function admin_api_json(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

if (!ensure_local_admin_session()) {
    admin_api_json(403, ['ok' => false, 'message' => 'Admin access is available only from this computer.']);
}

function admin_api_body(): array {
    $contentType = strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? ''));
    if (str_contains($contentType, 'application/json')) {
        $body = json_decode((string) file_get_contents('php://input'), true);
        return is_array($body) ? $body : [];
    }
    return $_POST;
}

function admin_api_method(string $method): void {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== $method) {
        header('Allow: ' . $method);
        admin_api_json(405, ['ok' => false, 'message' => 'This request method is not allowed.']);
    }
}

function admin_api_csrf(array $body = []): void {
    $token = (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? $body['csrf_token'] ?? '');
    if (!verify_csrf_token($token)) {
        admin_api_json(403, ['ok' => false, 'message' => 'The security token expired. Refresh the page and try again.']);
    }
}

function admin_api_require_admin(): void {
    start_secure_session();
    if (($_SESSION['role'] ?? '') !== 'admin') {
        admin_api_json(401, ['ok' => false, 'message' => 'Please sign in again.']);
    }
}

function admin_api_field(array $source, string $key, int $maxLength, bool $required = false): string {
    $value = $source[$key] ?? '';
    if (!is_string($value) && !is_numeric($value)) {
        admin_api_json(422, ['ok' => false, 'message' => 'One or more fields are invalid.']);
    }
    $value = trim((string) $value);
    $length = function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
    if (($required && $value === '') || $length > $maxLength) {
        admin_api_json(422, ['ok' => false, 'message' => $required ? 'Complete all required fields.' : 'One or more fields are too long.']);
    }
    return $value;
}

function admin_api_id($value): int {
    $id = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($id === false) {
        admin_api_json(422, ['ok' => false, 'message' => 'Invalid content item.']);
    }
    return (int) $id;
}

function admin_api_upload(string $field, string $folder): ?string {
    if (!isset($_FILES[$field]) || $_FILES[$field]['error'] === UPLOAD_ERR_NO_FILE) return null;
    $file = $_FILES[$field];
    if ($file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
        admin_api_json(400, ['ok' => false, 'message' => 'The image upload failed. Try again.']);
    }
    if ($file['size'] > 5 * 1024 * 1024) {
        admin_api_json(400, ['ok' => false, 'message' => 'Images must be 5 MB or smaller.']);
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
    $extensions = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    if (!isset($extensions[$mime]) || @getimagesize($file['tmp_name']) === false) {
        admin_api_json(400, ['ok' => false, 'message' => 'Upload a valid JPG, PNG, or WebP image.']);
    }

    $directory = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'images' . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . $folder;
    if (!is_dir($directory) && !mkdir($directory, 0755, true) && !is_dir($directory)) {
        admin_api_json(500, ['ok' => false, 'message' => 'The image upload folder could not be created.']);
    }
    $filename = bin2hex(random_bytes(16)) . '.' . $extensions[$mime];
    if (!move_uploaded_file($file['tmp_name'], $directory . DIRECTORY_SEPARATOR . $filename)) {
        admin_api_json(500, ['ok' => false, 'message' => 'The image could not be saved. Check folder permissions.']);
    }
    return 'images/uploads/' . $folder . '/' . $filename;
}

function admin_api_remove_upload(?string $relativePath): void {
    if (!$relativePath || !preg_match('~^images/uploads/(staff|news|gallery)/[a-f0-9]{32}\.(jpg|png|webp)$~', $relativePath)) return;
    $path = dirname(__DIR__) . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $relativePath);
    if (is_file($path) && !unlink($path)) {
        throw new RuntimeException('An old upload could not be removed.');
    }
}

function admin_api_save_content(PDO $pdo, string $type, array $body): array {
    $tables = [
        'staff' => ['table' => 'teachers', 'image' => 'photo', 'folder' => 'staff'],
        'news' => ['table' => 'news', 'image' => 'cover_image', 'folder' => 'news'],
        'gallery' => ['table' => 'gallery', 'image' => 'image_path', 'folder' => 'gallery'],
    ];
    if (!isset($tables[$type])) {
        admin_api_json(400, ['ok' => false, 'message' => 'Unknown content type.']);
    }
    $id = isset($body['id']) && $body['id'] !== '' ? admin_api_id($body['id']) : 0;
    $config = $tables[$type];
    $newImage = null;
    $oldImage = null;

    if ($type === 'staff') {
        $first = admin_api_field($body, 'first_name', 80, true);
        $last = admin_api_field($body, 'last_name', 80, true);
        $position = admin_api_field($body, 'position', 120, true);
        $qualification = admin_api_field($body, 'qualification', 160);
    } elseif ($type === 'news') {
        $title = admin_api_field($body, 'title', 200, true);
        $story = admin_api_field($body, 'body', 20000, true);
        $status = ($body['status'] ?? '') === 'published' ? 'published' : 'draft';
    } else {
        $title = admin_api_field($body, 'title', 160, true);
        $category = admin_api_field($body, 'category', 80);
    }

    if ($id) {
        $select = $pdo->prepare('SELECT ' . $config['image'] . ' FROM ' . $config['table'] . ' WHERE id = ? LIMIT 1');
        $select->execute([$id]);
        $oldImage = $select->fetchColumn();
        if ($oldImage === false) {
            admin_api_json(404, ['ok' => false, 'message' => 'Content item not found.']);
        }
    }

    $newImage = admin_api_upload('image', $config['folder']);
    if ($type === 'gallery' && !$id && !$newImage) {
        admin_api_json(422, ['ok' => false, 'message' => 'Choose an image.']);
    }

    try {
        if ($type === 'staff') {
            if ($id) {
                $statement = $pdo->prepare('UPDATE teachers SET first_name = ?, last_name = ?, position = ?, qualification = ?, photo = ? WHERE id = ?');
                $statement->execute([$first, $last, $position, $qualification ?: null, $newImage ?: $oldImage, $id]);
            } else {
                $statement = $pdo->prepare('INSERT INTO teachers (first_name, last_name, position, qualification, photo) VALUES (?, ?, ?, ?, ?)');
                $statement->execute([$first, $last, $position, $qualification ?: null, $newImage]);
                $id = (int) $pdo->lastInsertId();
            }
        } elseif ($type === 'news') {
            $publishedAt = $status === 'published' ? date('Y-m-d H:i:s') : null;
            if ($id) {
                $statement = $pdo->prepare('UPDATE news SET title = ?, body = ?, cover_image = ?, published_at = ?, status = ? WHERE id = ?');
                $statement->execute([$title, $story, $newImage ?: $oldImage, $publishedAt, $status, $id]);
            } else {
                $statement = $pdo->prepare('INSERT INTO news (title, body, cover_image, published_at, status) VALUES (?, ?, ?, ?, ?)');
                $statement->execute([$title, $story, $newImage, $publishedAt, $status]);
                $id = (int) $pdo->lastInsertId();
            }
        } else {
            if ($id) {
                $statement = $pdo->prepare('UPDATE gallery SET title = ?, category = ?, image_path = ? WHERE id = ?');
                $statement->execute([$title, $category ?: null, $newImage ?: $oldImage, $id]);
            } else {
                $statement = $pdo->prepare('INSERT INTO gallery (title, category, image_path) VALUES (?, ?, ?)');
                $statement->execute([$title, $category ?: null, $newImage]);
                $id = (int) $pdo->lastInsertId();
            }
        }
    } catch (Throwable $error) {
        if ($newImage) admin_api_remove_upload($newImage);
        throw $error;
    }

    if ($newImage && is_string($oldImage) && $oldImage !== '') admin_api_remove_upload($oldImage);
    return ['ok' => true, 'id' => $id];
}

function admin_api_delete_content(PDO $pdo, string $type, $rawId): void {
    $tables = [
        'staff' => ['teachers', 'photo'],
        'news' => ['news', 'cover_image'],
        'gallery' => ['gallery', 'image_path'],
    ];
    if (!isset($tables[$type])) {
        admin_api_json(400, ['ok' => false, 'message' => 'Unknown content type.']);
    }
    $id = admin_api_id($rawId);
    [$table, $imageColumn] = $tables[$type];
    $select = $pdo->prepare('SELECT ' . $imageColumn . ' FROM ' . $table . ' WHERE id = ? LIMIT 1');
    $select->execute([$id]);
    $image = $select->fetchColumn();
    if ($image === false) {
        admin_api_json(404, ['ok' => false, 'message' => 'Content item not found.']);
    }
    $delete = $pdo->prepare('DELETE FROM ' . $table . ' WHERE id = ?');
    $delete->execute([$id]);
    admin_api_remove_upload(is_string($image) ? $image : null);
}

function admin_api_login(array $body): void {
    admin_api_method('POST');
    admin_api_csrf($body);
    $username = admin_api_field($body, 'username', 80, true);
    $password = is_string($body['password'] ?? null) ? $body['password'] : '';
    $statement = db()->prepare("SELECT id, username, password_hash FROM users WHERE username = ? AND role = 'admin' LIMIT 1");
    $statement->execute([$username]);
    $user = $statement->fetch();
    if (!$user || !password_verify($password, $user['password_hash'])) {
        admin_api_json(401, ['ok' => false, 'message' => 'Invalid username or password.']);
    }
    session_regenerate_id(true);
    $_SESSION['user_id'] = $user['id'];
    $_SESSION['role'] = 'admin';
    $_SESSION['username'] = $user['username'];
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    admin_api_json(200, ['ok' => true, 'csrfToken' => csrf_token(), 'user' => ['username' => $user['username']]]);
}

$action = (string) ($_GET['action'] ?? '');
$body = admin_api_body();

try {
    if ($action === 'csrf') {
        admin_api_method('GET');
        admin_api_json(200, ['ok' => true, 'csrfToken' => csrf_token()]);
    }
    if ($action === 'login') {
        start_secure_session();
        admin_api_login($body);
    }

    if ($action === 'me') {
        admin_api_method('GET');
        admin_api_require_admin();
        admin_api_json(200, [
            'ok' => true,
            'csrfToken' => csrf_token(),
            'user' => ['username' => (string) ($_SESSION['username'] ?? 'Administrator')],
        ]);
    }

    admin_api_require_admin();
    if ($action === 'logout') {
        admin_api_method('POST');
        admin_api_csrf($body);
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
        admin_api_json(200, ['ok' => true]);
    }
    if ($action === 'stats') {
        admin_api_method('GET');
        $pdo = db();
        $stats = [];
        $stats['staff'] = (int) $pdo->query('SELECT COUNT(*) FROM teachers')->fetchColumn();
        $stats['news'] = (int) $pdo->query("SELECT COUNT(*) FROM news WHERE status = 'published'")->fetchColumn();
        $stats['gallery'] = (int) $pdo->query('SELECT COUNT(*) FROM gallery')->fetchColumn();
        $stats['admissions'] = (int) $pdo->query("SELECT COUNT(*) FROM admissions WHERE status = 'applied'")->fetchColumn();
        $stats['messages'] = (int) $pdo->query("SELECT COUNT(*) FROM contact_messages WHERE status = 'new'")->fetchColumn();
        admin_api_json(200, ['ok' => true, 'stats' => $stats]);
    }
    if ($action === 'content') {
        admin_api_method('GET');
        $pdo = db();
        admin_api_json(200, [
            'ok' => true,
            'staff' => $pdo->query('SELECT id, first_name, last_name, position, qualification, photo FROM teachers ORDER BY id DESC')->fetchAll(),
            'news' => $pdo->query('SELECT id, title, body, cover_image, published_at, status FROM news ORDER BY id DESC')->fetchAll(),
            'gallery' => $pdo->query('SELECT id, title, category, image_path FROM gallery ORDER BY id DESC')->fetchAll(),
        ]);
    }
    if ($action === 'enquiries') {
        admin_api_method('GET');
        $pdo = db();
        $admissionCounts = array_fill_keys(['applied', 'admitted', 'rejected', 'accepted', 'withdrawn'], 0);
        foreach ($pdo->query('SELECT status, COUNT(*) AS total FROM admissions GROUP BY status') as $count) {
            if (array_key_exists($count['status'], $admissionCounts)) {
                $admissionCounts[$count['status']] = (int) $count['total'];
            }
        }
        admin_api_json(200, [
            'ok' => true,
            'admissions' => $pdo->query('SELECT id, student_name, date_of_birth, gender, guardian_name, email, phone, class_applied, message, status, created_at FROM admissions ORDER BY created_at DESC')->fetchAll(),
            'admission_counts' => $admissionCounts,
            'admission_total' => array_sum($admissionCounts),
            'contacts' => $pdo->query('SELECT id, name, email, phone, message, status, created_at FROM contact_messages ORDER BY created_at DESC LIMIT 100')->fetchAll(),
        ]);
    }
    if ($action === 'import-admissions') {
        admin_api_method('POST');
        admin_api_csrf($body);
        try {
            $applicants = admission_import_file($_FILES['file'] ?? []);
        } catch (InvalidArgumentException $error) {
            admin_api_json(422, ['ok' => false, 'message' => $error->getMessage()]);
        } catch (RuntimeException $error) {
            admin_api_json(500, ['ok' => false, 'message' => $error->getMessage()]);
        }
        $pdo = db();
        $pdo->beginTransaction();
        try {
            $insert = $pdo->prepare('INSERT INTO admissions (student_name, date_of_birth, gender, guardian_name, email, phone, class_applied, message, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($applicants as $applicant) {
                $insert->execute([
                    $applicant['student_name'],
                    $applicant['date_of_birth'],
                    $applicant['gender'],
                    $applicant['guardian_name'],
                    $applicant['email'],
                    $applicant['phone'],
                    $applicant['class_applied'],
                    $applicant['message'],
                    $applicant['status'],
                ]);
            }
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $error;
        }
        admin_api_json(200, ['ok' => true, 'imported' => count($applicants)]);
    }
    if ($action === 'enquiry-status') {
        admin_api_method('POST');
        admin_api_csrf($body);
        $pdo = db();
        $type = (string) ($_GET['type'] ?? '');
        $id = admin_api_id($_GET['id'] ?? null);
        $statuses = [
            'admission' => ['table' => 'admissions', 'values' => ['applied', 'admitted', 'rejected', 'accepted', 'withdrawn']],
            'contact' => ['table' => 'contact_messages', 'values' => ['new', 'reviewing', 'resolved']],
        ];
        $status = is_string($body['status'] ?? null) ? $body['status'] : '';
        if (!isset($statuses[$type]) || !in_array($status, $statuses[$type]['values'], true)) {
            admin_api_json(422, ['ok' => false, 'message' => 'Invalid enquiry status.']);
        }
        $statement = $pdo->prepare('UPDATE ' . $statuses[$type]['table'] . ' SET status = ? WHERE id = ?');
        $statement->execute([$status, $id]);
        if ($statement->rowCount() === 0) {
            $check = $pdo->prepare('SELECT id FROM ' . $statuses[$type]['table'] . ' WHERE id = ?');
            $check->execute([$id]);
            if (!$check->fetchColumn()) admin_api_json(404, ['ok' => false, 'message' => 'Enquiry not found.']);
        }
        admin_api_json(200, ['ok' => true]);
    }
    if ($action === 'save-content') {
        admin_api_method('POST');
        admin_api_csrf($body);
        $pdo = db();
        admin_api_json(200, admin_api_save_content($pdo, (string) ($_GET['type'] ?? ''), $body));
    }
    if ($action === 'delete-content') {
        admin_api_method('POST');
        admin_api_csrf($body);
        $pdo = db();
        admin_api_delete_content($pdo, (string) ($_GET['type'] ?? ''), $_GET['id'] ?? null);
        admin_api_json(200, ['ok' => true]);
    }

    admin_api_json(404, ['ok' => false, 'message' => 'Unknown admin action.']);
} catch (Throwable $error) {
    error_log('FIBA admin API request failed: ' . $error->getMessage());
    if (app_config('FIBA_DB_PASS', '') === 'REPLACE_WITH_YOUR_MYSQL_PASSWORD') {
        $message = 'Set FIBA_DB_PASS in .env to your MySQL password.';
    } elseif ($error instanceof PDOException && (int) ($error->errorInfo[1] ?? 0) === 1045) {
        $message = 'MySQL rejected FIBA_DB_USER or FIBA_DB_PASS in .env. Update them to the credentials configured in XAMPP.';
    } else {
        $message = 'The admin request failed. Check the database settings and PHP error log.';
    }
    admin_api_json(500, ['ok' => false, 'message' => $message]);
}
