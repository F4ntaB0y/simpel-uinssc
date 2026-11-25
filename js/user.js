/**
 * SIMPEL UINSSC - Public User Portal Script
 * Location: js/user.js
 * --------------------------------------------------------------------------
 * MEMENUHI 6 UNIT KOMPETENSI SKKNI BNSP WEB DEVELOPER:
 * 1. Mengimplementasikan User Interface (Form Pelapor, Responsive & Interaktif)
 * 2. Menerapkan Eksekusi Teks, Grafik & Multimedia (Form Processing, Map & Photos)
 * 3. Menyusun Fungsi, File & Sumber Daya Pemrograman Rapi (Modular Organization)
 * 4. Menulis Kode Sesuai Guidelines & Best Practices (Clean Code, XSS Sanitization, JSDoc)
 * 5. Mengimplementasikan Pemrograman Terstruktur (Control Flow, State Management)
 * 6. Menggunakan Library Pre-existing (Leaflet.js Map, FontAwesome, Google Fonts)
 * --------------------------------------------------------------------------
 */

const STORAGE_KEY = 'SIMPEL_FK_REPORTS_DATA_V1';
const THEME_KEY = 'SIMPEL_FK_THEME';

let reportsData = [];
let selectedImage = '';
let currentUploadedFile = null;
let lastTicketCode = '';

// Helper URL resolusi gambar (lokal uploads vs data URL base64)
function resolveAssetUrl(url) {
    if (!url) return '';
    if (url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:')) {
        return url;
    }
    if (url.startsWith('../') || url.startsWith('./') || url.startsWith('/')) {
        return url;
    }
    return '../' + url;
}

// Leaflet Map State
let mapPickerInstance = null;
let mapMarkerInstance = null;
let currentLat = -6.735000;
let currentLng = 108.533600;

// ==========================================================================
// BATAS GEOGRAFIS MULTI-ZONA PRESISI KAMPUS UINSSC CIREBON
// (Hasil Pengumpulan Visual Polygon Designer oleh User)
// ==========================================================================
const STORAGE_ZONES_KEY = 'SIMPEL_CAMPUS_ZONES';

const DEFAULT_CAMPUS_ZONES = [
    {
        id: 'kampus_utama',
        name: 'Kawasan Kampus Utama',
        polygon: [
            [-6.735695, 108.532945], // Titik 1
            [-6.73554, 108.532951],  // Titik 2
            [-6.734701, 108.532972], // Titik 3
            [-6.734682, 108.533112], // Titik 4
            [-6.734624, 108.53332],  // Titik 5
            [-6.734562, 108.533575], // Titik 6
            [-6.734567, 108.53362],  // Titik 7
            [-6.734515, 108.533695], // Titik 8
            [-6.734471, 108.533874], // Titik 9
            [-6.734414, 108.533961], // Titik 10
            [-6.734394, 108.534022], // Titik 11
            [-6.734399, 108.534065], // Titik 12
            [-6.734371, 108.534125], // Titik 13
            [-6.734366, 108.534182], // Titik 14
            [-6.734407, 108.534234], // Titik 15
            [-6.73448, 108.534317],  // Titik 16
            [-6.7345, 108.534375],   // Titik 17
            [-6.734521, 108.534437], // Titik 18
            [-6.734671, 108.534431], // Titik 19
            [-6.735007, 108.534409], // Titik 20
            [-6.735415, 108.534381], // Titik 21
            [-6.735451, 108.534382], // Titik 22
            [-6.735521, 108.53438],  // Titik 23
            [-6.735512, 108.53407],  // Titik 24
            [-6.735526, 108.533833], // Titik 25
            [-6.735557, 108.533747], // Titik 26
            [-6.735653, 108.533445], // Titik 27
            [-6.735686, 108.533301]  // Titik 28
        ]
    },
    {
        id: 'gedung_cyber',
        name: 'Kawasan Gedung Cyber',
        polygon: [
            [-6.736657, 108.532119], // Titik 1
            [-6.736606, 108.531878], // Titik 2
            [-6.73677, 108.53183],   // Titik 3
            [-6.736749, 108.531772], // Titik 4
            [-6.736835, 108.531742], // Titik 5
            [-6.736923, 108.531803], // Titik 6
            [-6.737017, 108.531812], // Titik 7
            [-6.73707, 108.531856],  // Titik 8
            [-6.73708, 108.531886],  // Titik 9
            [-6.737129, 108.531861], // Titik 10
            [-6.737092, 108.531802], // Titik 11
            [-6.737039, 108.531783], // Titik 12
            [-6.736963, 108.531763], // Titik 13
            [-6.736919, 108.531755], // Titik 14
            [-6.736881, 108.531717], // Titik 15
            [-6.736885, 108.531289], // Titik 16
            [-6.7369, 108.531247],   // Titik 17
            [-6.736982, 108.530953], // Titik 18
            [-6.737375, 108.530886], // Titik 19
            [-6.737385, 108.530941], // Titik 20
            [-6.737541, 108.530991], // Titik 21
            [-6.737511, 108.531333], // Titik 22
            [-6.737449, 108.531372], // Titik 23
            [-6.737551, 108.531723], // Titik 24
            [-6.737597, 108.531716], // Titik 25
            [-6.737653, 108.531777], // Titik 26
            [-6.737658, 108.531806], // Titik 27
            [-6.737356, 108.531826], // Titik 28
            [-6.737369, 108.531927], // Titik 29
            [-6.737172, 108.531927], // Titik 30
            [-6.737124, 108.531959], // Titik 31
            [-6.73717, 108.531992],  // Titik 32
            [-6.737206, 108.532054], // Titik 33
            [-6.736907, 108.532081]  // Titik 34
        ]
    },
    {
        id: 'gedung_seberang',
        name: 'Kawasan Kampus Sebrang',
        polygon: [
            [-6.735765, 108.532911], // Titik 1
            [-6.735807, 108.532919], // Titik 2
            [-6.73581, 108.532697],  // Titik 3
            [-6.736038, 108.532686], // Titik 4
            [-6.736026, 108.53243],  // Titik 5
            [-6.736054, 108.532427], // Titik 6
            [-6.736034, 108.532055], // Titik 7
            [-6.736574, 108.532007], // Titik 8
            [-6.736592, 108.532099], // Titik 9
            [-6.736632, 108.532297], // Titik 10
            [-6.73671, 108.532561],  // Titik 11
            [-6.736783, 108.532774], // Titik 12
            [-6.736968, 108.533206], // Titik 13
            [-6.736612, 108.53332],  // Titik 14
            [-6.736577, 108.533241], // Titik 15
            [-6.736397, 108.533265], // Titik 16
            [-6.736263, 108.53327],  // Titik 17
            [-6.735803, 108.533278], // Titik 18
            [-6.735805, 108.532949], // Titik 19
            [-6.735767, 108.532941]  // Titik 20
        ]
    },
    {
        id: 'pascasarjana_mahad',
        name: 'Kawasan Pascasarjana & Mahad',
        polygon: [
            [-6.735741, 108.532103], // Titik 1
            [-6.735328, 108.532041], // Titik 2
            [-6.735324, 108.53185],  // Titik 3
            [-6.735429, 108.531793], // Titik 4
            [-6.735173, 108.530796], // Titik 5
            [-6.735125, 108.530783], // Titik 6
            [-6.735019, 108.530409], // Titik 7
            [-6.73478, 108.530161],  // Titik 8
            [-6.734611, 108.53022],  // Titik 9
            [-6.734513, 108.530226], // Titik 10
            [-6.734208, 108.530236], // Titik 11
            [-6.734061, 108.530274], // Titik 12
            [-6.734082, 108.530365], // Titik 13
            [-6.733881, 108.530425], // Titik 14
            [-6.734005, 108.53093],  // Titik 15
            [-6.734068, 108.531046], // Titik 16
            [-6.734067, 108.531142], // Titik 17
            [-6.734129, 108.531258], // Titik 18
            [-6.734128, 108.53134],  // Titik 19
            [-6.734156, 108.531433], // Titik 20
            [-6.734164, 108.531524], // Titik 21
            [-6.73418, 108.531542],  // Titik 22
            [-6.734381, 108.531519], // Titik 23
            [-6.734497, 108.532011], // Titik 24
            [-6.735102, 108.531903], // Titik 25
            [-6.735178, 108.532121], // Titik 26
            [-6.735597, 108.532221], // Titik 27
            [-6.735603, 108.532149], // Titik 28
            [-6.735726, 108.532169]  // Titik 29
        ]
    },
    {
        id: 'area_saladara',
        name: 'Kawasan Lab Saladara',
        polygon: [
            [-6.74438, 108.525562],  // Titik 1
            [-6.744371, 108.525831], // Titik 2
            [-6.744221, 108.525832], // Titik 3
            [-6.744103, 108.525895], // Titik 4
            [-6.743949, 108.525891], // Titik 5
            [-6.743796, 108.52589],  // Titik 6
            [-6.74367, 108.525885],  // Titik 7
            [-6.743579, 108.525892], // Titik 8
            [-6.743671, 108.525619], // Titik 9
            [-6.743712, 108.525621], // Titik 10
            [-6.743721, 108.525551], // Titik 11
            [-6.743724, 108.525508], // Titik 12
            [-6.743987, 108.525504], // Titik 13
            [-6.744019, 108.525506], // Titik 14
            [-6.744017, 108.525553]  // Titik 15
        ]
    }
];

function loadCampusZones() {
    const raw = localStorage.getItem(STORAGE_ZONES_KEY);
    if (raw) {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed;
            }
        } catch(e) {
            console.error('Gagal membaca geofencing tersimpan', e);
        }
    }
    return JSON.parse(JSON.stringify(DEFAULT_CAMPUS_ZONES));
}

let CAMPUS_ZONES = loadCampusZones();

// Sinkronisasi Real-Time Geofencing saat Super Admin menyimpan batas baru di tab sebelah
window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_ZONES_KEY) {
        CAMPUS_ZONES = loadCampusZones();
        console.info('Batas Geofencing diperbarui dari Super Admin.');
    }
});

const DEFAULT_CAMPUS_CENTER = { lat: -6.735000, lng: 108.533600 };

const PRESET_IMAGES = {
    ac: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="250" viewBox="0 0 400 250" fill="%23e2e8f0"><rect width="400" height="250" fill="%23f1f5f9"/><rect x="50" y="40" width="300" height="120" rx="10" fill="%23cbd5e1" stroke="%2394a3b8" stroke-width="3"/><rect x="70" y="130" width="260" height="15" fill="%2364748b"/><text x="200" y="90" font-family="sans-serif" font-weight="bold" font-size="16" fill="%23475569" text-anchor="middle">AIR CONDITIONER (AC) - MENETES</text><path d="M 120 160 Q 120 190 120 210 M 200 160 Q 200 190 200 210 M 280 160 Q 280 190 280 210" stroke="%2338bdf8" stroke-width="4" stroke-dasharray="6,6"/></svg>',
    proyektor: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="250" viewBox="0 0 400 250" fill="%23e2e8f0"><rect width="400" height="250" fill="%231e293b"/><rect x="80" y="60" width="240" height="90" rx="12" fill="%23475569"/><circle cx="140" cy="105" r="28" fill="%230284c7"/><circle cx="140" cy="105" r="14" fill="%23000000"/><text x="200" y="190" font-family="sans-serif" font-weight="bold" font-size="16" fill="%23ef4444" text-anchor="middle">PROYEKTOR EPSON - MATI TOTAL</text></svg>',
    toilet: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="250" viewBox="0 0 400 250" fill="%23e2e8f0"><rect width="400" height="250" fill="%23ecfeff"/><rect x="130" y="40" width="140" height="150" rx="10" fill="%2394a3b8"/><path d="M 140 120 Q 200 220 260 120 Z" fill="%23e2e8f0" stroke="%2364748b" stroke-width="3"/><text x="200" y="225" font-family="sans-serif" font-weight="bold" font-size="15" fill="%230369a1" text-anchor="middle">SANITASI - KRAN BOCOR</text></svg>',
    lampu: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="250" viewBox="0 0 400 250" fill="%23e2e8f0"><rect width="400" height="250" fill="%230f172a"/><circle cx="200" cy="100" r="40" fill="%23f59e0b" opacity="0.6"/><text x="200" y="210" font-family="sans-serif" font-weight="bold" font-size="16" fill="%23fbbf24" text-anchor="middle">LAMPU NEON BERKEDIP</text></svg>'
};

const DEFAULT_SEED_DATA = [
    {
        id: 'TRK-2026-001',
        namaPelapor: 'Budi Santoso',
        nimNip: '220101844',
        peranPelapor: 'Mahasiswa',
        kontakPelapor: '081234567891',
        gedung: 'Laboratorium Terpadu & Pusat ICT',
        ruangan: 'Lab Komputer 3 (Lt. 2)',
        lat: '-6.735000',
        lng: '108.533800',
        kategori: 'AC & Pendingin',
        urgensi: 'Tinggi',
        deskripsi: 'AC nomor 2 berbunyi kencang dan meneteskan air lumayan deras tepat di atas unit komputer meja 14.',
        foto: PRESET_IMAGES.ac,
        status: 'Diproses',
        teknisi: 'Bambang (Teknisi HVAC)',
        catatanAdmin: 'Freon bocor & pembersihan filter sedang dilakukan.',
        tanggalLapor: '2026-07-28 09:15',
        tanggalUpdate: '2026-07-28 14:20'
    },
    {
        id: 'TRK-2026-002',
        namaPelapor: 'Dr. Ir. Hendra Wijaya',
        nimNip: '1985031002',
        peranPelapor: 'Dosen',
        kontakPelapor: '08119876543',
        gedung: 'Gedung Cyber UINSSC',
        ruangan: 'Ruang Kuliah Cyber.204',
        lat: '-6.737100',
        lng: '108.531500',
        kategori: 'Proyektor & Sound System',
        urgensi: 'Darurat',
        deskripsi: 'Proyektor gantung mati total saat jam perkuliahan. Lampu indikator merah berkedip.',
        foto: PRESET_IMAGES.proyektor,
        status: 'Diajukan',
        teknisi: 'Belum Ditunjuk',
        catatanAdmin: 'Laporan baru diterima, menunggu verifikasi lapangan.',
        tanggalLapor: '2026-07-30 08:30',
        tanggalUpdate: '2026-07-30 08:30'
    },
    {
        id: 'TRK-2026-003',
        namaPelapor: 'Siti Aminah',
        nimNip: '230401102',
        peranPelapor: 'Mahasiswa',
        kontakPelapor: '085712344321',
        gedung: 'Area Gedung Seberang Kampus Utama',
        ruangan: 'Toilet Wanita Lantai 1',
        lat: '-6.736200',
        lng: '108.532700',
        kategori: 'Sanitasi & Toilet',
        urgensi: 'Sedang',
        deskripsi: 'Kran air wastafel sebelah kiri tidak bisa diputar dan air terus mengalir terbuang.',
        foto: PRESET_IMAGES.toilet,
        status: 'Selesai',
        teknisi: 'Rahmat (Plumbing)',
        catatanAdmin: 'Penggantian seal kran baru telah selesai dikerjakan.',
        tanggalLapor: '2026-07-25 11:00',
        tanggalUpdate: '2026-07-26 10:15'
    },
    {
        id: 'TRK-2026-004',
        namaPelapor: 'Ahmad Fauzi, M.T.',
        nimNip: '1990041501',
        peranPelapor: 'Staf',
        kontakPelapor: '081399887766',
        gedung: 'Gedung Rektorat UINSSC',
        ruangan: 'Ruang Rapat Utama Lt. 3',
        lat: '-6.735200',
        lng: '108.533200',
        kategori: 'Kelistrikan & Lampu',
        urgensi: 'Tinggi',
        deskripsi: 'Lampu LED ceiling berkedip terus dan menimbulkan suara dengung saat rapat berlangsung.',
        foto: PRESET_IMAGES.lampu,
        status: 'Diproses',
        teknisi: 'Joko (Kelistrikan)',
        catatanAdmin: 'Driver ballast LED replacement sedang disiapkan oleh tim kelistrikan.',
        tanggalLapor: '2026-07-29 13:45',
        tanggalUpdate: '2026-07-29 16:10'
    },
    {
        id: 'TRK-2026-005',
        namaPelapor: 'Nabila Putri',
        nimNip: '210203045',
        peranPelapor: 'Mahasiswa',
        kontakPelapor: '082155443322',
        gedung: 'Fakultas Ilmu Tarbiyah (FITK)',
        ruangan: 'Ruang Dosen Tarbiyah Lt. 2',
        lat: '-6.734800',
        lng: '108.533500',
        kategori: 'Jaringan & Internet',
        urgensi: 'Darurat',
        deskripsi: 'Access Point WiFi lokasi FITK lantai 2 tidak memancarkan sinyal SSID kampus.',
        foto: '',
        status: 'Diajukan',
        teknisi: 'Belum Ditunjuk',
        catatanAdmin: 'Menunggu pengecekan switch jaringan ICT.',
        tanggalLapor: '2026-07-31 10:00',
        tanggalUpdate: '2026-07-31 10:00'
    },
    {
        id: 'TRK-2026-006',
        namaPelapor: 'Dedi Kurniawan',
        nimNip: '1988022003',
        peranPelapor: 'Staf',
        kontakPelapor: '087811223344',
        gedung: 'Fakultas Syariah & Ekonomi (FSEI)',
        ruangan: 'Selasar Utama Lt. 1',
        lat: '-6.735400',
        lng: '108.533700',
        kategori: 'Bangunan & Infrastruktur',
        urgensi: 'Sedang',
        deskripsi: 'Ubin keramik selasar pecah terangkat membahayakan mahasiswa yang melintas.',
        foto: '',
        status: 'Selesai',
        teknisi: 'Sukarman (Sipil/Bangunan)',
        catatanAdmin: 'Pemasangan keramik pengganti dan semen perekat telah selesai rapi.',
        tanggalLapor: '2026-07-20 14:10',
        tanggalUpdate: '2026-07-22 09:30'
    },
    {
        id: 'TRK-2026-007',
        namaPelapor: 'Dewi Lestari',
        nimNip: '220501099',
        peranPelapor: 'Mahasiswa',
        kontakPelapor: '089677889900',
        gedung: 'Fakultas Ushuluddin & Adab (FUAD)',
        ruangan: 'Ruang Seminar 102',
        lat: '-6.734500',
        lng: '108.534000',
        kategori: 'Pintu & Jendela',
        urgensi: 'Rendah',
        deskripsi: 'Engsel pintu kayu belakang macet kencang dan kunci engsel sulit diputar.',
        foto: '',
        status: 'Diajukan',
        teknisi: 'Belum Ditunjuk',
        catatanAdmin: 'Laporan tercatat di log perbaikan rutin.',
        tanggalLapor: '2026-07-31 11:20',
        tanggalUpdate: '2026-07-31 11:20'
    },
    {
        id: 'TRK-2026-008',
        namaPelapor: 'Rizky Pratama',
        nimNip: '230102077',
        peranPelapor: 'Mahasiswa',
        kontakPelapor: '081299001122',
        gedung: 'Gedung Perpustakaan Pusat',
        ruangan: 'Ruang Baca & Komputer Lt. 2',
        lat: '-6.735600',
        lng: '108.534200',
        kategori: 'Kelistrikan & Lampu',
        urgensi: 'Tinggi',
        deskripsi: 'Stop kontak meja belajar nomor 5 percikan api kecil saat colokan dilepas.',
        foto: '',
        status: 'Diproses',
        teknisi: 'Joko (Kelistrikan)',
        catatanAdmin: 'Stop kontak diisolasi sementara dan stop kontak baru disiapkan.',
        tanggalLapor: '2026-07-30 15:30',
        tanggalUpdate: '2026-07-30 17:00'
    },
    {
        id: 'TRK-2026-009',
        namaPelapor: 'Ust. Farhan Ridwan',
        nimNip: '1979061201',
        peranPelapor: 'Dosen',
        kontakPelapor: '085211447788',
        gedung: 'Gedung Pascasarjana & Ma\'had',
        ruangan: 'Aula Utama Pascasarjana',
        lat: '-6.734800',
        lng: '108.530800',
        kategori: 'Proyektor & Sound System',
        urgensi: 'Sedang',
        deskripsi: 'Mic wireless podium sering mendengung (feedback noise) tinggi.',
        foto: '',
        status: 'Selesai',
        teknisi: 'Hendra (Audio System)',
        catatanAdmin: 'Penyetelan mixer audio dan peredam frekuensi equalizer selesai.',
        tanggalLapor: '2026-07-24 08:00',
        tanggalUpdate: '2026-07-24 11:30'
    },
    {
        id: 'TRK-2026-010',
        namaPelapor: 'Tri Handoko',
        nimNip: '200301144',
        peranPelapor: 'Mahasiswa',
        kontakPelapor: '083811992233',
        gedung: 'Kampus 2 Saladara UINSSC',
        ruangan: 'Ruang Serbaguna Lt. 1',
        lat: '-6.744000',
        lng: '108.525600',
        kategori: 'Bangunan & Infrastruktur',
        urgensi: 'Tinggi',
        deskripsi: 'Terdapat rembesan air hujan dari atap saat hujan deras di dekat panggung utama.',
        foto: '',
        status: 'Diajukan',
        teknisi: 'Belum Ditunjuk',
        catatanAdmin: 'Diserahkan ke tim logistik Kampus 2 Saladara.',
        tanggalLapor: '2026-07-31 07:15',
        tanggalUpdate: '2026-07-31 07:15'
    },
    {
        id: 'TRK-2026-011',
        namaPelapor: 'Kantin Berkah Sejahtera (Ibu Sumiati)',
        nimNip: 'MTR-01',
        peranPelapor: 'Mitra Kampus',
        kontakPelapor: '081288990001',
        gedung: 'Laboratorium Terpadu & Pusat ICT',
        ruangan: 'Foodcourt / Kantin Barat Stand 04',
        lat: '-6.735800',
        lng: '108.534100',
        kategori: 'Sanitasi & Toilet',
        urgensi: 'Tinggi',
        deskripsi: 'Pipa pembuangan wastafel cuci piring meluap sehingga air menggenang di selasar foodcourt kantin.',
        foto: PRESET_IMAGES ? PRESET_IMAGES.toilet : '',
        status: 'Diproses',
        teknisi: 'Rahmat (Plumbing)',
        catatanAdmin: 'Tim sanitasi sedang menangani sumbatan pipa air limbah kantin.',
        tanggalLapor: '2026-08-01 10:15',
        tanggalUpdate: '2026-08-01 11:30'
    }
];

function escapeHtml(text) {
    if (!text) return '';
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function applyUserPortalContent() {
    if (window.SimpelSiteBuilder) {
        window.SimpelSiteBuilder.applyUserPage();
        return;
    }
    const raw = localStorage.getItem('SIMPEL_PORTAL_CONTENT_V1');
    if (!raw) return;
    try {
        const data = JSON.parse(raw);
        if (data.banner) {
            const b = data.banner;
            const badgeEl = document.getElementById('userHeroBannerBadge');
            const titleEl = document.getElementById('userHeroBannerTitle');
            const descEl = document.getElementById('userHeroBannerDesc');
            const cardEl = document.getElementById('userHeroBanner');
            const graphicEl = document.getElementById('userHeroBannerGraphic');

            if (badgeEl && b.badge) badgeEl.innerHTML = `<i class="fa-solid fa-bookmark"></i> ${escapeHtml(b.badge)}`;
            if (titleEl && b.title) titleEl.innerText = b.title;
            if (descEl && b.desc) descEl.innerText = b.desc;
            if (graphicEl && b.icon) graphicEl.innerHTML = `<i class="fa-solid ${escapeHtml(b.icon)}"></i>`;

            if (cardEl) {
                if (b.bgImage) {
                    cardEl.style.backgroundImage = `linear-gradient(rgba(0, 54, 32, 0.75), rgba(0, 40, 22, 0.88)), url('${b.bgImage}')`;
                    cardEl.style.backgroundSize = 'cover';
                    cardEl.style.backgroundPosition = 'center';
                } else {
                    cardEl.style.backgroundImage = '';
                    cardEl.style.backgroundSize = '';
                    cardEl.style.backgroundPosition = '';
                }
            }
        }
    } catch (e) {
        console.warn('Gagal memuat konten banner portal user:', e);
    }
}

function initUserCategories() {
    const select = document.getElementById('kategori');
    if (!select) return;

    const raw = localStorage.getItem('SIMPEL_CATEGORIES_DATA_V1');
    let cats = [];
    if (raw) {
        try {
            cats = JSON.parse(raw);
        } catch (e) {
            cats = [];
        }
    }

    const currentVal = select.value;
    let optionsHtml = '<option value="">-- Pilih Kategori Fasilitas --</option>';

    if (Array.isArray(cats) && cats.length > 0) {
        // Ambil kategori aktif yang BUKAN 'Lainnya' (agar 'Lainnya' selalu berada di paling bawah)
        const activeCats = cats.filter(c => c.status === 'Aktif' && !c.nama.toLowerCase().includes('lainnya'));
        optionsHtml += activeCats.map(c => '<option value="' + escapeHtml(c.nama) + '">' + escapeHtml(c.nama) + '</option>').join('');
    } else {
        optionsHtml += [
            '<option value="AC & Pendingin Ruangan">AC & Pendingin Ruangan</option>',
            '<option value="Proyektor & Audio Visual">Proyektor & Audio Visual</option>',
            '<option value="Kelistrikan & Penerangan">Kelistrikan & Penerangan</option>',
            '<option value="Sanitasi & Plumbing">Sanitasi & Plumbing</option>',
            '<option value="Mebel & Furnitur">Mebel & Furnitur</option>',
            '<option value="Pintu, Jendela & Kunci">Pintu, Jendela & Kunci</option>',
            '<option value="Jaringan & Internet Wi-Fi">Jaringan & Internet Wi-Fi</option>',
            '<option value="Bangunan, Plafon & Sipil">Bangunan, Plafon & Sipil</option>'
        ].join('\n');
    }

    // Selalu tambahkan opsi Kategori 'Lainnya' khusus di posisi paling bawah
    optionsHtml += '<option value="Lainnya">Lainnya (Di Luar Kategori di Atas)</option>';

    select.innerHTML = optionsHtml;
    if (currentVal) select.value = currentVal;
}

document.addEventListener('DOMContentLoaded', () => {
    checkUserAuth();
    initTheme();
    applyUserPortalContent();
    initUserCategories();
    syncUserMasterDataFromApi();
    checkServerHealthStatus(false);
    loadReports().then(() => {
        updateMyReportsBadge();
        updateUserKPIs();
        checkUserReportQuota();
        handleUrlTrackingParam();
    });
    initMapPicker();
    initDropzoneHandlers();
    initInactivityMonitor('../index.html');
});

async function checkServerHealthStatus(isManualClick = false) {
    const badge = document.getElementById('userServerBadge');
    if (!badge) return;
    const dot = badge.querySelector('.badge-dot');
    const txt = badge.querySelector('.badge-text');

    if (!isManualClick) {
        if (dot) dot.style.background = '#94a3b8';
        if (txt) txt.innerText = 'Cek Server...';
    }

    try {
        const res = await fetch('../api/health.php').catch(() => fetch('../api/index.php?resource=health'));
        if (res && res.ok) {
            const data = await res.json();
            if (data && data.database && data.database.status === 'connected') {
                badge.style.background = 'rgba(34, 197, 94, 0.12)';
                badge.style.borderColor = 'rgba(34, 197, 94, 0.35)';
                badge.style.color = '#22c55e';
                if (dot) dot.style.background = '#22c55e';
                if (txt) txt.innerText = 'MySQL Terhubung';
                badge.title = `MySQL Online (${data.database.counts.reports || 0} Laporan). Klik untuk detail diagnosa.`;

                if (isManualClick && typeof Swal !== 'undefined') {
                    Swal.fire({
                        icon: 'success',
                        title: 'Koneksi Backend MySQL Aktif',
                        html: `
                            <div style="font-size:13px; line-height:1.6; text-align:left; color:#1e293b;">
                                <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:10px; margin-bottom:12px;">
                                    <strong>Status:</strong> Terhubung ke database <code>${data.database.database}</code> di <code>${data.database.host}</code>.<br>
                                    <strong>Versi PHP:</strong> ${data.environment.php_version} (${data.environment.os})<br>
                                    <strong>Penyimpanan Berkas:</strong> ${data.storage.uploads_writable ? 'Aktif (Dapat Ditulis)' : 'Terbatas'}
                                </div>
                                <table style="width:100%; font-size:12px; border-collapse:collapse;">
                                    <tr style="border-bottom:1px solid #e2e8f0;"><td style="padding:4px 0;">Total Laporan Tersimpan:</td><td style="font-weight:700; text-align:right;">${data.database.counts.reports || 0}</td></tr>
                                    <tr style="border-bottom:1px solid #e2e8f0;"><td style="padding:4px 0;">Akun Personil Staff:</td><td style="font-weight:700; text-align:right;">${data.database.counts.staff_accounts || 0}</td></tr>
                                    <tr style="border-bottom:1px solid #e2e8f0;"><td style="padding:4px 0;">Zona Kawasan Geofence:</td><td style="font-weight:700; text-align:right;">${data.database.counts.campus_zones || 0}</td></tr>
                                    <tr><td style="padding:4px 0;">Kategori Fasilitas:</td><td style="font-weight:700; text-align:right;">${data.database.counts.categories || 0}</td></tr>
                                </table>
                            </div>
                        `,
                        confirmButtonText: 'Tutup Diagnosa',
                        confirmButtonColor: '#005a36'
                    });
                }
                return;
            }
        }
        throw new Error('Database server not connected');
    } catch (e) {
        badge.style.background = 'rgba(245, 158, 11, 0.12)';
        badge.style.borderColor = 'rgba(245, 158, 11, 0.35)';
        badge.style.color = '#f59e0b';
        if (dot) dot.style.background = '#f59e0b';
        if (txt) txt.innerText = 'Mode Offline (PWA)';
        badge.title = 'Server MySQL lokal belum aktif. Aplikasi menggunakan penyimpanan lokal browser (localStorage). Klik untuk panduan.';

        if (isManualClick && typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'info',
                title: 'Mode Offline (PWA Aktif)',
                html: `
                    <div style="font-size:13px; line-height:1.6; text-align:left; color:#1e293b;">
                        <p style="margin-bottom:8px;">Aplikasi saat ini berjalan dalam <strong>Mode Offline Mandiri (Progressive Web App)</strong> menggunakan penyimpanan lokal peramban (<code>localStorage</code>).</p>
                        <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:10px; margin-bottom:10px; font-size:12px;">
                            <strong>Untuk Mengaktifkan Database MySQL:</strong>
                            <ol style="margin:6px 0 0 16px; padding:0;">
                                <li>Buka Laragon / XAMPP lalu klik <strong>Start All</strong>.</li>
                                <li>Pastikan database <code>db_simpel_uinssc</code> telah dibuat.</li>
                                <li>Jalankan skrip instalasi otomatis: <a href="../api/install.php" target="_blank" style="color:#005a36; font-weight:700;">api/install.php</a></li>
                            </ol>
                        </div>
                    </div>
                `,
                confirmButtonText: 'Mengerti',
                confirmButtonColor: '#005a36'
            });
        }
    }
}

async function syncUserMasterDataFromApi() {
    // 1. Ambil Kategori Terkini dari MySQL
    try {
        const catRes = await fetch('../api/categories.php').catch(() => fetch('../api/index.php?resource=categories'));
        if (catRes && catRes.ok) {
            const catJson = await catRes.json();
            if (catJson && catJson.status === 'success' && Array.isArray(catJson.data) && catJson.data.length > 0) {
                localStorage.setItem('SIMPEL_CATEGORIES_DATA_V1', JSON.stringify(catJson.data));
                initUserCategories();
            }
        }
    } catch(e) {}

    // 2. Ambil Geofence Polygon Terkini dari MySQL
    try {
        const zonesRes = await fetch('../api/zones.php').catch(() => fetch('../api/index.php?resource=zones'));
        if (zonesRes && zonesRes.ok) {
            const zonesJson = await zonesRes.json();
            if (zonesJson && zonesJson.status === 'success' && Array.isArray(zonesJson.data) && zonesJson.data.length > 0) {
                CAMPUS_ZONES = zonesJson.data;
                localStorage.setItem(STORAGE_ZONES_KEY, JSON.stringify(CAMPUS_ZONES));
            }
        }
    } catch(e) {}
}

window.addEventListener('storage', (e) => {
    if (e.key === 'SIMPEL_PORTAL_CONTENT_V1') {
        applyUserPortalContent();
    }
    if (e.key === 'SIMPEL_CATEGORIES_DATA_V1') {
        initUserCategories();
    }
    if (e.key === 'SIMPEL_REPORTS_DATA' || e.key === 'SIMPEL_MY_TICKETS') {
        updateMyReportsBadge();
        updateUserKPIs();
        checkUserReportQuota();
    }
});

/**
 * Menghasilkan avatar inisial SVG Data-URI offline dengan palet warna resmi UINSSC (Emerald & Gold).
 * Solusi 100% offline-ready tanpa bergantung pada layanan pihak ketiga eksternal.
 * @param {string} name - Nama civitas/pelapor
 * @param {number} size - Ukuran canvas avatar
 * @returns {string} Data URI SVG
 */
function generateInitialAvatarSvg(name, size) {
    size = size || 150;
    const cleanName = (name || 'Civitas').trim();
    const parts = cleanName.split(/\s+/).filter(Boolean);
    let initials = 'U';
    if (parts.length >= 2) {
        initials = (parts[0][0] + parts[1][0]).toUpperCase();
    } else if (parts.length === 1 && parts[0].length >= 2) {
        initials = parts[0].substring(0, 2).toUpperCase();
    } else if (parts.length === 1) {
        initials = parts[0][0].toUpperCase();
    }

    const strokeW = Math.max(2, Math.round(size * 0.04));
    const fontSz = Math.round(size * 0.42);
    const radius = Math.round((size / 2) - (strokeW / 2));
    const center = Math.round(size / 2);

    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
        '<defs>' +
        '<linearGradient id="uinAvatarGrad" x1="0%" y1="0%" x2="100%" y2="100%">' +
        '<stop offset="0%" stop-color="#005a36"/>' +
        '<stop offset="100%" stop-color="#003520"/>' +
        '</linearGradient>' +
        '</defs>' +
        '<circle cx="' + center + '" cy="' + center + '" r="' + radius + '" fill="url(#uinAvatarGrad)" stroke="#c59235" stroke-width="' + strokeW + '"/>' +
        '<text x="50%" y="54%" font-family="sans-serif" font-size="' + fontSz + '" font-weight="800" fill="#fef08a" text-anchor="middle" dominant-baseline="middle" letter-spacing="1">' + initials + '</text>' +
        '</svg>';
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
window.generateInitialAvatarSvg = generateInitialAvatarSvg;

function resolveUserAvatar(foto, name) {
    const dummyAvatar = '../assets/img/avatar_dummy.svg';
    if (!foto || String(foto).trim() === '' || String(foto).includes('photo-1539571696357-5a69c17a67c6') || String(foto).includes('avatar_dummy')) {
        return dummyAvatar;
    }
    if (String(foto).startsWith('assets/')) {
        return '../' + foto;
    }
    return foto;
}

function checkUserAuth() {
    const sessionRaw = localStorage.getItem('SIMPEL_AUTH_SESSION');
    if (!sessionRaw) {
        window.location.href = '../index.html';
        return;
    }

    // Evaluasi batas 20 menit tidak ada aktivitas (Security Guard)
    const lastActivity = parseInt(localStorage.getItem(ACTIVITY_STORAGE_KEY) || '0', 10);
    if (lastActivity > 0 && (Date.now() - lastActivity >= INACTIVITY_TIMEOUT_MS)) {
        triggerAutoLogout('../index.html');
        return;
    }
    updateLastActivityTimestamp();
    try {
        const sess = JSON.parse(sessionRaw);
        const el = document.getElementById('userBadgeName');
        const displayName = sess.name || sess.username || 'Civitas UINSSC';
        const isMitra = (sess.role === 'mitra');
        const nimDisplay = sess.nimNip ? (' (' + sess.nimNip + ')') : '';

        // Otomatis bersihkan foto wajah eksternal lama ke avatar dummy tanpa wajah resmi
        if (sess.foto && (String(sess.foto).includes('photo-1539571696357-5a69c17a67c6') || String(sess.foto).includes('avatar_dummy'))) {
            sess.foto = '../assets/img/avatar_dummy.svg';
            try { localStorage.setItem('SIMPEL_AUTH_SESSION', JSON.stringify(sess)); } catch (e) {}
        }

        // Tampilkan foto profil di navbar jika tersedia (atau Avatar Dummy Tanpa Wajah UINSSC)
        const navPhoto = document.getElementById('navUserPhoto');
        const navDefaultIcon = document.getElementById('navDefaultUserIcon');
        if (navPhoto) {
            const avatarUrl = resolveUserAvatar(sess.foto, displayName);
            navPhoto.src = avatarUrl;
            navPhoto.onerror = function() {
                this.onerror = null;
                this.src = '../assets/img/avatar_dummy.svg';
            };
            navPhoto.style.display = 'inline-block';
            if (navDefaultIcon) navDefaultIcon.style.display = 'none';
        }

        if (el) {
            if (isMitra) {
                el.innerHTML = '<i class="fa-solid fa-handshake" style="color:#facc15; margin-right:4px;"></i> Mitra: ' + escapeHtml(displayName);
                const userBadge = el.closest('.user-badge');
                if (userBadge) {
                    userBadge.style.borderColor = '#facc15';
                    userBadge.style.background = 'rgba(250, 204, 21, 0.12)';
                }
            } else {
                el.innerHTML = '<i class="fa-solid fa-graduation-cap" style="color:var(--gold); margin-right:4px;"></i> ' + escapeHtml(displayName) + '<span style="font-size:11px; opacity:0.85; margin-left:4px;">' + escapeHtml(nimDisplay) + '</span>';
            }
        }

        prefillPelaporDataFromSession();

        // Listener jika peran diganti manual
        const peranSelect = document.getElementById('peranPelapor');
        if (peranSelect) {
            peranSelect.addEventListener('change', (e) => {
                const icon = document.getElementById('peranIcon');
                if (icon) {
                    if (e.target.value === 'Mitra Kampus') {
                        icon.className = 'fa-solid fa-handshake';
                        icon.style.color = '#facc15';
                    } else if (e.target.value === 'Dosen') {
                        icon.className = 'fa-solid fa-chalkboard-user';
                        icon.style.color = '#38bdf8';
                    } else if (e.target.value === 'Staf / Tendik') {
                        icon.className = 'fa-solid fa-user-tie';
                        icon.style.color = '#a855f7';
                    } else {
                        icon.className = 'fa-solid fa-graduation-cap';
                        icon.style.color = 'var(--gold)';
                    }
                }
            });
        }
    } catch (e) {
        console.warn('Gagal memproses sesi user:', e);
    }
}

function prefillPelaporDataFromSession() {
    const sessionRaw = localStorage.getItem('SIMPEL_AUTH_SESSION');
    const fieldNamaGroup = document.getElementById('fieldNamaGroup');
    const fieldNimGroup = document.getElementById('fieldNimGroup');

    if (!sessionRaw) {
        if (fieldNamaGroup) fieldNamaGroup.style.display = '';
        if (fieldNimGroup) fieldNimGroup.style.display = '';
        return;
    }
    try {
        const sess = JSON.parse(sessionRaw);
        const isMitra = (sess.role === 'mitra');
        const namaInput = document.getElementById('namaPelapor');
        const nimInput = document.getElementById('nimNip');
        const kontakInput = document.getElementById('kontakPelapor');
        const peranSelect = document.getElementById('peranPelapor');
        const peranIcon = document.getElementById('peranIcon');

        const ssoBanner = document.getElementById('ssoProfileBanner');
        const ssoRoleBadge = document.getElementById('ssoUserRoleBadge');
        const ssoRoleBadgeDesktop = document.getElementById('ssoUserRoleBadgeDesktop');
        const ssoNameDetail = document.getElementById('ssoUserNameDetail');
        const ssoNimText = document.getElementById('ssoNimText');
        const ssoProdiDetail = document.getElementById('ssoUserProdiDetail');
        const ssoEmailFakDetail = document.getElementById('ssoEmailFakultasDetail');
        const ssoPhotoImg = document.getElementById('ssoUserPhotoImg');

        const badgeNama = document.getElementById('badgeNamaSso');
        const badgeNim = document.getElementById('badgeNimSso');
        const badgeKontak = document.getElementById('badgeKontakSso');

        // 1. Prefill data ke elemen input form
        if (sess.name && namaInput) {
            namaInput.value = sess.name;
            namaInput.readOnly = true;
            namaInput.style.backgroundColor = 'rgba(16, 185, 129, 0.05)';
            namaInput.style.borderColor = 'rgba(16, 185, 129, 0.4)';
            namaInput.title = 'Data nama resmi diambil dari Portal Kampus UINSSC';
            if (badgeNama) badgeNama.style.display = 'inline-flex';
        }

        if ((sess.nimNip || sess.username) && nimInput) {
            nimInput.value = sess.nimNip || sess.username;
            nimInput.readOnly = true;
            nimInput.style.backgroundColor = 'rgba(16, 185, 129, 0.05)';
            nimInput.style.borderColor = 'rgba(16, 185, 129, 0.4)';
            nimInput.title = 'NIM/NIP diverifikasi langsung dari basis data SSO Kampus';
            if (badgeNim) badgeNim.style.display = 'inline-flex';
        }

        if (sess.wa && kontakInput) {
            kontakInput.value = sess.wa;
            if (badgeKontak) badgeKontak.style.display = 'inline-flex';
        }

        if (peranSelect) {
            if (isMitra) {
                peranSelect.value = 'Mitra Kampus';
                if (peranIcon) {
                    peranIcon.className = 'fa-solid fa-handshake';
                    peranIcon.style.color = '#facc15';
                }
            } else if (sess.peran) {
                peranSelect.value = sess.peran;
                if (peranIcon) {
                    if (sess.peran === 'Dosen') {
                        peranIcon.className = 'fa-solid fa-chalkboard-user';
                        peranIcon.style.color = '#38bdf8';
                    } else if (sess.peran === 'Staf / Tendik') {
                        peranIcon.className = 'fa-solid fa-user-tie';
                        peranIcon.style.color = '#a855f7';
                    } else {
                        peranIcon.className = 'fa-solid fa-graduation-cap';
                        peranIcon.style.color = 'var(--gold)';
                    }
                }
            } else {
                peranSelect.value = 'Mahasiswa';
            }
        }

        // 2. Tampilkan Kartu Identitas Digital Civitas Terpadu (SSO)
        if (ssoBanner && (sess.name || sess.nimNip)) {
            ssoBanner.style.display = 'block';

            // Sembunyikan field input Nama dan NIM agar TIDAK DUPLIKAT dengan Kartu Identitas SSO
            if (fieldNamaGroup) fieldNamaGroup.style.display = 'none';
            if (fieldNimGroup) fieldNimGroup.style.display = 'none';

            // Pasang Foto Profil dari Portal API (atau Avatar Dummy Tanpa Wajah UINSSC)
            if (ssoPhotoImg) {
                const ssoAvatarUrl = resolveUserAvatar(sess.foto, sess.name || 'Civitas');
                ssoPhotoImg.src = ssoAvatarUrl;
                ssoPhotoImg.onerror = function() {
                    this.onerror = null;
                    this.src = '../assets/img/avatar_dummy.svg';
                };
            }

            const roleText = sess.peran ? (sess.peran + ' Aktif') : 'Mahasiswa Aktif';
            if (ssoRoleBadge) {
                ssoRoleBadge.textContent = roleText;
            }
            if (ssoRoleBadgeDesktop) {
                ssoRoleBadgeDesktop.textContent = roleText;
            }
            if (ssoNameDetail) {
                ssoNameDetail.textContent = sess.name || 'Civitas Kampus';
            }
            if (ssoNimText) {
                ssoNimText.textContent = sess.nimNip || sess.username || '-';
            }
            if (ssoProdiDetail) {
                const prodiText = sess.prodi || 'Program Studi Terdaftar di UINSSC';
                ssoProdiDetail.innerHTML = '<i class="fa-solid fa-graduation-cap" style="color:#06b6d4; margin-right:6px;"></i> <span>' + escapeHtml(prodiText) + '</span>';
            }
            if (ssoEmailFakDetail) {
                const fakText = sess.fakultas ? escapeHtml(sess.fakultas) : 'Fakultas Ilmu Tarbiyah & Keguruan';
                const emailText = sess.email ? escapeHtml(sess.email) : (sess.username ? (sess.username + '@uinssc.ac.id') : 'ahmad.rizki@uinssc.ac.id');
                ssoEmailFakDetail.innerHTML = 
                    '<div class="sso-info-sub"><i class="fa-solid fa-building-columns" style="color:var(--gold); margin-right:6px;"></i> <span>' + fakText + '</span></div>' +
                    '<div class="sso-info-sub"><i class="fa-solid fa-envelope" style="color:#38bdf8; margin-right:6px;"></i> <span>' + emailText + '</span></div>';
            }
        }
    } catch (e) {
        console.warn('Gagal autofill data pelapor dari sesi:', e);
    }
}

function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
    updateThemeIcon(saved);
}

function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(THEME_KEY, next);
    updateThemeIcon(next);
}

function handleLogout() {
    if (typeof Swal !== 'undefined') {
        Swal.fire({
            title: 'Konfirmasi Keluar',
            text: 'Apakah Anda yakin ingin keluar dari akun SIMPEL UINSSC?',
            icon: 'question',
            showCancelButton: true,
            confirmButtonColor: '#005a36',
            cancelButtonColor: '#64748b',
            confirmButtonText: '<i class="fa-solid fa-right-from-bracket"></i> Ya, Keluar',
            cancelButtonText: 'Batal',
            reverseButtons: true
        }).then((result) => {
            if (result.isConfirmed) {
                localStorage.removeItem('SIMPEL_AUTH_SESSION');
                localStorage.removeItem(ACTIVITY_STORAGE_KEY);
                Swal.fire({
                    icon: 'success',
                    title: 'Sampai Jumpa!',
                    text: 'Sesi Anda telah diakhiri dengan aman.',
                    timer: 1100,
                    showConfirmButton: false
                });
                setTimeout(() => {
                    window.location.href = '../index.html';
                }, 1100);
            }
        });
        return;
    }
    showToast('Anda telah berhasil keluar dari sistem. Mengalihkan ke halaman login...', 'info');
    localStorage.removeItem('SIMPEL_AUTH_SESSION');
    localStorage.removeItem(ACTIVITY_STORAGE_KEY);
    setTimeout(() => {
        window.location.href = '../index.html';
    }, 1200);
}

function updateThemeIcon(theme) {
    const icon = document.getElementById('themeIcon');
    if (icon) {
        icon.className = theme === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    }
}

async function loadReports() {
    let loadedSuccess = false;
    try {
        const res = await fetch('../api/reports.php').catch(() => fetch('../api.php'));
        if (res && res.ok) {
            const text = await res.text();
            if (text.trim().startsWith('[')) {
                const data = JSON.parse(text);
                if (Array.isArray(data) && data.length > 0) {
                    reportsData = data;
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(reportsData));
                    loadedSuccess = true;
                }
            }
        }
    } catch (e) {
        console.info('Pemberitahuan: API Laragon belum aktif, menggunakan mode offline localStorage.');
    }

    if (!loadedSuccess) {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
            try {
                reportsData = JSON.parse(saved);
                if (!Array.isArray(reportsData) || reportsData.length === 0) {
                    reportsData = JSON.parse(JSON.stringify(DEFAULT_SEED_DATA));
                    saveReports();
                }
            } catch (e) {
                reportsData = JSON.parse(JSON.stringify(DEFAULT_SEED_DATA));
                saveReports();
            }
        } else {
            reportsData = JSON.parse(JSON.stringify(DEFAULT_SEED_DATA));
            saveReports();
        }
    }
}

async function saveReports() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(reportsData));
    try {
        await fetch('../api/reports.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(reportsData)
        }).catch(() => fetch('../api.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(reportsData)
        }));
    } catch(e) {
        console.info('Pemberitahuan: Gagal sync ke API Laragon MySQL (offline mode active).');
    }
}

// Algoritma Ray-Casting untuk 1 Polygon
function isPointInSinglePolygon(point, vs) {
    const x = point[0], y = point[1];
    let inside = false;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        const xi = vs[i][0], yi = vs[i][1];
        const xj = vs[j][0], yj = vs[j][1];
        const intersect = ((yi > y) !== (yj > y)) &&
            (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

// Memeriksa apakah titik berada di SALAH SATU zona kampus UINSSC
function isInsideCampus(lat, lng) {
    if (isDrawModeActive) return true;
    if (CAMPUS_ZONES.length === 0) return true;
    const pt = [parseFloat(lat), parseFloat(lng)];
    return CAMPUS_ZONES.some(zone => isPointInSinglePolygon(pt, zone.polygon));
}

// Leaflet Map Picker Initialization (Masked, Center of All Zones & Comfortable Zoom 16-19)
function initMapPicker() {
    const container = document.getElementById('mapPicker');
    if (!container || typeof L === 'undefined') return;

    try {
        if (mapPickerInstance) {
            mapPickerInstance.remove();
        }

        // Feature Group untuk Menghitung Center & Bounds Seluruh 4 Zona Kampus
        const polygonGroup = L.featureGroup();
        CAMPUS_ZONES.forEach(z => {
            const poly = L.polygon(z.polygon);
            polygonGroup.addLayer(poly);
        });

        const combinedBounds = polygonGroup.getBounds();
        const centerAll = combinedBounds.getCenter();

        // Pin marker center tengah seluruh zona kampus (input koordinat tetap kosong sampai dipilih)
        currentLat = centerAll.lat.toFixed(6);
        currentLng = centerAll.lng.toFixed(6);

        // Map Initialization (Bebas Pan & Zoom dengan tombol penuntun ke area kampus)
        mapPickerInstance = L.map('mapPicker', {
            center: [centerAll.lat, centerAll.lng],
            zoom: 16,
            minZoom: 2,
            maxZoom: 22
        });

        // OpenStreetMap Layer
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            minZoom: 2,
            maxZoom: 22,
            maxNativeZoom: 19,
            attribution: '&copy; OpenStreetMap & UINSSC'
        }).addTo(mapPickerInstance);

        // 1. Render White Mask Overlay (Default Masking Putih)
        const outerWorld = [
            [85.0511, -179.99],
            [85.0511, 179.99],
            [-85.0511, 179.99],
            [-85.0511, -179.99]
        ];
        const campusHoles = CAMPUS_ZONES.map(z => z.polygon);
        const safeSvgRenderer = L.svg({ padding: 2.0 });

        campusMaskPolygon = L.polygon([outerWorld, ...campusHoles], {
            renderer: safeSvgRenderer,
            color: '#c59235',
            weight: 2.5,
            dashArray: '5, 5',
            fillColor: '#ffffff',
            fillOpacity: 0.76,
            interactive: false
        }).addTo(mapPickerInstance);

        // 2. Render Highlight Polygons untuk Setiap Zona Kampus
        CAMPUS_ZONES.forEach(zone => {
            const poly = L.polygon(zone.polygon, {
                color: '#c59235',
                weight: 2,
                fillColor: '#005a36',
                fillOpacity: 0.2
            }).addTo(mapPickerInstance);

            poly.bindTooltip(`<b>${zone.name}</b>`, { permanent: false, direction: 'center' });
        });

        // Auto Fit Bounds ke Seluruh Zona Kampus UINSSC saat pertama muat
        mapPickerInstance.fitBounds(combinedBounds, { padding: [20, 20] });

        // Marker Pin Titik Kerusakan TIDAK dimunculkan secara default (menunggu klik / GPS / pilih kawasan)
        mapMarkerInstance = null;

        // Map Click Event: Menempatkan / memindahkan marker ke titik klik secara presisi
        mapPickerInstance.on('click', function (e) {
            // Abaikan jika klik berasal dari dalam popup atau kontrol/tombol
            if (e.originalEvent && e.originalEvent.target && e.originalEvent.target.closest('.leaflet-popup, .leaflet-control, button, a')) {
                return;
            }

            if (isDrawModeActive) {
                handleMapClickForPolygon(e.latlng.lat, e.latlng.lng);
                return;
            }

            if (!mapMarkerInstance) {
                mapMarkerInstance = L.marker(e.latlng, { draggable: true }).addTo(mapPickerInstance);
                mapMarkerInstance.on('dragend', function () {
                    const pos = mapMarkerInstance.getLatLng();
                    updateCoordinatesDisplay(pos.lat, pos.lng, false);
                });
            } else {
                mapMarkerInstance.setLatLng(e.latlng);
            }

            const insideClick = isInsideCampus(e.latlng.lat, e.latlng.lng);
            if (!insideClick) {
                mapMarkerInstance.bindPopup(`
                    <div style="font-family:sans-serif; text-align:center; padding:6px 4px; min-width:180px;">
                        <div style="color:#ef4444; font-weight:700; font-size:12.5px; margin-bottom:4px;">
                            <i class="fa-solid fa-triangle-exclamation"></i> Di Luar Kawasan Kampus!
                        </div>
                        <div style="font-size:11px; color:#475569; margin-bottom:6px;">
                            Titik ini berada di luar area kampus UINSSC. Laporan tidak dapat diinput.
                        </div>
                        <button type="button" onclick="event.stopPropagation(); event.preventDefault(); focusMapToCampus(event);" onmousedown="event.stopPropagation();" style="background:#ef4444; color:#fff; border:none; padding:5px 12px; border-radius:6px; font-size:11px; font-weight:600; cursor:pointer;">
                            <i class="fa-solid fa-building-flag"></i> Area Kampus
                        </button>
                    </div>
                `).openPopup();
            } else {
                mapMarkerInstance.bindPopup('<b>Titik Lokasi Kerusakan</b><br>Geser pin jika perlu menyesuaikan posisi presisi.').openPopup();
            }

            updateCoordinatesDisplay(e.latlng.lat, e.latlng.lng, false);
        });
    } catch (err) {
        console.error('Error init map:', err);
    }
}

// Smart Map Camera Navigation saat pengguna memilih Kawasan / Gedung
function handleGedungSelectChange() {
    const select = document.getElementById('gedung');
    if (!select || !mapPickerInstance) return;

    const selectedOpt = select.options[select.selectedIndex];
    const zoneId = selectedOpt ? selectedOpt.getAttribute('data-zone') : null;

    if (zoneId) {
        const targetZone = CAMPUS_ZONES.find(z => z.id === zoneId);
        if (targetZone) {
            const poly = L.polygon(targetZone.polygon);
            const bounds = poly.getBounds();
            const center = bounds.getCenter();

            // Animasi kamera terbang ke kawasan kampus yang dipilih
            mapPickerInstance.flyToBounds(bounds, {
                padding: [30, 30],
                duration: 1.2,
                maxZoom: 18
            });

            // Pindahkan / buat pin marker ke tengah kawasan gedung yang dipilih
            if (!mapMarkerInstance) {
                mapMarkerInstance = L.marker([center.lat, center.lng], { draggable: true }).addTo(mapPickerInstance);
                mapMarkerInstance.on('dragend', function () {
                    const pos = mapMarkerInstance.getLatLng();
                    updateCoordinatesDisplay(pos.lat, pos.lng);
                    if (!isInsideCampus(pos.lat, pos.lng)) {
                        showToast('Info: Titik lokasi berada di luar batas utama zona gedung.', 'info');
                    }
                });
            } else {
                mapMarkerInstance.setLatLng([center.lat, center.lng]);
            }
            updateCoordinatesDisplay(center.lat, center.lng);
            mapMarkerInstance.bindPopup(`<b>${escapeHtml(selectedOpt.value)}</b><br>Kamera & titik lokasi disesuaikan ke area gedung ini.`).openPopup();
            showToast(`Fokus peta dipindahkan ke ${targetZone.name}.`, 'info');
        }
    }
    checkDuplicateWarning();
}

function focusMapToCampus(event) {
    if (event) {
        if (typeof event.stopPropagation === 'function') event.stopPropagation();
        if (typeof event.preventDefault === 'function') event.preventDefault();
    }
    if (!mapPickerInstance || CAMPUS_ZONES.length === 0) return;

    // Ambil Kawasan Kampus Utama secara presisi
    const mainCampusZone = CAMPUS_ZONES.find(z => z.id === 'kampus_utama') || CAMPUS_ZONES[0];
    const mainPoly = L.polygon(mainCampusZone.polygon);
    const mainBounds = mainPoly.getBounds();
    const mainCenter = mainBounds.getCenter();

    // Kamera terbang & zoom pas ke Kawasan Kampus Utama
    mapPickerInstance.flyToBounds(mainBounds, {
        padding: [35, 35],
        duration: 1.2,
        maxZoom: 18
    });

    if (!mapMarkerInstance) {
        mapMarkerInstance = L.marker([mainCenter.lat, mainCenter.lng], { draggable: true }).addTo(mapPickerInstance);
        mapMarkerInstance.on('dragend', function () {
            const pos = mapMarkerInstance.getLatLng();
            updateCoordinatesDisplay(pos.lat, pos.lng, false);
        });
    } else {
        mapMarkerInstance.setLatLng([mainCenter.lat, mainCenter.lng]);
    }
    mapMarkerInstance.bindPopup('<b>Area Kampus Utama UINSSC</b><br>Silakan geser pin ke gedung / ruangan spesifik yang rusak.').openPopup();

    // Reset tombol GPS jika sebelumnya berwarna merah karena out-of-bounds
    const btnGps = document.getElementById('btnGpsLocation');
    if (btnGps) {
        btnGps.classList.remove('btn-gps-error');
        btnGps.innerHTML = '<i class="fa-solid fa-location-crosshairs"></i> GPS Saya';
    }

    updateCoordinatesDisplay(mainCenter.lat, mainCenter.lng, false);
    showToast('Koordinat ditempatkan di tengah Kawasan Kampus Utama', 'success');
}

let campusMaskPolygon = null;
let isMaskEnabled = true;

function toggleCampusMask() {
    if (!mapPickerInstance || !campusMaskPolygon) return;
    const btn = document.getElementById('toggleMaskBtn');
    const container = document.getElementById('mapPicker');
    if (isMaskEnabled) {
        mapPickerInstance.removeLayer(campusMaskPolygon);
        isMaskEnabled = false;
        if (container) container.style.background = '#ffffff';
        if (btn) {
            btn.innerHTML = `<i class="fa-solid fa-eye" style="color:var(--gold);"></i> Masking`;
            btn.style.opacity = '0.75';
        }
        showToast('Masking dinonaktifkan (Peta penuh)', 'info');
    } else {
        campusMaskPolygon.addTo(mapPickerInstance);
        isMaskEnabled = true;
        if (container) container.style.background = '#ffffff';
        if (btn) {
            btn.innerHTML = `<i class="fa-solid fa-eye-slash" style="color:var(--gold);"></i> Masking`;
            btn.style.opacity = '1';
        }
        showToast('Masking fokus kampus diaktifkan', 'info');
    }
}

// ==========================================================================
// INTERACTIVE POLYGON DESIGNER TOOL (ALAT PENGUMPUL KOORDINAT INTERAKTIF)
// ==========================================================================
let isDrawModeActive = false;
let drawnPoints = [];
let drawnPolygonLayer = null;
let drawnMarkers = [];

function togglePolygonDrawMode() {
    isDrawModeActive = !isDrawModeActive;
    const btn = document.getElementById('btnToggleDrawMode');
    const tools = document.getElementById('drawModeTools');

    if (isDrawModeActive) {
        btn.classList.add('active');
        btn.style.background = 'var(--gold)';
        btn.style.color = '#fff';
        btn.innerHTML = '<i class="fa-solid fa-check"></i> Selesai / Nonaktifkan Mode';
        tools.classList.remove('hidden');
        showToast('Mode Gambar Polygon Aktif! Klik sudut-sudut kampus pada peta.', 'info');
    } else {
        btn.classList.remove('active');
        btn.style.background = '';
        btn.style.color = '';
        btn.innerHTML = '<i class="fa-solid fa-pen-ruler"></i> Aktifkan Mode Gambar Polygon';
        tools.classList.add('hidden');
    }
}

function handleMapClickForPolygon(lat, lng) {
    if (!isDrawModeActive) return false;

    const latFixed = parseFloat(lat.toFixed(6));
    const lngFixed = parseFloat(lng.toFixed(6));
    drawnPoints.push([latFixed, lngFixed]);

    if (typeof L !== 'undefined' && mapPickerInstance) {
        const ptMarker = L.circleMarker([latFixed, lngFixed], {
            radius: 5,
            color: '#f59e0b',
            fillColor: '#f59e0b',
            fillOpacity: 1
        }).addTo(mapPickerInstance);
        drawnMarkers.push(ptMarker);

        if (drawnPolygonLayer) {
            mapPickerInstance.removeLayer(drawnPolygonLayer);
        }
        if (drawnPoints.length >= 2) {
            drawnPolygonLayer = L.polygon(drawnPoints, {
                color: '#f59e0b',
                weight: 3,
                dashArray: '4, 4',
                fillColor: '#005a36',
                fillOpacity: 0.35
            }).addTo(mapPickerInstance);
        }
    }

    updatePolygonCodeOutput();
    return true;
}

function clearDrawnPolygon() {
    drawnPoints = [];
    if (drawnPolygonLayer && mapPickerInstance) {
        mapPickerInstance.removeLayer(drawnPolygonLayer);
        drawnPolygonLayer = null;
    }
    drawnMarkers.forEach(m => m.remove());
    drawnMarkers = [];
    updatePolygonCodeOutput();
    showToast('Semua titik polygon dibersihkan.', 'info');
}

function updatePolygonCodeOutput() {
    const area = document.getElementById('polygonOutputCode');
    if (!area) return;

    if (drawnPoints.length === 0) {
        area.value = 'const CAMPUS_POLYGON_POINTS = [];';
        return;
    }

    let code = 'const CAMPUS_POLYGON_POINTS = [\n';
    drawnPoints.forEach((pt, idx) => {
        const isLast = idx === drawnPoints.length - 1;
        code += `    [${pt[0]}, ${pt[1]}]${isLast ? '' : ','} // Titik ${idx + 1}\n`;
    });
    code += '];';

    area.value = code;
}

function copyPolygonCode() {
    const area = document.getElementById('polygonOutputCode');
    if (area && area.value) {
        navigator.clipboard.writeText(area.value);
        showToast('Array Kode Polygon berhasil disalin ke clipboard!', 'success');
    }
}

let isLocationGeofenceValid = true;

function applyGeofenceState(inside, lat, lng, isGps = false) {
    const latInp = document.getElementById('latInput');
    const lngInp = document.getElementById('lngInput');
    const coordFooter = document.getElementById('mapCoordFooter');
    const coordWarning = document.getElementById('coordWarningMsg');
    const btnGps = document.getElementById('btnGpsLocation');
    const btnSubmit = document.getElementById('btnSubmitReport');
    const btnReview = document.getElementById('btnReviewReport');

    if (inside) {
        isLocationGeofenceValid = true;

        if (coordFooter) coordFooter.classList.remove('coord-footer-error');
        if (coordWarning) coordWarning.style.display = 'none';

        if (latInp) {
            latInp.classList.remove('input-error-geofence');
            latInp.placeholder = 'Latitude (otomatis dari peta)';
        }
        if (lngInp) {
            lngInp.classList.remove('input-error-geofence');
            lngInp.placeholder = 'Longitude (otomatis dari peta)';
        }
        if (lat !== undefined && lng !== undefined) {
            currentLat = parseFloat(lat).toFixed(6);
            currentLng = parseFloat(lng).toFixed(6);
            if (latInp) latInp.value = currentLat;
            if (lngInp) lngInp.value = currentLng;
        }

        // Pulihkan warna tombol GPS ke normal
        if (btnGps) {
            btnGps.classList.remove('btn-gps-error');
            btnGps.innerHTML = '<i class="fa-solid fa-location-crosshairs"></i> GPS Saya';
        }

        if (btnSubmit) {
            const quota = getUserReportCount();
            if (quota.count >= 3) {
                btnSubmit.disabled = true;
                btnSubmit.classList.add('btn-disabled-quota');
                btnSubmit.title = 'Batas maksimal 3 laporan per akun tercapai. Hubungi pihak kampus secara langsung atau hapus laporan sebelumnya.';
                btnSubmit.innerHTML = '<i class="fa-solid fa-ban"></i> Batas Kuota Tercapai (3/3)';
            } else {
                btnSubmit.disabled = false;
                btnSubmit.classList.remove('btn-disabled-geofence');
                btnSubmit.classList.remove('btn-disabled-quota');
                btnSubmit.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Kirim Laporan';
                btnSubmit.removeAttribute('title');
            }
        }
        if (btnReview) {
            const quota = getUserReportCount();
            if (quota.count >= 3) {
                btnReview.disabled = true;
                btnReview.classList.add('btn-disabled-quota');
                btnReview.title = 'Batas maksimal 3 laporan per akun tercapai.';
            } else {
                btnReview.disabled = false;
                btnReview.classList.remove('btn-disabled-geofence');
                btnReview.classList.remove('btn-disabled-quota');
                btnReview.removeAttribute('title');
            }
        }
    } else {
        // DI LUAR KAWASAN KAMPUS
        isLocationGeofenceValid = false;
        currentLat = '';
        currentLng = '';

        // Beri warna merah pada kolom koordinat di bawah peta agar pengguna paham
        if (coordFooter) coordFooter.classList.add('coord-footer-error');
        if (coordWarning) coordWarning.style.display = 'flex';

        if (latInp) {
            latInp.value = '';
            latInp.placeholder = 'Di luar kawasan kampus';
            latInp.classList.add('input-error-geofence');
        }
        if (lngInp) {
            lngInp.value = '';
            lngInp.placeholder = 'Titik koordinat ditolak';
            lngInp.classList.add('input-error-geofence');
        }

        // Tombol GPS jadi merah jika lokasi tidak sesuai
        if (btnGps && isGps) {
            btnGps.classList.add('btn-gps-error');
            btnGps.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> GPS Saya (Di Luar Kampus)';
        }

        if (btnSubmit) {
            btnSubmit.disabled = true;
            btnSubmit.classList.add('btn-disabled-geofence');
            btnSubmit.innerHTML = '<i class="fa-solid fa-ban"></i> Terkunci (Di Luar Kampus)';
            btnSubmit.title = 'Formulir terkunci karena posisi berada di luar batas wilayah kampus UINSSC';
        }
        if (btnReview) {
            btnReview.disabled = true;
            btnReview.classList.add('btn-disabled-geofence');
            btnReview.title = 'Formulir terkunci karena posisi berada di luar batas wilayah kampus UINSSC';
        }
    }
}

function updateCoordinatesDisplay(lat, lng, isGps = false) {
    const inside = isInsideCampus(lat, lng);
    applyGeofenceState(inside, lat, lng, isGps);
}

function getCurrentGPSLocation() {
    if (!navigator.geolocation) {
        showToast('Browser Anda tidak mendukung Geolocation GPS', 'error');
        return;
    }

    showToast('Mengambil lokasi presisi GPS...', 'info');

    navigator.geolocation.getCurrentPosition(
        (position) => {
            const lat = position.coords.latitude;
            const lng = position.coords.longitude;
            const inside = isInsideCampus(lat, lng);
            const btnGps = document.getElementById('btnGpsLocation');

            if (mapPickerInstance) {
                mapPickerInstance.setView([lat, lng], 17);
                if (!mapMarkerInstance) {
                    mapMarkerInstance = L.marker([lat, lng], { draggable: true }).addTo(mapPickerInstance);
                    mapMarkerInstance.on('dragend', function () {
                        const pos = mapMarkerInstance.getLatLng();
                        updateCoordinatesDisplay(pos.lat, pos.lng, false);
                    });
                } else {
                    mapMarkerInstance.setLatLng([lat, lng]);
                }

                if (!inside) {
                    if (btnGps) {
                        btnGps.classList.add('btn-gps-error');
                        btnGps.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> GPS Saya (Di Luar Kampus)';
                    }
                    mapMarkerInstance.bindPopup(`
                        <div style="font-family:sans-serif; text-align:center; padding:6px 4px; min-width:180px;">
                            <div style="color:#ef4444; font-weight:700; font-size:12px; margin-bottom:4px;">
                                <i class="fa-solid fa-triangle-exclamation"></i> Di Luar Kawasan Kampus
                            </div>
                            <div style="font-size:11px; color:#475569; margin-bottom:6px;">
                                Titik GPS Anda berada di luar area kampus UINSSC.
                            </div>
                            <button type="button" onclick="event.stopPropagation(); event.preventDefault(); focusMapToCampus(event);" onmousedown="event.stopPropagation();" style="background:#ef4444; color:#fff; border:none; padding:5px 12px; border-radius:6px; font-size:11px; font-weight:600; cursor:pointer;">
                                <i class="fa-solid fa-building-flag"></i> Area Kampus
                            </button>
                        </div>
                    `).openPopup();
                } else {
                    if (btnGps) {
                        btnGps.classList.remove('btn-gps-error');
                        btnGps.innerHTML = '<i class="fa-solid fa-location-crosshairs"></i> GPS Saya';
                    }
                    mapMarkerInstance.bindPopup('<b>Lokasi GPS Anda Terkunci (Dalam Kampus)!</b><br>Geser pin jika perlu disesuaikan.').openPopup();
                    showToast('Lokasi presisi GPS terverifikasi di area kampus!', 'success');
                }
            }

            updateCoordinatesDisplay(lat, lng, true);
        },
        (error) => {
            console.warn('GPS Error', error);
            showToast('Gagal mengambil lokasi GPS. Silakan tentukan lokasi pada peta kampus.', 'error');
        },
        { enableHighAccuracy: true, timeout: 10000 }
    );
}

function resetReportLocationMarker() {
    if (mapMarkerInstance && mapPickerInstance) {
        mapPickerInstance.removeLayer(mapMarkerInstance);
        mapMarkerInstance = null;
    }
    currentLat = '';
    currentLng = '';
    const latInp = document.getElementById('latInput');
    const lngInp = document.getElementById('lngInput');
    const coordFooter = document.getElementById('mapCoordFooter');
    const coordWarning = document.getElementById('coordWarningMsg');
    const btnGps = document.getElementById('btnGpsLocation');

    if (coordFooter) coordFooter.classList.remove('coord-footer-error');
    if (coordWarning) coordWarning.style.display = 'none';

    if (btnGps) {
        btnGps.classList.remove('btn-gps-error');
        btnGps.innerHTML = '<i class="fa-solid fa-location-crosshairs"></i> GPS Saya';
    }

    if (latInp) {
        latInp.value = '';
        latInp.classList.remove('input-error-geofence');
        latInp.placeholder = 'Latitude (otomatis dari peta)';
    }
    if (lngInp) {
        lngInp.value = '';
        lngInp.classList.remove('input-error-geofence');
        lngInp.placeholder = 'Longitude (otomatis dari peta)';
    }
    const btnSubmit = document.getElementById('btnSubmitReport');
    if (btnSubmit) {
        btnSubmit.disabled = false;
        btnSubmit.classList.remove('btn-disabled-geofence');
        btnSubmit.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Kirim Laporan';
        btnSubmit.removeAttribute('title');
    }
    const btnReview = document.getElementById('btnReviewReport');
    if (btnReview) {
        btnReview.disabled = false;
        btnReview.classList.remove('btn-disabled-geofence');
        btnReview.removeAttribute('title');
    }
    isLocationGeofenceValid = true;
}

function escapeHtml(str) {
    if (!str) return '';
    if (typeof DOMPurify !== 'undefined') {
        return DOMPurify.sanitize(String(str));
    }
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function switchUserTab(tab) {
    const tabLapor = document.getElementById('tabLapor');
    const tabRiwayat = document.getElementById('tabRiwayat');
    const tabLacak = document.getElementById('tabLacak');
    const secForm = document.getElementById('sectionForm');
    const secRiwayat = document.getElementById('sectionRiwayat');
    const secLacak = document.getElementById('sectionLacak');

    if (tabLapor) tabLapor.classList.remove('active');
    if (tabRiwayat) tabRiwayat.classList.remove('active');
    if (tabLacak) tabLacak.classList.remove('active');

    if (secForm) secForm.classList.add('hidden');
    if (secRiwayat) secRiwayat.classList.add('hidden');
    if (secLacak) secLacak.classList.add('hidden');

    if (tab === 'lapor') {
        if (tabLapor) tabLapor.classList.add('active');
        if (secForm) secForm.classList.remove('hidden');
        checkUserReportQuota();
        if (mapPickerInstance) {
            setTimeout(() => mapPickerInstance.invalidateSize(), 300);
        }
    } else if (tab === 'riwayat') {
        if (tabRiwayat) tabRiwayat.classList.add('active');
        if (secRiwayat) secRiwayat.classList.remove('hidden');
        renderMyReportsHistory();
    } else {
        if (tabLacak) tabLacak.classList.add('active');
        if (secLacak) secLacak.classList.remove('hidden');
    }
}

function handleKategoriChange() {
    const select = document.getElementById('kategori');
    const wrapper = document.getElementById('kategoriLainnyaWrapper');
    const input = document.getElementById('kategoriLainnyaInput');

    if (select.value === 'Lainnya') {
        wrapper.classList.remove('hidden');
        input.required = true;
        input.focus();
    } else {
        wrapper.classList.add('hidden');
        input.required = false;
        input.value = '';
    }
    checkDuplicateWarning();
}

// Pencegahan Laporan Serupa / Duplikat (Smart Early Warning)
function checkDuplicateWarning() {
    const gedungEl = document.getElementById('gedung');
    const ruanganEl = document.getElementById('ruangan');
    const kategoriEl = document.getElementById('kategori');
    const warnBox = document.getElementById('duplicateWarningBox');
    const warnText = document.getElementById('duplicateWarningText');

    if (!gedungEl || !ruanganEl || !kategoriEl || !warnBox || !warnText) return;

    const gedung = gedungEl.value.trim();
    const ruangan = ruanganEl.value.trim().toLowerCase();
    let kategori = kategoriEl.value;
    if (kategori === 'Lainnya') {
        const custom = document.getElementById('kategoriLainnyaInput').value.trim();
        if (custom) kategori = custom;
    }

    if (!gedung || !ruangan || !kategori || kategori === '') {
        warnBox.classList.add('hidden');
        return;
    }

    // Cari laporan aktif yang belum selesai di gedung & ruangan ini dengan kategori serupa
    const matched = reportsData.filter(r => 
        (r.status === 'Diajukan' || r.status === 'Diproses') &&
        r.gedung === gedung &&
        (r.ruangan.toLowerCase().includes(ruangan) || ruangan.includes(r.ruangan.toLowerCase())) &&
        r.kategori.toLowerCase().includes(kategori.toLowerCase())
    );

    if (matched.length > 0) {
        const first = matched[0];
        warnText.innerHTML = `Laporan aktif terkait <strong>${escapeHtml(first.kategori)}</strong> di ruangan ini telah dilaporkan sebelumnya oleh <em>${escapeHtml(first.namaPelapor)}</em> (Tiket: <strong>${first.id}</strong>) berstatus <strong style="color:var(--gold);">${first.status}</strong>.<br>Ada total <strong>${matched.length} laporan</strong> serupa yang sedang ditangani.`;
        warnBox.classList.remove('hidden');
    } else {
        warnBox.classList.add('hidden');
    }
}

const MAX_UPLOAD_FILE_SIZE = 5 * 1024 * 1024; // Maksimal 5 MB

function processUploadedImageFile(file) {
    if (!file) return;

    if (!file.type || !file.type.startsWith('image/')) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'error',
                title: 'Format Berkas Tidak Sesuai',
                text: 'Harap pilih berkas foto atau gambar dengan format JPG, JPEG, PNG, atau WebP.',
                confirmButtonColor: '#005a36'
            });
        } else {
            showToast('Format berkas tidak valid! Harap unggah file gambar.', 'error');
        }
        const fileInput = document.getElementById('fileInput');
        if (fileInput) fileInput.value = '';
        return;
    }

    if (file.size > MAX_UPLOAD_FILE_SIZE) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'error',
                title: 'Ukuran Foto Terlalu Besar',
                html: `
                    <div style="font-size:13.5px; line-height:1.6; color:#475569; text-align:left;">
                        <p style="margin-bottom:8px;">Foto yang Anda pilih berukuran <strong>${sizeMb} MB</strong>.</p>
                        <p style="margin-bottom:8px;">Batas maksimal ukuran berkas foto adalah <strong>5.00 MB</strong>.</p>
                        <p style="margin:0; font-size:12px; color:#64748b;">Silakan pilih berkas foto lain yang tidak melebihi 5 MB.</p>
                    </div>
                `,
                confirmButtonText: 'Pilih Foto Lain',
                confirmButtonColor: '#005a36'
            });
        } else {
            showToast(`Ukuran foto (${sizeMb} MB) melebihi batas 5MB!`, 'error');
        }
        const fileInput = document.getElementById('fileInput');
        if (fileInput) fileInput.value = '';
        return;
    }

    showToast('Memproses dan memvalidasi foto bukti fisik...', 'info');
    currentUploadedFile = file;

    const reader = new FileReader();
    reader.onload = function (e) {
        const rawData = e.target.result;
        const img = new Image();
        img.onload = function () {
            try {
                // Kompresi resolusi gambar ke batas maksimal 1600px dengan kualitas prima (mencegah overflow storage)
                const maxDim = 1600;
                let w = img.width;
                let h = img.height;
                if (w > maxDim || h > maxDim) {
                    if (w > h) {
                        h = Math.round((h * maxDim) / w);
                        w = maxDim;
                    } else {
                        w = Math.round((w * maxDim) / h);
                        h = maxDim;
                    }
                }
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                selectedImage = canvas.toDataURL('image/jpeg', 0.85);
            } catch (err) {
                console.warn('Canvas resize notice', err);
                selectedImage = rawData;
            }

            const dropzoneText = document.getElementById('dropzoneText');
            const previewBox = document.getElementById('previewBox');
            const imgPreview = document.getElementById('imgPreview');

            if (dropzoneText) dropzoneText.classList.add('hidden');
            if (previewBox) previewBox.classList.remove('hidden');
            if (imgPreview) {
                imgPreview.src = selectedImage;
                imgPreview.style.cursor = 'pointer';
                imgPreview.onclick = () => openImagePreview(selectedImage, 'Pratinjau Foto Bukti Kerusakan Fisik');
                imgPreview.title = 'Klik untuk memperbesar gambar bukti';
            }
            showToast('Foto bukti fisik berhasil diunggah (Maksimal 5MB terverifikasi).', 'success');
        };
        img.onerror = function () {
            selectedImage = rawData;
            const dropzoneText = document.getElementById('dropzoneText');
            const previewBox = document.getElementById('previewBox');
            const imgPreview = document.getElementById('imgPreview');

            if (dropzoneText) dropzoneText.classList.add('hidden');
            if (previewBox) previewBox.classList.remove('hidden');
            if (imgPreview) imgPreview.src = selectedImage;
            showToast('Foto bukti fisik berhasil diunggah.', 'success');
        };
        img.src = rawData;
    };
    reader.readAsDataURL(file);
}

function handleFileChange(event) {
    const file = event.target.files && event.target.files[0];
    if (file) {
        processUploadedImageFile(file);
    }
}

function initDropzoneHandlers() {
    const dropzone = document.getElementById('uploadDropzoneBox');
    if (!dropzone) return;

    ['dragenter', 'dragover'].forEach(evtName => {
        dropzone.addEventListener(evtName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.add('dragover');
        });
    });

    ['dragleave', 'drop'].forEach(evtName => {
        dropzone.addEventListener(evtName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.classList.remove('dragover');
        });
    });

    dropzone.addEventListener('drop', (e) => {
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            const file = e.dataTransfer.files[0];
            processUploadedImageFile(file);
        }
    });
}

function removeFoto(event) {
    if (event) event.stopPropagation();
    selectedImage = '';
    currentUploadedFile = null;
    document.getElementById('fileInput').value = '';
    document.getElementById('imgPreview').src = '';
    document.getElementById('previewBox').classList.add('hidden');
    document.getElementById('dropzoneText').classList.remove('hidden');
}

// Modal Tinjau Laporan Sebelum Dikirim (Pre-Submission Review)
function openReviewBeforeSubmit() {
    const quota = getUserReportCount();
    if (quota.count >= 3) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'warning',
                title: 'Batas Maksimal 3 Laporan Tercapai',
                html: `
                    <div style="font-size:13px; line-height:1.6; color:#475569; text-align:left;">
                        <p style="margin-bottom:8px;">Akun Anda saat ini telah memiliki <strong>${quota.count} laporan</strong> yang tercatat di sistem.</p>
                        <p style="margin-bottom:8px;">Satu akun dibatasi maksimal mengirim <strong>3 laporan</strong>. Jika Anda memerlukan pengaduan fasilitas lainnya:</p>
                        <ul style="padding-left:18px; margin:0 0 10px 0;">
                            <li>Hubungi pihak kampus secara langsung via Unit Sarpras (Email: <strong>sarpras@uinssc.ac.id</strong> / Telp: <strong>(0231) 481-264</strong>).</li>
                            <li>Atau <strong>hapus laporan sebelumnya</strong> yang sudah tidak diperlukan pada tab <strong>Riwayat Laporan</strong>.</li>
                        </ul>
                    </div>
                `,
                confirmButtonText: 'Buka Riwayat Laporan',
                showCancelButton: true,
                cancelButtonText: 'Tutup',
                confirmButtonColor: '#005a36'
            }).then((res) => {
                if (res.isConfirmed) {
                    switchUserTab('riwayat');
                }
            });
        } else {
            showToast('Satu akun maksimal mengirim 3 laporan. Hapus laporan sebelumnya atau hubungi pihak kampus secara langsung.', 'error');
        }
        return;
    }

    const form = document.getElementById('publicReportForm');
    if (!form.checkValidity()) {
        form.reportValidity();
        return;
    }

    if (!selectedImage) {
        showToast('Foto bukti fisik kerusakan wajib diunggah!', 'error');
        const dropzone = document.getElementById('uploadDropzoneBox');
        if (dropzone) {
            dropzone.scrollIntoView({ behavior: 'smooth', block: 'center' });
            dropzone.style.borderColor = '#ef4444';
            dropzone.style.boxShadow = '0 0 16px rgba(239, 68, 68, 0.4)';
            setTimeout(() => {
                dropzone.style.borderColor = '';
                dropzone.style.boxShadow = '';
            }, 2500);
        }
        return;
    }

    const latCheck = document.getElementById('latInput').value || currentLat;
    const lngCheck = document.getElementById('lngInput').value || currentLng;
    if (!latCheck || !lngCheck || !isInsideCampus(latCheck, lngCheck)) {
        showToast('Posisi di luar kawasan kampus UINSSC! Tentukan lokasi di dalam area kampus.', 'error');
        const coordFooter = document.getElementById('mapCoordFooter');
        if (coordFooter) {
            coordFooter.classList.add('coord-footer-error');
            coordFooter.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        const coordWarning = document.getElementById('coordWarningMsg');
        if (coordWarning) coordWarning.style.display = 'flex';
        return;
    }

    const nama = document.getElementById('namaPelapor').value.trim();
    const nim = document.getElementById('nimNip').value.trim();
    const peran = document.getElementById('peranPelapor').value;
    const kontak = document.getElementById('kontakPelapor').value.trim();
    const gedung = document.getElementById('gedung').value;
    const ruangan = document.getElementById('ruangan').value.trim();
    let kategori = document.getElementById('kategori').value;
    if (kategori === 'Lainnya') {
        const customCat = document.getElementById('kategoriLainnyaInput').value.trim();
        kategori = customCat ? `Lainnya (${customCat})` : 'Fasilitas Lainnya';
    }
    const urgensi = document.getElementById('urgensi').value;
    const deskripsi = document.getElementById('deskripsi').value.trim();
    const lat = document.getElementById('latInput').value || currentLat;
    const lng = document.getElementById('lngInput').value || currentLng;

    const content = document.getElementById('reviewModalContent');
    content.innerHTML = `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
            <div><span style="color:var(--text-muted); font-size:12px; display:block;">Pelapor:</span><strong>${escapeHtml(nama)}</strong> (${escapeHtml(nim)})</div>
            <div><span style="color:var(--text-muted); font-size:12px; display:block;">Peran & Kontak:</span>${escapeHtml(peran)} - ${escapeHtml(kontak)}</div>
            <div><span style="color:var(--text-muted); font-size:12px; display:block;">Lokasi Gedung:</span>${escapeHtml(gedung)}</div>
            <div><span style="color:var(--text-muted); font-size:12px; display:block;">Ruangan:</span><strong>${escapeHtml(ruangan)}</strong></div>
            <div><span style="color:var(--text-muted); font-size:12px; display:block;">Kategori Fasilitas:</span><strong style="color:var(--gold);">${escapeHtml(kategori)}</strong></div>
            <div><span style="color:var(--text-muted); font-size:12px; display:block;">Tingkat Urgensi:</span><span class="dot-urgensi dot-${urgensi}"></span> <strong>${escapeHtml(urgensi)}</strong></div>
        </div>
        <div style="margin-bottom:12px; padding:8px 12px; background:rgba(0,0,0,0.1); border-radius:8px;">
            <i class="fa-solid fa-map-pin" style="color:var(--gold);"></i> <strong>Koordinat Presisi GPS:</strong> <span style="font-family:monospace; color:var(--gold);">${lat}, ${lng}</span>
        </div>
        <div style="margin-bottom:14px;">
            <span style="color:var(--text-muted); font-size:12px; display:block;">Deskripsi Kerusakan:</span>
            <p style="background:rgba(0,0,0,0.15); padding:10px; border-radius:8px; margin-top:4px;">${escapeHtml(deskripsi)}</p>
        </div>
        <div>
            <span style="color:var(--text-muted); font-size:12px; display:block; margin-bottom:6px;">Foto Bukti Fisik:</span>
            <img src="${selectedImage}" alt="Foto Bukti" style="max-height:150px; border-radius:8px; border:1px solid var(--border-color); object-fit:cover;">
        </div>
    `;

    document.getElementById('reviewModal').classList.remove('hidden');
}

function closeReviewModal() {
    const m = document.getElementById('reviewModal');
    if (m) m.classList.add('hidden');
}

function confirmSubmitReport() {
    closeReviewModal();
    const form = document.getElementById('publicReportForm');
    if (form) {
        form.requestSubmit();
    }
}

// Anti-Spam & Submission Logic
const SUBMIT_COOLDOWN_MS = 45 * 1000; // 45 Detik Cooldown Anti-Spam

async function handlePublicFormSubmit(event) {
    event.preventDefault();

    // 0. Quota Guard: Maksimal 3 Laporan per Akun
    const quota = getUserReportCount();
    if (quota.count >= 3) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'warning',
                title: 'Batas Maksimal 3 Laporan Tercapai',
                html: `
                    <div style="font-size:13px; line-height:1.6; color:#475569; text-align:left;">
                        <p style="margin-bottom:8px;">Akun Anda saat ini telah memiliki <strong>${quota.count} laporan</strong> yang tercatat di sistem.</p>
                        <p style="margin-bottom:8px;">Satu akun dibatasi maksimal mengirim <strong>3 laporan</strong>. Jika Anda memerlukan pengaduan fasilitas lainnya:</p>
                        <ul style="padding-left:18px; margin:0 0 10px 0;">
                            <li>Hubungi pihak kampus secara langsung via Unit Sarpras (Email: <strong>sarpras@uinssc.ac.id</strong> / Telp: <strong>(0231) 481-264</strong>).</li>
                            <li>Atau <strong>hapus laporan sebelumnya</strong> yang sudah tidak diperlukan pada tab <strong>Riwayat Laporan</strong>.</li>
                        </ul>
                    </div>
                `,
                confirmButtonText: 'Buka Riwayat Laporan',
                showCancelButton: true,
                cancelButtonText: 'Tutup',
                confirmButtonColor: '#005a36'
            }).then((res) => {
                if (res.isConfirmed) {
                    switchUserTab('riwayat');
                }
            });
        } else {
            showToast('Satu akun maksimal mengirim 3 laporan. Hapus laporan sebelumnya atau hubungi pihak kampus secara langsung.', 'error');
        }
        return;
    }

    // 1. Wajib Gambar Check
    if (!selectedImage) {
        showToast('Foto bukti fisik kerusakan wajib diunggah!', 'error');
        const dropzone = document.getElementById('uploadDropzoneBox');
        if (dropzone) {
            dropzone.scrollIntoView({ behavior: 'smooth', block: 'center' });
            dropzone.style.borderColor = '#ef4444';
            dropzone.style.boxShadow = '0 0 16px rgba(239, 68, 68, 0.4)';
            setTimeout(() => {
                dropzone.style.borderColor = '';
                dropzone.style.boxShadow = '';
            }, 2500);
        }
        return;
    }

    // Geofencing Campus Boundary Guard
    const submitLat = document.getElementById('latInput').value || currentLat;
    const submitLng = document.getElementById('lngInput').value || currentLng;
    if (!submitLat || !submitLng || !isInsideCampus(submitLat, submitLng)) {
        showToast('Gagal mengirim! Posisi Anda terdeteksi di luar kawasan kampus UINSSC. Pengaduan sarpras tidak dapat diinput.', 'error');
        const coordFooter = document.getElementById('mapCoordFooter');
        if (coordFooter) {
            coordFooter.classList.add('coord-footer-error');
            coordFooter.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        const coordWarning = document.getElementById('coordWarningMsg');
        if (coordWarning) coordWarning.style.display = 'flex';
        return;
    }

    const namaPelapor = document.getElementById('namaPelapor').value.trim();
    const nimNip = document.getElementById('nimNip').value.trim();
    const peranPelapor = document.getElementById('peranPelapor').value;
    const kontakPelapor = document.getElementById('kontakPelapor').value.trim();
    const gedung = document.getElementById('gedung').value;
    const ruangan = document.getElementById('ruangan').value.trim();
    const lat = document.getElementById('latInput').value || currentLat;
    const lng = document.getElementById('lngInput').value || currentLng;
    let kategori = document.getElementById('kategori').value;
    if (kategori === 'Lainnya') {
        const customCat = document.getElementById('kategoriLainnyaInput').value.trim();
        kategori = customCat ? `Lainnya (${customCat})` : 'Fasilitas Lainnya';
    }
    const urgensi = document.getElementById('urgensi').value;
    const deskripsi = document.getElementById('deskripsi').value.trim();

    // 2. Anti-Spam: Rate Limit Cooldown
    const lastSubmitTime = parseInt(localStorage.getItem('SIMPEL_LAST_SUBMIT_TIME') || '0', 10);
    const nowMs = Date.now();
    if (nowMs - lastSubmitTime < SUBMIT_COOLDOWN_MS) {
        const remaining = Math.ceil((SUBMIT_COOLDOWN_MS - (nowMs - lastSubmitTime)) / 1000);
        showToast(`Harap tunggu ${remaining} detik sebelum mengirim laporan baru (Perlindungan Anti-Spam).`, 'error');
        return;
    }

    // 3. Anti-Spam: Cegah pelapor yang sama mengirim laporan ganda di ruangan & kategori yang sama saat masih aktif
    const sameActiveReport = reportsData.find(r => 
        r.nimNip.toLowerCase() === nimNip.toLowerCase() &&
        r.gedung === gedung &&
        r.ruangan.toLowerCase() === ruangan.toLowerCase() &&
        r.kategori.toLowerCase() === kategori.toLowerCase() &&
        (r.status === 'Diajukan' || r.status === 'Diproses')
    );
    if (sameActiveReport) {
        showToast(`Anda sudah memiliki laporan aktif (#${sameActiveReport.id}) untuk masalah ini. Cek tab 'Riwayat Laporan'.`, 'error');
        return;
    }

    // 4. Loading state tombol kirim
    const submitBtn = document.getElementById('btnSubmitReport');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Mengirim Laporan...';
    }

    const year = new Date().getFullYear();
    const ticketCode = `TRK-${year}-${Math.floor(100 + Math.random() * 900)}`;

    const now = new Date();
    const timeStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    // Upload berkas fisik ke server backend jika tersedia koneksi API
    let finalFoto = selectedImage;
    if (currentUploadedFile) {
        try {
            const fd = new FormData();
            fd.append('foto', currentUploadedFile);
            const upRes = await fetch('../api/upload.php', {
                method: 'POST',
                body: fd
            }).catch(() => fetch('../api/index.php?resource=upload', {
                method: 'POST',
                body: fd
            }));
            if (upRes && upRes.ok) {
                const upJson = await upRes.json();
                if (upJson && upJson.status === 'success' && upJson.filePath) {
                    finalFoto = upJson.filePath;
                }
            }
        } catch(upErr) {
            console.warn('API upload offline, menyimpan foto lokal terkompresi', upErr);
        }
    }

    const newReport = {
        id: ticketCode,
        namaPelapor,
        nimNip,
        peranPelapor,
        kontakPelapor,
        gedung,
        ruangan,
        lat,
        lng,
        kategori,
        urgensi,
        deskripsi,
        foto: finalFoto,
        status: 'Diajukan',
        teknisi: 'Belum Ditunjuk',
        catatanAdmin: 'Laporan telah diterima dan diteruskan ke tim pemeliharaan Sarpras Kampus UINSSC.',
        tanggalLapor: timeStr,
        tanggalUpdate: timeStr
    };

    // Kirim single report ke database MySQL jika online
    try {
        await fetch('../api/reports.php?action=create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newReport)
        }).catch(() => fetch('../api/index.php?resource=reports&action=create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newReport)
        }));
    } catch(e) {
        console.info('Pemberitahuan: API offline, laporan disimpan di lokal storage.');
    }

    reportsData.unshift(newReport);
    await saveReports();

    // Catat timestamp dan tiket ke riwayat lokal
    localStorage.setItem('SIMPEL_LAST_SUBMIT_TIME', String(nowMs));
    saveMyTicketId(ticketCode);

    lastTicketCode = ticketCode;
    document.getElementById('createdTicketDisplay').innerText = ticketCode;
    renderTicketQRCode(ticketCode);
    document.getElementById('successModal').classList.remove('hidden');

    // Reset Form
    document.getElementById('publicReportForm').reset();
    currentUploadedFile = null;
    selectedImage = '';
    prefillPelaporDataFromSession();
    resetReportLocationMarker();
    removeFoto();
    handleKategoriChange();
    checkDuplicateWarning();

    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Kirim Laporan';
    }
}

// ==========================================================================
// PELACAKAN QR CODE RESMI & VERIFIKASI DIGITAL SIMPEL UINSSC
// ==========================================================================

function getTicketTrackingUrl(ticketId) {
    if (!ticketId) return window.location.href;
    const origin = window.location.origin;
    let pathname = window.location.pathname;

    // Pastikan path selalu mengarah ke portal pelapor (pages/user.html)
    if (!pathname.endsWith('user.html')) {
        if (pathname.endsWith('/') || pathname.endsWith('index.html')) {
            pathname = pathname.replace(/index\.html$/, '') + 'pages/user.html';
        } else if (!pathname.includes('pages/')) {
            pathname = pathname.replace(/\/[^/]*$/, '') + '/pages/user.html';
        }
    }

    if (window.location.protocol === 'file:') {
        return `https://simpel.uinssc.ac.id/pages/user.html?track=${encodeURIComponent(ticketId)}`;
    }
    return `${window.location.protocol}//${window.location.host}${pathname}?track=${encodeURIComponent(ticketId)}`;
}

function generateQrCodeDataUrl(text, size = 140) {
    return new Promise((resolve) => {
        try {
            if (typeof QRCode === 'undefined') {
                return resolve('');
            }
            const tempDiv = document.createElement('div');
            tempDiv.style.position = 'fixed';
            tempDiv.style.top = '-9999px';
            tempDiv.style.left = '-9999px';
            tempDiv.style.visibility = 'hidden';
            document.body.appendChild(tempDiv);

            new QRCode(tempDiv, {
                text: text,
                width: size,
                height: size,
                colorDark: "#005a36",
                colorLight: "#ffffff",
                correctLevel: QRCode.CorrectLevel.M
            });

            setTimeout(() => {
                const canvas = tempDiv.querySelector('canvas');
                const img = tempDiv.querySelector('img');
                let dataUrl = '';
                if (canvas) {
                    try { dataUrl = canvas.toDataURL('image/png'); } catch (e) {}
                } else if (img && img.src) {
                    dataUrl = img.src;
                }
                tempDiv.remove();
                resolve(dataUrl);
            }, 60);
        } catch (e) {
            console.warn('QR Code generation notice', e);
            resolve('');
        }
    });
}

// Render QR Code untuk Tiket Pelaporan (QRCode.js) dengan URL Live Tracking
function renderTicketQRCode(ticketId) {
    const box = document.getElementById('ticketQrBox');
    if (!box) return;
    box.innerHTML = '';

    const trackingUrl = getTicketTrackingUrl(ticketId);

    if (typeof QRCode !== 'undefined') {
        try {
            new QRCode(box, {
                text: trackingUrl,
                width: 120,
                height: 120,
                colorDark: "#005a36",
                colorLight: "#ffffff",
                correctLevel: QRCode.CorrectLevel.M
            });
            box.style.cursor = 'pointer';
            box.title = 'Klik untuk menyalin tautan pelacakan tiket';
            box.onclick = () => copyTrackingLink(ticketId);
        } catch (e) {
            console.warn('QRCode error', e);
            box.innerHTML = `<span style="font-family:monospace; font-weight:800; color:#005a36;">${escapeHtml(ticketId)}</span>`;
        }
    } else {
        box.innerHTML = `<span style="font-family:monospace; font-weight:800; color:#005a36;">${escapeHtml(ticketId)}</span>`;
    }
}

function copyTrackingLink(ticketId) {
    const code = ticketId || lastTicketCode;
    if (!code) {
        showToast('Kode tiket belum tersedia.', 'warning');
        return;
    }
    const url = getTicketTrackingUrl(code);
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => {
            showToast(`Tautan pelacakan tiket #${code} berhasil disalin!`, 'success');
        }).catch(() => {
            prompt('Salin link pelacakan tiket ini:', url);
        });
    } else {
        prompt('Salin link pelacakan tiket ini:', url);
    }
}
window.copyTrackingLink = copyTrackingLink;

function handleUrlTrackingParam() {
    try {
        const params = new URLSearchParams(window.location.search);
        const code = params.get('track') || params.get('ticket') || params.get('id');
        if (code) {
            switchUserTab('lacak');
            const input = document.getElementById('ticketSearchInput');
            if (input) {
                input.value = code.trim();
                setTimeout(() => {
                    doSearchTicket();
                    const trackerBox = document.getElementById('trackerOutput');
                    if (trackerBox) {
                        trackerBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                    showToast(`Memuat hasil pelacakan tiket #${code} dari pemindaian QR Code`, 'success');
                }, 250);
            }
        }
    } catch (e) {
        console.warn('URL tracking param notice', e);
    }
}

function copyCreatedCode() {
    if (!lastTicketCode) return;
    navigator.clipboard.writeText(lastTicketCode).then(() => {
        showToast(`Kode tiket ${lastTicketCode} berhasil disalin!`, 'success');
    }).catch(() => {
        showToast(`Kode tiket: ${lastTicketCode}`, 'info');
    });
}

function closeSuccessModal() {
    const modal = document.getElementById('successModal');
    if (modal) modal.classList.add('hidden');
    if (lastTicketCode) {
        switchUserTab('lacak');
        const input = document.getElementById('ticketSearchInput');
        if (input) {
            input.value = lastTicketCode;
            doSearchTicket();
        }
    }
}

// ==========================================================================
// MODAL LIGHTBOX PRATINJAU FOTO BUKTI (Anti Layar Putih Kosong)
// ==========================================================================

function openImagePreview(imgSrc, title = 'Foto Bukti Fisik Kerusakan') {
    if (!imgSrc) {
        showToast('Tidak ada foto bukti yang dapat ditampilkan.', 'info');
        return;
    }

    const modal = document.getElementById('imageLightboxModal');
    const modalImg = document.getElementById('imageLightboxImg');
    const modalTitle = document.getElementById('imageLightboxTitle');
    const downloadBtn = document.getElementById('imageLightboxDownloadBtn');

    if (modal && modalImg) {
        modalImg.src = imgSrc;
        if (modalTitle) modalTitle.innerText = title;
        if (downloadBtn) {
            downloadBtn.href = imgSrc;
            downloadBtn.download = `BUKTI_SARPRAS_${Date.now()}.jpg`;
        }
        modal.classList.remove('hidden');
        return;
    }

    // Fallback jendela aman (menulis tag <img> resmi tanpa navigasi langsung data: URI)
    const w = window.open('', '_blank');
    if (w) {
        w.document.open();
        w.document.write(`
            <!DOCTYPE html>
            <html lang="id">
            <head>
                <meta charset="UTF-8">
                <title>${escapeHtml(title)}</title>
                <style>
                    body { margin:0; padding:20px; background:#0b1320; color:#fff; display:flex; flex-direction:column; align-items:center; justify-content:center; min-height:100vh; font-family:sans-serif; }
                    img { max-width:92vw; max-height:85vh; object-fit:contain; border-radius:8px; box-shadow:0 10px 40px rgba(0,0,0,0.6); }
                    .bar { margin-bottom:14px; display:flex; gap:12px; }
                    button, a { background:#005a36; color:#fff; border:none; padding:8px 16px; border-radius:6px; cursor:pointer; font-weight:bold; text-decoration:none; font-size:13px; }
                </style>
            </head>
            <body>
                <div class="bar">
                    <a href="${imgSrc}" download="bukti_sarpras.jpg">Unduh Gambar</a>
                    <button onclick="window.close()">Tutup Jendela</button>
                </div>
                <img src="${imgSrc}" alt="${escapeHtml(title)}">
            </body>
            </html>
        `);
        w.document.close();
    }
}
window.openImagePreview = openImagePreview;

function closeImageLightbox(event) {
    if (event && event.target && event.target.id !== 'imageLightboxModal') {
        return;
    }
    const modal = document.getElementById('imageLightboxModal');
    if (modal) modal.classList.add('hidden');
}
window.closeImageLightbox = closeImageLightbox;

// ==========================================================================
// GENERATOR DOKUMEN BUKTI RESMI TIKET PDF & PRINT (html2pdf.js & Native Print)
// ==========================================================================

function buildOfficialTicketPdfHtml(report, qrDataUrl, trackingUrl) {
    return `
        <!-- KOP RESMI INSTITUSI -->
        <div style="border-bottom: 2.5px solid #005a36; padding-bottom: 8px; margin-bottom: 12px; display: flex; align-items: center; justify-content: space-between;">
            <div style="display: flex; align-items: center; gap: 12px;">
                <img src="../assets/img/logo.png" style="height: 52px; max-width: 70px; object-fit: contain;" onerror="this.style.display='none'">
                <div>
                    <div style="font-size: 11px; font-weight: 700; color: #64748b; letter-spacing: 0.5px; text-transform: uppercase;">Kementerian Agama Republik Indonesia</div>
                    <h1 style="font-size: 15px; font-weight: 900; color: #005a36; margin: 1px 0 2px 0; text-transform: uppercase; letter-spacing: 0.5px;">UIN SIBER SYEKH NURJATI CIREBON</h1>
                    <div style="font-size: 10.5px; font-weight: 700; color: #c59235;">SISTEM INFORMASI PELAPORAN &amp; PEMELIHARAAN SARANA PRASARANA (SIMPEL)</div>
                    <div style="font-size: 9px; color: #64748b; margin-top: 1px;">Jl. Perjuangan, Sunyaragi, Kec. Kesambi, Kota Cirebon, Jawa Barat 45132 &bull; www.uinssc.ac.id</div>
                </div>
            </div>
            <div style="text-align: right; min-width: 140px;">
                <div style="display: inline-block; padding: 3px 8px; background: #ecfdf5; border: 1px solid #059669; border-radius: 4px; font-size: 9px; font-weight: 800; color: #005a36; letter-spacing: 0.5px;">LEMBAR BUKTI RESMI</div>
                <div style="font-family: monospace; font-size: 15px; font-weight: 900; color: #005a36; margin-top: 4px;">${escapeHtml(report.id)}</div>
                <div style="font-size: 9px; color: #64748b;">E-Dokumen Terverifikasi</div>
            </div>
        </div>

        <!-- PITA STATUS & KODE TIKET -->
        <div style="background: #f8fafc; border: 1.5px dashed #005a36; border-radius: 8px; padding: 10px 16px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center;">
            <div>
                <div style="font-size: 9.5px; text-transform: uppercase; font-weight: 800; color: #64748b; letter-spacing: 0.6px;">Kode Tiket Pelaporan Sarpras</div>
                <div style="font-size: 22px; font-weight: 900; font-family: monospace; color: #005a36; margin: 2px 0; letter-spacing: 1px;">${escapeHtml(report.id)}</div>
                <div style="font-size: 10.5px; color: #475569;">Waktu Pengajuan: <strong>${escapeHtml(report.tanggalLapor)} WIB</strong></div>
            </div>
            <div style="text-align: right;">
                <div style="display: inline-block; background: #005a36; color: #ffffff; padding: 5px 16px; border-radius: 14px; font-size: 11px; font-weight: 800; letter-spacing: 0.5px;">
                    STATUS: ${escapeHtml(report.status).toUpperCase()}
                </div>
                <div style="font-size: 10px; color: #64748b; margin-top: 4px;">Tingkat Urgensi: <strong style="color: #0f172a;">${escapeHtml(report.urgensi)}</strong></div>
            </div>
        </div>

        <!-- TABEL RINCIAN LAPORAN -->
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 11px; border: 1px solid #cbd5e1;">
            <tbody>
                <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding: 6px 10px; font-weight: 700; width: 28%; color: #475569; background: #f8fafc;">Nama Pelapor / NIM/NIP</td>
                    <td style="padding: 6px 10px; color: #0f172a; font-weight: 700;">${escapeHtml(report.namaPelapor)} <span style="font-family: monospace; color: #005a36;">(${escapeHtml(report.nimNip)})</span></td>
                </tr>
                <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding: 6px 10px; font-weight: 700; color: #475569; background: #f8fafc;">Status Civitas &amp; Kontak</td>
                    <td style="padding: 6px 10px; color: #0f172a;">${escapeHtml(report.peranPelapor)} &bull; No. HP/WA: <strong>${escapeHtml(report.kontakPelapor)}</strong></td>
                </tr>
                <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding: 6px 10px; font-weight: 700; color: #475569; background: #f8fafc;">Kawasan &amp; Gedung Kampus</td>
                    <td style="padding: 6px 10px; color: #0f172a; font-weight: 700;">${escapeHtml(report.gedung)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding: 6px 10px; font-weight: 700; color: #475569; background: #f8fafc;">Ruangan / Lokasi Spesifik</td>
                    <td style="padding: 6px 10px; color: #0f172a;">${escapeHtml(report.ruangan)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding: 6px 10px; font-weight: 700; color: #475569; background: #f8fafc;">Koordinat GPS Geofencing</td>
                    <td style="padding: 6px 10px; color: #c59235; font-family: monospace; font-weight: 700;">Latitude: ${escapeHtml(report.lat || '-6.737400')}, Longitude: ${escapeHtml(report.lng || '108.553100')} <span style="color:#059669; font-size:10px;">(Radius Valid Kampus)</span></td>
                </tr>
                <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding: 6px 10px; font-weight: 700; color: #475569; background: #f8fafc;">Kategori Fasilitas</td>
                    <td style="padding: 6px 10px; color: #005a36; font-weight: 800;">${escapeHtml(report.kategori)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding: 6px 10px; font-weight: 700; color: #475569; background: #f8fafc;">Rincian Masalah Kerusakan</td>
                    <td style="padding: 6px 10px; color: #1e293b; line-height: 1.45;">${escapeHtml(report.deskripsi)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding: 6px 10px; font-weight: 700; color: #475569; background: #f8fafc;">Teknisi Penanggung Jawab</td>
                    <td style="padding: 6px 10px; color: #0f172a; font-weight: 700;">${escapeHtml(report.teknisi || 'Belum Ditunjuk')}</td>
                </tr>
                <tr>
                    <td style="padding: 6px 10px; font-weight: 700; color: #475569; background: #f8fafc;">Catatan Tindak Lanjut Sarpras</td>
                    <td style="padding: 6px 10px; color: #1e293b;">${escapeHtml(report.catatanAdmin || 'Menunggu verifikasi lapangan.')}</td>
                </tr>
            </tbody>
        </table>

        <!-- FOTO BUKTI FISIK (JIKA ADA) -->
        ${report.foto ? `
        <div style="border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; margin-bottom: 12px; background: #f8fafc;">
            <div style="font-size: 10px; font-weight: 800; color: #005a36; margin-bottom: 6px; text-transform: uppercase;">
                Lampiran Foto Bukti Fisik Kerusakan:
            </div>
            <div style="text-align: center;">
                <img src="${resolveAssetUrl(report.foto)}" alt="Foto Bukti Kerusakan" style="max-height: 140px; max-width: 100%; object-fit: contain; border-radius: 6px; border: 1px solid #e2e8f0;">
            </div>
        </div>
        ` : ''}

        <!-- QR CODE & DIGITAL VERIFICATION FOOTER -->
        <div style="border-top: 2px solid #005a36; padding-top: 10px; margin-top: 8px; display: flex; justify-content: space-between; align-items: center;">
            <div style="display: flex; align-items: center; gap: 12px;">
                ${qrDataUrl ? `
                    <div style="text-align: center;">
                        <img src="${qrDataUrl}" style="width: 82px; height: 82px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 2px; background: #fff;" alt="QR Code Tiket">
                        <div style="font-size: 8px; color: #64748b; font-weight: 700; margin-top: 2px;">SCAN UNTUK LACAK</div>
                    </div>
                ` : ''}
                <div style="font-size: 9.5px; color: #64748b; line-height: 1.45; max-width: 440px;">
                    <strong style="color: #005a36;">Verifikasi Keabsahan Dokumen Digital:</strong><br>
                    1. Lembar ini adalah bukti pengajuan sah pada sistem SIMPEL UIN Siber Syekh Nurjati Cirebon.<br>
                    2. Tunjukkan kode tiket atau scan QR Code di samping kepada petugas teknisi sarpras di lokasi.<br>
                    3. Progres perbaikan dapat dipantau langsung via: <span style="color:#059669; font-weight:700;">${escapeHtml(trackingUrl)}</span><br>
                    <span style="color: #94a3b8; font-size: 8.5px;">Diterbitkan otomatis pada: ${new Date().toLocaleString('id-ID')} WIB</span>
                </div>
            </div>
            <div style="text-align: center; min-width: 155px;">
                <div style="font-size: 9.5px; font-weight: 600; color: #475569;">Unit Sarana &amp; Prasarana Kampus</div>
                <div style="margin: 4px 0; border: 1px dashed #005a36; padding: 4px 8px; border-radius: 4px; background: #ecfdf5;">
                    <span style="font-size: 9px; font-weight: 800; color: #005a36; letter-spacing: 0.5px;">[ TERVERIFIKASI SISTEM ]</span>
                </div>
                <div style="font-size: 9.5px; font-weight: 700; color: #0f172a;">SIMPEL UINSSC Digital Sign</div>
            </div>
        </div>
    `;
}

// Unduh Dokumen PDF Resmi Tiket Pelaporan (html2pdf.js) - Dijamin Tidak Kosong / Putih
async function downloadOfficialTicketPDF(ticketId) {
    const report = reportsData.find(r => r.id === ticketId);
    if (!report) {
        showToast('Data tiket tidak ditemukan.', 'error');
        return;
    }

    const trackingUrl = getTicketTrackingUrl(report.id);

    // Tampilkan loading dialog
    if (typeof Swal !== 'undefined') {
        Swal.fire({
            title: 'Menyiapkan Dokumen PDF...',
            html: '<div style="font-size:13px; color:#64748b;">Membuat lembar bukti resmi tiket ber-QR Code &amp; foto fisik</div>',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });
    } else {
        showToast('Sedang membuat berkas PDF resmi...', 'info');
    }

    // Generate QR Code data URL asynchronously
    const qrDataUrl = await generateQrCodeDataUrl(trackingUrl, 140);

    const pdfContainer = document.createElement('div');
    pdfContainer.id = 'tempPdfDownloadBox';
    // Letakkan pada posisi fixed (0,0) berdimensi A4 positif agar html2canvas menangkap isi utuh (tanpa blank)
    pdfContainer.style.position = 'fixed';
    pdfContainer.style.left = '0';
    pdfContainer.style.top = '0';
    pdfContainer.style.width = '794px';
    pdfContainer.style.maxWidth = '794px';
    pdfContainer.style.boxSizing = 'border-box';
    pdfContainer.style.padding = '22px 28px';
    pdfContainer.style.background = '#ffffff';
    pdfContainer.style.color = '#0f172a';
    pdfContainer.style.zIndex = '999999';
    pdfContainer.style.boxShadow = '0 0 40px rgba(0,0,0,0.6)';
    pdfContainer.style.fontFamily = "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif";

    pdfContainer.innerHTML = buildOfficialTicketPdfHtml(report, qrDataUrl, trackingUrl);
    document.body.appendChild(pdfContainer);

    if (typeof html2pdf === 'undefined') {
        if (typeof Swal !== 'undefined') Swal.close();
        pdfContainer.remove();
        printTicketPDF(ticketId);
        return;
    }

    const opt = {
        margin: [4, 4, 4, 4],
        filename: `TIKET_SARPRAS_UINSSC_${report.id}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
            scale: 2,
            useCORS: true,
            allowTaint: true,
            scrollX: 0,
            scrollY: 0,
            x: 0,
            y: 0,
            width: 794,
            windowWidth: 794,
            logging: false
        },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    try {
        await html2pdf().set(opt).from(pdfContainer).save();
        pdfContainer.remove();
        if (typeof Swal !== 'undefined') Swal.close();
        showToast('Berkas PDF resmi tiket berhasil diunduh!', 'success');
    } catch (err) {
        console.error('PDF error', err);
        pdfContainer.remove();
        if (typeof Swal !== 'undefined') Swal.close();
        printTicketPDF(ticketId);
    }
}
window.downloadOfficialTicketPDF = downloadOfficialTicketPDF;

// ==========================================================================
// MONITOR AKTIVITAS PENGGUNA & LOGOUT OTOMATIS 20 MENIT
// ==========================================================================

const INACTIVITY_TIMEOUT_MS = 20 * 60 * 1000; // 20 Menit = 1.200.000 ms
const INACTIVITY_CHECK_INTERVAL_MS = 10 * 1000; // Evaluasi setiap 10 detik
const ACTIVITY_STORAGE_KEY = 'SIMPEL_LAST_ACTIVITY_TIME';

function updateLastActivityTimestamp() {
    const now = Date.now();
    const prev = parseInt(localStorage.getItem(ACTIVITY_STORAGE_KEY) || '0', 10);
    // Throttle pembaruan localStorage per 5 detik
    if (now - prev > 5000) {
        try {
            localStorage.setItem(ACTIVITY_STORAGE_KEY, String(now));
        } catch (e) {}
    }
}

function initInactivityMonitor(redirectUrl = '../index.html') {
    const sessionRaw = localStorage.getItem('SIMPEL_AUTH_SESSION');
    if (!sessionRaw) return;

    if (!localStorage.getItem(ACTIVITY_STORAGE_KEY)) {
        localStorage.setItem(ACTIVITY_STORAGE_KEY, String(Date.now()));
    }

    const activityEvents = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    activityEvents.forEach(evt => {
        window.addEventListener(evt, updateLastActivityTimestamp, { passive: true });
    });

    let autoLogoutTriggered = false;

    setInterval(() => {
        if (autoLogoutTriggered) return;
        const currentSession = localStorage.getItem('SIMPEL_AUTH_SESSION');
        if (!currentSession) return;

        const lastActivity = parseInt(localStorage.getItem(ACTIVITY_STORAGE_KEY) || '0', 10);
        const now = Date.now();

        if (lastActivity > 0 && (now - lastActivity >= INACTIVITY_TIMEOUT_MS)) {
            autoLogoutTriggered = true;
            triggerAutoLogout(redirectUrl);
        }
    }, INACTIVITY_CHECK_INTERVAL_MS);
}

function triggerAutoLogout(redirectUrl = '../index.html') {
    try {
        localStorage.removeItem('SIMPEL_AUTH_SESSION');
        localStorage.removeItem(ACTIVITY_STORAGE_KEY);
    } catch (e) {}

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'warning',
            title: 'Sesi Berakhir Otomatis',
            html: `
                <div style="font-size:13.5px; line-height:1.6; color:#475569; text-align:center;">
                    <p style="margin-bottom:8px;">Anda telah otomatis dikeluarkan dari sistem karena <strong>tidak ada aktivitas selama lebih dari 20 menit</strong>.</p>
                    <span style="font-size:12px; color:#64748b;">Kebijakan keamanan akun diterapkan untuk mencegah penyalahgunaan akses sarpras kampus UINSSC.</span>
                </div>
            `,
            confirmButtonText: 'Masuk Kembali',
            confirmButtonColor: '#005a36',
            allowOutsideClick: false,
            allowEscapeKey: false
        }).then(() => {
            window.location.href = redirectUrl;
        });

        setTimeout(() => {
            window.location.href = redirectUrl;
        }, 6000);
    } else {
        alert('Sesi Anda berakhir karena tidak ada aktivitas selama lebih dari 20 menit. Mengalihkan ke halaman login...');
        window.location.href = redirectUrl;
    }
}

// ==========================================================================
// PENGELOLAAN KUOTA MAKSIMAL 3 LAPORAN PER AKUN & RIWAYAT PENGGUNA
// ==========================================================================

function getUserReportCount() {
    let myTicketIds = [];
    try {
        myTicketIds = JSON.parse(localStorage.getItem('SIMPEL_MY_TICKETS') || '[]');
    } catch (e) {
        myTicketIds = [];
    }

    const sessionRaw = localStorage.getItem('SIMPEL_AUTH_SESSION');
    let userNim = '';
    if (sessionRaw) {
        try {
            const sess = JSON.parse(sessionRaw);
            userNim = (sess.nimNip || sess.username || '').toLowerCase();
        } catch (e) {}
    }

    const myReports = reportsData.filter(r => {
        if (myTicketIds.includes(r.id)) return true;
        if (userNim && r.nimNip && r.nimNip.toLowerCase() === userNim) return true;
        return false;
    });

    return {
        count: myReports.length,
        reports: myReports,
        isLimitReached: myReports.length >= 3
    };
}

function checkUserReportQuota() {
    const quota = getUserReportCount();
    const quotaWarningBox = document.getElementById('userQuotaWarningBox');
    const userQuotaCount = document.getElementById('userQuotaCount');
    const userQuotaPill = document.getElementById('userQuotaPill');
    const btnSubmit = document.getElementById('btnSubmitReport');
    const btnReview = document.getElementById('btnReviewReport');

    if (userQuotaCount) {
        userQuotaCount.innerText = `${quota.count}/3`;
    }

    if (userQuotaPill) {
        if (quota.count >= 3) {
            userQuotaPill.classList.add('pill-quota-full');
            userQuotaPill.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Kuota: <strong id="userQuotaCount">${quota.count}/3 (Penuh)</strong>`;
        } else {
            userQuotaPill.classList.remove('pill-quota-full');
            userQuotaPill.innerHTML = `<i class="fa-solid fa-file-lines"></i> Kuota: <strong id="userQuotaCount">${quota.count}/3</strong>`;
        }
    }

    if (quota.count >= 3) {
        if (quotaWarningBox) quotaWarningBox.classList.remove('hidden');
        if (btnSubmit) {
            btnSubmit.disabled = true;
            btnSubmit.classList.add('btn-disabled-quota');
            btnSubmit.title = 'Batas maksimal 3 laporan per akun tercapai. Hubungi pihak kampus secara langsung atau hapus laporan sebelumnya.';
            btnSubmit.innerHTML = '<i class="fa-solid fa-ban"></i> Batas Kuota Tercapai (3/3)';
        }
        if (btnReview) {
            btnReview.disabled = true;
            btnReview.classList.add('btn-disabled-quota');
            btnReview.title = 'Batas maksimal 3 laporan per akun tercapai.';
        }
    } else {
        if (quotaWarningBox) quotaWarningBox.classList.add('hidden');
        if (btnSubmit && !btnSubmit.classList.contains('btn-disabled-geofence')) {
            btnSubmit.disabled = false;
            btnSubmit.classList.remove('btn-disabled-quota');
            btnSubmit.removeAttribute('title');
            btnSubmit.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Kirim Laporan';
        }
        if (btnReview && !btnReview.classList.contains('btn-disabled-geofence')) {
            btnReview.disabled = false;
            btnReview.classList.remove('btn-disabled-quota');
            btnReview.removeAttribute('title');
        }
    }
}

// Hapus Laporan Pengguna (Membatalkan Laporan & Mengembalikan Kuota)
async function deleteMyReport(ticketId) {
    const report = reportsData.find(r => r.id === ticketId);
    if (!report) {
        showToast('Data laporan tidak ditemukan.', 'error');
        return;
    }

    let confirmed = false;
    if (typeof Swal !== 'undefined') {
        const result = await Swal.fire({
            title: 'Hapus Laporan Ini?',
            html: `
                <div style="text-align:left; font-size:13px; color:#475569; line-height:1.6;">
                    <p style="margin-bottom:6px;">Apakah Anda yakin ingin membatalkan &amp; menghapus laporan tiket <strong>#${escapeHtml(ticketId)}</strong>?</p>
                    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px; margin:10px 0;">
                        <div><strong>Kategori:</strong> ${escapeHtml(report.kategori)}</div>
                        <div><strong>Lokasi:</strong> ${escapeHtml(report.gedung)} (${escapeHtml(report.ruangan)})</div>
                        <div><strong>Status:</strong> ${escapeHtml(report.status)}</div>
                    </div>
                    <p style="color:#ef4444; font-size:12px; margin:0;">Laporan yang dihapus akan dibatalkan dari sistem dan kuota pelaporan akun Anda akan dikembalikan.</p>
                </div>
            `,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Ya, Hapus Laporan',
            cancelButtonText: 'Batal',
            confirmButtonColor: '#ef4444'
        });
        confirmed = result.isConfirmed;
    } else {
        confirmed = confirm(`Apakah Anda yakin ingin menghapus laporan #${ticketId}? Kuota pelaporan akun Anda akan dikembalikan.`);
    }

    if (!confirmed) return;

    // 1. Hapus dari daftar reportsData
    reportsData = reportsData.filter(r => r.id !== ticketId);
    await saveReports();

    // Hapus dari database MySQL di server jika terhubung
    try {
        fetch('../api/reports.php?id=' + encodeURIComponent(ticketId), {
            method: 'DELETE'
        }).catch(() => fetch('../api.php?resource=reports&id=' + encodeURIComponent(ticketId), {
            method: 'DELETE'
        }));
    } catch(errDel) {}

    // 2. Hapus dari tiket lokal perangkat
    try {
        let myTickets = JSON.parse(localStorage.getItem('SIMPEL_MY_TICKETS') || '[]');
        myTickets = myTickets.filter(id => id !== ticketId);
        localStorage.setItem('SIMPEL_MY_TICKETS', JSON.stringify(myTickets));
    } catch (e) {}

    // 3. Tutup modal detail jika sedang dibuka
    closeDetailReviewModal();

    // 4. Perbarui badge, riwayat, dan kuota
    updateMyReportsBadge();
    renderMyReportsHistory();
    checkUserReportQuota();

    showToast(`Laporan #${ticketId} berhasil dihapus. Kuota akun diperbarui.`, 'success');
}

// Penyimpanan & Badge Riwayat Laporan Pengguna
function saveMyTicketId(ticketId) {
    try {
        let myTickets = JSON.parse(localStorage.getItem('SIMPEL_MY_TICKETS') || '[]');
        if (!myTickets.includes(ticketId)) {
            myTickets.unshift(ticketId);
            localStorage.setItem('SIMPEL_MY_TICKETS', JSON.stringify(myTickets));
        }
    } catch (e) {}
    updateMyReportsBadge();
    checkUserReportQuota();
}

function updateMyReportsBadge() {
    const badge = document.getElementById('myReportsBadge');
    const quota = getUserReportCount();
    if (badge) badge.innerText = quota.count;
    updateUserKPIs();
}

// Sinkronisasi Angka Ringkasan 3 KPI Summary Cards
function updateUserKPIs() {
    let myTicketIds = [];
    try {
        myTicketIds = JSON.parse(localStorage.getItem('SIMPEL_MY_TICKETS') || '[]');
    } catch (e) {
        myTicketIds = [];
    }

    const sessionRaw = localStorage.getItem('SIMPEL_AUTH_SESSION');
    let userNim = '';
    if (sessionRaw) {
        try {
            const sess = JSON.parse(sessionRaw);
            userNim = (sess.nimNip || sess.username || '').toLowerCase();
        } catch (e) {}
    }

    const myReports = reportsData.filter(r => {
        if (myTicketIds.includes(r.id)) return true;
        if (userNim && r.nimNip && r.nimNip.toLowerCase() === userNim) return true;
        return false;
    });

    const isUserPersonal = myReports.length > 0;
    const dataSource = isUserPersonal ? myReports : reportsData;

    const totalEl = document.getElementById('userKpiTotal');
    const prosesEl = document.getElementById('userKpiProses');
    const selesaiEl = document.getElementById('userKpiSelesai');

    const totalCount = dataSource.length;
    const prosesCount = dataSource.filter(r => r.status === 'Diajukan' || r.status === 'Diproses').length;
    const selesaiCount = dataSource.filter(r => r.status === 'Selesai').length;

    if (totalEl) totalEl.innerText = totalCount;
    if (prosesEl) prosesEl.innerText = prosesCount;
    if (selesaiEl) selesaiEl.innerText = selesaiCount;

    const labelTotalEl = document.querySelector('.card-accent-emerald .user-kpi-label');
    if (labelTotalEl) {
        labelTotalEl.innerText = isUserPersonal ? 'TOTAL LAPORAN SAYA' : 'TOTAL LAPORAN KAMPUS';
    }
}

// Render Riwayat & Tinjau Laporan Saya
function renderMyReportsHistory(nimFilter = null) {
    const container = document.getElementById('myReportsListContainer');
    if (!container) return;

    let myTicketIds = [];
    try {
        myTicketIds = JSON.parse(localStorage.getItem('SIMPEL_MY_TICKETS') || '[]');
    } catch (e) {
        myTicketIds = [];
    }

    let myReports = [];
    if (nimFilter) {
        myReports = reportsData.filter(r => r.nimNip.toLowerCase() === nimFilter.toLowerCase());
    } else {
        const sessionRaw = localStorage.getItem('SIMPEL_AUTH_SESSION');
        let userNim = '';
        if (sessionRaw) {
            try {
                const sess = JSON.parse(sessionRaw);
                userNim = (sess.nimNip || sess.username || '').toLowerCase();
            } catch (e) {}
        }
        myReports = reportsData.filter(r => {
            if (myTicketIds.includes(r.id)) return true;
            if (userNim && r.nimNip && r.nimNip.toLowerCase() === userNim) return true;
            return false;
        });
    }

    if (myReports.length === 0) {
        container.innerHTML = `
            <div style="text-align:center; padding:50px 20px; color:var(--text-muted); background:rgba(0,0,0,0.05); border-radius:16px; border:1px dashed var(--border-color);">
                <i class="fa-solid fa-folder-open" style="font-size:48px; margin-bottom:12px; opacity:0.6; color:var(--gold);"></i>
                <h3 style="font-size:18px; color:var(--text-main); font-weight:700;">Belum Ada Riwayat Laporan</h3>
                <p style="font-size:13px; margin-top:6px; max-width:480px; margin-left:auto; margin-right:auto;">
                    ${nimFilter ? `Tidak ditemukan laporan untuk NIM "<strong>${escapeHtml(nimFilter)}</strong>".` : 'Anda belum pernah mengirim laporan di perangkat ini. Klik tombol di bawah untuk membuat laporan pertama Anda.'}
                </p>
                <div style="margin-top:16px;">
                    <button class="btn btn-primary" onclick="switchUserTab('lapor')"><i class="fa-solid fa-plus"></i> Buat Laporan Baru</button>
                </div>
            </div>
        `;
        return;
    }

    container.innerHTML = myReports.map(r => `
        <div class="history-card">
            <div class="history-card-header">
                <div>
                    <span style="font-family:monospace; font-weight:800; font-size:16px; color:var(--gold);">${r.id}</span>
                    <h3 style="font-size:16px; font-weight:800; margin-top:3px;">${escapeHtml(r.kategori)}</h3>
                    <span style="font-size:12px; color:var(--text-muted);">
                        <i class="fa-solid fa-calendar-days"></i> ${r.tanggalLapor} &nbsp;|&nbsp; 
                        <i class="fa-solid fa-building"></i> ${escapeHtml(r.gedung)} (${escapeHtml(r.ruangan)})
                    </span>
                </div>
                <div>
                    <span class="badge" style="background:var(--primary-light); color:var(--gold); font-weight:800; padding:6px 14px; border-radius:20px; border:1px solid var(--gold); font-size:12px;">
                        ${r.status}
                    </span>
                </div>
            </div>

            <div class="history-card-body">
                <div>
                    ${r.foto ? `
                        <img src="${resolveAssetUrl(r.foto)}" alt="Foto Bukti" style="width:100%; height:100px; object-fit:cover; border-radius:10px; border:1px solid var(--border-color); cursor:pointer;" onclick="openDetailReviewModal('${r.id}')" title="Klik untuk meninjau detail">
                    ` : `
                        <div style="width:100%; height:100px; background:rgba(0,0,0,0.2); border-radius:10px; display:flex; align-items:center; justify-content:center; color:var(--text-muted); font-size:11px;">
                            Tanpa Foto
                        </div>
                    `}
                </div>
                <div>
                    <p style="font-size:13px; color:var(--text-main); margin-bottom:8px; line-height:1.5;">
                        <strong>Masalah:</strong> ${escapeHtml(r.deskripsi)}
                    </p>
                    <div style="font-size:12px; color:var(--text-muted); margin-bottom:12px;">
                        <span><i class="fa-solid fa-user-gear" style="color:var(--gold);"></i> Teknisi: <strong>${escapeHtml(r.teknisi)}</strong></span>
                        <span style="margin-left:14px;"><i class="fa-solid fa-comment-dots"></i> Update: ${escapeHtml(r.catatanAdmin || 'Menunggu verifikasi')}</span>
                    </div>
                    <div style="display:flex; gap:8px; flex-wrap:wrap;">
                        <button class="btn btn-secondary" onclick="openDetailReviewModal('${r.id}')" style="padding:6px 14px; font-size:12px;">
                            <i class="fa-solid fa-eye"></i> Tinjau Detail Laporan
                        </button>
                        <button class="btn btn-secondary" onclick="downloadOfficialTicketPDF('${r.id}')" style="padding:6px 14px; font-size:12px;">
                            <i class="fa-solid fa-file-pdf"></i> Unduh Bukti PDF
                        </button>
                        <button class="btn btn-secondary" onclick="deleteMyReport('${r.id}')" style="padding:6px 14px; font-size:12px; color:#ef4444; border-color:rgba(239,68,68,0.4);">
                            <i class="fa-solid fa-trash-can"></i> Hapus Laporan
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `).join('');
}

function searchMyReportsByNIM() {
    const input = document.getElementById('filterMyReportNIM');
    if (!input) return;
    const nim = input.value.trim();
    if (!nim) {
        renderMyReportsHistory();
        return;
    }
    renderMyReportsHistory(nim);
}

// Modal Detail Tinjau Laporan dari Riwayat
function openDetailReviewModal(ticketId) {
    const r = reportsData.find(item => item.id === ticketId);
    if (!r) {
        showToast('Data tiket tidak ditemukan.', 'error');
        return;
    }

    document.getElementById('detailModalTicketCode').innerText = r.id;
    document.getElementById('detailModalTitle').innerText = `${r.kategori} - ${r.ruangan}`;

    const body = document.getElementById('detailModalBody');
    body.innerHTML = `
        <div style="margin-bottom:20px; border-bottom:1px dashed var(--border-color); padding-bottom:16px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
                <span style="font-size:13px; color:var(--text-muted);"><i class="fa-solid fa-clock"></i> Tanggal Pengajuan: <strong>${r.tanggalLapor}</strong></span>
                <span class="badge" style="background:var(--primary-light); color:var(--gold); font-weight:800; padding:6px 14px; border-radius:20px; border:1px solid var(--gold);">${r.status}</span>
            </div>

            <!-- Timeline Status Perbaikan -->
            <div class="timeline-track" style="margin:20px 0;">
                <div class="t-step ${r.status === 'Diajukan' || r.status === 'Diproses' || r.status === 'Selesai' ? 'completed' : ''}">
                    <div class="t-icon"><i class="fa-solid fa-paper-plane"></i></div>
                    <div style="font-size:12px; font-weight:700;">Diajukan</div>
                </div>
                <div class="t-step ${r.status === 'Diproses' || r.status === 'Selesai' ? (r.status === 'Selesai' ? 'completed' : 'active') : ''}">
                    <div class="t-icon"><i class="fa-solid fa-screwdriver-wrench"></i></div>
                    <div style="font-size:12px; font-weight:700;">Perbaikan</div>
                </div>
                <div class="t-step ${r.status === 'Selesai' ? 'completed' : ''}">
                    <div class="t-icon"><i class="fa-solid fa-circle-check"></i></div>
                    <div style="font-size:12px; font-weight:700;">Selesai</div>
                </div>
            </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; font-size:13px; margin-bottom:16px;">
            <div><strong>Nama Pelapor:</strong> ${escapeHtml(r.namaPelapor)}</div>
            <div><strong>NIM / NIP:</strong> ${escapeHtml(r.nimNip)} (${escapeHtml(r.peranPelapor)})</div>
            <div><strong>Gedung Kampus:</strong> ${escapeHtml(r.gedung)}</div>
            <div><strong>Ruangan:</strong> ${escapeHtml(r.ruangan)}</div>
            <div><strong>Tingkat Urgensi:</strong> <span class="dot-urgensi dot-${r.urgensi}"></span> ${escapeHtml(r.urgensi)}</div>
            <div><strong>Teknisi Sarpras:</strong> <strong style="color:var(--gold);">${escapeHtml(r.teknisi)}</strong></div>
        </div>

        <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border-color); border-radius:12px; padding:14px; font-size:13px; margin-bottom:16px;">
            <p><strong><i class="fa-solid fa-location-dot" style="color:var(--gold);"></i> Titik GPS:</strong> Lat ${r.lat || '-6.735000'}, Lng ${r.lng || '108.533800'}</p>
            <p style="margin-top:6px;"><strong>Deskripsi Kerusakan:</strong> ${escapeHtml(r.deskripsi)}</p>
            <p style="margin-top:6px;"><strong>Catatan Penanganan Sarpras:</strong> ${escapeHtml(r.catatanAdmin || 'Belum ada catatan')}</p>
        </div>

        ${r.foto ? `
            <div>
                <strong style="font-size:13px; display:block; margin-bottom:8px;"><i class="fa-solid fa-image" style="color:var(--gold);"></i> Bukti Foto Kerusakan Fisik:</strong>
                <img src="${resolveAssetUrl(r.foto)}" alt="Bukti Foto" style="max-width:100%; max-height:220px; border-radius:10px; border:1px solid var(--border-color); cursor:pointer;" onclick="openImagePreview('${escapeHtml(resolveAssetUrl(r.foto))}', 'Foto Bukti Kerusakan - ${escapeHtml(r.id)}')" title="Klik untuk melihat foto resolusi penuh">
            </div>
        ` : ''}
    `;

    document.getElementById('detailModalPrintBtn').onclick = () => downloadOfficialTicketPDF(r.id);
    const deleteBtn = document.getElementById('detailModalDeleteBtn');
    if (deleteBtn) {
        deleteBtn.onclick = () => deleteMyReport(r.id);
    }
    document.getElementById('detailReviewModal').classList.remove('hidden');
}

function closeDetailReviewModal() {
    const m = document.getElementById('detailReviewModal');
    if (m) m.classList.add('hidden');
}

async function doSearchTicket() {
    const rawQuery = document.getElementById('ticketSearchInput').value.trim();
    const query = rawQuery.toLowerCase();
    const output = document.getElementById('trackerOutput');

    if (!rawQuery) {
        showToast('Masukkan ID Tiket atau NIM/NIP terlebih dahulu', 'error');
        return;
    }

    // Jika pencarian menggunakan ID Tiket, coba ambil status real-time langsung dari database server
    if (rawQuery.toUpperCase().startsWith('TRK-')) {
        try {
            const apiRes = await fetch('../api/reports.php?id=' + encodeURIComponent(rawQuery.toUpperCase()))
                .catch(() => fetch('../api.php?resource=reports&id=' + encodeURIComponent(rawQuery.toUpperCase())));
            if (apiRes && apiRes.ok) {
                const apiData = await apiRes.json();
                if (apiData && apiData.status === 'success' && apiData.data) {
                    const freshReport = apiData.data;
                    const existingIdx = reportsData.findIndex(r => r.id === freshReport.id);
                    if (existingIdx !== -1) {
                        reportsData[existingIdx] = freshReport;
                    } else {
                        reportsData.unshift(freshReport);
                    }
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(reportsData));
                }
            }
        } catch (e) {
            // Mode offline / API server belum terhubung
        }
    }

    const matched = reportsData.filter(r => r.id.toLowerCase().includes(query) || r.nimNip.toLowerCase() === query);

    if (matched.length === 0) {
        output.innerHTML = `
            <div style="text-align:center; padding:40px; color:var(--text-muted);">
                <i class="fa-solid fa-file-circle-xmark" style="font-size:48px; margin-bottom:10px; opacity:0.5;"></i>
                <h3>Tiket Tidak Ditemukan</h3>
                <p>Tidak ada laporan dengan ID Tiket / NIM "<strong>${escapeHtml(rawQuery)}</strong>".</p>
            </div>
        `;
        return;
    }

    output.innerHTML = matched.map(r => `
        <div style="background:var(--bg-card-solid); border:1px solid var(--border-color); border-radius:16px; padding:24px; margin-bottom:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
                <div>
                    <span style="font-family:monospace; font-weight:800; font-size:18px; color:var(--gold);">${r.id}</span>
                    <h3 style="margin-top:4px;">${escapeHtml(r.kategori)} - ${escapeHtml(r.ruangan)}</h3>
                    <span style="font-size:13px; color:var(--text-muted);"><i class="fa-solid fa-building"></i> ${escapeHtml(r.gedung)}</span>
                </div>
                <span class="badge" style="background:var(--primary-light); color:var(--gold); font-weight:800; padding:6px 14px; border-radius:20px; border:1px solid var(--gold);">${escapeHtml(r.status)}</span>
            </div>

            <div class="timeline-track">
                <div class="t-step ${r.status === 'Diajukan' || r.status === 'Diproses' || r.status === 'Selesai' ? 'completed' : ''}">
                    <div class="t-icon"><i class="fa-solid fa-paper-plane"></i></div>
                    <div style="font-size:12px; font-weight:700;">Diajukan</div>
                </div>
                <div class="t-step ${r.status === 'Diproses' || r.status === 'Selesai' ? (r.status === 'Selesai' ? 'completed' : 'active') : ''}">
                    <div class="t-icon"><i class="fa-solid fa-screws-tilting"></i></div>
                    <div style="font-size:12px; font-weight:700;">Dalam Perbaikan</div>
                </div>
                <div class="t-step ${r.status === 'Selesai' ? 'completed' : ''}">
                    <div class="t-icon"><i class="fa-solid fa-circle-check"></i></div>
                    <div style="font-size:12px; font-weight:700;">Selesai</div>
                </div>
            </div>

            <div style="background:rgba(255,255,255,0.03); padding:16px; border-radius:12px; font-size:13px; border:1px solid var(--border-color);">
                <p><strong><i class="fa-solid fa-map-pin" style="color:var(--gold);"></i> Koordinat GPS:</strong> Lat ${escapeHtml(r.lat || '-6.737400')}, Lng ${escapeHtml(r.lng || '108.553100')}</p>
                <p style="margin-top:6px;"><strong>Deskripsi:</strong> ${escapeHtml(r.deskripsi)}</p>
                <p style="margin-top:6px;"><strong>Teknisi:</strong> ${escapeHtml(r.teknisi)}</p>
                <p style="margin-top:4px;"><strong>Update Sarpras:</strong> ${escapeHtml(r.catatanAdmin || 'Menunggu verifikasi lapangan.')}</p>
                ${r.foto ? `
                <div style="margin-top:12px; border-top:1px dashed var(--border-color); padding-top:10px;">
                    <strong style="display:block; margin-bottom:6px;"><i class="fa-solid fa-camera" style="color:var(--gold);"></i> Foto Bukti / Perbaikan:</strong>
                    <img src="${resolveAssetUrl(r.foto)}" alt="Foto Kerusakan" style="max-width:180px; max-height:120px; border-radius:8px; border:1px solid var(--border-color); cursor:pointer; object-fit:cover;" onclick="openImagePreview('${escapeHtml(resolveAssetUrl(r.foto))}', 'Foto Bukti Kerusakan - ${escapeHtml(r.id)}')" title="Klik untuk memperbesar gambar">
                </div>
                ` : ''}
            </div>

            <div style="margin-top:16px; display:flex; justify-content:flex-end;">
                <button class="btn btn-primary" onclick="downloadOfficialTicketPDF('${r.id}')" style="padding:7px 18px; font-size:13px; font-weight:700;">
                    <i class="fa-solid fa-file-pdf"></i> Cetak / Unduh Bukti PDF Tiket
                </button>
            </div>
        </div>
    `).join('');
}

async function printTicketPDF(ticketId) {
    const report = reportsData.find(r => r.id === ticketId);
    if (!report) {
        showToast('Data tiket tidak ditemukan.', 'error');
        return;
    }

    const trackingUrl = getTicketTrackingUrl(report.id);
    const qrDataUrl = await generateQrCodeDataUrl(trackingUrl, 140);
    const sheetHtml = buildOfficialTicketPdfHtml(report, qrDataUrl, trackingUrl);

    const printWin = window.open('', '_blank', 'width=850,height=920');
    if (!printWin) {
        showToast('Popup terblokir peramban. Harap izinkan pop-up untuk mencetak tiket.', 'warning');
        return;
    }

    printWin.document.open();
    printWin.document.write(`
        <!DOCTYPE html>
        <html lang="id">
        <head>
            <meta charset="UTF-8">
            <title>Bukti Pelaporan Fasilitas UINSSC - ${escapeHtml(report.id)}</title>
            <style>
                @page { size: A4 portrait; margin: 8mm 10mm; }
                * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
                body { margin: 0; padding: 16px; background: #f1f5f9; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #0f172a; }
                .sheet-wrap { max-width: 794px; margin: 0 auto; background: #ffffff; padding: 22px 28px; border-radius: 8px; box-shadow: 0 4px 20px rgba(0,0,0,0.1); }
                .action-bar { max-width: 794px; margin: 0 auto 12px; display: flex; justify-content: space-between; align-items: center; background: #005a36; color: #ffffff; padding: 10px 18px; border-radius: 8px; }
                @media print {
                    body { padding: 0 !important; background: #ffffff !important; }
                    .action-bar { display: none !important; }
                    .sheet-wrap { box-shadow: none !important; border-radius: 0 !important; padding: 0 !important; }
                }
            </style>
        </head>
        <body>
            <div class="action-bar">
                <span style="font-size:13px; font-weight:700;">Lembar Bukti Resmi Tiket #${escapeHtml(report.id)}</span>
                <div style="display:flex; gap:10px;">
                    <button onclick="window.print()" style="background:#fef08a; color:#005a36; border:none; padding:6px 14px; font-weight:800; border-radius:6px; cursor:pointer; font-size:12px;">
                        Cetak / Simpan PDF
                    </button>
                    <button onclick="window.close()" style="background:rgba(255,255,255,0.2); color:#ffffff; border:none; padding:6px 12px; border-radius:6px; cursor:pointer; font-size:12px;">
                        Tutup
                    </button>
                </div>
            </div>
            <div class="sheet-wrap">
                ${sheetHtml}
            </div>
            <script>
                window.onload = function() {
                    setTimeout(function() {
                        window.focus();
                        window.print();
                    }, 350);
                };
            <\/script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// SweetAlert2 Toast Instance for User Portal
const UserSwalToast = typeof Swal !== 'undefined' ? Swal.mixin({
    toast: true,
    position: 'top-end',
    showConfirmButton: false,
    timer: 3000,
    timerProgressBar: true,
    didOpen: (toast) => {
        toast.onmouseenter = Swal.stopTimer;
        toast.onmouseleave = Swal.resumeTimer;
    }
}) : null;

function showToast(msg, type = 'info') {
    let swalIcon = type;
    if (type === 'danger') swalIcon = 'error';

    if (typeof Swal !== 'undefined' && UserSwalToast) {
        UserSwalToast.fire({
            icon: swalIcon,
            title: msg
        });
        return;
    }

    const box = document.getElementById('toastBox');
    if (!box) return;
    const t = document.createElement('div');
    t.className = `toast toast-${type}`;
    let iconClass = 'fa-solid fa-circle-info';
    if (type === 'success') iconClass = 'fa-solid fa-circle-check';
    if (type === 'error') iconClass = 'fa-solid fa-circle-exclamation';

    t.innerHTML = `<i class="${iconClass}"></i> ${msg}`;
    box.appendChild(t);
    setTimeout(() => t.remove(), 3200);
}
