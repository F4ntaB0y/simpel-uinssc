<?php
/**
 * API ENDPOINT CATEGORIES - SIMPEL UINSSC
 * Lokasi: api/categories.php
 * -------------------------------------------------------------
 * Menyediakan endpoint RESTful JSON untuk mengambil (GET)
 * dan menyimpan/memperbarui (POST) kategori fasilitas sarpras kampus.
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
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
        'message' => 'Koneksi Database Gagal: ' . $e->getMessage()
    ]);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'];

// GET: Ambil Seluruh Data Kategori atau Kategori Spesifik via ?id=
if ($method === 'GET') {
    $catId = isset($_GET['id']) ? trim($_GET['id']) : '';
    try {
        if (!empty($catId)) {
            $stmt = $pdo->prepare("SELECT * FROM categories WHERE id = :id LIMIT 1");
            $stmt->execute([':id' => $catId]);
            $category = $stmt->fetch();
            if ($category) {
                $category['nama'] = $category['name'] ?? ($category['nama'] ?? 'Kategori');
                $category['sla'] = intval($category['sla_hours'] ?? 24);
                echo json_encode(['status' => 'success', 'data' => $category]);
            } else {
                http_response_code(404);
                echo json_encode(['status' => 'error', 'message' => 'Kategori tidak ditemukan.']);
            }
        } else {
            $stmt = $pdo->query("SELECT * FROM categories ORDER BY id ASC");
            $categories = $stmt->fetchAll();
            $formatted = array_map(function($cat) {
                $cat['nama'] = $cat['name'] ?? ($cat['nama'] ?? 'Kategori');
                $cat['name'] = $cat['nama'];
                $cat['sla'] = intval($cat['sla_hours'] ?? 24);
                return $cat;
            }, $categories);
            echo json_encode([
                'status' => 'success',
                'data' => $formatted
            ]);
        }
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode([
            'status' => 'error',
            'message' => 'Gagal membaca data kategori: ' . $e->getMessage()
        ]);
    }
    exit;
}

// DELETE: Hapus Kategori Berdasarkan ID (?id=CAT-... atau payload JSON)
if ($method === 'DELETE') {
    $catId = isset($_GET['id']) ? trim($_GET['id']) : '';
    if (empty($catId)) {
        $rawInput = file_get_contents('php://input');
        $json = json_decode($rawInput, true);
        if (is_array($json) && !empty($json['id'])) {
            $catId = trim($json['id']);
        }
    }

    if (empty($catId)) {
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => 'Parameter ID kategori wajib diisi.']);
        exit;
    }

    try {
        $stmt = $pdo->prepare("DELETE FROM categories WHERE id = :id");
        $stmt->execute([':id' => $catId]);
        echo json_encode([
            'status' => 'success',
            'message' => 'Kategori ' . htmlspecialchars($catId) . ' berhasil dihapus dari database.'
        ]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['status' => 'error', 'message' => 'Gagal menghapus kategori: ' . $e->getMessage()]);
    }
    exit;
}

// POST: Simpan / Sinkronkan Daftar Kategori atau Kategori Tunggal
if ($method === 'POST') {
    $rawInput = file_get_contents('php://input');
    $inputData = json_decode($rawInput, true);

    if (!is_array($inputData)) {
        http_response_code(400);
        echo json_encode([
            'status' => 'error',
            'message' => 'Payload JSON kategori tidak valid.'
        ]);
        exit;
    }

    // Cek apakah payload berupa objek tunggal
    $isSingle = isset($inputData['nama']) || isset($inputData['name']);
    $items = $isSingle ? [$inputData] : $inputData;

    try {
        $pdo->beginTransaction();

        $stmt = $pdo->prepare("INSERT INTO categories (id, name, icon, color, sla_hours, deskripsi, status)
            VALUES (:id, :name, :icon, :color, :sla_hours, :deskripsi, :status)
            ON DUPLICATE KEY UPDATE 
                name = VALUES(name),
                icon = VALUES(icon),
                color = VALUES(color),
                sla_hours = VALUES(sla_hours),
                deskripsi = VALUES(deskripsi),
                status = VALUES(status)");

        foreach ($items as $index => $c) {
            $id = !empty($c['id']) ? $c['id'] : 'CAT-' . str_pad($index + 1, 2, '0', STR_PAD_LEFT);
            $name = !empty($c['nama']) ? $c['nama'] : (!empty($c['name']) ? $c['name'] : (!empty($c['kategori']) ? $c['kategori'] : 'Kategori ' . ($index + 1)));
            $icon = !empty($c['icon']) ? $c['icon'] : 'fa-wrench';
            $color = !empty($c['color']) ? $c['color'] : '#005a36';
            $sla = !empty($c['sla']) ? intval($c['sla']) : (!empty($c['sla_hours']) ? intval($c['sla_hours']) : 24);
            $desc = !empty($c['deskripsi']) ? $c['deskripsi'] : '';
            $status = !empty($c['status']) ? $c['status'] : 'Aktif';

            $stmt->execute([
                ':id' => $id,
                ':name' => $name,
                ':icon' => $icon,
                ':color' => $color,
                ':sla_hours' => $sla,
                ':deskripsi' => $desc,
                ':status' => $status
            ]);
        }

        $pdo->commit();

        echo json_encode([
            'status' => 'success',
            'message' => 'Daftar kategori fasilitas berhasil disimpan.',
            'count' => count($items)
        ]);
    } catch (Exception $e) {
        $pdo->rollBack();
        http_response_code(500);
        echo json_encode([
            'status' => 'error',
            'message' => 'Gagal menyimpan kategori: ' . $e->getMessage()
        ]);
    }
    exit;
}
