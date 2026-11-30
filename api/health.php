<?php
/**
 * API HEALTHCHECK & SYSTEM STATUS - SIMPEL UINSSC
 * Lokasi: api/health.php
 * -------------------------------------------------------------
 * Memverifikasi status koneksi MySQL, memeriksa ketersediaan tabel,
 * status direktori unggahan, dan informasi environment server.
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

$requestMethod = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($requestMethod === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/../config/database.php';

$response = [
    'status' => 'ok',
    'system' => 'SIMPEL UINSSC - Sistem Pengaduan Layanan Sarpras',
    'timestamp' => date('Y-m-d H:i:s'),
    'environment' => [
        'php_version' => PHP_VERSION,
        'server_software' => $_SERVER['SERVER_SOFTWARE'] ?? 'CLI / Localhost',
        'os' => PHP_OS_FAMILY
    ],
    'database' => [
        'status' => 'disconnected',
        'host' => DB_HOST,
        'database' => DB_NAME,
        'counts' => []
    ],
    'storage' => [
        'uploads_writable' => false,
        'path' => 'uploads/bukti/'
    ]
];

// 1. Cek Storage Uploads
$uploadDir = __DIR__ . '/../uploads/bukti/';
if (!is_dir($uploadDir)) {
    @mkdir($uploadDir, 0755, true);
}
$response['storage']['uploads_writable'] = is_dir($uploadDir) && is_writable($uploadDir);

// 2. Cek Koneksi MySQL & Hitung Data
try {
    $pdo = getPdoConnection();
    $response['database']['status'] = 'connected';
    $response['database']['server_version'] = $pdo->getAttribute(PDO::ATTR_SERVER_VERSION);

    // Hitung isi tabel
    $tables = ['reports', 'staff_accounts', 'campus_zones', 'categories', 'site_settings'];
    foreach ($tables as $tbl) {
        try {
            $stmt = $pdo->query("SELECT COUNT(*) as total FROM `{$tbl}`");
            $response['database']['counts'][$tbl] = (int)$stmt->fetchColumn();
        } catch (Exception $e) {
            $response['database']['counts'][$tbl] = 'Table not initialized';
        }
    }
} catch (PDOException $e) {
    $response['database']['status'] = 'error';
    $response['database']['error_message'] = $e->getMessage();
    $response['status'] = 'degraded';
}

echo json_encode($response, JSON_PRETTY_PRINT);
