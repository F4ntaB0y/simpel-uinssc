<?php
/**
 * API ENDPOINT AUTHENTICATION - SIMPEL UINSSC
 * Lokasi: api/auth.php
 * -------------------------------------------------------------
 * Menyediakan autentikasi server-side untuk:
 * - POST ?action=login   : Login Admin, Petugas, atau Mitra
 * - POST ?action=logout  : Logout dan hancurkan sesi server
 * - GET  ?action=check   : Cek status sesi login aktif saat ini
 */

// Mulai sesi server PHP
date_default_timezone_set('Asia/Jakarta');
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

$requestMethod = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($requestMethod === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/../config/database.php';

try {
    $pdo = getPdoConnection();
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode([
        'status' => 'error',
        'message' => 'Koneksi ke Database MySQL Gagal: ' . $e->getMessage()
    ]);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = isset($_GET['action']) ? strtolower(trim($_GET['action'])) : ($method === 'GET' ? 'check' : 'login');

// =============================================================
// 1. CEK STATUS SESI AKTIF & DAFTAR SESI ONLINE (GET)
// =============================================================
if ($method === 'GET' && $action === 'sessions') {
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS active_sessions (
            session_id VARCHAR(80) PRIMARY KEY,
            username VARCHAR(80) NOT NULL,
            nama VARCHAR(120) NOT NULL DEFAULT '',
            role VARCHAR(30) NOT NULL DEFAULT 'user',
            ip_address VARCHAR(64) NOT NULL DEFAULT '',
            user_agent VARCHAR(255) NOT NULL DEFAULT '',
            login_at DATETIME NOT NULL,
            last_seen DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        $pdo->exec("DELETE FROM active_sessions WHERE last_seen < DATE_SUB(NOW(), INTERVAL 20 MINUTE)");
        $stmt = $pdo->query("SELECT session_id, username, nama, role, ip_address, user_agent, DATE_FORMAT(login_at, '%Y-%m-%d %H:%i:%s') AS login_at, DATE_FORMAT(last_seen, '%Y-%m-%d %H:%i:%s') AS last_seen FROM active_sessions ORDER BY last_seen DESC LIMIT 100");
        $rows = $stmt->fetchAll();
        echo json_encode(['status' => 'success', 'data' => $rows]);
    } catch (Exception $e) {
        echo json_encode(['status' => 'success', 'data' => []]);
    }
    exit;
}

if ($method === 'GET' || ($action === 'check' && $method !== 'POST')) {
    if (isset($_SESSION['SIMPEL_USER']) && !empty($_SESSION['SIMPEL_USER'])) {
        echo json_encode([
            'status' => 'success',
            'authenticated' => true,
            'user' => $_SESSION['SIMPEL_USER']
        ]);
    } else {
        echo json_encode([
            'status' => 'success',
            'authenticated' => false,
            'user' => null
        ]);
    }
    exit;
}

// =============================================================
// 2. PROSES LOGOUT (POST)
// =============================================================
if ($method === 'POST' && $action === 'logout') {
    $_SESSION['SIMPEL_USER'] = null;
    unset($_SESSION['SIMPEL_USER']);
    session_destroy();

    echo json_encode([
        'status' => 'success',
        'message' => 'Sesi berhasil diakhiri (Logout).'
    ]);
    exit;
}

// =============================================================
// 2a. HEARTBEAT & HAPUS SESI AKTIF LINTAS PERANGKAT (POST)
// =============================================================
if ($method === 'POST' && $action === 'heartbeat') {
    $rawHb = file_get_contents('php://input');
    $hb = json_decode($rawHb, true) ?: [];
    $sid = trim($hb['sessionId'] ?? '');
    $uname = trim($hb['username'] ?? '');
    $nama = trim($hb['nama'] ?? $uname);
    $role = trim($hb['role'] ?? 'user');
    $ua = substr(trim($hb['userAgent'] ?? ($_SERVER['HTTP_USER_AGENT'] ?? 'Browser')), 0, 240);
    $ip = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    if (strpos($ip, ',') !== false) $ip = trim(explode(',', $ip)[0]);

    if (!empty($sid) && !empty($uname)) {
        try {
            $pdo->exec("CREATE TABLE IF NOT EXISTS revoked_sessions (
                session_id VARCHAR(80) PRIMARY KEY,
                revoked_at DATETIME NOT NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            $revCheck = $pdo->prepare("SELECT session_id FROM revoked_sessions WHERE session_id = :sid LIMIT 1");
            $revCheck->execute([':sid' => $sid]);
            if ($revCheck->fetch()) {
                echo json_encode(['status' => 'revoked']);
                exit;
            }

            if ($role !== 'superadmin' && preg_match('/^SESS-(\d+)-/', $sid, $mSid)) {
                $sessMs = (float) $mSid[1];
                $rStmt = $pdo->prepare("SELECT value_json FROM site_settings WHERE key_name = 'SIMPEL_REVOKE_SESSIONS_BEFORE' LIMIT 1");
                $rStmt->execute();
                $rRow = $rStmt->fetch();
                if ($rRow && !empty($rRow['value_json'])) {
                    $rData = json_decode($rRow['value_json'], true);
                    $revTs = isset($rData['timestamp']) ? (float) $rData['timestamp'] : 0;
                    $srvNowMs = round(microtime(true) * 1000);
                    if ($revTs > 0 && ($srvNowMs - $revTs) < 86400000 && $sessMs < $revTs) {
                        echo json_encode(['status' => 'revoked']);
                        exit;
                    }
                }
            }

            $pdo->exec("CREATE TABLE IF NOT EXISTS active_sessions (
                session_id VARCHAR(80) PRIMARY KEY,
                username VARCHAR(80) NOT NULL,
                nama VARCHAR(120) NOT NULL DEFAULT '',
                role VARCHAR(30) NOT NULL DEFAULT 'user',
                ip_address VARCHAR(64) NOT NULL DEFAULT '',
                user_agent VARCHAR(255) NOT NULL DEFAULT '',
                login_at DATETIME NOT NULL,
                last_seen DATETIME NOT NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

            $up = $pdo->prepare("INSERT INTO active_sessions (session_id, username, nama, role, ip_address, user_agent, login_at, last_seen)
                VALUES (:sid, :u, :n, :r, :ip, :ua, NOW(), NOW())
                ON DUPLICATE KEY UPDATE nama = :n2, role = :r2, ip_address = :ip2, user_agent = :ua2, last_seen = NOW()");
            $up->execute([
                ':sid' => $sid, ':u' => $uname, ':n' => $nama, ':r' => $role,
                ':ip' => $ip, ':ua' => $ua, ':n2' => $nama, ':r2' => $role, ':ip2' => $ip, ':ua2' => $ua
            ]);
        } catch (Exception $e) {}
    }
    echo json_encode(['status' => 'success']);
    exit;
}

if ($method === 'POST' && $action === 'remove_session') {
    $rawRm = file_get_contents('php://input');
    $rm = json_decode($rawRm, true) ?: [];
    $sid = trim($rm['sessionId'] ?? '');
    try {
        if (!empty($sid)) {
            $pdo->exec("CREATE TABLE IF NOT EXISTS revoked_sessions (
                session_id VARCHAR(80) PRIMARY KEY,
                revoked_at DATETIME NOT NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
            $pdo->exec("DELETE FROM revoked_sessions WHERE revoked_at < DATE_SUB(NOW(), INTERVAL 1 HOUR)");
            $pdo->prepare("INSERT IGNORE INTO revoked_sessions (session_id, revoked_at) VALUES (:sid, NOW())")->execute([':sid' => $sid]);
            $pdo->prepare("DELETE FROM active_sessions WHERE session_id = :sid")->execute([':sid' => $sid]);
        }
    } catch (Exception $e) {}
    echo json_encode(['status' => 'success']);
    exit;
}

if ($method === 'POST' && $action === 'purge_all_sessions') {
    $rawPg = file_get_contents('php://input');
    $pg = json_decode($rawPg, true) ?: [];
    $keepSid = trim($pg['keepSessionId'] ?? '');
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS revoked_sessions (
            session_id VARCHAR(80) PRIMARY KEY,
            revoked_at DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        if (!empty($keepSid)) {
            $pdo->prepare("INSERT IGNORE INTO revoked_sessions (session_id, revoked_at) SELECT session_id, NOW() FROM active_sessions WHERE role != 'superadmin' AND session_id != :keep")->execute([':keep' => $keepSid]);
            $pdo->prepare("DELETE FROM active_sessions WHERE role != 'superadmin' AND session_id != :keep")->execute([':keep' => $keepSid]);
        } else {
            $pdo->exec("INSERT IGNORE INTO revoked_sessions (session_id, revoked_at) SELECT session_id, NOW() FROM active_sessions WHERE role != 'superadmin'");
            $pdo->exec("DELETE FROM active_sessions WHERE role != 'superadmin'");
        }
    } catch (Exception $e) {}
    echo json_encode(['status' => 'success']);
    exit;
}

// =============================================================
// 2b. RESET ATTEMPTS SETELAH LOGIN PORTAL/LOKAL SUKSES (POST)
// =============================================================
if ($method === 'POST' && $action === 'reset_attempts') {
    $clientIpReset = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    if (strpos($clientIpReset, ',') !== false) {
        $clientIpReset = trim(explode(',', $clientIpReset)[0]);
    }
    try {
        $pdo->prepare("DELETE FROM login_attempts WHERE ip_address = :ip")->execute([':ip' => $clientIpReset]);
    } catch (Exception $e) {}
    echo json_encode(['status' => 'success']);
    exit;
}

// =============================================================
// 3. PROSES LOGIN (POST)
// =============================================================
if ($method === 'POST') {
    $rawInput = file_get_contents('php://input');
    $inputData = json_decode($rawInput, true);

    $username = trim($inputData['username'] ?? ($_POST['username'] ?? ''));
    $password = trim($inputData['password'] ?? ($_POST['password'] ?? ''));

    if (empty($username) || empty($password)) {
        http_response_code(400);
        echo json_encode([
            'status' => 'error',
            'message' => 'Username dan kata sandi wajib diisi.'
        ]);
        exit;
    }

    // Cek Mode Perbaikan Server (Maintenance Mode)
    if (strtolower($username) !== 'superadmin') {
        try {
            $mStmt = $pdo->prepare("SELECT value_json FROM site_settings WHERE key_name = 'SIMPEL_MAINTENANCE_MODE' LIMIT 1");
            $mStmt->execute();
            $mRow = $mStmt->fetch();
            if ($mRow && !empty($mRow['value_json'])) {
                $mData = json_decode($mRow['value_json'], true);
                if (!empty($mData['active'])) {
                    http_response_code(403);
                    echo json_encode([
                        'status' => 'maintenance',
                        'message' => !empty($mData['message']) ? $mData['message'] : 'Server SIMPEL UINSSC sedang dalam perbaikan dan pemeliharaan darurat. Akses login user dan admin ditutup sementara.'
                    ]);
                    exit;
                }
            }
        } catch (Exception $mEx) {
            // Abaikan jika tabel belum siap
        }
    }

    // =============================================================
    // 3a. ANTI-BRUTEFORCE RATE LIMITING & LOCKOUT (PER IP)
    // =============================================================
    $clientIp = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    if (strpos($clientIp, ',') !== false) {
        $clientIp = trim(explode(',', $clientIp)[0]);
    }
    $maxAttempts = 5;
    $lockDurationSeconds = 60;

    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS login_attempts (
            ip_address VARCHAR(64) PRIMARY KEY,
            attempts INT NOT NULL DEFAULT 0,
            locked_until DATETIME NULL,
            last_attempt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

        $lStmt = $pdo->prepare("SELECT attempts, locked_until, TIMESTAMPDIFF(SECOND, NOW(), locked_until) AS remaining_sec FROM login_attempts WHERE ip_address = :ip LIMIT 1");
        $lStmt->execute([':ip' => $clientIp]);
        $lockRow = $lStmt->fetch();

        if ($lockRow && !empty($lockRow['locked_until']) && (int)$lockRow['remaining_sec'] > 0) {
            $remSec = (int)$lockRow['remaining_sec'];
            http_response_code(429);
            echo json_encode([
                'status' => 'locked',
                'message' => "Terlalu banyak percobaan login gagal. Akses login dikunci sementara selama {$remSec} detik.",
                'remainingSeconds' => $remSec
            ]);
            exit;
        }
    } catch (Exception $bfEx) {
        // Abaikan jika gagal membuat/membaca tabel rate-limit
    }

    $recordFailedAttempt = function() use ($pdo, $clientIp, $maxAttempts, $lockDurationSeconds) {
        try {
            $s = $pdo->prepare("SELECT attempts, locked_until, TIMESTAMPDIFF(SECOND, NOW(), locked_until) AS remaining_sec FROM login_attempts WHERE ip_address = :ip LIMIT 1");
            $s->execute([':ip' => $clientIp]);
            $row = $s->fetch();
            $currentAttempts = ($row && (empty($row['locked_until']) || (int)$row['remaining_sec'] <= 0))
                ? ((empty($row['locked_until']) ? (int)$row['attempts'] : 0) + 1)
                : 1;

            if ($currentAttempts >= $maxAttempts) {
                $up = $pdo->prepare("INSERT INTO login_attempts (ip_address, attempts, locked_until, last_attempt)
                    VALUES (:ip, :att, DATE_ADD(NOW(), INTERVAL :sec SECOND), NOW())
                    ON DUPLICATE KEY UPDATE attempts = :att2, locked_until = DATE_ADD(NOW(), INTERVAL :sec2 SECOND), last_attempt = NOW()");
                $up->execute([
                    ':ip' => $clientIp,
                    ':att' => $currentAttempts,
                    ':sec' => $lockDurationSeconds,
                    ':att2' => $currentAttempts,
                    ':sec2' => $lockDurationSeconds
                ]);
                return ['locked' => true, 'remainingSeconds' => $lockDurationSeconds, 'remainingAttempts' => 0];
            } else {
                $up = $pdo->prepare("INSERT INTO login_attempts (ip_address, attempts, locked_until, last_attempt)
                    VALUES (:ip, :att, NULL, NOW())
                    ON DUPLICATE KEY UPDATE attempts = :att2, locked_until = NULL, last_attempt = NOW()");
                $up->execute([':ip' => $clientIp, ':att' => $currentAttempts, ':att2' => $currentAttempts]);
                return ['locked' => false, 'remainingSeconds' => 0, 'remainingAttempts' => max(0, $maxAttempts - $currentAttempts)];
            }
        } catch (Exception $e) {
            return ['locked' => false, 'remainingSeconds' => 0, 'remainingAttempts' => $maxAttempts];
        }
    };

    try {
        $stmt = $pdo->prepare("SELECT id, username, password, nama, role, bidang, wa, wilayah, status FROM staff_accounts WHERE username = :u AND status = 'Aktif' LIMIT 1");
        $stmt->execute([':u' => $username]);
        $user = $stmt->fetch();

        if (!$user) {
            // Akun demo portal 'user' tidak ada di staff_accounts (diverifikasi di frontend/portal kampus),
            // jangan catat sebagai percobaan bruteforce.
            if (strtolower($username) === 'user') {
                http_response_code(401);
                echo json_encode([
                    'status' => 'error',
                    'message' => 'Bukan akun staff database.'
                ]);
                exit;
            }
            $bf = $recordFailedAttempt();
            if ($bf['locked']) {
                http_response_code(429);
                echo json_encode([
                    'status' => 'locked',
                    'message' => "Terlalu banyak percobaan login gagal. Login dikunci sementara selama {$bf['remainingSeconds']} detik.",
                    'remainingSeconds' => $bf['remainingSeconds']
                ]);
            } else {
                http_response_code(401);
                echo json_encode([
                    'status' => 'error',
                    'message' => 'Username atau password tidak cocok.',
                    'remainingAttempts' => $bf['remainingAttempts']
                ]);
            }
            exit;
        }

        // Verifikasi password (Mendukung password_hash() maupun plaintext default seed)
        $passwordMatches = false;
        if (password_verify($password, $user['password'])) {
            $passwordMatches = true;
        } elseif ($password === $user['password']) {
            $passwordMatches = true;
        }

        if (!$passwordMatches) {
            $bf = $recordFailedAttempt();
            if ($bf['locked']) {
                http_response_code(429);
                echo json_encode([
                    'status' => 'locked',
                    'message' => "Terlalu banyak percobaan login gagal. Login dikunci sementara selama {$bf['remainingSeconds']} detik.",
                    'remainingSeconds' => $bf['remainingSeconds']
                ]);
            } else {
                http_response_code(401);
                echo json_encode([
                    'status' => 'error',
                    'message' => 'Username atau password tidak cocok.',
                    'remainingAttempts' => $bf['remainingAttempts']
                ]);
            }
            exit;
        }

        // Login berhasil -> reset catatan percobaan gagal untuk IP ini
        try {
            $pdo->prepare("DELETE FROM login_attempts WHERE ip_address = :ip")->execute([':ip' => $clientIp]);
        } catch (Exception $clrEx) {}

        // Susun data sesi pengguna yang aman (tanpa menyertakan password)
        $sessionUser = [
            'id' => $user['id'],
            'username' => $user['username'],
            'nama' => $user['nama'],
            'role' => $user['role'],
            'bidang' => $user['bidang'],
            'wa' => $user['wa'],
            'wilayah' => !empty($user['wilayah']) ? json_decode($user['wilayah'], true) : [],
            'loginAt' => date('Y-m-d H:i:s')
        ];

        $_SESSION['SIMPEL_USER'] = $sessionUser;

        echo json_encode([
            'status' => 'success',
            'message' => 'Login berhasil sebagai ' . ucfirst($user['role']) . '.',
            'user' => $sessionUser,
            'sessionId' => session_id()
        ]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode([
            'status' => 'error',
            'message' => 'Terjadi kesalahan sistem saat autentikasi: ' . $e->getMessage()
        ]);
    }
    exit;
}

http_response_code(405);
echo json_encode([
    'status' => 'error',
    'message' => 'Metode HTTP tidak diizinkan.'
]);
