<?php
/**
 * SIMPEL UINSSC - SECURE REMOTE DEPLOYMENT RUNNER
 * 
 * Endpoint untuk pembaruan sistem secara otomatis dari komputer pengembang/lokal
 * ke server produksi tanpa perlu membuka file manager aaPanel secara manual.
 * 
 * Fitur Keamanan:
 * 1. Proteksi Secret Token (Bearer Token / Header X-Deploy-Token)
 * 2. Hanya menerima metode POST
 * 3. Proteksi Path Traversal (Anti directory traversal pada ZipArchive)
 * 4. Pembersihan otomatis file temporary
 */

header('Content-Type: application/json; charset=utf-8');

// Kunci Rahasia Otomatisasi Deployment: dimuat dari environment variable atau berkas lokal terpisah (bukan hardcoded)
$envDeployToken = getenv('DEPLOY_SECRET_TOKEN') ?: ($_SERVER['DEPLOY_SECRET_TOKEN'] ?? '');
$secretFilePath = dirname(__DIR__) . '/config/deploy_secret.php';
if (empty($envDeployToken) && is_file($secretFilePath)) {
    $loadedSecret = @include $secretFilePath;
    if (is_string($loadedSecret)) {
        $envDeployToken = trim($loadedSecret);
    }
}

if (empty($envDeployToken) || $envDeployToken === 'CHANGE_ME_DEPLOY_SECRET_TOKEN') {
    http_response_code(500);
    echo json_encode([
        'status' => 'error',
        'message' => 'Token deployment belum dikonfigurasi pada server (set DEPLOY_SECRET_TOKEN atau config/deploy_secret.php).'
    ]);
    exit;
}

define('DEPLOY_SECRET_TOKEN', $envDeployToken);

// Target direktori ekstraksi: Root website (satu tingkat di atas folder /api)
$targetDir = realpath(dirname(__DIR__));
if (!$targetDir || !is_dir($targetDir)) {
    http_response_code(500);
    echo json_encode([
        'status' => 'error',
        'message' => 'Direktori target web root tidak ditemukan di server.'
    ]);
    exit;
}

// 1. Validasi Metode HTTP
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// 2. Pemeriksaan Token Keamanan (Bearer Token atau Header Kustom)
$headers = function_exists('getallheaders') ? getallheaders() : [];
$authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? $_SERVER['HTTP_AUTHORIZATION'] ?? '';
$customTokenHeader = $headers['X-Deploy-Token'] ?? $headers['x-deploy-token'] ?? $_SERVER['HTTP_X_DEPLOY_TOKEN'] ?? '';

$providedToken = '';
if (preg_match('/Bearer\s+(.*)$/i', $authHeader, $matches)) {
    $providedToken = trim($matches[1]);
} elseif (!empty($customTokenHeader)) {
    $providedToken = trim($customTokenHeader);
} elseif (!empty($_POST['token'])) {
    $providedToken = trim($_POST['token']);
}

if (!hash_equals(DEPLOY_SECRET_TOKEN, $providedToken)) {
    http_response_code(403);
    echo json_encode([
        'status' => 'error',
        'message' => 'Akses ditolak: Token otentikasi deployment tidak valid atau tidak disertakan.'
    ]);
    exit;
}

// 3. Status Ping / Health Check untuk Deployment Runner
if ($method === 'GET' || (isset($_POST['action']) && $_POST['action'] === 'ping')) {
    echo json_encode([
        'status' => 'ready',
        'message' => 'SIMPEL UINSSC Remote Deploy Runner aktif dan siap menerima berkas.',
        'target_directory' => $targetDir,
        'server_time' => date('Y-m-d H:i:s'),
        'zip_extension_loaded' => class_exists('ZipArchive')
    ]);
    exit;
}

if ($method !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'status' => 'error',
        'message' => 'Metode ' . $method . ' tidak diizinkan. Gunakan metode POST.'
    ]);
    exit;
}

// 4. Periksa Ekstensi ZipArchive PHP
if (!class_exists('ZipArchive')) {
    http_response_code(500);
    echo json_encode([
        'status' => 'error',
        'message' => 'Ekstensi PHP ZipArchive belum terpasang atau tidak aktif pada server PHP aaPanel.'
    ]);
    exit;
}

// 5. Validasi Berkas Unggahan
if (empty($_FILES['package']) || $_FILES['package']['error'] !== UPLOAD_ERR_OK) {
    $errCode = $_FILES['package']['error'] ?? 'FILE_MISSING';
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => 'Berkas paket deployment tidak ditemukan atau terjadi kesalahan saat mengunggah (Kode: ' . $errCode . ').'
    ]);
    exit;
}

$uploadedFile = $_FILES['package']['tmp_name'];
$originalName = $_FILES['package']['name'] ?? 'deploy.zip';

// Pastikan berkas berformat zip
$ext = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));
if ($ext !== 'zip') {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => 'Format berkas tidak valid. Hanya berkas berformat .zip yang diizinkan.'
    ]);
    exit;
}

// 6. Proses Ekstraksi Aman ke Target Web Root
$zip = new ZipArchive();
$openResult = $zip->open($uploadedFile);

if ($openResult !== true) {
    http_response_code(500);
    echo json_encode([
        'status' => 'error',
        'message' => 'Gagal membuka berkas zip pada server (Kode: ' . $openResult . ').'
    ]);
    exit;
}

$extractedCount = 0;
$skippedCount = 0;
$extractedFiles = [];
$zipFileSet = [];

for ($i = 0; $i < $zip->numFiles; $i++) {
    $rawFilename = $zip->getNameIndex($i);
    // Normalisasi slash agar kompatibel antara zip buatan Windows dan server Linux
    $filename = str_replace('\\', '/', $rawFilename);

    // Proteksi Path Traversal (Mencegah nama file dengan ../ atau diawali /)
    if (strpos($filename, '..') !== false || strpos($filename, '/') === 0) {
        $skippedCount++;
        continue;
    }

    // Lewati jika hanya penanda folder
    if (substr($filename, -1) === '/') {
        continue;
    }

    $zipFileSet[$filename] = true;

    $destFile = $targetDir . '/' . $filename;
    $destSubDir = dirname($destFile);
    if (!is_dir($destSubDir)) {
        @mkdir($destSubDir, 0755, true);
    }

    // Ekstrak berkas dengan stream untuk menjamin penulisan path yang valid di Linux
    $stream = $zip->getStream($rawFilename);
    if ($stream) {
        $out = @fopen($destFile, 'wb');
        if ($out) {
            stream_copy_to_stream($stream, $out);
            fclose($out);
            $extractedCount++;
            if (count($extractedFiles) < 25) {
                $extractedFiles[] = $filename;
            }
        } else {
            $skippedCount++;
        }
        fclose($stream);
    } else {
        // Fallback ke extractTo bawaan
        if ($zip->extractTo($targetDir, $rawFilename)) {
            $extractedCount++;
            if (count($extractedFiles) < 25) {
                $extractedFiles[] = $filename;
            }
        } else {
            $skippedCount++;
        }
    }
}

$zip->close();

// Hapus berkas temporary unggahan
@unlink($uploadedFile);

// 6b. Pembersihan berkas usang di server jika diminta (prune=1)
$prunedFiles = [];
if (($_POST['prune'] ?? '') === '1') {
    $managedDirs = ['pages', 'css', 'js', 'api', 'assets'];
    foreach ($managedDirs as $mDir) {
        $absDir = $targetDir . '/' . $mDir;
        if (!is_dir($absDir)) {
            continue;
        }
        $it = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($absDir, RecursiveDirectoryIterator::SKIP_DOTS),
            RecursiveIteratorIterator::CHILD_FIRST
        );
        foreach ($it as $item) {
            $relPath = str_replace('\\', '/', substr($item->getPathname(), strlen($targetDir) + 1));
            if ($item->isFile()) {
                if (!isset($zipFileSet[$relPath])) {
                    if (@unlink($item->getPathname())) {
                        $prunedFiles[] = $relPath;
                    }
                }
            } elseif ($item->isDir()) {
                @rmdir($item->getPathname());
            }
        }
    }

    // Hapus berkas/folder non-produksi yang mungkin tertinggal di root server
    $obsoleteRootItems = [
        'server.js',
        'package.json',
        'package-lock.json',
        'tsconfig.json',
        'poster.html',
        'poster_simpel_uinssc.pdf',
        'poster_simpel_uinssc.png',
        'Laporan_Kerja_Praktik_SIMPEL_UINSSC_BAB1.docx',
        'test.js',
        'test.bat',
        'deploy.js',
        'deploy.bat',
        'start_project.bat',
        'README.md',
        'schema.sql',
        'src',
        'out',
        'docs',
        'node_modules'
    ];
    foreach ($obsoleteRootItems as $obs) {
        $obsPath = $targetDir . '/' . $obs;
        if (is_file($obsPath)) {
            if (@unlink($obsPath)) {
                $prunedFiles[] = $obs;
            }
        } elseif (is_dir($obsPath)) {
            $itObs = new RecursiveIteratorIterator(
                new RecursiveDirectoryIterator($obsPath, RecursiveDirectoryIterator::SKIP_DOTS),
                RecursiveIteratorIterator::CHILD_FIRST
            );
            foreach ($itObs as $item) {
                if ($item->isDir()) {
                    @rmdir($item->getPathname());
                } else {
                    @unlink($item->getPathname());
                }
            }
            if (@rmdir($obsPath)) {
                $prunedFiles[] = $obs . '/';
            }
        }
    }
}

// 7. Berikan Respons Sukses
echo json_encode([
    'status' => 'success',
    'message' => 'Pembaruan otomatis sistem SIMPEL UINSSC berhasil diterapkan secara penuh.',
    'timestamp' => date('Y-m-d H:i:s'),
    'target_directory' => $targetDir,
    'total_files_in_zip' => $zip->numFiles,
    'files_extracted' => $extractedCount,
    'files_skipped' => $skippedCount,
    'files_pruned' => count($prunedFiles),
    'pruned_items' => $prunedFiles,
    'sample_extracted' => $extractedFiles
]);
