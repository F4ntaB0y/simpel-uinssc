<?php
/**
 * API ENDPOINT STAFF ACCOUNTS & WILAYAH - SIMPEL UINSSC
 * Lokasi: api/staff.php
 * -------------------------------------------------------------
 * Menyediakan endpoint RESTful JSON untuk mengambil (GET)
 * dan menyimpan/memperbarui (POST) akun staf/teknisi serta penugasan wilayah.
 */

require_once __DIR__ . '/_security.php';
simpel_apply_security_headers('GET, POST, DELETE, OPTIONS');

require_once __DIR__ . '/../config/database.php';

try {
    $pdo = getPdoConnection();
} catch (PDOException $e) {
    simpel_safe_error_response($e, 'Koneksi ke basis data gagal.', 500);
}

$method = $_SERVER['REQUEST_METHOD'];

// Seluruh operasi data staf wajib login Admin / Super Admin
simpel_require_auth(['admin', 'superadmin']);

// GET: Ambil Seluruh Data Akun Staff, Teknisi & Mitra
if ($method === 'GET') {
    try {
        $stmt = $pdo->query("SELECT id, username, nama, role, bidang, wa, wilayah, status, created_at FROM staff_accounts ORDER BY role ASC, id ASC");
        $staffs = $stmt->fetchAll();

        // Decode JSON wilayah
        $formatted = array_map(function($s) {
            $s['wilayah'] = !empty($s['wilayah']) ? json_decode($s['wilayah'], true) : [];
            return $s;
        }, $staffs);

        echo json_encode([
            'status' => 'success',
            'data' => $formatted
        ]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode([
            'status' => 'error',
            'message' => 'Gagal membaca data personil: ' . $e->getMessage()
        ]);
    }
    exit;
}

// DELETE: Hapus Personil Staff Berdasarkan ID (?id=STF-...)
if ($method === 'DELETE') {
    $staffId = isset($_GET['id']) ? trim($_GET['id']) : '';
    if (empty($staffId)) {
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => 'Parameter ID staf wajib diisi.']);
        exit;
    }

    try {
        $stmt = $pdo->prepare("DELETE FROM staff_accounts WHERE id = :id");
        $stmt->execute([':id' => $staffId]);
        echo json_encode([
            'status' => 'success',
            'message' => 'Personil staf ' . htmlspecialchars($staffId) . ' berhasil dihapus.'
        ]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(['status' => 'error', 'message' => 'Gagal menghapus personil: ' . $e->getMessage()]);
    }
    exit;
}

// POST: Simpan / Sinkronkan Akun Staff & Penugasan Wilayah (Tunggal atau Batch)
if ($method === 'POST') {
    $rawInput = file_get_contents('php://input');
    $inputData = json_decode($rawInput, true);

    if (!is_array($inputData)) {
        http_response_code(400);
        echo json_encode([
            'status' => 'error',
            'message' => 'Payload JSON staff tidak valid.'
        ]);
        exit;
    }

    $isSingle = isset($inputData['nama']) || isset($inputData['username']) || isset($inputData['role']);
    $items = $isSingle ? [$inputData] : $inputData;

    try {
        $pdo->beginTransaction();

        $stmtWithPass = $pdo->prepare("INSERT INTO staff_accounts (id, username, password, nama, role, bidang, wa, wilayah, status)
            VALUES (:id, :username, :password, :nama, :role, :bidang, :wa, :wilayah, :status)
            ON DUPLICATE KEY UPDATE 
                username = VALUES(username),
                password = VALUES(password),
                nama = VALUES(nama),
                role = VALUES(role),
                bidang = VALUES(bidang),
                wa = VALUES(wa),
                wilayah = VALUES(wilayah),
                status = VALUES(status)");

        $stmtNoPass = $pdo->prepare("INSERT INTO staff_accounts (id, username, password, nama, role, bidang, wa, wilayah, status)
            VALUES (:id, :username, :password, :nama, :role, :bidang, :wa, :wilayah, :status)
            ON DUPLICATE KEY UPDATE 
                username = VALUES(username),
                nama = VALUES(nama),
                role = VALUES(role),
                bidang = VALUES(bidang),
                wa = VALUES(wa),
                wilayah = VALUES(wilayah),
                status = VALUES(status)");

        foreach ($items as $index => $s) {
            if (!is_array($s)) continue;
            $id = !empty($s['id']) ? trim((string)$s['id']) : 'STF-' . str_pad($index + 1, 2, '0', STR_PAD_LEFT);
            $username = !empty($s['username']) ? trim((string)$s['username']) : strtolower($id);
            $hasExplicitPass = !empty($s['password']);
            $rawPassword = $hasExplicitPass ? $s['password'] : 'petugas123';
            $password = password_get_info($rawPassword)['algo'] ? $rawPassword : password_hash($rawPassword, PASSWORD_DEFAULT);
            $nama = !empty($s['nama']) ? $s['nama'] : 'Nama Personil';
            $role = !empty($s['role']) ? $s['role'] : 'petugas';
            $bidang = !empty($s['bidang']) ? $s['bidang'] : 'Operasional';
            $wa = !empty($s['wa']) ? $s['wa'] : '';

            $wilayah = isset($s['wilayah']) ? $s['wilayah'] : [];
            $wilayahJson = is_string($wilayah) ? $wilayah : json_encode($wilayah);

            $status = !empty($s['status']) ? $s['status'] : 'Aktif';

            $targetStmt = $hasExplicitPass ? $stmtWithPass : $stmtNoPass;
            $targetStmt->execute([
                ':id' => $id,
                ':username' => $username,
                ':password' => $password,
                ':nama' => $nama,
                ':role' => $role,
                ':bidang' => $bidang,
                ':wa' => $wa,
                ':wilayah' => $wilayahJson,
                ':status' => $status
            ]);
        }

        $pdo->commit();

        echo json_encode([
            'status' => 'success',
            'message' => 'Data personil & penugasan wilayah berhasil disinkronkan ke database MySQL.',
            'count' => count($items)
        ]);
    } catch (Exception $e) {
        $pdo->rollBack();
        http_response_code(500);
        echo json_encode([
            'status' => 'error',
            'message' => 'Gagal menyimpan data personil: ' . $e->getMessage()
        ]);
    }
    exit;
}
