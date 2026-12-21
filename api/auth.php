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

require_once __DIR__ . '/_security.php';
simpel_start_session();
simpel_apply_security_headers('GET, POST, OPTIONS');

require_once __DIR__ . '/../config/database.php';

try {
    $pdo = getPdoConnection();
} catch (PDOException $e) {
    simpel_safe_error_response($e, 'Koneksi ke basis data gagal.', 500);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = isset($_GET['action']) ? strtolower(trim($_GET['action'])) : ($method === 'GET' ? 'check' : 'login');

// =============================================================
// 1. CEK STATUS SESI AKTIF & DAFTAR SESI ONLINE (GET)
// =============================================================
if ($method === 'GET' && $action === 'sessions') {
    simpel_require_auth(['superadmin']);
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
            'user' => $_SESSION['SIMPEL_USER'],
            'csrfToken' => simpel_csrf_token()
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
    $rawLo = file_get_contents('php://input');
    $lo = json_decode($rawLo, true) ?: [];
    $ownSid = trim($lo['sessionId'] ?? '');
    if (!empty($ownSid) && !empty($_SESSION['SIMPEL_USER'])) {
        try {
            $pdo->prepare("DELETE FROM active_sessions WHERE session_id = :sid AND username = :u")
                ->execute([':sid' => $ownSid, ':u' => $_SESSION['SIMPEL_USER']['username'] ?? '']);
        } catch (Exception $e) {}
    }

    $_SESSION['SIMPEL_USER'] = null;
    unset($_SESSION['SIMPEL_USER']);
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'] ?? '', $params['secure'], $params['httponly']);
    }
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
    $authUser = simpel_require_auth();
    $rawHb = file_get_contents('php://input');
    $hb = json_decode($rawHb, true) ?: [];
    $sid = trim($hb['sessionId'] ?? '');
    $uname = trim((string)($authUser['username'] ?? ''));
    $nama = trim((string)($authUser['nama'] ?? $uname));
    $role = trim((string)($authUser['role'] ?? 'user'));
    $ua = substr(trim($hb['userAgent'] ?? ($_SERVER['HTTP_USER_AGENT'] ?? 'Browser')), 0, 240);
    $ip = simpel_client_ip();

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
    simpel_require_auth(['superadmin']);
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
    simpel_require_auth(['superadmin']);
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
// 2b. SINKRONISASI SESI PORTAL KAMPUS (VERIFIKASI TOKEN SERVER-SIDE)
// =============================================================
if ($method === 'POST' && $action === 'campus_login') {
    $rawCp = file_get_contents('php://input');
    $cp = json_decode($rawCp, true) ?: [];
    $token = trim($cp['token'] ?? '');
    $uname = trim($cp['username'] ?? '');

    if (empty($token) || empty($uname)) {
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => 'Token portal kampus wajib disertakan.']);
        exit;
    }

    // Verifikasi mode maintenance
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
                    'message' => !empty($mData['message']) ? $mData['message'] : 'Server SIMPEL UINSSC sedang dalam perbaikan dan pemeliharaan.'
                ]);
                exit;
            }
        }
    } catch (Exception $mEx) {}

    // Verifikasi token ke server resmi Bridge API UINSSC
    $verifiedInfo = null;
    $bridgeUrl = 'https://bridge.uinssc.ac.id/api/v2/profil';
    if (function_exists('curl_init')) {
        $ch = curl_init($bridgeUrl);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 8,
            CURLOPT_HTTPHEADER => [
                'Authorization: Bearer ' . $token,
                'Accept: application/json'
            ]
        ]);
        $resp = curl_exec($ch);
        $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($httpCode >= 200 && $httpCode < 300 && $resp) {
            $decoded = json_decode($resp, true);
            if (is_array($decoded)) {
                $verifiedInfo = $decoded['data'] ?? $decoded;
            }
        }
    } else {
        $ctx = stream_context_create([
            'http' => [
                'method' => 'GET',
                'timeout' => 8,
                'header' => "Authorization: Bearer {$token}\r\nAccept: application/json\r\n"
            ]
        ]);
        $resp = @file_get_contents($bridgeUrl, false, $ctx);
        if ($resp) {
            $decoded = json_decode($resp, true);
            if (is_array($decoded)) {
                $verifiedInfo = $decoded['data'] ?? $decoded;
            }
        }
    }

    if (!is_array($verifiedInfo) || (empty($verifiedInfo['nama']) && empty($verifiedInfo['name']) && empty($verifiedInfo['nim']) && empty($verifiedInfo['nip']))) {
        http_response_code(401);
        echo json_encode(['status' => 'error', 'message' => 'Token portal kampus tidak valid atau kedaluwarsa.']);
        exit;
    }

    session_regenerate_id(true);
    $sessionUser = [
        'id' => $verifiedInfo['nim'] ?? ($verifiedInfo['nip'] ?? $uname),
        'username' => $uname,
        'nama' => $verifiedInfo['nama'] ?? ($verifiedInfo['name'] ?? ($cp['nama'] ?? $uname)),
        'role' => 'user',
        'bidang' => $verifiedInfo['prodi'] ?? ($verifiedInfo['program_studi'] ?? ''),
        'wa' => $verifiedInfo['hp'] ?? ($verifiedInfo['no_hp'] ?? ($cp['wa'] ?? '')),
        'wilayah' => [],
        'loginAt' => date('Y-m-d H:i:s')
    ];
    $_SESSION['SIMPEL_USER'] = $sessionUser;

    echo json_encode([
        'status' => 'success',
        'user' => $sessionUser,
        'sessionId' => session_id(),
        'csrfToken' => simpel_csrf_token()
    ]);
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
    $clientIp = simpel_client_ip();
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

    // Cek akun bawaan Super Admin & Demo User di sisi server
    $lowerUname = strtolower($username);
    $builtInAccounts = [
        'superadmin' => [
            'id' => 'SUPER-01',
            'username' => 'superadmin',
            'password' => 'UinsscSuper#2026',
            'nama' => 'Super Administrator Sarpras & IT',
            'role' => 'superadmin',
            'bidang' => 'Pusat Teknologi Informasi & Sarpras',
            'wa' => '',
            'wilayah' => []
        ],
        'petugas' => [
            'id' => 'TKN-DEMO',
            'username' => 'petugas',
            'password' => 'UinsscPetugas#2026',
            'nama' => 'Petugas Lapangan Sarpras',
            'role' => 'petugas',
            'bidang' => 'Teknisi Lapangan Sarpras',
            'wa' => '',
            'wilayah' => ['kampus_utama', 'gedung_cyber', 'gedung_seberang', 'pascasarjana_mahad', 'area_saladara']
        ],
        'user' => [
            'id' => 'USR-DEMO',
            'username' => 'user',
            'password' => 'UinsscUser#2026',
            'nama' => 'Mahasiswa Demo (Fulan)',
            'role' => 'user',
            'bidang' => 'Mahasiswa',
            'wa' => '',
            'wilayah' => []
        ]
    ];

    if (isset($builtInAccounts[$lowerUname])) {
        $builtIn = $builtInAccounts[$lowerUname];
        if (!hash_equals($builtIn['password'], $password)) {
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

        try {
            $pdo->prepare("DELETE FROM login_attempts WHERE ip_address = :ip")->execute([':ip' => $clientIp]);
        } catch (Exception $clrEx) {}

        session_regenerate_id(true);
        $sessionUser = [
            'id' => $builtIn['id'],
            'username' => $builtIn['username'],
            'nama' => $builtIn['nama'],
            'role' => $builtIn['role'],
            'bidang' => $builtIn['bidang'],
            'wa' => $builtIn['wa'],
            'wilayah' => $builtIn['wilayah'],
            'loginAt' => date('Y-m-d H:i:s')
        ];
        $_SESSION['SIMPEL_USER'] = $sessionUser;

        echo json_encode([
            'status' => 'success',
            'message' => 'Login berhasil sebagai ' . ucfirst($builtIn['role']) . '.',
            'user' => $sessionUser,
            'sessionId' => session_id(),
            'csrfToken' => simpel_csrf_token()
        ]);
        exit;
    }

    try {
        $stmt = $pdo->prepare("SELECT id, username, password, nama, role, bidang, wa, wilayah, status FROM staff_accounts WHERE username = :u LIMIT 1");
        $stmt->execute([':u' => $username]);
        $user = $stmt->fetch();

        if (!$user && $lowerUname === 'admin' && hash_equals('UinsscAdmin#2026', $password)) {
            $defaultWilayah = ['kampus_utama', 'gedung_cyber', 'gedung_seberang', 'pascasarjana_mahad', 'area_saladara'];
            $hashedAdmin = password_hash('UinsscAdmin#2026', PASSWORD_DEFAULT);
            try {
                $pdo->prepare("INSERT INTO staff_accounts (id, username, password, nama, role, bidang, wa, wilayah, status)
                    VALUES ('ADM-01', 'admin', :p, 'Administrator Sarpras', 'admin', 'Pengelola Sarana & Prasarana Kampus', '081234560000', :w, 'Aktif')")
                    ->execute([':p' => $hashedAdmin, ':w' => json_encode($defaultWilayah)]);
            } catch (Exception $seedEx) {}
            $user = [
                'id' => 'ADM-01',
                'username' => 'admin',
                'password' => $hashedAdmin,
                'nama' => 'Administrator Sarpras',
                'role' => 'admin',
                'bidang' => 'Pengelola Sarana & Prasarana Kampus',
                'wa' => '081234560000',
                'wilayah' => json_encode($defaultWilayah),
                'status' => 'Aktif'
            ];
        }

        if ($user && strtolower((string)($user['status'] ?? '')) !== 'aktif') {
            http_response_code(403);
            echo json_encode([
                'status' => 'error',
                'message' => 'Akun ini sedang dinonaktifkan oleh Super Admin.'
            ]);
            exit;
        }

        if (!$user) {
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

        // Verifikasi password & upgrade otomatis dari plaintext ke password_hash()
        $passwordMatches = false;
        if (password_verify($password, $user['password'])) {
            $passwordMatches = true;
        } elseif ($lowerUname === 'admin' && hash_equals('UinsscAdmin#2026', $password) && (password_verify('admin123', $user['password']) || $user['password'] === 'admin123')) {
            $passwordMatches = true;
            try {
                $newHash = password_hash('UinsscAdmin#2026', PASSWORD_DEFAULT);
                $pdo->prepare("UPDATE staff_accounts SET password = :p WHERE id = :id")->execute([':p' => $newHash, ':id' => $user['id']]);
            } catch (Exception $upgEx) {}
        } elseif (hash_equals((string)$user['password'], $password)) {
            $passwordMatches = true;
            try {
                $newHash = password_hash($password, PASSWORD_DEFAULT);
                $pdo->prepare("UPDATE staff_accounts SET password = :p WHERE id = :id")->execute([':p' => $newHash, ':id' => $user['id']]);
            } catch (Exception $upgEx) {}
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

        // Login berhasil -> reset catatan percobaan gagal untuk IP ini & regenerasi session ID
        try {
            $pdo->prepare("DELETE FROM login_attempts WHERE ip_address = :ip")->execute([':ip' => $clientIp]);
        } catch (Exception $clrEx) {}

        session_regenerate_id(true);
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
            'sessionId' => session_id(),
            'csrfToken' => simpel_csrf_token()
        ]);
    } catch (Exception $e) {
        simpel_safe_error_response($e, 'Terjadi kesalahan sistem saat autentikasi.', 500);
    }
    exit;
}

http_response_code(405);
echo json_encode([
    'status' => 'error',
    'message' => 'Metode HTTP tidak diizinkan.'
]);
