<?php
/**
 * API ENDPOINT SYSTEM & LAYOUT SETTINGS - SIMPEL UINSSC
 * Lokasi: api/settings.php
 * -------------------------------------------------------------
 * Menyediakan sinkronisasi RESTful JSON untuk tata letak (layout),
 * konfigurasi site-builder, dan pengaturan portal antar perangkat/laptop.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: 0');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

$requestMethod = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($requestMethod === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/../config/database.php';

$fallbackFile = __DIR__ . '/../uploads/site_builder_config.json';
$pdo = null;

try {
    $pdo = getPdoConnection();
    // Pastikan tabel site_settings ada secara otomatis
    $pdo->exec("CREATE TABLE IF NOT EXISTS site_settings (
        key_name VARCHAR(100) NOT NULL PRIMARY KEY,
        value_json LONGTEXT NOT NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
} catch (Exception $e) {
    // Fallback ke penyimpanan berkas jika database belum siap
    $pdo = null;
}

$method = $_SERVER['REQUEST_METHOD'];

// GET: Ambil Konfigurasi Tata Letak Global
if ($method === 'GET') {
    $key = $_GET['key'] ?? 'SIMPEL_SITE_BUILDER_V1';
    $foundData = null;

    if ($pdo) {
        try {
            $stmt = $pdo->prepare("SELECT value_json FROM site_settings WHERE key_name = :key LIMIT 1");
            $stmt->execute([':key' => $key]);
            $row = $stmt->fetch();
            if ($row && !empty($row['value_json'])) {
                $foundData = json_decode($row['value_json'], true);
            }
        } catch (Exception $e) {
            $foundData = null;
        }
    }

    if ($foundData === null && file_exists($fallbackFile)) {
        $raw = @file_get_contents($fallbackFile);
        if ($raw) {
            $foundData = json_decode($raw, true);
        }
    }

    if ($foundData !== null) {
        echo json_encode([
            'status' => 'success',
            'source' => $pdo ? 'mysql' : 'file',
            'serverTimeMs' => (int) round(microtime(true) * 1000),
            'data' => $foundData
        ]);
    } else {
        echo json_encode([
            'status' => 'empty',
            'serverTimeMs' => (int) round(microtime(true) * 1000),
            'message' => 'Konfigurasi kustom belum tersimpan di server. Menggunakan bawaan.',
            'data' => null
        ]);
    }
    exit;
}

// POST: Simpan / Perbarui Konfigurasi Tata Letak Global
if ($method === 'POST') {
    $rawInput = file_get_contents('php://input');
    $inputData = json_decode($rawInput, true);

    if (!$inputData || !is_array($inputData)) {
        http_response_code(400);
        echo json_encode([
            'status' => 'error',
            'message' => 'Format payload JSON pengaturan tidak valid.'
        ]);
        exit;
    }

    $key = $inputData['key'] ?? 'SIMPEL_SITE_BUILDER_V1';
    $configPayload = isset($inputData['data']) ? $inputData['data'] : $inputData;
    if ($key === 'SIMPEL_REVOKE_SESSIONS_BEFORE' && is_array($configPayload) && !empty($configPayload['timestamp'])) {
        $configPayload['timestamp'] = (int) round(microtime(true) * 1000);
    }
    $jsonString = json_encode($configPayload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);

    $savedDb = false;
    if ($pdo) {
        try {
            $stmt = $pdo->prepare("INSERT INTO site_settings (key_name, value_json, updated_at) 
                VALUES (:key, :val, NOW())
                ON DUPLICATE KEY UPDATE value_json = :val2, updated_at = NOW()");
            $stmt->execute([
                ':key' => $key,
                ':val' => $jsonString,
                ':val2' => $jsonString
            ]);
            $savedDb = true;
        } catch (Exception $e) {
            $savedDb = false;
        }
    }

    // Selalu simpan juga ke berkas fallback agar sinkron ganda
    $uploadDir = dirname($fallbackFile);
    if (!is_dir($uploadDir)) {
        @mkdir($uploadDir, 0755, true);
    }
    @file_put_contents($fallbackFile, $jsonString);

    echo json_encode([
        'status' => 'success',
        'message' => 'Konfigurasi tata letak berhasil disimpan secara global ke server.',
        'stored_in' => $savedDb ? 'mysql_and_file' : 'file_only'
    ]);
    exit;
}
