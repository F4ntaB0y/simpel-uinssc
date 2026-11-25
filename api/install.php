<?php
/**
 * SKRIP SETUP & INISIALISASI BASIS DATA OTOMATIS - SIMPEL UINSSC
 * Lokasi: api/install.php
 * -------------------------------------------------------------
 * Skrip ini memudahkan inisialisasi basis data db_simpel_uinssc
 * sekali klik tanpa harus mengeksekusi SQL manual di phpMyAdmin.
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

require_once __DIR__ . '/../config/database.php';

try {
    // 1. Hubungkan ke MySQL Server tanpa memilih database terlebih dahulu
    $rootDsn = "mysql:host=" . DB_HOST . ";charset=" . DB_CHARSET;
    $pdoRoot = new PDO($rootDsn, DB_USER, DB_PASS, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]);

    // 2. Buat database db_simpel_uinssc jika belum ada
    $pdoRoot->exec("CREATE DATABASE IF NOT EXISTS `" . DB_NAME . "` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");

    // 3. Hubungkan ke database db_simpel_uinssc
    $dbPdo = getPdoConnection();

    // 4. Baca berkas skema schema.sql
    $schemaPath = __DIR__ . '/../schema.sql';
    if (!file_exists($schemaPath)) {
        http_response_code(500);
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
