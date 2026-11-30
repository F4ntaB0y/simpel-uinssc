<?php
/**
 * KONFIGURASI KONEKSI DATABASE
 * SIMPEL-UINSSC (Sistem Informasi Manajemen Pengaduan Layanan Sarpras)
 */

define('DB_HOST', 'localhost');
define('DB_USER', 'db_simpel_uinssc'); // User database aaPanel
define('DB_PASS', 'pTjGIExaHGP2n7MT'); // Password kandidat 1 aaPanel
define('DB_PASS_ALT', 'G5SJZKbw6HtWntKc'); // Password kandidat 2 aaPanel
define('DB_NAME', 'db_simpel_uinssc');
define('DB_CHARSET', 'utf8mb4');

function getPdoConnection() {
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ];

    // Daftar kredensial yang dicoba secara berurutan
    $credentials = [
        ['user' => DB_USER, 'pass' => DB_PASS],
        ['user' => DB_USER, 'pass' => DB_PASS_ALT],
        ['user' => 'root', 'pass' => ''], // Fallback Laragon / Local dev
    ];

    $lastException = null;

    foreach ($credentials as $cred) {
        try {
            $dsn = "mysql:host=" . DB_HOST . ";dbname=" . DB_NAME . ";charset=" . DB_CHARSET;
            return new PDO($dsn, $cred['user'], $cred['pass'], $options);
        } catch (PDOException $e) {
            $lastException = $e;
        }
    }

    throw new PDOException("Gagal koneksi database: " . ($lastException ? $lastException->getMessage() : "Unknown error"));
}
