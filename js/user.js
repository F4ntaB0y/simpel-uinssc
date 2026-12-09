/**
 * SIMPEL UINSSC - Public User Portal Script
 * Location: js/user.js
 * --------------------------------------------------------------------------
 * Modul portal pelaporan pengguna, pelacakan status tiket, riwayat laporan,
 * serta integrasi peta interaktif & geofencing berbasis Leaflet.js.
 * --------------------------------------------------------------------------
 */

const STORAGE_KEY = 'SIMPEL_FK_REPORTS_DATA_V1';
const THEME_KEY = 'SIMPEL_FK_THEME';

(function installSimpelCsrfFetch() {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function' || window.__simpelCsrfFetchInstalled) return;
    window.__simpelCsrfFetchInstalled = true;
    const origFetch = window.fetch.bind(window);
    async function ensureCsrfToken() {
        try {
            const cached = sessionStorage.getItem('SIMPEL_CSRF_TOKEN');
            if (cached) return cached;
            const authUrl = window.location.pathname.includes('/pages/') ? '../api/auth.php?action=check' : 'api/auth.php?action=check';
            const r = await origFetch(authUrl, { credentials: 'same-origin' });
            if (r.ok) {
                const j = await r.json().catch(() => null);
                if (j && j.csrfToken) {
                    sessionStorage.setItem('SIMPEL_CSRF_TOKEN', j.csrfToken);
                    return j.csrfToken;
                }
            }
        } catch (e) { }
        return '';
    }
    window.fetch = async function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
        const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
        const isLocalApi = /(^|\/|\.\.\/)api\//.test(url) && !/^https?:\/\//i.test(url);
        if (isLocalApi && !['GET', 'HEAD', 'OPTIONS'].includes(method) && !url.includes('action=logout')) {
            const tok = await ensureCsrfToken();
            if (tok) {
                const nextInit = Object.assign({}, init || {});
                const hdrs = new Headers((init && init.headers) || {});
                if (!hdrs.has('X-CSRF-Token')) hdrs.set('X-CSRF-Token', tok);
                nextInit.headers = hdrs;
                return origFetch(input, nextInit);
            }
        }
        return origFetch(input, init);
    };
})();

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

function normalizeCampusZones(zones) {
    if (!Array.isArray(zones) || zones.length === 0) return JSON.parse(JSON.stringify(DEFAULT_CAMPUS_ZONES));
    return zones.map((z, idx) => {
        let poly = z.polygon || z.coordinates;
        if (!poly && typeof z.polygon_coordinates === 'string') {
            try { poly = JSON.parse(z.polygon_coordinates); } catch (e) { }
        }
        if (!Array.isArray(poly) || poly.length < 3) {
            const fallback = DEFAULT_CAMPUS_ZONES.find(d => d.id === z.id || d.id === z.key_code || d.id === z.key);
            poly = fallback ? fallback.polygon : (DEFAULT_CAMPUS_ZONES[idx % DEFAULT_CAMPUS_ZONES.length]?.polygon || DEFAULT_CAMPUS_ZONES[0].polygon);
        }
        const zoneId = z.key_code || z.key || z.id || ('zone_' + (idx + 1));
        return {
            ...z,
            id: zoneId,
            key: zoneId,
            key_code: zoneId,
            polygon: poly,
            coordinates: poly
        };
    });
}

function loadCampusZones() {
    const raw = localStorage.getItem(STORAGE_ZONES_KEY);
    if (raw) {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
                return normalizeCampusZones(parsed);
            }
        } catch (e) {
            console.error('Gagal membaca geofencing tersimpan', e);
        }
    }
    return normalizeCampusZones(DEFAULT_CAMPUS_ZONES);
}

function populateUserGedungDropdown() {
    const sel = document.getElementById('gedung');
    if (!sel) return;
    const prevVal = sel.value;
    const zones = (Array.isArray(CAMPUS_ZONES) && CAMPUS_ZONES.length > 0) ? CAMPUS_ZONES : DEFAULT_CAMPUS_ZONES;
    let html = '<option value="" disabled>-- Pilih Kawasan Kampus --</option>';
    zones.forEach(z => {
        if (z.status && z.status.toLowerCase() === 'nonaktif') return;
        const zId = z.id || z.key_code || z.key || '';
        const zName = z.name || zId;
        html += `<option value="${escapeHtml(zName)}" data-zone="${escapeHtml(zId)}">${escapeHtml(zName)}</option>`;
    });
    sel.innerHTML = html;
    if (prevVal && Array.from(sel.options).some(o => o.value === prevVal)) {
        sel.value = prevVal;
    } else {
        sel.selectedIndex = 0;
    }
}

let CAMPUS_ZONES = loadCampusZones();

// Sinkronisasi Real-Time Geofencing saat Super Admin menyimpan batas baru di tab sebelah
window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_ZONES_KEY) {
        CAMPUS_ZONES = loadCampusZones();
        populateUserGedungDropdown();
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

const DEFAULT_SEED_DATA = [];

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
    try { checkUserAuth(); } catch (e) { console.error('checkUserAuth error:', e); }
    try { initTheme(); } catch (e) { console.error('initTheme error:', e); }
    try { applyUserPortalContent(); } catch (e) { console.error('applyUserPortalContent error:', e); }
    try { initUserCategories(); } catch (e) { console.error('initUserCategories error:', e); }
    try { populateUserGedungDropdown(); } catch (e) { console.error('populateUserGedungDropdown error:', e); }
    try { syncUserMasterDataFromApi(); } catch (e) { console.error('syncUserMasterDataFromApi error:', e); }
    try { checkServerHealthStatus(false); } catch (e) { console.error('checkServerHealthStatus error:', e); }
    try {
        loadReports().then(() => {
            try { updateMyReportsBadge(); } catch (e) { }
            try { updateUserKPIs(); } catch (e) { }
            try { checkUserReportQuota(); } catch (e) { }
            try { handleUrlTrackingParam(); } catch (e) { }
            try { checkUserReportProgressUpdates(); } catch (e) { console.error('checkUserReportProgressUpdates error:', e); }
            try { initLacakSectionWidgets(); } catch (e) { }
            try { setTimeout(() => showUserPageTutorial(currentActiveUserTab || 'lapor', false), 850); } catch (e) { }
        });
    } catch (e) { console.error('loadReports error:', e); }
    try { initMapPicker(); } catch (e) { console.error('initMapPicker error:', e); }
    try { initDropzoneHandlers(); } catch (e) { console.error('initDropzoneHandlers error:', e); }
    try { initInactivityMonitor('../index.html'); } catch (e) { console.error('initInactivityMonitor error:', e); }
});

function showDatabaseDisconnectWarning(containerSelector) {
    if (document.getElementById('dbDisconnectAlertBanner')) return;
    const banner = document.createElement('div');
    banner.id = 'dbDisconnectAlertBanner';
    banner.style.cssText = 'background:linear-gradient(135deg, rgba(185, 28, 28, 0.95), rgba(153, 27, 27, 0.95)); border:1.5px solid #ef4444; border-radius:12px; padding:12px 18px; margin:12px 0 18px 0; display:flex; align-items:center; justify-content:space-between; gap:16px; box-shadow:0 8px 24px rgba(0,0,0,0.38); color:#ffffff; z-index:999; animation:fadeIn 0.3s ease;';
    banner.innerHTML = `
        <div style="display:flex; align-items:center; gap:12px; font-size:13px; line-height:1.4;">
            <i class="fa-solid fa-triangle-exclamation" style="font-size:22px; color:#fca5a5; flex-shrink:0;"></i>
            <div>
                <strong style="font-size:13.5px; display:block; margin-bottom:2px;">Koneksi Server Terputus!</strong>
                <span>Sistem tidak dapat terhubung ke server backend atau basis data. Mohon muat ulang (refresh) halaman.</span>
            </div>
        </div>
        <div style="display:flex; align-items:center; gap:10px; flex-shrink:0;">
            <button type="button" onclick="window.location.reload()" style="background:#ffffff; color:#991b1b; border:none; padding:7px 16px; border-radius:8px; font-weight:800; font-size:12px; cursor:pointer; display:flex; align-items:center; gap:6px; box-shadow:0 2px 8px rgba(0,0,0,0.2);">
                <i class="fa-solid fa-rotate-right"></i> Segarkan Halaman
            </button>
            <button type="button" onclick="document.getElementById('dbDisconnectAlertBanner')?.remove()" title="Tutup pemberitahuan" style="background:rgba(255,255,255,0.2); color:#ffffff; border:none; padding:7px 10px; border-radius:8px; cursor:pointer; font-size:12px;">
                <i class="fa-solid fa-xmark"></i>
            </button>
        </div>
    `;
    const target = document.querySelector(containerSelector) || document.body;
    if (target === document.body) {
        document.body.insertBefore(banner, document.body.firstChild);
    } else {
        target.insertBefore(banner, target.firstChild);
    }
}

function hideDatabaseDisconnectWarning() {
    const banner = document.getElementById('dbDisconnectAlertBanner');
    if (banner) banner.remove();
}

async function checkServerHealthStatus(isManualClick = false) {
    try {
        const res = await fetch('../api/health.php').catch(() => fetch('../api/index.php?resource=health'));
        if (res && res.ok) {
            const data = await res.json();
            if (data && data.database && data.database.status === 'connected') {
                hideDatabaseDisconnectWarning();
                return;
            }
        }
        throw new Error('Database server not connected');
    } catch (e) {
        showDatabaseDisconnectWarning('#userWorkspaceWrapper');

        if (typeof Swal !== 'undefined' && !window._userServerDisconnectAlertShown) {
            window._userServerDisconnectAlertShown = true;
            Swal.fire({
                icon: 'error',
                title: 'Gagal Menghubungkan ke Server',
                html: `
                    <div style="font-size:13.5px; line-height:1.6; text-align:center; color:#1e293b;">
                        <p style="margin-bottom:8px;">Aplikasi tidak dapat terhubung ke server backend atau basis data.</p>
                        <span style="font-size:12px; color:#64748b;">Silakan periksa koneksi internet Anda lalu klik tombol di bawah untuk menyegarkan halaman.</span>
                    </div>
                `,
                confirmButtonText: '<i class="fa-solid fa-rotate-right"></i> Segarkan Halaman',
                confirmButtonColor: '#005a36',
                showCancelButton: true,
                cancelButtonText: 'Tutup',
                allowOutsideClick: false
            }).then((result) => {
                if (result.isConfirmed) {
                    window.location.reload();
                }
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
    } catch (e) { }

    // 2. Ambil Geofence Polygon Terkini dari MySQL
    try {
        const zonesRes = await fetch('../api/zones.php').catch(() => fetch('../api/index.php?resource=zones'));
        if (zonesRes && zonesRes.ok) {
            const zonesJson = await zonesRes.json();
            if (zonesJson && zonesJson.status === 'success' && Array.isArray(zonesJson.data) && zonesJson.data.length > 0) {
                CAMPUS_ZONES = normalizeCampusZones(zonesJson.data);
                localStorage.setItem(STORAGE_ZONES_KEY, JSON.stringify(CAMPUS_ZONES));
                populateUserGedungDropdown();
                if (mapPickerInstance) {
                    buildCampusZoneGroup();
                    if (isMaskEnabled) applyCampusMask(mapPickerInstance);
                }
            }
        }
    } catch (e) { }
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

function getActiveTabSessionRaw() {
    if (window.location.search.includes('builderPreview=')) {
        return JSON.stringify({
            sessionKey: 'PREVIEW-USER',
            username: 'preview_user',
            role: 'user',
            name: 'Pratinjau Civitas UINSSC',
            nimNip: '220101001',
            peran: 'Mahasiswa',
            prodi: 'Teknik Informatika',
            fakultas: 'Sains dan Teknologi',
            loginTimestamp: Date.now()
        });
    }
    try {
        const tabRaw = sessionStorage.getItem('SIMPEL_TAB_SESSION');
        if (tabRaw) {
            const parsedTab = JSON.parse(tabRaw);
            if (parsedTab && parsedTab.role !== 'admin' && parsedTab.role !== 'superadmin') {
                return tabRaw;
            }
        }
        const userRaw = window.localStorage.getItem('SIMPEL_USER_SESSION');
        if (userRaw) {
            return userRaw;
        }
        const legacyRaw = window.localStorage.getItem('SIMPEL_AUTH_SESSION');
        if (legacyRaw) {
            const parsedLegacy = JSON.parse(legacyRaw);
            if (parsedLegacy && parsedLegacy.role !== 'admin' && parsedLegacy.role !== 'superadmin') {
                return legacyRaw;
            }
        }
    } catch (e) { }
    return window.localStorage.getItem('SIMPEL_USER_SESSION');
}

function checkUserAuth() {
    const sessionRaw = getActiveTabSessionRaw();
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
        try {
            if (!sessionStorage.getItem('SIMPEL_TAB_ROLE') && sess && sess.role) {
                sessionStorage.setItem('SIMPEL_TAB_ROLE', sess.role);
            }
        } catch (e) { }

        // Proteksi SOC & Mode Perbaikan untuk Pengguna / Mahasiswa (Live Server Verification & Polling)
        if (sess.role !== 'superadmin') {
            const verifyUserSecurityStatus = async () => {
                try {
                    const settingsUrl = window.location.pathname.includes('/pages/') ? '../api/settings.php' : 'api/settings.php';

                    // 1. Cek Mode Perbaikan Server Langsung ke API
                    const mRes = await fetch(`${settingsUrl}?key=SIMPEL_MAINTENANCE_MODE&_t=${Date.now()}`).catch(() => null);
                    if (mRes && mRes.ok) {
                        const mJson = await mRes.json();
                        if (mJson && mJson.status === 'success' && mJson.data && mJson.data.active) {
                            localStorage.setItem('SIMPEL_MAINTENANCE_MODE', JSON.stringify(mJson.data));
                            localStorage.removeItem('SIMPEL_USER_SESSION');
                            window.location.href = '../index.html?reason=maintenance';
                            return;
                        }
                    }

                    // 2. Cek Pemutusan Sesi Paksa (Force Logout All)
                    const rRes = await fetch(`${settingsUrl}?key=SIMPEL_REVOKE_SESSIONS_BEFORE&_t=${Date.now()}`).catch(() => null);
                    if (rRes && rRes.ok) {
                        const rJson = await rRes.json();
                        if (rJson && rJson.status === 'success' && rJson.data) {
                            const revokeTimestamp = parseInt(rJson.data.timestamp || '0', 10);
                            const serverNowMs = parseInt(rJson.serverTimeMs || '0', 10) || Date.now();
                            const loginTime = parseInt(sess.loginTimestamp || '0', 10);
                            const sessionAgeMs = loginTime > 0 ? Math.max(0, Date.now() - loginTime) : 0;
                            const revokeAgeMs = revokeTimestamp > 0 ? Math.max(0, serverNowMs - revokeTimestamp) : Infinity;
                            if (revokeTimestamp > 0 && loginTime > 0 && sessionAgeMs > revokeAgeMs) {
                                localStorage.setItem('SIMPEL_REVOKE_SESSIONS_BEFORE', revokeTimestamp.toString());
                                localStorage.removeItem('SIMPEL_USER_SESSION');
                                window.location.href = '../index.html?reason=soc_purge';
                                return;
                            }
                        }
                    }
                } catch (e) { }
            };

            // Jalankan segera dan pasang polling berkala setiap 5 detik
            verifyUserSecurityStatus();
            if (!window.__userSecInterval) {
                window.__userSecInterval = setInterval(verifyUserSecurityStatus, 5000);
            }
        }
        if (!window.location.search.includes('builderPreview=')) {
            const sendUserHb = async () => {
                try {
                    const hbRes = await fetch('../api/auth.php?action=heartbeat', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            sessionId: sess.sessionKey || ('USER-' + (sess.username || 'guest')),
                            username: sess.username || 'user',
                            nama: sess.name || sess.username || 'User',
                            role: sess.role || 'user',
                            userAgent: navigator.userAgent || 'Browser'
                        })
                    });
                    if (hbRes && hbRes.ok) {
                        const hbJson = await hbRes.json();
                        if (hbJson && hbJson.status === 'revoked') {
                            localStorage.removeItem('SIMPEL_USER_SESSION');
                            try { sessionStorage.clear(); } catch (e) { }
                            window.location.href = '../index.html?reason=soc_purge';
                        }
                    }
                } catch (e) { }
            };
            sendUserHb();
            if (!window.__userHbInterval) window.__userHbInterval = setInterval(sendUserHb, 5000);
        }
        const el = document.getElementById('userBadgeName');
        const displayName = sess.name || sess.username || 'Civitas UINSSC';
        const isMitra = (sess.role === 'mitra');
        const nimDisplay = sess.nimNip ? (' (' + sess.nimNip + ')') : '';

        // Otomatis bersihkan foto wajah eksternal lama ke avatar dummy tanpa wajah resmi
        if (sess.foto && (String(sess.foto).includes('photo-1539571696357-5a69c17a67c6') || String(sess.foto).includes('avatar_dummy'))) {
            sess.foto = '../assets/img/avatar_dummy.svg';
            try { sessionStorage.setItem('SIMPEL_TAB_SESSION', JSON.stringify(sess)); } catch (e) { }
        }

        // Tampilkan foto profil di navbar jika tersedia (atau Avatar Dummy Tanpa Wajah UINSSC)
        const navPhoto = document.getElementById('navUserPhoto');
        const navDefaultIcon = document.getElementById('navDefaultUserIcon');
        if (navPhoto) {
            const avatarUrl = resolveUserAvatar(sess.foto, displayName);
            navPhoto.src = avatarUrl;
            navPhoto.onerror = function () {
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
    const sessionRaw = getActiveTabSessionRaw();
    const fieldNamaGroup = document.getElementById('fieldNamaGroup');
    const fieldNimGroup = document.getElementById('fieldNimGroup');

    if (!sessionRaw) {
        if (fieldNamaGroup) fieldNamaGroup.style.display = '';
        if (fieldNimGroup) fieldNimGroup.style.display = '';
        return;
    }
    try {
        const sess = JSON.parse(sessionRaw);
        try {
            if (!sessionStorage.getItem('SIMPEL_TAB_ROLE') && sess && sess.role) {
                sessionStorage.setItem('SIMPEL_TAB_ROLE', sess.role);
            }
        } catch (e) { }

        // Proteksi SOC & Mode Perbaikan untuk Pengguna / Mahasiswa (Live Server Verification & Polling)
        if (sess.role !== 'superadmin') {
            const verifyUserSecurityStatus = async () => {
                try {
                    const settingsUrl = window.location.pathname.includes('/pages/') ? '../api/settings.php' : 'api/settings.php';

                    // 1. Cek Mode Perbaikan Server Langsung ke API
                    const mRes = await fetch(`${settingsUrl}?key=SIMPEL_MAINTENANCE_MODE&_t=${Date.now()}`).catch(() => null);
                    if (mRes && mRes.ok) {
                        const mJson = await mRes.json();
                        if (mJson && mJson.status === 'success' && mJson.data && mJson.data.active) {
                            localStorage.setItem('SIMPEL_MAINTENANCE_MODE', JSON.stringify(mJson.data));
                            localStorage.removeItem('SIMPEL_USER_SESSION');
                            window.location.href = '../index.html?reason=maintenance';
                            return;
                        }
                    }

                    // 2. Cek Pemutusan Sesi Paksa (Force Logout All)
                    const rRes = await fetch(`${settingsUrl}?key=SIMPEL_REVOKE_SESSIONS_BEFORE&_t=${Date.now()}`).catch(() => null);
                    if (rRes && rRes.ok) {
                        const rJson = await rRes.json();
                        if (rJson && rJson.status === 'success' && rJson.data) {
                            const revokeTimestamp = parseInt(rJson.data.timestamp || '0', 10);
                            const serverNowMs = parseInt(rJson.serverTimeMs || '0', 10) || Date.now();
                            const loginTime = parseInt(sess.loginTimestamp || '0', 10);
                            const sessionAgeMs = loginTime > 0 ? Math.max(0, Date.now() - loginTime) : 0;
                            const revokeAgeMs = revokeTimestamp > 0 ? Math.max(0, serverNowMs - revokeTimestamp) : Infinity;
                            if (revokeTimestamp > 0 && loginTime > 0 && sessionAgeMs > revokeAgeMs) {
                                localStorage.setItem('SIMPEL_REVOKE_SESSIONS_BEFORE', revokeTimestamp.toString());
                                localStorage.removeItem('SIMPEL_USER_SESSION');
                                window.location.href = '../index.html?reason=soc_purge';
                                return;
                            }
                        }
                    }
                } catch (e) { }
            };

            // Jalankan segera dan pasang polling berkala setiap 5 detik
            verifyUserSecurityStatus();
            if (!window.__userSecInterval) {
                window.__userSecInterval = setInterval(verifyUserSecurityStatus, 5000);
            }
        }
        if (!window.location.search.includes('builderPreview=')) {
            const sendUserHb = async () => {
                try {
                    const hbRes = await fetch('../api/auth.php?action=heartbeat', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            sessionId: sess.sessionKey || ('USER-' + (sess.username || 'guest')),
                            username: sess.username || 'user',
                            nama: sess.name || sess.username || 'User',
                            role: sess.role || 'user',
                            userAgent: navigator.userAgent || 'Browser'
                        })
                    });
                    if (hbRes && hbRes.ok) {
                        const hbJson = await hbRes.json();
                        if (hbJson && hbJson.status === 'revoked') {
                            localStorage.removeItem('SIMPEL_USER_SESSION');
                            try { sessionStorage.clear(); } catch (e) { }
                            window.location.href = '../index.html?reason=soc_purge';
                        }
                    }
                } catch (e) { }
            };
            sendUserHb();
            if (!window.__userHbInterval) window.__userHbInterval = setInterval(sendUserHb, 5000);
        }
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
                ssoPhotoImg.onerror = function () {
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
    try {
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
                    executeUserLogout();
                }
            });
            return;
        }
    } catch (e) {
        console.warn('Swal error during logout:', e);
    }

    if (confirm('Apakah Anda yakin ingin keluar dari akun SIMPEL UINSSC?')) {
        executeUserLogout();
    }
}

function executeUserLogout() {
    try {
        const curRaw = getActiveTabSessionRaw();
        const curSid = curRaw ? (JSON.parse(curRaw).sessionKey || '') : '';
        localStorage.removeItem('SIMPEL_USER_SESSION');
        localStorage.removeItem(ACTIVITY_STORAGE_KEY);
        sessionStorage.clear();
        fetch('../api/auth.php?action=logout', {
            method: 'POST',
            keepalive: true,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: curSid })
        }).catch(() => { });
    } catch (e) { }

    if (typeof Swal !== 'undefined') {
        try {
            Swal.fire({
                icon: 'success',
                title: 'Sampai Jumpa!',
                text: 'Sesi Anda telah diakhiri dengan aman.',
                timer: 900,
                showConfirmButton: false
            });
        } catch (e) { }
    }
    setTimeout(() => {
        window.location.href = '../index.html';
    }, 900);
}

function updateThemeIcon(theme) {
    const icon = document.getElementById('themeIcon');
    if (icon) {
        icon.className = theme === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    }
}

async function loadReports() {
    let loadedSuccess = false;
    const dummyIds = new Set([
        'TRK-2026-001', 'TRK-2026-002', 'TRK-2026-003', 'TRK-2026-004',
        'TRK-2026-005', 'TRK-2026-006', 'TRK-2026-007', 'TRK-2026-008',
        'TRK-2026-009', 'TRK-2026-010', 'TRK-2026-011'
    ]);
    try {
        const res = await fetch('../api/reports.php?_t=' + Date.now(), { cache: 'no-store' })
            .catch(() => fetch('../api.php?_t=' + Date.now(), { cache: 'no-store' }));
        if (res && res.ok) {
            const text = await res.text();
            if (text.trim().startsWith('[')) {
                const data = JSON.parse(text);
                if (Array.isArray(data)) {
                    reportsData = data.filter(r => r && !dummyIds.has(r.id));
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
                const parsed = JSON.parse(saved);
                reportsData = Array.isArray(parsed) ? parsed.filter(r => r && !dummyIds.has(r.id)) : [];
                localStorage.setItem(STORAGE_KEY, JSON.stringify(reportsData));
            } catch (e) {
                reportsData = [];
            }
        } else {
            reportsData = [];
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
    } catch (e) {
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
    if (!CAMPUS_ZONES || CAMPUS_ZONES.length === 0) return true;
    const pt = [parseFloat(lat), parseFloat(lng)];
    return CAMPUS_ZONES.some(zone => {
        const polyCoords = zone.polygon || zone.coordinates;
        return Array.isArray(polyCoords) && polyCoords.length >= 3 && isPointInSinglePolygon(pt, polyCoords);
    });
}

// Menemukan objek zona kawasan kampus tempat titik koordinat berada
function getCampusZoneForPoint(lat, lng) {
    if (!CAMPUS_ZONES || CAMPUS_ZONES.length === 0) return null;
    const pt = [parseFloat(lat), parseFloat(lng)];
    for (let i = 0; i < CAMPUS_ZONES.length; i++) {
        const zone = CAMPUS_ZONES[i];
        const polyCoords = zone.polygon || zone.coordinates;
        if (Array.isArray(polyCoords) && polyCoords.length >= 3 && isPointInSinglePolygon(pt, polyCoords)) {
            return zone;
        }
    }
    return null;
}

// Sinkronisasi otomatis dropdown Kawasan Kampus (select#gedung) saat titik koordinat dipilih di peta/GPS
function autoSyncZoneToDropdown(zone) {
    if (!zone) return;
    const select = document.getElementById('gedung');
    if (!select) return;

    const targetId = (zone.id || zone.key_code || zone.key || '').toString().toLowerCase().trim();
    const targetName = (zone.name || '').toString().toLowerCase().trim();

    let matchedOption = null;
    for (let i = 0; i < select.options.length; i++) {
        const opt = select.options[i];
        if (!opt.value) continue;
        const optZone = (opt.getAttribute('data-zone') || '').toLowerCase().trim();
        const optVal = (opt.value || '').toLowerCase().trim();
        const optText = (opt.text || '').toLowerCase().trim();

        if (targetId && optZone === targetId) {
            matchedOption = opt;
            break;
        }
        if (targetName && (optVal === targetName || optText === targetName || optVal.includes(targetName) || targetName.includes(optVal))) {
            matchedOption = opt;
            break;
        }
        if (targetName.includes('cyber') && (optVal.includes('cyber') || optZone.includes('cyber'))) {
            matchedOption = opt;
            break;
        }
        if (targetName.includes('saladara') && (optVal.includes('saladara') || optZone.includes('saladara'))) {
            matchedOption = opt;
            break;
        }
        if ((targetName.includes('sebrang') || targetName.includes('seberang')) && (optVal.includes('sebrang') || optVal.includes('seberang') || optZone.includes('seberang'))) {
            matchedOption = opt;
            break;
        }
        if ((targetName.includes('mahad') || targetName.includes('pasca')) && (optVal.includes('mahad') || optVal.includes('pasca') || optZone.includes('mahad'))) {
            matchedOption = opt;
            break;
        }
        if (targetName.includes('utama') && (optVal.includes('utama') || optZone.includes('utama'))) {
            matchedOption = opt;
            break;
        }
    }

    if (matchedOption && select.value !== matchedOption.value) {
        select.value = matchedOption.value;
        if (typeof checkDuplicateWarning === 'function') {
            checkDuplicateWarning();
        }
    }
}

// Leaflet Map Picker Initialization (Masked, Center of All Zones & Comfortable Zoom 16-19)
function initMapPicker() {
    const container = document.getElementById('mapPicker');
    if (!container || typeof L === 'undefined') return;

    // Jika peta sudah aktif dan terpasang, cukup sesuaikan ukurannya (jangan di-reset/dihancurkan)
    if (mapPickerInstance) {
        try {
            mapPickerInstance.invalidateSize();
        } catch (e) { }
        return;
    }

    try {
        // Bersihkan ID unik Leaflet lama pada kontainer DOM jika ada bekas inisialisasi parsial
        if (container._leaflet_id) {
            delete container._leaflet_id;
        }

        // Atur jalur ikon Leaflet lokal secara otomatis
        if (L.Icon && L.Icon.Default) {
            L.Icon.Default.imagePath = '../assets/vendor/leaflet/';
        }

        const zones = (Array.isArray(CAMPUS_ZONES) && CAMPUS_ZONES.length > 0) ? CAMPUS_ZONES : DEFAULT_CAMPUS_ZONES;

        // 1. Inisialisasi Instance Peta Langsung ke ID 'mapPicker' dengan Smooth Panning & Inertia
        mapPickerInstance = L.map('mapPicker', {
            center: [-6.735000, 108.533600],
            zoom: 16,
            minZoom: 2,
            maxZoom: 22,
            dragging: true,
            tap: false,
            touchZoom: true,
            scrollWheelZoom: true,
            doubleClickZoom: true,
            boxZoom: true,
            keyboard: true,
            inertia: true,
            inertiaDeceleration: 3000,
            inertiaMaxSpeed: 2500,
            easeLinearity: 0.2
        });

        // 2. Tambahkan Tile Layer Peta Jalan OpenStreetMap
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            minZoom: 2,
            maxZoom: 22,
            maxNativeZoom: 19,
            attribution: '&copy; OpenStreetMap &amp; UINSSC'
        }).addTo(mapPickerInstance);

        // 3. Siapkan Layer Polygon Kawasan Kampus (interactive: false agar drag peta lancar)
        buildCampusZoneGroup();
        if (campusZonesGroup) {
            campusZonesGroup.addTo(mapPickerInstance);
        }
        const combinedBounds = (campusZonesGroup && campusZonesGroup.getLayers().length > 0) ? campusZonesGroup.getBounds() : null;
        if (combinedBounds && combinedBounds.isValid()) {
            mapPickerInstance.fitBounds(combinedBounds, { padding: [25, 25] });
            const center = combinedBounds.getCenter();
            currentLat = center.lat.toFixed(6);
            currentLng = center.lng.toFixed(6);
        } else {
            currentLat = (-6.735000).toFixed(6);
            currentLng = (108.533600).toFixed(6);
        }

        // 4. Marker Pin Titik Kerusakan & Event Interaktif Klik
        mapMarkerInstance = null;

        mapPickerInstance.on('click', function (e) {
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
                    const matchedZone = getCampusZoneForPoint(pos.lat, pos.lng);
                    if (matchedZone) {
                        autoSyncZoneToDropdown(matchedZone);
                        mapMarkerInstance.bindPopup(`<b>${escapeHtml(matchedZone.name)}</b><br>Kawasan terdeteksi otomatis. Geser pin jika perlu penyesuaian.`).openPopup();
                    }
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
                const matchedZone = getCampusZoneForPoint(e.latlng.lat, e.latlng.lng);
                if (matchedZone) {
                    autoSyncZoneToDropdown(matchedZone);
                    mapMarkerInstance.bindPopup(`<b>${escapeHtml(matchedZone.name)}</b><br>Kawasan terdeteksi otomatis dari klik peta. Geser pin jika perlu penyesuaian.`).openPopup();
                } else {
                    mapMarkerInstance.bindPopup('<b>Titik Lokasi Kerusakan</b><br>Geser pin jika perlu menyesuaikan posisi presisi.').openPopup();
                }
            }

            updateCoordinatesDisplay(e.latlng.lat, e.latlng.lng, false);
        });

        // 5. Default Masking Layer Aktif Fokus Kampus
        if (isMaskEnabled) {
            applyCampusMask(mapPickerInstance);
        }

        // 6. Invalidate Size Berkala untuk Layar Ponsel & Desktop
        [150, 400, 800, 1500].forEach(delay => {
            setTimeout(() => {
                if (mapPickerInstance) {
                    mapPickerInstance.invalidateSize();
                }
            }, delay);
        });

    } catch (err) {
        console.error('Error init map:', err);
    }
}

// Ekspos secara global untuk kompatibilitas site-builder dan window events
window.initMapPicker = initMapPicker;

window.addEventListener('load', () => {
    setTimeout(() => {
        if (!mapPickerInstance) {
            initMapPicker();
        } else {
            mapPickerInstance.invalidateSize();
        }
    }, 200);
});

// Smart Map Camera Navigation saat pengguna memilih Kawasan / Gedung
function handleGedungSelectChange() {
    const select = document.getElementById('gedung');
    if (!select || !mapPickerInstance) return;

    const selectedOpt = select.options[select.selectedIndex];
    const zoneId = selectedOpt ? selectedOpt.getAttribute('data-zone') : null;

    if (zoneId) {
        const targetZone = CAMPUS_ZONES.find(z => z.id === zoneId || z.key_code === zoneId || z.key === zoneId);
        const polyCoords = targetZone ? (targetZone.polygon || targetZone.coordinates) : null;
        if (polyCoords && polyCoords.length >= 3) {
            const poly = L.polygon(polyCoords);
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
    const mainCampusZone = CAMPUS_ZONES.find(z => z.id === 'kampus_utama' || z.key_code === 'kampus_utama') || CAMPUS_ZONES[0];
    const polyCoords = (mainCampusZone && (mainCampusZone.polygon || mainCampusZone.coordinates)) || DEFAULT_CAMPUS_ZONES[0].polygon;
    const mainPoly = L.polygon(polyCoords);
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
            const matchedZone = getCampusZoneForPoint(pos.lat, pos.lng);
            if (matchedZone) {
                autoSyncZoneToDropdown(matchedZone);
                mapMarkerInstance.bindPopup(`<b>${escapeHtml(matchedZone.name)}</b><br>Kawasan terdeteksi otomatis. Geser pin jika perlu penyesuaian.`).openPopup();
            }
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
let campusZonesGroup = null;
let isMaskEnabled = true; // Default: Masking aktif

function buildCampusZoneGroup() {
    if (campusZonesGroup && mapPickerInstance) {
        try { mapPickerInstance.removeLayer(campusZonesGroup); } catch (e) { }
    }
    campusZonesGroup = L.featureGroup();
    const zones = (Array.isArray(CAMPUS_ZONES) && CAMPUS_ZONES.length > 0) ? CAMPUS_ZONES : DEFAULT_CAMPUS_ZONES;
    zones.forEach(zone => {
        const polyCoords = zone.polygon || zone.coordinates;
        if (Array.isArray(polyCoords) && polyCoords.length >= 3) {
            const poly = L.polygon(polyCoords, {
                color: zone.color || '#c59235',
                weight: 2,
                fillColor: '#005a36',
                fillOpacity: 0.25,
                interactive: false
            });
            campusZonesGroup.addLayer(poly);
        }
    });
    return campusZonesGroup;
}

function buildCampusMaskLayer() {
    const zones = (Array.isArray(CAMPUS_ZONES) && CAMPUS_ZONES.length > 0) ? CAMPUS_ZONES : DEFAULT_CAMPUS_ZONES;
    const outerWorld = [
        [85.0511, -179.99],
        [85.0511, 179.99],
        [-85.0511, 179.99],
        [-85.0511, -179.99]
    ];
    const campusHoles = zones
        .map(z => z.polygon || z.coordinates)
        .filter(p => Array.isArray(p) && p.length >= 3);
    const safeSvgRenderer = L.svg({ padding: 2.0 });

    if (campusHoles.length > 0) {
        return L.polygon([outerWorld, ...campusHoles], {
            renderer: safeSvgRenderer,
            color: '#c59235',
            weight: 2.5,
            fillColor: '#ffffff',
            fillOpacity: 0.76,
            interactive: false
        });
    }
    return null;
}

function removeCampusMaskOnly(mapInstance) {
    if (!mapInstance) return;
    if (campusMaskPolygon) {
        try { mapInstance.removeLayer(campusMaskPolygon); } catch (e) { }
        campusMaskPolygon = null;
    }
    // Pastikan hanya masking putih luar kampus yang dibersihkan, geofence kawasan kampus tetap utuh
    try {
        mapInstance.eachLayer(layer => {
            if (layer === mapMarkerInstance || layer === campusZonesGroup) return;
            if (layer instanceof L.TileLayer || layer instanceof L.Marker) return;
            if (layer && layer.options && layer.options.fillColor === '#ffffff' && (layer.options.fillOpacity > 0.5 || layer.options.dashArray === '5, 5')) {
                try { mapInstance.removeLayer(layer); } catch (e) { }
            }
        });
    } catch (e) { }
}

function applyCampusMask(mapInstance) {
    if (!mapInstance) return;
    removeCampusMaskOnly(mapInstance);

    // 1. Pastikan batas geofence zona kawasan kampus selalu aktif dan tampil di peta
    if (!campusZonesGroup) {
        buildCampusZoneGroup();
    }
    if (campusZonesGroup && !mapInstance.hasLayer(campusZonesGroup)) {
        try { campusZonesGroup.addTo(mapInstance); } catch (e) { }
    }

    // 2. Tambahkan masking putih di luar kawasan kampus
    campusMaskPolygon = buildCampusMaskLayer();
    if (campusMaskPolygon) {
        try { campusMaskPolygon.addTo(mapInstance); } catch (e) { }
    }

    const btn = document.getElementById('toggleMaskBtn');
    if (btn) {
        btn.innerHTML = `<i class="fa-solid fa-eye-slash" style="color:var(--gold);"></i> Masking`;
        btn.style.opacity = '1';
    }
}

function toggleCampusMask() {
    if (!mapPickerInstance) return;
    const btn = document.getElementById('toggleMaskBtn');

    if (isMaskEnabled) {
        // HANYA MATIKAN MASKING PUTIH DI LUAR KAMPUS, GEOFENCE KAWASAN KAMPUS TETAP DITAMPILKAN
        removeCampusMaskOnly(mapPickerInstance);

        // Pastikan layer geofence tetap melekat di peta
        if (campusZonesGroup && !mapPickerInstance.hasLayer(campusZonesGroup)) {
            try { campusZonesGroup.addTo(mapPickerInstance); } catch (e) { }
        }

        isMaskEnabled = false;
        if (btn) {
            btn.innerHTML = `<i class="fa-solid fa-eye" style="color:var(--gold);"></i> Masking`;
            btn.style.opacity = '0.85';
        }
        showToast('Masking luar kampus dinonaktifkan (Geofence kawasan tetap aktif)', 'info');
    } else {
        // HIDUPKAN KEMBALI MASKING FOKUS KAWASAN KAMPUS
        isMaskEnabled = true;
        applyCampusMask(mapPickerInstance);
        if (btn) {
            btn.innerHTML = `<i class="fa-solid fa-eye-slash" style="color:var(--gold);"></i> Masking`;
            btn.style.opacity = '1';
        }
        showToast('Masking fokus kawasan kampus aktif', 'info');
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

            // Sinkronisasi otomatis dropdown kawasan kampus saat koordinat valid berada di dalam kawasan
            const matchedZone = getCampusZoneForPoint(currentLat, currentLng);
            if (matchedZone) {
                autoSyncZoneToDropdown(matchedZone);
            }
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
    const btnGps = document.getElementById('btnGpsLocation');
    if (btnGps) {
        btnGps.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Mendeteksi Lokasi...';
    }
    showToast('Mendeteksi koordinat lokasi Anda...', 'info');

    let hasResponded = false;

    // 1. Coba Hardware/Browser Geolocation API terlebih dahulu
    if (navigator && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                if (hasResponded) return;
                hasResponded = true;
                applyGpsCoordinates(pos.coords.latitude, pos.coords.longitude, 'Sensor GPS');
            },
            (err) => {
                if (hasResponded) return;
                console.warn('Sensor GPS browser ditolak atau belum aktif (Kode ' + err.code + '), menggunakan estimasi jaringan...', err);
                fallbackIpLocation();
            },
            { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
        );

        // Timeout pengaman jika browser menggantung tanpa callback error
        setTimeout(() => {
            if (!hasResponded) {
                console.warn('Sensor GPS waktu habis, beralih ke estimasi jaringan...');
                fallbackIpLocation();
            }
        }, 7500);
    } else {
        fallbackIpLocation();
    }
}

async function fallbackIpLocation() {
    const btnGps = document.getElementById('btnGpsLocation');
    try {
        const res = await fetch('http://ip-api.com/json/?fields=status,message,country,regionName,city,lat,lon').catch(() => null);
        if (res && res.ok) {
            const data = await res.json();
            if (data && data.status === 'success' && data.lat && data.lon) {
                applyGpsCoordinates(data.lat, data.lon, `Jaringan Internet (${data.city || 'Lokal'})`);
                return;
            }
        }
    } catch (e) { }

    // Jika sensor GPS ditolak dan estimasi IP juga tidak tersedia
    if (btnGps) {
        btnGps.innerHTML = '<i class="fa-solid fa-location-crosshairs"></i> GPS Saya';
    }
    showToast('Lokasi GPS tidak dapat diakses otomatis. Silakan klik atau geser pin langsung pada peta kawasan gedung.', 'warning');
}

function applyGpsCoordinates(lat, lng, sourceName = 'GPS') {
    const btnGps = document.getElementById('btnGpsLocation');
    const inside = isInsideCampus(lat, lng);

    if (mapPickerInstance) {
        mapPickerInstance.setView([lat, lng], 17);
        if (!mapMarkerInstance) {
            mapMarkerInstance = L.marker([lat, lng], { draggable: true }).addTo(mapPickerInstance);
            mapMarkerInstance.on('dragend', function () {
                const pos = mapMarkerInstance.getLatLng();
                updateCoordinatesDisplay(pos.lat, pos.lng, false);
                const matchedZone = getCampusZoneForPoint(pos.lat, pos.lng);
                if (matchedZone) {
                    autoSyncZoneToDropdown(matchedZone);
                    mapMarkerInstance.bindPopup(`<b>${escapeHtml(matchedZone.name)}</b><br>Kawasan terdeteksi otomatis. Geser pin jika perlu penyesuaian.`).openPopup();
                }
            });
        } else {
            mapMarkerInstance.setLatLng([lat, lng]);
        }

        if (!inside) {
            if (btnGps) {
                btnGps.classList.add('btn-gps-error');
                btnGps.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> GPS (Di Luar Kampus)';
            }
            mapMarkerInstance.bindPopup(`
                <div style="font-family:sans-serif; text-align:center; padding:6px 4px; min-width:210px;">
                    <div style="color:#ef4444; font-weight:700; font-size:12px; margin-bottom:4px;">
                        <i class="fa-solid fa-triangle-exclamation"></i> Di Luar Kawasan Kampus
                    </div>
                    <div style="font-size:11px; color:#475569; margin-bottom:8px;">
                        Posisi ${escapeHtml(sourceName)} Anda berada di luar batas geofence kampus UINSSC.
                    </div>
                    <button type="button" onclick="event.stopPropagation(); event.preventDefault(); focusMapToCampus(event);" onmousedown="event.stopPropagation();" style="background:#005a36; color:#fff; border:none; padding:6px 14px; border-radius:6px; font-size:11px; font-weight:600; cursor:pointer;">
                        <i class="fa-solid fa-building-flag"></i> Tempatkan Pin ke Area Kampus
                    </button>
                </div>
            `).openPopup();
            showToast(`Posisi ${sourceName} terdeteksi, namun berada di luar area kampus.`, 'warning');
        } else {
            if (btnGps) {
                btnGps.classList.remove('btn-gps-error');
                btnGps.innerHTML = '<i class="fa-solid fa-location-crosshairs"></i> GPS Terkunci';
            }
            const matchedZone = getCampusZoneForPoint(lat, lng);
            if (matchedZone) {
                autoSyncZoneToDropdown(matchedZone);
                mapMarkerInstance.bindPopup(`<b>${escapeHtml(matchedZone.name)}</b> (${escapeHtml(sourceName)})<br>Kawasan kampus terdeteksi otomatis.`).openPopup();
            } else {
                mapMarkerInstance.bindPopup(`<b>Lokasi Terkunci (${escapeHtml(sourceName)})!</b><br>Titik berada di dalam kawasan kampus.`).openPopup();
            }
            showToast(`Lokasi presisi ${sourceName} berhasil dikunci di kawasan kampus!`, 'success');
        }
    }
    updateCoordinatesDisplay(lat, lng, true);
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

/**
 * Memformat teks panjang dengan pemotongan rapi dan opsi interaktif 'Lihat Selengkapnya' / 'Sembunyikan'
 * @param {string} text - Teks lengkap yang akan ditampilkan
 * @param {number} limit - Batas maksimal karakter sebelum dipotong (default 60)
 * @param {string} idPrefix - Prefix id unik elemen DOM
 * @returns {string} String HTML
 */
function renderTruncatedText(text, limit = 60, idPrefix = '') {
    if (!text || text === '-') return '-';
    const trimmed = String(text).trim();
    if (trimmed.length <= limit) {
        return `<span>${escapeHtml(trimmed)}</span>`;
    }

    const shortText = trimmed.substring(0, limit).trim();
    const safeId = (idPrefix || ('trc_' + Math.random().toString(36).substring(2, 9))).replace(/[^a-zA-Z0-9_-]/g, '_');

    return `
        <span class="truncate-text-container" id="${safeId}">
            <span class="text-preview">${escapeHtml(shortText)}...</span>
            <span class="text-full hidden">${escapeHtml(trimmed)}</span>
            <a href="javascript:void(0)" class="btn-toggle-truncate" onclick="toggleTruncatedText('${safeId}')" title="Klik untuk melihat teks lengkap / memperpendek">Lihat Selengkapnya</a>
        </span>
    `;
}

function toggleTruncatedText(containerId) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const preview = el.querySelector('.text-preview');
    const full = el.querySelector('.text-full');
    const btn = el.querySelector('.btn-toggle-truncate');
    if (!preview || !full || !btn) return;

    const isFullVisible = !full.classList.contains('hidden');
    if (isFullVisible) {
        full.classList.add('hidden');
        preview.classList.remove('hidden');
        btn.innerHTML = 'Lihat Selengkapnya';
        btn.classList.remove('is-expanded');
    } else {
        full.classList.remove('hidden');
        preview.classList.add('hidden');
        btn.innerHTML = 'Sembunyikan';
        btn.classList.add('is-expanded');
    }
}
window.renderTruncatedText = renderTruncatedText;
window.toggleTruncatedText = toggleTruncatedText;

function switchUserTab(tab) {
    currentActiveUserTab = tab || 'lapor';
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
            setTimeout(() => mapPickerInstance.invalidateSize(), 150);
            setTimeout(() => mapPickerInstance.invalidateSize(), 400);
        } else {
            setTimeout(initMapPicker, 150);
        }
    } else if (tab === 'riwayat') {
        if (tabRiwayat) tabRiwayat.classList.add('active');
        if (secRiwayat) secRiwayat.classList.remove('hidden');
        renderMyReportsHistory();
    } else {
        if (tabLacak) tabLacak.classList.add('active');
        if (secLacak) secLacak.classList.remove('hidden');
        if (typeof initLacakSectionWidgets === 'function') {
            initLacakSectionWidgets();
        }
    }
    setTimeout(() => showUserPageTutorial(currentActiveUserTab, false), 250);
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

function resetPhotoInputs() {
    const fInp = document.getElementById('fileInput');
    if (fInp) fInp.value = '';
    const cInp = document.getElementById('cameraInput');
    if (cInp) cInp.value = '';
}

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
        resetPhotoInputs();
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
        resetPhotoInputs();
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
    resetPhotoInputs();
    const imgPrev = document.getElementById('imgPreview');
    if (imgPrev) imgPrev.src = '';
    const prevBox = document.getElementById('previewBox');
    if (prevBox) prevBox.classList.add('hidden');
    const dropText = document.getElementById('dropzoneText');
    if (dropText) dropText.classList.remove('hidden');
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
        } catch (upErr) {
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
    } catch (e) {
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
                    try { dataUrl = canvas.toDataURL('image/png'); } catch (e) { }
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

let cachedLogoDataUrl = '';
async function getLogoDataUrl() {
    if (cachedLogoDataUrl) return cachedLogoDataUrl;
    try {
        const res = await fetch('../assets/img/logo.png');
        if (res.ok) {
            const blob = await res.blob();
            cachedLogoDataUrl = await new Promise((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result);
                reader.onerror = () => resolve('../assets/img/logo.png');
                reader.readAsDataURL(blob);
            });
            return cachedLogoDataUrl;
        }
    } catch (e) { }
    return '../assets/img/logo.png';
}

async function getReportPhotoDataUrl(photoSrc) {
    if (!photoSrc) return '';
    if (photoSrc.startsWith('data:')) return photoSrc;
    const resolved = resolveAssetUrl(photoSrc);
    try {
        const res = await fetch(resolved);
        if (res.ok) {
            const blob = await res.blob();
            return await new Promise((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result);
                reader.onerror = () => resolve(resolved);
                reader.readAsDataURL(blob);
            });
        }
    } catch (e) { }
    return resolved;
}

function printTicketViaIframe(sheetHtml) {
    let iframe = document.getElementById('ticketPrintIframe');
    if (iframe) {
        try { iframe.remove(); } catch (e) { }
    }

    iframe = document.createElement('iframe');
    iframe.id = 'ticketPrintIframe';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.zIndex = '-9999';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(`
        <!DOCTYPE html>
        <html lang="id">
        <head>
            <meta charset="UTF-8">
            <title>Bukti Pelaporan Fasilitas UINSSC</title>
            <style>
                @page { size: A4 portrait; margin: 8mm 10mm; }
                * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
                body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; margin: 0; padding: 12px; color: #0f172a; background: #ffffff; }
            </style>
        </head>
        <body>
            <div style="max-width:750px; margin:0 auto;">
                ${sheetHtml}
            </div>
        </body>
        </html>
    `);
    doc.close();

    const imgs = doc.querySelectorAll('img');
    const imgPromises = Array.from(imgs).map(img => {
        if (img.complete) return Promise.resolve();
        return new Promise(resolve => {
            img.onload = resolve;
            img.onerror = () => {
                img.style.display = 'none';
                resolve();
            };
        });
    });

    Promise.all(imgPromises).then(() => {
        setTimeout(() => {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } catch (e) {
                window.print();
            }
        }, 300);
    });
}

function buildOfficialTicketPdfHtml(report, qrDataUrl, trackingUrl, logoDataUrl = '', photoDataUrl = '') {
    const logoSrc = logoDataUrl || '../assets/img/logo.png';
    const photoSrc = photoDataUrl || (report.foto ? resolveAssetUrl(report.foto) : '');

    return `
        <div style="width:700px; max-width:700px; margin:0 auto; padding:16px 20px; background:#ffffff; color:#0f172a; font-family:'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; box-sizing:border-box;">
            <!-- KOP RESMI INSTITUSI (TABEL) -->
            <table style="width:100%; border-bottom:2.5px solid #005a36; padding-bottom:10px; margin-bottom:12px; border-collapse:collapse;">
                <tr>
                    <td style="width:65px; vertical-align:middle; text-align:left; padding-right:12px;">
                        <img src="${logoSrc}" style="height:52px; max-width:62px; object-fit:contain;" alt="Logo UINSSC" onerror="this.style.display='none'">
                    </td>
                    <td style="vertical-align:middle; text-align:left;">
                        <div style="font-size:10.5px; font-weight:700; color:#64748b; letter-spacing:0.5px; text-transform:uppercase;">Kementerian Agama Republik Indonesia</div>
                        <div style="font-size:15px; font-weight:900; color:#005a36; margin:1px 0 2px 0; text-transform:uppercase; letter-spacing:0.5px;">UIN SIBER SYEKH NURJATI CIREBON</div>
                        <div style="font-size:10px; font-weight:700; color:#c59235;">SISTEM INFORMASI PELAPORAN &amp; PEMELIHARAAN SARANA PRASARANA (SIMPEL)</div>
                        <div style="font-size:8.5px; color:#64748b; margin-top:1px;">Jl. Perjuangan, Sunyaragi, Kec. Kesambi, Kota Cirebon, Jawa Barat 45132 &bull; www.uinssc.ac.id</div>
                    </td>
                    <td style="width:145px; vertical-align:middle; text-align:right;">
                        <div style="display:inline-block; padding:3px 8px; background:#ecfdf5; border:1px solid #059669; border-radius:4px; font-size:9px; font-weight:800; color:#005a36; letter-spacing:0.5px;">LEMBAR BUKTI RESMI</div>
                        <div style="font-family:monospace; font-size:15px; font-weight:900; color:#005a36; margin-top:4px;">${escapeHtml(report.id)}</div>
                        <div style="font-size:8.5px; color:#64748b;">E-Dokumen Terverifikasi</div>
                    </td>
                </tr>
            </table>

            <!-- PITA STATUS & KODE TIKET (TABEL) -->
            <table style="width:100%; background:#f8fafc; border:1.5px dashed #005a36; border-radius:8px; padding:10px 14px; margin-bottom:12px; border-collapse:collapse;">
                <tr>
                    <td style="vertical-align:middle; text-align:left; padding:6px 12px;">
                        <div style="font-size:9px; text-transform:uppercase; font-weight:800; color:#64748b; letter-spacing:0.6px;">Kode Tiket Pelaporan Sarpras</div>
                        <div style="font-size:20px; font-weight:900; font-family:monospace; color:#005a36; margin:2px 0; letter-spacing:1px;">${escapeHtml(report.id)}</div>
                        <div style="font-size:10px; color:#475569;">Waktu Pengajuan: <strong>${escapeHtml(report.tanggalLapor)} WIB</strong></div>
                    </td>
                    <td style="vertical-align:middle; text-align:right; padding:6px 12px;">
                        <div style="display:inline-block; background:#005a36; color:#ffffff; padding:5px 16px; border-radius:14px; font-size:11px; font-weight:800; letter-spacing:0.5px;">
                            STATUS: ${escapeHtml(report.status).toUpperCase()}
                        </div>
                        <div style="font-size:10px; color:#64748b; margin-top:4px;">Tingkat Urgensi: <strong style="color:#0f172a;">${escapeHtml(report.urgensi)}</strong></div>
                    </td>
                </tr>
            </table>

            <!-- TABEL RINCIAN LAPORAN -->
            <table style="width:100%; border-collapse:collapse; margin-bottom:12px; font-size:10.5px; border:1px solid #cbd5e1;">
                <tbody>
                    <tr style="border-bottom:1px solid #e2e8f0;">
                        <td style="padding:6px 10px; font-weight:700; width:28%; color:#475569; background:#f8fafc;">Nama Pelapor / NIM/NIP</td>
                        <td style="padding:6px 10px; color:#0f172a; font-weight:700;">${escapeHtml(report.namaPelapor)} <span style="font-family:monospace; color:#005a36;">(${escapeHtml(report.nimNip)})</span></td>
                    </tr>
                    <tr style="border-bottom:1px solid #e2e8f0;">
                        <td style="padding:6px 10px; font-weight:700; color:#475569; background:#f8fafc;">Status Civitas &amp; Kontak</td>
                        <td style="padding:6px 10px; color:#0f172a;">${escapeHtml(report.peranPelapor)} &bull; No. HP/WA: <strong>${escapeHtml(report.kontakPelapor)}</strong></td>
                    </tr>
                    <tr style="border-bottom:1px solid #e2e8f0;">
                        <td style="padding:6px 10px; font-weight:700; color:#475569; background:#f8fafc;">Kawasan &amp; Gedung Kampus</td>
                        <td style="padding:6px 10px; color:#0f172a; font-weight:700;">${escapeHtml(report.gedung)}</td>
                    </tr>
                    <tr style="border-bottom:1px solid #e2e8f0;">
                        <td style="padding:6px 10px; font-weight:700; color:#475569; background:#f8fafc;">Ruangan / Lokasi Spesifik</td>
                        <td style="padding:6px 10px; color:#0f172a;">${escapeHtml(report.ruangan)}</td>
                    </tr>
                    <tr style="border-bottom:1px solid #e2e8f0;">
                        <td style="padding:6px 10px; font-weight:700; color:#475569; background:#f8fafc;">Koordinat GPS Geofencing</td>
                        <td style="padding:6px 10px; color:#c59235; font-family:monospace; font-weight:700;">Latitude: ${escapeHtml(report.lat || '-6.736800')}, Longitude: ${escapeHtml(report.lng || '108.531800')} <span style="color:#059669; font-size:9.5px;">(Radius Valid Kampus)</span></td>
                    </tr>
                    <tr style="border-bottom:1px solid #e2e8f0;">
                        <td style="padding:6px 10px; font-weight:700; color:#475569; background:#f8fafc;">Kategori Fasilitas</td>
                        <td style="padding:6px 10px; color:#005a36; font-weight:800;">${escapeHtml(report.kategori)}</td>
                    </tr>
                    <tr style="border-bottom:1px solid #e2e8f0;">
                        <td style="padding:6px 10px; font-weight:700; color:#475569; background:#f8fafc;">Rincian Masalah Kerusakan</td>
                        <td style="padding:6px 10px; color:#1e293b; line-height:1.45;">${escapeHtml(report.deskripsi)}</td>
                    </tr>
                    <tr style="border-bottom:1px solid #e2e8f0;">
                        <td style="padding:6px 10px; font-weight:700; color:#475569; background:#f8fafc;">Teknisi Penanggung Jawab</td>
                        <td style="padding:6px 10px; color:#0f172a; font-weight:700;">${escapeHtml(report.teknisi || 'Belum Ditunjuk')}</td>
                    </tr>
                    <tr>
                        <td style="padding:6px 10px; font-weight:700; color:#475569; background:#f8fafc;">Catatan Tindak Lanjut Sarpras</td>
                        <td style="padding:6px 10px; color:#1e293b;">${escapeHtml(report.catatanAdmin || 'Menunggu verifikasi lapangan.')}</td>
                    </tr>
                </tbody>
            </table>

            <!-- FOTO BUKTI FISIK (JIKA ADA) -->
            ${photoSrc ? `
            <div style="border:1px solid #cbd5e1; border-radius:8px; padding:8px 12px; margin-bottom:12px; background:#f8fafc;">
                <div style="font-size:10px; font-weight:800; color:#005a36; margin-bottom:6px; text-transform:uppercase;">
                    Lampiran Foto Bukti Fisik Kerusakan:
                </div>
                <div style="text-align:center;">
                    <img src="${photoSrc}" alt="Foto Bukti Kerusakan" style="max-height:160px; max-width:100%; object-fit:contain; border-radius:6px; border:1px solid #e2e8f0;" onerror="this.parentElement.parentElement.style.display='none';">
                </div>
            </div>
            ` : ''}

            <!-- QR CODE & DIGITAL VERIFICATION FOOTER (TABEL) -->
            <table style="width:100%; border-top:2px solid #005a36; padding-top:10px; margin-top:8px; border-collapse:collapse;">
                <tr>
                    <td style="vertical-align:middle; text-align:left;">
                        <table style="border-collapse:collapse; border:none;">
                            <tr>
                                ${qrDataUrl ? `
                                <td style="vertical-align:middle; text-align:center; padding-right:12px;">
                                    <img src="${qrDataUrl}" style="width:78px; height:78px; border:1px solid #cbd5e1; border-radius:6px; padding:2px; background:#fff;" alt="QR Code Tiket">
                                    <div style="font-size:7.5px; color:#64748b; font-weight:700; margin-top:2px;">SCAN UNTUK LACAK</div>
                                </td>
                                ` : ''}
                                <td style="vertical-align:middle; text-align:left; font-size:9px; color:#64748b; line-height:1.45;">
                                    <strong style="color:#005a36;">Verifikasi Keabsahan Dokumen Digital:</strong><br>
                                    1. Lembar ini adalah bukti pengajuan sah pada sistem SIMPEL UIN Siber Syekh Nurjati Cirebon.<br>
                                    2. Tunjukkan kode tiket atau scan QR Code di samping kepada petugas teknisi sarpras di lokasi.<br>
                                    3. Progres perbaikan dapat dipantau langsung via: <span style="color:#059669; font-weight:700;">${escapeHtml(trackingUrl)}</span><br>
                                    <span style="color:#94a3b8; font-size:8px;">Diterbitkan otomatis pada: ${new Date().toLocaleString('id-ID')} WIB</span>
                                </td>
                            </tr>
                        </table>
                    </td>
                    <td style="width:150px; vertical-align:middle; text-align:center;">
                        <div style="font-size:9px; font-weight:600; color:#475569;">Unit Sarana &amp; Prasarana Kampus</div>
                        <div style="margin:4px 0; border:1px dashed #005a36; padding:4px 8px; border-radius:4px; background:#ecfdf5;">
                            <span style="font-size:8.5px; font-weight:800; color:#005a36; letter-spacing:0.5px;">[ TERVERIFIKASI SISTEM ]</span>
                        </div>
                        <div style="font-size:9px; font-weight:700; color:#0f172a;">SIMPEL UINSSC Digital Sign</div>
                    </td>
                </tr>
            </table>
        </div>
    `;
}

// Unduh Dokumen PDF Resmi Tiket Pelaporan (html2pdf.js) - Anti-Blank & Anti-Taint Canvas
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
            html: '<div style="font-size:13px; color:#64748b;">Membuat lembar bukti resmi tiket ber-QR Code &amp; foto fisik...</div>',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });
    } else {
        showToast('Sedang membuat berkas PDF resmi...', 'info');
    }

    let pdfWrapper = null;
    let pdfContainer = null;
    try {
        // Siapkan semua gambar ke format base64 in-memory (anti-taint dan anti-blank render)
        const [qrDataUrl, logoDataUrl, photoDataUrl] = await Promise.all([
            generateQrCodeDataUrl(trackingUrl, 140),
            getLogoDataUrl(),
            getReportPhotoDataUrl(report.foto)
        ]);

        const sheetHtml = buildOfficialTicketPdfHtml(report, qrDataUrl, trackingUrl, logoDataUrl, photoDataUrl);

        // Pasang container di layer bawah (z-index -99999) agar dimensi dan kanvas ter-render sempurna tanpa terpotong
        pdfWrapper = document.createElement('div');
        pdfWrapper.id = 'tempPdfDownloadWrapper';
        pdfWrapper.style.cssText = 'position:fixed; top:0; left:0; width:720px; z-index:-99999; background:#ffffff; pointer-events:none; opacity:1; overflow:visible;';

        pdfContainer = document.createElement('div');
        pdfContainer.id = 'tempPdfDownloadBox';
        pdfContainer.style.cssText = 'width:700px; max-width:700px; background:#ffffff; color:#0f172a; margin:0; padding:0; display:block;';
        pdfContainer.innerHTML = sheetHtml;

        pdfWrapper.appendChild(pdfContainer);
        document.body.appendChild(pdfWrapper);

        // Tunggu seluruh elemen img di dalam container selesai ter-render secara sempurna
        const imgs = pdfContainer.querySelectorAll('img');
        await Promise.all(Array.from(imgs).map(img => {
            if (img.complete && img.naturalHeight !== 0) return Promise.resolve();
            return new Promise(resolve => {
                img.onload = resolve;
                img.onerror = () => {
                    img.style.display = 'none';
                    resolve();
                };
            });
        }));

        // Jeda waktu untuk reflow DOM & rendering
        await new Promise(r => setTimeout(r, 250));

        if (typeof html2pdf === 'undefined') {
            if (pdfWrapper && pdfWrapper.parentNode) pdfWrapper.parentNode.removeChild(pdfWrapper);
            if (typeof Swal !== 'undefined') Swal.close();
            printTicketViaIframe(sheetHtml);
            return;
        }

        const opt = {
            margin: [6, 6, 6, 6],
            filename: `TIKET_SARPRAS_UINSSC_${report.id}.pdf`,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: {
                scale: 2,
                useCORS: true,
                backgroundColor: '#ffffff',
                scrollX: 0,
                scrollY: 0,
                x: 0,
                y: 0,
                windowWidth: 750,
                logging: false
            },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };

        const targetEl = pdfContainer.firstElementChild || pdfContainer;
        await html2pdf().set(opt).from(targetEl).save();

        if (pdfWrapper && pdfWrapper.parentNode) pdfWrapper.parentNode.removeChild(pdfWrapper);

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: 'Dokumen PDF Berhasil Dibuat!',
                html: `
                    <div style="font-size:13px; color:#475569; text-align:left; line-height:1.6;">
                        <p style="margin-bottom:8px;">Berkas <strong>TIKET_SARPRAS_UINSSC_${escapeHtml(report.id)}.pdf</strong> telah diunduh ke folder Download Anda.</p>
                        <p style="margin-bottom:12px; font-size:12px; color:#64748b;">Jika peramban Anda (khususnya mode InPrivate / Incognito) memblokir unduhan kanvas, Anda juga dapat langsung mencetak atau menyimpan dokumen PDF vektor resmi tanpa kanvas:</p>
                        <button type="button" id="btnAlternativePrintPdf" style="width:100%; background:#005a36; color:#ffffff; border:none; border-radius:8px; padding:10px 16px; font-weight:700; font-size:13px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:8px;">
                            <i class="fa-solid fa-print"></i> Buka Dialog Cetak / Simpan PDF (Vektor)
                        </button>
                    </div>
                `,
                confirmButtonText: 'Selesai',
                confirmButtonColor: '#005a36',
                didOpen: () => {
                    const btn = document.getElementById('btnAlternativePrintPdf');
                    if (btn) {
                        btn.onclick = () => {
                            Swal.close();
                            printTicketViaIframe(sheetHtml);
                        };
                    }
                }
            });
        } else {
            showToast('Berkas PDF resmi tiket berhasil diunduh!', 'success');
        }
    } catch (err) {
        console.warn('html2pdf gagal atau diblokir peramban, beralih ke print dialog...', err);
        if (pdfWrapper && pdfWrapper.parentNode) pdfWrapper.parentNode.removeChild(pdfWrapper);
        if (typeof Swal !== 'undefined') Swal.close();

        const sheetHtml = buildOfficialTicketPdfHtml(report, '', trackingUrl);
        printTicketViaIframe(sheetHtml);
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
        } catch (e) { }
    }
}

function initInactivityMonitor(redirectUrl = '../index.html') {
    const sessionRaw = getActiveTabSessionRaw();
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
        const currentSession = getActiveTabSessionRaw();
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
        localStorage.removeItem('SIMPEL_USER_SESSION');
        localStorage.removeItem(ACTIVITY_STORAGE_KEY);
    } catch (e) { }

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

function getUserTicketsStorageKey() {
    const sessionRaw = getActiveTabSessionRaw();
    let userKey = 'guest';
    if (sessionRaw) {
        try {
            const sess = JSON.parse(sessionRaw);
            userKey = String(sess.nimNip || sess.username || 'guest').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
        } catch (e) { }
    }
    return 'SIMPEL_MY_TICKETS_' + userKey;
}

function getUserReportCount() {
    let myTicketIds = [];
    try {
        myTicketIds = JSON.parse(localStorage.getItem(getUserTicketsStorageKey()) || '[]');
    } catch (e) {
        myTicketIds = [];
    }

    const sessionRaw = getActiveTabSessionRaw();
    let userNim = '';
    if (sessionRaw) {
        try {
            const sess = JSON.parse(sessionRaw);
            userNim = (sess.nimNip || sess.username || '').toLowerCase();
        } catch (e) { }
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
    } catch (errDel) { }

    // 2. Hapus dari tiket lokal perangkat
    try {
        let myTickets = JSON.parse(localStorage.getItem(getUserTicketsStorageKey()) || '[]');
        myTickets = myTickets.filter(id => id !== ticketId);
        localStorage.setItem(getUserTicketsStorageKey(), JSON.stringify(myTickets));
    } catch (e) { }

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
        let myTickets = JSON.parse(localStorage.getItem(getUserTicketsStorageKey()) || '[]');
        if (!myTickets.includes(ticketId)) {
            myTickets.unshift(ticketId);
            localStorage.setItem(getUserTicketsStorageKey(), JSON.stringify(myTickets));
        }

        // Daftarkan tiket baru ke cache status yang sudah dilihat agar tidak memicu pop-up semu
        let seenStates = {};
        try {
            seenStates = JSON.parse(localStorage.getItem('SIMPEL_REPORT_SEEN_STATES') || '{}');
        } catch (e) {
            seenStates = {};
        }
        seenStates[ticketId] = {
            status: 'Diajukan',
            catatanAdmin: '',
            teknisi: '',
            lastSeenAt: new Date().toISOString()
        };
        localStorage.setItem('SIMPEL_REPORT_SEEN_STATES', JSON.stringify(seenStates));
    } catch (e) { }
    updateMyReportsBadge();
    checkUserReportQuota();
}

/**
 * Notifikasi Pop-up Progres Laporan saat Pengguna Masuk / Login
 * Mengecek apakah terdapat pembaruan status, teknisi, atau catatan tindak lanjut
 * pada laporan milik pengguna sejak terakhir dilihat.
 */
function checkUserReportProgressUpdates() {
    const sessionRaw = getActiveTabSessionRaw();
    if (!sessionRaw) return;

    let sess = null;
    try {
        sess = JSON.parse(sessionRaw);
    } catch (e) {
        return;
    }

    const userNim = (sess.nimNip || sess.username || '').toLowerCase();
    let myTicketIds = [];
    try {
        myTicketIds = JSON.parse(localStorage.getItem(getUserTicketsStorageKey()) || '[]');
    } catch (e) {
        myTicketIds = [];
    }

    // Ambil laporan yang berkaitan dengan pengguna aktif
    const userReports = (reportsData || []).filter(r => {
        if (myTicketIds.includes(r.id)) return true;
        if (userNim && r.nimNip && r.nimNip.toLowerCase() === userNim) return true;
        return false;
    });

    if (!userReports.length) return;

    // Baca status yang pernah dilihat sebelumnya dari localStorage
    let seenStates = {};
    try {
        seenStates = JSON.parse(localStorage.getItem('SIMPEL_REPORT_SEEN_STATES') || '{}');
    } catch (e) {
        seenStates = {};
    }

    const updatedReports = [];

    userReports.forEach(r => {
        const lastSeen = seenStates[r.id];
        const currentStatus = r.status || 'Diajukan';
        const currentCatatan = (r.catatanAdmin || '').trim();
        const currentTeknisi = (r.teknisi || '').trim();

        if (lastSeen) {
            // Evaluasi apakah terdapat perubahan status, teknisi, atau catatan admin
            const isStatusChanged = lastSeen.status && lastSeen.status !== currentStatus;
            const isCatatanChanged = currentCatatan && (!lastSeen.catatanAdmin || lastSeen.catatanAdmin !== currentCatatan);
            const isTeknisiChanged = currentTeknisi && (!lastSeen.teknisi || lastSeen.teknisi !== currentTeknisi);

            if (isStatusChanged || isCatatanChanged || isTeknisiChanged) {
                updatedReports.push({
                    report: r,
                    oldStatus: lastSeen.status || 'Diajukan',
                    newStatus: currentStatus,
                    reason: isStatusChanged ? `Status berubah: ${lastSeen.status} &rarr; ${currentStatus}` : (isTeknisiChanged ? `Teknisi ditugaskan: ${currentTeknisi}` : 'Pembaruan catatan tindak lanjut')
                });
            }
        } else {
            // Pertama kali dicatat: Jika laporan sudah dalam proses atau selesai (bukan sekadar baru diajukan kosong)
            if (currentStatus !== 'Diajukan' || currentCatatan || currentTeknisi) {
                updatedReports.push({
                    report: r,
                    oldStatus: 'Diajukan',
                    newStatus: currentStatus,
                    reason: `Status terkini: ${currentStatus}`
                });
            }
        }
    });

    if (updatedReports.length === 0) {
        // Tetap sinkronkan seenStates untuk laporan baru agar tidak memicu pop-up berulang
        userReports.forEach(r => {
            seenStates[r.id] = {
                status: r.status || 'Diajukan',
                catatanAdmin: (r.catatanAdmin || '').trim(),
                teknisi: (r.teknisi || '').trim(),
                lastSeenAt: new Date().toISOString()
            };
        });
        try { localStorage.setItem('SIMPEL_REPORT_SEEN_STATES', JSON.stringify(seenStates)); } catch (e) { }
        return;
    }

    // Bangun tampilan kartu untuk setiap laporan yang mengalami pembaruan progres
    const reportCardsHtml = updatedReports.map(item => {
        const r = item.report;
        let badgeBg = '#005a36';
        let badgeColor = '#ffffff';
        if (r.status === 'Selesai') {
            badgeBg = '#059669';
        } else if (r.status === 'Diproses') {
            badgeBg = '#d97706';
        } else if (r.status === 'Ditolak') {
            badgeBg = '#dc2626';
        }

        return `
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-left:4px solid ${badgeBg}; border-radius:8px; padding:12px; margin-bottom:10px; text-align:left;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <span style="font-family:monospace; font-weight:800; font-size:13px; color:#005a36;">${escapeHtml(r.id)}</span>
                    <span style="background:${badgeBg}; color:${badgeColor}; font-size:10px; font-weight:700; padding:2px 8px; border-radius:12px; text-transform:uppercase;">${escapeHtml(r.status)}</span>
                </div>
                <div style="font-size:12px; font-weight:700; color:#1e293b; margin-bottom:4px;">
                    <i class="fa-solid fa-location-dot" style="color:#005a36; margin-right:4px;"></i>${escapeHtml(r.gedung || '-')} &bull; ${escapeHtml(r.ruangan || '-')}
                </div>
                <div style="font-size:11.5px; color:#475569; margin-bottom:4px;">
                    <strong>Kategori:</strong> ${escapeHtml(r.kategori || '-')}
                </div>
                ${r.teknisi ? `
                <div style="font-size:11.5px; color:#0f172a; margin-bottom:4px;">
                    <strong>Teknisi:</strong> <span style="color:#005a36; font-weight:700;">${escapeHtml(r.teknisi)}</span>
                </div>` : ''}
                ${r.catatanAdmin ? `
                <div style="font-size:11.5px; background:#ffffff; border:1px dashed #cbd5e1; border-radius:6px; padding:6px 8px; color:#334155; margin-top:6px; line-height:1.45;">
                    <strong>Tindak Lanjut Sarpras:</strong><br>${escapeHtml(r.catatanAdmin)}
                </div>` : ''}
                <div style="margin-top:8px; text-align:right;">
                    <button type="button" class="btnReviewProgressPopup" data-ticket="${escapeHtml(r.id)}" style="background:#005a36; color:#ffffff; border:none; padding:5px 12px; border-radius:6px; font-size:11.5px; font-weight:700; cursor:pointer;">
                        <i class="fa-solid fa-eye"></i> Tinjau Laporan
                    </button>
                </div>
            </div>
        `;
    }).join('');

    const saveUpdatedSeenStates = () => {
        userReports.forEach(r => {
            seenStates[r.id] = {
                status: r.status || 'Diajukan',
                catatanAdmin: (r.catatanAdmin || '').trim(),
                teknisi: (r.teknisi || '').trim(),
                lastSeenAt: new Date().toISOString()
            };
        });
        try { localStorage.setItem('SIMPEL_REPORT_SEEN_STATES', JSON.stringify(seenStates)); } catch (e) { }
    };

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            title: '<span style="color:var(--text-main); font-size:18px; font-weight:800;">Pemberitahuan Progres Laporan</span>',
            html: `
                <div style="font-size:13px; color:var(--text-muted); margin-bottom:12px; text-align:left;">
                    Terdapat pembaruan status dan tindak lanjut sarpras pada laporan Anda:
                </div>
                <div style="max-height:280px; overflow-y:auto; padding-right:4px;">
                    ${reportCardsHtml}
                </div>
            `,
            icon: 'info',
            confirmButtonText: 'Tutup &amp; Mengerti',
            confirmButtonColor: '#005a36',
            showCloseButton: true,
            scrollbarPadding: false,
            heightAuto: false,
            customClass: {
                popup: 'simpel-clean-swal-popup'
            },
            didOpen: () => {
                const buttons = document.querySelectorAll('.btnReviewProgressPopup');
                buttons.forEach(btn => {
                    btn.addEventListener('click', () => {
                        const ticketId = btn.getAttribute('data-ticket');
                        saveUpdatedSeenStates();
                        Swal.close();
                        if (typeof openDetailReviewModal === 'function') {
                            openDetailReviewModal(ticketId);
                        }
                    });
                });
            }
        }).then(() => {
            saveUpdatedSeenStates();
        });
    }
}
window.checkUserReportProgressUpdates = checkUserReportProgressUpdates;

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
        myTicketIds = JSON.parse(localStorage.getItem(getUserTicketsStorageKey()) || '[]');
    } catch (e) {
        myTicketIds = [];
    }

    const sessionRaw = getActiveTabSessionRaw();
    let userNim = '';
    if (sessionRaw) {
        try {
            const sess = JSON.parse(sessionRaw);
            userNim = (sess.nimNip || sess.username || '').toLowerCase();
        } catch (e) { }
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
        myTicketIds = JSON.parse(localStorage.getItem(getUserTicketsStorageKey()) || '[]');
    } catch (e) {
        myTicketIds = [];
    }

    let myReports = [];
    if (nimFilter) {
        myReports = reportsData.filter(r => r.nimNip.toLowerCase() === nimFilter.toLowerCase());
    } else {
        const sessionRaw = getActiveTabSessionRaw();
        let userNim = '';
        if (sessionRaw) {
            try {
                const sess = JSON.parse(sessionRaw);
                userNim = (sess.nimNip || sess.username || '').toLowerCase();
            } catch (e) { }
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
                        <strong>Masalah:</strong> ${renderTruncatedText(r.deskripsi, 85, 'rep_desc_' + r.id)}
                    </p>
                    <div style="font-size:12px; color:var(--text-muted); margin-bottom:12px;">
                        <span><i class="fa-solid fa-user-gear" style="color:var(--gold);"></i> Teknisi: <strong>${escapeHtml(r.teknisi)}</strong></span>
                        <span style="margin-left:14px;"><i class="fa-solid fa-comment-dots"></i> Update: ${renderTruncatedText(r.catatanAdmin || 'Menunggu verifikasi', 60, 'rep_cat_' + r.id)}</span>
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
    const [qrDataUrl, logoDataUrl, photoDataUrl] = await Promise.all([
        generateQrCodeDataUrl(trackingUrl, 140),
        getLogoDataUrl(),
        getReportPhotoDataUrl(report.foto)
    ]);
    const sheetHtml = buildOfficialTicketPdfHtml(report, qrDataUrl, trackingUrl, logoDataUrl, photoDataUrl);
    printTicketViaIframe(sheetHtml);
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

/* ==========================================================================
   WIDGETS TAB LACAK: INFORMASI PERBAIKAN, PETA KERUSAKAN & LAPORAN TERBARU
   ========================================================================== */

let lacakDamageMapInstance = null;
let lacakDamageMarkersGroup = null;
let currentLacakMapFilter = 'ALL';
let lacakMaskPolygon = null;
let isLacakMaskEnabled = true; // Default: Masking aktif fokus kawasan kampus UINSSC

function initLacakSectionWidgets() {
    renderUserOngoingRepairs();
    renderUserLatestReports();
    initLacakDamageMap();
}

function renderUserOngoingRepairs() {
    const card = document.getElementById('userOngoingRepairsSection');
    const body = document.getElementById('userRepairsBody');
    const badge = document.getElementById('userRepairsCountBadge');
    if (!card || !body) return;

    const inProgress = (reportsData || []).filter(r => (r.status || '').toLowerCase() === 'diproses');

    if (badge) {
        badge.innerHTML = `<i class="fa-solid fa-wrench" style="color:var(--gold);"></i> <span>${inProgress.length} Pekerjaan Aktif</span>`;
    }

    if (inProgress.length === 0) {
        body.innerHTML = `
            <div class="ongoing-repair-empty" style="text-align:center; padding:28px 16px; background:rgba(16,185,129,0.04); border:1px dashed rgba(16,185,129,0.3); border-radius:12px; display:flex; align-items:center; gap:14px;">
                <div class="ongoing-repair-icon-box" style="width:44px; height:44px; border-radius:10px; background:rgba(16,185,129,0.18); border:1px solid #10b981; color:#10b981; display:flex; align-items:center; justify-content:center; font-size:20px; flex-shrink:0;">
                    <i class="fa-solid fa-circle-check"></i>
                </div>
                <div style="flex:1; text-align:left;">
                    <strong style="color:var(--text-main); font-size:13px; display:block; margin-bottom:2px;">Semua Fasilitas Beroperasi Optimal</strong>
                    <span style="font-size:12px; color:var(--text-muted); line-height:1.4; display:block;">
                        Tidak ada pekerjaan perbaikan darurat yang sedang berjalan saat ini. Seluruh sarana dan prasarana kampus dalam kondisi prima.
                    </span>
                </div>
            </div>
        `;
        return;
    }

    function getKatIcon(kat) {
        const k = (kat || '').toLowerCase();
        if (k.includes('ac') || k.includes('pendingin')) return 'fa-snowflake';
        if (k.includes('listrik') || k.includes('lampu')) return 'fa-bolt';
        if (k.includes('sanitasi') || k.includes('toilet') || k.includes('air') || k.includes('kran') || k.includes('plumbing')) return 'fa-faucet-drip';
        if (k.includes('proyektor') || k.includes('sound') || k.includes('audio') || k.includes('speaker')) return 'fa-video';
        if (k.includes('pintu') || k.includes('jendela') || k.includes('kunci') || k.includes('mebel') || k.includes('kursi')) return 'fa-door-open';
        if (k.includes('bangunan') || k.includes('atap') || k.includes('lantai') || k.includes('gedung')) return 'fa-building';
        if (k.includes('internet') || k.includes('wifi') || k.includes('jaringan') || k.includes('ict')) return 'fa-wifi';
        return 'fa-screwdriver-wrench';
    }

    body.innerHTML = `
        <div class="ongoing-repairs-list" style="max-height:360px; overflow-y:auto; display:flex; flex-direction:column; gap:10px;">
            ${inProgress.map(r => {
                const kat = r.kategori || 'Fasilitas Kampus';
                const namaFasilitas = r.namaFasilitas || r.judul || (r.ruangan ? `${kat} (${r.ruangan})` : kat);
                const lokasi = r.gedungRuangan || (r.gedung && r.ruangan ? `${r.gedung} - ${r.ruangan}` : (r.gedung || 'Kawasan Kampus UINSSC'));
                const teknisi = r.teknisi || 'Tim Teknisi Sarpras';
                const urgensi = r.urgensi || 'Sedang';
                const icon = getKatIcon(kat);

                let urgColor = '#10b981';
                if (urgensi.toLowerCase() === 'darurat') urgColor = '#ef4444';
                else if (urgensi.toLowerCase() === 'tinggi') urgColor = '#ea580c';
                else if (urgensi.toLowerCase() === 'sedang') urgColor = '#06b6d4';

                return `
                    <div class="ongoing-repair-item" style="cursor:pointer; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; padding:12px 14px; background:rgba(255,255,255,0.03); border:1px solid var(--border-color); border-radius:12px; transition:border-color 0.2s;" onclick="trackReportFromList('${r.id}')" title="Klik untuk melacak progres detail tiket ${r.id}">
                        <div style="display:flex; align-items:center; gap:12px; flex:1; min-width:240px;">
                            <div class="ongoing-repair-icon-box" title="${escapeHtml(kat)}" style="width:38px; height:38px; border-radius:10px; background:rgba(197,146,53,0.15); border:1px solid var(--gold); display:flex; align-items:center; justify-content:center; color:var(--gold); font-size:16px; flex-shrink:0;">
                                <i class="fa-solid ${icon}"></i>
                            </div>
                            <div>
                                <div class="ongoing-repair-facility" style="font-weight:800; font-size:13.5px; color:var(--text-main);">
                                    <span style="font-family:monospace; color:var(--gold); font-size:12px; margin-right:4px;">${r.id}</span>
                                    ${escapeHtml(namaFasilitas)}
                                </div>
                                <div class="ongoing-repair-meta" style="font-size:12px; color:var(--text-muted); margin-top:3px; display:flex; gap:12px; flex-wrap:wrap;">
                                    <span><i class="fa-solid fa-location-dot" style="color:var(--gold);"></i> ${escapeHtml(lokasi)}</span>
                                    <span style="color:#10b981; font-weight:600;"><i class="fa-solid fa-user-gear"></i> ${escapeHtml(teknisi)}</span>
                                </div>
                            </div>
                        </div>
                        <div class="ongoing-repair-badges" style="display:flex; align-items:center; gap:6px;">
                            <span style="font-size:10.5px; font-weight:800; padding:3px 8px; border-radius:6px; background:${urgColor}18; color:${urgColor}; border:1px solid ${urgColor}40;">
                                ${escapeHtml(urgensi)}
                            </span>
                            <span style="font-size:10.5px; font-weight:800; padding:3px 8px; border-radius:6px; background:rgba(245,158,11,0.18); color:#f59e0b; border:1px solid rgba(245,158,11,0.4); display:inline-flex; align-items:center; gap:4px;">
                                <i class="fa-solid fa-spinner fa-spin"></i> Diproses
                            </span>
                        </div>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

function initLacakDamageMap() {
    const mapEl = document.getElementById('lacakDamageMap');
    if (!mapEl) return;

    if (lacakDamageMapInstance) {
        setTimeout(() => lacakDamageMapInstance.invalidateSize(), 150);
        setTimeout(() => lacakDamageMapInstance.invalidateSize(), 350);
        renderLacakMapMarkers(currentLacakMapFilter);
        return;
    }

    try {
        lacakDamageMapInstance = L.map('lacakDamageMap', {
            center: [-6.735000, 108.533800],
            zoom: 17,
            maxZoom: 20,
            scrollWheelZoom: true
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors &bull; UINSSC GIS',
            maxZoom: 20
        }).addTo(lacakDamageMapInstance);

        const zones = typeof CAMPUS_ZONES !== 'undefined' ? CAMPUS_ZONES : (typeof DEFAULT_CAMPUS_ZONES !== 'undefined' ? DEFAULT_CAMPUS_ZONES : []);

        // Buat Inverted Outer White Mask Polygon untuk fokus kawasan kampus
        const outerCoords = [
            [85.0511, -179.99],
            [85.0511, 179.99],
            [-85.0511, 179.99],
            [-85.0511, -179.99]
        ];
        const holes = zones.map(z => z.polygon || z.coordinates).filter(p => Array.isArray(p) && p.length >= 3);
        const safeSvgRenderer = L.svg({ padding: 2.0 });

        lacakMaskPolygon = L.polygon([outerCoords, ...holes], {
            renderer: safeSvgRenderer,
            color: '#c59235',
            weight: 2.5,
            fillColor: '#ffffff',
            fillOpacity: 0.76,
            interactive: false
        });

        if (isLacakMaskEnabled) {
            lacakMaskPolygon.addTo(lacakDamageMapInstance);
        }

        // Tambahkan garis batas kawasan kampus jika ada CAMPUS_ZONES
        zones.forEach(z => {
            const polyCoords = z.polygon || z.coordinates;
            if (Array.isArray(polyCoords) && polyCoords.length >= 3) {
                L.polygon(polyCoords, {
                    color: z.color || '#c59235',
                    weight: 2,
                    fillColor: '#005a36',
                    fillOpacity: 0.25
                }).addTo(lacakDamageMapInstance).bindTooltip(z.name, { sticky: true, className: 'zone-tooltip' });
            }
        });

        lacakDamageMarkersGroup = L.layerGroup().addTo(lacakDamageMapInstance);

        renderLacakMapMarkers(currentLacakMapFilter);
        syncLacakMaskButton();

        setTimeout(() => lacakDamageMapInstance.invalidateSize(), 200);
        setTimeout(() => lacakDamageMapInstance.invalidateSize(), 500);
    } catch (e) {
        console.warn('Gagal memuat peta lacak kerusakan:', e);
    }
}

function toggleLacakCampusMask() {
    if (!lacakDamageMapInstance || !lacakMaskPolygon) return;
    if (isLacakMaskEnabled) {
        try { lacakDamageMapInstance.removeLayer(lacakMaskPolygon); } catch (e) {}
        isLacakMaskEnabled = false;
        showToast('Masking peta dinonaktifkan (Mode Peta Luas)', 'info');
    } else {
        try { lacakMaskPolygon.addTo(lacakDamageMapInstance); } catch (e) {}
        isLacakMaskEnabled = true;
        showToast('Masking peta diaktifkan (Fokus Kawasan Kampus)', 'info');
    }
    syncLacakMaskButton();
}

function syncLacakMaskButton() {
    const btn = document.getElementById('btnLacakMaskToggle');
    if (!btn) return;
    if (isLacakMaskEnabled) {
        btn.innerHTML = '<i class="fa-solid fa-eye-slash"></i> Sembunyikan Masking';
        btn.style.background = 'rgba(255, 255, 255, 0.14)';
        btn.style.color = 'var(--text-main)';
        btn.style.borderColor = 'var(--gold)';
    } else {
        btn.innerHTML = '<i class="fa-solid fa-eye" style="color:var(--gold);"></i> Tampilkan Masking';
        btn.style.background = 'rgba(255, 255, 255, 0.06)';
        btn.style.color = 'var(--text-muted)';
        btn.style.borderColor = 'var(--border-color)';
    }
}

function getUserPersonalMatchContext() {
    let myTicketIds = [];
    try {
        myTicketIds = JSON.parse(localStorage.getItem(getUserTicketsStorageKey()) || '[]');
    } catch (e) {
        myTicketIds = [];
    }
    let userNim = '';
    const sessionRaw = getActiveTabSessionRaw();
    if (sessionRaw) {
        try {
            const sess = JSON.parse(sessionRaw);
            userNim = (sess.nimNip || sess.username || '').toLowerCase();
        } catch (e) { }
    }
    return { myTicketIds, userNim };
}

function isOwnUserReport(r, ctx = null) {
    if (!r) return false;
    if (r.isMine === true) return true;
    const { myTicketIds, userNim } = ctx || getUserPersonalMatchContext();
    if (myTicketIds.includes(r.id)) return true;
    if (userNim && r.nimNip && r.nimNip.toLowerCase() === userNim) return true;
    return false;
}

function renderLacakMapMarkers(statusFilter = 'ALL') {
    if (!lacakDamageMapInstance || !lacakDamageMarkersGroup) return;
    lacakDamageMarkersGroup.clearLayers();

    let items = (reportsData || []).filter(r => r.lat && r.lng);
    if (statusFilter === 'MINE') {
        const ctx = getUserPersonalMatchContext();
        items = items.filter(r => isOwnUserReport(r, ctx));
    } else if (statusFilter !== 'ALL') {
        items = items.filter(r => (r.status || '').toLowerCase() === statusFilter.toLowerCase());
    }

    if (items.length === 0) return;

    const bounds = L.latLngBounds();

    items.forEach(r => {
        let lat = parseFloat(r.lat);
        let lng = parseFloat(r.lng);
        if (isNaN(lat) || isNaN(lng)) return;

        let markerColor = '#ef4444'; // Diajukan
        let statusText = 'Diajukan';
        if (r.status === 'Diproses') {
            markerColor = '#f59e0b';
            statusText = 'Sedang Diproses';
        } else if (r.status === 'Selesai') {
            markerColor = '#10b981';
            statusText = 'Selesai Ditangani';
        }

        const iconHtml = `
            <div style="background:${markerColor}; width:28px; height:28px; border-radius:50%; border:2px solid #ffffff; box-shadow:0 3px 10px rgba(0,0,0,0.35); display:flex; align-items:center; justify-content:center; color:#ffffff; font-size:12px; cursor:pointer;">
                <i class="fa-solid fa-location-dot"></i>
            </div>
        `;

        const customIcon = L.divIcon({
            html: iconHtml,
            className: 'damage-marker-icon',
            iconSize: [28, 28],
            iconAnchor: [14, 28],
            popupAnchor: [0, -28]
        });

        const popupContent = `
            <div style="font-family:inherit; min-width:210px; padding:4px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; border-bottom:1px solid #e2e8f0; padding-bottom:4px;">
                    <span style="font-family:monospace; font-weight:800; color:#005a36; font-size:12px;">${r.id}</span>
                    <span style="font-size:10px; font-weight:800; background:${markerColor}22; color:${markerColor}; padding:2px 6px; border-radius:4px;">${statusText}</span>
                </div>
                <strong style="font-size:13px; color:#0f172a; display:block; margin-bottom:3px;">${escapeHtml(r.kategori)}</strong>
                <div style="font-size:11.5px; color:#475569; margin-bottom:4px;">
                    <i class="fa-solid fa-building"></i> ${escapeHtml(r.gedung)} (${escapeHtml(r.ruangan)})
                </div>
                <div style="font-size:11px; color:#64748b; margin-bottom:8px; line-height:1.4;">
                    ${escapeHtml(r.deskripsi || '-')}
                </div>
                <button type="button" onclick="trackReportFromList('${r.id}')" style="width:100%; padding:6px 10px; background:#005a36; color:#ffffff; border:none; border-radius:6px; font-size:11.5px; font-weight:700; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;">
                    <i class="fa-solid fa-magnifying-glass"></i> Lacak Tiket Ini
                </button>
            </div>
        `;

        const marker = L.marker([lat, lng], { icon: customIcon }).bindPopup(popupContent);
        lacakDamageMarkersGroup.addLayer(marker);
        bounds.extend([lat, lng]);
    });

    if (items.length > 0 && (statusFilter === 'ALL' || statusFilter === 'MINE')) {
        try {
            lacakDamageMapInstance.fitBounds(bounds, { padding: [30, 30], maxZoom: 18 });
        } catch (e) { }
    }
}

function filterLacakDamageMap(status) {
    currentLacakMapFilter = status;
    const btnAll = document.getElementById('btnMapFilterAll');
    const btnMine = document.getElementById('btnMapFilterMine');
    const btnDiproses = document.getElementById('btnMapFilterDiproses');
    const btnDiajukan = document.getElementById('btnMapFilterDiajukan');
    const btnSelesai = document.getElementById('btnMapFilterSelesai');

    [btnAll, btnMine, btnDiproses, btnDiajukan, btnSelesai].forEach(b => {
        if (!b) return;
        b.style.background = 'rgba(255,255,255,0.06)';
        b.style.color = 'var(--text-main)';
        b.style.borderColor = 'var(--border-color)';
    });

    let activeBtn = btnAll;
    if (status === 'MINE') activeBtn = btnMine;
    else if (status === 'Diproses') activeBtn = btnDiproses;
    else if (status === 'Diajukan') activeBtn = btnDiajukan;
    else if (status === 'Selesai') activeBtn = btnSelesai;

    if (activeBtn) {
        activeBtn.style.background = 'var(--primary)';
        activeBtn.style.color = '#ffffff';
        activeBtn.style.borderColor = 'var(--gold)';
    }

    renderLacakMapMarkers(status);
}

function focusLacakMapCampus(zoneKey = 'ALL') {
    if (!lacakDamageMapInstance) return;
    if (zoneKey === 'ALL') {
        lacakDamageMapInstance.setView([-6.735000, 108.533800], 17);
    } else {
        lacakDamageMapInstance.setView([-6.735000, 108.533800], 18);
    }
}

function renderUserLatestReports() {
    const container = document.getElementById('userLatestReportsList');
    const badge = document.getElementById('userLatestReportsCountBadge');
    if (!container) return;

    const list = [...(reportsData || [])].slice(0, 6);

    if (badge) {
        badge.innerText = `${(reportsData || []).length} Total Pengaduan Terdata`;
    }

    if (list.length === 0) {
        container.innerHTML = `
            <div style="grid-column:1/-1; text-align:center; padding:30px; color:var(--text-muted);">
                Belum ada data laporan pengaduan sarpras yang terdaftar.
            </div>
        `;
        return;
    }

    container.innerHTML = list.map(r => {
        let stColor = '#ef4444';
        let stText = 'Diajukan';
        if (r.status === 'Diproses') {
            stColor = '#f59e0b';
            stText = 'Diproses';
        } else if (r.status === 'Selesai') {
            stColor = '#10b981';
            stText = 'Selesai';
        }

        let urgColor = '#10b981';
        if ((r.urgensi || '').toLowerCase() === 'darurat') urgColor = '#ef4444';
        else if ((r.urgensi || '').toLowerCase() === 'tinggi') urgColor = '#ea580c';
        else if ((r.urgensi || '').toLowerCase() === 'sedang') urgColor = '#06b6d4';

        return `
            <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border-color); border-radius:14px; padding:16px; display:flex; flex-direction:column; justify-content:space-between; transition:all 0.2s ease;">
                <div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <span style="font-family:monospace; font-weight:800; font-size:12.5px; color:var(--gold); background:rgba(197,146,53,0.12); padding:2px 8px; border-radius:6px; border:1px solid rgba(197,146,53,0.3);">
                            ${escapeHtml(r.id)}
                        </span>
                        <div style="display:flex; gap:6px; align-items:center;">
                            <span style="font-size:10px; font-weight:800; padding:2px 7px; border-radius:4px; background:${urgColor}18; color:${urgColor}; border:1px solid ${urgColor}40;">
                                ${escapeHtml(r.urgensi || 'Sedang')}
                            </span>
                            <span style="font-size:10px; font-weight:800; padding:2px 7px; border-radius:4px; background:${stColor}18; color:${stColor}; border:1px solid ${stColor}40;">
                                ${escapeHtml(stText)}
                            </span>
                        </div>
                    </div>
                    <strong style="font-size:13.5px; color:var(--text-main); display:block; margin-bottom:4px;">
                        ${escapeHtml(r.kategori)}
                    </strong>
                    <div style="font-size:12px; color:var(--text-muted); margin-bottom:8px;">
                        <i class="fa-solid fa-location-dot" style="color:var(--gold);"></i> ${escapeHtml(r.gedung)} - ${escapeHtml(r.ruangan)}
                    </div>
                    <div style="font-size:11.5px; color:var(--text-muted); line-height:1.4; margin-bottom:12px; max-height:48px; overflow:hidden; text-overflow:ellipsis;">
                        ${escapeHtml(r.deskripsi || '-')}
                    </div>
                </div>
                <div style="border-top:1px dashed var(--border-color); padding-top:10px; display:flex; justify-content:space-between; align-items:center;">
                    <span style="font-size:11px; color:var(--text-muted);"><i class="fa-solid fa-calendar-days"></i> ${escapeHtml(r.tanggalLapor || '-')}</span>
                    <button type="button" class="btn btn-secondary" onclick="trackReportFromList('${r.id}')" style="font-size:11px; padding:4px 10px; border-radius:6px;">
                        <i class="fa-solid fa-magnifying-glass"></i> Lacak
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function trackReportFromList(ticketId) {
    const input = document.getElementById('ticketSearchInput');
    if (input) {
        input.value = ticketId;
        doSearchTicket();
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
}

// =========================================================================
// PANDUAN / TUTORIAL PENGGUNAAN PER HALAMAN (PORTAL PELAPOR USER)
// =========================================================================
let currentActiveUserTab = 'lapor';
const __shownUserTutorialsSession = new Set();

const USER_PAGE_TUTORIALS = {
    lapor: {
        badge: 'HALAMAN 1 / 3 — FORMULIR PENGADUAN',
        title: 'Panduan Buat Laporan Kerusakan',
        icon: 'fa-pen-to-square',
        steps: [
            {
                title: '1. Verifikasi Identitas Pelapor',
                desc: 'Data nama, NIM/NIP, dan kontak Anda otomatis terisi dari akun login. Pastikan nomor WhatsApp aktif untuk menerima pembaruan penanganan.'
            },
            {
                title: '2. Pilih Kategori, Gedung & Titik Peta GIS',
                desc: 'Tentukan kategori kerusakan dan ruangan, lalu geser pin atau gunakan tombol GPS pada peta. Titik lokasi wajib berada di dalam 5 kawasan resmi kampus UINSSC.'
            },
            {
                title: '3. Unggah Foto Bukti Fisik & Deskripsi',
                desc: 'Lampirkan foto kondisi kerusakan (JPG/PNG/WebP maksimal 5 MB) beserta uraian singkat agar teknisi dapat menyiapkan peralatan yang tepat.'
            },
            {
                title: '4. Kirim Laporan & Simpan Tiket PDF',
                desc: 'Setelah terkirim, Anda akan memperoleh Nomor Tiket resmi (TRK) dan dapat mengunduh bukti lembar tiket PDF ber-QR Code.'
            }
        ]
    },
    riwayat: {
        badge: 'HALAMAN 2 / 3 — RIWAYAT PENGADUAN',
        title: 'Panduan Riwayat Laporan Saya',
        icon: 'fa-clock-rotate-left',
        steps: [
            {
                title: '1. Pantau Seluruh Laporan Pribadi',
                desc: 'Halaman ini menampilkan seluruh tiket pengaduan yang pernah Anda kirimkan beserta status terkininya (Diajukan, Diproses, atau Selesai).'
            },
            {
                title: '2. Pratinjau Foto & Cetak Bukti PDF',
                desc: 'Klik foto kerusakan untuk memperbesar gambar (Lightbox), atau gunakan tombol Cetak / Unduh PDF untuk menyimpan lembar tiket resmi ber-QR Code.'
            },
            {
                title: '3. Lacak Progres & Pembatalan Laporan',
                desc: 'Klik tombol Lacak untuk melihat rincian tahapan perbaikan, atau hapus laporan yang masih berstatus Diajukan apabila terjadi kekeliruan input.'
            }
        ]
    },
    lacak: {
        badge: 'HALAMAN 3 / 3 — PELACAKAN & PETA',
        title: 'Panduan Lacak Status Tiket',
        icon: 'fa-magnifying-glass-location',
        steps: [
            {
                title: '1. Pencarian Tiket Real-Time',
                desc: 'Masukkan Nomor Tiket (contoh: TRK-2026-...) atau NIM/NIP pelapor pada kolom pencarian untuk melihat progres 5 tahapan penanganan secara transparan.'
            },
            {
                title: '2. Informasi Perbaikan Sedang Berjalan',
                desc: 'Pantau daftar perbaikan fasilitas yang sedang aktif ditangani oleh tim teknisi lapangan UINSSC secara langsung.'
            },
            {
                title: '3. Peta Sebaran Kerusakan Kampus',
                desc: 'Gunakan peta GIS interaktif untuk melihat titik lokasi kerusakan yang sedang diproses di seluruh 5 kawasan kampus.'
            }
        ]
    }
};

function getUserTutorialHideKey(tab) {
    return `SIMPEL_TUTORIAL_HIDE_USER_${tab}`;
}

function showUserPageTutorial(tab, force = false) {
    const key = tab && USER_PAGE_TUTORIALS[tab] ? tab : 'lapor';
    const data = USER_PAGE_TUTORIALS[key];
    if (!data || typeof Swal === 'undefined') return;

    const storageKey = getUserTutorialHideKey(key);
    if (!force) {
        if (localStorage.getItem(storageKey) === '1') return;
        if (__shownUserTutorialsSession.has(key)) return;
        if (Swal.isVisible()) {
            // Tunda hingga pop-up lain selesai ditutup
            setTimeout(() => showUserPageTutorial(key, false), 1500);
            return;
        }
    }

    __shownUserTutorialsSession.add(key);
    const isCurrentlyHidden = localStorage.getItem(storageKey) === '1';

    const stepsHtml = data.steps.map((st, idx) => `
        <div style="display:flex; gap:12px; align-items:flex-start; padding:11px 14px; border-radius:12px; background:rgba(16,185,129,0.06); border:1px solid var(--border-color); margin-bottom:8px;">
            <div style="width:26px; height:26px; border-radius:8px; background:rgba(197,146,53,0.2); border:1px solid rgba(197,146,53,0.45); color:var(--gold); font-size:12px; font-weight:800; display:flex; align-items:center; justify-content:center; flex-shrink:0; margin-top:1px;">
                ${idx + 1}
            </div>
            <div style="min-width:0; flex:1;">
                <div style="font-weight:800; font-size:13.5px; color:var(--text-main); margin-bottom:3px; line-height:1.3;">${escapeHtml(st.title.replace(/^\d+\.\s*/, ''))}</div>
                <div style="font-size:12.5px; color:var(--text-muted); line-height:1.48;">${escapeHtml(st.desc)}</div>
            </div>
        </div>
    `).join('');

    Swal.fire({
        title: `
            <div style="display:flex; flex-direction:column; align-items:center; gap:10px; margin:0; padding:0;">
                <span style="display:inline-flex; align-items:center; justify-content:center; padding:5px 14px; border-radius:999px; background:rgba(197,146,53,0.14); border:1px solid rgba(197,146,53,0.4); font-size:10.5px; font-weight:800; letter-spacing:0.9px; line-height:1.25; color:var(--gold); text-transform:uppercase;">
                    ${escapeHtml(data.badge)}
                </span>
                <div style="display:flex; align-items:center; justify-content:center; gap:9px; font-size:18px; font-weight:800; color:var(--text-main); line-height:1.3;">
                    <i class="fa-solid ${data.icon}" style="color:var(--gold); font-size:17px;"></i>
                    <span>${escapeHtml(data.title)}</span>
                </div>
            </div>
        `,
        html: `
            <div style="text-align:left; margin-top:4px;">
                ${stepsHtml}
                <label style="display:flex; align-items:center; gap:10px; margin-top:12px; padding:10px 14px; border-radius:10px; background:rgba(128,128,128,0.08); border:1px dashed var(--border-color); font-size:12.5px; font-weight:600; color:var(--text-main); cursor:pointer; user-select:none;">
                    <input type="checkbox" id="chkDontShowUserTutorial" ${isCurrentlyHidden ? 'checked' : ''} style="width:16px; height:16px; accent-color:var(--gold); cursor:pointer; flex-shrink:0; margin:0;">
                    <span style="line-height:1.35;">Jangan tampilkan lagi panduan untuk halaman ini</span>
                </label>
            </div>
        `,
        confirmButtonText: '<i class="fa-solid fa-check" style="margin-right:6px;"></i> Mengerti, Lanjutkan',
        confirmButtonColor: '#005a36',
        showCloseButton: true,
        width: '560px',
        scrollbarPadding: false,
        heightAuto: false,
        allowOutsideClick: true,
        customClass: {
            popup: 'simpel-clean-swal-popup'
        },
        preConfirm: () => {
            const chk = document.getElementById('chkDontShowUserTutorial');
            if (chk && chk.checked) {
                localStorage.setItem(storageKey, '1');
            } else {
                localStorage.removeItem(storageKey);
            }
        }
    });
}

function showCurrentUserTutorial(force = true) {
    showUserPageTutorial(currentActiveUserTab || 'lapor', force);
}
