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
// 1. CEK STATUS SESI AKTIF (GET)
// =============================================================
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

    try {
        $stmt = $pdo->prepare("SELECT id, username, password, nama, role, bidang, wa, wilayah, status FROM staff_accounts WHERE username = :u AND status = 'Aktif' LIMIT 1");
        $stmt->execute([':u' => $username]);
        $user = $stmt->fetch();

        if (!$user) {
            http_response_code(401);
            echo json_encode([
                'status' => 'error',
                'message' => 'Username atau password tidak cocok.'
            ]);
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
            http_response_code(401);
            echo json_encode([
                'status' => 'error',
                'message' => 'Username atau password tidak cocok.'
            ]);
            exit;
        }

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
