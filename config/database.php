<?php
/**
 * KONFIGURASI KONEKSI DATABASE
 * SIMPEL-UINSSC (Sistem Informasi Manajemen Pengaduan Layanan Sarpras)
 */

$dbCfg = [];
$dbSecretFile = __DIR__ . '/db_secret.php';
if (is_file($dbSecretFile)) {
    $loaded = @include $dbSecretFile;
    if (is_array($loaded)) {
        $dbCfg = $loaded;
    }
}

define('DB_HOST', getenv('SIMPEL_DB_HOST') ?: ($dbCfg['host'] ?? 'localhost'));
define('DB_USER', getenv('SIMPEL_DB_USER') ?: ($dbCfg['user'] ?? 'root'));
define('DB_PASS', getenv('SIMPEL_DB_PASS') !== false ? getenv('SIMPEL_DB_PASS') : ($dbCfg['pass'] ?? ''));
define('DB_PASS_ALT', getenv('SIMPEL_DB_PASS_ALT') !== false ? getenv('SIMPEL_DB_PASS_ALT') : ($dbCfg['pass_alt'] ?? ''));
define('DB_NAME', getenv('SIMPEL_DB_NAME') ?: ($dbCfg['name'] ?? 'db_simpel_uinssc'));
define('DB_CHARSET', getenv('SIMPEL_DB_CHARSET') ?: ($dbCfg['charset'] ?? 'utf8mb4'));

function getPdoConnection() {
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ];

    $credentials = [
        ['user' => DB_USER, 'pass' => DB_PASS],
    ];
    if (DB_PASS_ALT !== '') {
        $credentials[] = ['user' => DB_USER, 'pass' => DB_PASS_ALT];
    }
    // Fallback lokal Laragon hanya jika berjalan di localhost/CLI
    $hostName = strtolower($_SERVER['HTTP_HOST'] ?? 'localhost');
    if (PHP_SAPI === 'cli' || strpos($hostName, 'localhost') !== false || strpos($hostName, '127.0.0.1') !== false) {
        $credentials[] = ['user' => 'root', 'pass' => ''];
    }

    $lastException = null;

    foreach ($credentials as $cred) {
        try {
            $dsn = "mysql:host=" . DB_HOST . ";dbname=" . DB_NAME . ";charset=" . DB_CHARSET;
            return new PDO($dsn, $cred['user'], $cred['pass'], $options);
        } catch (PDOException $e) {
            $lastException = $e;
        }
    }

    error_log('[SIMPEL DB] Connection failed: ' . ($lastException ? $lastException->getMessage() : 'Unknown error'));
    throw new PDOException('Gagal terhubung ke basis data sistem.');
}
