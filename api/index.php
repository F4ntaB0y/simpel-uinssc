<?php
/**
 * API ROUTER / GATEWAY - SIMPEL UINSSC
 * Lokasi: api/index.php
 * -------------------------------------------------------------
 * Router utama untuk mendistribusikan request ke handler endpoint masing-masing.
 */

$resource = isset($_GET['resource']) ? strtolower(trim($_GET['resource'])) : 'reports';

switch ($resource) {
    case 'health':
    case 'status':
        require_once __DIR__ . '/health.php';
        break;

    case 'install':
    case 'setup':
        require_once __DIR__ . '/install.php';
        break;

    case 'auth':
    case 'login':
    case 'logout':
        require_once __DIR__ . '/auth.php';
        break;

    case 'upload':
    case 'upload_bukti':
        require_once __DIR__ . '/upload.php';
        break;

    case 'zones':
    case 'geofence':
        require_once __DIR__ . '/zones.php';
        break;

    case 'settings':
    case 'layout':
    case 'config':
        require_once __DIR__ . '/settings.php';
        break;

    case 'categories':
    case 'kategori':
        require_once __DIR__ . '/categories.php';
        break;

    case 'staff':
    case 'teknisi':
    case 'users':
        require_once __DIR__ . '/staff.php';
        break;

    case 'reports':
    case 'laporan':
    default:
        require_once __DIR__ . '/reports.php';
        break;
}
