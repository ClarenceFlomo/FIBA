<?php
require_once __DIR__ . '/includes/config.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: public, max-age=60');
$type = (string) ($_GET['type'] ?? '');
$allowedImage = static function ($path): ?string {
    if (!is_string($path) || !preg_match('~^images/uploads/(staff|news|gallery)/[a-f0-9]{32}\.(jpg|png|webp)$~', $path)) return null;
    return $path;
};
try {
    if ($type === 'staff') {
        $items = db()->query('SELECT first_name, last_name, position, qualification, photo FROM teachers ORDER BY id DESC LIMIT 50')->fetchAll();
        $items = array_map(static fn($item) => ['name' => trim($item['first_name'] . ' ' . $item['last_name']), 'position' => $item['position'], 'qualification' => $item['qualification'], 'image' => $allowedImage($item['photo'])], $items);
    } elseif ($type === 'news') {
        $items = db()->query("SELECT title, body, cover_image, published_at FROM news WHERE status = 'published' ORDER BY published_at DESC, id DESC LIMIT 50")->fetchAll();
        $items = array_map(static fn($item) => ['title' => $item['title'], 'body' => $item['body'], 'image' => $allowedImage($item['cover_image']), 'published_at' => $item['published_at']], $items);
    } elseif ($type === 'gallery') {
        $items = db()->query('SELECT title, category, image_path FROM gallery ORDER BY uploaded_at DESC, id DESC LIMIT 100')->fetchAll();
        $items = array_map(static fn($item) => ['title' => $item['title'], 'category' => $item['category'], 'image' => $allowedImage($item['image_path'])], $items);
    } else {
        http_response_code(400);
        echo json_encode(['ok' => false, 'items' => []]);
        exit;
    }
    echo json_encode(['ok' => true, 'items' => $items], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
} catch (Throwable $error) {
    error_log('FIBA public content request failed: ' . $error->getMessage());
    http_response_code(503);
    echo json_encode(['ok' => false, 'items' => []]);
}
