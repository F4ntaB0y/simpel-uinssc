<?php
/**
 * SKRIP SETUP & INISIALISASI BASIS DATA OTOMATIS - SIMPEL UINSSC
 * Lokasi: api/install.php
 * -------------------------------------------------------------
 * Skrip ini memudahkan inisialisasi basis data db_simpel_uinssc
 * sekali klik tanpa harus mengeksekusi SQL manual di phpMyAdmin.
 */

require_once __DIR__ . '/_security.php';
simpel_apply_security_headers('POST, GET, OPTIONS');

$lockFile = __DIR__ . '/../config/install.lock';
if (file_exists($lockFile)) {
    http_response_code(403);
    echo json_encode([
        'status' => 'forbidden',
        'message' => 'Keamanan: Skrip instalasi telah dikunci (install.lock aktif).'
    ]);
    exit;
}

// Wajib otentikasi token deployment agar tidak bisa dipicu publik
$expectedToken = getenv('DEPLOY_SECRET_TOKEN') ?: '';
$secretFile = __DIR__ . '/../config/deploy_secret.php';
if (empty($expectedToken) && is_file($secretFile)) {
    $loaded = @include $secretFile;
    if (is_string($loaded)) $expectedToken = trim($loaded);
}
$headers = function_exists('getallheaders') ? getallheaders() : [];
$authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? $_SERVER['HTTP_AUTHORIZATION'] ?? '';
$provided = '';
if (preg_match('/Bearer\s+(.*)$/i', $authHeader, $m)) {
    $provided = trim($m[1]);
} elseif (!empty($_SERVER['HTTP_X_DEPLOY_TOKEN'])) {
    $provided = trim($_SERVER['HTTP_X_DEPLOY_TOKEN']);
}
if (empty($expectedToken) || !hash_equals($expectedToken, $provided)) {
    http_response_code(403);
    echo json_encode(['status' => 'forbidden', 'message' => 'Akses instalasi membutuhkan token deployment yang sah.']);
    exit;
}

require_once __DIR__ . '/../config/database.php';

try {
    // 1. Hubungkan langsung ke database db_simpel_uinssc
    try {
        $dbPdo = getPdoConnection();
    } catch (PDOException $eDirect) {
        // Jika database belum ada, coba buat database (untuk mode root lokal)
        try {
            $rootDsn = "mysql:host=" . DB_HOST . ";charset=" . DB_CHARSET;
            $pdoRoot = new PDO($rootDsn, 'root', '', [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
            ]);
            $pdoRoot->exec("CREATE DATABASE IF NOT EXISTS `" . DB_NAME . "` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
            $dbPdo = getPdoConnection();
        } catch (Exception $eRoot) {
            throw new PDOException("Koneksi basis data gagal: " . $eDirect->getMessage());
        }
    }

    // 4. Baca berkas skema schema.sql
    $schemaPath = __DIR__ . '/../schema.sql';
    if (!file_exists($schemaPath)) {
        http_response_code(500);
        // 6. Buat berkas gembok instalasi demi keamanan data produksi
    @file_put_contents($lockFile, "Instalasi selesai pada " . date('Y-m-d H:i:s'));

    echo json_encode([
            'status' => 'error',
            'message' => 'Berkas schema.sql tidak ditemukan di direktori root proyek.'
        ]);
        exit;
    }

    $sqlContent = file_get_contents($schemaPath);

    // Hapus komentar baris SQL ganda agar eksekusi bersih
    $queries = explode(';', $sqlContent);
    $executed = 0;

    foreach ($queries as $query) {
        $trimmed = trim($query);
        if (!empty($trimmed)) {
            $dbPdo->exec($trimmed);
            $executed++;
        }
    }

    // 5. Pastikan folder uploads/bukti/ tersedia
    $uploadDir = __DIR__ . '/../uploads/bukti/';
    if (!is_dir($uploadDir)) {
        @mkdir($uploadDir, 0755, true);
    }

    // 6. Buat berkas gembok instalasi demi keamanan data produksi
    @file_put_contents($lockFile, "Instalasi selesai pada " . date('Y-m-d H:i:s'));

    echo json_encode([
        'status' => 'success',
        'message' => 'Basis data dan seluruh tabel SIMPEL-UINSSC berhasil diinisialisasi otomatis.',
        'database' => DB_NAME,
        'queriesExecuted' => $executed,
        'uploadDirReady' => is_dir($uploadDir)
    ], JSON_PRETTY_PRINT);

} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode([
        'status' => 'error',
        'message' => 'Gagal inisialisasi basis data: ' . $e->getMessage()
    ], JSON_PRETTY_PRINT);
}
