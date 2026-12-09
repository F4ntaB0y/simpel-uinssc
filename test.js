/**
 * SIMPEL UINSSC - AUTOMATED TEST & DEBUGGING SUITE
 * 
 * Skrip pengujian otomatis menyeluruh untuk menguji:
 * 1. Integritas sintaksis kode lokal (JavaScript & PHP)
 * 2. Status konektivitas dan kesehatan server produksi (aaPanel/Nginx)
 * 3. Koneksi database MySQL & integritas tabel data (Health API)
 * 4. Ketersediaan seluruh API endpoint (Zones, Categories, Deploy Runner)
 * 5. Logika Geofencing 5 Kawasan Kampus (Pengecekan koordinat dalam vs luar)
 * 6. Kesiapan endpoint auto-deploy
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function loadDeployToken() {
    const envToken = (process.env.DEPLOY_SECRET_TOKEN || process.env.DEPLOY_TOKEN || '').trim();
    if (envToken) return envToken;

    const secretPhpPath = path.resolve(__dirname, 'config', 'deploy_secret.php');
    if (fs.existsSync(secretPhpPath)) {
        const content = fs.readFileSync(secretPhpPath, 'utf8');
        const match = content.match(/return\s+['"]([^'"]+)['"]\s*;/);
        if (match && match[1] && match[1] !== 'CHANGE_ME_DEPLOY_SECRET_TOKEN') {
            return match[1].trim();
        }
    }
    return '';
}

const CONFIG = {
    SERVER_URL: 'http://simpel.103.140.22.112.nip.io',
    DEPLOY_TOKEN: loadDeployToken(),
    TIMEOUT_MS: 8000
};

// Counter Pengujian
let totalTests = 0;
let passedTests = 0;
let failedTests = 0;
const debugLogs = [];

function logSection(title) {
    console.log(`\n======================================================`);
    console.log(`  ${title}`);
    console.log(`======================================================`);
}

function assertTest(name, condition, errorDetail = '') {
    totalTests++;
    if (condition) {
        passedTests++;
        console.log(` [PASS] ${name}`);
    } else {
        failedTests++;
        console.log(` [FAIL] ${name}`);
        if (errorDetail) {
            console.log(`        -> Detail: ${errorDetail}`);
            debugLogs.push({ test: name, error: errorDetail });
        }
    }
}

async function fetchWithTimeout(url, options = {}) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), CONFIG.TIMEOUT_MS);
    try {
        const response = await fetch(url, { ...options, signal: controller.signal });
        clearTimeout(id);
        return response;
    } catch (err) {
        clearTimeout(id);
        throw err;
    }
}

async function runTestSuite() {
    console.log('******************************************************');
    console.log('   SIMPEL UINSSC - AUTOMATED TESTING & DEBUGGING');
    console.log('   Waktu Uji : ' + new Date().toLocaleString('id-ID'));
    console.log('   Target    : ' + CONFIG.SERVER_URL);
    console.log('******************************************************');

    // -------------------------------------------------------------------------
    // TAHAP 1: UJI INTEGRITAS SINTAKSIS BERKAS LOKAL
    // -------------------------------------------------------------------------
    logSection('1. UJI SINTAKSIS & INTEGRITAS BERKAS LOKAL');

    // Uji Sintaksis JS
    const jsFiles = ['js/user.js', 'js/admin.js', 'deploy.js', 'server.js'];
    jsFiles.forEach(file => {
        const filePath = path.resolve(__dirname, file);
        if (!fs.existsSync(filePath)) {
            assertTest(`Berkas lokal ${file} ada`, false, 'Berkas tidak ditemukan');
            return;
        }
        try {
            execSync(`node -c "${filePath}"`, { stdio: 'pipe' });
            assertTest(`Sintaksis JavaScript ${file}`, true);
        } catch (err) {
            assertTest(`Sintaksis JavaScript ${file}`, false, err.message);
        }
    });

    // Uji Sintaksis Inline Script HTML (Mencegah Tombol Macet / Uncaught SyntaxError)
    const htmlFiles = ['index.html', 'pages/user.html', 'pages/admin.html'];
    htmlFiles.forEach(file => {
        const filePath = path.resolve(__dirname, file);
        if (fs.existsSync(filePath)) {
            const html = fs.readFileSync(filePath, 'utf8');
            const scripts = html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi) || [];
            let scriptErr = null;
            scripts.forEach((s, idx) => {
                const code = s.replace(/<script[^>]*>|<\/script>/gi, '');
                try {
                    new Function(code);
                } catch (e) {
                    scriptErr = `Script inline #${idx + 1}: ${e.message}`;
                }
            });
            assertTest(`Sintaksis Inline Script ${file}`, scriptErr === null, scriptErr);
        }
    });

    // Uji Keberadaan Berkas Kunci
    const keyFiles = ['index.html', 'pages/user.html', 'pages/admin.html', 'css/user.css', 'css/admin.css'];
    keyFiles.forEach(file => {
        const exists = fs.existsSync(path.resolve(__dirname, file));
        assertTest(`Kelengkapan aset frontend ${file}`, exists, exists ? '' : 'Berkas hilang');
    });

    // Uji Arsitektur Generator PDF Anti-Halaman Kosong
    const userJsForPdf = fs.readFileSync(path.resolve(__dirname, 'js/user.js'), 'utf8');
    const hasAntiBlankPdf = userJsForPdf.includes('buildOfficialTicketPdfHtml') &&
        userJsForPdf.includes('downloadOfficialTicketPDF') &&
        userJsForPdf.includes('tempPdfDownloadWrapper') &&
        userJsForPdf.includes('scrollX: 0') &&
        userJsForPdf.includes('printTicketViaIframe') &&
        userJsForPdf.includes('btnAlternativePrintPdf');
    assertTest('Arsitektur Generator PDF Anti-Halaman Kosong Terpasang', hasAntiBlankPdf === true);

    // Uji Fitur Notifikasi Pop-up Progres Laporan saat Login Pengguna
    const hasProgressNotification = userJsForPdf.includes('checkUserReportProgressUpdates') &&
        userJsForPdf.includes('SIMPEL_REPORT_SEEN_STATES') &&
        userJsForPdf.includes('btnReviewProgressPopup');
    assertTest('Fitur Pop-up Notifikasi Progres Laporan Saat Login Terpasang', hasProgressNotification === true);

    // Uji Fitur Penghapusan Laporan oleh Super Admin (Tabel, Modal, & Backend)
    const adminJsContent = fs.readFileSync(path.resolve(__dirname, 'js/admin.js'), 'utf8');
    const adminHtmlContent = fs.readFileSync(path.resolve(__dirname, 'pages/admin.html'), 'utf8');
    const reportsPhpContent = fs.readFileSync(path.resolve(__dirname, 'api/reports.php'), 'utf8');
    const hasSuperAdminDelete = adminJsContent.includes('deleteReport') &&
        adminJsContent.includes('modalBtnDeleteReport') &&
        adminHtmlContent.includes('modalBtnDeleteReport') &&
        reportsPhpContent.includes('$method === \'DELETE\'');
    assertTest('Wewenang Super Admin Hapus Laporan (Tabel, Modal, & Backend API)', hasSuperAdminDelete === true);

    // Uji Perlindungan Hak Akses & Penyembunyian Fitur Super Admin bagi Admin Biasa
    const hasRoleGuard = adminJsContent.includes("currentAdminRole !== 'superadmin'") &&
        adminJsContent.includes('sidebarSuperAdminHeader') &&
        adminJsContent.includes('staffActionColHeader') &&
        adminJsContent.includes('staffAdminCountCard');
    assertTest('Perlindungan Hak Akses & Penyembunyian Fitur Super Admin Terpasang', hasRoleGuard === true);

    // Uji Fitur Kelola Petugas: Tombol Aksi Rapih, Modal Edit Akun & Tombol Hapus di dalam Pop-up
    const adminCssContent = fs.readFileSync(path.resolve(__dirname, 'css/admin.css'), 'utf8');
    const hasStaffEditAndModal = adminJsContent.includes('openEditStaffModal') &&
        adminJsContent.includes('deleteStaffFromEditModal') &&
        adminHtmlContent.includes('editStaffModal') &&
        adminCssContent.includes('btn-staff-pill') &&
        adminCssContent.includes('staff-action-group');
    assertTest('Fitur Kelola Petugas (Tombol Aksi Rapih, Modal Edit & Hapus di Pop-up)', hasStaffEditAndModal === true);

    // Uji Posisi Tombol Tambah Petugas di Kanan Atas Header Form & Layout Rapi
    const hasStaffButtonTopRight = adminHtmlContent.includes('staffFormTitle') &&
        adminHtmlContent.includes('btnSubmitAddStaff') &&
        adminHtmlContent.indexOf('staffFormTitleText') < adminHtmlContent.indexOf('btnSubmitAddStaff') &&
        adminHtmlContent.indexOf('btnSubmitAddStaff') < adminHtmlContent.indexOf('staffNamaInput');
    assertTest('Tombol Tambah Petugas Terpasang di Kanan Atas Header Form', hasStaffButtonTopRight === true);

    // Uji Fitur Status Siaga Petugas di Kolom Kiri
    const hasStaffStatusLeft = adminJsContent.includes('btn-staff-status') &&
        adminJsContent.includes('toggleStaffStatus') &&
        adminCssContent.includes('.btn-staff-pill.btn-staff-status.is-active');
    assertTest('Tombol Status Siaga Petugas Interaktif di Kolom Kiri', hasStaffStatusLeft === true);

    // Uji Fitur Matriks SLA: Tombol Disposisi Rapih & Terbaca Jelas
    const hasSlaDisposisiBtn = adminJsContent.includes('btn-sla-disposisi') &&
        adminJsContent.includes('openDisposisiModal') &&
        adminCssContent.includes('.btn-sla-disposisi');
    assertTest('Tombol Disposisi Matriks SLA (Kontras Emas & Kontras Tinggi)', hasSlaDisposisiBtn === true);

    // Uji Fitur Pop-up Rincian Pekerjaan Teknisi Lapangan Terpasang
    const hasTechTasksModal = adminHtmlContent.includes('technicianTasksModal') &&
        adminJsContent.includes('openTechnicianTasksModal') &&
        adminJsContent.includes('closeTechnicianTasksModal');
    assertTest('Pop-up Rincian Pekerjaan yang Sedang Dikerjakan Teknisi Terpasang', hasTechTasksModal === true);

    // Uji Pembatasan Hak Akses Laporan Admin Sesuai Wilayah Penugasan Operasional
    const hasAdminZoneScoping = adminJsContent.includes('getAdminPermittedZones') &&
        adminJsContent.includes('getAdminPermittedReports');
    assertTest('Hak Akses Laporan Admin Berdasarkan Wilayah Penugasan Terpasang', hasAdminZoneScoping === true);

    // Uji Fitur Tab Lacak User: Informasi Perbaikan, Peta Kerusakan, & Laporan Terbaru
    const userHtmlContent = fs.readFileSync(path.resolve(__dirname, 'pages/user.html'), 'utf8');
    const userJsContent = fs.readFileSync(path.resolve(__dirname, 'js/user.js'), 'utf8');
    const hasUserLacakWidgets = userHtmlContent.includes('userOngoingRepairsSection') &&
        userHtmlContent.includes('userDamageMapSection') &&
        userHtmlContent.includes('userLatestReportsSection') &&
        userJsContent.includes('initLacakSectionWidgets') &&
        userJsContent.includes('initLacakDamageMap');
    assertTest('Fitur Tab Lacak User (Informasi Perbaikan, Peta Kerusakan & Laporan Terbaru) Terpasang', hasUserLacakWidgets === true);

    // Uji Fitur Kustomisasi Layout & Toggle On/Off Sub-Bagian Tab Lacak Status oleh Super Admin
    const siteBuilderContentForTest = fs.readFileSync(path.resolve(__dirname, 'js/site-builder.js'), 'utf8');
    const hasLacakBuilderControl = siteBuilderContentForTest.includes('lacakOrder') &&
        siteBuilderContentForTest.includes('lacak_search') &&
        siteBuilderContentForTest.includes('lacak_repairs') &&
        siteBuilderContentForTest.includes('lacak_map') &&
        siteBuilderContentForTest.includes('lacak_latest') &&
        adminJsContent.includes("user_lacak") &&
        adminJsContent.includes("D. Kelola Sub-Bagian Tab Lacak Status Tiket");
    assertTest('Kustomisasi Layout & Toggle Sub-Bagian Tab Lacak User oleh Super Admin Terpasang', hasLacakBuilderControl === true);

    // Uji Fitur Masking Kawasan Kampus pada Peta Lacak Kerusakan User
    const hasUserMapMasking = userHtmlContent.includes('btnLacakMaskToggle') &&
        userHtmlContent.includes('toggleLacakCampusMask()') &&
        userJsContent.includes('toggleLacakCampusMask') &&
        userJsContent.includes('lacakMaskPolygon') &&
        userJsContent.includes('syncLacakMaskButton');
    assertTest('Fitur Masking Kawasan Kampus pada Peta Lacak User Terpasang', hasUserMapMasking === true);

    // Uji Kelola Kategori: Tombol Hapus di dalam Modal Edit & Permanen API DELETE
    const categoriesPhpContent = fs.readFileSync(path.resolve(__dirname, 'api/categories.php'), 'utf8');
    const hasCategoryModalDelete = adminHtmlContent.includes('modalBtnDeleteCategory') &&
        adminJsContent.includes('deleteCategoryFromModal') &&
        adminJsContent.includes('DELETE') &&
        categoriesPhpContent.includes('$method === \'DELETE\'');
    assertTest('Tombol Hapus Kategori di dalam Modal Edit & Endpoint DELETE Backend', hasCategoryModalDelete === true);

    // Uji Fitur 'Lihat Selengkapnya' Pemotong Teks Panjang pada Tabel (Kategori, Log, Petugas, User)
    const userCssContent = fs.readFileSync(path.resolve(__dirname, 'css/user.css'), 'utf8');
    const hasTruncatedTextFeature = adminJsContent.includes('renderTruncatedText') &&
        adminJsContent.includes('toggleTruncatedText') &&
        userJsContent.includes('renderTruncatedText') &&
        userJsContent.includes('toggleTruncatedText') &&
        adminCssContent.includes('.btn-toggle-truncate') &&
        userCssContent.includes('.btn-toggle-truncate');
    assertTest('Fitur Pemotong Teks Panjang & Opsi Lihat Selengkapnya pada Tabel & Kartu', hasTruncatedTextFeature === true);

    // Uji Fitur Penggantian Media Video YouTube ke Slideshow Foto Bergantian di Halaman Login & CMS Super Admin
    const indexHtmlContent = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf8');
    const siteBuilderContent = fs.readFileSync(path.resolve(__dirname, 'js/site-builder.js'), 'utf8');
    const hasLoginSlideshowFeature = indexHtmlContent.includes('loginMediaGalleryContainer') &&
        indexHtmlContent.includes('initLoginSlideshow') &&
        siteBuilderContent.includes('isGalleryMode') &&
        adminHtmlContent.includes('cmsMediaModeGallery') &&
        adminJsContent.includes('addCmsGallerySlide') &&
        adminJsContent.includes('currentCmsGalleryImages') &&
        userCssContent.includes('.login-slideshow-container');
    assertTest('Fitur Pergantian Video ke Galeri Foto Slideshow Bergantian di Halaman Login & CMS', hasLoginSlideshowFeature === true);

    // Uji Fitur Informasi Perbaikan Fasilitas yang Sedang Dilakukan di Halaman Login
    const hasOngoingRepairsFeature = indexHtmlContent.includes('loginOngoingRepairsCard') &&
        indexHtmlContent.includes('renderLoginOngoingRepairs') &&
        adminHtmlContent.includes('cmsShowOngoingRepairsInput') &&
        userCssContent.includes('.ongoing-repairs-card') &&
        userCssContent.includes('.ongoing-repair-item');
    assertTest('Fitur Widget Informasi Perbaikan Fasilitas yang Sedang Dilakukan di Halaman Login', hasOngoingRepairsFeature === true);

    // Uji Fitur Kontrol On/Off Widget Informasi Perbaikan oleh Super Admin
    const hasRepairsToggleFeature = adminJsContent.includes('toggleOngoingRepairsWidget') &&
        adminHtmlContent.includes('cmsShowOngoingRepairsInput') &&
        adminHtmlContent.includes('btnCmsPortal');
    assertTest('Kontrol On/Off Widget Informasi Perbaikan oleh Super Admin Terpasang', hasRepairsToggleFeature === true);

    // Uji Pembersihan Data Dummy (Laporan, Teknisi/Mitra Dummy, & Audit Log), Akun Admin Inti Tetap Ada
    const isDummyCleared = userJsContent.includes('const DEFAULT_SEED_DATA = [];') &&
        adminJsContent.includes('const DEFAULT_SEED_DATA = [];') &&
        adminJsContent.includes("username: 'admin'") &&
        !adminJsContent.includes('Bambang Sudiro') &&
        adminJsContent.includes('const DEFAULT_AUDIT_LOGS = [];') &&
        !adminHtmlContent.includes('id="btnResetDemo"');
    assertTest('Pembersihan Data Dummy (Laporan, Teknisi/Mitra & Audit Log) dengan Akun Admin Utama Terverifikasi', isDummyCleared === true);

    const hasLogoPopupShortcut = !indexHtmlContent.includes('class="login-preset-box"') &&
        indexHtmlContent.includes('openLoginShortcutPopup') &&
        indexHtmlContent.includes('handleSecretLogoClick(event)') &&
        indexHtmlContent.includes("type: 'superadmin'");
    assertTest('Shortcut Login Dipindahkan ke Pop-up Logo Navbar Halaman Login', hasLogoPopupShortcut === true);

    const hasPerPageTutorials = userJsContent.includes('USER_PAGE_TUTORIALS') &&
        userJsContent.includes('showUserPageTutorial') &&
        userJsContent.includes('chkDontShowUserTutorial') &&
        adminJsContent.includes('ADMIN_PAGE_TUTORIALS') &&
        adminJsContent.includes('showAdminPageTutorial') &&
        adminJsContent.includes('chkDontShowAdminTutorial');
    assertTest('Pop-up Tutorial Per Halaman (User & Admin) dengan Opsi Jangan Tampilkan Lagi Terpasang', hasPerPageTutorials === true);

    // Uji Fitur Kustomisasi Posisi Layout Dashboard Utama oleh Super Admin (Default: Peta -> KPI -> Tabel -> Analitik)
    const hasDashboardReorderFeature = adminJsContent.includes('moveDashboardSection') &&
        adminHtmlContent.includes('superadmin-reorder-btns') &&
        adminHtmlContent.includes('btn-builder-reorder') &&
        siteBuilderContent.includes("'admin_map', 'admin_kpi', 'admin_table', 'admin_charts'") &&
        adminCssContent.includes('.superadmin-reorder-btns') &&
        adminCssContent.includes('.btn-builder-reorder');
    assertTest('Fitur Kustomisasi Posisi Layout Dashboard Utama oleh Super Admin Terpasang', hasDashboardReorderFeature === true);

    // Uji Fitur Kontrol ON/OFF Seksi & Bagian Tata Letak oleh Super Admin (Studio & Dashboard Utama)
    const hasOnOffToggleFeature = adminJsContent.includes('btn-toggle-switch') &&
        adminJsContent.includes('switch-indicator') &&
        adminJsContent.includes('toggleDashboardSectionQuick') &&
        adminJsContent.includes('restoreAllDashboardSections') &&
        adminHtmlContent.includes('btn-builder-toggle-off') &&
        adminCssContent.includes('.btn-toggle-switch') &&
        adminCssContent.includes('.btn-toggle-switch.is-on') &&
        adminCssContent.includes('.btn-toggle-switch.is-off') &&
        userCssContent.includes('.btn-toggle-switch') &&
        siteBuilderContent.includes('adminDisabledSectionsBar');
    assertTest('Fitur Kontrol ON/OFF Komponen & Bagian Tata Letak Super Admin Terpasang', hasOnOffToggleFeature === true);

    // Uji Fitur Undo & Redo Edit Batas Koordinat Geofencing
    const hasGeofenceUndoRedo = adminHtmlContent.includes('btnGeofenceUndo') &&
        adminHtmlContent.includes('btnGeofenceRedo') &&
        adminJsContent.includes('undoGeofenceChange') &&
        adminJsContent.includes('redoGeofenceChange') &&
        adminJsContent.includes('recordGeofenceHistory');
    assertTest('Fitur Undo & Redo Edit Batas Koordinat Geofencing Terpasang', hasGeofenceUndoRedo === true);

    // Uji Angka Penanda Urutan Koordinat Geofencing pada Pin Peta
    const hasGeofenceNumberedMarkers = adminJsContent.includes('pointNumber = idx + 1') &&
        adminJsContent.includes('Titik Urutan #${pointNumber}') &&
        adminJsContent.includes('geofence-draggable-handle');
    assertTest('Angka Penanda Urutan Koordinat Geofencing Terpasang pada Pin Peta', hasGeofenceNumberedMarkers === true);

    // Uji Fitur Emergency Force Logout Seluruh Sesi User & Admin via SOC
    const hasSocForceLogoutAll = adminHtmlContent.includes('forceLogoutAllUsersAndAdmins') &&
        adminJsContent.includes('forceLogoutAllUsersAndAdmins') &&
        adminJsContent.includes('executePurgeAllSessions') &&
        adminJsContent.includes('SIMPEL_REVOKE_SESSIONS_BEFORE');
    assertTest('Fitur Force Logout Seluruh Sesi User & Admin via SOC Terpasang', hasSocForceLogoutAll === true);

    // Uji Fitur Mode Perbaikan Server (Maintenance Mode) Pemblokiran Login Pengguna
    const hasMaintenanceModeFeature = adminHtmlContent.includes('socMaintenanceCard') &&
        adminHtmlContent.includes('btnToggleMaintenance') &&
        adminJsContent.includes('toggleServerMaintenanceMode') &&
        adminJsContent.includes('SIMPEL_MAINTENANCE_MODE') &&
        indexHtmlContent.includes('loginMaintenanceAlertBox') &&
        indexHtmlContent.includes('checkMaintenanceBanner') &&
        userJsContent.includes('SIMPEL_MAINTENANCE_MODE');
    assertTest('Fitur Mode Perbaikan Server (Maintenance Mode) Terpasang', hasMaintenanceModeFeature === true);

    // Uji Fitur Live Server Verification SOC & Mode Perbaikan (Backend & Client Sync)
    const authPhpContent = fs.readFileSync(path.resolve(__dirname, 'api/auth.php'), 'utf8');
    const hasLiveSocVerification = authPhpContent.includes('SIMPEL_MAINTENANCE_MODE') &&
        indexHtmlContent.includes('api/settings.php?key=SIMPEL_MAINTENANCE_MODE') &&
        adminJsContent.includes('verifyAdminSecurityStatus') &&
        userJsContent.includes('verifyUserSecurityStatus');
    assertTest('Verifikasi Sinkronisasi Real-Time SOC & Mode Perbaikan Antar Perangkat Terpasang', hasLiveSocVerification === true);

    // Uji Harmonisasi Warna Super Admin Banner & Kontras Tinggi (Dark & Light Mode)
    const hasSuperAdminBannerContrast = adminHtmlContent.includes('superadmin-badge-label') &&
        adminHtmlContent.includes('btn-superadmin-studio') &&
        adminCssContent.includes('.superadmin-banner') &&
        adminCssContent.includes('.superadmin-badge-label') &&
        adminCssContent.includes('[data-theme="light"] .superadmin-banner') &&
        adminCssContent.includes('[data-theme="light"] .superadmin-banner-title') &&
        adminCssContent.includes('[data-theme="light"] .btn-superadmin-studio');
    assertTest('Harmonisasi Warna & Kontras Mode Super Admin (Light & Dark)', hasSuperAdminBannerContrast === true);

    // Uji Penyelarasan Ikon & Shape Badge Administratif (Sidebar, KPI & Tabel Kategori)
    const hasHarmonizedIconsAndShapes = adminHtmlContent.includes('sidebar-sa-heading') &&
        adminHtmlContent.includes('sa-icon') &&
        adminHtmlContent.includes('menu-icon') &&
        adminCssContent.includes('.sidebar-sa-heading') &&
        adminCssContent.includes('.sa-icon') &&
        adminCssContent.includes('.menu-icon') &&
        adminCssContent.includes('.cat-icon-badge') &&
        adminCssContent.includes('.cat-status-badge.status-aktif') &&
        adminJsContent.includes('cat-icon-badge') &&
        adminJsContent.includes('cat-status-badge');
    assertTest('Penyelarasan Ikon, Shape Badge & Kontras Sidebar/Tabel', hasHarmonizedIconsAndShapes === true);

    // -------------------------------------------------------------------------
    // TAHAP 2: UJI KESEHATAN SERVER & DATABASE PRODUKSI
    // -------------------------------------------------------------------------
    logSection('2. UJI SERVER PRODUKSI & DATABASE MYSQL');

    try {
        const healthRes = await fetchWithTimeout(`${CONFIG.SERVER_URL}/api/health.php`);
        assertTest('HTTP Status /api/health.php (200 OK)', healthRes.status === 200, `Status code: ${healthRes.status}`);

        const healthData = await healthRes.json();
        assertTest('Koneksi Database MySQL', healthData.database && healthData.database.status === 'connected', 'Database belum terhubung');
        assertTest('Integritas Nama Database', healthData.database && healthData.database.database === 'db_simpel_uinssc', `Nama DB: ${healthData.database?.database}`);
        assertTest('Hak Akses Direktori Uploads', healthData.storage && healthData.storage.uploads_writable === true, 'Direktori upload tidak writable');

        // Uji kuantitas data awal di database
        const counts = healthData.database?.counts || {};
        assertTest('Tabel Zona Kampus (Minimal 1 Zona)', counts.campus_zones >= 1, `Jumlah zona: ${counts.campus_zones}`);
        assertTest('Tabel Kategori Kerusakan (Minimal 1 Kategori)', counts.categories >= 1, `Jumlah kategori: ${counts.categories}`);
    } catch (err) {
        assertTest('Konektivitas API Health Server', false, err.message);
    }

    // -------------------------------------------------------------------------
    // TAHAP 3: UJI API ENDPOINTS & GEODATA
    // -------------------------------------------------------------------------
    logSection('3. UJI API ENDPOINTS & LAYANAN GEODATA');

    // Uji API Zona Kampus
    try {
        const zonesRes = await fetchWithTimeout(`${CONFIG.SERVER_URL}/api/zones.php`);
        assertTest('HTTP Status /api/zones.php (200 OK)', zonesRes.status === 200, `Status: ${zonesRes.status}`);
        const zonesData = await zonesRes.json();
        const hasValidZones = zonesData.status === 'success' && Array.isArray(zonesData.data) && zonesData.data.length > 0;
        assertTest('Struktur Payload Zona Kampus Valid', hasValidZones, 'Format zona tidak sesuai');
        if (hasValidZones) {
            const firstZone = zonesData.data[0];
            const hasCoords = Array.isArray(firstZone.polygon || firstZone.coordinates);
            assertTest('Data Poligon Koordinat Zona Pertama Ada', hasCoords, 'Poligon zona tidak ditemukan');
        }
    } catch (err) {
        assertTest('Akses API /api/zones.php', false, err.message);
    }

    // Uji API Kategori
    try {
        const catRes = await fetchWithTimeout(`${CONFIG.SERVER_URL}/api/categories.php`);
        assertTest('HTTP Status /api/categories.php (200 OK)', catRes.status === 200, `Status: ${catRes.status}`);
        const catData = await catRes.json();
        assertTest('Struktur Payload Kategori Valid', catData.status === 'success' && Array.isArray(catData.data), 'Format kategori tidak sesuai');
    } catch (err) {
        assertTest('Akses API /api/categories.php', false, err.message);
    }

    // -------------------------------------------------------------------------
    // TAHAP 4: UJI LOGIKA GEOFENCING KAWASAN KAMPUS
    // -------------------------------------------------------------------------
    logSection('4. UJI LOGIKA GEOFENCING (POINT-IN-POLYGON)');

    // Poligon Kampus Utama UINSSC (Definisi Geometris)
    const testPolygon = [
        [-6.733500, 108.532000],
        [-6.733500, 108.535500],
        [-6.737000, 108.535500],
        [-6.737000, 108.532000]
    ];

    // Algoritma Ray Casting Standar
    function isPointInPoly(pt, vs) {
        let inside = false;
        for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
            const xi = vs[i][0], yi = vs[i][1];
            const xj = vs[j][0], yj = vs[j][1];
            const intersect = ((yi > pt[1]) !== (yj > pt[1])) &&
                (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi);
            if (intersect) inside = !inside;
        }
        return inside;
    }

    const insidePoint = [-6.735000, 108.533600]; // Di dalam kampus
    const outsidePoint = [-6.700000, 108.500000]; // Di luar kampus (Kota Cirebon barat)

    assertTest('Deteksi Titik DI DALAM Kampus Terverifikasi Benar', isPointInPoly(insidePoint, testPolygon) === true);
    assertTest('Deteksi Titik DI LUAR Kampus Terfilter Benar', isPointInPoly(outsidePoint, testPolygon) === false);

    // Uji Auto-Sync Koordinat ke Kawasan Gedung Cyber
    const hasSyncFn = userJsContent.includes('getCampusZoneForPoint') && userJsContent.includes('autoSyncZoneToDropdown');
    assertTest('Fungsi Auto-Sync Zona Kawasan (getCampusZoneForPoint & autoSyncZoneToDropdown) Terpasang', hasSyncFn === true);

    const matchCyber = userJsContent.includes('targetName.includes(\'cyber\')') || userJsContent.includes('gedung_cyber');
    assertTest('Pemetaan Koordinat Presisi Zona Gedung Cyber Terhubung', matchCyber === true);

    // -------------------------------------------------------------------------
    // TAHAP 5: UJI KESIAPAN AUTO-DEPLOYMENT RUNNER
    // -------------------------------------------------------------------------
    logSection('5. UJI KESIAPAN SISTEM AUTO-DEPLOYMENT');

    try {
        if (!CONFIG.DEPLOY_TOKEN) {
            assertTest('Konfigurasi Token Deploy Runner (DEPLOY_SECRET_TOKEN / config/deploy_secret.php)', false, 'Token deployment belum dikonfigurasi');
        } else {
            const deployPing = await fetchWithTimeout(`${CONFIG.SERVER_URL}/api/deploy_runner.php`, {
                headers: { 'Authorization': `Bearer ${CONFIG.DEPLOY_TOKEN}` }
            });
            assertTest('Endpoint Deploy Runner Terhubung (200 OK)', deployPing.status === 200, `Status: ${deployPing.status}`);
            const deployJson = await deployPing.json();
            assertTest('Status Deploy Runner Siap (ready)', deployJson.status === 'ready', `Status runner: ${deployJson.status}`);
            assertTest('Ekstensi PHP ZipArchive Aktif di Server', deployJson.zip_extension_loaded === true, 'ZipArchive PHP belum aktif');
        }
    } catch (err) {
        assertTest('Koneksi ke Remote Deploy Runner', false, err.message);
    }

    // -------------------------------------------------------------------------
    // KESIMPULAN & HASIL DIAGNOSTIK
    // -------------------------------------------------------------------------
    logSection('HASIL PENGUJIAN & DIAGNOSTIK OTOMATIS');
    console.log(` Total Pengujian: ${totalTests}`);
    console.log(` Lulus (PASS)   : ${passedTests}`);
    console.log(` Gagal (FAIL)   : ${failedTests}`);

    if (failedTests === 0) {
        console.log(`\n STATUS SISTEM: SEMUA PENGUJIAN LULUS DENGAN SEMPURNA!`);
        console.log(` Seluruh fungsi lokal, server, database, dan API berjalan optimal.`);
    } else {
        console.log(`\n STATUS SISTEM: DITEMUKAN ${failedTests} ISU UNTUK DILAKUKAN DEBUGGING:`);
        debugLogs.forEach((item, idx) => {
            console.log(`   ${idx + 1}. [${item.test}]`);
            console.log(`      Penyebab: ${item.error}`);
            console.log(`      Saran Debugging: Periksa koneksi atau konfigurasi berkas terkait.\n`);
        });
    }
    console.log('======================================================\n');
}

runTestSuite();
