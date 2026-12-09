<?php
/**
 * API HEALTHCHECK & SYSTEM STATUS - SIMPEL UINSSC
 * Lokasi: api/health.php
 * -------------------------------------------------------------
 * Memverifikasi status koneksi MySQL, memeriksa ketersediaan tabel,
 * status direktori unggahan, dan informasi environment server.
 */

require_once __DIR__ . '/_security.php';
simpel_apply_security_headers('GET, OPTIONS');

require_once __DIR__ . '/../config/database.php';

$currentUser = simpel_current_user();
$isPrivileged = $currentUser && in_array(strtolower((string)($currentUser['role'] ?? '')), ['admin', 'superadmin'], true);

$response = [
    'status' => 'ok',
    'system' => 'SIMPEL UINSSC',
    'timestamp' => date('Y-m-d H:i:s'),
    'database' => [
        'status' => 'disconnected'
    ]
];

if ($isPrivileged) {
    $response['environment'] = [
        'php_version' => PHP_VERSION,
        'server_software' => $_SERVER['SERVER_SOFTWARE'] ?? 'CLI / Localhost',
        'os' => PHP_OS_FAMILY
    ];
    $response['database']['host'] = DB_HOST;
    $response['database']['database'] = DB_NAME;
    $response['database']['counts'] = [];

    $uploadDir = __DIR__ . '/../uploads/bukti/';
    if (!is_dir($uploadDir)) {
        @mkdir($uploadDir, 0755, true);
    }
    $response['storage'] = [
        'uploads_writable' => is_dir($uploadDir) && is_writable($uploadDir),
        'path' => 'uploads/bukti/'
    ];
}

// Cek Koneksi MySQL
try {
    $pdo = getPdoConnection();
    $response['database']['status'] = 'connected';
    if ($isPrivileged) {
        $response['database']['server_version'] = $pdo->getAttribute(PDO::ATTR_SERVER_VERSION);
        $tables = ['reports', 'staff_accounts', 'campus_zones', 'categories', 'site_settings'];
        foreach ($tables as $tbl) {
            try {
                $stmt = $pdo->query("SELECT COUNT(*) as total FROM `{$tbl}`");
                $response['database']['counts'][$tbl] = (int)$stmt->fetchColumn();
            } catch (Exception $e) {
                $response['database']['counts'][$tbl] = 'Table not initialized';
            }
        }
    }
} catch (PDOException $e) {
    error_log('[SIMPEL HEALTH] DB check failed: ' . $e->getMessage());
    $response['database']['status'] = 'error';
    $response['status'] = 'degraded';
}

echo json_encode($response, JSON_PRETTY_PRINT);
