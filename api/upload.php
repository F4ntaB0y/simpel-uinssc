<?php
/**
 * API ENDPOINT UPLOAD BUKTI FOTO LAPORAN - SIMPEL UINSSC
 * Lokasi: api/upload.php
 * -------------------------------------------------------------
 * Menerima berkas gambar (JPG, JPEG, PNG, WEBP), memvalidasi batas
 * ukuran maksimal 5 MB, dan menyimpannya secara fisik ke folder uploads/bukti/.
 */

require_once __DIR__ . '/_security.php';
simpel_apply_security_headers('POST, OPTIONS');

$requestMethod = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($requestMethod !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'status' => 'error',
        'message' => 'Metode HTTP tidak diizinkan. Gunakan POST.'
    ]);
    exit;
}

simpel_require_auth(['user', 'admin', 'superadmin', 'petugas']);

// 1. Cek ketersediaan file
if (!isset($_FILES['foto']) || $_FILES['foto']['error'] === UPLOAD_ERR_NO_FILE) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => 'Tidak ada berkas foto yang diunggah.'
    ]);
    exit;
}

$file = $_FILES['foto'];

// 2. Validasi error internal PHP upload
if ($file['error'] !== UPLOAD_ERR_OK) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => 'Gagal mengunggah berkas. Kode kesalahan: ' . $file['error']
    ]);
    exit;
}

// 3. Validasi ukuran maksimal (5 Megabyte = 5 * 1024 * 1024 bytes)
$maxBytes = 5 * 1024 * 1024;
if ($file['size'] > $maxBytes) {
    http_response_code(413);
    echo json_encode([
        'status' => 'error',
        'message' => 'Ukuran berkas melebihi batas maksimal 5 MB.'
    ]);
    exit;
}

// 4. Validasi MIME Type dan Ekstensi
$allowedMimes = [
    'image/jpeg' => 'jpg',
    'image/jpg'  => 'jpg',
    'image/png'  => 'png',
    'image/webp' => 'webp'
];

$finfo = new finfo(FILEINFO_MIME_TYPE);
$mimeType = $finfo->file($file['tmp_name']);

if (!array_key_exists($mimeType, $allowedMimes)) {
    http_response_code(415);
    echo json_encode([
        'status' => 'error',
        'message' => 'Format berkas tidak didukung. Harap unggah foto berekstensi JPG, PNG, atau WEBP.'
    ]);
    exit;
}

$extension = $allowedMimes[$mimeType];

$imgInfo = @getimagesize($file['tmp_name']);
if ($imgInfo === false) {
    http_response_code(415);
    echo json_encode([
        'status' => 'error',
        'message' => 'Berkas gambar tidak valid atau rusak.'
    ]);
    exit;
}

// 5. Siapkan direktori penyimpanan fisik
$uploadDir = __DIR__ . '/../uploads/bukti/';
if (!is_dir($uploadDir)) {
    if (!mkdir($uploadDir, 0755, true)) {
        http_response_code(500);
        echo json_encode([
            'status' => 'error',
            'message' => 'Direktori penyimpanan unggahan gagal dibuat di server.'
        ]);
        exit;
    }
}

// 6. Buat nama berkas acak yang aman dan simpan
$fileName = 'bukti_' . date('Ymd_His') . '_' . bin2hex(random_bytes(6)) . '.' . $extension;
$destination = $uploadDir . $fileName;

if (move_uploaded_file($file['tmp_name'], $destination)) {
    $relativePath = 'uploads/bukti/' . $fileName;
    http_response_code(201);
    echo json_encode([
        'status' => 'success',
        'message' => 'Foto bukti berhasil diunggah.',
        'filePath' => $relativePath,
        'fileName' => $fileName,
        'fileSize' => $file['size']
    ]);
} else {
    http_response_code(500);
    echo json_encode([
        'status' => 'error',
        'message' => 'Gagal memindahkan berkas unggahan ke folder tujuan.'
    ]);
}
