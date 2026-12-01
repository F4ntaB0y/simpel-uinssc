-- ====================================================================
-- SKEMA DATABASE MYSQL UNTUK LARAGON - SISTEM PENGADUAN SIMPEL-UINSSC
-- Kerja Praktik 2026 - UIN Siber Syekh Nurjati Cirebon
-- ====================================================================

CREATE DATABASE IF NOT EXISTS db_simpel_uinssc CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE db_simpel_uinssc;

-- --------------------------------------------------------------------
-- 1. TABEL PENGADUAN LAPORAN SARPRAS (REPORTS)
-- --------------------------------------------------------------------
DROP TABLE IF EXISTS reports;

CREATE TABLE reports (
    id VARCHAR(50) NOT NULL PRIMARY KEY,
    namaPelapor VARCHAR(100) NOT NULL,
    nimNip VARCHAR(50) NOT NULL,
    peranPelapor VARCHAR(50) DEFAULT 'Mahasiswa',
    kontakPelapor VARCHAR(50) DEFAULT '',
    gedung VARCHAR(150) NOT NULL,
    ruangan VARCHAR(150) NOT NULL,
    lat VARCHAR(50) DEFAULT '-6.735000',
    lng VARCHAR(50) DEFAULT '108.533800',
    kategori VARCHAR(100) NOT NULL,
    urgensi VARCHAR(50) DEFAULT 'Sedang',
    deskripsi TEXT NOT NULL,
    foto LONGTEXT NULL,
    status VARCHAR(50) DEFAULT 'Diajukan',
    teknisi VARCHAR(100) DEFAULT 'Belum Ditunjuk',
    catatanAdmin TEXT NULL,
    tanggalLapor DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    tanggalUpdate DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Tabel reports dimulai bersih tanpa data dummy bawaan.

-- --------------------------------------------------------------------
-- 2. TABEL MANAJEMEN AKUN ADMIN, PETUGAS & MITRA (DENGAN PENUGASAN WILAYAH)
-- --------------------------------------------------------------------
DROP TABLE IF EXISTS staff_accounts;

CREATE TABLE staff_accounts (
    id VARCHAR(50) NOT NULL PRIMARY KEY,
    username VARCHAR(100) NULL,
    password VARCHAR(100) NULL,
    nama VARCHAR(150) NOT NULL,
    role ENUM('admin', 'petugas', 'mitra') NOT NULL DEFAULT 'petugas',
    bidang VARCHAR(150) NOT NULL,
    wa VARCHAR(50) NOT NULL,
    wilayah TEXT NULL COMMENT 'JSON array kode zona wilayah tugas staff',
    status ENUM('Aktif', 'Nonaktif') NOT NULL DEFAULT 'Aktif',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Akun Admin Utama yang sinkron dengan portal login (tanpa data teknisi/mitra dummy)
INSERT INTO staff_accounts (id, username, password, nama, role, bidang, wa, wilayah, status) VALUES
('ADM-01', 'admin', 'UinsscAdmin#2026', 'Administrator Sarpras', 'admin', 'Pengelola Sarana & Prasarana Kampus', '081234560000', '["kampus_utama","gedung_cyber","gedung_seberang","pascasarjana_mahad","area_saladara"]', 'Aktif');

-- --------------------------------------------------------------------
-- 3. TABEL WILAYAH KAWASAN KAMPUS & BATAS GEOFENCING (CAMPUS_ZONES)
-- --------------------------------------------------------------------
DROP TABLE IF EXISTS campus_zones;

CREATE TABLE campus_zones (
    id VARCHAR(50) NOT NULL PRIMARY KEY,
    key_code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    short_name VARCHAR(100) NOT NULL,
    color VARCHAR(30) NOT NULL DEFAULT '#10b981',
    icon VARCHAR(50) NOT NULL DEFAULT 'fa-building-columns',
    desc_info TEXT NULL,
    polygon_coordinates LONGTEXT NOT NULL COMMENT 'JSON array koordinat [[lat, lng], ...]',
    status ENUM('Aktif', 'Nonaktif') NOT NULL DEFAULT 'Aktif',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Seed Data 5 Kawasan Resmi Kampus UINSSC Beserta Polygon Geofencing
INSERT INTO campus_zones (id, key_code, name, short_name, color, icon, desc_info, polygon_coordinates) VALUES
('ZONE-01', 'kampus_utama', 'Kawasan Kampus Utama', 'Kampus Utama', '#10b981', 'fa-building-columns', 'Gedung Rektorat, ICT Center, FITK, FUAD, FSEI, Perpus Pusat', '[[-6.7335, 108.5320], [-6.7335, 108.5355], [-6.7370, 108.5355], [-6.7370, 108.5320]]'),
('ZONE-02', 'gedung_cyber', 'Kawasan Gedung Cyber', 'Gedung Cyber', '#06b6d4', 'fa-laptop-code', 'Smart Classrooms, Data Center, Multimedia Lab, Cyber Security Center', '[[-6.7360, 108.5305], [-6.7360, 108.5325], [-6.7385, 108.5325], [-6.7385, 108.5305]]'),
('ZONE-03', 'gedung_seberang', 'Kawasan Kampus Sebrang', 'Kampus Sebrang', '#a855f7', 'fa-school', 'Fasilitas perkuliahan, ruang ormawa, student center seberang jalan utama', '[[-6.7350, 108.5315], [-6.7350, 108.5332], [-6.7375, 108.5332], [-6.7375, 108.5315]]'),
('ZONE-04', 'pascasarjana_mahad', 'Kawasan Pascasarjana & Mahad', 'Pascasarjana & Mahad', '#f59e0b', 'fa-mosque', 'Gedung Pascasarjana, Asrama Ma\'had Al-Jami\'ah, Masjid Kampus', '[[-6.7338, 108.5298], [-6.7338, 108.5318], [-6.7362, 108.5318], [-6.7362, 108.5298]]'),
('ZONE-05', 'area_saladara', 'Kawasan Lab Saladara', 'Lab Saladara', '#ec4899', 'fa-flask-vial', 'Fasilitas Kampus 2 Saladara, Kebun Riset Agrotek, Laboratorium Terbuka', '[[-6.7420, 108.5235], [-6.7420, 108.5275], [-6.7460, 108.5275], [-6.7460, 108.5235]]');

-- --------------------------------------------------------------------
-- 4. TABEL KATEGORI FASILITAS DINAMIS (CATEGORIES)
-- --------------------------------------------------------------------
DROP TABLE IF EXISTS categories;

CREATE TABLE categories (
    id VARCHAR(50) NOT NULL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    icon VARCHAR(50) NOT NULL DEFAULT 'fa-wrench',
    color VARCHAR(30) NOT NULL DEFAULT '#005a36',
    sla_hours INT NOT NULL DEFAULT 24,
    deskripsi VARCHAR(255) NULL,
    status ENUM('Aktif', 'Nonaktif') NOT NULL DEFAULT 'Aktif',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Seed Data Kategori Fasilitas Kampus
INSERT INTO categories (id, name, icon, color, sla_hours, deskripsi, status) VALUES
('CAT-01', 'AC & Pendingin', 'fa-snowflake', '#06b6d4', 24, 'Perbaikan unit AC, split duct, kompresor dan kebocoran freon', 'Aktif'),
('CAT-02', 'Kelistrikan & Lampu', 'fa-bolt', '#f59e0b', 12, 'Lampu ruangan, panel MCB, stop kontak, kabel korsleting', 'Aktif'),
('CAT-03', 'Proyektor & Sound System', 'fa-video', '#8b5cf6', 24, 'Proyektor kelas, layar motorized, mic wireless, mixer audio', 'Aktif'),
('CAT-04', 'Sanitasi & Toilet', 'fa-faucet-drip', '#10b981', 12, 'Kran air, closet, wastafel, saluran pembuangan mampet', 'Aktif'),
('CAT-05', 'Jaringan & Internet', 'fa-wifi', '#3b82f6', 6, 'Access Point WiFi, kabel LAN, switch hub, koneksi internet lambat', 'Aktif'),
('CAT-06', 'Bangunan & Infrastruktur', 'fa-building', '#64748b', 48, 'Plafon rusak, ubin keramik pecah, rembesan atap, cat mengelupas', 'Aktif'),
('CAT-07', 'Pintu & Jendela', 'fa-door-open', '#d97706', 24, 'Engsel pintu rusak, handel macet, kaca jendela retak, kunci patah', 'Aktif');

-- --------------------------------------------------------------------
-- 5. TABEL AUDIT LOG & REKAMAN SURVEILLANCE KEAMANAN (AUDIT_LOGS)
-- --------------------------------------------------------------------
DROP TABLE IF EXISTS audit_logs;

CREATE TABLE audit_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    action_type VARCHAR(50) NOT NULL,
    actor_name VARCHAR(100) NOT NULL,
    actor_role VARCHAR(50) NOT NULL,
    target_id VARCHAR(50) NULL,
    description TEXT NOT NULL,
    ip_address VARCHAR(50) DEFAULT '127.0.0.1',
    user_agent TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- --------------------------------------------------------------------
-- 6. TABEL PENGATURAN TATA LETAK & SISTEM (SITE_SETTINGS)
-- --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS site_settings (
    key_name VARCHAR(100) NOT NULL PRIMARY KEY,
    value_json LONGTEXT NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
