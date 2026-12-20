<?php
/**
 * API ENDPOINT REPORTS - SIMPEL UINSSC
 * Lokasi: api/reports.php
 * -------------------------------------------------------------
 * Menyediakan endpoint RESTful JSON untuk:
 * - GET: Mengambil seluruh laporan atau satu laporan spesifik via ?id=TRK-...
 * - POST: Membuat laporan baru (satuan) atau sinkronisasi (batch)
 * - PUT / PATCH: Memperbarui status, teknisi, atau catatan penanganan tiket
 * - DELETE: Menghapus laporan berdasarkan ID
 */

require_once __DIR__ . '/_security.php';
simpel_apply_security_headers('GET, POST, PUT, PATCH, DELETE, OPTIONS');

require_once __DIR__ . '/../config/database.php';

try {
    $pdo = getPdoConnection();
    // Pastikan kolom sla_hours tersedia untuk target SLA manual per laporan
    try {
        $colCheck = $pdo->query("SHOW COLUMNS FROM reports LIKE 'sla_hours'");
        if ($colCheck && !$colCheck->fetch()) {
            $pdo->exec("ALTER TABLE reports ADD COLUMN sla_hours INT NULL DEFAULT NULL AFTER urgensi");
        }
    } catch (Exception $colEx) {}
} catch (PDOException $e) {
    simpel_safe_error_response($e, 'Koneksi ke basis data gagal.', 500);
}

$method = $_SERVER['REQUEST_METHOD'];

// =============================================================
// GET: Mengambil Seluruh Laporan atau Satu Laporan Spesifik
// =============================================================
if ($method === 'GET') {
    $reportId = isset($_GET['id']) ? trim($_GET['id']) : '';
    $statusFilter = isset($_GET['status']) ? trim($_GET['status']) : '';

    try {
        if (!empty($reportId)) {
            $stmt = $pdo->prepare("SELECT * FROM reports WHERE id = :id LIMIT 1");
            $stmt->execute([':id' => $reportId]);
            $report = $stmt->fetch();

            if ($report) {
                $viewer = simpel_current_user();
                if (!$viewer) {
                    $rawName = trim((string)($report['namaPelapor'] ?? 'Pelapor'));
                    $parts = preg_split('/\s+/', $rawName);
                    $first = $parts[0] ?? 'Pelapor';
                    $report['namaPelapor'] = mb_substr($first, 0, 3) . '***';
                    $rawNim = (string)($report['nimNip'] ?? '');
                    $report['nimNip'] = strlen($rawNim) > 3 ? ('***' . substr($rawNim, -3)) : '***';
                    $report['kontakPelapor'] = '';
                }
                echo json_encode([
                    'status' => 'success',
                    'data' => $report
                ]);
            } else {
                http_response_code(404);
                echo json_encode([
                    'status' => 'error',
                    'message' => 'Laporan dengan kode tiket ' . htmlspecialchars($reportId) . ' tidak ditemukan.'
                ]);
            }
        } else {
            $authUser = simpel_require_auth(['user', 'admin', 'superadmin', 'petugas']);
            $role = strtolower((string)($authUser['role'] ?? 'user'));
            if (!empty($statusFilter)) {
                $stmt = $pdo->prepare("SELECT * FROM reports WHERE status = :status ORDER BY tanggalLapor DESC");
                $stmt->execute([':status' => $statusFilter]);
            } else {
                $stmt = $pdo->query("SELECT * FROM reports ORDER BY tanggalLapor DESC");
            }
            $reports = $stmt->fetchAll();

            if ($role === 'user') {
                $uid = strtolower(trim((string)($authUser['id'] ?? '')));
                $uname = strtolower(trim((string)($authUser['username'] ?? '')));
                $reports = array_map(function($rep) use ($uid, $uname) {
                    $repNim = strtolower(trim((string)($rep['nimNip'] ?? '')));
                    $isMine = ($uid !== '' && $repNim === $uid) || ($uname !== '' && $repNim === $uname);
                    $rep['isMine'] = $isMine;
                    if (!$isMine) {
                        $rawName = trim((string)($rep['namaPelapor'] ?? 'Pelapor'));
                        $parts = preg_split('/\s+/', $rawName);
                        $first = $parts[0] ?? 'Pelapor';
                        $rep['namaPelapor'] = mb_substr($first, 0, 3) . '***';
                        $rawNim = (string)($rep['nimNip'] ?? '');
                        $rep['nimNip'] = strlen($rawNim) > 3 ? ('***' . substr($rawNim, -3)) : '***';
                        $rep['kontakPelapor'] = '';
                    }
                    return $rep;
                }, $reports);
            }
            echo json_encode($reports);
        }
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode([
            'status' => 'error',
            'message' => 'Gagal membaca data dari database: ' . $e->getMessage()
        ]);
    }
    exit;
}

// =============================================================
// POST: Membuat Laporan Baru atau Sinkronisasi Data Laporan
// =============================================================
if ($method === 'POST') {
    $authUser = simpel_require_auth(['user', 'admin', 'superadmin', 'petugas']);
    $rawInput = file_get_contents('php://input');
    $inputData = json_decode($rawInput, true);

    if (!is_array($inputData)) {
        http_response_code(400);
        echo json_encode([
            'status' => 'error',
            'message' => 'Format payload JSON tidak valid.'
        ]);
        exit;
    }

    $action = isset($_GET['action']) ? trim($_GET['action']) : '';

    // Cek apakah payload berupa SATU LAPORAN BARU (objek asosiatif)
    $isSingleReport = isset($inputData['gedung']) || isset($inputData['deskripsi']) || isset($inputData['kategori']) || $action === 'create';

    if ($isSingleReport) {
        try {
            $id = !empty($inputData['id']) ? trim($inputData['id']) : ('TRK-' . date('Y') . '-' . str_pad((string)mt_rand(100, 999), 3, '0', STR_PAD_LEFT));
            $namaPelapor = trim($inputData['namaPelapor'] ?? 'Anonim');
            $nimNip = trim($inputData['nimNip'] ?? '-');
            $peranPelapor = trim($inputData['peranPelapor'] ?? 'Mahasiswa');
            $kontakPelapor = trim($inputData['kontakPelapor'] ?? '');
            $gedung = trim($inputData['gedung'] ?? '-');
            $ruangan = trim($inputData['ruangan'] ?? '-');
            $lat = trim($inputData['lat'] ?? '-6.735000');
            $lng = trim($inputData['lng'] ?? '108.533800');
            $kategori = trim($inputData['kategori'] ?? 'Umum');
            $urgensi = trim($inputData['urgensi'] ?? 'Sedang');
            $deskripsi = trim($inputData['deskripsi'] ?? '');
            $foto = trim($inputData['foto'] ?? '');
            $status = trim($inputData['status'] ?? 'Diajukan');
            $teknisi = trim($inputData['teknisi'] ?? 'Belum Ditunjuk');
            $catatanAdmin = trim($inputData['catatanAdmin'] ?? 'Laporan diterima oleh sistem.');
            $now = date('Y-m-d H:i:s');

            $sql = "INSERT INTO reports 
                (id, namaPelapor, nimNip, peranPelapor, kontakPelapor, gedung, ruangan, lat, lng, kategori, urgensi, deskripsi, foto, status, teknisi, catatanAdmin, tanggalLapor, tanggalUpdate) 
                VALUES 
                (:id, :namaPelapor, :nimNip, :peranPelapor, :kontakPelapor, :gedung, :ruangan, :lat, :lng, :kategori, :urgensi, :deskripsi, :foto, :status, :teknisi, :catatanAdmin, :tanggalLapor, :tanggalUpdate)
                ON DUPLICATE KEY UPDATE
                    status = VALUES(status),
                    teknisi = VALUES(teknisi),
                    catatanAdmin = VALUES(catatanAdmin),
                    tanggalUpdate = VALUES(tanggalUpdate)";

            $stmt = $pdo->prepare($sql);
            $stmt->execute([
                ':id'            => $id,
                ':namaPelapor'   => $namaPelapor,
                ':nimNip'        => $nimNip,
                ':peranPelapor'  => $peranPelapor,
                ':kontakPelapor' => $kontakPelapor,
                ':gedung'        => $gedung,
                ':ruangan'       => $ruangan,
                ':lat'           => $lat,
                ':lng'           => $lng,
                ':kategori'      => $kategori,
                ':urgensi'       => $urgensi,
                ':deskripsi'     => $deskripsi,
                ':foto'          => $foto,
                ':status'        => $status,
                ':teknisi'       => $teknisi,
                ':catatanAdmin'  => $catatanAdmin,
                ':tanggalLapor'  => $now,
                ':tanggalUpdate' => $now
            ]);

            http_response_code(201);
            echo json_encode([
                'status' => 'success',
                'message' => 'Laporan berhasil disimpan ke database.',
                'ticketId' => $id,
                'data' => [
                    'id' => $id,
                    'namaPelapor' => $namaPelapor,
                    'gedung' => $gedung,
                    'ruangan' => $ruangan,
                    'status' => $status,
                    'tanggalLapor' => $now
                ]
            ]);
        } catch (Exception $e) {
            http_response_code(500);
            echo json_encode([
                'status' => 'error',
                'message' => 'Gagal menyimpan laporan baru: ' . $e->getMessage()
            ]);
        }
        exit;
    }

    // Jika payload berupa ARRAY BANYAK LAPORAN (Sinkronisasi Admin)
    simpel_require_auth(['admin', 'superadmin']);
    try {
        $pdo->beginTransaction();

        $sql = "INSERT INTO reports 
            (id, namaPelapor, nimNip, peranPelapor, kontakPelapor, gedung, ruangan, lat, lng, kategori, urgensi, deskripsi, foto, status, teknisi, catatanAdmin, tanggalLapor, tanggalUpdate) 
            VALUES 
            (:id, :namaPelapor, :nimNip, :peranPelapor, :kontakPelapor, :gedung, :ruangan, :lat, :lng, :kategori, :urgensi, :deskripsi, :foto, :status, :teknisi, :catatanAdmin, :tanggalLapor, :tanggalUpdate)
            ON DUPLICATE KEY UPDATE
                namaPelapor = VALUES(namaPelapor),
                nimNip = VALUES(nimNip),
                peranPelapor = VALUES(peranPelapor),
                kontakPelapor = VALUES(kontakPelapor),
                gedung = VALUES(gedung),
                ruangan = VALUES(ruangan),
                lat = VALUES(lat),
                lng = VALUES(lng),
                kategori = VALUES(kategori),
                urgensi = VALUES(urgensi),
                deskripsi = VALUES(deskripsi),
                foto = VALUES(foto),
                status = VALUES(status),
                teknisi = VALUES(teknisi),
                catatanAdmin = VALUES(catatanAdmin),
                tanggalUpdate = VALUES(tanggalUpdate)";
        
        $stmt = $pdo->prepare($sql);

        foreach ($inputData as $row) {
            if (empty($row['id'])) continue;
            $stmt->execute([
                ':id'            => $row['id'],
                ':namaPelapor'   => $row['namaPelapor'] ?? '',
                ':nimNip'        => $row['nimNip'] ?? '',
                ':peranPelapor'  => $row['peranPelapor'] ?? 'Mahasiswa',
                ':kontakPelapor' => $row['kontakPelapor'] ?? '',
                ':gedung'        => $row['gedung'] ?? '',
                ':ruangan'       => $row['ruangan'] ?? '',
                ':lat'           => $row['lat'] ?? '-6.735000',
                ':lng'           => $row['lng'] ?? '108.533800',
                ':kategori'      => $row['kategori'] ?? '',
                ':urgensi'       => $row['urgensi'] ?? 'Sedang',
                ':deskripsi'     => $row['deskripsi'] ?? '',
                ':foto'          => $row['foto'] ?? '',
                ':status'        => $row['status'] ?? 'Diajukan',
                ':teknisi'       => $row['teknisi'] ?? 'Belum Ditunjuk',
                ':catatanAdmin'  => $row['catatanAdmin'] ?? '',
                ':tanggalLapor'  => $row['tanggalLapor'] ?? date('Y-m-d H:i:s'),
                ':tanggalUpdate' => $row['tanggalUpdate'] ?? date('Y-m-d H:i:s')
            ]);
        }

        $pdo->commit();
        echo json_encode([
            'status' => 'success',
            'message' => 'Seluruh data laporan berhasil disinkronkan ke MySQL.',
            'total'   => count($inputData)
        ]);
    } catch (Exception $e) {
        $pdo->rollBack();
        http_response_code(500);
        echo json_encode([
            'status' => 'error',
            'message' => 'Gagal sinkronisasi data ke MySQL: ' . $e->getMessage()
        ]);
    }
    exit;
}

// =============================================================
// PUT / PATCH: Update Status & Disposisi Tiket Tertentu
// =============================================================
if ($method === 'PUT' || $method === 'PATCH') {
    simpel_require_auth(['admin', 'superadmin', 'petugas']);
    $rawInput = file_get_contents('php://input');
    $inputData = json_decode($rawInput, true);

    if (empty($inputData['id'])) {
        http_response_code(400);
        echo json_encode([
            'status' => 'error',
            'message' => 'Parameter ID tiket (id) wajib disertakan.'
        ]);
        exit;
    }

    try {
        $id = trim($inputData['id']);
        $fields = [];
        $params = [':id' => $id];

        if (isset($inputData['status'])) {
            $fields[] = 'status = :status';
            $params[':status'] = trim($inputData['status']);
        }
        if (isset($inputData['teknisi'])) {
            $fields[] = 'teknisi = :teknisi';
            $params[':teknisi'] = trim($inputData['teknisi']);
        }
        if (isset($inputData['catatanAdmin'])) {
            $fields[] = 'catatanAdmin = :catatanAdmin';
            $params[':catatanAdmin'] = trim($inputData['catatanAdmin']);
        }
        if (isset($inputData['urgensi'])) {
            $fields[] = 'urgensi = :urgensi';
            $params[':urgensi'] = trim($inputData['urgensi']);
        }
        if (array_key_exists('slaHours', $inputData)) {
            $rawSla = $inputData['slaHours'];
            $slaVal = ($rawSla !== null && $rawSla !== '' && intval($rawSla) > 0) ? intval($rawSla) : null;
            $fields[] = 'sla_hours = :sla_hours';
            $params[':sla_hours'] = $slaVal;
        }

        $fields[] = 'tanggalUpdate = :tanggalUpdate';
        $params[':tanggalUpdate'] = date('Y-m-d H:i:s');

        if (empty($fields)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'Tidak ada kolom yang diperbarui.']);
            exit;
        }

        $sql = "UPDATE reports SET " . implode(', ', $fields) . " WHERE id = :id";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);

        echo json_encode([
            'status' => 'success',
            'message' => "Tiket {$id} berhasil diperbarui di database."
        ]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode([
            'status' => 'error',
            'message' => 'Gagal memperbarui tiket: ' . $e->getMessage()
        ]);
    }
    exit;
}

// =============================================================
// DELETE: Hapus Laporan Berdasarkan ID
// =============================================================
if ($method === 'DELETE') {
    simpel_require_auth(['admin', 'superadmin']);
    $id = isset($_GET['id']) ? trim($_GET['id']) : '';
    if (empty($id)) {
        $raw = json_decode(file_get_contents('php://input'), true);
        $id = $raw['id'] ?? '';
    }

    if (empty($id)) {
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => 'ID laporan tidak disertakan.']);
        exit;
    }

    try {
        // Ambil data foto untuk dibersihkan dari penyimpanan jika ada
        $stmtFoto = $pdo->prepare("SELECT foto FROM reports WHERE id = :id LIMIT 1");
        $stmtFoto->execute([':id' => $id]);
        $rowFoto = $stmtFoto->fetch();
        if ($rowFoto && !empty($rowFoto['foto'])) {
            $fotoPath = $rowFoto['foto'];
            if (strpos($fotoPath, 'uploads/') !== false) {
                $uploadsRoot = realpath(dirname(__DIR__) . '/uploads');
                $cleanRel = ltrim(preg_replace('/^(\.\.\/)+/', '', $fotoPath), '/');
                $absFoto = realpath(dirname(__DIR__) . '/' . $cleanRel);
                if ($uploadsRoot && $absFoto && strpos($absFoto, $uploadsRoot . DIRECTORY_SEPARATOR) === 0 && is_file($absFoto)) {
                    @unlink($absFoto);
                }
            }
        }

        $stmt = $pdo->prepare("DELETE FROM reports WHERE id = :id");
        $stmt->execute([':id' => $id]);
        echo json_encode([
            'status' => 'success',
            'message' => "Laporan {$id} berhasil dihapus dari database."
        ]);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode([
            'status' => 'error',
            'message' => 'Gagal menghapus laporan: ' . $e->getMessage()
        ]);
    }
    exit;
}

// Method Not Allowed
http_response_code(405);
echo json_encode([
    'status' => 'error',
    'message' => 'Metode HTTP tidak diizinkan.'
]);
