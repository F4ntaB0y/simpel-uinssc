<?php
/**
 * HELPER KEAMANAN & OTORISASI API - SIMPEL UINSSC
 * Lokasi: api/_security.php
 */

function simpel_start_session() {
    date_default_timezone_set('Asia/Jakarta');
    if (session_status() === PHP_SESSION_NONE) {
        $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
            || ((int)($_SERVER['SERVER_PORT'] ?? 80) === 443);

        @ini_set('session.gc_maxlifetime', '28800');
        @ini_set('session.use_strict_mode', '1');
        @ini_set('session.cookie_httponly', '1');
        @ini_set('session.cookie_samesite', 'Lax');
        if ($isHttps) {
            @ini_set('session.cookie_secure', '1');
        }
        session_set_cookie_params([
            'lifetime' => 0,
            'path' => '/',
            'secure' => $isHttps,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        session_start();
    }
}

function simpel_apply_security_headers($allowedMethods = 'GET, POST, OPTIONS') {
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: strict-origin-when-cross-origin');

    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $allowedHosts = [
        'simpel.103.140.22.112.nip.io',
        'localhost',
        '127.0.0.1',
    ];
    if (!empty($_SERVER['HTTP_HOST'])) {
        $hostOnly = strtolower(explode(':', $_SERVER['HTTP_HOST'])[0]);
        if (!in_array($hostOnly, $allowedHosts, true)) {
            $allowedHosts[] = $hostOnly;
        }
    }

    if (!empty($origin)) {
        $parsedHost = strtolower(parse_url($origin, PHP_URL_HOST) ?: '');
        if (in_array($parsedHost, $allowedHosts, true)) {
            header('Access-Control-Allow-Origin: ' . $origin);
            header('Vary: Origin');
            header('Access-Control-Allow-Credentials: true');
        }
    }

    header('Access-Control-Allow-Methods: ' . $allowedMethods);
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, X-Deploy-Token, X-CSRF-Token');

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(200);
        exit;
    }
}

function simpel_csrf_token() {
    simpel_start_session();
    if (empty($_SESSION['SIMPEL_CSRF']) || !is_string($_SESSION['SIMPEL_CSRF'])) {
        $_SESSION['SIMPEL_CSRF'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['SIMPEL_CSRF'];
}

function simpel_verify_csrf() {
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
        return;
    }
    $expected = simpel_csrf_token();
    $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (empty($provided) || !hash_equals($expected, (string)$provided)) {
        http_response_code(403);
        echo json_encode([
            'status' => 'forbidden',
            'message' => 'Token CSRF tidak valid atau kedaluwarsa. Silakan muat ulang halaman.'
        ]);
        exit;
    }
}

function simpel_current_user() {
    simpel_start_session();
    if (!empty($_SESSION['SIMPEL_USER']) && is_array($_SESSION['SIMPEL_USER'])) {
        return $_SESSION['SIMPEL_USER'];
    }
    return null;
}

function simpel_require_auth($allowedRoles = []) {
    $user = simpel_current_user();
    if (!$user) {
        http_response_code(401);
        echo json_encode([
            'status' => 'unauthorized',
            'message' => 'Akses ditolak: Silakan login terlebih dahulu.'
        ]);
        exit;
    }

    if (!empty($allowedRoles)) {
        $role = strtolower((string)($user['role'] ?? ''));
        $normalizedAllowed = array_map('strtolower', $allowedRoles);
        if (!in_array($role, $normalizedAllowed, true)) {
            http_response_code(403);
            echo json_encode([
                'status' => 'forbidden',
                'message' => 'Akses ditolak: Anda tidak memiliki hak akses untuk operasi ini.'
            ]);
            exit;
        }
    }

    simpel_verify_csrf();
    return $user;
}

function simpel_client_ip() {
    $remote = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    // Hanya percayai X-Forwarded-For jika berasal dari reverse proxy lokal
    if (in_array($remote, ['127.0.0.1', '::1'], true) && !empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        $parts = explode(',', $_SERVER['HTTP_X_FORWARDED_FOR']);
        $candidate = trim($parts[0]);
        if (filter_var($candidate, FILTER_VALIDATE_IP)) {
            return $candidate;
        }
    }
    return $remote;
}

function simpel_safe_error_response($exception, $publicMessage, $statusCode = 500) {
    if ($exception instanceof Throwable) {
        error_log('[SIMPEL API] ' . $publicMessage . ' -> ' . $exception->getMessage());
    }
    http_response_code($statusCode);
    echo json_encode([
        'status' => 'error',
        'message' => $publicMessage
    ]);
    exit;
}
