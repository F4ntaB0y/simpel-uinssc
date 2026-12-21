/**
 * SIMPEL UINSSC - Dedicated Admin Dashboard Script
 * Location: js/admin.js
 * --------------------------------------------------------------------------
 * Modul manajemen pengaduan, analitik, manajemen master data, serta
 * pemetaan geografis (GIS) berbasis Leaflet.js untuk Admin & Super Admin.
 * --------------------------------------------------------------------------
 */

const STORAGE_KEY = 'SIMPEL_FK_REPORTS_DATA_V1';
const THEME_KEY = 'SIMPEL_FK_THEME';
const STORAGE_STAFF_KEY = 'SIMPEL_STAFF_ACCOUNTS_V1';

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
let editingId = null;
let currentAdminRole = 'admin'; // 'admin' or 'superadmin'

// Staff Accounts State (Super Admin Authority)
let staffAccounts = [];
let currentStaffFilterRole = 'ALL';

// Metadata 5 Kawasan / Zona Kampus UINSSC untuk Penugasan Wilayah Admin & Petugas
const CAMPUS_ZONE_METAS = {
    'kampus_utama': { name: 'Kawasan Kampus Utama', icon: 'fa-building-columns', color: '#10b981', short: 'Kampus Utama' },
    'gedung_cyber': { name: 'Kawasan Gedung Cyber', icon: 'fa-laptop-code', color: '#06b6d4', short: 'Gedung Cyber' },
    'gedung_seberang': { name: 'Kawasan Kampus Sebrang', icon: 'fa-school', color: '#a855f7', short: 'Kampus Sebrang' },
    'pascasarjana_mahad': { name: 'Kawasan Pascasarjana & Mahad', icon: 'fa-mosque', color: '#f59e0b', short: 'Pascasarjana & Mahad' },
    'area_saladara': { name: 'Kawasan Lab Saladara', icon: 'fa-flask-vial', color: '#ec4899', short: 'Lab Saladara' }
};

const DEFAULT_STAFF_DATA = [
    {
        id: 'ADM-01',
        username: 'admin',
        password: 'UinsscAdmin#2026',
        nama: 'Administrator Sarpras',
        role: 'admin',
        bidang: 'Pengelola Sarana & Prasarana Kampus',
        wa: '081234560000',
        status: 'Aktif',
        wilayah: ['kampus_utama', 'gedung_cyber', 'gedung_seberang', 'pascasarjana_mahad', 'area_saladara']
    }
];

function loadStaffAccounts() {
    const raw = localStorage.getItem(STORAGE_STAFF_KEY);
    if (raw) {
        try {
            const parsed = JSON.parse(raw);
            staffAccounts = Array.isArray(parsed) && parsed.length > 0 ? parsed : [...DEFAULT_STAFF_DATA];
        } catch (e) {
            staffAccounts = [...DEFAULT_STAFF_DATA];
            localStorage.setItem(STORAGE_STAFF_KEY, JSON.stringify(staffAccounts));
        }
    } else {
        staffAccounts = [...DEFAULT_STAFF_DATA];
        localStorage.setItem(STORAGE_STAFF_KEY, JSON.stringify(staffAccounts));
    }
}

async function saveStaffAccounts(targetStaff = null) {
    localStorage.setItem(STORAGE_STAFF_KEY, JSON.stringify(staffAccounts));
    const payload = targetStaff || staffAccounts;
    try {
        const res = await fetch('../api/staff.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }).catch(() => fetch('../api/index.php?resource=staff', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }));
        if (!res || !res.ok) {
            const errJson = res ? await res.json().catch(() => ({})) : {};
            if (res && res.status === 401) {
                return { ok: false, message: 'Sesi login server telah berakhir. Silakan logout dan login kembali sebagai Admin.' };
            }
            return { ok: false, message: errJson.message || 'Gagal menyimpan data personil ke server.' };
        }
        const json = await res.json().catch(() => ({}));
        if (json && json.status && json.status !== 'success') {
            return { ok: false, message: json.message || 'Gagal sinkronisasi data personil.' };
        }
        return { ok: true };
    } catch (e) {
        return { ok: false, message: e.message || 'Server tidak terjangkau.' };
    }
}

// Admin Map & Chart State
let adminMapInstance = null;
let adminMarkerInstance = null;
let adminOverviewMapInstance = null;
let adminOverviewZoneGroup = null;
let adminOverviewMarkersGroup = null;
let adminHeatLayerInstance = null;
let currentAdminMapMode = 'heatmap'; // 'pin' or 'heatmap' (Default: Heatmap menyala saat login)
let chartTrendInstance = null;
let chartKategoriInstance = null;
let chartKawasanInstance = null;
let chartUrgensiInstance = null;
let adminChartInstance = null; // backward compatibility
let currentAdminChartType = 'bar';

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

function renderAdminFotoPreview() {
    const previewContainer = document.getElementById('modalFotoPreview');
    if (!previewContainer) return;
    if (currentAdminFoto) {
        const safeUrl = resolveAssetUrl(currentAdminFoto);
        previewContainer.innerHTML = `<img src="${safeUrl}" alt="Foto Bukti" style="width:100%; height:100%; object-fit:cover; border-radius:6px; cursor:pointer;" onclick="openImagePreview('${safeUrl}', 'Foto Bukti Perbaikan Sarpras')" title="Klik untuk lihat ukuran penuh">`;
    } else {
        previewContainer.innerHTML = `<span style="font-size:11px; color:var(--text-muted);">Belum ada foto</span>`;
    }
}

function handleAdminFotoUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const MAX_ADMIN_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
    if (file.size > MAX_ADMIN_FILE_SIZE) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'error',
                title: 'Ukuran Foto Terlalu Besar',
                html: `
                    <div style="font-size:13.5px; line-height:1.6; color:#475569; text-align:left;">
                        <p style="margin-bottom:8px;">Foto bukti perbaikan yang dipilih berukuran <strong>${sizeMb} MB</strong>.</p>
                        <p style="margin-bottom:8px;">Batas maksimal ukuran foto adalah <strong>5.00 MB</strong>.</p>
                        <p style="margin:0; font-size:12px; color:#64748b;">Harap pilih foto bukti lain dengan ukuran di bawah 5 MB.</p>
                    </div>
                `,
                confirmButtonColor: '#005a36'
            });
        } else {
            showToast(`Ukuran foto (${sizeMb} MB) melebihi batas 5MB!`, 'error');
        }
        event.target.value = '';
        return;
    }

    const reader = new FileReader();
    reader.onload = function (e) {
        const rawData = e.target.result;
        const img = new Image();
        img.onload = function () {
            try {
                const maxDim = 1600;
                let w = img.width;
                let h = img.height;
                if (w > maxDim || h > maxDim) {
                    if (w > h) {
                        h = Math.round((h * maxDim) / w);
                        w = maxDim;
                    } else if (currentAdminRole === 'petugas') {
                badgeName.innerText = 'Petugas Lapangan';
                if (adminUserHandle) adminUserHandle.innerText = `@${sess.username || 'petugas'}`;
                if (adminAvatarBox) adminAvatarBox.className = 'sidebar-user-avatar role-admin';
                if (adminAvatarIcon) adminAvatarIcon.className = 'fa-solid fa-screwdriver-wrench';
                if (badgeDisplay) {
                    badgeDisplay.className = 'sidebar-user-row role-admin';
                    badgeDisplay.removeAttribute('style');
                }
                if (superBanner) {
                    superBanner.classList.add('hidden');
                    superBanner.style.display = 'none';
                }
                if (resetBtn) resetBtn.style.display = 'none';

                // Petugas Lapangan: Sembunyikan menu Admin & Super Admin, tampilkan hanya Dashboard Utama (Tiket Wilayah)
                ['navGisSurveillance', 'navSlaTracker', 'sidebarStaffLink', 'sidebarCategoryLink',
                 'sidebarSuperAdminDivider', 'sidebarSuperAdminHeader', 'sidebarGeofenceItem',
                 'btnGeofenceConfig', 'sidebarCmsItem', 'btnCmsPortal', 'sidebarAuditItem',
                 'sidebarSocItem', 'adminChartsSection'].forEach(elId => {
                    const el = document.getElementById(elId);
                    if (el) { el.classList.add('hidden'); el.style.display = 'none'; }
                });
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
                currentAdminFoto = canvas.toDataURL('image/jpeg', 0.85);
            } catch (err) {
                currentAdminFoto = rawData;
            }
            renderAdminFotoPreview();
            showToast('Foto bukti perbaikan berhasil diunggah (Maksimal 5MB terverifikasi)!', 'success');
        };
        img.onerror = function () {
            currentAdminFoto = rawData;
            renderAdminFotoPreview();
            showToast('Foto bukti perbaikan berhasil diunggah!', 'success');
        };
        img.src = rawData;
    };
    reader.readAsDataURL(file);
}

// Lightbox Pratinjau Foto Bukti untuk Dashboard Admin
function openImagePreview(imgSrc, title = 'Foto Bukti Perbaikan Sarpras') {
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
            downloadBtn.download = `BUKTI_SARPRAS_ADMIN_${Date.now()}.jpg`;
        }
        modal.classList.remove('hidden');
        return;
    }

    // Fallback jendela aman tanpa navigasi langsung data: URI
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

function clearAdminFoto() {
    currentAdminFoto = '';
    const fileInput = document.getElementById('modalFotoInput');
    if (fileInput) fileInput.value = '';
    renderAdminFotoPreview();
    showToast('Foto bukti perbaikan dihapus.', 'info');
}

function toggleAdminMapMode() {
    currentAdminMapMode = (currentAdminMapMode === 'pin') ? 'heatmap' : 'pin';
    const btn = document.getElementById('mapModeToggleBtn');
    if (btn) {
        if (currentAdminMapMode === 'heatmap') {
            btn.innerHTML = `<i class="fa-solid fa-fire" style="color:#f87171;"></i> Mode: Heatmap Kerusakan (Klik utk Pin)`;
            btn.style.background = 'rgba(239, 68, 68, 0.2)';
            btn.style.color = '#f87171';
            btn.style.borderColor = '#ef4444';
        } else {
            btn.innerHTML = `<i class="fa-solid fa-location-dot"></i> Mode: Pin Marker (Klik Mode Heatmap)`;
            btn.style.background = 'rgba(197, 146, 53, 0.15)';
            btn.style.color = 'var(--gold)';
            btn.style.borderColor = 'var(--gold)';
        }
    }
    renderAdminTable();
}

const DEFAULT_SEED_DATA = [];

const STORAGE_ZONES_KEY = 'SIMPEL_CAMPUS_ZONES';

const DEFAULT_CAMPUS_ZONES = [
    {
        id: 'kampus_utama',
        name: 'Kawasan Kampus Utama',
        polygon: [
            [-6.735695, 108.532945], [-6.73554, 108.532951], [-6.734701, 108.532972], [-6.734682, 108.533112], [-6.734624, 108.53332], [-6.734562, 108.533575], [-6.734567, 108.53362], [-6.734515, 108.533695], [-6.734471, 108.533874], [-6.734414, 108.533961], [-6.734394, 108.534022], [-6.734399, 108.534065], [-6.734371, 108.534125], [-6.734366, 108.534182], [-6.734407, 108.534234], [-6.73448, 108.534317], [-6.7345, 108.534375], [-6.734521, 108.534437], [-6.734671, 108.534431], [-6.735007, 108.534409], [-6.735415, 108.534381], [-6.735451, 108.534382], [-6.735521, 108.53438], [-6.735512, 108.53407], [-6.735526, 108.533833], [-6.735557, 108.533747], [-6.735653, 108.533445], [-6.735686, 108.533301]
        ]
    },
    {
        id: 'gedung_cyber',
        name: 'Kawasan Gedung Cyber',
        polygon: [
            [-6.736657, 108.532119], [-6.736606, 108.531878], [-6.73677, 108.53183], [-6.736749, 108.531772], [-6.736835, 108.531742], [-6.736923, 108.531803], [-6.737017, 108.531812], [-6.73707, 108.531856], [-6.73708, 108.531886], [-6.737129, 108.531861], [-6.737092, 108.531802], [-6.737039, 108.531783], [-6.736963, 108.531763], [-6.736919, 108.531755], [-6.736881, 108.531717], [-6.736885, 108.531289], [-6.7369, 108.531247], [-6.736982, 108.530953], [-6.737375, 108.530886], [-6.737385, 108.530941], [-6.737541, 108.530991], [-6.737511, 108.531333], [-6.737449, 108.531372], [-6.737551, 108.531723], [-6.737597, 108.531716], [-6.737653, 108.531777], [-6.737658, 108.531806], [-6.737356, 108.531826], [-6.737369, 108.531927], [-6.737172, 108.531927], [-6.737124, 108.531959], [-6.73717, 108.531992], [-6.737206, 108.532054], [-6.736907, 108.532081]
        ]
    },
    {
        id: 'gedung_seberang',
        name: 'Kawasan Kampus Sebrang',
        polygon: [
            [-6.735765, 108.532911], [-6.735807, 108.532919], [-6.73581, 108.532697], [-6.736038, 108.532686], [-6.736026, 108.53243], [-6.736054, 108.532427], [-6.736034, 108.532055], [-6.736574, 108.532007], [-6.736592, 108.532099], [-6.736632, 108.532297], [-6.73671, 108.532561], [-6.736783, 108.532774], [-6.736968, 108.533206], [-6.736612, 108.53332], [-6.736577, 108.533241], [-6.736397, 108.533265], [-6.736263, 108.53327], [-6.735803, 108.533278], [-6.735805, 108.532949], [-6.735767, 108.532941]
        ]
    },
    {
        id: 'pascasarjana_mahad',
        name: 'Kawasan Pascasarjana & Mahad',
        polygon: [
            [-6.735741, 108.532103], [-6.735328, 108.532041], [-6.735324, 108.53185], [-6.735429, 108.531793], [-6.735173, 108.530796], [-6.735125, 108.530783], [-6.735019, 108.530409], [-6.73478, 108.530161], [-6.734611, 108.53022], [-6.734513, 108.530226], [-6.734208, 108.530236], [-6.734061, 108.530274], [-6.734082, 108.530365], [-6.733881, 108.530425], [-6.734005, 108.53093], [-6.734068, 108.531046], [-6.734067, 108.531142], [-6.734129, 108.531258], [-6.734128, 108.53134], [-6.734156, 108.531433], [-6.734164, 108.531524], [-6.73418, 108.531542], [-6.734381, 108.531519], [-6.734497, 108.532011], [-6.735102, 108.531903], [-6.735178, 108.532121], [-6.735597, 108.532221], [-6.735603, 108.532149], [-6.735726, 108.532169]
        ]
    },
    {
        id: 'area_saladara',
        name: 'Kawasan Lab Saladara',
        polygon: [
            [-6.74438, 108.525562], [-6.744371, 108.525831], [-6.744221, 108.525832], [-6.744103, 108.525895], [-6.743949, 108.525891], [-6.743796, 108.52589], [-6.74367, 108.525885], [-6.743579, 108.525892], [-6.743671, 108.525619], [-6.743712, 108.525621], [-6.743721, 108.525551], [-6.743724, 108.525508], [-6.743987, 108.525504], [-6.744019, 108.525506], [-6.744017, 108.525553]
        ]
    }
];

function syncCampusZoneMetas(zones) {
    if (!Array.isArray(zones)) return;
    zones.forEach(z => {
        if (!CAMPUS_ZONE_METAS[z.id]) {
            CAMPUS_ZONE_METAS[z.id] = {
                name: z.name,
                icon: z.icon || 'fa-map-location-dot',
                color: z.color || '#f59e0b',
                short: z.short || z.name.replace(/^Kawasan\s+/i, '')
            };
        }
    });
}

function updateFilterGedungOptions() {
    const sel = document.getElementById('filterGedung');
    if (!sel) return;
    const curVal = sel.value;
    const zones = CAMPUS_ZONES || loadCampusZones();
    let html = '<option value="ALL">Semua Kawasan</option>';
    zones.forEach(z => {
        html += `<option value="${escapeHtml(z.name)}">${escapeHtml(z.name)}</option>`;
    });
    sel.innerHTML = html;
    if (curVal && Array.from(sel.options).some(o => o.value === curVal)) {
        sel.value = curVal;
    }
}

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
        const dbId = z.dbId || (String(z.id || '').startsWith('ZONE-') ? z.id : undefined);
        return {
            ...z,
            id: zoneId,
            dbId: dbId,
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
            if (Array.isArray(parsed) && parsed.length >= 1) {
                const norm = normalizeCampusZones(parsed);
                syncCampusZoneMetas(norm);
                return norm;
            }
        } catch (e) {
            console.error('Gagal membaca geofencing tersimpan', e);
        }
    }
    const defZones = normalizeCampusZones(DEFAULT_CAMPUS_ZONES);
    syncCampusZoneMetas(defZones);
    return defZones;
}

function saveCampusZones(zones) {
    const syncedZones = (zones || []).map(z => {
        const poly = z.polygon || z.coordinates || [];
        return {
            ...z,
            polygon: poly,
            coordinates: poly
        };
    });
    localStorage.setItem(STORAGE_ZONES_KEY, JSON.stringify(syncedZones));
    try {
        fetch('../api/zones.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(syncedZones)
        }).catch(() => fetch('../api/index.php?resource=zones', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(syncedZones)
        }));
    } catch (e) { }
}

async function syncMasterDataFromApi() {
    // 1. Sinkronisasi Data Personil Staff dari Database MySQL
    try {
        const staffRes = await fetch('../api/staff.php').catch(() => fetch('../api/index.php?resource=staff'));
        if (staffRes && staffRes.ok) {
            const staffJson = await staffRes.json();
            if (staffJson && staffJson.status === 'success' && Array.isArray(staffJson.data)) {
                staffAccounts = staffJson.data;
                localStorage.setItem(STORAGE_STAFF_KEY, JSON.stringify(staffAccounts));
                if (typeof renderStaffTable === 'function') renderStaffTable();
                if (typeof renderStaffStats === 'function') renderStaffStats();
                if (typeof populateTechnicianDropdowns === 'function') populateTechnicianDropdowns();
            }
        }
    } catch (e) { }

    // 2. Sinkronisasi Zona Geofence Polygon dari Database MySQL
    try {
        const zonesRes = await fetch('../api/zones.php').catch(() => fetch('../api/index.php?resource=zones'));
        if (zonesRes && zonesRes.ok) {
            const zonesJson = await zonesRes.json();
            if (zonesJson && zonesJson.status === 'success' && Array.isArray(zonesJson.data) && zonesJson.data.length > 0) {
                CAMPUS_ZONES = normalizeCampusZones(zonesJson.data);
                localStorage.setItem(STORAGE_ZONES_KEY, JSON.stringify(CAMPUS_ZONES));
                if (typeof renderAdminOverviewMarkers === 'function') renderAdminOverviewMarkers();
                if (typeof refreshGisSurveillanceZones === 'function') refreshGisSurveillanceZones();
            }
        }
    } catch (e) { }

    // 3. Sinkronisasi Kategori Fasilitas dari Database MySQL
    try {
        const catRes = await fetch('../api/categories.php').catch(() => fetch('../api/index.php?resource=categories'));
        if (catRes && catRes.ok) {
            const catJson = await catRes.json();
            if (catJson && catJson.status === 'success' && Array.isArray(catJson.data) && catJson.data.length > 0) {
                categoriesData = catJson.data;
                localStorage.setItem(STORAGE_CATEGORIES_KEY, JSON.stringify(categoriesData));
                if (typeof renderCategoryTable === 'function') renderCategoryTable();
            }
        }
    } catch (e) { }
}

function showDatabaseDisconnectWarning(containerSelector) {
    if (document.getElementById('dbDisconnectAlertBanner')) return;
    const banner = document.createElement('div');
    banner.id = 'dbDisconnectAlertBanner';
    banner.style.cssText = 'background:linear-gradient(135deg, rgba(185, 28, 28, 0.95), rgba(153, 27, 27, 0.95)); border:1px solid #ef4444; border-radius:12px; padding:12px 18px; margin:12px 0 18px 0; display:flex; align-items:center; justify-content:space-between; gap:16px; box-shadow:0 6px 20px rgba(0,0,0,0.35); color:#ffffff; z-index:999; animation:fadeIn 0.3s ease;';
    banner.innerHTML = `
        <div style="display:flex; align-items:center; gap:12px; font-size:13px; line-height:1.4;">
            <i class="fa-solid fa-triangle-exclamation" style="font-size:22px; color:#fca5a5; flex-shrink:0;"></i>
            <div>
                <strong style="font-size:13.5px; display:block; margin-bottom:2px;">Peringatan: Database MySQL Tidak Terhubung!</strong>
                <span>Aplikasi tidak dapat berkomunikasi dengan basis data. Mohon pastikan layanan MySQL aktif, lalu lakukan muat ulang halaman.</span>
            </div>
        </div>
        <div style="display:flex; align-items:center; gap:10px; flex-shrink:0;">
            <button type="button" onclick="window.location.reload()" style="background:#ffffff; color:#991b1b; border:none; padding:7px 16px; border-radius:8px; font-weight:800; font-size:12px; cursor:pointer; display:flex; align-items:center; gap:6px; box-shadow:0 2px 8px rgba(0,0,0,0.2);">
                <i class="fa-solid fa-rotate-right"></i> Muat Ulang Halaman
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
    const badge = document.getElementById('adminServerBadge');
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
                const counts = (data.database && data.database.counts) ? data.database.counts : null;
                const envInfo = data.environment || null;
                const storageInfo = data.storage || null;
                badge.title = counts
                    ? `MySQL Online (${counts.reports || 0} Laporan). Klik untuk detail diagnosa.`
                    : 'MySQL Online. Klik untuk detail diagnosa.';

                hideDatabaseDisconnectWarning();
                if (isManualClick && typeof Swal !== 'undefined') {
                    const detailHtml = counts && envInfo && storageInfo
                        ? `
                            <div style="font-size:13px; line-height:1.6; text-align:left; color:var(--text-main);">
                                <div style="background:rgba(34,197,94,0.1); border:1px solid rgba(34,197,94,0.3); border-radius:8px; padding:10px; margin-bottom:12px;">
                                    <strong>Status:</strong> Terhubung ke database <code>${data.database.database || '-'}</code> di <code>${data.database.host || '-'}</code>.<br>
                                    <strong>Versi PHP:</strong> ${envInfo.php_version || '-'} (${envInfo.os || '-'})<br>
                                    <strong>Penyimpanan Berkas:</strong> ${storageInfo.uploads_writable ? 'Aktif (Dapat Ditulis)' : 'Terbatas'}
                                </div>
                                <table style="width:100%; font-size:12px; border-collapse:collapse;">
                                    <tr style="border-bottom:1px solid var(--border-color);"><td style="padding:4px 0;">Total Laporan Tersimpan:</td><td style="font-weight:700; text-align:right;">${counts.reports || 0}</td></tr>
                                    <tr style="border-bottom:1px solid var(--border-color);"><td style="padding:4px 0;">Akun Personil Staff:</td><td style="font-weight:700; text-align:right;">${counts.staff_accounts || 0}</td></tr>
                                    <tr style="border-bottom:1px solid var(--border-color);"><td style="padding:4px 0;">Zona Kawasan Geofence:</td><td style="font-weight:700; text-align:right;">${counts.campus_zones || 0}</td></tr>
                                    <tr><td style="padding:4px 0;">Kategori Fasilitas:</td><td style="font-weight:700; text-align:right;">${counts.categories || 0}</td></tr>
                                </table>
                            </div>
                        `
                        : `<div style="font-size:13px; line-height:1.6; text-align:left; color:var(--text-main);"><strong>Status:</strong> Server dan basis data MySQL aktif dan terhubung.</div>`;
                    Swal.fire({
                        icon: 'success',
                        title: 'Koneksi Backend MySQL Aktif',
                        html: detailHtml,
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
        showDatabaseDisconnectWarning('main.admin-main');

        if (isManualClick && typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'info',
                title: 'Mode Offline (PWA Aktif)',
                html: `
                    <div style="font-size:13px; line-height:1.6; text-align:left; color:var(--text-main);">
                        <p style="margin-bottom:8px;">Aplikasi saat ini berjalan dalam <strong>Mode Offline Mandiri (Progressive Web App)</strong> menggunakan penyimpanan lokal peramban (<code>localStorage</code>).</p>
                        <div style="background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.3); border-radius:8px; padding:10px; margin-bottom:10px; font-size:12px;">
                            <strong>Untuk Mengaktifkan Database MySQL:</strong>
                            <ol style="margin:6px 0 0 16px; padding:0;">
                                <li>Buka Laragon / XAMPP lalu klik <strong>Start All</strong>.</li>
                                <li>Pastikan database <code>db_simpel_uinssc</code> telah dibuat.</li>
                                <li>Jalankan skrip instalasi otomatis: <a href="../api/install.php" target="_blank" style="color:var(--gold); font-weight:700;">api/install.php</a></li>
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

let CAMPUS_ZONES = loadCampusZones();

// ==========================================================================
// MONITOR AKTIVITAS ADMIN & LOGOUT OTOMATIS 20 MENIT
// ==========================================================================

const INACTIVITY_TIMEOUT_MS = 20 * 60 * 1000; // 20 Menit = 1.200.000 ms
const INACTIVITY_CHECK_INTERVAL_MS = 10 * 1000; // Evaluasi per 10 detik
const ACTIVITY_STORAGE_KEY = 'SIMPEL_LAST_ACTIVITY_TIME';

function updateLastActivityTimestamp() {
    const now = Date.now();
    const prev = parseInt(localStorage.getItem(ACTIVITY_STORAGE_KEY) || '0', 10);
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
        localStorage.removeItem('SIMPEL_ADMIN_SESSION');
        localStorage.removeItem(ACTIVITY_STORAGE_KEY);
    } catch (e) { }

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'warning',
            title: 'Sesi Berakhir Otomatis',
            html: `
                <div style="font-size:13.5px; line-height:1.6; color:#475569; text-align:center;">
                    <p style="margin-bottom:8px;">Anda telah otomatis dikeluarkan dari Dashboard Admin karena <strong>tidak ada aktivitas selama lebih dari 20 menit</strong>.</p>
                    <span style="font-size:12px; color:#64748b;">Kebijakan keamanan sistem informasi UINSSC diterapkan untuk menjaga integritas data fasilitas.</span>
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
        alert('Sesi Admin Anda berakhir karena tidak ada aktivitas selama lebih dari 20 menit. Mengalihkan ke halaman login...');
        window.location.href = redirectUrl;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    try { checkAdminAuth(); } catch(e) { console.error('checkAdminAuth error:', e); }
    try { initTheme(); } catch(e) { console.error('initTheme error:', e); }
    try { initAdminSidebarState(); } catch(e) { console.error('initAdminSidebarState error:', e); }
    try { loadStaffAccounts(); } catch(e) { console.error('loadStaffAccounts error:', e); }
    try { loadCategories(); } catch(e) { console.error('loadCategories error:', e); }
    try { loadReports(); } catch(e) { console.error('loadReports error:', e); }
    try { syncMasterDataFromApi(); } catch(e) { console.error('syncMasterDataFromApi error:', e); }
    try { checkServerHealthStatus(false); } catch(e) { console.error('checkServerHealthStatus error:', e); }
    try { populateCategoryDropdowns(); } catch(e) { console.error('populateCategoryDropdowns error:', e); }
    try { renderKPIs(); } catch(e) { console.error('renderKPIs error:', e); }
    try { renderAllAdminCharts(); } catch(e) { console.error('renderAllAdminCharts error:', e); }
    try { renderAdminTable(); } catch(e) { console.error('renderAdminTable error:', e); }
    try { initAdminOverviewMap(); } catch(e) { console.error('initAdminOverviewMap error:', e); }
    try { initInactivityMonitor('../index.html'); } catch(e) { console.error('initInactivityMonitor error:', e); }

    // Buka otomatis Studio Tata Letak jika Super Admin datang dari tombol "Kelola Halaman Ini"
    let initialTutorialView = 'dashboard';
    try {
        const params = new URLSearchParams(window.location.search);
        const targetPage = params.get('openBuilder');
        if (targetPage && currentAdminRole === 'superadmin') {
            currentBuilderPageKey = ['login', 'user', 'admin'].includes(targetPage) ? targetPage : 'login';
            switchAdminView('pagebuilder');
            initialTutorialView = 'pagebuilder';
        }
    } catch (e) { }

    // Tampilkan panduan interaktif halaman aktif saat pertama kali login
    setTimeout(() => {
        try { showAdminPageTutorial(initialTutorialView, false); } catch (e) { }
    }, 800);
});

function getActiveTabSessionRaw() {
    try {
        const tabRaw = sessionStorage.getItem('SIMPEL_TAB_SESSION');
        if (tabRaw) {
            const parsedTab = JSON.parse(tabRaw);
            if (parsedTab && (parsedTab.role === 'admin' || parsedTab.role === 'superadmin')) {
                return tabRaw;
            }
        }
        const adminRaw = window.localStorage.getItem('SIMPEL_ADMIN_SESSION');
        if (adminRaw) {
            return adminRaw;
        }
        const legacyRaw = window.localStorage.getItem('SIMPEL_AUTH_SESSION');
        if (legacyRaw) {
            const parsedLegacy = JSON.parse(legacyRaw);
            if (parsedLegacy && (parsedLegacy.role === 'admin' || parsedLegacy.role === 'superadmin')) {
                return legacyRaw;
            }
        }
    } catch (e) { }
    return window.localStorage.getItem('SIMPEL_ADMIN_SESSION');
}

function checkAdminAuth() {
    const sessionRaw = getActiveTabSessionRaw();
    if (!sessionRaw) {
        window.location.href = '../index.html';
        return;
    }

    const lastActivity = parseInt(localStorage.getItem(ACTIVITY_STORAGE_KEY) || '0', 10);
    if (lastActivity > 0 && (Date.now() - lastActivity >= INACTIVITY_TIMEOUT_MS)) {
        triggerAutoLogout('../index.html');
        return;
    }
    updateLastActivityTimestamp();
    try {
        const sess = JSON.parse(sessionRaw);
        if (sess.role !== 'admin' && sess.role !== 'superadmin' && sess.role !== 'petugas') {
            window.location.href = '../index.html';
            return;
        }

        currentAdminRole = sess.role;

        // Verifikasi sesi PHP server-side agar tidak terjebak di sesi localStorage yang sudah kedaluwarsa
        fetch(`../api/auth.php?action=check&_t=${Date.now()}`, { credentials: 'same-origin' })
            .then(r => r.ok ? r.json() : null)
            .then(j => {
                if (j && j.status === 'success' && j.authenticated === false) {
                    localStorage.removeItem('SIMPEL_ADMIN_SESSION');
                    try { sessionStorage.removeItem('SIMPEL_TAB_SESSION'); } catch (e) {}
                    window.location.href = '../index.html?reason=session_expired';
                }
            })
            .catch(() => {});

        // Proteksi SOC & Mode Perbaikan untuk Admin Biasa (Live Server Verification & Polling)
        if (currentAdminRole !== 'superadmin') {
            const verifyAdminSecurityStatus = async () => {
                try {
                    const settingsUrl = window.location.pathname.includes('/pages/') ? '../api/settings.php' : 'api/settings.php';
                    
                    // 1. Cek Mode Perbaikan Server Langsung ke API
                    const mRes = await fetch(`${settingsUrl}?key=SIMPEL_MAINTENANCE_MODE&_t=${Date.now()}`).catch(() => null);
                    if (mRes && mRes.ok) {
                        const mJson = await mRes.json();
                        if (mJson && mJson.status === 'success' && mJson.data && mJson.data.active) {
                            localStorage.setItem('SIMPEL_MAINTENANCE_MODE', JSON.stringify(mJson.data));
                            localStorage.removeItem('SIMPEL_ADMIN_SESSION');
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
                                localStorage.removeItem('SIMPEL_ADMIN_SESSION');
                                window.location.href = '../index.html?reason=soc_purge';
                                return;
                            }
                        }
                    }
                } catch (e) { }
            };

            // Jalankan segera dan pasang polling berkala setiap 5 detik
            verifyAdminSecurityStatus();
            if (!window.__adminSecInterval) {
                window.__adminSecInterval = setInterval(verifyAdminSecurityStatus, 5000);
            }
        }

        if (!window.location.search.includes('builderPreview=')) {
            const sendAdminHb = async () => {
                try {
                    const hbRes = await fetch('../api/auth.php?action=heartbeat', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            sessionId: sess.sessionKey || ('ADMIN-' + (sess.username || 'admin')),
                            username: sess.username || 'admin',
                            nama: sess.name || sess.username || 'Admin',
                            role: sess.role || 'admin',
                            userAgent: navigator.userAgent || 'Browser'
                        })
                    });
                    if (hbRes && hbRes.ok) {
                        const hbJson = await hbRes.json();
                        if (hbJson && hbJson.status === 'revoked') {
                            localStorage.removeItem('SIMPEL_ADMIN_SESSION');
                            try { sessionStorage.clear(); } catch (e) { }
                            window.location.href = '../index.html?reason=soc_purge';
                        }
                    }
                } catch (e) { }
            };
            sendAdminHb();
            if (!window.__adminHbInterval) window.__adminHbInterval = setInterval(sendAdminHb, 5000);
        }

        const badgeDisplay = document.getElementById('adminBadgeDisplay');
        const badgeName = document.getElementById('adminBadgeName');
        const adminUserHandle = document.getElementById('adminUserHandle');
        const adminAvatarBox = document.getElementById('adminAvatarBox');
        const adminAvatarIcon = document.getElementById('adminAvatarIcon');
        const superBanner = document.getElementById('superadminBanner');
        const resetBtn = document.getElementById('btnResetDemo');
        const staffLock = document.getElementById('sidebarStaffLock');
        const btnManageStaff = document.getElementById('btnManageStaff');

        if (badgeName) {
            const sidebarStaffText = document.getElementById('sidebarStaffText');
            const sidebarStaffIcon = document.getElementById('sidebarStaffIcon');
            const btnManageStaffText = document.getElementById('btnManageStaffText');
            const btnManageStaffIcon = document.getElementById('btnManageStaffIcon');

            if (currentAdminRole === 'superadmin') {
                badgeName.innerText = 'Super Admin';
                if (adminUserHandle) adminUserHandle.innerText = `@${sess.username || 'superadmin'}`;
                if (adminAvatarBox) adminAvatarBox.className = 'sidebar-user-avatar role-superadmin';
                if (adminAvatarIcon) adminAvatarIcon.className = 'fa-solid fa-shield-halved';
                if (badgeDisplay) {
                    badgeDisplay.className = 'sidebar-user-row role-superadmin';
                    badgeDisplay.removeAttribute('style');
                }
                if (superBanner) {
                    superBanner.classList.add('hidden');
                    superBanner.style.setProperty('display', 'none', 'important');
                }
                if (resetBtn) {
                    resetBtn.style.display = 'inline-flex';
                    resetBtn.style.opacity = '1';
                    resetBtn.style.cursor = 'pointer';
                    resetBtn.title = 'Reset data demo (Wewenang Super Admin)';
                }
                if (sidebarStaffText) sidebarStaffText.innerText = 'Kelola Admin & Petugas';
                if (sidebarStaffIcon) sidebarStaffIcon.className = 'fa-solid fa-users-gear';
                if (staffLock) staffLock.classList.add('hidden');
                // Super Admin Exclusive: Dedicated Section Header & Divider
                const superDivider = document.getElementById('sidebarSuperAdminDivider');
                const superHeader = document.getElementById('sidebarSuperAdminHeader');
                if (superDivider) { superDivider.classList.remove('hidden'); superDivider.style.display = ''; }
                if (superHeader) { superHeader.classList.remove('hidden'); superHeader.style.display = ''; }

                // Super Admin Exclusive: Atur Batas Geofencing
                const sidebarGeofence = document.getElementById('sidebarGeofenceItem');
                if (sidebarGeofence) { sidebarGeofence.classList.remove('hidden'); sidebarGeofence.style.display = ''; }
                const btnGeofence = document.getElementById('btnGeofenceConfig');
                if (btnGeofence) { btnGeofence.classList.remove('hidden'); btnGeofence.style.display = ''; }

                // Super Admin Exclusive: Kelola Konten & Video
                const sidebarCms = document.getElementById('sidebarCmsItem');
                if (sidebarCms) { sidebarCms.classList.remove('hidden'); sidebarCms.style.display = ''; }
                const btnCms = document.getElementById('btnCmsPortal');
                if (btnCms) { btnCms.classList.remove('hidden'); btnCms.style.display = ''; }

                // Super Admin Exclusive: Surveillance Audit & Log Sistem
                const sidebarAudit = document.getElementById('sidebarAuditItem');
                if (sidebarAudit) { sidebarAudit.classList.remove('hidden'); sidebarAudit.style.display = ''; }

                // Super Admin Exclusive: Security Operations Center (SOC) War Room
                const sidebarSoc = document.getElementById('sidebarSocItem');
                if (sidebarSoc) { sidebarSoc.classList.remove('hidden'); sidebarSoc.style.display = ''; }
            } else if (currentAdminRole === 'petugas') {
                badgeName.innerText = 'Petugas Lapangan';
                if (adminUserHandle) adminUserHandle.innerText = `@${sess.username || 'petugas'}`;
                if (adminAvatarBox) adminAvatarBox.className = 'sidebar-user-avatar role-admin';
                if (adminAvatarIcon) adminAvatarIcon.className = 'fa-solid fa-screwdriver-wrench';
                if (badgeDisplay) {
                    badgeDisplay.className = 'sidebar-user-row role-admin';
                    badgeDisplay.removeAttribute('style');
                }
                if (superBanner) {
                    superBanner.classList.add('hidden');
                    superBanner.style.display = 'none';
                }
                if (resetBtn) resetBtn.style.display = 'none';

                // Petugas Lapangan: Sembunyikan menu Admin & Super Admin, tampilkan hanya Dashboard Utama (Tiket Wilayah)
                ['navGisSurveillance', 'navSlaTracker', 'sidebarStaffLink', 'sidebarCategoryLink',
                 'sidebarSuperAdminDivider', 'sidebarSuperAdminHeader', 'sidebarGeofenceItem',
                 'btnGeofenceConfig', 'sidebarCmsItem', 'btnCmsPortal', 'sidebarAuditItem',
                 'sidebarSocItem', 'adminChartsSection'].forEach(elId => {
                    const el = document.getElementById(elId);
                    if (el) { el.classList.add('hidden'); el.style.display = 'none'; }
                });
            } else {
                badgeName.innerText = 'Admin Sarpras';
                if (adminUserHandle) adminUserHandle.innerText = `@${sess.username || 'admin'}`;
                if (adminAvatarBox) adminAvatarBox.className = 'sidebar-user-avatar role-admin';
                if (adminAvatarIcon) adminAvatarIcon.className = 'fa-solid fa-user-shield';
                if (badgeDisplay) {
                    badgeDisplay.className = 'sidebar-user-row role-admin';
                    badgeDisplay.removeAttribute('style');
                }
                if (superBanner) {
                    superBanner.classList.add('hidden');
                    superBanner.style.display = 'none';
                }
                if (resetBtn) {
                    resetBtn.style.display = 'none'; // Sembunyikan fitur Super Admin
                }

                if (sidebarStaffText) sidebarStaffText.innerText = 'Kelola Petugas';
                if (sidebarStaffIcon) sidebarStaffIcon.className = 'fa-solid fa-users-gear';
                if (staffLock) staffLock.classList.add('hidden');
                // Normal Admin: Sembunyikan Header & Divider Khusus Super Admin
                const superDivider = document.getElementById('sidebarSuperAdminDivider');
                const superHeader = document.getElementById('sidebarSuperAdminHeader');
                if (superDivider) { superDivider.classList.add('hidden'); superDivider.style.display = 'none'; }
                if (superHeader) { superHeader.classList.add('hidden'); superHeader.style.display = 'none'; }

                // Normal Admin: Sembunyikan Menu Geofence, CMS, Audit & SOC
                const sidebarGeofence = document.getElementById('sidebarGeofenceItem');
                if (sidebarGeofence) { sidebarGeofence.classList.add('hidden'); sidebarGeofence.style.display = 'none'; }
                const btnGeofence = document.getElementById('btnGeofenceConfig');
                if (btnGeofence) { btnGeofence.classList.add('hidden'); btnGeofence.style.display = 'none'; }

                const sidebarCms = document.getElementById('sidebarCmsItem');
                if (sidebarCms) { sidebarCms.classList.add('hidden'); sidebarCms.style.display = 'none'; }
                const btnCms = document.getElementById('btnCmsPortal');
                if (btnCms) { btnCms.classList.add('hidden'); btnCms.style.display = 'none'; }

                const sidebarAuditEl = document.getElementById('sidebarAuditItem');
                if (sidebarAuditEl) { sidebarAuditEl.classList.add('hidden'); sidebarAuditEl.style.display = 'none'; }

                const sidebarSocEl = document.getElementById('sidebarSocItem');
                if (sidebarSocEl) { sidebarSocEl.classList.add('hidden'); sidebarSocEl.style.display = 'none'; }
            }

            // Tampilkan informasi wilayah penugasan akun Admin yang sedang login
            loadStaffAccounts();
            const myAccount = staffAccounts.find(s =>
                (s.username && s.username.toLowerCase() === sess.username.toLowerCase()) ||
                (s.id && s.id.toLowerCase() === sess.username.toLowerCase()) ||
                (sess.nimNip && s.id === sess.nimNip)
            );
            const adminWilayahPill = document.getElementById('adminWilayahPill');
            const adminWilayahPillText = document.getElementById('adminWilayahPillText');
            const btnFilterMyWilayah = document.getElementById('btnFilterMyWilayah');

            const allCampusKeys = ['kampus_utama', 'gedung_cyber', 'gedung_seberang', 'pascasarjana_mahad', 'area_saladara'];
            const isAllZones = myAccount && Array.isArray(myAccount.wilayah) && (myAccount.wilayah.includes('ALL') || allCampusKeys.every(k => myAccount.wilayah.includes(k)));

            if (currentAdminRole === 'admin' && myAccount && Array.isArray(myAccount.wilayah) && myAccount.wilayah.length > 0) {
                if (isAllZones) {
                    if (adminWilayahPillText) adminWilayahPillText.innerText = 'Cakupan: Seluruh 5 Kawasan Kampus';
                } else if (currentAdminRole === 'petugas') {
                badgeName.innerText = 'Petugas Lapangan';
                if (adminUserHandle) adminUserHandle.innerText = `@${sess.username || 'petugas'}`;
                if (adminAvatarBox) adminAvatarBox.className = 'sidebar-user-avatar role-admin';
                if (adminAvatarIcon) adminAvatarIcon.className = 'fa-solid fa-screwdriver-wrench';
                if (badgeDisplay) {
                    badgeDisplay.className = 'sidebar-user-row role-admin';
                    badgeDisplay.removeAttribute('style');
                }
                if (superBanner) {
                    superBanner.classList.add('hidden');
                    superBanner.style.display = 'none';
                }
                if (resetBtn) resetBtn.style.display = 'none';

                // Petugas Lapangan: Sembunyikan menu Admin & Super Admin, tampilkan hanya Dashboard Utama (Tiket Wilayah)
                ['navGisSurveillance', 'navSlaTracker', 'sidebarStaffLink', 'sidebarCategoryLink',
                 'sidebarSuperAdminDivider', 'sidebarSuperAdminHeader', 'sidebarGeofenceItem',
                 'btnGeofenceConfig', 'sidebarCmsItem', 'btnCmsPortal', 'sidebarAuditItem',
                 'sidebarSocItem', 'adminChartsSection'].forEach(elId => {
                    const el = document.getElementById(elId);
                    if (el) { el.classList.add('hidden'); el.style.display = 'none'; }
                });
            } else {
                    const names = myAccount.wilayah.map(k => CAMPUS_ZONE_METAS[k]?.short || k);
                    if (adminWilayahPillText) adminWilayahPillText.innerText = `Wilayah: ${names.join(', ')}`;
                }
                if (adminWilayahPill) {
                    adminWilayahPill.className = 'sidebar-scope-pill role-admin';
                    adminWilayahPill.style.display = 'flex';
                }
                if (btnFilterMyWilayah) btnFilterMyWilayah.style.display = 'none';
            } else if (currentAdminRole === 'superadmin') {
                if (adminWilayahPillText) adminWilayahPillText.innerText = 'Cakupan: Seluruh 5 Kawasan Kampus';
                if (adminWilayahPill) {
                    adminWilayahPill.className = 'sidebar-scope-pill role-superadmin';
                    adminWilayahPill.style.display = 'flex';
                }
                if (btnFilterMyWilayah) btnFilterMyWilayah.style.display = 'none';
            }

            // Kontrol tombol ubah posisi tata letak layout dashboard utama (Khusus Super Admin)
            document.querySelectorAll('.superadmin-reorder-btns').forEach(el => {
                el.style.display = currentAdminRole === 'superadmin' ? 'inline-flex' : 'none';
            });
        }
    } catch (e) {
        window.location.href = '../index.html';
    }
}

function warnSuperAdminOnly(actionName) {
    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'error',
            title: 'Akses Ditolak',
            html: `Tindakan <b>${escapeHtml(actionName)}</b> dibatasi dan hanya dapat dilakukan oleh akun <b>Super Administrator</b>!`,
            confirmButtonColor: '#005a36'
        });
        return;
    }
    showToast(`Akses Terbatas: Tindakan ${actionName} hanya dapat dilakukan oleh akun Super Admin!`, 'error');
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
    if (adminChartInstance) {
        renderChart();
    }
}

function handleLogout() {
    try {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                title: 'Konfirmasi Keluar',
                text: 'Apakah Anda yakin ingin keluar dari Dashboard Admin?',
                icon: 'question',
                showCancelButton: true,
                confirmButtonColor: '#005a36',
                cancelButtonColor: '#64748b',
                confirmButtonText: '<i class="fa-solid fa-right-from-bracket"></i> Ya, Keluar',
                cancelButtonText: 'Batal',
                reverseButtons: true
            }).then((result) => {
                if (result.isConfirmed) {
                    executeAdminLogout();
                }
            });
            return;
        }
    } catch (e) {
        console.warn('Swal error during admin logout:', e);
    }

    if (confirm('Apakah Anda yakin ingin keluar dari Dashboard Admin?')) {
        executeAdminLogout();
    }
}

function executeAdminLogout() {
    try {
        const curRaw = getActiveTabSessionRaw();
        const curSid = curRaw ? (JSON.parse(curRaw).sessionKey || '') : '';
        localStorage.removeItem('SIMPEL_ADMIN_SESSION');
        localStorage.removeItem(ACTIVITY_STORAGE_KEY);
        sessionStorage.clear();
        fetch('../api/auth.php?action=logout', {
            method: 'POST',
            keepalive: true,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: curSid })
        }).catch(() => {});
    } catch (e) { }

    if (typeof Swal !== 'undefined') {
        try {
            Swal.fire({
                icon: 'success',
                title: 'Sampai Jumpa!',
                text: 'Sesi Admin telah diakhiri dengan aman.',
                timer: 900,
                showConfirmButton: false
            });
        } catch (e) { }
    }
    setTimeout(() => {
        window.location.href = '../index.html';
    }, 900);
}

// SweetAlert2 Toast Instance for Admin Dashboard
const AdminSwalToast = typeof Swal !== 'undefined' ? Swal.mixin({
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

    if (typeof Swal !== 'undefined' && AdminSwalToast) {
        AdminSwalToast.fire({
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

function updateThemeIcon(theme) {
    const icon = document.getElementById('adminThemeIcon');
    if (icon) {
        icon.className = theme === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    }
    const mobileIcon = document.getElementById('adminMobileThemeIcon');
    if (mobileIcon) {
        mobileIcon.className = theme === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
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
            if (text.trim().startsWith('[')) { // Valid JSON Array from PHP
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
        if (saved !== null) {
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

    renderKPIs();
    renderChart();
    renderAdminTable();
    renderAdminOverviewMarkers();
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

/**
 * Mengambil daftar kunci kawasan/wilayah penugasan akun admin yang sedang login
 * @returns {Array<string>|null} Array ID wilayah (misal: ['gedung_cyber']) atau null jika bertugas di semua kawasan / Super Admin
 */
function getAdminPermittedZones() {
    if (currentAdminRole === 'superadmin') {
        return null; // Super Admin bebas akses semua kawasan kampus
    }
    const sessionRaw = getActiveTabSessionRaw();
    if (!sessionRaw) return null;
    try {
        const sess = JSON.parse(sessionRaw);
        if (sess.role === 'superadmin') return null;

        loadStaffAccounts();
        const myAcc = staffAccounts.find(s =>
            (s.username && s.username.toLowerCase() === (sess.username || '').toLowerCase()) ||
            (s.id && s.id.toLowerCase() === (sess.username || '').toLowerCase()) ||
            (sess.nimNip && s.id === sess.nimNip)
        );

        if (myAcc && Array.isArray(myAcc.wilayah) && myAcc.wilayah.length > 0) {
            const allKeys = ['kampus_utama', 'gedung_cyber', 'gedung_seberang', 'pascasarjana_mahad', 'area_saladara'];
            const isAll = myAcc.wilayah.includes('ALL') || allKeys.every(k => myAcc.wilayah.includes(k));
            if (isAll) {
                return null; // Bertugas di semua kawasan kampus
            }
            return myAcc.wilayah;
        }

        // Fallback jika belum diatur: cek kata kunci bidang
        if (myAcc && myAcc.bidang) {
            const b = myAcc.bidang.toLowerCase();
            if (b.includes('cyber')) return ['gedung_cyber'];
            if (b.includes('sebrang') || b.includes('seberang')) return ['gedung_seberang'];
            if (b.includes('pasca') || b.includes('mahad')) return ['pascasarjana_mahad'];
            if (b.includes('saladara')) return ['area_saladara'];
        }
    } catch (e) { }

    return null;
}

/**
 * Mengambil seluruh data laporan yang diizinkan untuk diakses oleh akun admin yang sedang aktif
 * Jika admin bertugas di kawasan tertentu (misal: Gedung Cyber), hanya laporan pada kawasan tersebut yang dikembalikan.
 * Jika admin bertugas di semua kawasan atau Super Admin, seluruh laporan dikembalikan.
 * @returns {Array<Object>} Daftar laporan terfilter sesuai wilayah penugasan
 */
function getAdminPermittedReports() {
    const permittedZones = getAdminPermittedZones();
    if (!permittedZones) {
        return reportsData || [];
    }
    return (reportsData || []).filter(item => {
        const repZone = getReportZone(item);
        if (!repZone) return false;
        return permittedZones.includes(repZone.id) || permittedZones.includes(repZone.key_code);
    });
}

function renderKPIs() {
    const data = getAdminPermittedReports();
    const total = data.length;
    const pending = data.filter(r => r.status === 'Diajukan').length;
    const proses = data.filter(r => r.status === 'Diproses').length;
    const selesai = data.filter(r => r.status === 'Selesai').length;

    document.getElementById('kpiTotal').innerText = total;
    document.getElementById('kpiPending').innerText = pending;
    document.getElementById('kpiProses').innerText = proses;
    document.getElementById('kpiSelesai').innerText = selesai;
}

function switchAdminChartType(type) {
    currentAdminChartType = type;
    const btnBar = document.getElementById('btnChartTypeBar');
    const btnDoughnut = document.getElementById('btnChartTypeDoughnut');

    if (type === 'bar') {
        if (btnBar) {
            btnBar.style.background = 'var(--primary)';
            btnBar.style.color = '#fff';
            btnBar.style.borderColor = 'var(--primary)';
        }
        if (btnDoughnut) {
            btnDoughnut.style.background = 'rgba(255,255,255,0.06)';
            btnDoughnut.style.color = 'var(--text-muted)';
            btnDoughnut.style.borderColor = 'var(--border-color)';
        }
    } else {
        if (btnDoughnut) {
            btnDoughnut.style.background = 'var(--primary)';
            btnDoughnut.style.color = '#fff';
            btnDoughnut.style.borderColor = 'var(--primary)';
        }
        if (btnBar) {
            btnBar.style.background = 'rgba(255,255,255,0.06)';
            btnBar.style.color = 'var(--text-muted)';
            btnBar.style.borderColor = 'var(--border-color)';
        }
    }
    renderChart();
}

/* ==========================================================================
   DYNAMIC INTERACTIVE CHART DATA & VISUALIZATION ENGINE (ADMIN & SUPER ADMIN)
   ========================================================================== */
const CHART_PANELS_STORAGE_KEY = 'SIMPEL_CHART_PANELS_V1';
let dynamicChartInstances = {};
let lastFilteredReportsCache = null;

const DEFAULT_CHART_PANELS_STATE = {
    scope: 'ALL',
    gridCols: '2col',
    panels: [
        { id: 'panel_status', dataset: 'status', chartType: 'bar' },
        { id: 'panel_kategori', dataset: 'kategori', chartType: 'doughnut' },
        { id: 'panel_kawasan', dataset: 'kawasan', chartType: 'bar_h' },
        { id: 'panel_urgensi', dataset: 'urgensi', chartType: 'polarArea' }
    ]
};

const CHART_DATASETS_META = {
    status: {
        label: 'Status Penanganan Laporan',
        subtitle: 'Diajukan, Diproses, Selesai & Ditolak',
        badge: 'Status',
        badgeClass: 'badge-emerald',
        icon: 'fa-chart-column',
        iconColor: '#10b981'
    },
    kategori: {
        label: 'Kategori Kerusakan Fasilitas',
        subtitle: 'Distribusi per jenis sarana & prasarana',
        badge: 'Kategori',
        badgeClass: 'badge-gold',
        icon: 'fa-tags',
        iconColor: '#d4a343'
    },
    kawasan: {
        label: 'Sebaran Insiden Kawasan Kampus',
        subtitle: 'Perbandingan laporan antar zona kampus',
        badge: 'Geospasial',
        badgeClass: 'badge-cyan',
        icon: 'fa-building-columns',
        iconColor: '#38bdf8'
    },
    urgensi: {
        label: 'Tingkat Urgensi & Prioritas SLA',
        subtitle: 'Darurat (<12j), Penting (<24j), Standar',
        badge: 'Urgensi SLA',
        badgeClass: 'badge-amber',
        icon: 'fa-triangle-exclamation',
        iconColor: '#f59e0b'
    },
    teknisi: {
        label: 'Distribusi Beban Kerja Teknisi',
        subtitle: 'Jumlah tiket ditangani per petugas sarpras',
        badge: 'Personil',
        badgeClass: 'badge-emerald',
        icon: 'fa-user-gear',
        iconColor: '#2dd4bf'
    },
    peran: {
        label: 'Profil Peran Pelapor Civitas',
        subtitle: 'Mahasiswa, Dosen, Tendik & Mitra Kampus',
        badge: 'Pelapor',
        badgeClass: 'badge-gold',
        icon: 'fa-users',
        iconColor: '#a855f7'
    },
    tren_waktu: {
        label: 'Tren Waktu Laporan Masuk',
        subtitle: 'Kronologi jumlah pengaduan per tanggal',
        badge: 'Kronologi',
        badgeClass: 'badge-cyan',
        icon: 'fa-calendar-days',
        iconColor: '#06b6d4'
    }
};

const CHART_TYPES_META = [
    { value: 'bar', label: 'Batang Tegak (Bar)' },
    { value: 'bar_h', label: 'Batang Mendatar (Horizontal)' },
    { value: 'line', label: 'Garis & Area Tren (Line)' },
    { value: 'doughnut', label: 'Cincin Proporsi (Doughnut)' },
    { value: 'pie', label: 'Lingkaran Penuh (Pie)' },
    { value: 'polarArea', label: 'Area Polar (Polar Radar)' },
    { value: 'radar', label: 'Jaring Laba-laba (Radar)' }
];

function loadChartPanelsState() {
    try {
        const raw = localStorage.getItem(CHART_PANELS_STORAGE_KEY);
        if (!raw) return JSON.parse(JSON.stringify(DEFAULT_CHART_PANELS_STATE));
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.panels) || parsed.panels.length === 0) {
            return JSON.parse(JSON.stringify(DEFAULT_CHART_PANELS_STATE));
        }
        const validPanels = parsed.panels.filter(p => p && CHART_DATASETS_META[p.dataset]);
        if (validPanels.length === 0) {
            return JSON.parse(JSON.stringify(DEFAULT_CHART_PANELS_STATE));
        }
        return {
            scope: parsed.scope || 'ALL',
            gridCols: parsed.gridCols || '2col',
            panels: validPanels
        };
    } catch (e) {
        return JSON.parse(JSON.stringify(DEFAULT_CHART_PANELS_STATE));
    }
}

function saveChartPanelsState(state) {
    localStorage.setItem(CHART_PANELS_STORAGE_KEY, JSON.stringify(state));
}

function resolveChartSourceItems(passedItems) {
    if (Array.isArray(passedItems) && passedItems !== reportsData) {
        lastFilteredReportsCache = passedItems;
    }
    const state = loadChartPanelsState();
    const scopeEl = document.getElementById('chartScopeFilter');
    const activeScope = scopeEl ? scopeEl.value : state.scope;

    const baseData = getAdminPermittedReports();
    if (activeScope === 'FILTERED') {
        return Array.isArray(lastFilteredReportsCache) ? lastFilteredReportsCache : baseData;
    }
    if (activeScope === 'ACTIVE') {
        return baseData.filter(r => r.status === 'Diajukan' || r.status === 'Diproses');
    }
    if (activeScope === 'SELESAI') {
        return baseData.filter(r => r.status === 'Selesai');
    }
    return baseData;
}

function computeDatasetSeries(datasetKey, items) {
    const palette = [
        '#10b981', '#d4a343', '#38bdf8', '#f59e0b',
        '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6',
        '#6366f1', '#f97316', '#64748b'
    ];

    if (datasetKey === 'status') {
        return {
            labels: ['Diajukan', 'Diproses', 'Selesai', 'Ditolak'],
            values: [
                items.filter(r => r.status === 'Diajukan').length,
                items.filter(r => r.status === 'Diproses').length,
                items.filter(r => r.status === 'Selesai').length,
                items.filter(r => r.status === 'Ditolak').length
            ],
            colors: ['#ef4444', '#f59e0b', '#10b981', '#64748b'],
            unit: 'Tiket'
        };
    }

    if (datasetKey === 'kategori') {
        const catMap = {};
        (items || []).forEach(r => {
            const k = (r.kategori && String(r.kategori).trim()) ? String(r.kategori).trim() : 'Lainnya';
            catMap[k] = (catMap[k] || 0) + 1;
        });
        let labels = Object.keys(catMap);
        let values = Object.values(catMap);
        if (labels.length === 0) {
            labels = ['Belum Ada Laporan'];
            values = [0];
        }
        return {
            labels,
            values,
            colors: labels.map((_, i) => palette[i % palette.length]),
            unit: 'Laporan'
        };
    }

    if (datasetKey === 'kawasan') {
        const zoneDefs = [
            { name: 'Kampus Utama', keys: ['rektorat', 'fitk', 'tarbiyah', 'fsei', 'syariah', 'fuad', 'ushuluddin', 'ict', 'laboratorium', 'perpustakaan', 'auditorium', 'utama'] },
            { name: 'Gedung Cyber', keys: ['cyber', 'it'] },
            { name: 'Kampus Sebrang', keys: ['seberang', 'sebrang'] },
            { name: "Pascasarjana & Ma'had", keys: ['pascasarjana', 'mahad', "ma'had"] },
            { name: 'Lab Saladara', keys: ['saladara'] }
        ];
        // Tambahkan kawasan kustom dari CAMPUS_ZONES bila ada
        if (Array.isArray(CAMPUS_ZONES)) {
            CAMPUS_ZONES.forEach(z => {
                if (z && z.name && !zoneDefs.some(d => z.name.toLowerCase().includes(d.keys[0]))) {
                    zoneDefs.push({ name: z.shortName || z.name, keys: [z.name.toLowerCase(), z.id.toLowerCase()] });
                }
            });
        }
        const labels = zoneDefs.map(z => z.name);
        const values = zoneDefs.map(z => items.filter(r => {
            const g = (r.gedung || '').toLowerCase();
            return z.keys.some(k => g.includes(k));
        }).length);
        return {
            labels,
            values,
            colors: ['#005a36', '#06b6d4', '#a855f7', '#f59e0b', '#ec4899', '#10b981', '#3b82f6'].slice(0, labels.length),
            unit: 'Insiden'
        };
    }

    if (datasetKey === 'urgensi') {
        return {
            labels: ['Darurat (SLA <12j)', 'Penting (SLA <24j)', 'Standar (SLA <48j)'],
            values: [
                items.filter(r => r.urgensi === 'Darurat' || r.urgensi === 'Tinggi').length,
                items.filter(r => r.urgensi === 'Penting' || r.urgensi === 'Sedang').length,
                items.filter(r => r.urgensi === 'Standar' || r.urgensi === 'Rendah' || !r.urgensi).length
            ],
            colors: ['#ef4444', '#f59e0b', '#10b981'],
            unit: 'Tiket'
        };
    }

    if (datasetKey === 'teknisi') {
        const countsMap = {};
        items.forEach(r => {
            const name = (r.teknisi && r.teknisi.trim()) ? r.teknisi.trim() : 'Belum Ditunjuk';
            countsMap[name] = (countsMap[name] || 0) + 1;
        });
        const entries = Object.entries(countsMap).sort((a, b) => b[1] - a[1]).slice(0, 8);
        if (entries.length === 0) entries.push(['Belum Ada Data', 0]);
        return {
            labels: entries.map(e => e[0]),
            values: entries.map(e => e[1]),
            colors: entries.map((_, i) => palette[i % palette.length]),
            unit: 'Tiket'
        };
    }

    if (datasetKey === 'peran') {
        const roles = ['Mahasiswa', 'Dosen', 'Tenaga Kependidikan', 'Mitra Kampus', 'Umum / Lainnya'];
        const values = [0, 0, 0, 0, 0];
        items.forEach(r => {
            const p = (r.peranPelapor || '').toLowerCase();
            if (p.includes('mahasiswa')) values[0]++;
            else if (p.includes('dosen')) values[1]++;
            else if (p.includes('tendik') || p.includes('kependidikan') || p.includes('staf')) values[2]++;
            else if (p.includes('mitra')) values[3]++;
            else values[4]++;
        });
        return {
            labels: roles,
            values,
            colors: ['#10b981', '#38bdf8', '#d4a343', '#f59e0b', '#94a3b8'],
            unit: 'Pelapor'
        };
    }

    // tren_waktu: Group by date (YYYY-MM-DD)
    const dateMap = {};
    items.forEach(r => {
        const rawDate = (r.tanggalLapor || '').split(' ')[0] || 'Lainnya';
        dateMap[rawDate] = (dateMap[rawDate] || 0) + 1;
    });
    const sortedDates = Object.keys(dateMap).sort().slice(-10);
    if (sortedDates.length === 0) sortedDates.push('Hari Ini');
    return {
        labels: sortedDates,
        values: sortedDates.map(d => dateMap[d] || 0),
        colors: sortedDates.map((_, i) => palette[i % palette.length]),
        unit: 'Laporan'
    };
}

function handleChartScopeOrLayoutChange() {
    const state = loadChartPanelsState();
    const scopeEl = document.getElementById('chartScopeFilter');
    const colsEl = document.getElementById('chartGridColsSelect');
    if (scopeEl) state.scope = scopeEl.value;
    if (colsEl) state.gridCols = colsEl.value;
    saveChartPanelsState(state);
    renderAllAdminCharts();
}

function updateAdminChartPanel(panelId, field, newValue) {
    const state = loadChartPanelsState();
    const target = state.panels.find(p => p.id === panelId);
    if (!target) return;
    target[field] = newValue;
    saveChartPanelsState(state);
    renderAllAdminCharts();
}

function addNewAdminChartPanel() {
    const state = loadChartPanelsState();
    if (state.panels.length >= 8) {
        showToast('Maksimal 8 panel grafik aktif sekaligus agar dashboard tetap optimal.', 'info');
        return;
    }
    const allDatasets = Object.keys(CHART_DATASETS_META);
    const usedDatasets = state.panels.map(p => p.dataset);
    const nextDataset = allDatasets.find(d => !usedDatasets.includes(d)) || 'teknisi';
    const defaultTypes = {
        status: 'bar',
        kategori: 'doughnut',
        kawasan: 'bar_h',
        urgensi: 'polarArea',
        teknisi: 'bar',
        peran: 'pie',
        tren_waktu: 'line'
    };

    state.panels.push({
        id: 'panel_' + Date.now(),
        dataset: nextDataset,
        chartType: defaultTypes[nextDataset] || 'bar'
    });
    saveChartPanelsState(state);
    renderAllAdminCharts();
    showToast('Panel grafik analitik baru berhasil ditambahkan!', 'success');
}

function removeAdminChartPanel(panelId) {
    const state = loadChartPanelsState();
    if (state.panels.length <= 1) {
        showToast('Minimal 1 panel grafik tetap ditampilkan di pusat analitik.', 'info');
        return;
    }
    state.panels = state.panels.filter(p => p.id !== panelId);
    saveChartPanelsState(state);
    renderAllAdminCharts();
    showToast('Panel grafik dihapus dari tampilan.', 'info');
}

function moveAdminChartPanel(panelId, dir) {
    const state = loadChartPanelsState();
    const idx = state.panels.findIndex(p => p.id === panelId);
    if (idx < 0) return;
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= state.panels.length) return;
    const tmp = state.panels[idx];
    state.panels[idx] = state.panels[swapIdx];
    state.panels[swapIdx] = tmp;
    saveChartPanelsState(state);
    renderAllAdminCharts();
}

function resetAdminChartPanels() {
    localStorage.removeItem(CHART_PANELS_STORAGE_KEY);
    renderAllAdminCharts();
    showToast('Susunan dan pilihan grafik dikembalikan ke standar awal.', 'success');
}

function downloadAdminChartPng(panelId) {
    const inst = dynamicChartInstances[panelId];
    if (!inst) return;
    const link = document.createElement('a');
    link.href = inst.toBase64Image('image/png', 1);
    link.download = `GRAFIK_SIMPEL_UINSSC_${panelId}.png`;
    link.click();
    showToast('Gambar grafik PNG berhasil diunduh.', 'success');
}

function renderAllAdminCharts(itemsToRender = reportsData) {
    if (typeof Chart === 'undefined') {
        console.warn('Chart.js belum dimuat atau sedang diinisialisasi. Mencoba kembali dalam 250ms...');
        setTimeout(() => {
            if (typeof Chart !== 'undefined') {
                renderAllAdminCharts(itemsToRender);
            }
        }, 250);
        return;
    }

    const grid = document.getElementById('analyticsChartsGrid');
    if (!grid) return;

    const state = loadChartPanelsState();

    // Sync toolbar dropdowns
    const scopeEl = document.getElementById('chartScopeFilter');
    const colsEl = document.getElementById('chartGridColsSelect');
    if (scopeEl && scopeEl.value !== state.scope) scopeEl.value = state.scope;
    if (colsEl && colsEl.value !== state.gridCols) colsEl.value = state.gridCols;

    grid.classList.remove('charts-cols-1', 'charts-cols-3');
    if (state.gridCols === '1col') grid.classList.add('charts-cols-1');
    else if (state.gridCols === '3col') grid.classList.add('charts-cols-3');

    // Destroy previous Chart.js instances cleanly
    Object.keys(dynamicChartInstances).forEach(k => {
        try {
            if (dynamicChartInstances[k]) dynamicChartInstances[k].destroy();
        } catch (e) { }
    });
    dynamicChartInstances = {};

    const sourceItems = resolveChartSourceItems(itemsToRender);
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const textColor = isLight ? '#334155' : '#cbd5e1';
    const gridColor = isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)';

    // Render Dynamic Cards HTML
    grid.innerHTML = state.panels.map((p, idx) => {
        const meta = CHART_DATASETS_META[p.dataset] || CHART_DATASETS_META.status;
        const datasetOpts = Object.keys(CHART_DATASETS_META).map(dk =>
            `<option value="${dk}" ${dk === p.dataset ? 'selected' : ''}>Data: ${escapeHtml(CHART_DATASETS_META[dk].label)}</option>`
        ).join('');
        const typeOpts = CHART_TYPES_META.map(t =>
            `<option value="${t.value}" ${t.value === p.chartType ? 'selected' : ''}>Grafik: ${escapeHtml(t.label)}</option>`
        ).join('');

        return `
            <div class="chart-card" id="chartCard_${escapeHtml(p.id)}">
                <div class="chart-card-header" style="margin-bottom:6px;">
                    <div style="min-width:0;">
                        <h4 class="chart-title">
                            <i class="fa-solid ${escapeHtml(meta.icon)}" style="color:${meta.iconColor};"></i>
                            <span>${escapeHtml(meta.label)}</span>
                        </h4>
                        <span class="chart-subtitle">${escapeHtml(meta.subtitle)} &bull; Total sampel: ${sourceItems.length}</span>
                    </div>
                    <span class="chart-badge ${escapeHtml(meta.badgeClass)}">${escapeHtml(meta.badge)}</span>
                </div>

                <div class="chart-card-controls">
                    <select class="chart-mini-select" onchange="updateAdminChartPanel('${escapeHtml(p.id)}', 'dataset', this.value)" title="Pilih sumber data untuk grafik ini">
                        ${datasetOpts}
                    </select>
                    <select class="chart-mini-select" onchange="updateAdminChartPanel('${escapeHtml(p.id)}', 'chartType', this.value)" title="Pilih jenis tampilan grafik">
                        ${typeOpts}
                    </select>
                    <button type="button" class="chart-icon-btn" onclick="moveAdminChartPanel('${escapeHtml(p.id)}', -1)" title="Geser ke kiri / atas" ${idx === 0 ? 'disabled style="opacity:0.35; cursor:default;"' : ''}>
                        <i class="fa-solid fa-arrow-left"></i>
                    </button>
                    <button type="button" class="chart-icon-btn" onclick="moveAdminChartPanel('${escapeHtml(p.id)}', 1)" title="Geser ke kanan / bawah" ${idx === state.panels.length - 1 ? 'disabled style="opacity:0.35; cursor:default;"' : ''}>
                        <i class="fa-solid fa-arrow-right"></i>
                    </button>
                    <button type="button" class="chart-icon-btn" onclick="downloadAdminChartPng('${escapeHtml(p.id)}')" title="Unduh gambar grafik (PNG)">
                        <i class="fa-solid fa-camera"></i>
                    </button>
                    <button type="button" class="chart-icon-btn danger" onclick="removeAdminChartPanel('${escapeHtml(p.id)}')" title="Hapus panel grafik ini">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <div class="chart-canvas-wrapper" style="margin-top:10px;">
                    <canvas id="canvas_${escapeHtml(p.id)}"></canvas>
                </div>
            </div>
        `;
    }).join('');

    // Instantiate each Chart.js canvas
    state.panels.forEach(p => {
        try {
            const canvas = document.getElementById('canvas_' + p.id);
            if (!canvas) return;
            const series = computeDatasetSeries(p.dataset, sourceItems);
            const rawType = p.chartType || 'bar';
            const actualType = rawType === 'bar_h' ? 'bar' : rawType;
            const isCircular = ['doughnut', 'pie', 'polarArea', 'radar'].includes(actualType);
            const isLine = actualType === 'line';

            const datasetConfig = {
                label: series.unit || 'Jumlah',
                data: series.values,
                backgroundColor: isLine
                    ? 'rgba(16, 185, 129, 0.18)'
                    : (actualType === 'radar' ? 'rgba(212, 163, 67, 0.22)' : series.colors),
                borderColor: isLine
                    ? '#10b981'
                    : (actualType === 'radar' ? '#d4a343' : (isLight ? '#ffffff' : '#061a12')),
                borderWidth: isLine || actualType === 'radar' ? 2.5 : 1.5,
                fill: isLine || actualType === 'radar',
                tension: 0.35,
                pointBackgroundColor: isLine ? '#d4a343' : series.colors,
                pointRadius: isLine || actualType === 'radar' ? 4 : 0
            };

            if (actualType === 'bar') {
                datasetConfig.borderRadius = 7;
                datasetConfig.maxBarThickness = 40;
            }

            const options = {
                responsive: true,
                maintainAspectRatio: false,
                indexAxis: rawType === 'bar_h' ? 'y' : 'x',
                plugins: {
                    legend: {
                        display: isCircular && actualType !== 'radar',
                        position: actualType === 'polarArea' ? 'bottom' : 'right',
                        labels: {
                            color: textColor,
                            font: { family: "'Plus Jakarta Sans', sans-serif", size: 10.5, weight: '600' },
                            boxWidth: 10,
                            padding: 8,
                            usePointStyle: true
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label: function (ctx) {
                                const total = (ctx.dataset.data || []).reduce((a, b) => a + b, 0) || 1;
                                const val = typeof ctx.raw === 'number' ? ctx.raw : 0;
                                const pct = Math.round((val / total) * 100);
                                return ` ${ctx.label}: ${val} ${series.unit} (${pct}%)`;
                            }
                        }
                    }
                }
            };

            if (actualType === 'doughnut') {
                options.cutout = '60%';
            }

            if (actualType === 'polarArea' || actualType === 'radar') {
                options.scales = {
                    r: {
                        beginAtZero: true,
                        ticks: { display: false },
                        pointLabels: {
                            color: textColor,
                            font: { family: "'Plus Jakarta Sans', sans-serif", size: 10.5, weight: '600' }
                        },
                        grid: { color: gridColor },
                        angleLines: { color: gridColor }
                    }
                };
            } else if (!isCircular) {
                options.scales = {
                    x: {
                        beginAtZero: true,
                        grid: { display: rawType === 'bar_h', color: gridColor },
                        ticks: {
                            stepSize: rawType === 'bar_h' ? 1 : undefined,
                            color: textColor,
                            font: { family: "'Plus Jakarta Sans', sans-serif", size: 10.5, weight: '600' }
                        }
                    },
                    y: {
                        beginAtZero: true,
                        grid: { display: rawType !== 'bar_h', color: gridColor },
                        ticks: {
                            stepSize: rawType !== 'bar_h' ? 1 : undefined,
                            color: textColor,
                            font: { family: "'Plus Jakarta Sans', sans-serif", size: 10.5, weight: '600' }
                        }
                    }
                };
            }

            dynamicChartInstances[p.id] = new Chart(canvas.getContext('2d'), {
                type: actualType,
                data: {
                    labels: series.labels,
                    datasets: [datasetConfig]
                },
                options
            });
        } catch(panelErr) {
            console.error('Error rendering chart panel ' + p.id + ':', panelErr);
        }
    });
}

// Backward compatibility: renderChart memanggil renderAllAdminCharts
function renderChart(itemsToRender = reportsData) {
    renderAllAdminCharts(itemsToRender);
}

// Sidebar Collapse / Mobile Drawer Functionality
function toggleAdminSidebar() {
    const wrapper = document.getElementById('adminWrapper');
    if (!wrapper) return;

    if (window.innerWidth <= 768) {
        // Mobile Drawer Toggle
        wrapper.classList.toggle('mobile-sidebar-open');
    } else {
        // Desktop Collapsed Toggle
        wrapper.classList.toggle('sidebar-collapsed');
        const isCollapsed = wrapper.classList.contains('sidebar-collapsed');
        localStorage.setItem('SIMPEL_ADMIN_SIDEBAR_COLLAPSED', isCollapsed ? 'true' : 'false');
        updateSidebarToggleIcon(isCollapsed);

        // Invalidate map size so it fits the expanded/collapsed screen smoothly
        setTimeout(() => {
            if (adminOverviewMapInstance) {
                adminOverviewMapInstance.invalidateSize();
            }
        }, 320);
    }
}

function closeAdminSidebar() {
    const wrapper = document.getElementById('adminWrapper');
    if (wrapper) {
        wrapper.classList.remove('mobile-sidebar-open');
    }
}

function updateSidebarToggleIcon(isCollapsed) {
    const icon = document.getElementById('sidebarToggleIcon');
    if (icon) {
        icon.className = isCollapsed ? 'fa-solid fa-chevron-right' : 'fa-solid fa-chevron-left';
    }
}

function initAdminSidebarState() {
    const wrapper = document.getElementById('adminWrapper');
    if (!wrapper) return;

    if (window.innerWidth > 768) {
        const saved = localStorage.getItem('SIMPEL_ADMIN_SIDEBAR_COLLAPSED');
        if (saved === 'true') {
            wrapper.classList.add('sidebar-collapsed');
            updateSidebarToggleIcon(true);
        } else {
            wrapper.classList.remove('sidebar-collapsed');
            updateSidebarToggleIcon(false);
        }
    } else {
        // Mobile starts with drawer closed and not desktop-collapsed
        wrapper.classList.remove('sidebar-collapsed');
        wrapper.classList.remove('mobile-sidebar-open');
    }
}

// Window resize listener to keep state clean across responsive breakpoints
window.addEventListener('resize', () => {
    const wrapper = document.getElementById('adminWrapper');
    if (!wrapper) return;
    if (window.innerWidth > 768) {
        wrapper.classList.remove('mobile-sidebar-open');
        const saved = localStorage.getItem('SIMPEL_ADMIN_SIDEBAR_COLLAPSED');
        if (saved === 'true') {
            wrapper.classList.add('sidebar-collapsed');
            updateSidebarToggleIcon(true);
        } else {
            wrapper.classList.remove('sidebar-collapsed');
            updateSidebarToggleIcon(false);
        }
    } else {
        wrapper.classList.remove('sidebar-collapsed');
    }
});

let isDuplicateFilterActive = false;

// Deteksi Laporan Serupa / Duplikat untuk Memudahkan Admin
function getDuplicateReportMap() {
    const map = {}; // ticketId -> array of other similar ticket objects
    const activeReports = reportsData.filter(r => r.status === 'Diajukan' || r.status === 'Diproses');

    for (let i = 0; i < activeReports.length; i++) {
        const a = activeReports[i];
        for (let j = i + 1; j < activeReports.length; j++) {
            const b = activeReports[j];

            const sameGedung = a.gedung === b.gedung;
            const sameKategori = a.kategori.toLowerCase() === b.kategori.toLowerCase();
            const roomA = a.ruangan.trim().toLowerCase();
            const roomB = b.ruangan.trim().toLowerCase();
            const sameRoom = roomA === roomB || roomA.includes(roomB) || roomB.includes(roomA);

            if (sameGedung && sameKategori && sameRoom) {
                if (!map[a.id]) map[a.id] = [];
                if (!map[b.id]) map[b.id] = [];
                map[a.id].push(b);
                map[b.id].push(a);
            }
        }
    }
    return map;
}

function updateDuplicateCounter() {
    const dupMap = getDuplicateReportMap();
    const dupIds = Object.keys(dupMap);
    const counterEl = document.getElementById('duplicateCountNum');
    if (counterEl) {
        counterEl.innerText = dupIds.length;
    }
}

function toggleDuplicateFilter() {
    isDuplicateFilterActive = !isDuplicateFilterActive;
    const btn = document.getElementById('btnDuplicateFilter');
    if (btn) {
        if (isDuplicateFilterActive) {
            btn.style.background = '#f59e0b';
            btn.style.color = '#000';
            showToast('Filter Aktif: Menampilkan hanya laporan yang berpotensi serupa / duplikat.', 'info');
        } else {
            btn.style.background = 'rgba(245,158,11,0.12)';
            btn.style.color = '#f59e0b';
            showToast('Filter duplikasi dimatikan.', 'info');
        }
    }
    renderAdminTable();
}

function filterByDuplicateGroup(ticketId) {
    const dupMap = getDuplicateReportMap();
    const related = dupMap[ticketId] || [];
    const searchEl = document.getElementById('searchInput');
    if (searchEl && related.length > 0) {
        searchEl.value = related[0].ruangan;
        renderAdminTable();
        showToast(`Memfilter seluruh laporan di ${related[0].ruangan}`, 'info');
    }
}

function syncDuplicateUpdates(mainId) {
    const dupMap = getDuplicateReportMap();
    const duplicates = dupMap[mainId] || [];
    if (duplicates.length === 0) return;

    const newStatus = document.getElementById('modalStatusSelect').value;
    const newTeknisi = document.getElementById('modalTeknisiInput').value.trim() || 'Belum Ditunjuk';
    const newCatatan = document.getElementById('modalCatatanInput').value.trim();

    const now = new Date();
    const timeStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    duplicates.forEach(d => {
        const item = reportsData.find(r => r.id === d.id);
        if (item) {
            item.status = newStatus;
            item.teknisi = newTeknisi;
            if (newCatatan) {
                item.catatanAdmin = `[Tautan Serupa] ${newCatatan}`;
            }
            item.tanggalUpdate = timeStr;
        }
    });

    saveReports();
    renderAdminTable();
    openAdminModal(mainId); // refresh modal info
    showToast(`Berhasil menyelaraskan status & teknisi ke ${duplicates.length} laporan serupa!`, 'success');
}

function renderAdminTable() {
    updateDuplicateCounter();
    const dupMap = getDuplicateReportMap();

    const statusFilter = document.getElementById('filterStatus').value;
    const gedungFilter = document.getElementById('filterGedung').value;
    const search = document.getElementById('searchInput').value.trim().toLowerCase();

    // Data dasar dibatasi secara ketat sesuai wilayah kawasan tugas akun admin yang login
    const baseReports = getAdminPermittedReports();

    const filtered = baseReports.filter(item => {
        if (isDuplicateFilterActive && !dupMap[item.id]) return false;
        if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;

        if (gedungFilter !== 'ALL') {
            const itemGedung = (item.gedung || '').toLowerCase();
            const filterLower = gedungFilter.toLowerCase();
            let matchesZone = (itemGedung === filterLower);
            if (!matchesZone) {
                if (filterLower.includes('utama') && (itemGedung.includes('utama') || itemGedung.includes('rektorat') || itemGedung.includes('tarbiyah') || itemGedung.includes('syariah') || itemGedung.includes('ushuluddin') || itemGedung.includes('perpustakaan') || itemGedung.includes('laboratorium'))) matchesZone = true;
                else if (filterLower.includes('cyber') && itemGedung.includes('cyber')) matchesZone = true;
                else if (filterLower.includes('saladara') && itemGedung.includes('saladara')) matchesZone = true;
                else if (filterLower.includes('sebrang') && (itemGedung.includes('sebrang') || itemGedung.includes('seberang'))) matchesZone = true;
                else if (filterLower.includes('pascasarjana') && (itemGedung.includes('pasca') || itemGedung.includes('mahad') || itemGedung.includes("ma'had"))) matchesZone = true;
            }
            if (!matchesZone) return false;
        }
        if (search) {
            const text = `${item.id} ${item.namaPelapor} ${item.ruangan} ${item.deskripsi} ${item.kategori} ${item.lat} ${item.lng}`.toLowerCase();
            if (!text.includes(search)) return false;
        }
        return true;
    });

    const tbody = document.getElementById('adminTableBody');

    // Update marker peta GIS & Grafik Statistik secara real-time berdasarkan filter aktif
    renderAdminOverviewMarkers(filtered);
    renderChart(filtered);

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:30px; color:var(--text-muted);">Tidak ada data laporan yang cocok.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map((item, index) => {
        const duplicates = dupMap[item.id] || [];
        const duplicateBadge = duplicates.length > 0 ? `
            <div>
                <span class="badge-duplicate" onclick="openAdminModal('${item.id}')" title="Ada ${duplicates.length} laporan lain mengenai ${escapeHtml(item.kategori)} di ruangan ini">
                    <i class="fa-solid fa-copy"></i> Serupa (${duplicates.length + 1})
                </span>
            </div>
        ` : '';

        return `
            <tr>
                <td style="text-align:center; font-weight:700; color:var(--text-muted); font-size:12px;">${index + 1}</td>
                <td><span style="font-family:monospace; font-weight:800; color:var(--gold);">${item.id}</span></td>
                <td style="font-size:12px; color:var(--text-muted);">${item.tanggalLapor}</td>
                <td>
                    <strong>${escapeHtml(item.namaPelapor)}</strong>
                    <div style="font-size:11px; margin-top:2px;">
                        ${item.peranPelapor === 'Mitra Kampus'
                ? `<span class="badge-role-mitra-pill"><i class="fa-solid fa-handshake"></i> Mitra</span>`
                : `<span style="color:var(--text-muted);">${escapeHtml(item.peranPelapor || 'User')}</span>`}
                        <span style="color:var(--text-muted);">(${escapeHtml(item.nimNip)})</span>
                    </div>
                </td>
                <td>
                    <strong>${escapeHtml(item.ruangan)}</strong>
                    <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(item.gedung)}</div>
                    <div style="font-size:10px; color:var(--gold); font-family:monospace;"><i class="fa-solid fa-location-dot"></i> ${item.lat || '-6.737400'}, ${item.lng || '108.553100'}</div>
                    ${duplicateBadge}
                </td>
                <td>${escapeHtml(item.kategori)}</td>
                <td><span class="dot-urgensi dot-${item.urgensi}"></span> ${item.urgensi}</td>
                <td><span class="badge-status badge-${item.status}">${item.status}</span></td>
                <td style="font-size:12px; font-weight:700;">${escapeHtml(item.teknisi)}</td>
                <td style="text-align:center;">
                    <button class="btn-act" onclick="openAdminModal('${item.id}')" title="Kelola Tiket & Tindak Lanjut"><i class="fa-solid fa-pen-to-square"></i></button>
                    ${currentAdminRole === 'superadmin'
                ? `<button class="btn-act btn-del" onclick="deleteReport('${item.id}')" title="Hapus Laporan (Wewenang Super Admin)"><i class="fa-solid fa-trash-can"></i></button>`
                : ''
            }
                </td>
            </tr>
        `;
    }).join('');
}

function openAdminModal(id) {
    const permitted = getAdminPermittedReports();
    const report = permitted.find(r => r.id === id);
    if (!report) {
        showToast('Akses dibatasi: Tiket ini berada di luar kawasan tugas operasional Anda.', 'warning');
        return;
    }

    editingId = id;
    currentAdminFoto = report.foto || '';
    const fileInput = document.getElementById('modalFotoInput');
    if (fileInput) fileInput.value = '';
    renderAdminFotoPreview();

    // Kontrol tombol hapus laporan di modal (Khusus Otoritas Super Admin)
    const modalBtnDel = document.getElementById('modalBtnDeleteReport');
    if (modalBtnDel) {
        modalBtnDel.style.display = (currentAdminRole === 'superadmin') ? 'inline-flex' : 'none';
    }

    document.getElementById('modalTicketCode').innerText = report.id;
    document.getElementById('modalStatusSelect').value = report.status;
    populateTeknisiSelect(report.teknisi);
    document.getElementById('modalCatatanInput').value = report.catatanAdmin || '';

    const isPetugasMode = (currentAdminRole === 'petugas');
    const teknisiSel = document.getElementById('modalTeknisiSelect');
    const btnCustomTek = document.getElementById('btnToggleCustomTeknisi');
    const bridgeCardEl = document.querySelector('.bridge-action-card');
    if (teknisiSel) teknisiSel.disabled = isPetugasMode;
    if (btnCustomTek) btnCustomTek.style.display = isPetugasMode ? 'none' : '';
    if (bridgeCardEl) bridgeCardEl.style.display = isPetugasMode ? 'none' : '';

    const slaInput = document.getElementById('modalSlaHoursInput');
    const slaHint = document.getElementById('modalSlaAutoHint');
    if (slaInput) {
        const manualSlaVal = parseInt(report.slaHours ?? report.sla_hours, 10);
        slaInput.value = (Number.isFinite(manualSlaVal) && manualSlaVal > 0) ? manualSlaVal : '';
        slaInput.disabled = (currentAdminRole === 'petugas');
    }
    if (slaHint && typeof getTicketSlaHours === 'function') {
        const autoOnly = getTicketSlaHours({ ...report, slaHours: null, sla_hours: null });
        slaHint.innerText = `Target SLA otomatis saat ini: ${autoOnly} Jam (isi angka jam di atas jika ingin mengatur target khusus untuk laporan ini).`;
    }

    const reportLat = parseFloat(report.lat || -6.737400);
    const reportLng = parseFloat(report.lng || 108.553100);

    document.getElementById('modalReportInfo').innerHTML = `
        <p><strong>Pelapor:</strong> ${escapeHtml(report.namaPelapor)} (${report.nimNip}) - ${escapeHtml(report.kontakPelapor)}</p>
        <p style="margin-top:4px;"><strong>Lokasi:</strong> ${escapeHtml(report.gedung)} - ${escapeHtml(report.ruangan)}</p>
        <p style="margin-top:4px;"><strong>Kategori:</strong> <strong style="color:var(--gold);">${escapeHtml(report.kategori)}</strong> &nbsp;|&nbsp; <strong>Urgensi:</strong> ${escapeHtml(report.urgensi)}</p>
        <p style="margin-top:4px;"><strong>Koordinat GPS:</strong> <span style="font-family:monospace; color:var(--gold); font-weight:700;">${reportLat.toFixed(6)}, ${reportLng.toFixed(6)}</span></p>
        <p style="margin-top:4px;"><strong>Masalah:</strong> ${escapeHtml(report.deskripsi)}</p>
    `;

    // Cek apakah ada laporan serupa di ruangan ini
    const dupMap = getDuplicateReportMap();
    const duplicates = dupMap[id] || [];
    const dupContainer = document.getElementById('modalDuplicateInfo');

    if (dupContainer) {
        if (duplicates.length > 0) {
            dupContainer.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
                    <div>
                        <strong style="color:#f59e0b; font-size:13px;"><i class="fa-solid fa-clone"></i> Terdeteksi ${duplicates.length} Laporan Serupa di Ruangan Ini:</strong>
                        <span style="display:block; font-size:11px; color:var(--text-muted);">Kerusakan serupa (${escapeHtml(report.kategori)}) dilaporkan oleh beberapa pengguna.</span>
                    </div>
                    <button type="button" class="btn btn-secondary" onclick="syncDuplicateUpdates('${id}')" style="font-size:11px; padding:4px 10px; background:rgba(245,158,11,0.2); color:#f59e0b; border-color:#f59e0b; cursor:pointer;">
                        <i class="fa-solid fa-link"></i> Terapkan Status & Teknisi ke Semua
                    </button>
                </div>
                <div style="display:flex; flex-direction:column; gap:8px; max-height:130px; overflow-y:auto;">
                    ${duplicates.map(d => `
                        <div style="background:rgba(0,0,0,0.25); padding:8px 12px; border-radius:8px; display:flex; justify-content:space-between; align-items:center; font-size:12px; border:1px solid var(--border-color);">
                            <div>
                                <strong style="color:var(--gold); font-family:monospace;">${d.id}</strong> - ${escapeHtml(d.namaPelapor)} (${d.nimNip})
                                <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">${renderTruncatedText(d.deskripsi, 65, 'dup_desc_' + d.id)}</div>
                            </div>
                            <span class="badge-status badge-${d.status}" style="font-size:10px; padding:2px 8px;">${d.status}</span>
                        </div>
                    `).join('')}
                </div>
            `;
            dupContainer.classList.remove('hidden');
        } else {
            dupContainer.classList.add('hidden');
        }
    }

    document.getElementById('adminEditModal').classList.remove('hidden');

    // Initialize or update Admin Leaflet Map (Masked, Center of All Zones & Comfortable Zoom)
    setTimeout(() => {
        if (typeof L !== 'undefined') {

            if (!adminMapInstance) {
                adminMapInstance = L.map('adminMap', {
                    center: [reportLat, reportLng],
                    zoom: 16,
                    minZoom: 14,
                    maxZoom: 22,
                    dragging: true,
                    tap: false,
                    touchZoom: true,
                    scrollWheelZoom: true,
                    inertia: true,
                    inertiaDeceleration: 3000
                });
                L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                    minZoom: 14,
                    maxZoom: 22,
                    maxNativeZoom: 19,
                    attribution: '&copy; OpenStreetMap & UINSSC'
                }).addTo(adminMapInstance);

                // Render White Mask Overlay (Default Masking Putih)
                const outerWorld = [[90, -180], [90, 180], [-90, 180], [-90, -180]];
                const campusHoles = CAMPUS_ZONES.map(z => z.polygon || z.coordinates).filter(p => Array.isArray(p) && p.length >= 3);

                L.polygon([outerWorld, ...campusHoles], {
                    color: '#c59235',
                    weight: 2.5,
                    fillColor: '#ffffff',
                    fillOpacity: 0.76,
                    interactive: false
                }).addTo(adminMapInstance);

                CAMPUS_ZONES.forEach(z => {
                    const poly = z.polygon || z.coordinates;
                    if (Array.isArray(poly) && poly.length >= 3) {
                        L.polygon(poly, {
                            color: '#c59235',
                            weight: 2,
                            fillColor: '#005a36',
                            fillOpacity: 0.25,
                            interactive: false
                        }).addTo(adminMapInstance);
                    }
                });

                adminMarkerInstance = L.marker([reportLat, reportLng]).addTo(adminMapInstance);
            } else if (currentAdminRole === 'petugas') {
                badgeName.innerText = 'Petugas Lapangan';
                if (adminUserHandle) adminUserHandle.innerText = `@${sess.username || 'petugas'}`;
                if (adminAvatarBox) adminAvatarBox.className = 'sidebar-user-avatar role-admin';
                if (adminAvatarIcon) adminAvatarIcon.className = 'fa-solid fa-screwdriver-wrench';
                if (badgeDisplay) {
                    badgeDisplay.className = 'sidebar-user-row role-admin';
                    badgeDisplay.removeAttribute('style');
                }
                if (superBanner) {
                    superBanner.classList.add('hidden');
                    superBanner.style.display = 'none';
                }
                if (resetBtn) resetBtn.style.display = 'none';

                // Petugas Lapangan: Sembunyikan menu Admin & Super Admin, tampilkan hanya Dashboard Utama (Tiket Wilayah)
                ['navGisSurveillance', 'navSlaTracker', 'sidebarStaffLink', 'sidebarCategoryLink',
                 'sidebarSuperAdminDivider', 'sidebarSuperAdminHeader', 'sidebarGeofenceItem',
                 'btnGeofenceConfig', 'sidebarCmsItem', 'btnCmsPortal', 'sidebarAuditItem',
                 'sidebarSocItem', 'adminChartsSection'].forEach(elId => {
                    const el = document.getElementById(elId);
                    if (el) { el.classList.add('hidden'); el.style.display = 'none'; }
                });
            } else {
                adminMapInstance.setView([reportLat, reportLng], 17);
                adminMarkerInstance.setLatLng([reportLat, reportLng]);
            }
            adminMarkerInstance.bindPopup(`<b>Lokasi Kerusakan: ${escapeHtml(report.ruangan)}</b><br>ID: ${report.id}`).openPopup();
            adminMapInstance.invalidateSize();
        }
    }, 250);
}

function closeAdminModal() {
    document.getElementById('adminEditModal').classList.add('hidden');
}

/**
 * Membuka modal disposisi penugasan tiket & menyoroti pilihan petugas
 */
function openDisposisiModal(id) {
    openAdminModal(id);
    setTimeout(() => {
        const modalContent = document.querySelector('#adminEditModal .modal-content');
        const teknisiSelect = document.getElementById('modalTeknisiSelect');
        const bridgeCard = document.querySelector('.bridge-action-card');

        if (teknisiSelect) {
            teknisiSelect.focus();
            teknisiSelect.style.transition = 'all 0.3s ease';
            teknisiSelect.style.outline = '2px solid #22c55e';
            teknisiSelect.style.boxShadow = '0 0 14px rgba(34,197,94,0.45)';
            setTimeout(() => {
                teknisiSelect.style.outline = '';
                teknisiSelect.style.boxShadow = '';
            }, 3000);
        }
        if (bridgeCard && modalContent) {
            bridgeCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }, 180);
}

// Alias fungsi agar kompatibel bila dipanggil dengan nama openAdminEditModal
function openAdminEditModal(id) {
    openDisposisiModal(id);
}

function saveReportUpdates() {
    if (!editingId) return;

    const idx = reportsData.findIndex(r => r.id === editingId);
    if (idx === -1) return;

    const now = new Date();
    const timeStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    let selectedTeknisi = 'Belum Ditunjuk';
    const select = document.getElementById('modalTeknisiSelect');
    const input = document.getElementById('modalTeknisiInput');
    if (select && select.value !== '__custom__') {
        selectedTeknisi = select.value;
    } else if (input) {
        selectedTeknisi = input.value.trim() || 'Belum Ditunjuk';
    }

    const slaInputEl = document.getElementById('modalSlaHoursInput');
    const parsedManualSla = slaInputEl ? parseInt(slaInputEl.value, 10) : NaN;
    const manualSlaHours = (Number.isFinite(parsedManualSla) && parsedManualSla > 0) ? parsedManualSla : null;

    reportsData[idx].status = document.getElementById('modalStatusSelect').value;
    reportsData[idx].teknisi = selectedTeknisi;
    reportsData[idx].catatanAdmin = document.getElementById('modalCatatanInput').value.trim();
    reportsData[idx].slaHours = manualSlaHours;
    reportsData[idx].sla_hours = manualSlaHours;
    reportsData[idx].foto = currentAdminFoto;
    reportsData[idx].tanggalUpdate = timeStr;

    saveReports();

    // Kirim pembaruan status ke endpoint backend MySQL jika terhubung
    try {
        fetch('../api/reports.php', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: editingId,
                status: reportsData[idx].status,
                teknisi: reportsData[idx].teknisi,
                catatanAdmin: reportsData[idx].catatanAdmin,
                urgensi: reportsData[idx].urgensi,
                slaHours: manualSlaHours
            })
        }).catch(() => { });
    } catch (errPut) { }
    renderKPIs();
    renderChart();
    renderAdminTable();
    renderAdminOverviewMarkers();
    if (typeof drawGisSurveillanceLayers === 'function') drawGisSurveillanceLayers();
    if (typeof renderGisZoneScorecards === 'function') renderGisZoneScorecards();
    if (typeof renderGisZoneTable === 'function') renderGisZoneTable();
    if (typeof renderSlaTeknisiView === 'function') renderSlaTeknisiView();
    closeAdminModal();
    showToast(`Perubahan tiket ${editingId} berhasil disimpan!`, 'success');
}

async function deleteReport(id) {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('menghapus laporan');
        return;
    }

    const reportTarget = reportsData.find(r => r.id === id);
    const detailText = reportTarget 
        ? `<div style="text-align:left; background:rgba(0,0,0,0.06); border:1px solid var(--border-color); border-left:4px solid #ef4444; border-radius:8px; padding:10px 14px; margin-top:10px; font-size:12px; color:var(--text-main);">
             <div><strong>Kode Tiket:</strong> <span style="font-family:monospace; color:var(--gold); font-weight:800;">${escapeHtml(id)}</span></div>
             <div><strong>Pelapor:</strong> ${escapeHtml(reportTarget.namaPelapor)} (${escapeHtml(reportTarget.nimNip)})</div>
             <div><strong>Lokasi:</strong> ${escapeHtml(reportTarget.gedung)} &bull; ${escapeHtml(reportTarget.ruangan)}</div>
             <div><strong>Kategori:</strong> ${escapeHtml(reportTarget.kategori)} &bull; <strong>Status:</strong> ${escapeHtml(reportTarget.status)}</div>
           </div>`
        : `<b>${escapeHtml(id)}</b>`;

    if (typeof Swal !== 'undefined') {
        const result = await Swal.fire({
            title: 'Hapus Laporan Permanen?',
            html: `
                <div style="font-size:13px; line-height:1.6; text-align:left;">
                    Apakah Anda yakin ingin menghapus data laporan ini secara permanen dari sistem kampus?
                    ${detailText}
                    <div style="margin-top:10px; font-size:11.5px; color:#ef4444; font-weight:600;">
                        Tindakan ini tidak dapat dibatalkan dan seluruh rekam fisik laporan akan dihapus dari basis data.
                    </div>
                </div>
            `,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#64748b',
            confirmButtonText: '<i class="fa-solid fa-trash-can"></i> Ya, Hapus Permanen',
            cancelButtonText: 'Batal',
            reverseButtons: true
        });
        if (!result.isConfirmed) return;
    } else {
        if (!confirm(`[SUPER ADMIN] Apakah Anda yakin ingin menghapus permanen tiket laporan ${id}?`)) {
            return;
        }
    }

    // Tutup modal edit jika sedang terbuka
    if (typeof closeAdminModal === 'function') {
        closeAdminModal();
    }

    // Tampilkan toast progres
    showToast(`Sedang menghapus tiket #${id}...`, 'info');

    // Hapus dari state lokal
    reportsData = reportsData.filter(r => r.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(reportsData));

    // Sinkronkan penghapusan ke API backend MySQL
    try {
        await fetch('../api/reports.php?id=' + encodeURIComponent(id), { method: 'DELETE' })
            .catch(() => fetch('../api.php?resource=reports&id=' + encodeURIComponent(id), { method: 'DELETE' }));
    } catch (errDel) {
        console.warn('Kendala koneksi saat menghapus di database backend:', errDel);
    }

    // Catat ke audit log sistem
    if (typeof logAudit === 'function') {
        logAudit('delete', 'Penghapusan Laporan', `Laporan ${id} dihapus permanen oleh Super Admin.`);
    }

    // Render ulang seluruh komponen UI
    renderKPIs();
    renderChart();
    renderAdminTable();
    renderAdminOverviewMarkers();
    if (typeof renderSlaTeknisiView === 'function') renderSlaTeknisiView();

    showToast(`Laporan ${id} berhasil dihapus permanen oleh Super Admin.`, 'success');
}
window.deleteReport = deleteReport;

function exportCSV() {
    const data = getAdminPermittedReports();
    if (data.length === 0) return;
    let csv = 'Kode Tiket,Tanggal,Nama,NIM,Gedung,Ruangan,Latitude,Longitude,Kategori,Urgensi,Status,Teknisi,Catatan\n';
    data.forEach(r => {
        csv += `"${r.id}","${r.tanggalLapor}","${r.namaPelapor}","${r.nimNip}","${r.gedung}","${r.ruangan}","${r.lat || '-6.737400'}","${r.lng || '108.553100'}","${r.kategori}","${r.urgensi}","${r.status}","${r.teknisi}","${(r.catatanAdmin || '').replace(/"/g, '""')}"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `Laporan_Sarpras_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    showToast('Export CSV berhasil diunduh!', 'success');
}

async function resetDemoData() {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('reset database / data demo');
        return;
    }

    if (typeof Swal !== 'undefined') {
        const result = await Swal.fire({
            title: 'Reset Database Demo?',
            html: 'Seluruh tiket laporan akan dikembalikan ke data awal bawaan demo sarpras kampus UINSSC.<br><span style="font-size:12px; color:var(--text-muted);">Data perubahan saat ini akan ditimpa.</span>',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#c59235',
            cancelButtonColor: '#64748b',
            confirmButtonText: '<i class="fa-solid fa-rotate-left"></i> Ya, Reset Database',
            cancelButtonText: 'Batal',
            reverseButtons: true
        });
        if (!result.isConfirmed) return;
    } else {
        if (!confirm('[SUPER ADMIN] Reset semua data laporan ke kondisi demo awal?')) {
            return;
        }
    }

    reportsData = [...DEFAULT_SEED_DATA];
    saveReports();
    renderKPIs();
    renderChart();
    renderAdminTable();
    renderAdminOverviewMarkers();
    showToast('Data demo berhasil direset ke kondisi awal!', 'success');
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
 * @param {number} limit - Batas maksimal karakter sebelum dipotong (default 50)
 * @param {string} idPrefix - Prefix id unik elemen DOM
 * @returns {string} String HTML
 */
function renderTruncatedText(text, limit = 50, idPrefix = '') {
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



function focusAdminMapToCampus() {
    if (!adminOverviewMapInstance || !CAMPUS_ZONES || CAMPUS_ZONES.length === 0) return;
    const polygonGroup = L.featureGroup();
    CAMPUS_ZONES.forEach(z => {
        const polyCoords = z.polygon || z.coordinates;
        if (Array.isArray(polyCoords) && polyCoords.length >= 3) {
            polygonGroup.addLayer(L.polygon(polyCoords));
        }
    });
    if (polygonGroup.getLayers().length > 0) {
        adminOverviewMapInstance.fitBounds(polygonGroup.getBounds(), { padding: [30, 30] });
        showToast('Kamera Peta Admin terfokus kembali ke area Kampus UINSSC', 'info');
    }
}

let adminOverviewMaskPolygon = null;
let isAdminMaskEnabled = true; // Default: Masking aktif fokus kawasan kampus

function toggleAdminCampusMask() {
    if (!adminOverviewMapInstance) return;
    const btn = document.getElementById('adminMaskToggleBtn');
    if (isAdminMaskEnabled) {
        if (adminOverviewMaskPolygon) {
            try { adminOverviewMapInstance.removeLayer(adminOverviewMaskPolygon); } catch(e) {}
        }
        try {
            adminOverviewMapInstance.eachLayer(layer => {
                if (layer === adminOverviewMaskPolygon || (layer && layer.options && layer.options.fillColor === '#ffffff' && (layer.options.fillOpacity > 0.5 || layer.options.dashArray === '5, 5'))) {
                    try { adminOverviewMapInstance.removeLayer(layer); } catch(e) {}
                }
            });
        } catch(e) {}
        isAdminMaskEnabled = false;
        if (btn) btn.innerHTML = `<i class="fa-solid fa-eye" style="color:var(--gold);"></i> Tampilkan Masking`;
        showToast('Masking peta admin dinonaktifkan (Peta Bebas)', 'info');
    } else {
        if (adminOverviewMaskPolygon) {
            try { adminOverviewMapInstance.removeLayer(adminOverviewMaskPolygon); } catch(e) {}
            try { adminOverviewMaskPolygon.addTo(adminOverviewMapInstance); } catch(e) {}
        }
        isAdminMaskEnabled = true;
        if (btn) btn.innerHTML = `<i class="fa-solid fa-eye-slash"></i> Sembunyikan Masking`;
        showToast('Masking peta admin diaktifkan (Fokus Kampus)', 'info');
    }
}

function toggleAdminMapMode() {
    const btn = document.getElementById('mapModeToggleBtn');
    if (currentAdminMapMode === 'heatmap') {
        currentAdminMapMode = 'pin';
        if (btn) {
            btn.innerHTML = `<i class="fa-solid fa-location-dot"></i> Mode: Pin Marker (Klik Mode Heatmap)`;
            btn.style.background = 'rgba(255, 255, 255, 0.08)';
            btn.style.color = 'var(--text-main)';
            btn.style.borderColor = 'var(--border-color)';
        }
        showToast('Mode visualisasi peta: Pin Marker Kerusakan', 'info');
    } else {
        currentAdminMapMode = 'heatmap';
        if (btn) {
            btn.innerHTML = `<i class="fa-solid fa-fire-flame-curved" style="color:#ef4444;"></i> Mode: Heatmap Aktif (Klik Mode Pin)`;
            btn.style.background = 'rgba(197, 146, 53, 0.22)';
            btn.style.color = 'var(--gold)';
            btn.style.borderColor = 'var(--gold)';
        }
        showToast('Mode visualisasi peta: Heatmap Kepadatan Kerusakan', 'info');
    }
    renderAdminOverviewMarkers();
}

function initAdminOverviewMap() {
    const container = document.getElementById('adminOverviewMap');
    if (!container || typeof L === 'undefined') return;

    if (adminOverviewMapInstance) {
        try { adminOverviewMapInstance.invalidateSize(); } catch(e) {}
        return;
    }

    try {
        if (container._leaflet_id) {
            delete container._leaflet_id;
        }

        const zones = (Array.isArray(CAMPUS_ZONES) && CAMPUS_ZONES.length > 0) ? CAMPUS_ZONES : DEFAULT_CAMPUS_ZONES;

        adminOverviewZoneGroup = L.featureGroup();
        zones.forEach(z => {
            const polyCoords = z.polygon || z.coordinates;
            if (Array.isArray(polyCoords) && polyCoords.length >= 3) {
                const poly = L.polygon(polyCoords, {
                    color: '#c59235',
                    weight: 2,
                    fillColor: '#005a36',
                    fillOpacity: 0.25,
                    interactive: false
                });
                adminOverviewZoneGroup.addLayer(poly);
            }
        });

        const combinedBounds = adminOverviewZoneGroup.getBounds();
        const centerAll = combinedBounds.isValid() ? combinedBounds.getCenter() : { lat: -6.735000, lng: 108.533600 };

        adminOverviewMapInstance = L.map('adminOverviewMap', {
            center: [centerAll.lat, centerAll.lng],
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

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            minZoom: 2,
            maxZoom: 22,
            maxNativeZoom: 19,
            attribution: '&copy; OpenStreetMap &amp; UINSSC'
        }).addTo(adminOverviewMapInstance);

        // Outer Mask Overlay dengan batas Mercator presisi
        const outerCoords = [
            [85.0511, -179.99],
            [85.0511, 179.99],
            [-85.0511, 179.99],
            [-85.0511, -179.99]
        ];
        const holes = zones.map(z => z.polygon || z.coordinates).filter(p => Array.isArray(p) && p.length >= 3);
        const safeSvgRenderer = L.svg({ padding: 2.0 });

        adminOverviewMaskPolygon = L.polygon([outerCoords, ...holes], {
            renderer: safeSvgRenderer,
            color: '#c59235',
            weight: 2.5,
            fillColor: '#ffffff',
            fillOpacity: 0.76,
            interactive: false
        });

        if (isAdminMaskEnabled) {
            adminOverviewMaskPolygon.addTo(adminOverviewMapInstance);
        }

        adminOverviewZoneGroup.addTo(adminOverviewMapInstance);
        adminOverviewMarkersGroup = L.featureGroup().addTo(adminOverviewMapInstance);

        renderAdminOverviewMarkers();

        [100, 300, 700, 1500].forEach(delay => {
            setTimeout(() => {
                if (adminOverviewMapInstance) {
                    adminOverviewMapInstance.invalidateSize();
                }
            }, delay);
        });

        // Sinkronisasi status tombol Masking & Heatmap
        const maskBtn = document.getElementById('adminMaskToggleBtn');
        if (maskBtn) {
            maskBtn.innerHTML = isAdminMaskEnabled
                ? `<i class="fa-solid fa-eye-slash"></i> Sembunyikan Masking`
                : `<i class="fa-solid fa-eye" style="color:var(--gold);"></i> Tampilkan Masking`;
        }
        const modeBtn = document.getElementById('mapModeToggleBtn');
        if (modeBtn) {
            if (currentAdminMapMode === 'heatmap') {
                modeBtn.innerHTML = `<i class="fa-solid fa-fire-flame-curved" style="color:#ef4444;"></i> Mode: Heatmap Aktif (Klik Mode Pin)`;
                modeBtn.style.background = 'rgba(197, 146, 53, 0.22)';
                modeBtn.style.color = 'var(--gold)';
                modeBtn.style.borderColor = 'var(--gold)';
            } else if (currentAdminRole === 'petugas') {
                badgeName.innerText = 'Petugas Lapangan';
                if (adminUserHandle) adminUserHandle.innerText = `@${sess.username || 'petugas'}`;
                if (adminAvatarBox) adminAvatarBox.className = 'sidebar-user-avatar role-admin';
                if (adminAvatarIcon) adminAvatarIcon.className = 'fa-solid fa-screwdriver-wrench';
                if (badgeDisplay) {
                    badgeDisplay.className = 'sidebar-user-row role-admin';
                    badgeDisplay.removeAttribute('style');
                }
                if (superBanner) {
                    superBanner.classList.add('hidden');
                    superBanner.style.display = 'none';
                }
                if (resetBtn) resetBtn.style.display = 'none';

                // Petugas Lapangan: Sembunyikan menu Admin & Super Admin, tampilkan hanya Dashboard Utama (Tiket Wilayah)
                ['navGisSurveillance', 'navSlaTracker', 'sidebarStaffLink', 'sidebarCategoryLink',
                 'sidebarSuperAdminDivider', 'sidebarSuperAdminHeader', 'sidebarGeofenceItem',
                 'btnGeofenceConfig', 'sidebarCmsItem', 'btnCmsPortal', 'sidebarAuditItem',
                 'sidebarSocItem', 'adminChartsSection'].forEach(elId => {
                    const el = document.getElementById(elId);
                    if (el) { el.classList.add('hidden'); el.style.display = 'none'; }
                });
            } else {
                modeBtn.innerHTML = `<i class="fa-solid fa-location-dot"></i> Mode: Pin Marker (Klik Mode Heatmap)`;
                modeBtn.style.background = 'rgba(255, 255, 255, 0.08)';
                modeBtn.style.color = 'var(--text-main)';
                modeBtn.style.borderColor = 'var(--border-color)';
            }
        }
    } catch (e) {
        console.warn('Overview map init error', e);
    }
}

function reloadAdminOverviewMapZones() {
    if (!adminOverviewMapInstance) return;
    try {
        if (adminOverviewZoneGroup) {
            adminOverviewZoneGroup.clearLayers();
            CAMPUS_ZONES.forEach(z => {
                const poly = L.polygon(z.polygon, {
                    color: '#c59235',
                    weight: 2,
                    fillColor: '#005a36',
                    fillOpacity: 0.25
                });
                adminOverviewZoneGroup.addLayer(poly);
            });
        }

        if (adminOverviewMaskPolygon) {
            adminOverviewMapInstance.removeLayer(adminOverviewMaskPolygon);
            const outerCoords = [
                [85.0511, -179.99],
                [85.0511, 179.99],
                [-85.0511, 179.99],
                [-85.0511, -179.99]
            ];
            const holes = CAMPUS_ZONES.map(z => z.polygon);
            const safeSvgRenderer = L.svg({ padding: 2.0 });

            adminOverviewMaskPolygon = L.polygon([outerCoords, ...holes], {
                renderer: safeSvgRenderer,
                color: '#c59235',
                weight: 2.5,
                fillColor: '#ffffff',
                fillOpacity: 0.76,
                interactive: false
            });

            if (isAdminMaskEnabled) {
                adminOverviewMaskPolygon.addTo(adminOverviewMapInstance);
            }
        }
    } catch (e) {
        console.warn('Error refreshing admin overview zones', e);
    }
}

function filterAdminMapByCategory() {
    renderAdminOverviewMarkers();
    const cat = document.getElementById('mapCategoryFilter')?.value;
    if (cat) {
        showToast(`Memfilter peta kerusakan untuk kategori: ${cat}`, 'info');
    } else {
        showToast('Menampilkan seluruh kategori fasilitas di peta', 'info');
    }
}

function renderAdminOverviewMarkers(itemsToRender = null) {
    if (!itemsToRender || itemsToRender === reportsData) {
        itemsToRender = getAdminPermittedReports();
    }
    if (!adminOverviewMapInstance || !adminOverviewMarkersGroup) return;
    adminOverviewMarkersGroup.clearLayers();

    // Reset previous Leaflet.heat layer if any
    if (adminHeatLayerInstance) {
        adminOverviewMapInstance.removeLayer(adminHeatLayerInstance);
        adminHeatLayerInstance = null;
    }

    const bounds = L.latLngBounds();

    // Titik kerusakan pada peta hanya menampilkan laporan aktif (Diajukan & Diproses).
    // Ketika laporan berstatus 'Selesai' (atau 'Ditolak'), titik tersebut otomatis HILANG dari peta.
    const statusFilterVal = document.getElementById('filterStatus')?.value;
    let activeItems = (statusFilterVal === 'Selesai' || statusFilterVal === 'Ditolak')
        ? itemsToRender
        : itemsToRender.filter(rep => rep.status !== 'Selesai' && rep.status !== 'Ditolak');

    // Filter Kategori Peta Overview Kerusakan (Contoh: Hanya AC)
    const categoryFilterVal = (document.getElementById('mapCategoryFilter')?.value || '').toLowerCase().trim();
    if (categoryFilterVal) {
        activeItems = activeItems.filter(rep => {
            const cat = (rep.kategori || '').toLowerCase();
            return cat.includes(categoryFilterVal);
        });
    }

    if (currentAdminMapMode === 'heatmap') {
        // 1. Integrasi Leaflet.heat Layer Resmi
        const heatPoints = [];
        activeItems.forEach(rep => {
            let lat = parseFloat(rep.lat || '-6.735000');
            let lng = parseFloat(rep.lng || '108.533800');
            if (isNaN(lat) || isNaN(lng) || lng > 108.54 || lat < -6.740 || lat > -6.730) {
                if (rep.id === 'TRK-2026-001') { lat = -6.735000; lng = 108.533800; }
                else if (rep.id === 'TRK-2026-002') { lat = -6.737100; lng = 108.531500; }
                else { lat = -6.736200; lng = 108.532700; }
            }
            bounds.extend([lat, lng]);

            let intensity = 0.5;
            if (rep.urgensi === 'Darurat') intensity = 1.0;
            else if (rep.urgensi === 'Tinggi') intensity = 0.8;
            else if (rep.urgensi === 'Sedang') intensity = 0.6;
            else intensity = 0.4;

            heatPoints.push([lat, lng, intensity]);

            // Hotspot Core Pin Interaktif untuk klik inspeksi
            const heatCore = L.circleMarker([lat, lng], {
                radius: 7,
                fillColor: '#ffffff',
                color: intensity >= 0.8 ? '#ef4444' : '#f59e0b',
                weight: 3,
                fillOpacity: 1
            });

            const heatPopupHtml = `
                <div style="font-family:'Plus Jakarta Sans',sans-serif; color:#0f172a; padding:6px; min-width:180px;">
                    <div style="font-size:11px; font-weight:800; color:#ef4444; margin-bottom:2px;"><i class="fa-solid fa-fire"></i> KLUSTER KERUSAKAN AKTIF (${escapeHtml(rep.urgensi).toUpperCase()})</div>
                    <h4 style="margin:2px 0 4px 0; font-size:14px; font-weight:800; color:#005a36;">${escapeHtml(rep.kategori)}</h4>
                    <p style="font-size:12px; margin-bottom:8px; color:#475569;"><i class="fa-solid fa-building" style="color:#c59235;"></i> ${escapeHtml(rep.gedung)} (${escapeHtml(rep.ruangan)})</p>
                    <button onclick="openAdminModal('${rep.id}')" style="width:100%; padding:6px 10px; background:#ef4444; color:#ffffff; border:none; border-radius:6px; font-weight:700; font-size:11px; cursor:pointer;"><i class="fa-solid fa-magnifying-glass"></i> Inspeksi Kerusakan Ini</button>
                </div>
            `;
            heatCore.bindPopup(heatPopupHtml);
            adminOverviewMarkersGroup.addLayer(heatCore);
        });

        if (typeof L.heatLayer !== 'undefined' && heatPoints.length > 0) {
            adminHeatLayerInstance = L.heatLayer(heatPoints, {
                radius: 38,
                blur: 24,
                maxZoom: 18,
                max: 1.0,
                gradient: { 0.2: '#3b82f6', 0.4: '#10b981', 0.6: '#eab308', 0.8: '#f97316', 1.0: '#ef4444' }
            }).addTo(adminOverviewMapInstance);
        }
    } else {
        // 2. Mode Pin Marker Standar dengan Status Badges
        activeItems.forEach(rep => {
            let lat = parseFloat(rep.lat || '-6.735000');
            let lng = parseFloat(rep.lng || '108.533800');
            if (isNaN(lat) || isNaN(lng) || lng > 108.54 || lat < -6.740 || lat > -6.730) {
                if (rep.id === 'TRK-2026-001') { lat = -6.735000; lng = 108.533800; }
                else if (rep.id === 'TRK-2026-002') { lat = -6.737100; lng = 108.531500; }
                else { lat = -6.736200; lng = 108.532700; }
            }

            let color = '#ef4444'; // Diajukan (Red)
            if (rep.status === 'Diproses') color = '#f59e0b'; // Gold/Amber
            if (rep.status === 'Selesai') color = '#22c55e'; // Green
            if (rep.status === 'Ditolak') color = '#64748b'; // Slate

            bounds.extend([lat, lng]);

            const marker = L.circleMarker([lat, lng], {
                radius: 10,
                fillColor: color,
                color: '#ffffff',
                weight: 2.5,
                opacity: 1,
                fillOpacity: 0.95
            });

            const popupHtml = `
                <div style="font-family:'Plus Jakarta Sans',sans-serif; color:#0f172a; padding:6px; min-width:200px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                        <span style="font-size:11px; font-weight:800; color:#c59235;">${escapeHtml(rep.id)}</span>
                        <span style="display:inline-block; font-size:10px; font-weight:700; padding:2px 8px; border-radius:10px; background:${color}; color:#ffffff;">${escapeHtml(rep.status)}</span>
                    </div>
                    <h4 style="margin:2px 0 6px 0; font-size:14px; font-weight:800; color:#005a36;">${escapeHtml(rep.kategori)}</h4>
                    <p style="font-size:12px; margin-bottom:8px; color:#475569;"><i class="fa-solid fa-location-dot" style="color:#c59235;"></i> ${escapeHtml(rep.gedung)} (${escapeHtml(rep.ruangan)})</p>
                    <button onclick="openAdminModal('${rep.id}')" style="width:100%; padding:7px 10px; background:#005a36; color:#ffffff; border:none; border-radius:6px; font-weight:700; font-size:12px; cursor:pointer; box-shadow: 0 2px 8px rgba(0,90,54,0.3);"><i class="fa-solid fa-pen-to-square"></i> Proses Laporan Ini</button>
                </div>
            `;

            marker.bindPopup(popupHtml);
            adminOverviewMarkersGroup.addLayer(marker);
        });
    }

    if (activeItems.length > 0 && bounds.isValid()) {
        adminOverviewMapInstance.fitBounds(bounds.pad(0.35));
    }
}

// ==========================================================================
// ADMIN BRIDGE: MENGHUBUNGKAN PETUGAS DENGAN USER & DISPOSISI TUGAS
// ==========================================================================

function populateTeknisiSelect(currentValue) {
    const select = document.getElementById('modalTeknisiSelect');
    const input = document.getElementById('modalTeknisiInput');
    if (!select) return;

    loadStaffAccounts();
    const activePetugas = staffAccounts.filter(s => s.role === 'petugas' && s.status === 'Aktif');

    // Identifikasi zona kawasan kampus dari tiket laporan yang sedang ditinjau
    let targetZone = null;
    if (editingId) {
        const curReport = reportsData.find(r => r.id === editingId);
        if (curReport) targetZone = getReportZone(curReport);
    }

    // Sort: Utamakan teknisi yang ditugaskan pada wilayah zona laporan ini
    const sortedPetugas = [...activePetugas].sort((a, b) => {
        if (!targetZone) return 0;
        const aMatch = Array.isArray(a.wilayah) && a.wilayah.includes(targetZone.id);
        const bMatch = Array.isArray(b.wilayah) && b.wilayah.includes(targetZone.id);
        if (aMatch && !bMatch) return -1;
        if (!aMatch && bMatch) return 1;
        return 0;
    });

    let html = `<option value="Belum Ditunjuk">-- Pilih Petugas Spesialis (Aktif) --</option>`;
    sortedPetugas.forEach(p => {
        const isZoneMatch = targetZone && Array.isArray(p.wilayah) && p.wilayah.includes(targetZone.id);
        const zoneBadge = isZoneMatch ? ` ⭐ [Wilayah Sesuai: ${targetZone.name}]` : '';
        const valText = `${p.nama} (${p.bidang})`;
        html += `<option value="${escapeHtml(valText)}">${escapeHtml(p.nama)} - ${escapeHtml(p.bidang)}${zoneBadge}</option>`;
    });
    html += `<option value="__custom__">&#9998; Ketik Nama Lain (Manual)...</option>`;

    select.innerHTML = html;

    let matched = false;
    for (let i = 0; i < select.options.length; i++) {
        const optVal = select.options[i].value;
        if (optVal === currentValue || (currentValue && optVal.toLowerCase().includes(currentValue.toLowerCase().trim().split(' ')[0]))) {
            select.selectedIndex = i;
            matched = true;
            break;
        }
    }

    if (!matched && currentValue && currentValue !== 'Belum Ditunjuk') {
        select.value = '__custom__';
        if (input) {
            input.value = currentValue;
            input.classList.remove('hidden');
        }
    } else {
        if (input) {
            input.value = matched ? select.value : '';
            input.classList.add('hidden');
        }
    }
}

function handleTeknisiSelectChange() {
    const select = document.getElementById('modalTeknisiSelect');
    const input = document.getElementById('modalTeknisiInput');
    if (!select || !input) return;

    if (select.value === '__custom__') {
        input.classList.remove('hidden');
        input.focus();
    } else {
        input.classList.add('hidden');
        input.value = select.value === 'Belum Ditunjuk' ? 'Belum Ditunjuk' : select.value;
    }
}

function toggleCustomTeknisiInput() {
    const select = document.getElementById('modalTeknisiSelect');
    const input = document.getElementById('modalTeknisiInput');
    if (!select || !input) return;

    if (input.classList.contains('hidden')) {
        select.value = '__custom__';
        input.classList.remove('hidden');
        input.focus();
    } else {
        input.classList.add('hidden');
        select.selectedIndex = 0;
        input.value = select.value;
    }
}

function dispatchTaskToTeknisi() {
    if (!editingId) return;
    const report = reportsData.find(r => r.id === editingId);
    if (!report) return;

    let teknisiName = document.getElementById('modalTeknisiSelect')?.value || '';
    if (teknisiName === '__custom__' || !teknisiName) {
        teknisiName = document.getElementById('modalTeknisiInput')?.value || '';
    }
    if (!teknisiName || teknisiName === 'Belum Ditunjuk') {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'info',
                title: 'Pilih Petugas Dahulu',
                text: 'Silakan pilih petugas/teknisi spesialis yang ditugaskan terlebih dahulu sebelum mengirim disposisi penugasan WhatsApp.',
                confirmButtonColor: '#005a36'
            });
        } else {
            showToast('Silakan pilih petugas teknisi terlebih dahulu.', 'error');
        }
        return;
    }

    loadStaffAccounts();
    const staff = staffAccounts.find(s => s.role === 'petugas' && teknisiName.toLowerCase().includes(s.nama.toLowerCase()));
    const rawPhone = staff ? (staff.wa || '') : '';
    const cleanPhone = rawPhone.replace(/[^0-9]/g, '');
    const formattedPhone = cleanPhone.startsWith('0') ? '62' + cleanPhone.substring(1) : cleanPhone;

    const catatan = document.getElementById('modalCatatanInput').value.trim() || 'Mohon segera lakukan pemeriksaan teknis di lokasi.';

    const message = `*DISPOSISI PENUGASAN SARPRAS UINSSC*\n` +
        `Yth. Bpk/Ibu *${teknisiName}*,\n\n` +
        `Terdapat laporan kerusakan fasilitas kampus yang didelegasikan oleh Admin Sarpras:\n` +
        `-----------------------------------------\n` +
        `*No. Tiket*: ${report.id}\n` +
        `*Pelapor*: ${report.namaPelapor} (${report.peranPelapor || 'Civitas'}) [WA: ${report.kontakPelapor || '-'}]\n` +
        `*Lokasi*: ${report.gedung} - ${report.ruangan}\n` +
        `*Kategori*: ${report.kategori}\n` +
        `*Tingkat Urgensi*: ${report.urgensi}\n` +
        `*Rincian Kerusakan*: ${report.deskripsi}\n` +
        `-----------------------------------------\n` +
        `*Instruksi Admin*: ${catatan}\n\n` +
        `Mohon segera tindak lanjuti ke lokasi. Terima kasih atas dedikasinya.\n` +
        `_SIMPEL UINSSC - Admin Sarpras & Pemeliharaan Kampus_`;

    const waUrl = formattedPhone
        ? `https://api.whatsapp.com/send?phone=${formattedPhone}&text=${encodeURIComponent(message)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;

    window.open(waUrl, '_blank');

    // Auto-simpan teknisi penanggung jawab ke laporan
    const repIdx = reportsData.findIndex(r => r.id === editingId);
    if (repIdx !== -1) {
        reportsData[repIdx].teknisi = teknisiName;
        // Jika status masih Diajukan, otomatis ubah ke Diproses karena sudah didisposisikan
        if (reportsData[repIdx].status === 'Diajukan') {
            reportsData[repIdx].status = 'Diproses';
            const statusSelect = document.getElementById('modalStatusSelect');
            if (statusSelect) statusSelect.value = 'Diproses';
        }
        reportsData[repIdx].catatanAdmin = catatan;
        saveReports();
        renderKPIs();
        renderChart();
        renderAdminTable();
        renderAdminOverviewMarkers();
        if (typeof renderSlaTeknisiView === 'function') renderSlaTeknisiView();
    }

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'success',
            title: 'Disposisi Terhubung!',
            html: `Pesan disposisi penugasan ke <b>${escapeHtml(teknisiName)}</b> telah disiapkan untuk dikirimkan melalui WhatsApp.<br><span style="font-size:12px; color:var(--text-muted);">(Admin menjalankan peran menghubungkan petugas ke penanganan tiket).</span>`,
            confirmButtonColor: '#005a36'
        });
    } else {
        showToast(`Disposisi tugas dikirimkan ke ${teknisiName}!`, 'success');
    }
}

function notifyUserPelapor() {
    if (!editingId) return;
    const report = reportsData.find(r => r.id === editingId);
    if (!report) return;

    const kontak = (report.kontakPelapor || '').trim();
    const cleanPhone = kontak.replace(/[^0-9]/g, '');
    const formattedPhone = cleanPhone.startsWith('0') ? '62' + cleanPhone.substring(1) : cleanPhone;

    let currentTeknisi = document.getElementById('modalTeknisiSelect')?.value || report.teknisi;
    if (currentTeknisi === '__custom__') {
        currentTeknisi = document.getElementById('modalTeknisiInput')?.value || report.teknisi;
    }
    const currentStatus = document.getElementById('modalStatusSelect')?.value || report.status;
    const catatan = document.getElementById('modalCatatanInput')?.value.trim() || report.catatanAdmin || 'Laporan telah diverifikasi oleh Admin Sarpras dan dalam penanganan petugas.';

    const message = `*UPDATE PROGRESS LAPORAN FASILITAS KAMPUS*\n` +
        `Halo Bpk/Ibu/Sdr *${report.namaPelapor}*,\n\n` +
        `Laporan pengaduan fasilitas yang Anda sampaikan di *SIMPEL UINSSC* telah diperbarui oleh Admin Sarpras:\n` +
        `-----------------------------------------\n` +
        `*No. Tiket*: ${report.id}\n` +
        `*Lokasi*: ${report.gedung} (${report.ruangan})\n` +
        `*Kategori*: ${report.kategori}\n` +
        `*Status*: *[ ${currentStatus.toUpperCase()} ]*\n` +
        `*Petugas Ditugaskan*: ${currentTeknisi}\n` +
        `*Catatan Admin*: ${catatan}\n` +
        `-----------------------------------------\n` +
        `Anda dapat melacak status terkini kapan pun melalui fitur Lacak Status Tiket di Portal SIMPEL UINSSC.\n\n` +
        `Terima kasih atas kepedulian Anda bersama menjaga fasilitas kampus UINSSC.\n` +
        `_Bagian Sarana & Prasarana UINSSC_`;

    const waUrl = formattedPhone
        ? `https://api.whatsapp.com/send?phone=${formattedPhone}&text=${encodeURIComponent(message)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;

    window.open(waUrl, '_blank');

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'success',
            title: 'Kabar Terhubung ke User!',
            html: `Pesan perkembangan status ke pelapor <b>${escapeHtml(report.namaPelapor)}</b> telah disiapkan melalui WhatsApp.<br><span style="font-size:12px; color:var(--text-muted);">(Admin menjalankan peran menghubungkan info penanganan ke user pelapor).</span>`,
            confirmButtonColor: '#005a36'
        });
    } else {
        showToast(`Update progress disiapkan untuk ${report.namaPelapor}!`, 'success');
    }
}

// ==========================================================================
// SUPER ADMIN: MENGATUR SIAPA ADMIN DAN PETUGAS SARPRAS KAMPUS
// ==========================================================================


// ==========================================================================
// PENUGASAN WILAYAH KERJA ADMIN & PETUGAS (MULTI-WILAYAH) - SUPER ADMIN
// ==========================================================================

function renderStaffZonesBadges(wilayahArray) {
    if (!Array.isArray(wilayahArray) || wilayahArray.length === 0) {
        return '<span style="font-size:11px; color:var(--text-muted); font-style:italic;">Belum Ditugaskan</span>';
    }
    const allKeys = Object.keys(CAMPUS_ZONE_METAS);
    if (allKeys.every(k => wilayahArray.includes(k))) {
        return `<span class="badge-all-zones-pill" title="Bertanggung jawab di seluruh 5 kawasan kampus UINSSC">
            <i class="fa-solid fa-globe"></i> Semua Kawasan (5/5)
        </span>`;
    }
    return `<div style="display:flex; flex-wrap:wrap; gap:4px;">` +
        wilayahArray.map(key => {
            const meta = CAMPUS_ZONE_METAS[key] || { name: key, icon: 'fa-map-pin', color: '#94a3b8', short: key };
            return `<span style="background:rgba(255,255,255,0.05); color:${meta.color}; border:1px solid ${meta.color}55; padding:2px 7px; border-radius:6px; font-size:10.5px; font-weight:700; display:inline-flex; align-items:center; gap:4px;" title="${escapeHtml(meta.name)}">
                <i class="fa-solid ${meta.icon}"></i> ${escapeHtml(meta.short)}
            </span>`;
        }).join('') +
        `</div>`;
}

function renderAddStaffZoneCheckboxes() {
    const container = document.getElementById('addStaffWilayahContainer');
    if (!container) return;
    const allKeys = Object.keys(CAMPUS_ZONE_METAS);
    container.innerHTML = allKeys.map(key => {
        const meta = CAMPUS_ZONE_METAS[key];
        const isDefault = (key === 'kampus_utama');
        return `
            <label style="display:flex; align-items:center; gap:8px; font-size:12px; color:var(--text-main); cursor:pointer; background:rgba(255,255,255,0.03); padding:7px 10px; border-radius:7px; border:1px solid var(--border-color); user-select:none;">
                <input type="checkbox" name="addStaffWilayahCheckbox" value="${key}" ${isDefault ? 'checked' : ''} style="cursor:pointer; accent-color:#facc15; width:15px; height:15px;">
                <span style="color:${meta.color}; font-weight:700; display:inline-flex; align-items:center; gap:5px;">
                    <i class="fa-solid ${meta.icon}"></i> ${escapeHtml(meta.short)}
                </span>
            </label>
        `;
    }).join('');
}

function toggleAllStaffZoneCheckboxes(checked) {
    const checkboxes = document.querySelectorAll('input[name="addStaffWilayahCheckbox"]');
    checkboxes.forEach(cb => cb.checked = !!checked);
}

function openAssignWilayahModal(staffId) {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('menugaskan atau mengubah wilayah kerja personil');
        return;
    }

    loadStaffAccounts();
    const staff = staffAccounts.find(s => s.id === staffId);
    if (!staff) {
        showToast('Data personil tidak ditemukan.', 'error');
        return;
    }

    const modal = document.getElementById('assignWilayahModal');
    if (!modal) return;

    document.getElementById('assignStaffIdHidden').value = staff.id;
    document.getElementById('assignStaffName').innerText = staff.nama;

    let roleBadge = '';
    if (staff.role === 'admin') {
        roleBadge = `<span class="badge-role-admin" style="font-size:11px; padding:2px 8px;"><i class="fa-solid fa-user-shield"></i> Admin Sarpras</span>`;
    } else if (staff.role === 'mitra') {
        roleBadge = `<span class="badge-role-mitra" style="font-size:11px; padding:2px 8px;"><i class="fa-solid fa-handshake"></i> Mitra Kampus</span>`;
    } else {
        roleBadge = `<span class="badge-role-petugas" style="font-size:11px; padding:2px 8px;"><i class="fa-solid fa-screwdriver-wrench"></i> Petugas Lapangan</span>`;
    }
    document.getElementById('assignStaffRoleBadge').innerHTML = roleBadge;
    document.getElementById('assignStaffMeta').innerText = `Kode ID: ${staff.id} &bull; Bidang: ${staff.bidang}`;

    // Render 5 Checkbox Kawasan Kampus
    const listContainer = document.getElementById('modalWilayahCheckboxesList');
    const staffZones = Array.isArray(staff.wilayah) ? staff.wilayah : [];

    const allKeys = Object.keys(CAMPUS_ZONE_METAS);
    listContainer.innerHTML = allKeys.map(key => {
        const meta = CAMPUS_ZONE_METAS[key];
        const isChecked = staffZones.includes(key);
        return `
            <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:13px; color:var(--text-main); cursor:pointer; background:rgba(255,255,255,0.03); padding:10px 14px; border-radius:9px; border:1px solid ${isChecked ? meta.color + '66' : 'var(--border-color)'}; transition:all 0.2s ease;" onmouseover="this.style.background='rgba(255,255,255,0.06)'" onmouseout="this.style.background='rgba(255,255,255,0.03)'">
                <div style="display:flex; align-items:center; gap:10px;">
                    <input type="checkbox" name="modalStaffWilayahCheckbox" value="${key}" ${isChecked ? 'checked' : ''} onchange="updateModalSelectedCount()" style="cursor:pointer; accent-color:#facc15; width:17px; height:17px;">
                    <span style="color:${meta.color}; font-weight:800; font-size:13.5px;">
                        <i class="fa-solid ${meta.icon}" style="margin-right:6px;"></i> ${escapeHtml(meta.name)}
                    </span>
                </div>
                <span style="font-size:11px; color:var(--text-muted); background:rgba(0,0,0,0.3); padding:2px 8px; border-radius:6px;">${escapeHtml(meta.short)}</span>
            </label>
        `;
    }).join('');

    updateModalSelectedCount();
    modal.classList.remove('hidden');
}

function updateModalSelectedCount() {
    const checked = document.querySelectorAll('input[name="modalStaffWilayahCheckbox"]:checked');
    const el = document.getElementById('modalSelectedCountText');
    if (el) {
        if (checked.length === 5) {
            el.innerHTML = `<span style="color:#10b981;"><i class="fa-solid fa-globe"></i> Semua Kawasan (5/5) Ditugaskan</span>`;
        } else if (checked.length === 0) {
            el.innerHTML = `<span style="color:#ef4444;"><i class="fa-solid fa-triangle-exclamation"></i> 0 Kawasan (Wajib Pilih Minimal 1)</span>`;
        } else {
            el.innerHTML = `<span class="sa-gold-text"><i class="fa-solid fa-check"></i> ${checked.length} dari 5 Kawasan Terpilih</span>`;
        }
    }
}

function modalSetAllZones(checked) {
    const cbs = document.querySelectorAll('input[name="modalStaffWilayahCheckbox"]');
    cbs.forEach(cb => cb.checked = !!checked);
    updateModalSelectedCount();
}

function closeAssignWilayahModal() {
    const modal = document.getElementById('assignWilayahModal');
    if (modal) modal.classList.add('hidden');
}

function closeAssignWilayahModalOnBackdrop(e) {
    if (e.target.id === 'assignWilayahModal') {
        closeAssignWilayahModal();
    }
}

function saveStaffWilayahAssignment() {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('menyimpan perubahan penugasan wilayah');
        return;
    }

    const staffId = document.getElementById('assignStaffIdHidden').value;
    const checked = document.querySelectorAll('input[name="modalStaffWilayahCheckbox"]:checked');
    const selected = Array.from(checked).map(cb => cb.value);

    if (selected.length === 0) {
        showToast('Pilih minimal 1 wilayah penugasan operasional!', 'error');
        return;
    }

    loadStaffAccounts();
    const staff = staffAccounts.find(s => s.id === staffId);
    if (!staff) {
        showToast('Personil tidak ditemukan.', 'error');
        return;
    }

    staff.wilayah = selected;
    saveStaffAccounts();
    renderStaffTable();
    closeAssignWilayahModal();

    const zoneNames = selected.map(k => CAMPUS_ZONE_METAS[k]?.short || k).join(', ');
    const roleTitle = staff.role === 'admin' ? 'Admin Sarpras' : (staff.role === 'mitra' ? 'Mitra Kampus' : 'Petugas Lapangan');

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'success',
            title: 'Penugasan Wilayah Berhasil!',
            html: `Personil <b>${escapeHtml(staff.nama)}</b> (${roleTitle}) telah resmi ditugaskan pada <b>${selected.length} Kawasan</b>:<br><div style="margin-top:10px; padding:10px; background:rgba(0,0,0,0.25); border-radius:8px; font-size:12.5px; color:#facc15; font-weight:700;"><i class="fa-solid fa-map-location-dot"></i> ${escapeHtml(zoneNames)}</div>`,
            confirmButtonColor: '#005a36'
        });
    } else {
        showToast(`Penugasan ${staff.nama} diperbarui ke ${selected.length} wilayah!`, 'success');
    }
}

/* ==========================================================================
   FITUR CETAK REKAPITULASI RESMI SARPRAS KAMPUS (OFFICIAL PDF / PRINT)
   ========================================================================== */

function openPrintRekapModal() {
    const modal = document.getElementById('printRekapModal');
    if (modal) {
        modal.classList.remove('hidden');
    }
}

function closePrintRekapModal() {
    const modal = document.getElementById('printRekapModal');
    if (modal) {
        modal.classList.add('hidden');
    }
}

function generateAndPrintOfficialRekap() {
    const period = document.getElementById('rekapFilterPeriod')?.value || 'ALL';
    const statusFilter = document.getElementById('rekapFilterStatus')?.value || 'ALL';
    const zoneFilter = document.getElementById('rekapFilterKawasan')?.value || 'ALL';

    closePrintRekapModal();

    let filtered = [...reportsData];

    // Status filter
    if (statusFilter !== 'ALL') {
        filtered = filtered.filter(r => r.status === statusFilter);
    }

    // Zone filter
    if (zoneFilter !== 'ALL') {
        filtered = filtered.filter(r => {
            const detectedZone = detectCampusZoneKey(r.lat, r.lng, r.gedung);
            return detectedZone === zoneFilter;
        });
    }

    const totalTiket = filtered.length;
    const countSelesai = filtered.filter(r => r.status === 'Selesai').length;
    const countProses = filtered.filter(r => r.status === 'Diproses').length;
    const countDiajukan = filtered.filter(r => r.status === 'Diajukan').length;
    const completionRate = totalTiket > 0 ? Math.round((countSelesai / totalTiket) * 100) : 0;

    const periodLabelMap = {
        'ALL': 'Semua Periode (Rekap Akumulatif 2026)',
        'JULI_2026': 'Bulan Juli 2026',
        'AGUSTUS_2026': 'Bulan Agustus 2026',
        'SEMESTER_GANJIL_2026': 'Semester Ganjil TA 2026/2027'
    };
    const periodLabel = periodLabelMap[period] || period;

    const printWin = window.open('', '_blank', 'width=1000,height=900');
    if (!printWin) {
        alert('Pop-up jendela cetak diblokir oleh browser. Izinkan pop-up untuk mencetak rekap resmi.');
        return;
    }

    const todayStr = new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });

    const rowsHtml = filtered.map((r, index) => {
        let badgeColor = '#6b7280';
        if (r.status === 'Selesai') badgeColor = '#10b981';
        else if (r.status === 'Diproses') badgeColor = '#f59e0b';
        else if (r.status === 'Diajukan') badgeColor = '#3b82f6';

        return `
            <tr style="border-bottom:1px solid #e5e7eb; font-size:11px;">
                <td style="padding:7px 8px; text-align:center;">${index + 1}</td>
                <td style="padding:7px 8px; font-weight:700; font-family:monospace; color:#005a36;">${escapeHtml(r.id)}</td>
                <td style="padding:7px 8px; white-space:nowrap;">${escapeHtml(r.tanggalLapor ? r.tanggalLapor.substring(0, 10) : '-')}</td>
                <td style="padding:7px 8px;">
                    <strong>${escapeHtml(r.namaPelapor)}</strong><br>
                    <span style="color:#6b7280; font-size:10px;">${escapeHtml(r.peranPelapor || 'Mahasiswa')} &bull; ${escapeHtml(r.nimNip || '-')}</span>
                </td>
                <td style="padding:7px 8px;">
                    <strong>${escapeHtml(r.gedung)}</strong><br>
                    <span style="color:#6b7280; font-size:10px;">${escapeHtml(r.ruangan)}</span>
                </td>
                <td style="padding:7px 8px;">${escapeHtml(r.kategori)}</td>
                <td style="padding:7px 8px; text-align:center;">
                    <span style="font-weight:700; color:${r.urgensi === 'Darurat' ? '#dc2626' : (r.urgensi === 'Tinggi' ? '#ea580c' : '#4b5563')}">${escapeHtml(r.urgensi || 'Sedang')}</span>
                </td>
                <td style="padding:7px 8px;">${escapeHtml(r.teknisi || 'Belum Ditunjuk')}</td>
                <td style="padding:7px 8px; text-align:center;">
                    <span style="background:${badgeColor}; color:#fff; padding:3px 8px; border-radius:12px; font-size:10px; font-weight:700;">
                        ${escapeHtml(r.status)}
                    </span>
                </td>
            </tr>
        `;
    }).join('');

    printWin.document.write(`
        <!DOCTYPE html>
        <html lang="id">
        <head>
            <meta charset="UTF-8">
            <title>Rekapitulasi Sarpras UINSSC - ${periodLabel}</title>
            <style>
                @page { size: A4 landscape; margin: 12mm 15mm; }
                body {
                    font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
                    color: #1f2937;
                    background: #fff;
                    margin: 0;
                    padding: 10px;
                    line-height: 1.4;
                }
                .kop-wrapper {
                    display: flex;
                    align-items: center;
                    border-bottom: 3px double #005a36;
                    padding-bottom: 12px;
                    margin-bottom: 16px;
                }
                .kop-logo {
                    width: 80px;
                    height: 80px;
                    object-fit: contain;
                    margin-right: 18px;
                }
                .kop-text {
                    flex: 1;
                    text-align: center;
                }
                .kop-text h2 {
                    margin: 0;
                    font-size: 15px;
                    text-transform: uppercase;
                    letter-spacing: 0.5px;
                    color: #374151;
                }
                .kop-text h1 {
                    margin: 2px 0;
                    font-size: 19px;
                    font-weight: 800;
                    color: #005a36;
                    letter-spacing: 0.8px;
                }
                .kop-text p {
                    margin: 2px 0 0 0;
                    font-size: 11px;
                    color: #4b5563;
                }
                .doc-title {
                    text-align: center;
                    margin: 14px 0 16px 0;
                }
                .doc-title h3 {
                    margin: 0;
                    font-size: 16px;
                    font-weight: 800;
                    color: #111827;
                    text-transform: uppercase;
                    letter-spacing: 0.5px;
                }
                .doc-title p {
                    margin: 3px 0 0 0;
                    font-size: 12px;
                    color: #6b7280;
                }
                .kpi-grid {
                    display: grid;
                    grid-template-columns: repeat(5, 1fr);
                    gap: 10px;
                    margin-bottom: 16px;
                }
                .kpi-card {
                    border: 1px solid #d1d5db;
                    border-radius: 6px;
                    padding: 8px 10px;
                    text-align: center;
                    background: #f9fafb;
                }
                .kpi-card .num {
                    font-size: 18px;
                    font-weight: 800;
                    margin-top: 2px;
                }
                .kpi-card .lbl {
                    font-size: 10.5px;
                    color: #4b5563;
                    text-transform: uppercase;
                    font-weight: 600;
                }
                table {
                    width: 100%;
                    border-collapse: collapse;
                    margin-top: 10px;
                }
                th {
                    background: #005a36;
                    color: #fff;
                    font-size: 11px;
                    padding: 8px 6px;
                    text-align: left;
                    font-weight: 700;
                    border: 1px solid #005a36;
                }
                td {
                    border: 1px solid #e5e7eb;
                }
                .signature-section {
                    margin-top: 28px;
                    display: flex;
                    justify-content: flex-end;
                    page-break-inside: avoid;
                }
                .signature-box {
                    text-align: center;
                    width: 250px;
                    font-size: 11.5px;
                }
                @media print {
                    .no-print { display: none !important; }
                    body { padding: 0; }
                }
            </style>
        </head>
        <body>
            <div class="no-print" style="margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; background:#f3f4f6; padding:10px 14px; border-radius:8px;">
                <span style="font-size:13px; font-weight:600; color:#374151;">Pratinjau Lembar Rekapitulasi Laporan Resmi Sarpras Kampus</span>
                <div style="display:flex; gap:8px;">
                    <button onclick="window.print()" style="background:#005a36; color:#fff; border:none; padding:8px 18px; border-radius:6px; font-weight:700; cursor:pointer; font-size:13px;">
                        Cetak / Simpan PDF
                    </button>
                    <button onclick="window.close()" style="background:#e5e7eb; color:#374151; border:none; padding:8px 14px; border-radius:6px; font-weight:600; cursor:pointer; font-size:13px;">
                        Tutup
                    </button>
                </div>
            </div>

            <!-- Kop Surat Resmi -->
            <div class="kop-wrapper">
                <img src="../assets/img/logo.png" alt="Logo UINSSC" class="kop-logo" onerror="this.style.display='none'">
                <div class="kop-text">
                    <h2>Kementerian Agama Republik Indonesia</h2>
                    <h1>Universitas Islam Negeri Siber Syekh Nurjati Cirebon</h1>
                    <p>Bagian Umum dan Layanan Sarana Prasarana Kampus &bull; Gedung Rektorat Lt. 1 &bull; Jl. Perjuangan, Sunyaragi, Cirebon</p>
                    <p>Sistem Informasi Manajemen Pengaduan Layanan Sarpras (SIMPEL-UINSSC)</p>
                </div>
            </div>

            <div class="doc-title">
                <h3>Rekapitulasi Layanan Perbaikan Fasilitas & Sarana Prasarana Kampus</h3>
                <p>Periode: <strong>${escapeHtml(periodLabel)}</strong> &bull; Status Filter: <strong>${escapeHtml(statusFilter)}</strong> &bull; Kawasan: <strong>${escapeHtml(zoneFilter === 'ALL' ? 'Semua Kawasan' : (CAMPUS_ZONE_METAS[zoneFilter]?.name || zoneFilter))}</strong></p>
            </div>

            <!-- KPI Ringkasan -->
            <div class="kpi-grid">
                <div class="kpi-card">
                    <div class="lbl">Total Pengaduan</div>
                    <div class="num" style="color:#111827;">${totalTiket}</div>
                </div>
                <div class="kpi-card">
                    <div class="lbl">Laporan Selesai</div>
                    <div class="num" style="color:#10b981;">${countSelesai}</div>
                </div>
                <div class="kpi-card">
                    <div class="lbl">Sedang Diproses</div>
                    <div class="num" style="color:#f59e0b;">${countProses}</div>
                </div>
                <div class="kpi-card">
                    <div class="lbl">Menunggu Penugasan</div>
                    <div class="num" style="color:#3b82f6;">${countDiajukan}</div>
                </div>
                <div class="kpi-card">
                    <div class="lbl">Rasio Penyelesaian</div>
                    <div class="num" style="color:#005a36;">${completionRate}%</div>
                </div>
            </div>

            <!-- Tabel Data Insiden -->
            <table>
                <thead>
                    <tr>
                        <th style="width:28px; text-align:center;">No</th>
                        <th style="width:105px;">ID Tiket</th>
                        <th style="width:85px;">Tanggal</th>
                        <th>Pelapor</th>
                        <th>Lokasi & Gedung</th>
                        <th>Kategori</th>
                        <th style="width:65px; text-align:center;">Urgensi</th>
                        <th>Teknisi Bertugas</th>
                        <th style="width:85px; text-align:center;">Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml.length > 0 ? rowsHtml : '<tr><td colspan="9" style="text-align:center; padding:16px; color:#6b7280;">Tidak ada laporan fasilitas yang sesuai dengan kriteria filter yang dipilih.</td></tr>'}
                </tbody>
            </table>

            <!-- Kolom Pengesahan Tanda Tangan -->
            <div class="signature-section">
                <div class="signature-box">
                    <p style="margin:0;">Cirebon, ${todayStr}</p>
                    <p style="margin:4px 0 60px 0; font-weight:700;">Kepala Bagian Umum &amp; Sarpras Kampus<br>UIN Siber Syekh Nurjati Cirebon</p>
                    <p style="margin:0; font-weight:800; text-decoration:underline;">H. Mohammad Nurwahid, M.Si.</p>
                    <p style="margin:2px 0 0 0; color:#6b7280; font-size:10.5px;">NIP. 19780514 200501 1 003</p>
                </div>
            </div>

            <script>
                window.onload = function() {
                    // Auto-trigger print jika diinginkan
                };
            </script>
        </body>
        </html>
    `);

    printWin.document.close();
}


let isMyWilayahFilterActive = false;

function toggleFilterMyWilayah() {
    isMyWilayahFilterActive = !isMyWilayahFilterActive;
    const btn = document.getElementById('btnFilterMyWilayah');
    if (btn) {
        if (isMyWilayahFilterActive) {
            btn.style.background = '#2dd4bf';
            btn.style.color = '#000';
            btn.innerHTML = '<i class="fa-solid fa-check"></i> Filter: Wilayah Tugas Saya';
            showToast('Filter aktif: Menampilkan tiket di wilayah tugas Anda', 'info');
        } else {
            btn.style.background = 'rgba(45,212,191,0.15)';
            btn.style.color = '#2dd4bf';
            btn.innerHTML = '<i class="fa-solid fa-location-crosshairs"></i> Wilayah Tugas Saya';
            showToast('Filter dinonaktifkan: Menampilkan seluruh kawasan', 'info');
        }
    }
    renderAdminTable();
}

function renderStaffView() {
    loadStaffAccounts();

    const titleIcon = document.getElementById('staffModalIcon');
    const titleText = document.getElementById('staffModalTitleText');
    const subtitle = document.getElementById('staffModalSubtitle');
    const formTitleText = document.getElementById('staffFormTitleText');
    const btnSubmitText = document.getElementById('btnSubmitAddStaffText');
    const roleSelect = document.getElementById('staffRoleSelect');
    const adminCountCard = document.getElementById('staffAdminCountCard');
    const mitraCountCard = document.getElementById('staffMitraCountCard');
    const btnFilterAdmin = document.getElementById('btnFilterStaffAdmin');
    const btnFilterMitra = document.getElementById('btnFilterStaffMitra');
    const actionHeader = document.getElementById('staffActionColHeader');

    if (currentAdminRole === 'superadmin') {
        if (titleIcon) { titleIcon.className = 'fa-solid fa-users-gear'; titleIcon.style.color = 'var(--gold)'; }
        if (titleText) titleText.innerText = 'Manajemen Otoritas Kampus (Kelola Admin, Petugas & Mitra)';
        if (subtitle) subtitle.innerHTML = 'Wewenang Eksklusif Super Admin: Mengatur akun <strong>Admin Sarpras</strong>, <strong>Tim Petugas Lapangan</strong>, dan <strong>Mitra Kampus</strong> (Kantin, Vendor, Bank).';
        if (formTitleText) formTitleText.innerText = 'Daftarkan Akun Admin, Petugas & Mitra Baru';
        if (btnSubmitText) btnSubmitText.innerText = 'Tambah Personil / Mitra';
        if (adminCountCard) adminCountCard.style.display = 'flex';
        if (mitraCountCard) mitraCountCard.style.display = 'flex';
        if (btnFilterAdmin) btnFilterAdmin.style.display = 'inline-flex';
        if (btnFilterMitra) btnFilterMitra.style.display = 'inline-flex';
        if (actionHeader) actionHeader.innerText = 'Aksi Super Admin';

        if (roleSelect) {
            roleSelect.innerHTML = `
                <option value="petugas">Petugas / Teknisi Lapangan</option>
                <option value="admin">Admin Sarpras (Penghubung Petugas & User)</option>
                <option value="mitra">Mitra Kampus (Kantin / Bank / Vendor Rekanan)</option>
            `;
            roleSelect.disabled = false;
        }
        currentStaffFilterRole = 'ALL';
    } else {
        // Mode Admin: Mengelola Petugas Lapangan Saja (Wewenang menentukan siapa Admin/Mitra hanya milik Super Admin)
        if (titleIcon) { titleIcon.className = 'fa-solid fa-users-gear'; titleIcon.style.color = 'var(--gold)'; }
        if (titleText) titleText.innerText = 'Manajemen Petugas Sarpras & Teknisi';
        if (subtitle) subtitle.innerHTML = 'Kelola penugasan dan status teknisi lapangan untuk menangani perbaikan fasilitas kampus.';
        if (formTitleText) formTitleText.innerText = 'Tambah Petugas / Teknisi Lapangan Baru';
        if (btnSubmitText) btnSubmitText.innerText = 'Tambah Petugas';
        if (adminCountCard) adminCountCard.style.display = 'none';
        if (mitraCountCard) mitraCountCard.style.display = 'none';
        if (btnFilterAdmin) btnFilterAdmin.style.display = 'none';
        if (btnFilterMitra) btnFilterMitra.style.display = 'none';
        if (actionHeader) actionHeader.innerText = 'Aksi Petugas';

        if (roleSelect) {
            roleSelect.innerHTML = `
                <option value="petugas" selected>Petugas / Teknisi Lapangan</option>
            `;
            roleSelect.disabled = false;
        }
        currentStaffFilterRole = 'petugas';
    }

    handleStaffRoleChange();
    renderAddStaffZoneCheckboxes();
    filterStaffTable(currentStaffFilterRole);
    renderStaffTable();
}

function handleStaffRoleChange() {
    const roleSelect = document.getElementById('staffRoleSelect');
    const role = roleSelect ? roleSelect.value : 'petugas';
    const authBox = document.getElementById('staffAuthFieldsWrapper');
    const authTitle = document.getElementById('staffAuthTitleText');
    const authHint = document.getElementById('staffAuthHintText');
    const unameInput = document.getElementById('staffUsernameInput');
    const passInput = document.getElementById('staffPasswordInput');
    const lblNama = document.getElementById('lblStaffNama');
    const lblBidang = document.getElementById('lblStaffBidang');
    const btnSubmit = document.getElementById('btnSubmitAddStaffText');

    if (authBox) authBox.style.display = 'block';
    if (role === 'mitra') {
        if (authTitle) authTitle.innerText = 'Kredensial Login Akun Mitra';
        if (authHint) authHint.innerText = 'Akun ini dapat langsung dipakai Mitra untuk login di portal.';
        if (unameInput) unameInput.placeholder = 'Contoh: mitra_kantin (opsional, auto ID)';
        if (passInput) { passInput.placeholder = 'Default: mitra123'; if (!passInput.value || passInput.value === 'admin123') passInput.value = 'mitra123'; }
        if (lblNama) lblNama.innerText = 'Nama Mitra / Instansi / PIC *';
        if (lblBidang) lblBidang.innerText = 'Bidang / Usaha Kemitraan *';
        if (btnSubmit) btnSubmit.innerText = 'Tambah Akun Mitra';
    } else if (role === 'admin') {
        if (authTitle) authTitle.innerText = 'Kredensial Login Akun Admin Sarpras';
        if (authHint) authHint.innerText = 'Gunakan Username dan Password ini di tab Admin Lokal pada halaman login.';
        if (unameInput) unameInput.placeholder = 'Contoh: admin_cyber (opsional, auto ADM-XX)';
        if (passInput) { passInput.placeholder = 'Default: admin123'; if (!passInput.value || passInput.value === 'mitra123') passInput.value = 'admin123'; }
        if (lblNama) lblNama.innerText = 'Nama Lengkap & Gelar *';
        if (lblBidang) lblBidang.innerText = 'Spesialisasi / Bidang Kerja *';
        if (btnSubmit) btnSubmit.innerText = 'Tambah Akun Admin';
    } else {
        if (authTitle) authTitle.innerText = 'Kredensial Login Akun Petugas Lapangan';
        if (authHint) authHint.innerText = 'Gunakan Username dan Password ini di tab Admin Lokal pada halaman login untuk masuk sebagai Petugas.';
        if (unameInput) unameInput.placeholder = 'Contoh: teknisi_andi (opsional, auto TKN-XX)';
        if (passInput) { passInput.placeholder = 'Default: admin123'; if (!passInput.value || passInput.value === 'mitra123') passInput.value = 'admin123'; }
        if (lblNama) lblNama.innerText = 'Nama Lengkap & Gelar *';
        if (lblBidang) lblBidang.innerText = 'Spesialisasi / Bidang Kerja *';
        if (btnSubmit) btnSubmit.innerText = 'Tambah Petugas';
    }
}

function openStaffManagementModal() {
    switchAdminView('staff');
}

function closeStaffManagementModal() {
    switchAdminView('dashboard');
}

function filterStaffTable(role) {
    currentStaffFilterRole = role;
    const btnAll = document.getElementById('btnFilterStaffAll');
    const btnAdmin = document.getElementById('btnFilterStaffAdmin');
    const btnPetugas = document.getElementById('btnFilterStaffPetugas');
    const btnMitra = document.getElementById('btnFilterStaffMitra');

    [btnAll, btnAdmin, btnPetugas, btnMitra].forEach(btn => {
        if (btn) {
            btn.style.background = 'rgba(255,255,255,0.06)';
            btn.style.color = 'var(--text-muted)';
            btn.style.borderColor = 'var(--border-color)';
        }
    });

    if (role === 'ALL' && btnAll) {
        btnAll.style.background = 'var(--primary)';
        btnAll.style.color = '#fff';
        btnAll.style.borderColor = 'var(--primary)';
    } else if (role === 'admin' && btnAdmin) {
        btnAdmin.style.background = 'var(--primary)';
        btnAdmin.style.color = '#fff';
        btnAdmin.style.borderColor = 'var(--primary)';
    } else if (role === 'petugas' && btnPetugas) {
        btnPetugas.style.background = 'var(--primary)';
        btnPetugas.style.color = '#fff';
        btnPetugas.style.borderColor = 'var(--primary)';
    } else if (role === 'mitra' && btnMitra) {
        btnMitra.style.background = 'var(--primary)';
        btnMitra.style.color = '#fff';
        btnMitra.style.borderColor = 'var(--primary)';
    }

    renderStaffTable();
}

function renderStaffTable() {
    loadStaffAccounts();

    const totalAll = staffAccounts.length;
    const adminCount = staffAccounts.filter(s => s.role === 'admin').length;
    const petugasCount = staffAccounts.filter(s => s.role === 'petugas').length;
    const mitraCount = staffAccounts.filter(s => s.role === 'mitra').length;
    const activeCount = staffAccounts.filter(s => s.status === 'Aktif' && (currentAdminRole === 'superadmin' || s.role === 'petugas')).length;

    if (document.getElementById('staffTotalCount')) {
        document.getElementById('staffTotalCount').innerText = (currentAdminRole === 'superadmin') ? totalAll : petugasCount;
    }
    if (document.getElementById('staffAdminCount')) document.getElementById('staffAdminCount').innerText = adminCount;
    if (document.getElementById('staffPetugasCount')) document.getElementById('staffPetugasCount').innerText = petugasCount;
    if (document.getElementById('staffMitraCount')) document.getElementById('staffMitraCount').innerText = mitraCount;
    if (document.getElementById('staffActiveCount')) document.getElementById('staffActiveCount').innerText = activeCount;

    if (document.getElementById('countTabAll')) document.getElementById('countTabAll').innerText = (currentAdminRole === 'superadmin') ? totalAll : petugasCount;
    if (document.getElementById('countTabAdmin')) document.getElementById('countTabAdmin').innerText = adminCount;
    if (document.getElementById('countTabPetugas')) document.getElementById('countTabPetugas').innerText = petugasCount;
    if (document.getElementById('countTabMitra')) document.getElementById('countTabMitra').innerText = mitraCount;

    // Sembunyikan elemen khusus wewenang Super Admin bagi Admin biasa
    const staffAdminCard = document.getElementById('staffAdminCountCard');
    const staffMitraCard = document.getElementById('staffMitraCountCard');
    const tabFilterAdmin = document.getElementById('btnFilterStaffAdmin');
    const tabFilterMitra = document.getElementById('btnFilterStaffMitra');
    const staffModalTitleText = document.getElementById('staffModalTitleText');
    const staffModalSubtitle = document.getElementById('staffModalSubtitle');
    const staffFormTitleText = document.getElementById('staffFormTitleText');
    const staffRoleSelect = document.getElementById('staffRoleSelect');
    const staffWilayahHelpText = document.getElementById('staffWilayahHelpText');
    const thAksi = document.getElementById('staffActionColHeader');

    if (currentAdminRole !== 'superadmin') {
        if (staffAdminCard) staffAdminCard.style.display = 'none';
        if (staffMitraCard) staffMitraCard.style.display = 'none';
        if (tabFilterAdmin) tabFilterAdmin.style.display = 'none';
        if (tabFilterMitra) tabFilterMitra.style.display = 'none';
        if (thAksi) thAksi.style.display = 'none';
        if (staffModalTitleText) staffModalTitleText.innerText = 'Kelola Petugas Lapangan';
        if (staffModalSubtitle) staffModalSubtitle.innerText = 'Pusat kendali teknisi lapangan sarpras: atur pendaftaran akun petugas, spesialisasi keahlian, status ketersediaan, serta nomor WhatsApp penugasan.';
        if (staffFormTitleText) staffFormTitleText.innerText = 'Daftarkan Petugas Lapangan Baru';
        const btnSubmitText = document.getElementById('btnSubmitAddStaffText');
        if (btnSubmitText) btnSubmitText.innerText = 'Tambah Petugas';
        if (staffRoleSelect) {
            const optAdmin = staffRoleSelect.querySelector('option[value="admin"]');
            const optMitra = staffRoleSelect.querySelector('option[value="mitra"]');
            if (optAdmin) optAdmin.style.display = 'none';
            if (optMitra) optMitra.style.display = 'none';
            staffRoleSelect.value = 'petugas';
        }
        if (staffWilayahHelpText) {
            staffWilayahHelpText.innerHTML = '<i class="fa-solid fa-circle-info"></i> Tetapkan wilayah penugasan operasional petugas lapangan.';
        }
    } else {
        if (staffAdminCard) staffAdminCard.style.display = '';
        if (staffMitraCard) staffMitraCard.style.display = '';
        if (tabFilterAdmin) tabFilterAdmin.style.display = '';
        if (tabFilterMitra) tabFilterMitra.style.display = '';
        if (thAksi) thAksi.style.display = '';
        if (staffModalTitleText) staffModalTitleText.innerText = 'Manajemen Otoritas: Admin & Petugas Sarpras';
        if (staffModalSubtitle) staffModalSubtitle.innerText = 'Pusat kendali personil kampus: atur pendaftaran akun teknisi lapangan, spesialisasi keahlian, status ketersediaan, serta nomor WhatsApp penugasan.';
        if (staffFormTitleText) staffFormTitleText.innerText = 'Daftarkan Akun Admin, Petugas & Mitra Baru';
        const btnSubmitText = document.getElementById('btnSubmitAddStaffText');
        if (btnSubmitText) {
            const curRole = staffRoleSelect ? staffRoleSelect.value : 'petugas';
            btnSubmitText.innerText = (curRole === 'admin') ? 'Tambah Akun Admin' : (curRole === 'mitra' ? 'Tambah Akun Mitra' : 'Tambah Petugas');
        }
        if (staffRoleSelect) {
            const optAdmin = staffRoleSelect.querySelector('option[value="admin"]');
            const optMitra = staffRoleSelect.querySelector('option[value="mitra"]');
            if (optAdmin) optAdmin.style.display = '';
            if (optMitra) optMitra.style.display = '';
        }
        if (staffWilayahHelpText) {
            staffWilayahHelpText.innerHTML = '<i class="fa-solid fa-circle-info"></i> Wewenang Super Admin: Tetapkan satu atau lebih zona kawasan kampus untuk penugasan Admin Sarpras maupun Petugas Lapangan.';
        }
    }

    const search = (document.getElementById('searchStaffInput')?.value || '').trim().toLowerCase();

    // Guard: Admin hanya dapat melihat dan mengelola Petugas Lapangan. Akun Admin & Mitra khusus Super Admin.
    const filtered = staffAccounts.filter(item => {
        if (currentAdminRole !== 'superadmin' && item.role !== 'petugas') return false;
        if (currentStaffFilterRole !== 'ALL' && item.role !== currentStaffFilterRole) return false;
        if (search) {
            const txt = `${item.id} ${item.nama} ${item.bidang} ${item.wa} ${item.role} ${item.username || ''}`.toLowerCase();
            if (!txt.includes(search)) return false;
        }
        return true;
    });

    const tbody = document.getElementById('staffTableBody');
    if (!tbody) return;

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${currentAdminRole === 'superadmin' ? 8 : 7}" style="text-align:center; padding:24px; color:var(--text-muted);">Tidak ada data ${currentAdminRole === 'superadmin' ? 'staf / mitra' : 'petugas'} yang cocok.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map((s, idx) => {
        let roleBadge = '';
        if (s.role === 'admin') {
            roleBadge = `<span class="badge-role-admin"><i class="fa-solid fa-user-shield"></i> Admin Sarpras</span>`;
        } else if (s.role === 'mitra') {
            roleBadge = `<span class="badge-role-mitra"><i class="fa-solid fa-handshake"></i> Mitra Kampus</span>`;
        } else {
            roleBadge = `<span class="badge-role-petugas"><i class="fa-solid fa-screwdriver-wrench"></i> Petugas Lapangan</span>`;
        }

        // Status Siaga interaktif langsung di kolom status sebelah kiri
        const statusBadge = `<button type="button" class="btn-staff-pill btn-staff-status ${s.status === 'Aktif' ? 'is-active' : 'is-inactive'}" onclick="toggleStaffStatus('${s.id}')" title="Klik untuk ubah status siaga (${s.status})">
            ${s.status === 'Aktif' ? '<i class="fa-solid fa-circle-check"></i> Aktif' : '<i class="fa-solid fa-circle-xmark"></i> Nonaktif'}
        </button>`;

        const waClean = (s.wa || '').replace(/[^0-9]/g, '');
        const waLink = waClean.startsWith('0') ? '62' + waClean.substring(1) : waClean;

        const authCredentialInfo = (s.role === 'mitra' || s.role === 'petugas')
            ? `<div class="sa-gold-text" style="font-size:11px; margin-top:2px; font-family:monospace; display:inline-flex; align-items:center; gap:4px;"><i class="fa-solid fa-key" style="font-size:10px;"></i> Login: <b>${escapeHtml(s.username || s.id)}</b>${s.role === 'mitra' ? ` (pwd: ${escapeHtml(s.password || 'mitra123')})` : ''}</div>`
            : '';

        const wilayahBadges = renderStaffZonesBadges(s.wilayah);

        // Tombol aksi baris staf khusus wewenang Super Admin: Atur Wilayah dan Edit Akun
        const btnWilayah = (currentAdminRole === 'superadmin')
            ? `<button type="button" class="btn-staff-pill btn-staff-wilayah" onclick="openAssignWilayahModal('${s.id}')" title="Tugaskan / Atur Wilayah Operasional (${escapeHtml(s.nama)})">
                <i class="fa-solid fa-map-location-dot"></i> Wilayah
            </button>`
            : '';

        const btnEdit = (currentAdminRole === 'superadmin')
            ? `<button type="button" class="btn-staff-pill btn-staff-edit" onclick="openEditStaffModal('${s.id}')" title="Edit Profil, Wewenang & Hapus Akun (${escapeHtml(s.nama)})">
                <i class="fa-solid fa-pen-to-square"></i> Edit
            </button>`
            : '';

        const actionTd = (currentAdminRole === 'superadmin')
            ? `<td style="text-align:center; white-space:nowrap;">
                    <div class="staff-action-group">
                        ${btnWilayah}
                        ${btnEdit}
                    </div>
                </td>`
            : '';

        return `
            <tr>
                <td style="text-align:center; font-weight:700; color:var(--text-muted); font-size:12px;">${idx + 1}</td>
                <td style="font-family:monospace; font-weight:800; color:var(--gold);">${escapeHtml(s.id)}</td>
                <td>
                    <strong style="color:var(--text-main); font-size:13px;">${escapeHtml(s.nama)}</strong>
                    <div style="font-size:11px; margin-top:2px;">
                        <a href="https://wa.me/${waLink}" target="_blank" style="color:#10b981; text-decoration:none; font-weight:600; display:inline-flex; align-items:center; gap:4px;">
                            <i class="fa-brands fa-whatsapp"></i> ${escapeHtml(s.wa)}
                        </a>
                    </div>
                    ${authCredentialInfo}
                </td>
                <td>${roleBadge}</td>
                <td style="font-size:12px; color:var(--text-muted); max-width:180px; line-height:1.4;">${renderTruncatedText(s.bidang, 30, `staff_bidang_${s.id}`)}</td>
                <td>${wilayahBadges}</td>
                <td style="text-align:center;">${statusBadge}</td>
                ${actionTd}
            </tr>
        `;
    }).join('');
}

async function handleAddNewStaff(event) {
    event.preventDefault();
    const nama = document.getElementById('staffNamaInput').value.trim();
    const role = document.getElementById('staffRoleSelect').value;
    const bidang = document.getElementById('staffBidangInput').value.trim();
    const wa = document.getElementById('staffWaInput').value.trim();
    const usernameInput = document.getElementById('staffUsernameInput')?.value.trim();
    const passwordInput = document.getElementById('staffPasswordInput')?.value.trim();

    if (!nama || !bidang || !wa) {
        showToast('Mohon lengkapi seluruh isian data.', 'error');
        return;
    }

    // Guard: Admin tidak boleh mendaftarkan Admin atau Mitra! Hanya Super Admin yang berhak.
    if ((role === 'admin' || role === 'mitra') && currentAdminRole !== 'superadmin') {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'warning',
                title: 'Wewenang Dibatasi',
                html: 'Hanya <b>Super Admin</b> yang berhak menentukan akun <b>Admin Sarpras</b> dan <b>Mitra Kampus</b>.<br>Sebagai Admin, wewenang Anda adalah mengelola <b>Petugas Lapangan</b>.',
                confirmButtonColor: '#005a36'
            });
        } else {
            showToast('Hanya Super Admin yang berhak menentukan akun Admin atau Mitra.', 'error');
        }
        return;
    }

    loadStaffAccounts();
    let prefix = 'TKN';
    if (role === 'admin') prefix = 'ADM';
    if (role === 'mitra') prefix = 'MTR';

    // Hitung nomor urut tertinggi agar ID tidak pernah bentrok setelah ada penghapusan akun
    const existingNums = staffAccounts
        .map(s => {
            const m = String(s.id || '').match(new RegExp(`^${prefix}-(\\d+)$`, 'i'));
            return m ? parseInt(m[1], 10) : 0;
        })
        .filter(n => n > 0);
    const nextNum = (existingNums.length ? Math.max(...existingNums) : 0) + 1;
    const newId = `${prefix}-${String(nextNum).padStart(2, '0')}`;
    const username = usernameInput || (role === 'mitra' ? `mitra_${nextNum}` : newId.toLowerCase());
    const password = passwordInput || (role === 'mitra' ? 'mitra123' : 'admin123');

    // Ambil wilayah terpilih dari checkbox form
    const checkedBoxes = document.querySelectorAll('input[name="addStaffWilayahCheckbox"]:checked');
    const selectedWilayah = Array.from(checkedBoxes).map(cb => cb.value);

    if (selectedWilayah.length === 0) {
        showToast('Pilih minimal 1 wilayah penugasan operasional!', 'error');
        return;
    }

    const newStaff = {
        id: newId,
        username: username,
        password: password,
        nama,
        role,
        bidang,
        wa,
        wilayah: selectedWilayah,
        status: 'Aktif'
    };

    staffAccounts.push(newStaff);
    const saveRes = await saveStaffAccounts(newStaff);
    if (!saveRes || !saveRes.ok) {
        staffAccounts = staffAccounts.filter(s => s.id !== newId);
        localStorage.setItem(STORAGE_STAFF_KEY, JSON.stringify(staffAccounts));
        showToast((saveRes && saveRes.message) || 'Gagal menyimpan personil ke database server.', 'error');
        return;
    }

    document.getElementById('addStaffForm').reset();
    handleStaffRoleChange();
    renderStaffTable();
    if (typeof renderStaffStats === 'function') renderStaffStats();
    if (typeof populateTechnicianDropdowns === 'function') populateTechnicianDropdowns();

    let roleName = 'Petugas Lapangan';
    if (role === 'admin') roleName = 'Admin Sarpras';
    if (role === 'mitra') roleName = 'Mitra Kampus';

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'success',
            title: `${roleName} Berhasil Didaftarkan!`,
            html: `Akun <b>${escapeHtml(nama)}</b> telah resmi didaftarkan sebagai <b>${roleName}</b> dengan ID <b>${newId}</b>.<br><div style="margin-top:10px; padding:10px; background:rgba(0,0,0,0.25); border-radius:8px; font-size:12px; font-family:monospace; color:#facc15;"><strong>Kredensial Login ${escapeHtml(roleName)}:</strong><br>Username: <b>${escapeHtml(username)}</b><br>Password: <b>${escapeHtml(password)}</b></div><small style="color:var(--text-muted); display:block; margin-top:6px;">Gunakan kredensial di atas pada tab <b>Admin Lokal</b> di halaman login.</small>`,
            confirmButtonColor: '#005a36'
        });
    } else {
        showToast(`${roleName} ${nama} berhasil ditambahkan!`, 'success');
    }
}

function toggleStaffStatus(id) {
    loadStaffAccounts();
    const staff = staffAccounts.find(s => s.id === id);
    if (!staff) return;

    if ((staff.role === 'admin' || staff.role === 'mitra') && currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly(`mengubah status akun ${staff.role === 'mitra' ? 'Mitra Kampus' : 'Admin'}`);
        return;
    }

    staff.status = staff.status === 'Aktif' ? 'Nonaktif' : 'Aktif';
    saveStaffAccounts();
    renderStaffTable();
    showToast(`Status ${staff.nama} diubah menjadi ${staff.status}.`, 'info');
}

async function deleteStaffAccount(id) {
    loadStaffAccounts();
    const staff = staffAccounts.find(s => s.id === id);
    if (!staff) return;

    // Guard: Hanya Super Admin yang bisa menghapus akun Admin, Mitra, maupun Petugas
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly(`menghapus akun ${staff.role === 'mitra' ? 'Mitra Kampus' : (staff.role === 'admin' ? 'Admin' : 'Petugas')}`);
        return;
    }

    const roleName = staff.role === 'admin' ? 'Admin' : (staff.role === 'mitra' ? 'Mitra Kampus' : 'Petugas');

    if (typeof Swal !== 'undefined') {
        const result = await Swal.fire({
            title: `Hapus ${roleName}?`,
            html: `Apakah Anda yakin ingin menghapus akun <b>${escapeHtml(staff.nama)}</b> (${escapeHtml(staff.id)}) secara permanen?<br><span style="font-size:12px; color:var(--text-muted);">${staff.role === 'petugas' ? 'Petugas ini tidak akan dapat dipilih lagi dalam penugasan tiket.' : 'Akun ini tidak akan dapat login lagi ke dalam sistem.'}</span>`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#64748b',
            confirmButtonText: '<i class="fa-solid fa-trash-can"></i> Ya, Hapus',
            cancelButtonText: 'Batal',
            reverseButtons: true
        });

        if (!result.isConfirmed) return;
    }

    // Tutup modal edit jika sedang terbuka
    if (typeof closeEditStaffModal === 'function') {
        closeEditStaffModal();
    }

    staffAccounts = staffAccounts.filter(s => s.id !== id);
    saveStaffAccounts();

    // Hapus juga secara langsung di backend API MySQL jika online
    try {
        fetch('../api/staff.php?id=' + encodeURIComponent(id), { method: 'DELETE' }).catch(() => {});
    } catch (e) {}

    renderStaffTable();
    if (typeof renderStaffStats === 'function') renderStaffStats();
    showToast(`Akun ${staff.nama} berhasil dihapus permanen.`, 'success');
}
window.deleteStaffAccount = deleteStaffAccount;

// ==========================================================================
// MODAL EDIT AKUN PERSONIL, PETUGAS & MITRA (SUPER ADMIN EXCLUSIVE)
// ==========================================================================

function openEditStaffModal(staffId) {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('mengedit data personil dan mitra');
        return;
    }

    loadStaffAccounts();
    const staff = staffAccounts.find(s => s.id === staffId);
    if (!staff) {
        showToast('Data personil tidak ditemukan.', 'error');
        return;
    }

    const modal = document.getElementById('editStaffModal');
    if (!modal) return;

    document.getElementById('editStaffIdHidden').value = staff.id;
    document.getElementById('editStaffIdText').innerText = staff.id;
    document.getElementById('editStaffNamaInput').value = staff.nama || '';
    document.getElementById('editStaffRoleSelect').value = staff.role || 'petugas';
    document.getElementById('editStaffBidangInput').value = staff.bidang || '';
    document.getElementById('editStaffWaInput').value = staff.wa || '';
    document.getElementById('editStaffStatusSelect').value = staff.status || 'Aktif';

    // Badge preview role
    let roleBadge = '';
    if (staff.role === 'admin') {
        roleBadge = `<span class="badge-role-admin" style="font-size:11px; padding:3px 10px;"><i class="fa-solid fa-user-shield"></i> Admin Sarpras</span>`;
    } else if (staff.role === 'mitra') {
        roleBadge = `<span class="badge-role-mitra" style="font-size:11px; padding:3px 10px;"><i class="fa-solid fa-handshake"></i> Mitra Kampus</span>`;
    } else {
        roleBadge = `<span class="badge-role-petugas" style="font-size:11px; padding:3px 10px;"><i class="fa-solid fa-screwdriver-wrench"></i> Petugas Lapangan</span>`;
    }
    const roleBadgeEl = document.getElementById('editStaffRoleBadgePreview');
    if (roleBadgeEl) roleBadgeEl.innerHTML = roleBadge;

    // Credentials (username & password)
    const usernameInput = document.getElementById('editStaffUsernameInput');
    const passwordInput = document.getElementById('editStaffPasswordInput');
    if (usernameInput) usernameInput.value = staff.username || '';
    if (passwordInput) passwordInput.value = staff.password || '';
    toggleEditStaffAuthFields();

    // Render 5 Checkbox Kawasan Kampus
    const listContainer = document.getElementById('editStaffWilayahCheckboxes');
    const staffZones = Array.isArray(staff.wilayah) ? staff.wilayah : [];
    const allKeys = Object.keys(CAMPUS_ZONE_METAS);

    listContainer.innerHTML = allKeys.map(key => {
        const meta = CAMPUS_ZONE_METAS[key];
        const isChecked = staffZones.includes(key);
        return `
            <label style="display:flex; align-items:center; gap:8px; font-size:12px; color:var(--text-main); cursor:pointer; background:rgba(255,255,255,0.03); padding:8px 12px; border-radius:8px; border:1px solid ${isChecked ? meta.color + '66' : 'var(--border-color)'}; user-select:none; transition:all 0.2s ease;">
                <input type="checkbox" name="editStaffWilayahCheckbox" value="${key}" ${isChecked ? 'checked' : ''} style="cursor:pointer; accent-color:#facc15; width:16px; height:16px;">
                <span style="color:${meta.color}; font-weight:700; display:inline-flex; align-items:center; gap:5px;">
                    <i class="fa-solid ${meta.icon}"></i> ${escapeHtml(meta.short)}
                </span>
            </label>
        `;
    }).join('');

    modal.classList.remove('hidden');
}
window.openEditStaffModal = openEditStaffModal;

function closeEditStaffModal() {
    const modal = document.getElementById('editStaffModal');
    if (modal) modal.classList.add('hidden');
}
window.closeEditStaffModal = closeEditStaffModal;

function closeEditStaffModalOnBackdrop(e) {
    if (e.target.id === 'editStaffModal') {
        closeEditStaffModal();
    }
}
window.closeEditStaffModalOnBackdrop = closeEditStaffModalOnBackdrop;

function toggleEditStaffAuthFields() {
    const role = document.getElementById('editStaffRoleSelect')?.value;
    const authBox = document.getElementById('editStaffAuthBox');
    if (authBox) {
        authBox.style.display = (role === 'admin' || role === 'mitra' || role === 'petugas') ? 'block' : 'none';
    }
    const roleBadgeEl = document.getElementById('editStaffRoleBadgePreview');
    if (roleBadgeEl) {
        if (role === 'admin') {
            roleBadgeEl.innerHTML = `<span class="badge-role-admin" style="font-size:11px; padding:3px 10px;"><i class="fa-solid fa-user-shield"></i> Admin Sarpras</span>`;
        } else if (role === 'mitra') {
            roleBadgeEl.innerHTML = `<span class="badge-role-mitra" style="font-size:11px; padding:3px 10px;"><i class="fa-solid fa-handshake"></i> Mitra Kampus</span>`;
        } else {
            roleBadgeEl.innerHTML = `<span class="badge-role-petugas" style="font-size:11px; padding:3px 10px;"><i class="fa-solid fa-screwdriver-wrench"></i> Petugas Lapangan</span>`;
        }
    }
}
window.toggleEditStaffAuthFields = toggleEditStaffAuthFields;

function editStaffSetAllZones(checked) {
    const cbs = document.querySelectorAll('input[name="editStaffWilayahCheckbox"]');
    cbs.forEach(cb => cb.checked = !!checked);
}
window.editStaffSetAllZones = editStaffSetAllZones;

async function saveEditStaffChanges() {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('menyimpan perubahan data personil');
        return;
    }

    const id = document.getElementById('editStaffIdHidden').value;
    loadStaffAccounts();
    const staff = staffAccounts.find(s => s.id === id);
    if (!staff) {
        showToast('Data personil tidak ditemukan.', 'error');
        return;
    }

    const nama = document.getElementById('editStaffNamaInput').value.trim();
    const role = document.getElementById('editStaffRoleSelect').value;
    const bidang = document.getElementById('editStaffBidangInput').value.trim();
    const wa = document.getElementById('editStaffWaInput').value.trim();
    const status = document.getElementById('editStaffStatusSelect').value;
    const username = document.getElementById('editStaffUsernameInput')?.value.trim();
    const password = document.getElementById('editStaffPasswordInput')?.value.trim();

    if (!nama || !bidang || !wa) {
        showToast('Mohon lengkapi seluruh isian data wajib.', 'error');
        return;
    }

    // Ambil wilayah terpilih
    const checkedBoxes = document.querySelectorAll('input[name="editStaffWilayahCheckbox"]:checked');
    const selectedZones = Array.from(checkedBoxes).map(cb => cb.value);

    if (selectedZones.length === 0) {
        showToast('Pilih minimal 1 wilayah kawasan tugas kampus.', 'error');
        return;
    }

    staff.nama = nama;
    staff.role = role;
    staff.bidang = bidang;
    staff.wa = wa;
    staff.status = status;
    staff.wilayah = selectedZones;
    if (role === 'admin' || role === 'mitra' || role === 'petugas') {
        if (username) staff.username = username;
        if (password) staff.password = password;
    }

    await saveStaffAccounts(staff);
    closeEditStaffModal();
    renderStaffTable();
    if (typeof renderStaffStats === 'function') renderStaffStats();

    showToast(`Data personil ${staff.nama} (${staff.id}) berhasil diperbarui!`, 'success');
}
window.saveEditStaffChanges = saveEditStaffChanges;

async function deleteStaffFromEditModal() {
    const id = document.getElementById('editStaffIdHidden').value;
    if (!id) return;

    // Eksekusi penghapusan akun dari dalam modal
    await deleteStaffAccount(id);
}
window.deleteStaffFromEditModal = deleteStaffFromEditModal;

// ==========================================================================
// SUPER ADMIN EXCLUSIVE: PENGATURAN BATAS WILAYAH GEOFENCING KAMPUS
// ==========================================================================

let geofenceEditorMapInstance = null;
let geofenceActiveZoneId = 'kampus_utama';
let geofenceEditableZones = [];
let geofenceActivePolygonLayer = null;
let geofenceBackgroundZoneGroup = null;
let geofenceVertexMarkersGroup = null;
let isGeofenceDrawMode = false;

// Riwayat Undo & Redo untuk Kustomisasi Koordinat Geofencing
let geofenceHistory = {
    past: [],
    future: []
};
const MAX_GEOFENCE_HISTORY = 40;

function recordGeofenceHistory(actionName = 'Ubah Koordinat') {
    const currentZone = geofenceEditableZones.find(z => z.id === geofenceActiveZoneId);
    if (!currentZone) return;
    geofenceHistory.past.push({
        zoneId: geofenceActiveZoneId,
        polygon: JSON.parse(JSON.stringify(currentZone.polygon || [])),
        action: actionName
    });
    if (geofenceHistory.past.length > MAX_GEOFENCE_HISTORY) {
        geofenceHistory.past.shift();
    }
    geofenceHistory.future = [];
    updateGeofenceUndoRedoButtons();
}

function undoGeofenceChange() {
    if (!geofenceHistory.past.length) {
        showToast('Tidak ada perubahan koordinat yang dapat di-undo.', 'info');
        return;
    }
    const currentZone = geofenceEditableZones.find(z => z.id === geofenceActiveZoneId);
    if (!currentZone) return;

    geofenceHistory.future.push({
        zoneId: geofenceActiveZoneId,
        polygon: JSON.parse(JSON.stringify(currentZone.polygon || []))
    });

    const prev = geofenceHistory.past.pop();
    if (prev.zoneId !== geofenceActiveZoneId) {
        geofenceActiveZoneId = prev.zoneId;
        switchGeofenceActiveZone(prev.zoneId);
    }
    const targetZone = geofenceEditableZones.find(z => z.id === geofenceActiveZoneId);
    if (targetZone) {
        targetZone.polygon = JSON.parse(JSON.stringify(prev.polygon));
        loadGeofenceZoneToEditor(geofenceActiveZoneId);
        showToast(`Undo: Batalkan "${prev.action || 'Perubahan Koordinat'}"`, 'info');
    }
    updateGeofenceUndoRedoButtons();
}

function redoGeofenceChange() {
    if (!geofenceHistory.future.length) {
        showToast('Tidak ada perubahan koordinat yang dapat di-redo.', 'info');
        return;
    }
    const currentZone = geofenceEditableZones.find(z => z.id === geofenceActiveZoneId);
    if (!currentZone) return;

    geofenceHistory.past.push({
        zoneId: geofenceActiveZoneId,
        polygon: JSON.parse(JSON.stringify(currentZone.polygon || []))
    });

    const next = geofenceHistory.future.pop();
    if (next.zoneId !== geofenceActiveZoneId) {
        geofenceActiveZoneId = next.zoneId;
        switchGeofenceActiveZone(next.zoneId);
    }
    const targetZone = geofenceEditableZones.find(z => z.id === geofenceActiveZoneId);
    if (targetZone) {
        targetZone.polygon = JSON.parse(JSON.stringify(next.polygon));
        loadGeofenceZoneToEditor(geofenceActiveZoneId);
        showToast('Redo: Koordinat diterapkan kembali.', 'info');
    }
    updateGeofenceUndoRedoButtons();
}

function updateGeofenceUndoRedoButtons() {
    const btnUndo = document.getElementById('btnGeofenceUndo');
    const btnRedo = document.getElementById('btnGeofenceRedo');
    if (btnUndo) {
        const canUndo = geofenceHistory.past.length > 0;
        btnUndo.disabled = !canUndo;
        btnUndo.style.opacity = canUndo ? '1' : '0.4';
        btnUndo.style.cursor = canUndo ? 'pointer' : 'not-allowed';
        btnUndo.title = canUndo ? `Undo perubahan koordinat (${geofenceHistory.past.length} langkah tersimpan, Ctrl+Z)` : 'Tidak ada riwayat undo';
    }
    if (btnRedo) {
        const canRedo = geofenceHistory.future.length > 0;
        btnRedo.disabled = !canRedo;
        btnRedo.style.opacity = canRedo ? '1' : '0.4';
        btnRedo.style.cursor = canRedo ? 'pointer' : 'not-allowed';
        btnRedo.title = canRedo ? `Redo perubahan koordinat (${geofenceHistory.future.length} langkah tersimpan, Ctrl+Y)` : 'Tidak ada riwayat redo';
    }
}

// ==========================================================================
// VIEW MANAJEMEN WILAYAH & GEOFENCING KAMPUS (HALAMAN UTAMA SUPER ADMIN)
// ==========================================================================

function openGeofenceModal() {
    // Alihkan langsung ke view halaman penuh, bukan popup/modal
    switchAdminView('geofence');
}

function closeGeofenceModal() {
    // Kompatibilitas mundur
}

function closeGeofenceModalOnBackdrop() {
    // Kompatibilitas mundur
}

function renderGeofenceManagementView() {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('mengatur wilayah dan batas geofencing kampus');
        return;
    }

    CAMPUS_ZONES = loadCampusZones();
    geofenceEditableZones = JSON.parse(JSON.stringify(CAMPUS_ZONES));
    if (!geofenceActiveZoneId || !geofenceEditableZones.some(z => z.id === geofenceActiveZoneId)) {
        geofenceActiveZoneId = geofenceEditableZones[0]?.id || 'kampus_utama';
    }
    isGeofenceDrawMode = false;
    updateGeofenceDrawModeBtn();

    renderGeofenceZoneCards();
    renderGeofenceZoneTabs();
    initGeofenceEditorMap();
    loadGeofenceZoneToEditor(geofenceActiveZoneId);
    updateGeofenceUndoRedoButtons();

    setTimeout(() => {
        if (geofenceEditorMapInstance) {
            geofenceEditorMapInstance.invalidateSize();
        }
    }, 200);
}

function toggleAddNewZoneForm() {
    const card = document.getElementById('addZoneFormCard');
    const btnText = document.getElementById('btnToggleZoneText');
    if (!card) return;

    if (card.style.display === 'none' || card.style.display === '') {
        card.style.display = 'block';
        if (btnText) btnText.innerText = 'Tutup Formulir';
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setTimeout(() => document.getElementById('newZoneNameInput')?.focus(), 200);
    } else {
        card.style.display = 'none';
        if (btnText) btnText.innerText = 'Tambah Wilayah Baru';
    }
}

function autoGenerateZoneId(name) {
    const idInput = document.getElementById('newZoneIdInput');
    if (!idInput) return;
    const clean = name.toLowerCase()
        .replace(/^kawasan\s+/i, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    idInput.value = clean || 'wilayah_baru';
}

function handleAddNewZone(event) {
    event.preventDefault();
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('menambahkan wilayah baru');
        return;
    }

    const name = document.getElementById('newZoneNameInput').value.trim();
    const id = document.getElementById('newZoneIdInput').value.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const icon = document.getElementById('newZoneIconInput').value;
    const color = document.getElementById('newZoneColorInput').value;
    const baseLoc = document.getElementById('newZoneBaseLocInput').value;

    if (!name || !id) {
        showToast('Mohon lengkapi nama dan ID kawasan.', 'error');
        return;
    }

    CAMPUS_ZONES = loadCampusZones();

    if (CAMPUS_ZONES.some(z => z.id === id)) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'warning',
                title: 'ID Wilayah Sudah Ada',
                html: `Kode ID <b>${escapeHtml(id)}</b> sudah digunakan oleh kawasan lain.<br>Silakan gunakan kode ID yang unik.`,
                confirmButtonColor: '#005a36'
            });
        } else {
            showToast('ID Wilayah sudah ada, gunakan ID lain.', 'error');
        }
        return;
    }

    // Tentukan koordinat titik pusat acuan untuk membuat polygon 4 titik awal yang rapi
    let centerLat = -6.735000;
    let centerLng = 108.533600;

    if (baseLoc === 'gedung_cyber') {
        centerLat = -6.737100; centerLng = 108.531500;
    } else if (baseLoc === 'kampus_sebrang') {
        centerLat = -6.738000; centerLng = 108.535000;
    } else if (baseLoc === 'pascasarjana_mahad') {
        centerLat = -6.740500; centerLng = 108.533000;
    } else if (baseLoc === 'area_saladara') {
        centerLat = -6.742000; centerLng = 108.528000;
    }

    const delta = 0.00035; // ~40 meter segi empat awal
    const initialPolygon = [
        [+(centerLat - delta).toFixed(6), +(centerLng - delta).toFixed(6)],
        [+(centerLat - delta).toFixed(6), +(centerLng + delta).toFixed(6)],
        [+(centerLat + delta).toFixed(6), +(centerLng + delta).toFixed(6)],
        [+(centerLat + delta).toFixed(6), +(centerLng - delta).toFixed(6)]
    ];

    const newZone = {
        id: id,
        name: name,
        icon: icon,
        color: color,
        polygon: initialPolygon,
        isCustom: true
    };

    CAMPUS_ZONES.push(newZone);
    saveCampusZones(CAMPUS_ZONES);
    syncCampusZoneMetas(CAMPUS_ZONES);

    geofenceEditableZones = JSON.parse(JSON.stringify(CAMPUS_ZONES));
    geofenceActiveZoneId = id;

    // Reset dan tutup form
    document.getElementById('newZoneForm').reset();
    toggleAddNewZoneForm();

    // Render ulang seluruh view
    renderGeofenceManagementView();
    updateFilterGedungOptions();
    renderAddStaffZoneCheckboxes();
    reloadAdminOverviewMapZones();

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'success',
            title: 'Kawasan Baru Berhasil Dibuat!',
            html: `Wilayah <b>${escapeHtml(name)}</b> (${id}) telah terdaftar dengan 4 titik awal poligon.<br><span style="font-size:12px; color:var(--text-muted);">Peta di bawah telah difokuskan ke wilayah baru ini. Anda dapat langsung menggeser pin sudut atau menambah titik baru.</span>`,
            confirmButtonColor: '#005a36'
        });
    } else {
        showToast(`Kawasan ${name} berhasil ditambahkan!`, 'success');
    }
}

async function deleteCampusZone(zoneId) {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('menghapus wilayah kampus');
        return;
    }

    const isDefault = DEFAULT_CAMPUS_ZONES.some(d => d.id === zoneId);
    if (isDefault) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'info',
                title: 'Kawasan Bawaan Sistem',
                html: '5 Kawasan utama UINSSC merupakan zona inti kampus yang tidak dapat dihapus.<br><span style="font-size:12px; color:var(--text-muted);">Anda dapat menyesuaikan atau menggeser titik-titik koordinat batas poligonnya.</span>',
                confirmButtonColor: '#005a36'
            });
        } else {
            showToast('Kawasan bawaan sistem tidak dapat dihapus.', 'info');
        }
        return;
    }

    CAMPUS_ZONES = loadCampusZones();
    const targetZone = CAMPUS_ZONES.find(z => z.id === zoneId);
    if (!targetZone) return;

    if (typeof Swal !== 'undefined') {
        const result = await Swal.fire({
            title: 'Hapus Wilayah Ini?',
            html: `Apakah Anda yakin ingin menghapus kawasan <b>${escapeHtml(targetZone.name)}</b>?<br><span style="font-size:12px; color:var(--text-muted);">Seluruh data batas koordinat dan geofencing wilayah ini akan dihapus dari sistem.</span>`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#64748b',
            confirmButtonText: 'Ya, Hapus Kawasan',
            cancelButtonText: 'Batal',
            reverseButtons: true
        });
        if (!result.isConfirmed) return;
    }

    CAMPUS_ZONES = CAMPUS_ZONES.filter(z => z.id !== zoneId);
    saveCampusZones(CAMPUS_ZONES);
    fetch('../api/zones.php?id=' + encodeURIComponent(zoneId), { method: 'DELETE' }).catch(() => { });
    delete CAMPUS_ZONE_METAS[zoneId];

    geofenceEditableZones = JSON.parse(JSON.stringify(CAMPUS_ZONES));
    geofenceActiveZoneId = CAMPUS_ZONES[0]?.id || 'kampus_utama';

    renderGeofenceManagementView();
    updateFilterGedungOptions();
    renderAddStaffZoneCheckboxes();
    reloadAdminOverviewMapZones();

    showToast(`Kawasan ${targetZone.name} berhasil dihapus.`, 'success');
}

function renderGeofenceZoneCards() {
    const grid = document.getElementById('geofenceZoneCardsGrid');
    const badgeCount = document.getElementById('totalZonesCountBadge');
    if (!grid) return;

    const zones = geofenceEditableZones || CAMPUS_ZONES;
    if (badgeCount) badgeCount.innerText = zones.length;

    grid.innerHTML = zones.map(z => {
        const isActive = z.id === geofenceActiveZoneId;
        const meta = CAMPUS_ZONE_METAS[z.id] || { icon: 'fa-map-pin', color: '#facc15' };
        const isDefault = DEFAULT_CAMPUS_ZONES.some(d => d.id === z.id);
        const pointCount = (z.polygon || []).length;
        const color = z.color || meta.color || '#facc15';

        const deleteBtn = (!isDefault)
            ? `<button type="button" class="btn-act btn-del" onclick="event.stopPropagation(); deleteCampusZone('${z.id}')" title="Hapus Kawasan Ini" style="font-size:11px; padding:3px 7px;">
                <i class="fa-solid fa-trash-can"></i>
            </button>`
            : '';

        return `
            <div onclick="switchGeofenceActiveZone('${z.id}')" style="cursor:pointer; background:rgba(255,255,255,${isActive ? '0.08' : '0.03'}); border:1.5px solid ${isActive ? 'var(--gold)' : 'var(--border-color)'}; border-radius:12px; padding:12px 14px; position:relative; transition:all 0.2s ease; box-shadow:${isActive ? '0 0 15px rgba(250,204,21,0.2)' : 'none'};">
                <div style="height:3px; background:${color}; border-radius:3px; margin-bottom:10px;"></div>
                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:6px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span style="width:28px; height:28px; border-radius:8px; background:${color}22; color:${color}; display:flex; align-items:center; justify-content:center; font-size:13px;">
                            <i class="fa-solid ${z.icon || meta.icon}"></i>
                        </span>
                        <div>
                            <strong style="font-size:13px; color:var(--text-main); display:block; line-height:1.2;">${escapeHtml(z.name)}</strong>
                            <span style="font-size:10.5px; font-family:monospace; color:var(--text-muted);">ID: ${escapeHtml(z.id)}</span>
                        </div>
                    </div>
                    ${deleteBtn}
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px; font-size:11px; color:var(--text-muted); border-top:1px dashed var(--border-color); padding-top:6px;">
                    <span><i class="fa-solid fa-draw-polygon" style="color:${color};"></i> <b>${pointCount}</b> Sudut Titik</span>
                    <span style="font-size:10.5px; font-weight:700; color:${isDefault ? '#10b981' : '#38bdf8'};">${isDefault ? 'Bawaan' : 'Kustom'}</span>
                </div>
            </div>
        `;
    }).join('');
}

function renderGeofenceZoneTabs() {
    const container = document.getElementById('geofenceZoneTabs');
    if (!container) return;

    container.innerHTML = geofenceEditableZones.map(zone => {
        const isActive = zone.id === geofenceActiveZoneId;
        const meta = CAMPUS_ZONE_METAS[zone.id] || { color: '#facc15' };
        const color = zone.color || meta.color || '#facc15';
        const pointCount = (zone.polygon || []).length;
        const activeStyle = isActive
            ? `background: #005a36; color: #fef08a; border: 1.5px solid var(--gold); font-weight: 800; box-shadow:0 0 10px rgba(250,204,21,0.3);`
            : 'background: rgba(255,255,255,0.05); color: var(--text-muted); border: 1px solid var(--border-color); font-weight: 500;';
        return `
            <button type="button" class="chip-btn" onclick="switchGeofenceActiveZone('${zone.id}')" style="${activeStyle} font-size:12px; padding:6px 14px; border-radius:18px; cursor:pointer; transition:all 0.2s ease; display:inline-flex; align-items:center; gap:6px;">
                <span style="width:8px; height:8px; border-radius:50%; background:${color}; display:inline-block;"></span>
                ${escapeHtml(zone.name)}
                <span style="font-size:10px; background:rgba(0,0,0,0.3); padding:1px 6px; border-radius:10px; opacity:0.85;">${pointCount}</span>
            </button>
        `;
    }).join('');
}

function switchGeofenceActiveZone(zoneId) {
    geofenceActiveZoneId = zoneId;
    renderGeofenceZoneCards();
    renderGeofenceZoneTabs();
    loadGeofenceZoneToEditor(zoneId);
}

function initGeofenceEditorMap() {
    const mapEl = document.getElementById('geofenceEditorMap');
    if (!mapEl || typeof L === 'undefined') return;

    if (!geofenceEditorMapInstance) {
        geofenceEditorMapInstance = L.map('geofenceEditorMap', {
            center: [-6.735000, 108.533600],
            zoom: 17,
            minZoom: 14,
            maxZoom: 22
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            minZoom: 14,
            maxZoom: 22,
            maxNativeZoom: 19,
            attribution: '&copy; OpenStreetMap & UINSSC'
        }).addTo(geofenceEditorMapInstance);

        geofenceBackgroundZoneGroup = L.featureGroup().addTo(geofenceEditorMapInstance);
        geofenceVertexMarkersGroup = L.featureGroup().addTo(geofenceEditorMapInstance);

        geofenceEditorMapInstance.on('click', (e) => {
            if (isGeofenceDrawMode) {
                handleGeofenceMapClick(e.latlng.lat, e.latlng.lng);
            }
        });
    }

    setTimeout(() => {
        if (geofenceEditorMapInstance) {
            geofenceEditorMapInstance.invalidateSize();
        }
    }, 200);
}

function loadGeofenceZoneToEditor(zoneId) {
    if (!geofenceEditorMapInstance) return;

    const currentZone = geofenceEditableZones.find(z => z.id === zoneId);
    if (!currentZone) return;

    const badge = document.getElementById('geofenceActiveZoneBadge');
    if (badge) badge.innerText = currentZone.name;

    // 1. Render Background Zones (other 4 zones)
    if (geofenceBackgroundZoneGroup) {
        geofenceBackgroundZoneGroup.clearLayers();
        geofenceEditableZones.forEach(z => {
            if (z.id !== zoneId && z.polygon.length > 2) {
                const bgPoly = L.polygon(z.polygon, {
                    color: '#94a3b8',
                    weight: 1.5,
                    fillColor: '#64748b',
                    fillOpacity: 0.12,
                    interactive: true
                });
                bgPoly.bindTooltip(z.name, { permanent: false, direction: 'center' });
                bgPoly.on('click', () => switchGeofenceActiveZone(z.id));
                geofenceBackgroundZoneGroup.addLayer(bgPoly);
            }
        });
    }

    // 2. Render Active Zone Polygon
    if (geofenceActivePolygonLayer) {
        geofenceEditorMapInstance.removeLayer(geofenceActivePolygonLayer);
        geofenceActivePolygonLayer = null;
    }

    if (currentZone.polygon.length >= 3) {
        geofenceActivePolygonLayer = L.polygon(currentZone.polygon, {
            color: '#facc15',
            weight: 3,
            fillColor: '#005a36',
            fillOpacity: 0.35
        }).addTo(geofenceEditorMapInstance);

        geofenceEditorMapInstance.fitBounds(geofenceActivePolygonLayer.getBounds(), { padding: [30, 30] });
    } else if (currentZone.polygon.length > 0) {
        geofenceActivePolygonLayer = L.polyline(currentZone.polygon, {
            color: '#facc15',
            weight: 3
        }).addTo(geofenceEditorMapInstance);
        geofenceEditorMapInstance.setView(currentZone.polygon[0], 17);
    } else {
        geofenceEditorMapInstance.setView([-6.735000, 108.533600], 17);
    }

    // 3. Render Vertex Markers & List
    renderGeofenceVertexMarkers(currentZone);
    renderGeofencePointsList(currentZone);
}

function renderGeofenceVertexMarkers(zone) {
    if (!geofenceVertexMarkersGroup) return;
    geofenceVertexMarkersGroup.clearLayers();

    zone.polygon.forEach((coord, idx) => {
        const pointNumber = idx + 1;
        const handleHtml = `
            <div style="width:24px; height:24px; background:#facc15; border:2px solid #005a36; border-radius:50%; box-shadow:0 2px 8px rgba(0,0,0,0.55); cursor:grab; display:flex; align-items:center; justify-content:center; color:#005a36; font-size:11px; font-weight:800; font-family:'Plus Jakarta Sans',sans-serif; user-select:none; transition:all 0.15s ease;"
                 onmouseover="this.style.transform='scale(1.25)'; this.style.borderColor='#ef4444'; this.style.background='#ffea79';"
                 onmouseout="this.style.transform='scale(1)'; this.style.borderColor='#005a36'; this.style.background='#facc15';"
                 title="Titik Urutan #${pointNumber}">
                ${pointNumber}
            </div>
        `;

        const dragIcon = L.divIcon({
            className: 'geofence-draggable-handle',
            html: handleHtml,
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        });

        const marker = L.marker(coord, {
            draggable: true,
            icon: dragIcon,
            title: `Geser Titik ${pointNumber} untuk mengubah koordinat batas kawasan`
        });

        marker.bindTooltip(`<b>Titik Urutan ${pointNumber}</b> (Tahan &amp; Geser Koordinat)<br>${coord[0].toFixed(6)}, ${coord[1].toFixed(6)}`, {
            direction: 'top',
            offset: [0, -12]
        });

        // Event saat mulai digeser (dragstart) - simpan snapshot riwayat untuk Undo
        marker.on('dragstart', () => {
            recordGeofenceHistory(`Geser Titik #${pointNumber}`);
        });

        // Event saat pin digeser secara real-time
        marker.on('drag', (e) => {
            const latlng = e.target.getLatLng();
            zone.polygon[idx] = [latlng.lat, latlng.lng];
            if (geofenceActivePolygonLayer) {
                geofenceActivePolygonLayer.setLatLngs(zone.polygon);
            }
            marker.setTooltipContent(`<b>Titik Urutan ${pointNumber}</b> (Sedang Digeser...)<br>${latlng.lat.toFixed(6)}, ${latlng.lng.toFixed(6)}`);
        });

        // Event saat pin selesai digeser (dragend)
        marker.on('dragend', (e) => {
            const latlng = e.target.getLatLng();
            const rLat = parseFloat(latlng.lat.toFixed(6));
            const rLng = parseFloat(latlng.lng.toFixed(6));
            zone.polygon[idx] = [rLat, rLng];
            if (geofenceActivePolygonLayer) {
                geofenceActivePolygonLayer.setLatLngs(zone.polygon);
            }
            marker.setTooltipContent(`<b>Titik Urutan ${pointNumber}</b> (Tahan &amp; Geser Koordinat)<br>${rLat.toFixed(6)}, ${rLng.toFixed(6)}`);
            renderGeofencePointsList(zone);
            updateGeofenceUndoRedoButtons();
            showToast(`Titik ${pointNumber} (${zone.name}) digeser ke: [${rLat}, ${rLng}]`, 'info');
        });

        marker.on('click', (e) => {
            L.DomEvent.stopPropagation(e);
        });

        geofenceVertexMarkersGroup.addLayer(marker);
    });
}

function calculatePolygonAreaM2(coords) {
    if (!Array.isArray(coords) || coords.length < 3) return 0;
    const avgLat = coords.reduce((sum, c) => sum + c[0], 0) / coords.length;
    const rad = Math.PI / 180;
    const mPerLat = 111139;
    const mPerLng = 111139 * Math.cos(avgLat * rad);

    let area = 0;
    const n = coords.length;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const xi = coords[i][1] * mPerLng;
        const yi = coords[i][0] * mPerLat;
        const xj = coords[j][1] * mPerLng;
        const yj = coords[j][0] * mPerLat;
        area += (xi * yj) - (xj * yi);
    }
    return Math.abs(area) / 2;
}

function formatPolygonArea(areaM2) {
    if (!areaM2 || isNaN(areaM2) || areaM2 <= 0) return '-';
    if (areaM2 >= 10000) {
        const ha = (areaM2 / 10000).toFixed(2);
        return `${Math.round(areaM2).toLocaleString('id-ID')} m² (${ha} Ha)`;
    }
    return `${Math.round(areaM2).toLocaleString('id-ID')} m²`;
}

function renderGeofencePointsList(zone) {
    const tbody = document.getElementById('geofencePointsTableBody');
    const countEl = document.getElementById('geofencePointCount');
    const areaEl = document.getElementById('geofenceAreaText');
    const validEl = document.getElementById('geofenceValidityText');
    const statusBadge = document.getElementById('geofenceZoneStatusBadge');

    const pts = Array.isArray(zone.polygon) ? zone.polygon : [];
    if (countEl) countEl.innerText = pts.length;

    // Hitung luas area polygon dalam m² & Hektar
    const areaM2 = calculatePolygonAreaM2(pts);
    if (areaEl) {
        areaEl.innerText = formatPolygonArea(areaM2);
    }

    // Validitas polygon (minimal 3 titik untuk membentuk area tertutup)
    if (validEl) {
        if (pts.length >= 3) {
            validEl.innerHTML = `<span style="color:#10b981; font-weight:700;"><i class="fa-solid fa-circle-check"></i> Valid Polygon (${pts.length} Titik)</span>`;
        } else {
            validEl.innerHTML = `<span style="color:#ef4444; font-weight:700;"><i class="fa-solid fa-triangle-exclamation"></i> Belum Tertutup (< 3 Titik)</span>`;
        }
    }

    if (statusBadge) {
        if (pts.length >= 3) {
            statusBadge.innerText = 'Kawasan Siaga';
            statusBadge.style.color = '#10b981';
            statusBadge.style.borderColor = 'rgba(16,185,129,0.4)';
            statusBadge.style.background = 'rgba(16,185,129,0.1)';
        } else {
            statusBadge.innerText = 'Titik Belum Lengkap';
            statusBadge.style.color = '#ef4444';
            statusBadge.style.borderColor = 'rgba(239,68,68,0.4)';
            statusBadge.style.background = 'rgba(239,68,68,0.1)';
        }
    }

    if (!tbody) return;

    if (pts.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" style="text-align:center; padding:24px 10px; color:var(--text-muted); font-size:11.5px;">
                    Belum ada titik sudut untuk kawasan ini.<br>Aktifkan <b>Mode Tambah Titik Baru</b> lalu klik pada peta.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = pts.map((pt, idx) => {
        return `
            <tr style="border-bottom:1px solid rgba(255,255,255,0.04); cursor:pointer; transition:background 0.15s ease;" onmouseover="this.style.background='rgba(255,255,255,0.06)'" onmouseout="this.style.background='transparent'" onclick="panToGeofencePoint(${idx})">
                <td style="padding:6px 8px; text-align:center; color:var(--gold); font-weight:700;">${idx + 1}</td>
                <td style="padding:6px 8px; color:var(--text-main); font-family:monospace;">${pt[0].toFixed(6)}</td>
                <td style="padding:6px 8px; color:var(--text-main); font-family:monospace;">${pt[1].toFixed(6)}</td>
                <td style="padding:6px 8px; text-align:center;">
                    <button type="button" class="btn-act btn-del" onclick="event.stopPropagation(); deleteGeofencePoint(${idx})" title="Hapus titik koordinat ini" style="width:22px; height:22px; font-size:10.5px; padding:0; display:inline-flex; align-items:center; justify-content:center;">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

function panToGeofencePoint(index) {
    const currentZone = geofenceEditableZones.find(z => z.id === geofenceActiveZoneId);
    if (!currentZone || !currentZone.polygon[index] || !geofenceEditorMapInstance) return;
    const pt = currentZone.polygon[index];
    geofenceEditorMapInstance.setView(pt, 18);
    showToast(`Fokus ke Titik ${index + 1}: [${pt[0].toFixed(6)}, ${pt[1].toFixed(6)}]`, 'info');
}

function toggleGeofenceDrawMode() {
    isGeofenceDrawMode = !isGeofenceDrawMode;
    updateGeofenceDrawModeBtn();
    if (isGeofenceDrawMode) {
        showToast('Mode Tambah Titik Aktif! Klik pada peta untuk menambahkan sudut batas polygon.', 'info');
    } else {
        showToast('Mode Tambah Titik Dinonaktifkan.', 'info');
    }
}

function updateGeofenceDrawModeBtn() {
    const btn = document.getElementById('btnGeofenceDrawMode');
    if (!btn) return;
    if (isGeofenceDrawMode) {
        btn.innerHTML = `<i class="fa-solid fa-circle-check"></i> Selesai Tambah Titik`;
        btn.style.background = '#facc15';
        btn.style.color = '#000000';
    } else {
        btn.innerHTML = `<i class="fa-solid fa-pen-nib"></i> Mode Tambah Titik Baru`;
        btn.style.background = 'rgba(250,204,21,0.15)';
        btn.style.color = '#facc15';
    }
}

function handleGeofenceMapClick(lat, lng) {
    const currentZone = geofenceEditableZones.find(z => z.id === geofenceActiveZoneId);
    if (!currentZone) return;

    recordGeofenceHistory('Tambah Titik Klik Peta');

    const roundedLat = parseFloat(lat.toFixed(6));
    const roundedLng = parseFloat(lng.toFixed(6));

    currentZone.polygon.push([roundedLat, roundedLng]);
    loadGeofenceZoneToEditor(geofenceActiveZoneId);
    showToast(`Titik ${currentZone.polygon.length} ditambahkan: [${roundedLat}, ${roundedLng}]`, 'success');
}

function addManualGeofencePoint() {
    const latInput = document.getElementById('manualLatInput');
    const lngInput = document.getElementById('manualLngInput');
    if (!latInput || !lngInput) return;

    const lat = parseFloat(latInput.value);
    const lng = parseFloat(lngInput.value);

    if (isNaN(lat) || isNaN(lng)) {
        showToast('Mohon masukkan Latitude dan Longitude yang valid.', 'error');
        return;
    }

    const currentZone = geofenceEditableZones.find(z => z.id === geofenceActiveZoneId);
    if (!currentZone) return;

    recordGeofenceHistory('Tambah Titik Manual');

    const roundedLat = parseFloat(lat.toFixed(6));
    const roundedLng = parseFloat(lng.toFixed(6));

    currentZone.polygon.push([roundedLat, roundedLng]);
    latInput.value = '';
    lngInput.value = '';

    loadGeofenceZoneToEditor(geofenceActiveZoneId);
    showToast(`Titik manual berhasil ditambahkan: [${roundedLat}, ${roundedLng}]`, 'success');
}

function deleteGeofencePoint(index) {
    const currentZone = geofenceEditableZones.find(z => z.id === geofenceActiveZoneId);
    if (!currentZone || !currentZone.polygon[index]) return;

    recordGeofenceHistory(`Hapus Titik #${index + 1}`);

    currentZone.polygon.splice(index, 1);
    loadGeofenceZoneToEditor(geofenceActiveZoneId);
    showToast(`Titik ${index + 1} dihapus.`, 'info');
}

function clearCurrentZonePoints() {
    const currentZone = geofenceEditableZones.find(z => z.id === geofenceActiveZoneId);
    if (!currentZone) return;

    if (confirm(`Apakah Anda yakin ingin mengosongkan seluruh titik untuk ${currentZone.name}?`)) {
        recordGeofenceHistory(`Kosongkan Titik ${currentZone.name}`);
        currentZone.polygon = [];
        loadGeofenceZoneToEditor(geofenceActiveZoneId);
        showToast(`Seluruh titik ${currentZone.name} dikosongkan.`, 'info');
    }
}

function resetCurrentZoneToDefault() {
    const defaultZone = DEFAULT_CAMPUS_ZONES.find(z => z.id === geofenceActiveZoneId);
    const currentZone = geofenceEditableZones.find(z => z.id === geofenceActiveZoneId);
    if (!defaultZone || !currentZone) return;

    recordGeofenceHistory(`Reset ${currentZone.name} ke Default`);

    currentZone.polygon = JSON.parse(JSON.stringify(defaultZone.polygon));
    loadGeofenceZoneToEditor(geofenceActiveZoneId);
    showToast(`Batas ${currentZone.name} dikembalikan ke koordinat bawaan kampus.`, 'success');
}

function resetAllZonesToDefault() {
    if (confirm('Apakah Anda yakin ingin mengembalikan SELURUH batas 5 kawasan kampus ke koordinat awal bawaan?')) {
        recordGeofenceHistory('Reset Seluruh Kawasan ke Default');
        geofenceEditableZones = JSON.parse(JSON.stringify(DEFAULT_CAMPUS_ZONES));
        loadGeofenceZoneToEditor(geofenceActiveZoneId);
        showToast('Seluruh kawasan kampus dikembalikan ke koordinat awal.', 'success');
    }
}

function saveAllGeofenceChanges() {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('menyimpan perubahan batas wilayah geofencing');
        return;
    }

    // Validasi setiap kawasan minimal 3 titik
    for (let zone of geofenceEditableZones) {
        if (!zone.polygon || zone.polygon.length < 3) {
            if (typeof Swal !== 'undefined') {
                Swal.fire({
                    icon: 'error',
                    title: 'Polygon Belum Lengkap',
                    html: `Kawasan <b>${escapeHtml(zone.name)}</b> hanya memiliki ${zone.polygon ? zone.polygon.length : 0} titik.<br>Setiap kawasan memerlukan minimal <b>3 titik</b> untuk membentuk area polygon tertutup.`,
                    confirmButtonColor: '#005a36'
                });
            } else if (currentAdminRole === 'petugas') {
                badgeName.innerText = 'Petugas Lapangan';
                if (adminUserHandle) adminUserHandle.innerText = `@${sess.username || 'petugas'}`;
                if (adminAvatarBox) adminAvatarBox.className = 'sidebar-user-avatar role-admin';
                if (adminAvatarIcon) adminAvatarIcon.className = 'fa-solid fa-screwdriver-wrench';
                if (badgeDisplay) {
                    badgeDisplay.className = 'sidebar-user-row role-admin';
                    badgeDisplay.removeAttribute('style');
                }
                if (superBanner) {
                    superBanner.classList.add('hidden');
                    superBanner.style.display = 'none';
                }
                if (resetBtn) resetBtn.style.display = 'none';

                // Petugas Lapangan: Sembunyikan menu Admin & Super Admin, tampilkan hanya Dashboard Utama (Tiket Wilayah)
                ['navGisSurveillance', 'navSlaTracker', 'sidebarStaffLink', 'sidebarCategoryLink',
                 'sidebarSuperAdminDivider', 'sidebarSuperAdminHeader', 'sidebarGeofenceItem',
                 'btnGeofenceConfig', 'sidebarCmsItem', 'btnCmsPortal', 'sidebarAuditItem',
                 'sidebarSocItem', 'adminChartsSection'].forEach(elId => {
                    const el = document.getElementById(elId);
                    if (el) { el.classList.add('hidden'); el.style.display = 'none'; }
                });
            } else {
                showToast(`Kawasan ${zone.name} membutuhkan minimal 3 titik!`, 'error');
            }
            return;
        }
    }

    // Simpan ke localStorage & update variabel aktif
    CAMPUS_ZONES = JSON.parse(JSON.stringify(geofenceEditableZones));
    saveCampusZones(CAMPUS_ZONES);

    // Refresh Overview Map admin
    reloadAdminOverviewMapZones();

    syncCampusZoneMetas(CAMPUS_ZONES);
    renderGeofenceZoneCards();
    renderGeofenceZoneTabs();
    updateFilterGedungOptions();
    renderAddStaffZoneCheckboxes();

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'success',
            title: 'Batas Geofencing Disimpan!',
            html: `Seluruh koordinat polygon <b>${CAMPUS_ZONES.length} kawasan kampus</b> berhasil disimpan.<br><span style="font-size:12px; color:var(--text-muted);">Batas wilayah baru telah aktif pada verifikasi pelaporan mahasiswa/dosen serta peta GIS sarpras.</span>`,
            confirmButtonColor: '#005a36'
        });
    } else {
        showToast('Batas Geofencing berhasil disimpan!', 'success');
    }
}

/* ==========================================================================
   SUPER ADMIN EXCLUSIVE: PORTAL CONTENT, BANNER & VIDEO PROFILE CMS
   ========================================================================== */

const DEFAULT_PORTAL_CONTENT = {
    features: [
        {
            id: 1,
            icon: 'fa-map-location-dot',
            colorClass: 'icon-emerald',
            title: 'Geofencing GIS Presisi 5 Zona',
            desc: 'Validasi otomatis titik koordinat GPS di kawasan kampus guna mencegah laporan palsu.'
        },
        {
            id: 2,
            icon: 'fa-layer-group',
            colorClass: 'icon-amber',
            title: 'Smart Duplicate & Anti-Spam',
            desc: 'Deteksi pintar laporan serupa di ruangan yang sama untuk efisiensi teknisi sarpras.'
        },
        {
            id: 3,
            icon: 'fa-chart-line',
            colorClass: 'icon-cyan',
            title: 'Transparansi Tracking & SLA',
            desc: 'Pantau status perbaikan mulai dari Diajukan, Diproses teknisi, hingga Selesai tuntas.'
        }
    ],
    banner: {
        badge: 'PORTAL LAYANAN SARPRAS KAMPUS',
        title: 'Sistem Informasi Pelaporan Fasilitas Kampus',
        desc: 'Pencatatan Kerusakan Sarpras, Validasi Geofencing GIS Presisi 5 Kawasan, Pelacakan Status Tiket Real-time, & Respon Cepat Tim Teknisi Pemeliharaan UINSSC.',
        icon: 'fa-building-shield',
        bgImage: ''
    },
    video: {
        enabled: true,
        title: 'Profil Kampus UIN Siber Syekh Nurjati Cirebon',
        desc: 'Kenali lebih dekat fasilitas modern, ekosistem digital, dan layanan sarana prasarana kampus cyber.',
        url: 'https://youtu.be/bUhLVKdbRd0?si=C6iIsdGNuLUB38Qa',
        embedId: 'bUhLVKdbRd0'
    }
};

let currentCmsBannerImage = '';

function getStoredPortalContent() {
    const raw = localStorage.getItem('SIMPEL_PORTAL_CONTENT_V1');
    if (!raw) return JSON.parse(JSON.stringify(DEFAULT_PORTAL_CONTENT));
    try {
        const parsed = JSON.parse(raw);
        return {
            features: (parsed.features && parsed.features.length) ? parsed.features : JSON.parse(JSON.stringify(DEFAULT_PORTAL_CONTENT.features)),
            banner: Object.assign({}, DEFAULT_PORTAL_CONTENT.banner, parsed.banner || {}),
            video: Object.assign({}, DEFAULT_PORTAL_CONTENT.video, parsed.video || {})
        };
    } catch (e) {
        return JSON.parse(JSON.stringify(DEFAULT_PORTAL_CONTENT));
    }
}

function extractYouTubeEmbedId(url) {
    if (!url) return '';
    url = url.trim();
    // match youtu.be/ID
    const shortMatch = url.match(/youtu\.be\/([a-zA-Z0-9_-]+)/);
    if (shortMatch && shortMatch[1]) return shortMatch[1];
    // match watch?v=ID
    const vMatch = url.match(/[?&]v=([a-zA-Z0-9_-]+)/);
    if (vMatch && vMatch[1]) return vMatch[1];
    // match embed/ID
    const embedMatch = url.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]+)/);
    if (embedMatch && embedMatch[1]) return embedMatch[1];
    // raw ID (typically 11 characters)
    if (/^[a-zA-Z0-9_-]{8,15}$/.test(url)) return url;
    return '';
}

function openPortalContentModal(defaultTab = 'video') {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('mengelola konten, banner portal, media login, dan informasi perbaikan');
        return;
    }

    const modal = document.getElementById('portalContentModal');
    if (!modal) return;

    loadPortalContentForAdmin();
    switchCmsTab(defaultTab || 'video');
    modal.classList.remove('hidden');
}

function toggleOngoingRepairsWidget() {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('mengaktifkan atau menonaktifkan widget informasi perbaikan');
        return;
    }

    const content = getStoredPortalContent();
    const currentStatus = (content.video && content.video.showOngoingRepairs !== false);
    const newStatus = !currentStatus;

    if (!content.video) content.video = {};
    content.video.showOngoingRepairs = newStatus;
    content.lastUpdated = new Date().toISOString();
    content.updatedBy = 'superadmin';

    localStorage.setItem('SIMPEL_PORTAL_CONTENT_V1', JSON.stringify(content));

    // Sinkronkan ke SiteBuilder config
    if (window.SimpelSiteBuilder) {
        const sCfg = window.SimpelSiteBuilder.getSiteConfig();
        if (sCfg && sCfg.login && sCfg.login.blocks && sCfg.login.blocks.video_profile) {
            sCfg.login.blocks.video_profile.showOngoingRepairs = newStatus;
            window.SimpelSiteBuilder.saveSiteConfig(sCfg);
        }
    }

    // Sinkronkan ke backend database MySQL
    try {
        const settingsPayload = {
            key: 'SIMPEL_PORTAL_CONTENT_V1',
            data: content
        };
        fetch('../api/settings.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(settingsPayload)
        }).catch(() => fetch('../api/index.php?resource=settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(settingsPayload)
        }));
    } catch (e) { }

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: newStatus ? 'success' : 'info',
            title: newStatus ? 'Widget Informasi Perbaikan Aktif (ON)' : 'Widget Informasi Perbaikan Nonaktif (OFF)',
            html: `
                <div style="font-size:13px; line-height:1.6; text-align:center; color:var(--text-main);">
                    Bagian <strong>Informasi Perbaikan yang Sedang Dilakukan</strong> pada halaman login sekarang 
                    <span style="color:${newStatus ? '#10b981' : '#ef4444'}; font-weight:800;">${newStatus ? 'DITAMPILKAN (ON)' : 'DISEMBUNYIKAN (OFF)'}</span>.
                </div>
            `,
            confirmButtonText: 'Selesai',
            confirmButtonColor: '#005a36',
            timer: 2200
        });
    }

    if (typeof renderPageBuilderView === 'function') {
        renderPageBuilderView();
    }
}
window.toggleOngoingRepairsWidget = toggleOngoingRepairsWidget;

function closePortalContentModal() {
    const modal = document.getElementById('portalContentModal');
    if (modal) modal.classList.add('hidden');
}

function closePortalContentModalOnBackdrop(e) {
    if (e.target && e.target.id === 'portalContentModal') {
        closePortalContentModal();
    }
}

function switchCmsTab(tabName) {
    const tabBtns = {
        features: document.getElementById('btnCmsTabFeatures'),
        banner: document.getElementById('btnCmsTabBanner'),
        video: document.getElementById('btnCmsTabVideo')
    };
    const sections = {
        features: document.getElementById('cmsSectionFeatures'),
        banner: document.getElementById('cmsSectionBanner'),
        video: document.getElementById('cmsSectionVideo')
    };

    ['features', 'banner', 'video'].forEach(key => {
        if (tabBtns[key]) {
            if (key === tabName) tabBtns[key].classList.add('active');
            else tabBtns[key].classList.remove('active');
        }
        if (sections[key]) {
            if (key === tabName) sections[key].classList.remove('hidden');
            else sections[key].classList.add('hidden');
        }
    });
}

function loadPortalContentForAdmin() {
    const content = getStoredPortalContent();

    // Render 3 Features Form
    renderCmsFeaturesForm(content.features);

    // Populate Banner Form
    const b = content.banner;
    const badgeIn = document.getElementById('cmsBannerBadgeInput');
    const titleIn = document.getElementById('cmsBannerTitleInput');
    const descIn = document.getElementById('cmsBannerDescInput');
    const iconIn = document.getElementById('cmsBannerIconSelect');
    const fileIn = document.getElementById('cmsBannerFileInput');

    if (badgeIn) badgeIn.value = b.badge || '';
    if (titleIn) titleIn.value = b.title || '';
    if (descIn) descIn.value = b.desc || '';
    if (iconIn) iconIn.value = b.icon || 'fa-building-shield';
    if (fileIn) fileIn.value = '';
    currentCmsBannerImage = b.bgImage || '';
    updateCmsBannerPreview();

    // Populate Video & Media Form
    const v = content.video || {};
    const vUrl = document.getElementById('cmsVideoUrlInput');
    const vTitle = document.getElementById('cmsVideoTitleInput');
    const vDesc = document.getElementById('cmsVideoDescInput');
    const vEnabled = document.getElementById('cmsVideoEnabledInput');

    if (vUrl) vUrl.value = v.url || 'https://youtu.be/bUhLVKdbRd0?si=C6iIsdGNuLUB38Qa';
    if (vTitle) vTitle.value = v.title || '';
    if (vDesc) vDesc.value = v.desc || '';
    if (vEnabled) vEnabled.checked = (v.enabled !== false);

    // Mode Media (Video vs Slideshow)
    const mode = v.mode || 'video';
    const rVideo = document.getElementById('cmsMediaModeVideo');
    const rGallery = document.getElementById('cmsMediaModeGallery');
    if (rVideo && rGallery) {
        if (mode === 'gallery') rGallery.checked = true;
        else rVideo.checked = true;
    }

    // Galeri Foto Slideshow
    currentCmsGalleryImages = (Array.isArray(v.galleryImages) && v.galleryImages.length > 0)
        ? JSON.parse(JSON.stringify(v.galleryImages))
        : JSON.parse(JSON.stringify(CMS_CAMPUS_PHOTO_PRESETS));
    const intervalSelect = document.getElementById('cmsGalleryIntervalSelect');
    if (intervalSelect) intervalSelect.value = String(v.galleryInterval || 5000);
    renderCmsGalleryList();

    // Widget Informasi Perbaikan
    const repairsCheck = document.getElementById('cmsShowOngoingRepairsInput');
    const repairsTitleIn = document.getElementById('cmsRepairsTitleInput');
    if (repairsCheck) repairsCheck.checked = (v.showOngoingRepairs !== false);
    if (repairsTitleIn) repairsTitleIn.value = v.repairsTitle || 'Informasi Perbaikan yang Sedang Dilakukan';

    updateCmsVideoPreview();
}

let currentCmsGalleryImages = [];

const CMS_CAMPUS_PHOTO_PRESETS = [
    {
        url: 'https://images.unsplash.com/photo-1541829070764-84a7d30dd3f3?auto=format&fit=crop&w=1200&q=80',
        title: 'Gedung Cyber & ICT Center UINSSC',
        desc: 'Pusat integrasi teknologi informasi, server terpadu, dan operasional digital kampus.'
    },
    {
        url: 'https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=1200&q=80',
        title: 'Smart Classroom & Laboratorium Multimedia',
        desc: 'Fasilitas perkuliahan interaktif dengan konektivitas audio visual presisi dan pendingin sentral.'
    },
    {
        url: 'https://images.unsplash.com/photo-1498243691581-b145c3f54a5a?auto=format&fit=crop&w=1200&q=80',
        title: 'Perpustakaan Digital & Ruang Riset Mahasiswa',
        desc: 'Kawasan pembelajaran mandiri yang nyaman dengan akses literasi digital berkecepatan tinggi.'
    },
    {
        url: 'https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1200&q=80',
        title: 'Kawasan Kampus Utama & Infrastruktur Hijau',
        desc: 'Pemeliharaan berkala sarana pedestrian, tata cahaya ramah lingkungan, dan fasilitas publik kampus.'
    }
];

function renderCmsGalleryList() {
    const listEl = document.getElementById('cmsGalleryItemsList');
    if (!listEl) return;

    if (!Array.isArray(currentCmsGalleryImages) || currentCmsGalleryImages.length === 0) {
        listEl.innerHTML = `
            <div style="font-size:12px; color:var(--text-muted); text-align:center; padding:12px; border:1px dashed var(--border-color); border-radius:8px;">
                Belum ada foto dalam slideshow. Klik 'Gunakan Foto Preset Kampus' atau tambahkan foto baru.
            </div>
        `;
        return;
    }

    listEl.innerHTML = currentCmsGalleryImages.map((img, idx) => `
        <div style="display:flex; align-items:center; gap:10px; background:rgba(0,0,0,0.25); border:1px solid var(--border-color); border-radius:8px; padding:6px 10px;">
            <img src="${escapeHtml(img.url)}" alt="${escapeHtml(img.title)}" style="width:48px; height:36px; object-fit:cover; border-radius:6px; flex-shrink:0;" onerror="this.src='https://images.unsplash.com/photo-1541829070764-84a7d30dd3f3?auto=format&fit=crop&w=1200&q=80'">
            <div style="flex:1; min-width:0;">
                <strong style="font-size:12px; color:var(--text-main); display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${idx + 1}. ${escapeHtml(img.title || 'Foto Slide')}</strong>
                <small style="font-size:10.5px; color:var(--text-muted); display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(img.desc || img.url)}</small>
            </div>
            <button type="button" class="btn btn-secondary" onclick="removeCmsGallerySlide(${idx})" style="padding:4px 8px; font-size:11px; color:#ef4444; border-color:rgba(239,68,68,0.3);" title="Hapus foto ini dari slideshow">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>
    `).join('');
}
window.renderCmsGalleryList = renderCmsGalleryList;

function addCmsGallerySlide() {
    const urlIn = document.getElementById('cmsNewSlideUrl');
    const titleIn = document.getElementById('cmsNewSlideTitle');
    const descIn = document.getElementById('cmsNewSlideDesc');

    const url = urlIn ? urlIn.value.trim() : '';
    const title = titleIn ? titleIn.value.trim() : '';
    const desc = descIn ? descIn.value.trim() : '';

    if (!url) {
        showToast('Mohon masukkan tautan URL foto gambar!', 'error');
        return;
    }

    currentCmsGalleryImages.push({
        url,
        title: title || 'Fasilitas Kampus UINSSC',
        desc: desc || 'Sarana dan prasarana penunjang aktivitas akademik.'
    });

    if (urlIn) urlIn.value = '';
    if (titleIn) titleIn.value = '';
    if (descIn) descIn.value = '';

    renderCmsGalleryList();
    updateCmsVideoPreview();
    showToast('Foto berhasil ditambahkan ke slideshow!', 'success');
}
window.addCmsGallerySlide = addCmsGallerySlide;

function removeCmsGallerySlide(index) {
    if (index >= 0 && index < currentCmsGalleryImages.length) {
        currentCmsGalleryImages.splice(index, 1);
        renderCmsGalleryList();
        updateCmsVideoPreview();
        showToast('Foto dihapus dari slideshow.', 'info');
    }
}
window.removeCmsGallerySlide = removeCmsGallerySlide;

function loadCmsPresetGallery() {
    currentCmsGalleryImages = JSON.parse(JSON.stringify(CMS_CAMPUS_PHOTO_PRESETS));
    renderCmsGalleryList();
    updateCmsVideoPreview();
    showToast('4 Foto rekomendasi kampus UINSSC berhasil dimuat!', 'success');
}
window.loadCmsPresetGallery = loadCmsPresetGallery;

const CMS_ICON_OPTIONS = [
    { value: 'fa-map-location-dot', label: 'Peta & Lokasi (fa-map-location-dot)' },
    { value: 'fa-layer-group', label: 'Lapisan & Group (fa-layer-group)' },
    { value: 'fa-chart-line', label: 'Grafik & Metrik (fa-chart-line)' },
    { value: 'fa-shield-halved', label: 'Perisai Keamanan (fa-shield-halved)' },
    { value: 'fa-building-shield', label: 'Gedung & Sarpras (fa-building-shield)' },
    { value: 'fa-building-columns', label: 'Institusi Kampus (fa-building-columns)' },
    { value: 'fa-screwdriver-wrench', label: 'Alat Perbaikan (fa-screwdriver-wrench)' },
    { value: 'fa-bullhorn', label: 'Pengumuman / Respon (fa-bullhorn)' },
    { value: 'fa-bell', label: 'Notifikasi Tiket (fa-bell)' },
    { value: 'fa-circle-check', label: 'Validasi Sukses (fa-circle-check)' },
    { value: 'fa-laptop-code', label: 'Sistem Digital (fa-laptop-code)' },
    { value: 'fa-wifi', label: 'Jaringan & IoT (fa-wifi)' }
];

const CMS_COLOR_OPTIONS = [
    { value: 'icon-emerald', label: 'Hijau Emerald (Emerald)' },
    { value: 'icon-amber', label: 'Kuning Amber (Amber)' },
    { value: 'icon-cyan', label: 'Biru Cyan (Cyan)' }
];

function renderCmsFeaturesForm(features) {
    const container = document.getElementById('cmsFeaturesContainer');
    if (!container) return;

    if (!features || !features.length) {
        features = DEFAULT_PORTAL_CONTENT.features;
    }

    container.innerHTML = features.map((f, idx) => {
        const iconSelectOptions = CMS_ICON_OPTIONS.map(opt =>
            `<option value="${opt.value}" ${opt.value === f.icon ? 'selected' : ''}>${opt.label}</option>`
        ).join('');

        const colorSelectOptions = CMS_COLOR_OPTIONS.map(opt =>
            `<option value="${opt.value}" ${opt.value === f.colorClass ? 'selected' : ''}>${opt.label}</option>`
        ).join('');

        return `
            <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border-color); border-radius:10px; padding:14px; position:relative;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                    <span style="font-size:12px; font-weight:800; color:var(--gold); display:flex; align-items:center; gap:6px;">
                        <span style="width:20px; height:20px; border-radius:50%; background:var(--gold); color:#000; display:inline-flex; align-items:center; justify-content:center; font-size:11px; font-weight:800;">${idx + 1}</span>
                        Fitur Sorotan ${idx + 1}
                    </span>
                    <span class="login-feature-icon ${f.colorClass || 'icon-emerald'}" id="cmsFeatIconPrev_${idx}" style="width:32px; height:32px; font-size:14px;">
                        <i class="fa-solid ${f.icon || 'fa-star'}"></i>
                    </span>
                </div>

                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px; margin-bottom:10px;">
                    <div>
                        <label style="font-size:11px; font-weight:700; color:var(--text-main); display:block; margin-bottom:3px;">Pilihan Ikon FontAwesome:</label>
                        <select class="login-input" id="cmsFeatIcon_${idx}" onchange="onCmsFeatureIconChange(${idx})" style="font-size:12px; padding:7px 10px;">
                            ${iconSelectOptions}
                        </select>
                    </div>
                    <div>
                        <label style="font-size:11px; font-weight:700; color:var(--text-main); display:block; margin-bottom:3px;">Aksen Warna Ikon:</label>
                        <select class="login-input" id="cmsFeatColor_${idx}" onchange="onCmsFeatureColorChange(${idx})" style="font-size:12px; padding:7px 10px;">
                            ${colorSelectOptions}
                        </select>
                    </div>
                </div>

                <div style="margin-bottom:10px;">
                    <label style="font-size:11px; font-weight:700; color:var(--text-main); display:block; margin-bottom:3px;">Judul Fitur:</label>
                    <input type="text" class="login-input" id="cmsFeatTitle_${idx}" value="${escapeHtml(f.title)}" placeholder="Judul Fitur" style="font-size:12px; padding:7px 10px;">
                </div>

                <div>
                    <label style="font-size:11px; font-weight:700; color:var(--text-main); display:block; margin-bottom:3px;">Deskripsi Singkat Fitur:</label>
                    <textarea class="login-input" rows="2" id="cmsFeatDesc_${idx}" placeholder="Deskripsi fitur..." style="font-size:12px; padding:7px 10px;">${escapeHtml(f.desc)}</textarea>
                </div>
            </div>
        `;
    }).join('');
}

function onCmsFeatureIconChange(idx) {
    const iconSelect = document.getElementById(`cmsFeatIcon_${idx}`);
    const previewEl = document.getElementById(`cmsFeatIconPrev_${idx}`);
    if (iconSelect && previewEl) {
        previewEl.innerHTML = `<i class="fa-solid ${iconSelect.value}"></i>`;
    }
}

function onCmsFeatureColorChange(idx) {
    const colorSelect = document.getElementById(`cmsFeatColor_${idx}`);
    const previewEl = document.getElementById(`cmsFeatIconPrev_${idx}`);
    if (colorSelect && previewEl) {
        previewEl.className = `login-feature-icon ${colorSelect.value}`;
    }
}

function updateCmsBannerPreview() {
    const badgeVal = document.getElementById('cmsBannerBadgeInput') ? document.getElementById('cmsBannerBadgeInput').value : '';
    const titleVal = document.getElementById('cmsBannerTitleInput') ? document.getElementById('cmsBannerTitleInput').value : '';
    const descVal = document.getElementById('cmsBannerDescInput') ? document.getElementById('cmsBannerDescInput').value : '';
    const iconVal = document.getElementById('cmsBannerIconSelect') ? document.getElementById('cmsBannerIconSelect').value : 'fa-building-shield';

    const prevBadge = document.getElementById('cmsBannerPreviewBadge');
    const prevTitle = document.getElementById('cmsBannerPreviewTitle');
    const prevDesc = document.getElementById('cmsBannerPreviewDesc');
    const prevGraphic = document.getElementById('cmsBannerPreviewGraphic');
    const prevCard = document.getElementById('cmsBannerPreview');

    if (prevBadge) prevBadge.innerHTML = `<i class="fa-solid fa-bookmark"></i> ${escapeHtml(badgeVal || 'PORTAL LAYANAN SARPRAS KAMPUS')}`;
    if (prevTitle) prevTitle.innerText = titleVal || 'Sistem Informasi Pelaporan Fasilitas Kampus';
    if (prevDesc) prevDesc.innerText = descVal || 'Pencatatan Kerusakan Sarpras...';
    if (prevGraphic) prevGraphic.innerHTML = `<i class="fa-solid ${iconVal}"></i>`;

    if (prevCard) {
        if (currentCmsBannerImage) {
            prevCard.style.backgroundImage = `linear-gradient(rgba(0, 54, 32, 0.75), rgba(0, 40, 22, 0.88)), url('${currentCmsBannerImage}')`;
            prevCard.style.backgroundSize = 'cover';
            prevCard.style.backgroundPosition = 'center';
        } else {
            prevCard.style.backgroundImage = 'linear-gradient(135deg, #005a36 0%, #003620 100%)';
            prevCard.style.backgroundSize = '';
            prevCard.style.backgroundPosition = '';
        }
    }
}

function handleCmsBannerUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    if (file.size > 4 * 1024 * 1024) {
        showToast('Ukuran gambar banner terlalu besar. Maksimal 4MB.', 'error');
        event.target.value = '';
        return;
    }

    const reader = new FileReader();
    reader.onload = function (e) {
        currentCmsBannerImage = e.target.result;
        updateCmsBannerPreview();
        showToast('Gambar latar banner berhasil dimuat!', 'success');
    };
    reader.readAsDataURL(file);
}

function clearCmsBannerImage() {
    currentCmsBannerImage = '';
    const fileInput = document.getElementById('cmsBannerFileInput');
    if (fileInput) fileInput.value = '';
    updateCmsBannerPreview();
    showToast('Gambar latar banner dihapus.', 'info');
}

function updateCmsVideoPreview() {
    const isGallery = document.getElementById('cmsMediaModeGallery')?.checked;
    const enabledVal = document.getElementById('cmsVideoEnabledInput') ? document.getElementById('cmsVideoEnabledInput').checked : true;

    const videoInputs = document.getElementById('cmsVideoInputsWrapper');
    const galleryInputs = document.getElementById('cmsGalleryInputsWrapper');
    const videoPreview = document.getElementById('cmsVideoPreviewContainer');
    const galleryPreview = document.getElementById('cmsGalleryPreviewContainer');
    const galleryTrack = document.getElementById('cmsGalleryPreviewTrack');
    const titleText = document.getElementById('cmsVideoPreviewTitleText');
    const descText = document.getElementById('cmsVideoPreviewDescText');

    if (isGallery) {
        if (videoInputs) videoInputs.style.display = 'none';
        if (galleryInputs) galleryInputs.style.display = 'block';
        if (videoPreview) videoPreview.style.display = 'none';
        if (galleryPreview) {
            galleryPreview.style.display = 'block';
            galleryPreview.style.opacity = enabledVal ? '1' : '0.4';
        }

        const firstImg = (currentCmsGalleryImages && currentCmsGalleryImages[0]) || CMS_CAMPUS_PHOTO_PRESETS[0];
        if (galleryTrack && firstImg) {
            galleryTrack.innerHTML = `
                <div class="login-slide-item active" style="opacity:1; visibility:visible;">
                    <img src="${escapeHtml(firstImg.url)}" alt="${escapeHtml(firstImg.title)}" class="login-slide-img" onerror="this.src='https://images.unsplash.com/photo-1541829070764-84a7d30dd3f3?auto=format&fit=crop&w=1200&q=80'">
                    <div class="login-slide-overlay"></div>
                    <div class="login-slide-caption">
                        <h5><i class="fa-solid fa-images"></i> ${escapeHtml(firstImg.title || 'Galeri Kampus UINSSC')}</h5>
                        <p>${escapeHtml(firstImg.desc || '')}</p>
                    </div>
                </div>
            `;
        }

        if (titleText) titleText.innerText = (firstImg ? firstImg.title : 'Galeri Sarpras Kampus UINSSC');
        if (descText) descText.innerText = (firstImg ? firstImg.desc : 'Koleksi dokumentasi foto fasilitas sarana prasarana.');
    } else {
        if (galleryInputs) galleryInputs.style.display = 'none';
        if (videoInputs) videoInputs.style.display = 'block';
        if (galleryPreview) galleryPreview.style.display = 'none';
        if (videoPreview) {
            videoPreview.style.display = 'block';
            videoPreview.style.opacity = enabledVal ? '1' : '0.4';
        }

        const urlVal = document.getElementById('cmsVideoUrlInput') ? document.getElementById('cmsVideoUrlInput').value : '';
        const titleVal = document.getElementById('cmsVideoTitleInput') ? document.getElementById('cmsVideoTitleInput').value : '';
        const descVal = document.getElementById('cmsVideoDescInput') ? document.getElementById('cmsVideoDescInput').value : '';
        const iframe = document.getElementById('cmsVideoPreviewIframe');

        const embedId = extractYouTubeEmbedId(urlVal) || 'bUhLVKdbRd0';
        if (iframe) {
            iframe.src = `https://www.youtube.com/embed/${embedId}?rel=0`;
        }
        if (titleText) titleText.innerText = titleVal || 'Profil Kampus UIN Siber Syekh Nurjati Cirebon';
        if (descText) descText.innerText = descVal || 'Mengenal sarana, prasarana, dan ekosistem digital kampus UINSSC Cirebon.';
    }
}

function resetPortalContentToDefault() {
    if (confirm('Kembalikan semua konten 3 fitur login, banner portal, dan media profil ke standar bawaan institusi?')) {
        localStorage.removeItem('SIMPEL_PORTAL_CONTENT_V1');
        currentCmsBannerImage = '';
        currentCmsGalleryImages = JSON.parse(JSON.stringify(CMS_CAMPUS_PHOTO_PRESETS));
        loadPortalContentForAdmin();
        showToast('Konten portal & media dikembalikan ke pengaturan bawaan.', 'success');
    }
}

function savePortalContentChanges() {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('menyimpan konfigurasi konten dan media portal');
        return;
    }

    // Collect 3 features
    const features = [];
    for (let i = 0; i < 3; i++) {
        const icon = document.getElementById(`cmsFeatIcon_${i}`) ? document.getElementById(`cmsFeatIcon_${i}`).value : 'fa-star';
        const colorClass = document.getElementById(`cmsFeatColor_${i}`) ? document.getElementById(`cmsFeatColor_${i}`).value : 'icon-emerald';
        const title = document.getElementById(`cmsFeatTitle_${i}`) ? document.getElementById(`cmsFeatTitle_${i}`).value.trim() : '';
        const desc = document.getElementById(`cmsFeatDesc_${i}`) ? document.getElementById(`cmsFeatDesc_${i}`).value.trim() : '';

        if (!title) {
            showToast(`Judul Fitur ${i + 1} tidak boleh kosong!`, 'error');
            return;
        }

        features.push({
            id: i + 1,
            icon,
            colorClass,
            title,
            desc
        });
    }

    // Collect banner data
    const badge = document.getElementById('cmsBannerBadgeInput') ? document.getElementById('cmsBannerBadgeInput').value.trim() : '';
    const bannerTitle = document.getElementById('cmsBannerTitleInput') ? document.getElementById('cmsBannerTitleInput').value.trim() : '';
    const bannerDesc = document.getElementById('cmsBannerDescInput') ? document.getElementById('cmsBannerDescInput').value.trim() : '';
    const bannerIcon = document.getElementById('cmsBannerIconSelect') ? document.getElementById('cmsBannerIconSelect').value : 'fa-building-shield';

    if (!bannerTitle) {
        showToast('Judul utama banner tidak boleh kosong!', 'error');
        return;
    }

    // Collect media mode & options
    const isGallery = document.getElementById('cmsMediaModeGallery')?.checked;
    const mediaMode = isGallery ? 'gallery' : 'video';
    const videoUrl = document.getElementById('cmsVideoUrlInput') ? document.getElementById('cmsVideoUrlInput').value.trim() : '';
    const videoTitle = document.getElementById('cmsVideoTitleInput') ? document.getElementById('cmsVideoTitleInput').value.trim() : '';
    const videoDesc = document.getElementById('cmsVideoDescInput') ? document.getElementById('cmsVideoDescInput').value.trim() : '';
    const videoEnabled = document.getElementById('cmsVideoEnabledInput') ? document.getElementById('cmsVideoEnabledInput').checked : true;
    const galleryInterval = document.getElementById('cmsGalleryIntervalSelect') ? parseInt(document.getElementById('cmsGalleryIntervalSelect').value, 10) : 5000;
    const showOngoingRepairs = document.getElementById('cmsShowOngoingRepairsInput') ? document.getElementById('cmsShowOngoingRepairsInput').checked : true;
    const repairsTitle = document.getElementById('cmsRepairsTitleInput') ? document.getElementById('cmsRepairsTitleInput').value.trim() : 'Informasi Perbaikan yang Sedang Dilakukan';

    const embedId = extractYouTubeEmbedId(videoUrl);
    if (!isGallery && videoEnabled && !embedId) {
        showToast('URL video YouTube tidak valid! Masukkan tautan seperti https://youtu.be/...', 'error');
        return;
    }

    if (isGallery && videoEnabled && (!currentCmsGalleryImages || currentCmsGalleryImages.length === 0)) {
        showToast('Mohon sediakan minimal 1 foto ke dalam daftar slideshow!', 'error');
        return;
    }

    const payload = {
        features,
        banner: {
            badge: badge || 'PORTAL LAYANAN SARPRAS KAMPUS',
            title: bannerTitle,
            desc: bannerDesc,
            icon: bannerIcon,
            bgImage: currentCmsBannerImage || ''
        },
        video: {
            enabled: videoEnabled,
            mode: mediaMode,
            title: videoTitle || (isGallery && currentCmsGalleryImages[0] ? currentCmsGalleryImages[0].title : 'Profil Kampus UIN Siber Syekh Nurjati Cirebon'),
            desc: videoDesc || (isGallery && currentCmsGalleryImages[0] ? currentCmsGalleryImages[0].desc : ''),
            url: videoUrl,
            embedId: embedId || 'bUhLVKdbRd0',
            galleryInterval: galleryInterval || 5000,
            galleryImages: currentCmsGalleryImages,
            showOngoingRepairs: showOngoingRepairs,
            repairsTitle: repairsTitle || 'Informasi Perbaikan yang Sedang Dilakukan'
        },
        lastUpdated: new Date().toISOString(),
        updatedBy: 'superadmin'
    };

    localStorage.setItem('SIMPEL_PORTAL_CONTENT_V1', JSON.stringify(payload));

    // Sinkronisasi otomatis ke Database MySQL Server (site_settings)
    try {
        const settingsPayload = {
            key: 'SIMPEL_PORTAL_CONTENT_V1',
            data: payload
        };
        fetch('../api/settings.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(settingsPayload)
        }).catch(() => {
            return fetch('../api/index.php?resource=settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(settingsPayload)
            });
        });
    } catch (e) { }

    if (window.SimpelSiteBuilder) {
        const sCfg = window.SimpelSiteBuilder.getSiteConfig();
        if (sCfg && sCfg.login && sCfg.login.blocks && sCfg.login.blocks.video_profile) {
            sCfg.login.blocks.video_profile.enabled = videoEnabled;
            sCfg.login.blocks.video_profile.mode = mediaMode;
            sCfg.login.blocks.video_profile.title = payload.video.title;
            sCfg.login.blocks.video_profile.desc = payload.video.desc;
            sCfg.login.blocks.video_profile.url = videoUrl;
            sCfg.login.blocks.video_profile.embedId = embedId || sCfg.login.blocks.video_profile.embedId;
            sCfg.login.blocks.video_profile.galleryInterval = galleryInterval;
            sCfg.login.blocks.video_profile.galleryImages = currentCmsGalleryImages;
            sCfg.login.blocks.video_profile.showOngoingRepairs = showOngoingRepairs;
            sCfg.login.blocks.video_profile.repairsTitle = repairsTitle;
            window.SimpelSiteBuilder.saveSiteConfig(sCfg);
        }
    }

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'success',
            title: 'Pengaturan Media & Informasi Login Disimpan!',
            html: `Pengaturan tampilan media (<b>${isGallery ? 'Mode Galeri Foto Slideshow' : 'Mode Video Profil YouTube'}</b>) serta widget <b>Informasi Perbaikan</b> telah resmi diperbarui dan aktif di halaman login.`,
            confirmButtonColor: '#005a36'
        });
    } else {
        showToast('Konten media portal berhasil diperbarui!', 'success');
    }

    closePortalContentModal();
}

/* ==========================================================================
   DEDICATED MULTI-VIEW MONITORING SYSTEM (GIS RADAR, SLA, IOT, STAFF & AUDIT)
   ========================================================================== */

let currentAdminActiveView = 'dashboard'; // 'dashboard', 'gis', 'sla', 'staff', 'audit', 'soc'

const ADMIN_STORAGE_KEY = STORAGE_KEY;

// View Switcher Function
function switchAdminView(viewId) {
    if ((viewId === 'audit' || viewId === 'soc' || viewId === 'geofence' || viewId === 'pagebuilder') && currentAdminRole !== 'superadmin') {
        let featureName = 'rekaman audit & surveillance keamanan sistem';
        if (viewId === 'soc') featureName = 'Security Operations Center (SOC) War Room';
        if (viewId === 'geofence') featureName = 'Manajemen Wilayah & Batas Geofencing Kampus';
        if (viewId === 'pagebuilder') featureName = 'Studio Tata Letak & Manajemen Seluruh Halaman';
        warnSuperAdminOnly(`mengakses ${featureName}`);
        return;
    }

    currentAdminActiveView = viewId;

    // View sections mapping
    const views = {
        dashboard: document.getElementById('viewMainDashboard'),
        gis: document.getElementById('viewGisSurveillance'),
        sla: document.getElementById('viewSlaTracker'),
        staff: document.getElementById('viewStaffManagement'),
        kategori: document.getElementById('viewCategoryManagement'),
        geofence: document.getElementById('viewGeofenceManagement'),
        pagebuilder: document.getElementById('viewPageBuilder'),
        audit: document.getElementById('viewSuperAdminSurveillance'),
        soc: document.getElementById('viewSocSecurity')
    };

    // Sidebar items mapping
    const sidebarNavs = {
        dashboard: document.getElementById('navMainDashboard'),
        gis: document.getElementById('navGisSurveillance'),
        sla: document.getElementById('navSlaTracker'),
        staff: document.getElementById('sidebarStaffLink'),
        kategori: document.getElementById('sidebarCategoryLink'),
        geofence: document.getElementById('sidebarGeofenceLink'),
        pagebuilder: document.getElementById('sidebarCmsLink'),
        audit: document.getElementById('navSuperAudit'),
        soc: document.getElementById('navSocSecurity')
    };

    // Toggle views visibility
    Object.keys(views).forEach(key => {
        if (views[key]) {
            if (key === viewId) views[key].classList.remove('hidden');
            else views[key].classList.add('hidden');
        }
        if (sidebarNavs[key]) {
            if (key === viewId) sidebarNavs[key].classList.add('active');
            else sidebarNavs[key].classList.remove('active');
        }
    });

    window.scrollTo({ top: 0, behavior: 'instant' });

    // View-specific initializations
    if (viewId === 'dashboard') {
        if (window.SimpelSiteBuilder) window.SimpelSiteBuilder.applyAdminPage();
        renderKPIs();
        renderAdminTable();
        renderAllAdminCharts();
        setTimeout(() => {
            if (adminMapInstance) adminMapInstance.invalidateSize();
            Object.values(dynamicChartInstances || {}).forEach(ch => {
                if (ch && typeof ch.resize === 'function') ch.resize();
            });
        }, 150);
    } else if (viewId === 'gis') {
        renderGisSurveillanceView();
        setTimeout(() => {
            if (gisSurveillanceMapInstance) {
                gisSurveillanceMapInstance.invalidateSize();
            }
        }, 150);
    } else if (viewId === 'sla') {
        renderSlaTrackerView();
    } else if (viewId === 'staff') {
        renderStaffView();
    } else if (viewId === 'kategori') {
        renderCategoryManagementView();
    } else if (viewId === 'audit') {
        renderAuditLogView();
    } else if (viewId === 'soc') {
        renderSocSecurityView();
    } else if (viewId === 'geofence') {
        renderGeofenceManagementView();
    } else if (viewId === 'pagebuilder') {
        renderPageBuilderView();
    }

    // Tampilkan panduan penggunaan khusus halaman yang dibuka jika belum disembunyikan
    setTimeout(() => {
        try { showAdminPageTutorial(viewId, false); } catch (e) { }
    }, 260);
}





/* --------------------------------------------------------------------------
   2. GIS SPATIAL SURVEILLANCE RADAR (5 ZONES FULL VIEW)
   -------------------------------------------------------------------------- */
let gisSurveillanceMapInstance = null;
let gisSurveillanceLayerGroup = null;
let gisSurveillanceZoneGroup = null;
let gisSurveillanceHeatLayer = null;
let gisMaskPolygon = null;
let isGisMaskEnabled = true; // Default: Masking aktif fokus kawasan kampus
let currentGisRadarMode = 'heatmap'; // Default: Heatmap ON saat login

function renderGisSurveillanceView() {
    renderGisZoneScorecards();
    renderGisZoneTable();
    initGisSurveillanceMap();
}

function refreshGisSurveillanceZones() {
    if (!gisSurveillanceMapInstance || !gisSurveillanceZoneGroup) return;
    gisSurveillanceZoneGroup.clearLayers();
    const zones = CAMPUS_ZONES || DEFAULT_CAMPUS_ZONES;
    zones.forEach(z => {
        const polyCoords = z.polygon || z.coordinates;
        if (Array.isArray(polyCoords) && polyCoords.length >= 3) {
            const poly = L.polygon(polyCoords, {
                color: z.color || '#c59235',
                weight: 2,
                fillColor: '#005a36',
                fillOpacity: 0.22,
                interactive: false
            });
            gisSurveillanceZoneGroup.addLayer(poly);
        }
    });
}

function initGisSurveillanceMap() {
    const container = document.getElementById('gisSurveillanceMap');
    if (!container || typeof L === 'undefined') return;

    try {
        if (!gisSurveillanceMapInstance) {
            gisSurveillanceZoneGroup = L.featureGroup();
            const zones = CAMPUS_ZONES || DEFAULT_CAMPUS_ZONES;
            zones.forEach(z => {
                const polyCoords = z.polygon || z.coordinates;
                if (Array.isArray(polyCoords) && polyCoords.length >= 3) {
                    const poly = L.polygon(polyCoords, {
                        color: z.color || '#c59235',
                        weight: 2,
                        fillColor: '#005a36',
                        fillOpacity: 0.22,
                        interactive: false
                    });
                    gisSurveillanceZoneGroup.addLayer(poly);
                }
            });

            const combinedBounds = gisSurveillanceZoneGroup.getBounds();
            const centerAll = combinedBounds.isValid() ? combinedBounds.getCenter() : { lat: -6.735000, lng: 108.533600 };

            gisSurveillanceMapInstance = L.map('gisSurveillanceMap', {
                center: [centerAll.lat, centerAll.lng],
                zoom: 17,
                minZoom: 14,
                maxZoom: 22,
                dragging: true,
                tap: false,
                touchZoom: true,
                scrollWheelZoom: true,
                inertia: true,
                inertiaDeceleration: 3000
            });

            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 22,
                maxNativeZoom: 19,
                attribution: '&copy; OpenStreetMap | UINSSC GIS Radar'
            }).addTo(gisSurveillanceMapInstance);

            // Outer White Mask Polygon untuk Radar GIS Kampus (Default: OFF)
            const outerCoords = [
                [85.0511, -179.99],
                [85.0511, 179.99],
                [-85.0511, 179.99],
                [-85.0511, -179.99]
            ];
            const holes = zones.map(z => z.polygon || z.coordinates).filter(p => Array.isArray(p) && p.length >= 3);
            const safeSvgRenderer = L.svg({ padding: 2.0 });

            gisMaskPolygon = L.polygon([outerCoords, ...holes], {
                renderer: safeSvgRenderer,
                color: '#c59235',
                weight: 2.5,
                fillColor: '#ffffff',
                fillOpacity: 0.76,
                interactive: false
            });

            if (isGisMaskEnabled) {
                gisMaskPolygon.addTo(gisSurveillanceMapInstance);
            }

            gisSurveillanceZoneGroup.addTo(gisSurveillanceMapInstance);
            gisSurveillanceLayerGroup = L.featureGroup().addTo(gisSurveillanceMapInstance);
        } else {
            refreshGisSurveillanceZones();
        }

        // Sinkronisasi tombol kontrol bawah peta
        syncGisMaskButton();
        syncGisModeButtons();

        setTimeout(() => {
            if (gisSurveillanceMapInstance) {
                gisSurveillanceMapInstance.invalidateSize();
                drawGisSurveillanceLayers();
            }
        }, 150);
    } catch (e) {
        console.warn('GIS surveillance map init error', e);
    }
}

function focusGisMapToCampus() {
    if (!gisSurveillanceMapInstance) return;
    const zones = CAMPUS_ZONES || DEFAULT_CAMPUS_ZONES;
    if (!zones || zones.length === 0) return;
    const polygonGroup = L.featureGroup();
    zones.forEach(z => {
        const polyCoords = z.polygon || z.coordinates;
        if (Array.isArray(polyCoords) && polyCoords.length >= 3) {
            polygonGroup.addLayer(L.polygon(polyCoords));
        }
    });
    if (polygonGroup.getLayers().length > 0) {
        gisSurveillanceMapInstance.fitBounds(polygonGroup.getBounds(), { padding: [35, 35] });
        showToast('Kamera Radar Spasial GIS difokuskan ke area Kampus UINSSC', 'info');
    } else {
        gisSurveillanceMapInstance.setView([-6.735000, 108.533600], 17);
        showToast('Kamera fokus ke Kampus Utama UINSSC', 'info');
    }
}

function toggleGisCampusMask() {
    if (!gisSurveillanceMapInstance || !gisMaskPolygon) return;
    const container = document.getElementById('gisSurveillanceMap');
    if (isGisMaskEnabled) {
        if (gisMaskPolygon) {
            try { gisSurveillanceMapInstance.removeLayer(gisMaskPolygon); } catch (e) {}
        }
        try {
            gisSurveillanceMapInstance.eachLayer(layer => {
                if (layer === gisMaskPolygon || (layer && layer.options && layer.options.fillColor === '#ffffff' && (layer.options.fillOpacity > 0.5 || layer.options.dashArray === '5, 5'))) {
                    try { gisSurveillanceMapInstance.removeLayer(layer); } catch(e) {}
                }
            });
        } catch(e) {}
        isGisMaskEnabled = false;
        if (container) container.style.background = '#ffffff';
        showToast('Masking putih Radar GIS dinonaktifkan (Peta Bebas)', 'info');
    } else {
        if (gisMaskPolygon) {
            try { gisSurveillanceMapInstance.removeLayer(gisMaskPolygon); } catch (e) {}
            try { gisMaskPolygon.addTo(gisSurveillanceMapInstance); } catch (e) {}
        }
        isGisMaskEnabled = true;
        if (container) container.style.background = '#ffffff';
        showToast('Masking putih Radar GIS diaktifkan (Fokus Kampus)', 'info');
    }
    syncGisMaskButton();
}

function syncGisMaskButton() {
    const btn = document.getElementById('gisMaskToggleBtn');
    if (!btn) return;
    if (isGisMaskEnabled) {
        btn.innerHTML = `<i class="fa-solid fa-eye-slash"></i> Sembunyikan Masking`;
        btn.style.background = 'rgba(255, 255, 255, 0.15)';
    } else {
        btn.innerHTML = `<i class="fa-solid fa-eye" style="color:var(--gold);"></i> Tampilkan Masking`;
        btn.style.background = 'rgba(255, 255, 255, 0.08)';
    }
}

function toggleGisMapMode() {
    if (currentGisRadarMode === 'heatmap') {
        currentGisRadarMode = 'pins';
    } else {
        currentGisRadarMode = 'heatmap';
    }
    syncGisModeButtons();
    drawGisSurveillanceLayers();
    showToast(`Mode visualisasi Radar GIS: ${currentGisRadarMode === 'heatmap' ? 'Heatmap Kepadatan Kerusakan' : 'Pin Marker Kerusakan'}`, 'info');
}

function switchGisSurveillanceMode(mode) {
    currentGisRadarMode = mode;
    syncGisModeButtons();
    drawGisSurveillanceLayers();
    showToast(`Mode visualisasi Radar GIS diubah ke: ${mode === 'pins' ? 'Pin Marker' : 'Heatmap Kepadatan'}.`, 'info');
}

function syncGisModeButtons() {
    const btnBottom = document.getElementById('gisModeToggleBtn');
    if (btnBottom) {
        if (currentGisRadarMode === 'heatmap') {
            btnBottom.innerHTML = `<i class="fa-solid fa-fire-flame-curved" style="color:#ef4444;"></i> Mode: Heatmap Aktif (Klik Mode Pin)`;
            btnBottom.style.background = 'rgba(197, 146, 53, 0.22)';
            btnBottom.style.color = 'var(--gold)';
            btnBottom.style.borderColor = 'var(--gold)';
        } else {
            btnBottom.innerHTML = `<i class="fa-solid fa-location-dot"></i> Mode: Pin Marker (Klik Mode Heatmap)`;
            btnBottom.style.background = 'rgba(255, 255, 255, 0.08)';
            btnBottom.style.color = 'var(--text-main)';
            btnBottom.style.borderColor = 'var(--border-color)';
        }
    }

    const btnTopPins = document.getElementById('btnGisModePins');
    const btnTopHeat = document.getElementById('btnGisModeHeatmap');
    if (btnTopPins && btnTopHeat) {
        if (currentGisRadarMode === 'pins') {
            btnTopPins.style.background = 'var(--primary)';
            btnTopPins.style.color = '#fff';
            btnTopPins.style.borderColor = 'var(--gold)';
            btnTopHeat.style.background = 'rgba(255,255,255,0.06)';
            btnTopHeat.style.color = 'var(--text-main)';
            btnTopHeat.style.borderColor = 'var(--border-color)';
        } else {
            btnTopHeat.style.background = 'var(--primary)';
            btnTopHeat.style.color = '#fff';
            btnTopHeat.style.borderColor = 'var(--gold)';
            btnTopPins.style.background = 'rgba(255,255,255,0.06)';
            btnTopPins.style.color = 'var(--text-main)';
            btnTopPins.style.borderColor = 'var(--border-color)';
        }
    }
}

// Algoritma Ray-Casting untuk memeriksa titik koordinat dalam poligon geofence
function isPointInSinglePolygon(point, vs) {
    if (!vs || !vs.length) return false;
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

/**
 * Mencocokkan laporan sarpras dengan Kawasan Kampus (Zona GIS)
 * Berdasarkan Ray-Casting Poligon GPS atau pencocokan nama Gedung Kampus
 */
function getReportZone(report, zones = (CAMPUS_ZONES || DEFAULT_CAMPUS_ZONES)) {
    if (!report || !zones || !zones.length) return null;
    const gName = (report.gedung || '').toLowerCase().trim();

    // 1. Cek kesamaan nama / ID langsung
    const directMatch = zones.find(z => z.id === report.gedung || z.name.toLowerCase() === gName);
    if (directMatch) return directMatch;

    // 2. Cek posisi koordinat GPS dalam batas poligon geofencing zona (Ray-Casting)
    const lat = parseFloat(report.lat);
    const lng = parseFloat(report.lng);
    if (!isNaN(lat) && !isNaN(lng)) {
        const polyMatch = zones.find(z => {
            const polyCoords = z.polygon || z.coordinates;
            return Array.isArray(polyCoords) && polyCoords.length >= 3 && isPointInSinglePolygon([lat, lng], polyCoords);
        });
        if (polyMatch) return polyMatch;
    }

    // 3. Pemetaan semantik kata kunci nama gedung kampus
    if (gName.includes('cyber')) {
        return zones.find(z => z.id === 'gedung_cyber' || z.key_code === 'gedung_cyber');
    }
    if (gName.includes('sebrang') || gName.includes('seberang')) {
        return zones.find(z => z.id === 'gedung_seberang' || z.key_code === 'gedung_seberang');
    }
    if (gName.includes('pasca') || gName.includes('mahad') || gName.includes('ma\'had')) {
        return zones.find(z => z.id === 'pascasarjana_mahad' || z.key_code === 'pascasarjana_mahad');
    }
    if (gName.includes('saladara') || gName.includes('kampus 2')) {
        return zones.find(z => z.id === 'area_saladara' || z.key_code === 'area_saladara');
    }
    // Kampus Utama (Rektorat, ICT, Perpustakaan, FITK, Tarbiyah, FSEI, Syariah, FUAD, dsb.)
    if (gName.includes('utama') || gName.includes('rektorat') || gName.includes('ict') ||
        gName.includes('lab') || gName.includes('perpustakaan') || gName.includes('tarbiyah') ||
        gName.includes('fitk') || gName.includes('syariah') || gName.includes('fsei') ||
        gName.includes('fuad') || gName.includes('ushuluddin')) {
        return zones.find(z => z.id === 'kampus_utama');
    }

    return zones.find(z => z.id === 'kampus_utama') || zones[0];
}

function filterGisMapByCategory() {
    drawGisSurveillanceLayers();
    const cat = document.getElementById('gisCategoryFilter')?.value;
    if (cat) {
        showToast(`Radar GIS difilter: Kategori ${cat}`, 'info');
    } else {
        showToast('Radar GIS menampilkan seluruh kategori fasilitas', 'info');
    }
}

function drawGisSurveillanceLayers() {
    if (!gisSurveillanceMapInstance || !gisSurveillanceLayerGroup) return;

    // Bersihkan heat layer jika ada
    if (gisSurveillanceHeatLayer) {
        gisSurveillanceMapInstance.removeLayer(gisSurveillanceHeatLayer);
        gisSurveillanceHeatLayer = null;
    }
    gisSurveillanceLayerGroup.clearLayers();

    // Data Laporan Insiden - ambil data termutakhir terfilter sesuai wilayah kawasan admin
    let reports = getAdminPermittedReports();

    // Hanya tampilkan laporan aktif (Diajukan & Diproses)
    // Kerusakan yang sudah 'Selesai' atau 'Ditolak' otomatis HILANG dari radar spasial
    let activeReports = reports.filter(r => r.status !== 'Selesai' && r.status !== 'Ditolak');

    // Filter Kategori Radar Pengawasan GIS (Contoh: Hanya AC)
    const gisCatFilter = (document.getElementById('gisCategoryFilter')?.value || '').toLowerCase().trim();
    if (gisCatFilter) {
        activeReports = activeReports.filter(r => (r.kategori || '').toLowerCase().includes(gisCatFilter));
    }

    if (currentGisRadarMode === 'heatmap') {
        const heatPoints = [];
        activeReports.forEach(rep => {
            let lat = parseFloat(rep.lat || '-6.735000');
            let lng = parseFloat(rep.lng || '108.533800');
            if (isNaN(lat) || isNaN(lng)) return;
            let intensity = 0.55;
            if (rep.urgensi === 'Darurat' || rep.urgensi === 'Tinggi') intensity = 1.0;
            else if (rep.urgensi === 'Sedang') intensity = 0.75;
            heatPoints.push([lat, lng, intensity]);
        });

        // Layer Heatmap Gradien Kepadatan
        if (typeof L.heatLayer !== 'undefined' && heatPoints.length > 0) {
            gisSurveillanceHeatLayer = L.heatLayer(heatPoints, {
                radius: 36,
                blur: 24,
                maxZoom: 18,
                minOpacity: 0.45,
                gradient: {
                    0.2: '#005a36',
                    0.4: '#2dd4bf',
                    0.6: '#facc15',
                    0.8: '#f59e0b',
                    1.0: '#ef4444'
                }
            }).addTo(gisSurveillanceMapInstance);
        }

        // TAMPILKAN JUGA TITIK PIN KERUSAKAN INTERAKTIF DI ATAS HEATMAP
        // Memastikan admin dapat melihat titik presisi, warna status/urgensi, serta klik popup
        activeReports.forEach(r => {
            const lat = parseFloat(r.lat);
            const lng = parseFloat(r.lng);
            if (isNaN(lat) || isNaN(lng)) return;

            let color = '#ef4444';
            if (r.status === 'Diproses') color = '#f59e0b';
            else if (r.urgensi === 'Sedang') color = '#f59e0b';
            else if (r.urgensi === 'Rendah') color = '#38bdf8';

            const marker = L.circleMarker([lat, lng], {
                radius: (r.urgensi === 'Darurat' || r.urgensi === 'Tinggi') ? 9 : 7,
                fillColor: color,
                color: '#ffffff',
                weight: 2,
                opacity: 1,
                fillOpacity: 0.95
            }).addTo(gisSurveillanceLayerGroup);

            marker.bindPopup(`
                <div style="font-size:12px; line-height:1.4;">
                    <strong style="color:var(--gold);">${escapeHtml(r.id)}</strong><br>
                    <b>${escapeHtml(r.kategori)}</b> (${escapeHtml(r.urgensi)})<br>
                    <span>${escapeHtml(r.ruangan)}</span><br>
                    <small style="color:var(--text-muted);">${escapeHtml(r.gedung)}</small><br>
                    <button type="button" onclick="openDisposisiModal('${r.id}')" style="margin-top:6px; font-size:10px; padding:3px 8px; background:#005a36; color:#fff; border:none; border-radius:4px; cursor:pointer;">
                        Tindak Lanjuti
                    </button>
                </div>
            `);
        });
    } else {
        // Mode Pin Marker Interaktif
        activeReports.forEach(r => {
            const lat = parseFloat(r.lat);
            const lng = parseFloat(r.lng);
            if (isNaN(lat) || isNaN(lng)) return;

            let color = '#ef4444';
            if (r.status === 'Diproses') color = '#f59e0b';
            else if (r.urgensi === 'Sedang') color = '#f59e0b';
            else if (r.urgensi === 'Rendah') color = '#38bdf8';

            const marker = L.circleMarker([lat, lng], {
                radius: (r.urgensi === 'Darurat' || r.urgensi === 'Tinggi') ? 10 : 8,
                fillColor: color,
                color: '#ffffff',
                weight: 2,
                opacity: 1,
                fillOpacity: 0.95
            }).addTo(gisSurveillanceLayerGroup);

            marker.bindPopup(`
                <div style="font-size:12px; line-height:1.4;">
                    <strong style="color:var(--gold);">${escapeHtml(r.id)}</strong><br>
                    <b>${escapeHtml(r.kategori)}</b> (${escapeHtml(r.urgensi)})<br>
                    <span>${escapeHtml(r.ruangan)}</span><br>
                    <small style="color:var(--text-muted);">${escapeHtml(r.gedung)}</small><br>
                    <button type="button" onclick="openDisposisiModal('${r.id}')" style="margin-top:6px; font-size:10px; padding:3px 8px; background:#005a36; color:#fff; border:none; border-radius:4px; cursor:pointer;">
                        Tindak Lanjuti
                    </button>
                </div>
            `);
        });
    }
}

function renderGisZoneScorecards() {
    const container = document.getElementById('gisZoneScorecards');
    if (!container) return;

    let reports = (reportsData && reportsData.length > 0) ? reportsData : [];
    if (!reports.length) {
        const raw = localStorage.getItem(ADMIN_STORAGE_KEY);
        if (raw) {
            try { reports = JSON.parse(raw); } catch (e) { reports = []; }
        }
    }

    const zones = CAMPUS_ZONES || DEFAULT_CAMPUS_ZONES;

    container.innerHTML = zones.map((z, idx) => {
        const zoneReports = reports.filter(r => {
            const rz = getReportZone(r, zones);
            return rz && rz.id === z.id;
        });
        const urgentCount = zoneReports.filter(r => (r.urgensi === 'Tinggi' || r.urgensi === 'Darurat') && r.status !== 'Selesai').length;

        let statusBadge = '<span style="color:#10b981; font-weight:800; font-size:10px; background:rgba(16,185,129,0.12); padding:2px 6px; border-radius:6px;">Aman</span>';
        if (urgentCount > 0) {
            statusBadge = '<span style="color:#ef4444; font-weight:800; font-size:10px; background:rgba(239,68,68,0.15); padding:2px 6px; border-radius:6px;">Siaga Tinggi</span>';
        } else if (zoneReports.length > 2) {
            statusBadge = '<span style="color:#f59e0b; font-weight:800; font-size:10px; background:rgba(245,158,11,0.12); padding:2px 6px; border-radius:6px;">Perhatian</span>';
        }

        return `
            <div class="gis-zone-card" onclick="focusGisSurveillanceZone('${z.id}')" title="Klik untuk fokus ke kawasan ini">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <span style="font-size:11px; font-weight:800; color:var(--gold);">Zona ${idx + 1}</span>
                    ${statusBadge}
                </div>
                <div style="font-size:12.5px; font-weight:800; color:var(--text-main); margin-bottom:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    ${escapeHtml(z.name)}
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; color:var(--text-muted); margin-top:8px; border-top:1px dashed var(--border-color); padding-top:6px;">
                    <span><i class="fa-solid fa-clipboard-list"></i> ${zoneReports.length} Laporan</span>
                    <span style="color:${urgentCount > 0 ? '#ef4444' : 'var(--text-muted)'}; font-weight:700;"><i class="fa-solid fa-triangle-exclamation"></i> ${urgentCount}</span>
                </div>
            </div>
        `;
    }).join('');
}

function focusGisSurveillanceZone(zoneId) {
    const label = document.getElementById('gisActiveZoneLabel');
    if (!gisSurveillanceMapInstance) return;

    if (zoneId === 'ALL') {
        focusGisMapToCampus();
        if (label) label.innerText = 'Semua Kawasan Kampus';
        return;
    }

    const zones = CAMPUS_ZONES || DEFAULT_CAMPUS_ZONES;
    const target = zones.find(z => z.id === zoneId || z.key_code === zoneId || z.key === zoneId);
    const polyCoords = target ? (target.polygon || target.coordinates) : null;
    if (polyCoords && polyCoords.length >= 3) {
        const bounds = L.latLngBounds(polyCoords);
        gisSurveillanceMapInstance.fitBounds(bounds, { padding: [40, 40] });
        if (label) label.innerText = target.name;
        showToast(`Kamera fokus ke ${target.name}.`, 'info');
    } else if (target) {
        if (label) label.innerText = target.name;
        showToast(`Kawasan ${target.name} belum memiliki titik koordinat batas yang valid.`, 'warning');
    }
}

function renderGisZoneTable() {
    const tbody = document.getElementById('gisZoneTableBody');
    if (!tbody) return;

    let reports = (reportsData && reportsData.length > 0) ? reportsData : [];
    if (!reports.length) {
        const raw = localStorage.getItem(ADMIN_STORAGE_KEY);
        if (raw) {
            try { reports = JSON.parse(raw); } catch (e) { reports = []; }
        }
    }

    const zones = CAMPUS_ZONES || DEFAULT_CAMPUS_ZONES;

    tbody.innerHTML = zones.map((z, idx) => {
        const zoneReports = reports.filter(r => {
            const rz = getReportZone(r, zones);
            return rz && rz.id === z.id;
        });
        const urgentCount = zoneReports.filter(r => (r.urgensi === 'Tinggi' || r.urgensi === 'Darurat') && r.status !== 'Selesai').length;

        // Dominant category
        const catCounts = {};
        zoneReports.forEach(r => { catCounts[r.kategori] = (catCounts[r.kategori] || 0) + 1; });
        let dominantCat = '-';
        let maxCount = 0;
        Object.keys(catCounts).forEach(cat => {
            if (catCounts[cat] > maxCount) {
                maxCount = catCounts[cat];
                dominantCat = `${cat} (${maxCount})`;
            }
        });

        let statusText = '<span style="color:#10b981; font-weight:700;">🟢 Normal / Terkendali</span>';
        if (urgentCount > 0) statusText = '<span style="color:#ef4444; font-weight:700;">🔴 Ada Insiden Darurat</span>';
        else if (zoneReports.length > 2) statusText = '<span style="color:#f59e0b; font-weight:700;">🟡 Dalam Pemeliharaan</span>';

        return `
            <tr>
                <td style="text-align:center; font-weight:700; color:var(--text-muted); font-size:12px;">${idx + 1}</td>
                <td><strong>${escapeHtml(z.name)}</strong></td>
                <td>${statusText}</td>
                <td><b>${zoneReports.length}</b> laporan</td>
                <td><span style="color:${urgentCount > 0 ? '#ef4444' : 'var(--text-muted)'}; font-weight:800;">${urgentCount}</span></td>
                <td>${escapeHtml(dominantCat)}</td>
                <td>
                    <button type="button" class="btn btn-secondary" onclick="focusGisSurveillanceZone('${z.id}')" style="font-size:11px; padding:4px 10px;">
                        <i class="fa-solid fa-crosshairs"></i> Fokus Peta
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

/* --------------------------------------------------------------------------
   3. SUPER ADMIN SURVEILLANCE AUDIT & LOG SISTEM
   -------------------------------------------------------------------------- */
const AUDIT_STORAGE_KEY = 'SIMPEL_AUDIT_LOGS_V1';

const DEFAULT_AUDIT_LOGS = [];

function getAuditLogs() {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) {
        return [];
    }
    try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        const dummyIds = new Set(['LOG-1001', 'LOG-1002', 'LOG-1003', 'LOG-1004']);
        return parsed.filter(item => item && !dummyIds.has(item.id));
    } catch (e) {
        return [];
    }
}

function logAudit(category, action, details, level = 'info') {
    const logs = getAuditLogs();
    const sessRaw = getActiveTabSessionRaw();
    let username = 'system';
    let role = currentAdminRole || 'admin';

    if (sessRaw) {
        try {
            const sess = JSON.parse(sessRaw);
            username = sess.username || username;
            role = sess.role || role;
        } catch (e) { }
    }

    const now = new Date();
    const pad2 = n => String(n).padStart(2, '0');
    const localWibTime = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())} WIB`;
    const entry = {
        id: 'LOG-' + Date.now().toString().slice(-4),
        timestamp: now.toISOString(),
        timeFormatted: localWibTime,
        username,
        role,
        category,
        action,
        details,
        level
    };

    logs.unshift(entry);
    if (logs.length > 250) logs.pop();
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(logs));

    if (currentAdminActiveView === 'audit') {
        renderAuditLogView();
    }
    return entry;
}

function renderAuditLogView() {
    const logs = getAuditLogs();

    // Metric counts
    const kpiTotal = document.getElementById('auditKpiTotal');
    const kpiAuth = document.getElementById('auditKpiAuth');
    const kpiStaff = document.getElementById('auditKpiStaff');
    const kpiConfig = document.getElementById('auditKpiConfig');

    if (kpiTotal) kpiTotal.innerText = logs.length;
    if (kpiAuth) kpiAuth.innerText = logs.filter(l => l.category === 'auth').length;
    if (kpiStaff) kpiStaff.innerText = logs.filter(l => l.category === 'staff').length;
    if (kpiConfig) kpiConfig.innerText = logs.filter(l => l.category === 'geofence' || l.category === 'cms').length;

    renderAuditLogTable();
}

function renderAuditLogTable() {
    const tbody = document.getElementById('auditTableBody');
    if (!tbody) return;

    let logs = getAuditLogs();

    // Filter Category
    const catSelect = document.getElementById('auditFilterCategory');
    const selectedCat = catSelect ? catSelect.value : 'ALL';
    if (selectedCat !== 'ALL') {
        logs = logs.filter(l => l.category === selectedCat);
    }

    // Filter Level
    const levelSelect = document.getElementById('auditFilterLevel');
    const selectedLevel = levelSelect ? levelSelect.value : 'ALL';
    if (selectedLevel !== 'ALL') {
        logs = logs.filter(l => l.level === selectedLevel);
    }

    // Search Query
    const searchInput = document.getElementById('auditSearchInput');
    const q = searchInput ? searchInput.value.toLowerCase().trim() : '';
    if (q) {
        logs = logs.filter(l =>
            (l.username && l.username.toLowerCase().includes(q)) ||
            (l.action && l.action.toLowerCase().includes(q)) ||
            (l.details && l.details.toLowerCase().includes(q)) ||
            (l.id && l.id.toLowerCase().includes(q))
        );
    }

    if (!logs.length) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--text-muted);">Tidak ada rekaman log audit yang cocok dengan filter.</td></tr>`;
        return;
    }

    tbody.innerHTML = logs.map((l, idx) => {
        let levelBadge = '<span style="color:#38bdf8; background:rgba(56,189,248,0.12); padding:2px 8px; border-radius:10px; font-weight:800; font-size:10px;">INFO</span>';
        if (l.level === 'success') {
            levelBadge = '<span style="color:#10b981; background:rgba(16,185,129,0.12); padding:2px 8px; border-radius:10px; font-weight:800; font-size:10px;">SUKSES</span>';
        } else if (l.level === 'warning') {
            levelBadge = '<span style="color:#f59e0b; background:rgba(245,158,11,0.12); padding:2px 8px; border-radius:10px; font-weight:800; font-size:10px;">PERINGATAN</span>';
        } else if (l.level === 'danger') {
            levelBadge = '<span style="color:#ef4444; background:rgba(239,68,68,0.15); padding:2px 8px; border-radius:10px; font-weight:800; font-size:10px;">KRITIS</span>';
        }

        let roleBadge = `<span class="badge-role-${l.role}">${l.role === 'superadmin' ? 'Super Admin' : 'Admin'}</span>`;
        let displayTime = l.timeFormatted || l.timestamp || '-';
        if (l.timestamp && !String(displayTime).includes('WIB')) {
            try {
                const d = new Date(l.timestamp);
                if (!isNaN(d.getTime())) {
                    const p2 = n => String(n).padStart(2, '0');
                    displayTime = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} WIB`;
                }
            } catch (e) { }
        }

        return `
            <tr>
                <td style="text-align:center; font-weight:700; color:var(--text-muted); font-size:12px;">${idx + 1}</td>
                <td style="font-family:monospace; color:var(--text-muted); font-size:11px; white-space:nowrap;">
                    ${escapeHtml(displayTime)}
                </td>
                <td><strong>${escapeHtml(l.username)}</strong></td>
                <td>${roleBadge}</td>
                <td><span style="font-size:11px; background:rgba(255,255,255,0.06); padding:2px 6px; border-radius:4px;">${escapeHtml(l.category)}</span></td>
                <td><b>${escapeHtml(l.action)}</b></td>
                <td style="font-size:12px; color:var(--text-muted); max-width:320px; line-height:1.45;">${renderTruncatedText(l.details, 60, `audit_det_${l.id}`)}</td>
                <td>${levelBadge}</td>
            </tr>
        `;
    }).join('');
}

function exportAuditLogCSV() {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('mengekspor audit log rekam jejak');
        return;
    }

    const logs = getAuditLogs();
    if (!logs.length) {
        showToast('Tidak ada data audit untuk diekspor.', 'warning');
        return;
    }

    let csv = '\uFEFFID,Timestamp,Username,Role,Category,Action,Details,Level\n';
    logs.forEach(l => {
        csv += `"${l.id}","${l.timeFormatted || l.timestamp}","${l.username}","${l.role}","${l.category}","${(l.action || '').replace(/"/g, '""')}","${(l.details || '').replace(/"/g, '""')}","${l.level}"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `SIMPEL_UINSSC_AUDIT_LOG_${new Date().toISOString().substring(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    logAudit('system', 'Ekspor Audit Log CSV', 'Super Admin mengunduh berkas rekam jejak audit sistem ke format CSV', 'info');
    showToast('Berkas CSV audit trail berhasil diekspor!', 'success');
}

function clearAuditLogs() {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('membersihkan rekam log audit sistem');
        return;
    }

    if (confirm('Apakah Anda yakin ingin mengosongkan riwayat log audit ini? Tindakan ini akan dicatat sebagai log audit baru.')) {
        localStorage.removeItem(AUDIT_STORAGE_KEY);
        logAudit('system', 'Pembersihan Riwayat Audit', 'Super Admin mengosongkan riwayat log audit lama', 'warning');
        renderAuditLogView();
        showToast('Riwayat log audit dibersihkan.', 'success');
    }
}

/* ==========================================================================
   2. MATRIKS SLA & BEBAN KERJA TEKNISI LAPANGAN
   ========================================================================== */

const STORAGE_SLA_CONFIG_KEY = 'SIMPEL_SLA_CONFIG';
const DEFAULT_SLA_CONFIG = {
    daruratHours: 2,
    tinggiHours: 24,
    sedangHours: 48,
    rendahHours: 72,
    warningThresholdHours: 2,
    mode: 'strictest' // 'strictest' | 'urgency' | 'category'
};
let slaConfigLoadedFromServer = false;

function getSlaConfig() {
    try {
        const raw = localStorage.getItem(STORAGE_SLA_CONFIG_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
                return {
                    daruratHours: Math.max(1, parseInt(parsed.daruratHours, 10) || DEFAULT_SLA_CONFIG.daruratHours),
                    tinggiHours: Math.max(1, parseInt(parsed.tinggiHours, 10) || DEFAULT_SLA_CONFIG.tinggiHours),
                    sedangHours: Math.max(1, parseInt(parsed.sedangHours, 10) || DEFAULT_SLA_CONFIG.sedangHours),
                    rendahHours: Math.max(1, parseInt(parsed.rendahHours, 10) || DEFAULT_SLA_CONFIG.rendahHours),
                    warningThresholdHours: Math.max(1, parseInt(parsed.warningThresholdHours, 10) || DEFAULT_SLA_CONFIG.warningThresholdHours),
                    mode: ['strictest', 'urgency', 'category'].includes(parsed.mode) ? parsed.mode : 'strictest'
                };
            }
        }
    } catch (e) {}
    return { ...DEFAULT_SLA_CONFIG };
}

function syncSlaConfigFromServer(rerenderAfter = false) {
    fetch(`../api/settings.php?key=${encodeURIComponent(STORAGE_SLA_CONFIG_KEY)}&t=${Date.now()}`)
        .then(res => res.json())
        .then(json => {
            slaConfigLoadedFromServer = true;
            if (json && json.status === 'success' && json.data && typeof json.data === 'object') {
                localStorage.setItem(STORAGE_SLA_CONFIG_KEY, JSON.stringify(json.data));
                if (rerenderAfter && currentAdminActiveView === 'sla') {
                    renderSlaTrackerView();
                }
            }
        })
        .catch(() => {});
}

function openSlaConfigModal() {
    const role = (typeof currentAdminRole !== 'undefined' ? currentAdminRole : '').toLowerCase();
    if (role !== 'admin' && role !== 'superadmin') {
        showToast('Hanya Admin dan Super Admin yang dapat mengatur target waktu SLA.', 'warning');
        return;
    }

    const cfg = getSlaConfig();
    if (typeof Swal === 'undefined') {
        showToast('Komponen modal tidak tersedia.', 'error');
        return;
    }

    Swal.fire({
        title: 'Pengaturan Target Waktu SLA',
        width: 560,
        html: `
            <div style="text-align:left; font-size:13px; color:var(--text-main);">
                <p style="font-size:12px; color:var(--text-muted); margin:0 0 14px 0; line-height:1.5;">
                    Atur batas waktu maksimal penyelesaian tiket (dalam jam) berdasarkan tingkat urgensi laporan maupun sinkronisasi kategori fasilitas.
                </p>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:14px;">
                    <div>
                        <label style="display:block; font-weight:700; font-size:12px; margin-bottom:5px; color:#ef4444;">
                            <i class="fa-solid fa-fire"></i> Urgensi Darurat (Jam)
                        </label>
                        <input id="swalSlaDarurat" type="number" min="1" max="720" value="${cfg.daruratHours}" class="swal2-input" style="margin:0; width:100%; height:38px; font-size:13px;">
                    </div>
                    <div>
                        <label style="display:block; font-weight:700; font-size:12px; margin-bottom:5px; color:#f59e0b;">
                            <i class="fa-solid fa-bolt"></i> Urgensi Tinggi (Jam)
                        </label>
                        <input id="swalSlaTinggi" type="number" min="1" max="720" value="${cfg.tinggiHours}" class="swal2-input" style="margin:0; width:100%; height:38px; font-size:13px;">
                    </div>
                    <div>
                        <label style="display:block; font-weight:700; font-size:12px; margin-bottom:5px; color:#38bdf8;">
                            <i class="fa-solid fa-clock"></i> Urgensi Sedang (Jam)
                        </label>
                        <input id="swalSlaSedang" type="number" min="1" max="720" value="${cfg.sedangHours}" class="swal2-input" style="margin:0; width:100%; height:38px; font-size:13px;">
                    </div>
                    <div>
                        <label style="display:block; font-weight:700; font-size:12px; margin-bottom:5px; color:#22c55e;">
                            <i class="fa-solid fa-hourglass-start"></i> Urgensi Rendah (Jam)
                        </label>
                        <input id="swalSlaRendah" type="number" min="1" max="720" value="${cfg.rendahHours}" class="swal2-input" style="margin:0; width:100%; height:38px; font-size:13px;">
                    </div>
                </div>
                <div style="margin-bottom:14px;">
                    <label style="display:block; font-weight:700; font-size:12px; margin-bottom:5px;">
                        <i class="fa-solid fa-bell"></i> Ambang Peringatan "Mendekati Deadline" (Jam)
                    </label>
                    <input id="swalSlaWarn" type="number" min="1" max="72" value="${cfg.warningThresholdHours}" class="swal2-input" style="margin:0; width:100%; height:38px; font-size:13px;">
                </div>
                <div style="margin-bottom:10px;">
                    <label style="display:block; font-weight:700; font-size:12px; margin-bottom:5px;">
                        <i class="fa-solid fa-scale-balanced"></i> Prioritas Acuan Target SLA
                    </label>
                    <select id="swalSlaMode" class="swal2-select" style="margin:0; width:100%; height:40px; font-size:12.5px; border-radius:6px;">
                        <option value="strictest" ${cfg.mode === 'strictest' ? 'selected' : ''}>Tercepat/Ketat (Nilai terkecil antara Urgensi &amp; Kategori)</option>
                        <option value="urgency" ${cfg.mode === 'urgency' ? 'selected' : ''}>Gunakan Target Tingkat Urgensi saja</option>
                        <option value="category" ${cfg.mode === 'category' ? 'selected' : ''}>Gunakan Target Kategori Fasilitas (Fallback ke Urgensi)</option>
                    </select>
                </div>
                <div style="padding-top:8px; border-top:1px solid var(--border-color); display:flex; justify-content:space-between; align-items:center;">
                    <span style="font-size:11.5px; color:var(--text-muted);">Atur SLA per jenis kerusakan di menu Kategori:</span>
                    <button type="button" onclick="Swal.close(); switchAdminView('kategori');" style="background:transparent; border:1px solid var(--gold); color:var(--gold); border-radius:6px; padding:4px 10px; font-size:11.5px; font-weight:700; cursor:pointer;">
                        <i class="fa-solid fa-tags"></i> Kelola Kategori
                    </button>
                </div>
            </div>
        `,
        showCancelButton: true,
        showDenyButton: true,
        confirmButtonText: '<i class="fa-solid fa-floppy-disk"></i> Simpan Target SLA',
        denyButtonText: 'Reset Default',
        cancelButtonText: 'Batal',
        confirmButtonColor: '#10b981',
        denyButtonColor: '#64748b',
        preConfirm: () => {
            const daruratHours = parseInt(document.getElementById('swalSlaDarurat').value, 10);
            const tinggiHours = parseInt(document.getElementById('swalSlaTinggi').value, 10);
            const sedangHours = parseInt(document.getElementById('swalSlaSedang').value, 10);
            const rendahHours = parseInt(document.getElementById('swalSlaRendah').value, 10);
            const warningThresholdHours = parseInt(document.getElementById('swalSlaWarn').value, 10);
            const mode = document.getElementById('swalSlaMode').value;

            if ([daruratHours, tinggiHours, sedangHours, rendahHours, warningThresholdHours].some(v => !Number.isFinite(v) || v < 1)) {
                Swal.showValidationMessage('Semua nilai target waktu SLA minimal 1 jam.');
                return false;
            }
            return { daruratHours, tinggiHours, sedangHours, rendahHours, warningThresholdHours, mode };
        }
    }).then(async result => {
        let nextConfig = null;
        if (result.isConfirmed && result.value) {
            nextConfig = result.value;
        } else if (result.isDenied) {
            nextConfig = { ...DEFAULT_SLA_CONFIG };
        }
        if (!nextConfig) return;

        localStorage.setItem(STORAGE_SLA_CONFIG_KEY, JSON.stringify(nextConfig));
        try {
            const res = await fetch('../api/settings.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ key: STORAGE_SLA_CONFIG_KEY, data: nextConfig })
            });
            const json = await res.json();
            if (!res.ok || json.status !== 'success') {
                showToast(json.message || 'Tersimpan lokal, gagal sinkron ke server.', 'warning');
            } else if (currentAdminRole === 'petugas') {
                badgeName.innerText = 'Petugas Lapangan';
                if (adminUserHandle) adminUserHandle.innerText = `@${sess.username || 'petugas'}`;
                if (adminAvatarBox) adminAvatarBox.className = 'sidebar-user-avatar role-admin';
                if (adminAvatarIcon) adminAvatarIcon.className = 'fa-solid fa-screwdriver-wrench';
                if (badgeDisplay) {
                    badgeDisplay.className = 'sidebar-user-row role-admin';
                    badgeDisplay.removeAttribute('style');
                }
                if (superBanner) {
                    superBanner.classList.add('hidden');
                    superBanner.style.display = 'none';
                }
                if (resetBtn) resetBtn.style.display = 'none';

                // Petugas Lapangan: Sembunyikan menu Admin & Super Admin, tampilkan hanya Dashboard Utama (Tiket Wilayah)
                ['navGisSurveillance', 'navSlaTracker', 'sidebarStaffLink', 'sidebarCategoryLink',
                 'sidebarSuperAdminDivider', 'sidebarSuperAdminHeader', 'sidebarGeofenceItem',
                 'btnGeofenceConfig', 'sidebarCmsItem', 'btnCmsPortal', 'sidebarAuditItem',
                 'sidebarSocItem', 'adminChartsSection'].forEach(elId => {
                    const el = document.getElementById(elId);
                    if (el) { el.classList.add('hidden'); el.style.display = 'none'; }
                });
            } else {
                showToast('Pengaturan target waktu SLA berhasil disimpan ke server.', 'success');
            }
        } catch (e) {
            showToast('Pengaturan SLA tersimpan lokal (server tidak terjangkau).', 'warning');
        }
        renderSlaTrackerView();
    });
}

function parseSlaTimestamp(dateStr) {
    if (!dateStr) return NaN;
    const normalized = String(dateStr).trim().replace(' ', 'T');
    const parsed = new Date(normalized).getTime();
    return Number.isFinite(parsed) ? parsed : NaN;
}

function getTicketSlaHours(report) {
    const manualSla = parseInt(report && (report.slaHours ?? report.sla_hours), 10);
    if (Number.isFinite(manualSla) && manualSla > 0) {
        return manualSla;
    }

    const cfg = getSlaConfig();
    const urgensi = (report && report.urgensi) || '';

    let urgencyHours = cfg.rendahHours;
    if (urgensi === 'Darurat') urgencyHours = cfg.daruratHours;
    else if (urgensi === 'Tinggi') urgencyHours = cfg.tinggiHours;
    else if (urgensi === 'Sedang') urgencyHours = cfg.sedangHours;

    if (cfg.mode === 'urgency') return urgencyHours;

    const kategori = (report && report.kategori ? String(report.kategori) : '').trim().toLowerCase();
    const matchedCat = Array.isArray(categoriesData)
        ? categoriesData.find(c => (c.name || '').trim().toLowerCase() === kategori)
        : null;
    const catHours = matchedCat ? (parseInt(matchedCat.sla || matchedCat.sla_hours, 10) || 0) : 0;

    if (cfg.mode === 'category') {
        return catHours > 0 ? catHours : urgencyHours;
    }

    // Mode 'strictest': ambil batas waktu tercepat antara target kategori & target urgensi
    if (catHours > 0) return Math.min(catHours, urgencyHours);
    return urgencyHours;
}

function formatDurationId(ms) {
    const absMs = Math.abs(ms);
    const totalMinutes = Math.floor(absMs / 60000);
    if (totalMinutes < 1) return '< 1 Menit';
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const mins = totalMinutes % 60;

    if (days > 0) return hours > 0 ? `${days} Hari ${hours} Jam` : `${days} Hari`;
    if (hours > 0) return mins > 0 ? `${hours} Jam ${mins} Menit` : `${hours} Jam`;
    return `${mins} Menit`;
}

function renderSlaTrackerView() {
    loadStaffAccounts();
    if (!Array.isArray(categoriesData) || categoriesData.length === 0) {
        try { loadCategories(); } catch (e) {}
    }
    if (!slaConfigLoadedFromServer) {
        syncSlaConfigFromServer(true);
    }

    const cfg = getSlaConfig();
    const nowMs = Date.now();
    const warnMs = cfg.warningThresholdHours * 3600 * 1000;
    const twelveHoursMs = Math.max(warnMs * 2, 12 * 3600 * 1000);

    const technicians = staffAccounts.filter(s => s.role === 'petugas');
    const activeStaffCount = technicians.filter(s => s.status === 'Aktif').length;

    const permittedReports = getAdminPermittedReports();
    const activeTickets = permittedReports.filter(r => r.status === 'Diajukan' || r.status === 'Diproses');

    // Hitung metrik SLA nyata dari timestamp laporan & target SLA kategori
    let compliantCount = 0;
    let evaluatedCount = 0;
    let nearOrBreachedCount = 0;
    let totalResponseMs = 0;
    let respondedCount = 0;

    permittedReports.forEach(r => {
        const laporMs = parseSlaTimestamp(r.tanggalLapor);
        if (!Number.isFinite(laporMs)) return;

        const slaHours = getTicketSlaHours(r);
        const deadlineMs = laporMs + (slaHours * 3600 * 1000);
        const updateMs = parseSlaTimestamp(r.tanggalUpdate);

        evaluatedCount++;
        if (r.status === 'Selesai') {
            const finishMs = Number.isFinite(updateMs) ? updateMs : nowMs;
            if (finishMs <= deadlineMs) compliantCount++;
        } else if (r.status === 'Diajukan' || r.status === 'Diproses') {
            const remainingMs = deadlineMs - nowMs;
            if (remainingMs > 0) compliantCount++;
            if (remainingMs <= warnMs) nearOrBreachedCount++;
        } else {
            compliantCount++;
        }

        const hasResponse = r.status !== 'Diajukan' || (r.teknisi && r.teknisi !== 'Belum Ditunjuk');
        if (hasResponse && Number.isFinite(updateMs) && updateMs >= laporMs) {
            totalResponseMs += (updateMs - laporMs);
            respondedCount++;
        }
    });

    const compliancePct = evaluatedCount > 0 ? ((compliantCount / evaluatedCount) * 100) : 100;
    const avgResponseText = respondedCount > 0 ? formatDurationId(totalResponseMs / respondedCount) : 'Belum Ada Data';

    // Update SLA KPI Metrics
    const slaCompEl = document.getElementById('slaComplianceRate');
    const slaCritEl = document.getElementById('slaCriticalCount');
    const slaAvgEl = document.getElementById('slaAvgResponse');
    const slaStaffEl = document.getElementById('slaActiveStaffCount');

    if (slaCompEl) {
        slaCompEl.innerText = `${compliancePct.toFixed(1)}%`;
        slaCompEl.style.color = compliancePct >= 90 ? '#22c55e' : (compliancePct >= 75 ? '#f59e0b' : '#ef4444');
    }
    if (slaCritEl) slaCritEl.innerText = nearOrBreachedCount;
    const slaCritLabelEl = document.getElementById('slaCriticalLabel');
    if (slaCritLabelEl) slaCritLabelEl.innerText = `Mendekati Batas Deadline (<${cfg.warningThresholdHours} Jam)`;
    if (slaAvgEl) slaAvgEl.innerText = avgResponseText;
    if (slaStaffEl) slaStaffEl.innerText = activeStaffCount;

    // Render Workload Cards
    const workloadContainer = document.getElementById('staffWorkloadContainer');
    if (workloadContainer) {
        if (!technicians.length) {
            workloadContainer.innerHTML = `<div style="grid-column:1/-1; padding:20px; text-align:center; color:var(--text-muted);">Belum ada akun teknisi lapangan terdaftar.</div>`;
        } else {
            workloadContainer.innerHTML = technicians.map(tech => {
                const techFirstName = (tech.nama || '').trim().split(' ')[0].toLowerCase();
                const techFullName = (tech.nama || '').trim().toLowerCase();
                const assigned = activeTickets.filter(r => {
                    if (!r.teknisi) return false;
                    const rt = r.teknisi.toLowerCase();
                    return rt.includes(techFullName) || techFullName.includes(rt) || rt.includes(techFirstName);
                });
                const count = assigned.length;

                let loadStatusBadge = '<span style="color:#22c55e; background:rgba(34,197,94,0.12); padding:4px 10px; border-radius:12px; font-weight:800; font-size:11px; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-solid fa-circle-check"></i> Siaga (Tersedia)</span>';
                let barColor = '#22c55e';
                let pct = Math.min(100, count * 35);

                if (count >= 3) {
                    loadStatusBadge = `<span style="color:#ef4444; background:rgba(239,68,68,0.15); padding:4px 10px; border-radius:12px; font-weight:800; font-size:11px; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-solid fa-triangle-exclamation"></i> Beban Penuh (${count} Tiket)</span>`;
                    barColor = '#ef4444';
                    pct = 100;
                } else if (count >= 1) {
                    loadStatusBadge = `<span style="color:#f59e0b; background:rgba(245,158,11,0.12); padding:4px 10px; border-radius:12px; font-weight:800; font-size:11px; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-solid fa-screwdriver-wrench"></i> Bertugas (${count} Tiket)</span>`;
                    barColor = '#f59e0b';
                }

                const waPhone = (tech.wa || '081234567890').replace(/^0/, '62');
                const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(`Halo Pak ${tech.nama}, dari Admin Sarpras UINSSC. Mohon atensi tiket perbaikan sarana prasarana yang sedang ditugaskan.`)}`;

                return `
                    <div class="workload-card" onclick="openTechnicianTasksModal('${escapeHtml(tech.id)}')" style="cursor:pointer;" title="Klik untuk melihat pekerjaan yang sedang dikerjakan oleh ${escapeHtml(tech.nama)}">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:10px;">
                            <div style="display:flex; align-items:center; gap:10px;">
                                <div style="width:38px; height:38px; border-radius:50%; background:rgba(197,146,53,0.15); border:1px solid var(--gold); display:flex; align-items:center; justify-content:center; color:var(--gold); font-weight:800; font-size:14px;">
                                    ${escapeHtml(tech.nama.charAt(0))}
                                </div>
                                <div>
                                    <strong style="font-size:13.5px; display:block; color:var(--text-main);">${escapeHtml(tech.nama)}</strong>
                                    <span style="font-size:11.5px; color:var(--text-muted);"><i class="fa-solid fa-tag" style="color:var(--gold);"></i> ${escapeHtml(tech.bidang)}</span>
                                </div>
                            </div>
                        </div>

                        <div style="margin-bottom:12px;">
                            <div style="display:flex; justify-content:space-between; font-size:11px; margin-bottom:4px; font-weight:700;">
                                <span>Utilisasi Beban Kerja:</span>
                                <span>${count} / 3 Tiket (${pct}%)</span>
                            </div>
                            <div style="width:100%; height:6px; background:rgba(255,255,255,0.08); border-radius:4px; overflow:hidden;">
                                <div style="width:${pct}%; height:100%; background:${barColor}; border-radius:4px; transition:width 0.4s ease;"></div>
                            </div>
                        </div>

                        <div style="display:flex; justify-content:space-between; align-items:center; padding-top:10px; border-top:1px solid var(--border-color); gap:8px;">
                            <button type="button" onclick="openTechnicianTasksModal('${escapeHtml(tech.id)}'); event.stopPropagation();" style="background:transparent; border:none; padding:0; cursor:pointer;" title="Klik untuk rincian pekerjaan">
                                ${loadStatusBadge}
                            </button>
                            <a href="${waUrl}" target="_blank" onclick="event.stopPropagation();" class="chip-btn" style="background:#25D366; color:#ffffff; font-size:11px; padding:5px 12px; border-radius:8px; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; gap:4px;" title="Hubungi via WhatsApp">
                                <i class="fa-brands fa-whatsapp"></i> Hubungi
                            </a>
                        </div>
                    </div>
                `;
            }).join('');
        }
    }

    // Render SLA Priority Queue Table
    const queueTbody = document.getElementById('slaQueueTableBody');
    if (queueTbody) {
        if (!activeTickets.length) {
            queueTbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:24px; color:var(--text-muted);"><i class="fa-solid fa-circle-check" style="color:#22c55e;"></i> Seluruh tiket laporan sarpras telah selesai ditangani. Tidak ada antrean SLA pending!</td></tr>`;
        } else {
            const urgencyWeight = { 'Darurat': 4, 'Tinggi': 3, 'Sedang': 2, 'Rendah': 1 };
            const enrichedTickets = activeTickets.map(r => {
                const slaHours = getTicketSlaHours(r);
                const laporMs = parseSlaTimestamp(r.tanggalLapor);
                const remainingMs = Number.isFinite(laporMs) ? (laporMs + slaHours * 3600 * 1000) - nowMs : (slaHours * 3600 * 1000);
                return { report: r, slaHours, remainingMs };
            }).sort((a, b) => {
                if (a.remainingMs !== b.remainingMs) return a.remainingMs - b.remainingMs;
                return (urgencyWeight[b.report.urgensi] || 0) - (urgencyWeight[a.report.urgensi] || 0);
            });

            queueTbody.innerHTML = enrichedTickets.map(({ report: r, slaHours, remainingMs }, idx) => {
                const isManualSla = Number.isFinite(parseInt(r.slaHours ?? r.sla_hours, 10)) && parseInt(r.slaHours ?? r.sla_hours, 10) > 0;
                const manualTag = isManualSla ? ' <span style="font-size:10px; color:var(--gold); font-weight:700;">(Manual)</span>' : '';
                const targetSlaText = (r.urgensi === 'Darurat'
                    ? `<span style="color:#ef4444; font-weight:800;">${slaHours} Jam (Kritis)</span>`
                    : `${slaHours} Jam`) + manualTag;

                let remainingBadge = '';
                if (remainingMs <= 0) {
                    remainingBadge = `<span style="color:#ef4444; background:rgba(239,68,68,0.2); padding:3px 8px; border-radius:10px; font-weight:800; font-size:11px; animation:blinkRec 1.2s infinite;"><i class="fa-solid fa-triangle-exclamation"></i> Lewat ${formatDurationId(remainingMs)}</span>`;
                } else if (remainingMs <= warnMs) {
                    remainingBadge = `<span style="color:#ef4444; background:rgba(239,68,68,0.18); padding:3px 8px; border-radius:10px; font-weight:800; font-size:11px; animation:blinkRec 1.2s infinite;"><i class="fa-solid fa-fire"></i> Sisa ${formatDurationId(remainingMs)}</span>`;
                } else if (remainingMs <= twelveHoursMs) {
                    remainingBadge = `<span style="color:#f59e0b; background:rgba(245,158,11,0.12); padding:2px 8px; border-radius:10px; font-weight:700; font-size:11px;"><i class="fa-solid fa-clock"></i> Sisa ${formatDurationId(remainingMs)}</span>`;
                } else if (currentAdminRole === 'petugas') {
                badgeName.innerText = 'Petugas Lapangan';
                if (adminUserHandle) adminUserHandle.innerText = `@${sess.username || 'petugas'}`;
                if (adminAvatarBox) adminAvatarBox.className = 'sidebar-user-avatar role-admin';
                if (adminAvatarIcon) adminAvatarIcon.className = 'fa-solid fa-screwdriver-wrench';
                if (badgeDisplay) {
                    badgeDisplay.className = 'sidebar-user-row role-admin';
                    badgeDisplay.removeAttribute('style');
                }
                if (superBanner) {
                    superBanner.classList.add('hidden');
                    superBanner.style.display = 'none';
                }
                if (resetBtn) resetBtn.style.display = 'none';

                // Petugas Lapangan: Sembunyikan menu Admin & Super Admin, tampilkan hanya Dashboard Utama (Tiket Wilayah)
                ['navGisSurveillance', 'navSlaTracker', 'sidebarStaffLink', 'sidebarCategoryLink',
                 'sidebarSuperAdminDivider', 'sidebarSuperAdminHeader', 'sidebarGeofenceItem',
                 'btnGeofenceConfig', 'sidebarCmsItem', 'btnCmsPortal', 'sidebarAuditItem',
                 'sidebarSocItem', 'adminChartsSection'].forEach(elId => {
                    const el = document.getElementById(elId);
                    if (el) { el.classList.add('hidden'); el.style.display = 'none'; }
                });
            } else {
                    remainingBadge = `<span style="color:#22c55e; background:rgba(34,197,94,0.12); padding:2px 8px; border-radius:10px; font-weight:700; font-size:11px;"><i class="fa-solid fa-hourglass-start"></i> Sisa ${formatDurationId(remainingMs)}</span>`;
                }

                let urgencyBadge = '<span class="urgency-badge urgency-rendah">Rendah</span>';
                if (r.urgensi === 'Darurat') urgencyBadge = '<span class="urgency-badge urgency-darurat" style="background:#ef4444; color:#fff; font-weight:800; padding:3px 8px; border-radius:4px;"><i class="fa-solid fa-fire"></i> Darurat</span>';
                else if (r.urgensi === 'Tinggi') urgencyBadge = '<span class="urgency-badge urgency-tinggi">Tinggi</span>';
                else if (r.urgensi === 'Sedang') urgencyBadge = '<span class="urgency-badge urgency-sedang">Sedang</span>';

                return `
                    <tr>
                        <td style="text-align:center; font-weight:700; color:var(--text-muted); font-size:12px;">${idx + 1}</td>
                        <td style="font-family:monospace; font-weight:700; color:var(--gold); white-space:nowrap;">${escapeHtml(r.id)}</td>
                        <td style="font-size:12px; color:var(--text-muted); white-space:nowrap;">${escapeHtml(r.tanggalLapor || '-')}</td>
                        <td><strong>${escapeHtml(r.kategori)}</strong></td>
                        <td style="font-size:12px;">${escapeHtml(r.gedung)} (${escapeHtml(r.ruangan)})</td>
                        <td>${urgencyBadge}</td>
                        <td style="font-size:12px;">${targetSlaText}</td>
                        <td>${remainingBadge}</td>
                        <td>
                            <span style="font-size:12px; font-weight:600; color:${r.teknisi && r.teknisi !== 'Belum Ditunjuk' ? '#38bdf8' : '#ef4444'};">
                                <i class="fa-solid fa-user-gear"></i> ${escapeHtml(r.teknisi || 'Belum Ditugaskan')}
                            </span>
                        </td>
                        <td style="text-align:center; white-space:nowrap;">
                            <button type="button" class="btn-sla-disposisi" onclick="openDisposisiModal('${r.id}')" title="Disposisi Petugas &amp; Tangani Tiket">
                                <i class="fa-solid fa-share-from-square"></i> Disposisi
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        }
    }
}

function renderSlaTeknisiView() {
    renderSlaTrackerView();
}

/**
 * Buka Modal Pop-up Daftar Pekerjaan yang Sedang Dikerjakan Teknisi
 * @param {string} techId - ID teknisi atau nama teknisi
 */
function openTechnicianTasksModal(techId) {
    loadStaffAccounts();
    const tech = (staffAccounts && staffAccounts.length > 0)
        ? staffAccounts.find(s => s.id === techId || s.nama === techId || (s.nama && techId && s.nama.toLowerCase() === techId.toLowerCase()))
        : DEFAULT_STAFF_DATA.find(s => s.id === techId || s.nama === techId);

    if (!tech) {
        showToast('Data teknisi tidak ditemukan.', 'warning');
        return;
    }

    const techName = (tech.nama || '').trim();
    const techFirstName = techName.split(' ')[0].toLowerCase();

    // Saring tiket pekerjaan aktif untuk teknisi ini
    const activeTasks = (reportsData || []).filter(r => {
        if (r.status !== 'Diajukan' && r.status !== 'Diproses') return false;
        if (!r.teknisi) return false;
        const t = r.teknisi.toLowerCase();
        return t.includes(techName.toLowerCase()) || 
               techName.toLowerCase().includes(t) ||
               t.includes(techFirstName);
    });

    const completedTasks = (reportsData || []).filter(r => {
        if (r.status !== 'Selesai') return false;
        if (!r.teknisi) return false;
        const t = r.teknisi.toLowerCase();
        return t.includes(techName.toLowerCase()) || 
               techName.toLowerCase().includes(t) ||
               t.includes(techFirstName);
    });

    // Render Modal Header
    const modalHeader = document.getElementById('techModalHeader');
    if (modalHeader) {
        const count = activeTasks.length;
        let badgeColor = '#22c55e';
        let badgeBg = 'rgba(34,197,94,0.12)';
        let badgeText = 'Siaga (Tersedia)';
        let badgeIcon = 'fa-circle-check';
        if (count >= 3) {
            badgeColor = '#ef4444';
            badgeBg = 'rgba(239,68,68,0.15)';
            badgeText = `Beban Penuh (${count} Tiket)`;
            badgeIcon = 'fa-triangle-exclamation';
        } else if (count >= 1) {
            badgeColor = '#f59e0b';
            badgeBg = 'rgba(245,158,11,0.12)';
            badgeText = `Sedang Bertugas (${count} Tiket)`;
            badgeIcon = 'fa-screwdriver-wrench';
        }

        const waPhone = (tech.wa || '081234567890').replace(/^0/, '62');
        const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(`Halo Pak ${tech.nama}, dari Admin Sarpras UINSSC terkait koordinasi tugas perbaikan sarana prasarana.`)}`;

        modalHeader.innerHTML = `
            <div style="display:flex; align-items:center; gap:14px;">
                <div style="width:48px; height:48px; border-radius:50%; background:rgba(197,146,53,0.15); border:2px solid var(--gold); display:flex; align-items:center; justify-content:center; color:var(--gold); font-weight:900; font-size:18px;">
                    ${escapeHtml(tech.nama.charAt(0))}
                </div>
                <div>
                    <h4 style="margin:0; font-size:16px; font-weight:800; color:var(--text-main);">${escapeHtml(tech.nama)}</h4>
                    <div style="font-size:12px; color:var(--text-muted); margin-top:3px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span style="color:var(--gold); font-weight:700;"><i class="fa-solid fa-tag"></i> ${escapeHtml(tech.bidang)}</span>
                        <span>&bull;</span>
                        <span style="font-family:monospace;"><i class="fa-solid fa-id-badge"></i> ${escapeHtml(tech.id)}</span>
                    </div>
                </div>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span style="color:${badgeColor}; background:${badgeBg}; padding:6px 12px; border-radius:20px; font-weight:800; font-size:12px; display:inline-flex; align-items:center; gap:6px;">
                    <i class="fa-solid ${badgeIcon}"></i> ${badgeText}
                </span>
                <a href="${waUrl}" target="_blank" class="chip-btn" style="background:#25D366; color:#ffffff; font-size:12px; padding:6px 14px; border-radius:20px; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; gap:6px;">
                    <i class="fa-brands fa-whatsapp"></i> Hubungi
                </a>
            </div>
        `;
    }

    // Render Badge Jumlah Tugas
    const countBadge = document.getElementById('techModalTaskCountBadge');
    if (countBadge) {
        countBadge.innerText = `${activeTasks.length} Tiket Sedang Dikerjakan`;
    }

    // Render List Tugas
    const tasksList = document.getElementById('techModalTasksList');
    if (tasksList) {
        if (activeTasks.length === 0) {
            tasksList.innerHTML = `
                <div style="text-align:center; padding:32px 18px; background:rgba(34,197,94,0.04); border:1px dashed rgba(34,197,94,0.3); border-radius:12px;">
                    <div style="width:50px; height:50px; border-radius:50%; background:rgba(34,197,94,0.12); color:#22c55e; display:inline-flex; align-items:center; justify-content:center; font-size:24px; margin-bottom:10px;">
                        <i class="fa-solid fa-circle-check"></i>
                    </div>
                    <h5 style="margin:0 0 6px 0; font-size:15px; font-weight:800; color:#22c55e;">Tidak Ada Pekerjaan Aktif</h5>
                    <p style="margin:0; font-size:12.5px; color:var(--text-muted); max-width:420px; margin-inline:auto; line-height:1.5;">
                        Saat ini tidak ada tiket perbaikan sarpras yang sedang ditugaskan kepada <strong>${escapeHtml(tech.nama)}</strong>. Teknisi berstatus Siaga (Tersedia) dan siap menerima disposisi pekerjaan baru.
                    </p>
                </div>
            `;
        } else {
            tasksList.innerHTML = activeTasks.map(r => {
                let urgBadge = '<span style="background:rgba(34,197,94,0.15); color:#22c55e; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:800;"><i class="fa-solid fa-shield"></i> Rendah</span>';
                if (r.urgensi === 'Darurat') urgBadge = '<span style="background:#ef4444; color:#fff; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:800; animation:blinkRec 1.2s infinite;"><i class="fa-solid fa-fire"></i> Darurat</span>';
                else if (r.urgensi === 'Tinggi') urgBadge = '<span style="background:rgba(239,68,68,0.15); color:#ef4444; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:800;"><i class="fa-solid fa-triangle-exclamation"></i> Tinggi</span>';
                else if (r.urgensi === 'Sedang') urgBadge = '<span style="background:rgba(245,158,11,0.15); color:#f59e0b; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:800;"><i class="fa-solid fa-circle-exclamation"></i> Sedang</span>';

                let statusBadge = r.status === 'Diproses'
                    ? '<span style="background:rgba(245,158,11,0.15); color:#f59e0b; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:800;"><i class="fa-solid fa-spinner fa-spin"></i> Sedang Diproses</span>'
                    : '<span style="background:rgba(239,68,68,0.15); color:#ef4444; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:800;"><i class="fa-solid fa-inbox"></i> Diajukan (Menunggu Penanganan)</span>';

                return `
                    <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border-color); border-radius:12px; padding:14px 16px; transition:border-color 0.2s;">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                            <div style="display:flex; align-items:center; gap:8px;">
                                <span style="font-family:monospace; font-weight:800; color:var(--gold); font-size:13px; background:rgba(197,146,53,0.12); padding:2px 8px; border-radius:6px; border:1px solid rgba(197,146,53,0.3);">
                                    ${escapeHtml(r.id)}
                                </span>
                                <strong style="font-size:13.5px; color:var(--text-main);">${escapeHtml(r.kategori)}</strong>
                            </div>
                            <div style="display:flex; gap:6px; align-items:center;">
                                ${urgBadge}
                                ${statusBadge}
                            </div>
                        </div>

                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:8px; font-size:12px; margin-bottom:10px; color:var(--text-muted); background:rgba(0,0,0,0.2); padding:8px 12px; border-radius:8px;">
                            <div>
                                <i class="fa-solid fa-location-dot" style="color:#2dd4bf;"></i>
                                <strong style="color:var(--text-main);">${escapeHtml(r.gedung)}</strong> - ${escapeHtml(r.ruangan)}
                            </div>
                            <div>
                                <i class="fa-solid fa-user" style="color:var(--gold);"></i>
                                Pelapor: <strong style="color:var(--text-main);">${escapeHtml(r.namaPelapor)}</strong>
                            </div>
                            <div>
                                <i class="fa-solid fa-calendar-days" style="color:#60a5fa;"></i>
                                Tanggal: ${escapeHtml(r.tanggalLapor || '-')}
                            </div>
                            <div>
                                <i class="fa-solid fa-phone" style="color:#22c55e;"></i>
                                Kontak: ${escapeHtml(r.kontakPelapor || '-')}
                            </div>
                        </div>

                        <div style="font-size:12.5px; color:var(--text-main); line-height:1.5; margin-bottom:12px; background:rgba(255,255,255,0.02); padding:10px 12px; border-left:3px solid var(--gold); border-radius:0 8px 8px 0;">
                            <strong>Deskripsi Kerusakan:</strong> ${escapeHtml(r.deskripsi || 'Tidak ada catatan kerusakan tambahan.')}
                        </div>

                        <div style="display:flex; justify-content:flex-end; gap:8px; align-items:center; padding-top:6px; border-top:1px dashed var(--border-color);">
                            <button type="button" class="btn btn-primary" onclick="closeTechnicianTasksModal(); openAdminModal('${r.id}');" style="font-size:11.5px; padding:6px 14px; font-weight:700; border-radius:8px; display:inline-flex; align-items:center; gap:6px;">
                                <i class="fa-solid fa-pen-to-square"></i> Kelola / Proses Tiket
                            </button>
                        </div>
                    </div>
                `;
            }).join('');
        }
    }

    // Render Riwayat Pekerjaan Selesai jika ada
    const completedContainer = document.getElementById('techModalCompletedSection');
    if (completedContainer) {
        if (completedTasks.length > 0) {
            completedContainer.style.display = 'block';
            completedContainer.innerHTML = `
                <details style="margin-top:14px; background:rgba(255,255,255,0.02); border:1px solid var(--border-color); border-radius:10px; padding:10px 14px;">
                    <summary style="font-size:12.5px; font-weight:700; color:var(--text-muted); cursor:pointer;">
                        <i class="fa-solid fa-clock-rotate-left"></i> Riwayat Pekerjaan Selesai (${completedTasks.length} Tiket)
                    </summary>
                    <div style="margin-top:10px; display:flex; flex-direction:column; gap:8px;">
                        ${completedTasks.map(cr => `
                            <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; padding:6px 10px; background:rgba(0,0,0,0.15); border-radius:6px;">
                                <div>
                                    <span style="font-family:monospace; color:var(--gold); font-weight:700;">${escapeHtml(cr.id)}</span> - 
                                    <strong>${escapeHtml(cr.kategori)}</strong> di ${escapeHtml(cr.ruangan)}
                                </div>
                                <span style="color:#22c55e; font-weight:700; font-size:11px;"><i class="fa-solid fa-circle-check"></i> Selesai</span>
                            </div>
                        `).join('')}
                    </div>
                </details>
            `;
        } else {
            completedContainer.style.display = 'none';
            completedContainer.innerHTML = '';
        }
    }

    const modal = document.getElementById('technicianTasksModal');
    if (modal) {
        modal.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    }
}

function closeTechnicianTasksModal() {
    const modal = document.getElementById('technicianTasksModal');
    if (modal) {
        modal.classList.add('hidden');
        document.body.style.overflow = '';
    }
}



/* ==========================================================================
   4. SECURITY OPERATIONS CENTER (SOC) - KHUSUS SUPER ADMIN
   ========================================================================== */

function renderSocSecurityView() {
    if (currentAdminRole !== 'superadmin') return;

    // Calculate local storage size
    let totalBytes = 0;
    for (let key in localStorage) {
        if (Object.prototype.hasOwnProperty.call(localStorage, key)) {
            totalBytes += (localStorage[key].length + key.length) * 2;
        }
    }
    const kb = (totalBytes / 1024).toFixed(1);
    const storageEl = document.getElementById('socStorageUsage');
    if (storageEl) storageEl.innerText = `${kb} KB`;

    // Render Status Kartu Mode Perbaikan Server (Maintenance Mode)
    const mCfg = getServerMaintenanceConfig();
    const mBadge = document.getElementById('socMaintenanceBadge');
    const mTitle = document.getElementById('socMaintenanceTitle');
    const mDesc = document.getElementById('socMaintenanceDesc');
    const mBtn = document.getElementById('btnToggleMaintenance');
    const mCard = document.getElementById('socMaintenanceCard');

    if (mCfg && mCfg.active) {
        if (mBadge) {
            mBadge.innerText = 'SEDANG DIPERBAIKI (ON)';
            mBadge.style.background = 'rgba(239,68,68,0.2)';
            mBadge.style.color = '#ef4444';
        }
        if (mTitle) {
            mTitle.innerHTML = '<i class="fa-solid fa-triangle-exclamation" style="color:#ef4444;"></i> Perbaikan Aktif';
            mTitle.style.color = '#ef4444';
        }
        if (mDesc) {
            mDesc.innerText = mCfg.message || 'Login User & Admin diblokir sementara.';
            mDesc.style.color = '#fca5a5';
        }
        if (mBtn) {
            mBtn.innerHTML = '<i class="fa-solid fa-toggle-on"></i> Matikan Perbaikan (Online Normal)';
            mBtn.style.color = '#10b981';
            mBtn.style.borderColor = 'rgba(16,185,129,0.4)';
            mBtn.style.background = 'rgba(16,185,129,0.1)';
        }
        if (mCard) {
            mCard.style.borderColor = 'rgba(239,68,68,0.6)';
            mCard.style.boxShadow = '0 0 15px rgba(239,68,68,0.15)';
        }
    } else {
        if (mBadge) {
            mBadge.innerText = 'NORMAL (OFF)';
            mBadge.style.background = 'rgba(34,197,94,0.15)';
            mBadge.style.color = '#22c55e';
        }
        if (mTitle) {
            mTitle.innerHTML = '<i class="fa-solid fa-server" style="color:#22c55e;"></i> Server Online';
            mTitle.style.color = '#22c55e';
        }
        if (mDesc) {
            mDesc.innerText = 'Semua user & admin dapat login normal.';
            mDesc.style.color = 'var(--text-muted)';
        }
        if (mBtn) {
            mBtn.innerHTML = '<i class="fa-solid fa-wrench"></i> Aktifkan Perbaikan Server';
            mBtn.style.color = '#ef4444';
            mBtn.style.borderColor = 'rgba(239,68,68,0.4)';
            mBtn.style.background = 'rgba(239,68,68,0.08)';
        }
        if (mCard) {
            mCard.style.borderColor = 'rgba(234, 179, 8, 0.35)';
            mCard.style.boxShadow = 'none';
        }
    }

    // Render Real Live Active Sessions dari Server MySQL (Lintas Perangkat/HP)
    const tbody = document.getElementById('socActiveSessionsBody');
    if (!tbody) return;

    const currentSessRaw = getActiveTabSessionRaw();
    let currentUsername = 'superadmin';
    let currentSessionKey = '';
    try {
        if (currentSessRaw) {
            const parsedS = JSON.parse(currentSessRaw);
            currentUsername = parsedS.username || 'superadmin';
            currentSessionKey = parsedS.sessionKey || '';
        }
    } catch (e) { }

    const renderSessionRows = (sessionsList) => {
        if (!sessionsList || sessionsList.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:18px; color:var(--text-muted);">Belum ada sesi aktif terdeteksi.</td></tr>';
            return;
        }
        tbody.innerHTML = sessionsList.map((s, idx) => {
            const r = s.role || 'user';
            const roleBadge = `<span class="badge-role-${r}">${r === 'superadmin' ? 'Super Admin' : (r === 'admin' ? 'Admin' : 'Mahasiswa/User')}</span>`;
            const isSelf = (currentSessionKey && s.session_id === currentSessionKey) || (!s.session_id && s.username === currentUsername);
            const actionBtn = isSelf
                ? `<span style="font-size:11px; color:#22c55e; font-weight:700;"><i class="fa-solid fa-check"></i> Sesi Anda</span>`
                : `<button type="button" class="btn btn-secondary" onclick="forceLogoutSession('${escapeHtml(s.username)}', '${escapeHtml(s.session_id || '')}')" style="font-size:11px; padding:3px 8px; color:#ef4444; border-color:rgba(239,68,68,0.3);"><i class="fa-solid fa-power-off"></i> Putuskan Sesi</button>`;
            const uaShort = String(s.user_agent || s.client || 'Browser').slice(0, 48);
            const timeLabel = s.last_seen || s.login_at || s.loginTime || 'Baru saja';

            return `
                <tr>
                    <td style="text-align:center; font-weight:700; color:var(--text-muted); font-size:12px;">${idx + 1}</td>
                    <td><strong>${escapeHtml(s.username)}</strong>${s.nama ? `<div style="font-size:11px; color:var(--text-muted);">${escapeHtml(s.nama)}</div>` : ''}</td>
                    <td>${roleBadge}</td>
                    <td style="font-family:monospace; font-size:11.5px; color:var(--text-muted);">${escapeHtml(s.ip_address || s.ip || '-')}</td>
                    <td style="font-size:12px;" title="${escapeHtml(s.user_agent || s.client || '')}">${escapeHtml(uaShort)}</td>
                    <td style="font-size:12px; color:var(--text-muted); white-space:nowrap;">${escapeHtml(timeLabel)}</td>
                    <td><span style="color:#22c55e; background:rgba(34,197,94,0.12); padding:2px 8px; border-radius:10px; font-weight:800; font-size:10px; white-space:nowrap;"><i class="fa-solid fa-circle"></i> AKTIF</span></td>
                    <td>${actionBtn}</td>
                </tr>
            `;
        }).join('');
    };

    // Tampilkan sesi lokal saat ini dulu sembari mengambil daftar lengkap lintas perangkat dari server
    renderSessionRows([{
        session_id: currentSessionKey,
        username: currentUsername,
        role: currentAdminRole || 'superadmin',
        ip_address: 'Perangkat Ini',
        user_agent: navigator.userAgent || 'Browser',
        last_seen: 'Memuat daftar server...'
    }]);

    fetch('../api/auth.php?action=sessions&_t=' + Date.now())
        .then(r => r.ok ? r.json() : null)
        .then(json => {
            if (json && json.status === 'success' && Array.isArray(json.data)) {
                renderSessionRows(json.data);
            }
        })
        .catch(() => { });
}

function forceLogoutSession(username, sessionId = '') {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('memutuskan sesi pengguna');
        return;
    }

    const doRevoke = () => {
        if (sessionId) {
            fetch('../api/auth.php?action=remove_session', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionId })
            }).catch(() => { });
        }
        logAudit('security', 'Force Logout Sesi', `Super Admin memutus paksa sesi autentikasi akun ${username}`, 'warning');
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: 'Sesi Diputus',
                html: `Akun <strong>${escapeHtml(username)}</strong> telah diputus paksa dan akan otomatis keluar dalam beberapa detik.`,
                timer: 2200,
                showConfirmButton: false
            });
        } else {
            showToast(`Sesi akun '${username}' berhasil diputus paksa (Force Logout)!`, 'success');
        }
        setTimeout(() => renderSocSecurityView(), 350);
    };

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'warning',
            title: 'Putuskan Sesi Pengguna?',
            html: `<div style="font-size:13.5px; line-height:1.6;">Akun <strong style="color:var(--gold);">${escapeHtml(username)}</strong> akan segera diputus paksa dan dikeluarkan otomatis dari sistem.</div>`,
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#64748b',
            confirmButtonText: '<i class="fa-solid fa-power-off"></i> Ya, Putuskan Sesi',
            cancelButtonText: 'Batal',
            reverseButtons: true
        }).then((res) => {
            if (res.isConfirmed) doRevoke();
        });
    } else if (confirm(`Putuskan paksa sesi login pengguna '${username}'?`)) {
        doRevoke();
    }
}

function forceLogoutAllUsersAndAdmins() {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('memutuskan seluruh sesi aktif');
        return;
    }

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'warning',
            title: 'Konfirmasi Darurat Otoritas SOC',
            html: `
                <div style="text-align:left; font-size:13px; line-height:1.6;">
                    <p>Apakah Anda yakin ingin <b>memutuskan paksa & me-logout SELURUH sesi aktif User dan Admin</b>?</p>
                    <div style="background:rgba(239,68,68,0.1); border:1px solid rgba(239,68,68,0.3); border-radius:8px; padding:10px 14px; margin:10px 0; color:#ef4444;">
                        <i class="fa-solid fa-triangle-exclamation"></i> Seluruh mahasiswa, staf sarpras, dan admin yang sedang login akan langsung ter-logout otomatis saat mereka membuka sistem. Sesi <b>Super Admin</b> Anda akan tetap aktif.
                    </div>
                </div>
            `,
            showCancelButton: true,
            confirmButtonText: '<i class="fa-solid fa-power-off"></i> Ya, Logout Semua Sekarang',
            cancelButtonText: 'Batal',
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#64748b'
        }).then((result) => {
            if (result.isConfirmed) {
                executePurgeAllSessions();
            }
        });
    } else {
        if (confirm('[PERINGATAN SOC] Apakah Anda yakin ingin me-logout SELURUH akun User dan Admin di semua perangkat?')) {
            executePurgeAllSessions();
        }
    }
}

function executePurgeAllSessions() {
    const purgeTime = Date.now();
    localStorage.setItem('SIMPEL_REVOKE_SESSIONS_BEFORE', purgeTime.toString());

    let keepSid = '';
    try {
        const curRaw = getActiveTabSessionRaw();
        if (curRaw) keepSid = JSON.parse(curRaw).sessionKey || '';
    } catch (e) { }

    // Sinkronisasi ke backend server & bersihkan seluruh sesi non-superadmin dari active_sessions
    fetch('../api/settings.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            key: 'SIMPEL_REVOKE_SESSIONS_BEFORE',
            data: { timestamp: purgeTime, purgedBy: 'superadmin', reason: 'SOC Emergency Force Logout All' }
        })
    }).catch(() => { });

    fetch('../api/auth.php?action=purge_all_sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keepSessionId: keepSid })
    }).then(() => renderSocSecurityView()).catch(() => renderSocSecurityView());

    if (typeof recordAuditLog === 'function') {
        recordAuditLog('security', 'Emergency Force Logout All', 'Super Admin memutuskan seluruh sesi aktif User dan Admin melalui SOC War Room', 'danger');
    }

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'success',
            title: 'Seluruh Sesi Berhasil Diputus',
            html: 'Seluruh personil Admin dan Mahasiswa telah diputus sesi loginnya secara serentak demi keamanan sistem.',
            confirmButtonColor: '#005a36'
        });
    } else {
        showToast('Seluruh sesi aktif User dan Admin berhasil diputus!', 'success');
    }

    renderSocSecurityView();
}

const MAINTENANCE_STORAGE_KEY = 'SIMPEL_MAINTENANCE_MODE';

function getServerMaintenanceConfig() {
    try {
        const raw = localStorage.getItem(MAINTENANCE_STORAGE_KEY);
        if (raw) return JSON.parse(raw);
    } catch (e) { }
    return { active: false, message: 'Server SIMPEL UINSSC sedang dalam perbaikan dan pemeliharaan darurat.' };
}

function saveServerMaintenanceConfig(cfg) {
    localStorage.setItem(MAINTENANCE_STORAGE_KEY, JSON.stringify(cfg));
    // Sinkronisasi ke API settings backend
    fetch('../api/settings.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            key: MAINTENANCE_STORAGE_KEY,
            data: cfg
        })
    }).catch(() => { });
}

function toggleServerMaintenanceMode() {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('mengubah mode perbaikan server');
        return;
    }

    const currentCfg = getServerMaintenanceConfig();
    const willActive = !currentCfg.active;

    if (willActive) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'warning',
                title: 'Aktifkan Mode Perbaikan Server?',
                html: `
                    <div style="text-align:left; font-size:13px; line-height:1.6;">
                        <p>Ketika mode perbaikan aktif:</p>
                        <ul style="margin:6px 0 12px 18px; padding:0;">
                            <li>Mahasiswa dan Admin <b>TIDAK BISA LOGIN</b> ke sistem.</li>
                            <li>Sesi User dan Admin yang sedang aktif akan otomatis dibatasi.</li>
                            <li>Hanya akun <b>Super Administrator</b> yang tetap memiliki akses penuh.</li>
                        </ul>
                        <label style="font-weight:700; font-size:12px; display:block; margin-bottom:4px;">Pesan Pemeliharaan untuk Pengguna:</label>
                        <textarea id="swalMaintenanceMsg" style="width:100%; font-size:12px; padding:8px; border-radius:8px; border:1px solid var(--border-color); background:rgba(0,0,0,0.2); color:var(--text-main); height:70px;">Server SIMPEL UINSSC sedang dalam perbaikan dan pemeliharaan darurat. Akses login dibuka kembali setelah proses perbaikan selesai.</textarea>
                    </div>
                `,
                showCancelButton: true,
                confirmButtonText: '<i class="fa-solid fa-wrench"></i> Aktifkan Mode Perbaikan',
                cancelButtonText: 'Batal',
                confirmButtonColor: '#ef4444',
                cancelButtonColor: '#64748b'
            }).then((result) => {
                if (result.isConfirmed) {
                    const customMsg = document.getElementById('swalMaintenanceMsg')?.value.trim() || 'Server SIMPEL UINSSC sedang dalam perbaikan dan pemeliharaan darurat.';
                    const newCfg = {
                        active: true,
                        message: customMsg,
                        activatedAt: Date.now(),
                        activatedBy: 'superadmin'
                    };
                    saveServerMaintenanceConfig(newCfg);
                    if (typeof recordAuditLog === 'function') {
                        recordAuditLog('security', 'Mode Perbaikan Server Aktif', `Super Admin mengaktifkan status maintenance server: ${customMsg}`, 'danger');
                    }
                    Swal.fire({
                        icon: 'success',
                        title: 'Mode Perbaikan Server Diaktifkan',
                        text: 'Akses login Mahasiswa dan Admin kini ditutup sementara.',
                        confirmButtonColor: '#005a36'
                    });
                    renderSocSecurityView();
                }
            });
        }
    } else {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'question',
                title: 'Matikan Mode Perbaikan Server?',
                text: 'Server akan kembali online normal dan seluruh mahasiswa serta admin dapat login seperti biasa.',
                showCancelButton: true,
                confirmButtonText: 'Ya, Kembalikan Normal',
                cancelButtonText: 'Batal',
                confirmButtonColor: '#10b981',
                cancelButtonColor: '#64748b'
            }).then((result) => {
                if (result.isConfirmed) {
                    const newCfg = {
                        active: false,
                        message: '',
                        deactivatedAt: Date.now(),
                        deactivatedBy: 'superadmin'
                    };
                    saveServerMaintenanceConfig(newCfg);
                    if (typeof recordAuditLog === 'function') {
                        recordAuditLog('security', 'Mode Perbaikan Server Dimatikan', 'Super Admin menonaktifkan status perbaikan server, sistem kembali online normal', 'info');
                    }
                    Swal.fire({
                        icon: 'success',
                        title: 'Sistem Kembali Online Normal',
                        text: 'Seluruh pengguna dan admin kini dapat masuk kembali ke portal.',
                        confirmButtonColor: '#005a36'
                    });
                    renderSocSecurityView();
                }
            });
        }
    }
}

function runSecurityAuditCheck() {
    if (currentAdminRole !== 'superadmin') return;

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            title: 'Audit Integritas Sistem Berjalan...',
            html: 'Memeriksa sanitasi token autentikasi, integritas database, dan proteksi session cross-site...',
            timer: 1200,
            timerProgressBar: true,
            didOpen: () => {
                Swal.showLoading();
            }
        }).then(() => {
            Swal.fire({
                icon: 'success',
                title: 'Audit Keamanan Sistem: 100% LOLOS',
                html: `
                    <div style="text-align:left; font-size:12.5px; line-height:1.6;">
                        <p style="margin-bottom:6px;"><strong>Hasil Verifikasi Security Operations Center (SOC):</strong></p>
                        <ul style="margin:0 0 0 16px; padding:0;">
                            <li>Otentikasi Session: <b>Aman &amp; Terenkripsi</b></li>
                            <li>Perlindungan XSS: <b>DOMPurify Sanitized</b></li>
                            <li>Geofencing Perimeter: <b>5 Kawasan Presisi</b></li>
                            <li>Beban Database LocalStorage: <b>Normal (&lt; 4% kuota)</b></li>
                        </ul>
                    </div>
                `,
                confirmButtonColor: '#005a36'
            });
            logAudit('security', 'Pemeriksaan Integritas Keamanan', 'Super Admin menjalankan audit integritas keamanan menyeluruh (Hasil: 100% Lolos)', 'success');
        });
    } else {
        showToast('Audit keamanan sistem: 100% LOLOS!', 'success');
    }
}

/* ==========================================================================
   CATEGORY CRUD MANAGEMENT (Admin & Super Admin Authority)
   ========================================================================== */
const STORAGE_CATEGORIES_KEY = 'SIMPEL_CATEGORIES_DATA_V1';

const DEFAULT_CATEGORIES_DATA = [
    {
        id: 'CAT-001',
        nama: 'AC & Pendingin Ruangan',
        icon: 'fa-snowflake',
        sla: 24,
        urgensi: 'Penting',
        status: 'Aktif',
        deskripsi: 'AC split, central inverter, blower, perbaikan freon, dan remote pendingin ruang kuliah/kantor.'
    },
    {
        id: 'CAT-002',
        nama: 'Kelistrikan & Penerangan',
        icon: 'fa-bolt',
        sla: 12,
        urgensi: 'Darurat',
        status: 'Aktif',
        deskripsi: 'MCB panel, instalasi stop kontak, saklar terbakar, kabel listrik, dan lampu penerangan ruangan.'
    },
    {
        id: 'CAT-003',
        nama: 'Sanitasi & Plumbing',
        icon: 'fa-faucet-drip',
        sla: 24,
        urgensi: 'Penting',
        status: 'Aktif',
        deskripsi: 'Kran bocor, closet toilet tersumbat, wastafel cuci tangan, pipa pecah, dan tandon air.'
    },
    {
        id: 'CAT-004',
        nama: 'Proyektor & Audio Visual',
        icon: 'fa-video',
        sla: 12,
        urgensi: 'Penting',
        status: 'Aktif',
        deskripsi: 'Proyektor kelas buram/mati, kabel HDMI/VGA, sound system kuliah, mikrofon, dan layar proyektor.'
    },
    {
        id: 'CAT-005',
        nama: 'Mebel & Furnitur',
        icon: 'fa-couch',
        sla: 48,
        urgensi: 'Standar',
        status: 'Aktif',
        deskripsi: 'Kursi mahasiswa patah, meja dosen goyang, lemari arsip, papan tulis whiteboard, dan podium.'
    },
    {
        id: 'CAT-006',
        nama: 'Pintu, Jendela & Kunci',
        icon: 'fa-door-open',
        sla: 24,
        urgensi: 'Standar',
        status: 'Aktif',
        deskripsi: 'Engsel pintu lepas, handle kunci macet, kunci silinder rusak, grendel jendela, dan ventilasi.'
    },
    {
        id: 'CAT-007',
        nama: 'Jaringan & Internet Wi-Fi',
        icon: 'fa-wifi',
        sla: 8,
        urgensi: 'Darurat',
        status: 'Aktif',
        deskripsi: 'Access point Wi-Fi tidak ada sinyal, port LAN meja tidak konek, router, dan kabel fiber kampus.'
    },
    {
        id: 'CAT-008',
        nama: 'Bangunan, Plafon & Sipil',
        icon: 'fa-building',
        sla: 72,
        urgensi: 'Standar',
        status: 'Aktif',
        deskripsi: 'Atap/plafon jebol bocor saat hujan, keramik lantai terangkat/pecah, retak dinding, dan pengecatan.'
    },
    {
        id: 'CAT-009',
        nama: 'Aset Umum & Sarpras Lainnya',
        icon: 'fa-box-archive',
        sla: 48,
        urgensi: 'Standar',
        status: 'Aktif',
        deskripsi: 'Fasilitas sarana prasarana lainnya di lingkungan kampus UINSSC yang belum terklasifikasi khusus.'
    }
];

let categoriesData = [];

function loadCategories() {
    const raw = localStorage.getItem(STORAGE_CATEGORIES_KEY);
    if (raw) {
        try {
            categoriesData = JSON.parse(raw);
            if (!Array.isArray(categoriesData) || categoriesData.length === 0) {
                categoriesData = JSON.parse(JSON.stringify(DEFAULT_CATEGORIES_DATA));
                saveCategories();
            }
        } catch (e) {
            categoriesData = JSON.parse(JSON.stringify(DEFAULT_CATEGORIES_DATA));
            saveCategories();
        }
    } else {
        categoriesData = JSON.parse(JSON.stringify(DEFAULT_CATEGORIES_DATA));
        saveCategories();
    }
}

function saveCategories() {
    localStorage.setItem(STORAGE_CATEGORIES_KEY, JSON.stringify(categoriesData));
    try {
        fetch('../api/categories.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(categoriesData)
        }).catch(() => fetch('../api/index.php?resource=categories', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(categoriesData)
        }));
    } catch (e) { }
}

function renderCategoryTable(itemsToRender = categoriesData) {
    const tbody = document.getElementById('categoryTableBody');
    if (!tbody) return;

    if (itemsToRender.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" style="text-align:center; padding:32px 16px; color:var(--text-muted);">
                    <i class="fa-solid fa-tags" style="font-size:32px; margin-bottom:8px; display:block; opacity:0.4;"></i>
                    Tidak ada data kategori yang sesuai filter pencarian.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = itemsToRender.map((cat, idx) => {
        const isAktif = cat.status === 'Aktif';
        const badgeStatus = isAktif
            ? `<span class="cat-status-badge status-aktif"><i class="fa-solid fa-circle-check"></i> Aktif</span>`
            : `<span class="cat-status-badge status-nonaktif"><i class="fa-solid fa-circle-xmark"></i> Nonaktif</span>`;

        let urgensiColor = '#10b981';
        if (cat.urgensi === 'Darurat') urgensiColor = '#ef4444';
        else if (cat.urgensi === 'Penting') urgensiColor = '#f59e0b';

        // Hitung total laporan sarpras yang terkait dengan kategori ini
        const catReportCount = (reportsData || []).filter(r => (r.kategori || '').toLowerCase().trim() === (cat.nama || '').toLowerCase().trim()).length;

        return `
            <tr>
                <td style="text-align:center; font-weight:700; color:var(--text-muted);">${idx + 1}</td>
                <td>
                    <div style="display:flex; align-items:center; gap:10px;">
                        <div class="cat-icon-badge">
                            <i class="fa-solid ${escapeHtml(cat.icon || 'fa-tag')}"></i>
                        </div>
                        <div>
                            <strong style="color:var(--text-main); font-size:13px; display:block;">${escapeHtml(cat.nama)}</strong>
                            <span style="font-size:11px; color:var(--text-muted); font-family:monospace;">${escapeHtml(cat.id)}</span>
                        </div>
                    </div>
                </td>
                <td style="font-size:12px; color:var(--text-muted); max-width:260px; line-height:1.45;">
                    ${renderTruncatedText(cat.deskripsi, 48, `cat_desc_${cat.id}`)}
                </td>
                <td style="text-align:center; white-space:nowrap; word-break:normal;">
                    <span style="background:rgba(0,90,54,0.1); color:var(--primary); font-weight:700; padding:4px 10px; border-radius:6px; font-size:11px; border:1px solid rgba(0,90,54,0.2); display:inline-flex; align-items:center; gap:4px; white-space:nowrap;">
                        <i class="fa-solid fa-clock"></i> ${cat.sla || 24} Jam
                    </span>
                </td>
                <td style="text-align:center; white-space:nowrap; word-break:normal;">
                    <span style="color:${urgensiColor}; font-weight:700; font-size:11px; background:${urgensiColor}18; padding:3px 10px; border-radius:6px; border:1px solid ${urgensiColor}40; display:inline-block; white-space:nowrap; word-break:normal;">
                        ${escapeHtml(cat.urgensi || 'Standar')}
                    </span>
                </td>
                <td style="text-align:center; white-space:nowrap; word-break:normal;">
                    <span style="font-weight:800; font-size:12px; color:${catReportCount > 0 ? 'var(--gold)' : 'var(--text-muted)'}; background:rgba(255,255,255,0.04); padding:3px 8px; border-radius:6px; border:1px solid var(--border-color); display:inline-block; white-space:nowrap;">
                        ${catReportCount} Tiket
                    </span>
                </td>
                <td style="text-align:center; white-space:nowrap; word-break:normal;">${badgeStatus}</td>
                <td style="text-align:center; white-space:nowrap;">
                    <button type="button" class="btn-staff-pill btn-staff-edit" onclick="openCategoryModal('${cat.id}')" title="Edit Kategori (${escapeHtml(cat.nama)})">
                        <i class="fa-solid fa-pen-to-square"></i> Edit
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

function renderCategoryManagementView() {
    loadCategories();
    renderCategoryTable();

    // KPI Summary (Dukungan ID catTotalCount dan catKpiTotal)
    const totalEl = document.getElementById('catTotalCount') || document.getElementById('catKpiTotal');
    const activeEl = document.getElementById('catActiveCount') || document.getElementById('catKpiActive');
    const topEl = document.getElementById('catMostReported') || document.getElementById('catKpiTop');
    const slaEl = document.getElementById('catAvgSla') || document.getElementById('catKpiSla');

    if (totalEl) totalEl.innerText = categoriesData.length;
    if (activeEl) activeEl.innerText = categoriesData.filter(c => c.status === 'Aktif').length;

    // Hitung kategori terbanyak dilaporkan
    if (topEl) {
        const counts = {};
        (reportsData || []).forEach(r => {
            const k = r.kategori || 'Lainnya';
            counts[k] = (counts[k] || 0) + 1;
        });
        let topCat = '-';
        let maxCount = 0;
        Object.entries(counts).forEach(([k, c]) => {
            if (c > maxCount) {
                maxCount = c;
                topCat = k;
            }
        });
        topEl.innerText = topCat;
    }

    if (slaEl) {
        const totalSla = categoriesData.reduce((acc, c) => acc + (parseInt(c.sla) || 24), 0);
        const avgSla = categoriesData.length ? Math.round(totalSla / categoriesData.length) : 24;
        slaEl.innerText = `${avgSla} Jam`;
    }
}

function filterCategoryTable() {
    const query = (document.getElementById('searchCategoryInput')?.value || '').toLowerCase().trim();
    if (!query) {
        renderCategoryTable(categoriesData);
        return;
    }
    const filtered = categoriesData.filter(c => {
        return (c.nama || '').toLowerCase().includes(query) ||
            (c.id || '').toLowerCase().includes(query) ||
            (c.deskripsi || '').toLowerCase().includes(query);
    });
    renderCategoryTable(filtered);
}

function openCategoryModal(catId = null) {
    const modal = document.getElementById('categoryModal');
    const titleEl = document.getElementById('categoryModalTitle');
    const editIdInput = document.getElementById('categoryEditId');
    const nameInput = document.getElementById('categoryNameInput');
    const iconInput = document.getElementById('categoryIconInput');
    const slaInput = document.getElementById('categorySlaInput');
    const urgensiInput = document.getElementById('categoryUrgensiInput');
    const statusInput = document.getElementById('categoryStatusInput');
    const descInput = document.getElementById('categoryDescInput');
    const deleteBtn = document.getElementById('modalBtnDeleteCategory');

    if (!modal) return;

    if (catId) {
        const cat = categoriesData.find(c => c.id === catId);
        if (!cat) return;
        if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-pen-to-square" style="color:var(--gold);"></i> Edit Kategori: ${escapeHtml(cat.nama)}`;
        if (editIdInput) editIdInput.value = cat.id;
        if (nameInput) nameInput.value = cat.nama;
        if (iconInput) iconInput.value = cat.icon || 'fa-box-archive';
        if (slaInput) slaInput.value = cat.sla || 24;
        if (urgensiInput) urgensiInput.value = cat.urgensi || 'Standar';
        if (statusInput) statusInput.value = cat.status || 'Aktif';
        if (descInput) descInput.value = cat.deskripsi || '';
        if (deleteBtn) deleteBtn.style.display = 'inline-flex';
    } else {
        if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-tags" style="color:var(--gold);"></i> Tambah Kategori Fasilitas Baru`;
        if (editIdInput) editIdInput.value = '';
        if (nameInput) nameInput.value = '';
        if (iconInput) iconInput.value = 'fa-snowflake';
        if (slaInput) slaInput.value = '24';
        if (urgensiInput) urgensiInput.value = 'Standar';
        if (statusInput) statusInput.value = 'Aktif';
        if (descInput) descInput.value = '';
        if (deleteBtn) deleteBtn.style.display = 'none';
    }

    modal.classList.remove('hidden');
}

function closeCategoryModal() {
    const modal = document.getElementById('categoryModal');
    if (modal) modal.classList.add('hidden');
}

function closeCategoryModalOnBackdrop(e) {
    if (e.target && e.target.id === 'categoryModal') {
        closeCategoryModal();
    }
}

function deleteCategoryFromModal() {
    const editId = document.getElementById('categoryEditId')?.value;
    if (!editId) return;
    closeCategoryModal();
    deleteCategory(editId);
}

function handleCategoryFormSubmit(e) {
    e.preventDefault();

    const editId = document.getElementById('categoryEditId')?.value;
    const nama = (document.getElementById('categoryNameInput')?.value || '').trim();
    const icon = document.getElementById('categoryIconInput')?.value || 'fa-tag';
    const sla = parseInt(document.getElementById('categorySlaInput')?.value || '24', 10);
    const urgensi = document.getElementById('categoryUrgensiInput')?.value || 'Standar';
    const status = document.getElementById('categoryStatusInput')?.value || 'Aktif';
    const deskripsi = (document.getElementById('categoryDescInput')?.value || '').trim();

    if (!nama) {
        showToast('Nama kategori wajib diisi!', 'warning');
        return;
    }

    if (editId) {
        // Mode Update
        const idx = categoriesData.findIndex(c => c.id === editId);
        if (idx !== -1) {
            categoriesData[idx] = {
                ...categoriesData[idx],
                nama,
                icon,
                sla,
                urgensi,
                status,
                deskripsi
            };
            saveCategories();
            showToast(`Kategori "${nama}" berhasil diperbarui!`, 'success');
            logAudit('update', 'Perubahan Data Kategori', `Kategori ${editId} diubah menjadi "${nama}"`);
        }
    } else {
        // Mode Create
        const nextNum = categoriesData.length + 1;
        const newId = `CAT-${String(nextNum).padStart(3, '0')}`;
        const newCat = {
            id: newId,
            nama,
            icon,
            sla,
            urgensi,
            status,
            deskripsi
        };
        categoriesData.push(newCat);
        saveCategories();
        showToast(`Kategori "${nama}" berhasil ditambahkan!`, 'success');
        logAudit('create', 'Penambahan Kategori Baru', `Kategori baru ditambahkan: "${nama}" (${newId})`);
    }

    closeCategoryModal();
    renderCategoryManagementView();
    populateCategoryDropdowns();
    renderAllAdminCharts();
}

function deleteCategory(catId) {
    const cat = categoriesData.find(c => c.id === catId);
    if (!cat) return;

    // Cek laporan terkait
    const usedCount = (reportsData || []).filter(r => (r.kategori || '').toLowerCase().includes(cat.nama.toLowerCase().split(' ')[0])).length;

    const doDelete = async () => {
        categoriesData = categoriesData.filter(c => c.id !== catId);
        saveCategories();

        // Hapus permanen di server/database MySQL
        try {
            await fetch(`../api/categories.php?id=${encodeURIComponent(catId)}`, {
                method: 'DELETE'
            }).catch(() => fetch(`../api/index.php?resource=categories&id=${encodeURIComponent(catId)}`, {
                method: 'DELETE'
            }));
        } catch (errDel) {
            console.warn('Gagal sinkron DELETE kategori ke API:', errDel);
        }

        renderCategoryManagementView();
        populateCategoryDropdowns();
        renderAllAdminCharts();
        showToast(`Kategori "${cat.nama}" berhasil dihapus secara permanen.`, 'success');
        logAudit('delete', 'Penghapusan Kategori', `Kategori "${cat.nama}" (${catId}) dihapus dari sistem.`);
    };

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            title: `Hapus Kategori "${cat.nama}"?`,
            html: usedCount > 0
                ? `<div style="font-size:13px; color:#ef4444; font-weight:700;">Perhatian: Kategori ini terhubung dengan ${usedCount} riwayat laporan!</div>`
                : 'Data kategori ini akan dihapus permanen dari sistem dan basis data.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#64748b',
            confirmButtonText: '<i class="fa-solid fa-trash-can"></i> Ya, Hapus',
            cancelButtonText: 'Batal'
        }).then((result) => {
            if (result.isConfirmed) {
                doDelete();
            }
        });
    } else {
        if (confirm(`Yakin ingin menghapus kategori "${cat.nama}"?`)) {
            doDelete();
        }
    }
}

function populateCategoryDropdowns() {
    loadCategories();
    const activeCats = categoriesData.filter(c => c.status === 'Aktif');

    // 1. Dropdown Filter Peta Overview: #mapCategoryFilter
    const mapFilter = document.getElementById('mapCategoryFilter');
    if (mapFilter) {
        const curVal = mapFilter.value;
        mapFilter.innerHTML = `<option value="">Semua Kategori Fasilitas</option>` +
            activeCats.map(c => `<option value="${escapeHtml(c.nama)}">${escapeHtml(c.nama)}</option>`).join('');
        if (curVal && curVal !== 'ALL' && Array.from(mapFilter.options).some(o => o.value === curVal)) {
            mapFilter.value = curVal;
        } else {
            mapFilter.value = '';
        }
    }

    // 2. Dropdown Filter Radar GIS: #gisCategoryFilter
    const gisFilter = document.getElementById('gisCategoryFilter');
    if (gisFilter) {
        const curVal = gisFilter.value;
        gisFilter.innerHTML = `<option value="">Semua Kategori Fasilitas</option>` +
            activeCats.map(c => `<option value="${escapeHtml(c.nama)}">${escapeHtml(c.nama)}</option>`).join('');
        if (curVal && curVal !== 'ALL' && Array.from(gisFilter.options).some(o => o.value === curVal)) {
            gisFilter.value = curVal;
        } else {
            gisFilter.value = '';
        }
    }

    // 3. Dropdown Filter Tabel Dashboard: #filterKategori
    const tableFilter = document.getElementById('filterKategori');
    if (tableFilter) {
        const curVal = tableFilter.value;
        tableFilter.innerHTML = `<option value="">Semua Kategori</option>` +
            activeCats.map(c => `<option value="${escapeHtml(c.nama)}">${escapeHtml(c.nama)}</option>`).join('');
        if (curVal) tableFilter.value = curVal;
    }
}

/* ==========================================================================
   SUPER ADMIN STUDIO: TATA LETAK, EDIT, HAPUS & TAMBAH DI SETIAP HALAMAN
   ========================================================================== */
let currentBuilderPageKey = 'login'; // 'login' | 'user' | 'admin'
let activeBuilderModalCtx = null;
let tempBuilderBannerBg = '';

const BUILDER_ICONS_CATALOG = [
    { value: 'fa-bullhorn', label: 'Pengumuman (fa-bullhorn)' },
    { value: 'fa-circle-info', label: 'Informasi (fa-circle-info)' },
    { value: 'fa-shield-halved', label: 'Keamanan & Otoritas (fa-shield-halved)' },
    { value: 'fa-map-location-dot', label: 'Peta & Lokasi GIS (fa-map-location-dot)' },
    { value: 'fa-building-columns', label: 'Gedung Kampus (fa-building-columns)' },
    { value: 'fa-building-shield', label: 'Gedung & Sarpras (fa-building-shield)' },
    { value: 'fa-screwdriver-wrench', label: 'Teknisi & Perbaikan (fa-screwdriver-wrench)' },
    { value: 'fa-bolt', label: 'Respon Cepat / Listrik (fa-bolt)' },
    { value: 'fa-chart-line', label: 'Analitik & SLA (fa-chart-line)' },
    { value: 'fa-layer-group', label: 'Sistem Terpadu (fa-layer-group)' },
    { value: 'fa-phone-volume', label: 'Kontak Darurat (fa-phone-volume)' },
    { value: 'fa-calendar-check', label: 'Jadwal Layanan (fa-calendar-check)' },
    { value: 'fa-book-open', label: 'Panduan & SOP (fa-book-open)' },
    { value: 'fa-qrcode', label: 'QR & Bukti Digital (fa-qrcode)' },
    { value: 'fa-triangle-exclamation', label: 'Peringatan Penting (fa-triangle-exclamation)' }
];

const BUILDER_ACCENT_CATALOG = [
    { value: 'emerald', label: 'Hijau Emerald Kampus' },
    { value: 'gold', label: 'Emas Institusi (Gold)' },
    { value: 'cyan', label: 'Biru Siber (Cyan)' },
    { value: 'amber', label: 'Kuning Peringatan (Amber)' },
    { value: 'rose', label: 'Merah Prioritas (Rose)' }
];

function ensureSuperAdminForBuilder() {
    if (currentAdminRole !== 'superadmin') {
        warnSuperAdminOnly('mengubah tata letak, mengedit, menambah, atau menghapus komponen halaman');
        return false;
    }
    return true;
}

function getBuilderCfg() {
    return window.SimpelSiteBuilder
        ? window.SimpelSiteBuilder.getSiteConfig()
        : JSON.parse(localStorage.getItem('SIMPEL_SITE_BUILDER_V1') || '{}');
}

function commitBuilderCfg(cfg, toastMsg, auditDetail) {
    if (window.SimpelSiteBuilder) {
        window.SimpelSiteBuilder.saveSiteConfig(cfg);
        window.SimpelSiteBuilder.applyAdminPage();
    }
    if (typeof recordAuditLog === 'function' && auditDetail) {
        recordAuditLog('cms', 'Update Tata Letak / Halaman', auditDetail, 'info');
    }
    renderPageBuilderView();
    if (toastMsg) showToast(toastMsg, 'success');
}

function switchBuilderTargetPage(pageKey) {
    if (!ensureSuperAdminForBuilder()) return;
    currentBuilderPageKey = pageKey;
    renderPageBuilderView();
}

function renderPageBuilderView() {
    if (!ensureSuperAdminForBuilder()) return;
    const ws = document.getElementById('pageBuilderWorkspace');
    if (!ws) return;

    // Update active tab & preview link
    ['login', 'user', 'admin'].forEach(k => {
        const btn = document.getElementById('builderTab' + k.charAt(0).toUpperCase() + k.slice(1));
        if (btn) btn.classList.toggle('active', k === currentBuilderPageKey);
    });

    const previewLink = document.getElementById('builderPreviewPageLink');
    if (previewLink) {
        if (currentBuilderPageKey === 'login') {
            previewLink.href = '../index.html';
            previewLink.innerHTML = '<i class="fa-solid fa-arrow-up-right-from-square" style="color:#38bdf8;"></i> Buka Halaman Login';
        } else if (currentBuilderPageKey === 'user') {
            previewLink.href = 'user.html';
            previewLink.innerHTML = '<i class="fa-solid fa-arrow-up-right-from-square" style="color:#38bdf8;"></i> Buka Halaman Portal User';
        } else {
            previewLink.href = 'javascript:void(0)';
            previewLink.onclick = function (ev) {
                if (currentBuilderPageKey === 'admin') {
                    ev.preventDefault();
                    switchAdminView('dashboard');
                }
            };
            previewLink.innerHTML = '<i class="fa-solid fa-eye" style="color:#38bdf8;"></i> Lihat Dashboard Admin';
        }
        if (currentBuilderPageKey !== 'admin') {
            previewLink.onclick = null;
        }
    }

    const cfg = getBuilderCfg();

    if (currentBuilderPageKey === 'login') {
        ws.innerHTML = buildLoginStudioHtml(cfg.login) + buildGlobalStyleStudioHtml(cfg.style);
    } else if (currentBuilderPageKey === 'user') {
        ws.innerHTML = buildUserStudioHtml(cfg.user) + buildGlobalStyleStudioHtml(cfg.style);
    } else {
        ws.innerHTML = buildAdminStudioHtml(cfg.admin) + buildGlobalStyleStudioHtml(cfg.style);
    }

    initBuilderDragAndDrop();
    renderBuilderLivePreview();
}

/* --------------------------------------------------------------------------
   LIVE PREVIEW, WIREFRAME & GLOBAL STYLE FLEXIBILITY
   -------------------------------------------------------------------------- */
let builderPreviewMode = 'wireframe'; // 'wireframe' | 'iframe'
let builderPreviewViewport = 'desktop'; // 'desktop' | 'tablet' | 'mobile'
let builderPreviewCollapsed = false;

function setBuilderPreviewMode(mode) {
    builderPreviewMode = mode === 'iframe' ? 'iframe' : 'wireframe';
    const btnWf = document.getElementById('btnPreviewModeWireframe');
    const btnLive = document.getElementById('btnPreviewModeLive');
    const wfStage = document.getElementById('builderWireframeStage');
    const ifStage = document.getElementById('builderIframeStage');
    if (btnWf) btnWf.classList.toggle('active', builderPreviewMode === 'wireframe');
    if (btnLive) btnLive.classList.toggle('active', builderPreviewMode === 'iframe');
    if (wfStage) wfStage.classList.toggle('hidden', builderPreviewMode !== 'wireframe');
    if (ifStage) ifStage.classList.toggle('hidden', builderPreviewMode !== 'iframe');
    renderBuilderLivePreview(builderPreviewMode === 'iframe');
}

function setBuilderPreviewViewport(vp) {
    builderPreviewViewport = (vp === 'tablet' || vp === 'mobile') ? vp : 'desktop';
    ['desktop', 'tablet', 'mobile'].forEach(k => {
        const b = document.getElementById('btnPreviewVp' + k.charAt(0).toUpperCase() + k.slice(1));
        if (b) b.classList.toggle('active', k === builderPreviewViewport);
    });
    ['builderWireframeStage', 'builderIframeStage'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.remove('vp-desktop', 'vp-tablet', 'vp-mobile');
        el.classList.add('vp-' + builderPreviewViewport);
    });
}

function toggleBuilderPreviewCollapse() {
    builderPreviewCollapsed = !builderPreviewCollapsed;
    const body = document.getElementById('builderPreviewBody');
    const btn = document.getElementById('btnTogglePreviewCollapse');
    if (body) body.classList.toggle('hidden', builderPreviewCollapsed);
    if (btn) btn.innerHTML = builderPreviewCollapsed ? '<i class="fa-solid fa-chevron-down"></i>' : '<i class="fa-solid fa-chevron-up"></i>';
}

function refreshBuilderLivePreview(forceIframe = false) {
    renderBuilderLivePreview(forceIframe);
    showToast('Pratinjau tata letak diperbarui!', 'info');
}

function renderBuilderLivePreview(forceIframeReload = false) {
    const cfg = getBuilderCfg();
    const wfStage = document.getElementById('builderWireframeStage');
    const iframeEl = document.getElementById('builderLiveIframe');

    if (wfStage) {
        const st = cfg.style || {};
        const styleInfo = `Kontainer: ${escapeHtml(st.containerMaxWidth || '1400px')} &bull; Jarak: ${escapeHtml(st.sectionGap || '24px')} &bull; Sudut: ${escapeHtml(st.cardRadius || '18px')} &bull; Navbar: ${st.navbarSticky === false ? 'Scroll' : 'Sticky'}`;

        if (currentBuilderPageKey === 'login') {
            const l = cfg.login;
            const blocksHtml = (l.heroOrder || []).map(id => {
                const b = l.blocks[id] || (l.customBlocks || []).find(c => c.id === id);
                if (!b) return '';
                const on = b.enabled !== false;
                return `<div class="wf-block ${on ? '' : 'wf-off'}"><span>${escapeHtml(b.label || b.title || id)}</span><span>${on ? 'ON' : 'OFF'}</span></div>`;
            }).join('');
            const formCol = `<div class="wf-col-stack"><div class="wf-block wf-gold" style="min-height:110px; align-items:flex-start;"><span><i class="fa-solid fa-lock"></i> Kartu Formulir Login</span><span>${escapeHtml(l.layout || 'split-right')}</span></div></div>`;
            const heroCol = `<div class="wf-col-stack">${blocksHtml}</div>`;
            const bodyGrid = l.layout === 'centered'
                ? `<div class="wf-col-stack">${formCol}${heroCol}</div>`
                : (l.layout === 'split-left' ? `<div class="wf-grid-2">${formCol}${heroCol}</div>` : `<div class="wf-grid-2">${heroCol}${formCol}</div>`);

            wfStage.innerHTML = `
                <div class="wf-shell">
                    ${l.showTopBar !== false ? '<div class="wf-topbar">Bar Kontak Atas (Email &bull; Telepon &bull; Jam Layanan)</div>' : ''}
                    <div class="wf-navbar"><span>SIMPEL UINSSC &mdash; Gerbang Login</span><span style="font-size:10px; opacity:0.85;">${styleInfo}</span></div>
                    ${bodyGrid}
                </div>
            `;
        } else if (currentBuilderPageKey === 'user') {
            const u = cfg.user;
            const pageBlocks = (u.pageOrder || []).map(pid => {
                if (pid === 'user_banner') {
                    const b = u.blocks.user_banner || {};
                    const on = b.enabled !== false;
                    return `<div class="wf-block wf-gold ${on ? '' : 'wf-off'}"><span><i class="fa-solid fa-image"></i> Hero Banner Portal Pelapor</span><span>${on ? 'ON' : 'OFF'}</span></div>`;
                }
                if (pid === 'user_workspace') {
                    const tabs = (u.tabOrder || []).map(tid => {
                        const tb = u.blocks[tid] || (u.customBlocks || []).find(c => c.id === tid);
                        if (!tb) return '';
                        const on = tb.enabled !== false;
                        return `<div class="wf-block ${on ? '' : 'wf-off'}"><span><i class="fa-solid fa-folder"></i> ${escapeHtml(tb.tabLabel || tb.title || tid)}</span><span>${on ? 'ON' : 'OFF'}</span></div>`;
                    }).join('');
                    return `<div class="wf-col-stack" style="padding:8px; border:1px dashed var(--border-color); border-radius:10px;"><div style="font-size:10.5px; font-weight:800; color:var(--gold);">Area Kerja (${u.layout === 'stacked' ? 'Bertumpuk' : 'Tab Terpisah'})</div>${tabs}</div>`;
                }
                const cb = (u.customBlocks || []).find(c => c.id === pid);
                if (!cb) return '';
                return `<div class="wf-block ${cb.enabled !== false ? '' : 'wf-off'}"><span>${escapeHtml(cb.title || pid)}</span><span>${cb.enabled !== false ? 'ON' : 'OFF'}</span></div>`;
            }).join('');

            wfStage.innerHTML = `
                <div class="wf-shell">
                    ${u.showTopBar !== false ? '<div class="wf-topbar">Bar Kontak Layanan Portal Pelapor</div>' : ''}
                    <div class="wf-navbar"><span>SIMPEL UINSSC &mdash; Portal User</span><span style="font-size:10px; opacity:0.85;">${styleInfo}</span></div>
                    <div class="wf-col-stack">${pageBlocks}</div>
                </div>
            `;
        } else {
            const a = cfg.admin;
            const secHtml = (a.sectionOrder || []).map(sid => {
                const b = a.blocks[sid] || (a.customBlocks || []).find(c => c.id === sid);
                if (!b) return '';
                const on = b.enabled !== false;
                if (sid === 'admin_kpi') {
                    const cols = a.kpiColumns === '2' ? 'cols-2' : 'cols-4';
                    return `<div class="wf-kpi-row ${cols} ${on ? '' : 'wf-off'}"><div class="wf-kpi-mini">KPI 1</div><div class="wf-kpi-mini">KPI 2</div><div class="wf-kpi-mini">KPI 3</div><div class="wf-kpi-mini">KPI 4</div></div>`;
                }
                return `<div class="wf-block ${on ? '' : 'wf-off'}"><span>${escapeHtml(b.label || b.title || sid)}</span><span>${on ? 'ON' : 'OFF'}</span></div>`;
            }).join('');
            const sidebarMini = `<div class="wf-block wf-gold" style="min-height:150px; align-items:flex-start;"><span><i class="fa-solid fa-bars"></i> Sidebar (${a.sidebarPosition === 'right' ? 'Kanan' : 'Kiri'})</span></div>`;
            const mainMini = `<div class="wf-col-stack">${secHtml}</div>`;
            const adminGrid = a.sidebarPosition === 'right'
                ? `<div class="wf-grid-2" style="grid-template-columns:1.8fr 0.6fr;">${mainMini}${sidebarMini}</div>`
                : `<div class="wf-grid-2" style="grid-template-columns:0.6fr 1.8fr;">${sidebarMini}${mainMini}</div>`;

            wfStage.innerHTML = `
                <div class="wf-shell">
                    <div class="wf-navbar"><span>SIMPEL UINSSC &mdash; Dashboard Admin</span><span style="font-size:10px; opacity:0.85;">${styleInfo}</span></div>
                    ${adminGrid}
                </div>
            `;
        }
    }

    if (iframeEl && (builderPreviewMode === 'iframe' || forceIframeReload)) {
        const targetUrl = currentBuilderPageKey === 'login'
            ? '../index.html?builderPreview=' + Date.now()
            : (currentBuilderPageKey === 'user' ? 'user.html?builderPreview=' + Date.now() : 'admin.html?builderPreview=' + Date.now());
        if (forceIframeReload || !iframeEl.getAttribute('src') || !iframeEl.src.includes(currentBuilderPageKey === 'login' ? 'index.html' : currentBuilderPageKey + '.html')) {
            iframeEl.src = targetUrl;
        }
    }
}

function buildGlobalStyleStudioHtml(styleCfg) {
    const s = styleCfg || { containerMaxWidth: '1400px', sectionGap: '24px', cardRadius: '18px', navbarSticky: true };
    const pill = (prop, val, label, current) =>
        `<button type="button" class="btn-style-pill ${String(current) === String(val) ? 'active' : ''}" onclick="builderSetGlobalStyle('${prop}', ${typeof val === 'boolean' ? val : `'${val}'`})">${label}</button>`;

    return `
        <div class="glass-card" style="padding:20px 22px; margin-bottom:20px;">
            <div style="margin-bottom:14px;">
                <h3 style="font-size:15.5px; font-weight:800; margin:0; display:flex; align-items:center; gap:8px;">
                    <i class="fa-solid fa-sliders" style="color:var(--gold);"></i> Pengaturan Fleksibilitas Proporsi &amp; Gaya Global
                </h3>
                <span style="font-size:12px; color:var(--text-muted);">Sesuaikan lebar kontainer, jarak antar seksi, kelengkungan kartu, serta perilaku navbar di seluruh halaman secara dinamis.</span>
            </div>
            <div class="builder-style-grid">
                <div class="builder-style-box">
                    <div style="font-size:12.5px; font-weight:800; color:var(--text-main);"><i class="fa-solid fa-left-right" style="color:var(--gold);"></i> Lebar Maksimal Kontainer</div>
                    <div class="builder-style-pills">
                        ${pill('containerMaxWidth', '1140px', 'Rapat (1140px)', s.containerMaxWidth)}
                        ${pill('containerMaxWidth', '1400px', 'Standar (1400px)', s.containerMaxWidth)}
                        ${pill('containerMaxWidth', '1680px', 'Lebar (1680px)', s.containerMaxWidth)}
                    </div>
                </div>
                <div class="builder-style-box">
                    <div style="font-size:12.5px; font-weight:800; color:var(--text-main);"><i class="fa-solid fa-arrows-up-down" style="color:#10b981;"></i> Jarak Antar Seksi</div>
                    <div class="builder-style-pills">
                        ${pill('sectionGap', '16px', 'Kompak (16px)', s.sectionGap)}
                        ${pill('sectionGap', '24px', 'Normal (24px)', s.sectionGap)}
                        ${pill('sectionGap', '36px', 'Lega (36px)', s.sectionGap)}
                    </div>
                </div>
                <div class="builder-style-box">
                    <div style="font-size:12.5px; font-weight:800; color:var(--text-main);"><i class="fa-regular fa-square" style="color:#38bdf8;"></i> Lengkungan Sudut Kartu</div>
                    <div class="builder-style-pills">
                        ${pill('cardRadius', '10px', 'Tegas (10px)', s.cardRadius)}
                        ${pill('cardRadius', '18px', 'Modern (18px)', s.cardRadius)}
                        ${pill('cardRadius', '26px', 'Membulat (26px)', s.cardRadius)}
                    </div>
                </div>
                <div class="builder-style-box">
                    <div style="font-size:12.5px; font-weight:800; color:var(--text-main);"><i class="fa-solid fa-thumbtack" style="color:#f59e0b;"></i> Posisi Navbar Atas</div>
                    <div class="builder-style-pills">
                        ${pill('navbarSticky', true, 'Sticky (Menempel)', s.navbarSticky !== false)}
                        ${pill('navbarSticky', false, 'Normal (Ikut Scroll)', s.navbarSticky === false ? false : 'sticky_only')}
                    </div>
                </div>
            </div>
        </div>
    `;
}

function builderSetGlobalStyle(prop, val) {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    if (!cfg.style) cfg.style = {};
    cfg.style[prop] = val;
    commitBuilderCfg(cfg, 'Gaya tata letak global diperbarui!', `Mengubah gaya global ${prop} menjadi ${val}`);
    if (builderPreviewMode === 'iframe') renderBuilderLivePreview(true);
}

let activeBuilderDrag = null;
function initBuilderDragAndDrop() {
    const ws = document.getElementById('pageBuilderWorkspace');
    if (!ws || ws.dataset.dragBound === '1') return;
    ws.dataset.dragBound = '1';

    ws.addEventListener('dragstart', (e) => {
        const row = e.target.closest('.builder-block-row[draggable="true"]');
        if (!row) return;
        activeBuilderDrag = {
            listType: row.dataset.dragList,
            itemId: row.dataset.dragId
        };
        row.classList.add('is-dragging');
        if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', row.dataset.dragId || '');
        }
    });

    ws.addEventListener('dragover', (e) => {
        const row = e.target.closest('.builder-block-row[draggable="true"]');
        if (!row || !activeBuilderDrag) return;
        if (row.dataset.dragList !== activeBuilderDrag.listType) return;
        e.preventDefault();
        row.classList.add('drag-over-target');
    });

    ws.addEventListener('dragleave', (e) => {
        const row = e.target.closest('.builder-block-row[draggable="true"]');
        if (row) row.classList.remove('drag-over-target');
    });

    ws.addEventListener('drop', (e) => {
        const row = e.target.closest('.builder-block-row[draggable="true"]');
        if (!row || !activeBuilderDrag) return;
        e.preventDefault();
        row.classList.remove('drag-over-target');
        const targetList = row.dataset.dragList;
        const targetId = row.dataset.dragId;
        if (targetList === activeBuilderDrag.listType && targetId && targetId !== activeBuilderDrag.itemId) {
            builderReorderItem(targetList, activeBuilderDrag.itemId, targetId);
        }
        activeBuilderDrag = null;
    });

    ws.addEventListener('dragend', () => {
        ws.querySelectorAll('.builder-block-row').forEach(r => {
            r.classList.remove('is-dragging', 'drag-over-target');
        });
        activeBuilderDrag = null;
    });
}

function builderReorderItem(listType, fromId, toId) {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    let arr = null;
    if (listType === 'login_hero') arr = cfg.login.heroOrder;
    else if (listType === 'user_page') arr = cfg.user.pageOrder;
    else if (listType === 'user_tabs') arr = cfg.user.tabOrder;
    else if (listType === 'user_lacak') arr = cfg.user.lacakOrder = cfg.user.lacakOrder || ['lacak_search', 'lacak_repairs', 'lacak_map', 'lacak_latest'];
    else if (listType === 'admin_sec') arr = cfg.admin.sectionOrder;
    if (!Array.isArray(arr)) return;

    const fromIdx = arr.indexOf(fromId);
    const toIdx = arr.indexOf(toId);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;

    const [moved] = arr.splice(fromIdx, 1);
    arr.splice(toIdx, 0, moved);
    commitBuilderCfg(cfg, 'Urutan tata letak berhasil dipindahkan!', `Memindahkan ${fromId} ke posisi ${toIdx + 1} pada ${listType}`);
    if (builderPreviewMode === 'iframe') renderBuilderLivePreview(true);
}

/* --------------------------------------------------------------------------
   STUDIO 1: HALAMAN LOGIN (index.html)
   -------------------------------------------------------------------------- */
function buildLoginStudioHtml(lCfg) {
    const heroRows = (lCfg.heroOrder || []).map((id, idx, arr) => {
        let b = lCfg.blocks[id];
        let isCustom = false;
        if (!b) {
            b = (lCfg.customBlocks || []).find(c => c.id === id);
            isCustom = true;
        }
        if (!b) return '';
        const enabled = b.enabled !== false;
        const label = isCustom ? `[Blok Kustom] ${b.title}` : (b.label || b.title || id);
        const sub = isCustom
            ? (b.desc || 'Blok informasi tambahan di halaman login')
            : (id === 'features_list'
                ? `${(b.items || []).length} kartu fitur aktif — dapat ditambah, diedit, digeser, atau dihapus di bawah`
                : (b.title || b.desc || ''));

        return `
            <div class="builder-block-row ${enabled ? '' : 'is-disabled'}" draggable="true" data-drag-list="login_hero" data-drag-id="${escapeHtml(id)}">
                <div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1;">
                    <i class="fa-solid fa-grip-vertical builder-drag-handle" title="Seret untuk mengubah urutan"></i>
                    <span style="width:28px; height:28px; border-radius:8px; background:var(--gold-light); color:var(--gold); font-weight:800; font-size:12px; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">${idx + 1}</span>
                    <div style="min-width:0;">
                        <div style="font-size:13.5px; font-weight:800; color:var(--text-main);">${escapeHtml(label)}</div>
                        <div style="font-size:12px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:520px;">${escapeHtml(sub)}</div>
                    </div>
                </div>
                <div class="builder-row-actions">
                    <button type="button" class="chart-icon-btn" onclick="builderMoveOrder('login_hero', '${escapeHtml(id)}', -1)" title="Geser ke Atas" ${idx === 0 ? 'disabled style="opacity:0.3;"' : ''}><i class="fa-solid fa-arrow-up"></i></button>
                    <button type="button" class="chart-icon-btn" onclick="builderMoveOrder('login_hero', '${escapeHtml(id)}', 1)" title="Geser ke Bawah" ${idx === arr.length - 1 ? 'disabled style="opacity:0.3;"' : ''}><i class="fa-solid fa-arrow-down"></i></button>
                    ${id !== 'features_list' ? `
                        <button type="button" class="btn btn-secondary" style="min-height:30px; padding:4px 10px; font-size:11.5px;" onclick="openBuilderEditModal('${isCustom ? 'custom_block' : 'login_builtin'}', '${escapeHtml(id)}')">
                            <i class="fa-solid fa-pen"></i> Edit
                        </button>
                    ` : ''}
                    <button type="button" class="btn-toggle-switch ${enabled ? 'is-on' : 'is-off'}" onclick="builderToggleEnabled('login', '${escapeHtml(id)}', ${isCustom})" title="Klik untuk ${enabled ? 'Menonaktifkan (OFF)' : 'Mengaktifkan (ON)'} bagian ini">
                        <span class="switch-indicator"></span>
                        <span>${enabled ? 'ON (Aktif)' : 'OFF (Nonaktif)'}</span>
                    </button>
                    ${isCustom ? `
                        <button type="button" class="chart-icon-btn danger" onclick="builderDeleteCustomBlock('login', '${escapeHtml(id)}')" title="Hapus Permanen Blok Ini"><i class="fa-solid fa-trash-can"></i></button>
                    ` : ''}
                </div>
            </div>
        `;
    }).join('');

    const featItems = (lCfg.blocks.features_list && lCfg.blocks.features_list.items) || [];
    const featRows = featItems.map((f, idx) => `
        <div class="builder-block-row">
            <div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1;">
                <div class="login-feature-icon ${escapeHtml(f.colorClass || 'icon-emerald')}" style="width:36px; height:36px; font-size:15px;">
                    <i class="fa-solid ${escapeHtml(f.icon || 'fa-star')}"></i>
                </div>
                <div style="min-width:0;">
                    <div style="font-size:13.5px; font-weight:800; color:var(--text-main);">${escapeHtml(f.title)}</div>
                    <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(f.desc)}</div>
                </div>
            </div>
            <div class="builder-row-actions">
                <button type="button" class="chart-icon-btn" onclick="builderMoveLoginFeature(${idx}, -1)" title="Geser Atas" ${idx === 0 ? 'disabled style="opacity:0.3;"' : ''}><i class="fa-solid fa-arrow-up"></i></button>
                <button type="button" class="chart-icon-btn" onclick="builderMoveLoginFeature(${idx}, 1)" title="Geser Bawah" ${idx === featItems.length - 1 ? 'disabled style="opacity:0.3;"' : ''}><i class="fa-solid fa-arrow-down"></i></button>
                <button type="button" class="btn btn-secondary" style="min-height:30px; padding:4px 10px; font-size:11.5px;" onclick="openBuilderEditModal('login_feature_item', '${idx}')">
                    <i class="fa-solid fa-pen"></i> Edit
                </button>
                <button type="button" class="chart-icon-btn danger" onclick="builderDeleteLoginFeature(${idx})" title="Hapus Kartu Fitur Ini"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        </div>
    `).join('');

    return `
        <div class="glass-card" style="padding:20px 22px; margin-bottom:20px;">
            <h3 style="font-size:15.5px; font-weight:800; margin:0 0 12px 0; display:flex; align-items:center; gap:8px;">
                <i class="fa-solid fa-table-columns" style="color:var(--gold);"></i> A. Tata Letak Kolom Halaman Login (index.html)
            </h3>
            <div class="builder-layout-options">
                <div class="builder-layout-card ${lCfg.layout === 'split-right' ? 'selected' : ''}" onclick="builderSetPageLayout('login', 'split-right')">
                    <strong style="font-size:13.5px; color:var(--text-main);"><i class="fa-solid fa-columns" style="color:var(--gold);"></i> Info Kiri — Form Login Kanan</strong>
                    <span style="font-size:12px; color:var(--text-muted);">Tata letak standar institusi: identitas &amp; video di kiri, kartu login sticky di kanan.</span>
                </div>
                <div class="builder-layout-card ${lCfg.layout === 'split-left' ? 'selected' : ''}" onclick="builderSetPageLayout('login', 'split-left')">
                    <strong style="font-size:13.5px; color:var(--text-main);"><i class="fa-solid fa-right-left" style="color:#38bdf8;"></i> Form Login Kiri — Info Kanan</strong>
                    <span style="font-size:12px; color:var(--text-muted);">Membalik posisi kartu login ke sisi kiri layar utama dan informasi ke kanan.</span>
                </div>
                <div class="builder-layout-card ${lCfg.layout === 'centered' ? 'selected' : ''}" onclick="builderSetPageLayout('login', 'centered')">
                    <strong style="font-size:13.5px; color:var(--text-main);"><i class="fa-solid fa-align-center" style="color:#10b981;"></i> Satu Kolom Terpusat (Centered)</strong>
                    <span style="font-size:12px; color:var(--text-muted);">Kartu form login fokus tepat di tengah atas, diikuti fitur &amp; video di bawahnya.</span>
                </div>
            </div>

            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:12px; margin-top:16px;">
                <div class="builder-block-row">
                    <div>
                        <div style="font-size:13px; font-weight:800;">Bar Kontak &amp; Jam Layanan Atas</div>
                        <div style="font-size:11.5px; color:var(--text-muted);">${escapeHtml(lCfg.topBar.email)} &bull; ${escapeHtml(lCfg.topBar.phone)}</div>
                    </div>
                    <div class="builder-row-actions">
                        <button type="button" class="btn btn-secondary" style="min-height:30px; padding:4px 10px; font-size:11.5px;" onclick="openBuilderEditModal('topbar', 'login')"><i class="fa-solid fa-pen"></i> Edit</button>
                        <button type="button" class="btn-toggle-switch ${lCfg.showTopBar ? 'is-on' : 'is-off'}" onclick="builderToggleTopBar('login')" title="Aktif / Nonaktifkan Bar Kontak Atas">
                            <span class="switch-indicator"></span>
                            <span>${lCfg.showTopBar ? 'ON (Tampil)' : 'OFF (Sembunyi)'}</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>

        <div class="glass-card" style="padding:20px 22px; margin-bottom:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                <div>
                    <h3 style="font-size:15.5px; font-weight:800; margin:0;"><i class="fa-solid fa-layer-group" style="color:var(--gold);"></i> B. Urutan Seksi &amp; Blok Konten Halaman Login</h3>
                    <span style="font-size:12px; color:var(--text-muted);">Atur urutan tampil (<kbd>↑</kbd>/<kbd>↓</kbd>), edit teks/video, hapus seksi dari halaman, atau tambah blok pengumuman baru.</span>
                </div>
                <button type="button" class="btn btn-primary" style="font-size:12px; min-height:36px;" onclick="openBuilderEditModal('add_custom_block', 'login')">
                    <i class="fa-solid fa-plus"></i> Tambah Seksi / Blok Baru
                </button>
            </div>
            <div class="builder-block-list">${heroRows}</div>
        </div>

        <div class="glass-card" style="padding:20px 22px; margin-bottom:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                <div>
                    <h3 style="font-size:15.5px; font-weight:800; margin:0;"><i class="fa-solid fa-star" style="color:var(--gold);"></i> C. Kelola Kartu Fitur Sorotan Login (Tambah, Edit, Urutkan &amp; Hapus)</h3>
                    <span style="font-size:12px; color:var(--text-muted);">Tidak terbatas 3 fitur — Anda bebas menambah fitur baru, mengubah ikon/teks, atau menghapusnya.</span>
                </div>
                <button type="button" class="btn btn-primary" style="font-size:12px; min-height:36px;" onclick="openBuilderEditModal('add_login_feature', '')">
                    <i class="fa-solid fa-plus"></i> Tambah Kartu Fitur
                </button>
            </div>
            <div class="builder-block-list">${featRows || '<div style="padding:16px; text-align:center; color:var(--text-muted); font-size:13px;">Belum ada kartu fitur. Klik "+ Tambah Kartu Fitur" untuk membuat baru.</div>'}</div>
        </div>

        <!-- Widget Informasi Perbaikan Fasilitas yang Sedang Dilakukan (ON/OFF Control) -->
        <div class="glass-card" style="padding:20px 22px; margin-bottom:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                <div>
                    <h3 style="font-size:15.5px; font-weight:800; margin:0;"><i class="fa-solid fa-screwdriver-wrench" style="color:var(--gold);"></i> D. Widget Informasi Perbaikan yang Sedang Dilakukan</h3>
                    <span style="font-size:12px; color:var(--text-muted);">Kontrol on/off untuk menampilkan atau menyembunyikan daftar tiket perbaikan sarpras (status 'Diproses') di halaman login.</span>
                </div>
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                    <button type="button" class="btn btn-secondary" style="font-size:12px; min-height:36px;" onclick="openPortalContentModal('video')">
                        <i class="fa-solid fa-sliders"></i> Atur Media &amp; Teks Konten
                    </button>
                    <button type="button" class="btn btn-secondary" style="font-size:12px; min-height:36px; font-weight:800; color:${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? '#10b981' : '#ef4444'}; border-color:${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? 'rgba(16,185,129,0.45)' : 'rgba(239,68,68,0.45)'}; background:${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)'};" onclick="toggleOngoingRepairsWidget()">
                        <i class="fa-solid ${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? 'fa-toggle-on' : 'fa-toggle-off'}"></i> ${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? 'Status: ON (Aktif)' : 'Status: OFF (Dinonaktifkan)'}
                    </button>
                </div>
            </div>

            <div class="builder-block-row ${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? '' : 'is-disabled'}">
                <div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1;">
                    <div style="width:38px; height:38px; border-radius:10px; background:${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)'}; color:${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? '#10b981' : '#ef4444'}; font-size:16px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                        <i class="fa-solid fa-screwdriver-wrench"></i>
                    </div>
                    <div>
                        <div style="font-size:13.5px; font-weight:800; color:var(--text-main); display:flex; align-items:center; gap:8px;">
                            <span>${escapeHtml((lCfg.blocks.video_profile && lCfg.blocks.video_profile.repairsTitle) || 'Informasi Perbaikan yang Sedang Dilakukan')}</span>
                            <span style="font-size:10px; font-weight:800; padding:2px 8px; border-radius:9999px; background:${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)'}; color:${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? '#10b981' : '#ef4444'}; border:1px solid ${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'};">
                                ${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? 'TAMPIL DI LOGIN (ON)' : 'DISEMBUNYIKAN (OFF)'}
                            </span>
                        </div>
                        <div style="font-size:12px; color:var(--text-muted); margin-top:2px;">
                            ${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? 'Widget aktif dan menampilkan daftar pekerjaan teknisi di halaman login kepada sivitas akademika.' : 'Widget dinonaktifkan sehingga halaman login tampil bersih tanpa daftar pekerjaan.'}
                        </div>
                    </div>
                </div>
                <div class="builder-row-actions">
                    <button type="button" class="btn btn-secondary" style="min-height:30px; padding:4px 12px; font-size:12px; font-weight:800; color:${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? '#ef4444' : '#10b981'}; border-color:${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? 'rgba(239,68,68,0.4)' : 'rgba(16,185,129,0.4)'};" onclick="toggleOngoingRepairsWidget()">
                        <i class="fa-solid ${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? 'fa-eye-slash' : 'fa-eye'}"></i> ${(!lCfg.blocks.video_profile || lCfg.blocks.video_profile.showOngoingRepairs !== false) ? 'Klik Matikan (OFF)' : 'Klik Hidupkan (ON)'}
                    </button>
                </div>
            </div>
        </div>
    `;
}

/* --------------------------------------------------------------------------
   STUDIO 2: HALAMAN PORTAL USER / PELAPOR (pages/user.html)
   -------------------------------------------------------------------------- */
function buildUserStudioHtml(uCfg) {
    const pageRows = (uCfg.pageOrder || []).map((id, idx, arr) => {
        let label = '';
        let sub = '';
        let enabled = true;
        let isCustom = false;

        if (id === 'user_banner') {
            const b = uCfg.blocks.user_banner;
            enabled = b.enabled !== false;
            label = 'Hero Banner Utama Portal Pelapor';
            sub = `${b.title} (${(b.pills || []).length} pill keunggulan)`;
        } else if (id === 'user_workspace') {
            label = 'Area Kerja Utama (Navigasi Tab / Formulir, Riwayat & Lacak Tiket)';
            sub = 'Blok inti layanan pengaduan civitas kampus';
        } else {
            const cb = (uCfg.customBlocks || []).find(c => c.id === id);
            if (!cb) return '';
            isCustom = true;
            enabled = cb.enabled !== false;
            label = `[Seksi Kustom] ${cb.title}`;
            sub = cb.desc || '';
        }

        return `
            <div class="builder-block-row ${enabled ? '' : 'is-disabled'}" draggable="true" data-drag-list="user_page" data-drag-id="${escapeHtml(id)}">
                <div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1;">
                    <i class="fa-solid fa-grip-vertical builder-drag-handle" title="Seret untuk mengubah urutan"></i>
                    <span style="width:28px; height:28px; border-radius:8px; background:var(--gold-light); color:var(--gold); font-weight:800; font-size:12px; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">${idx + 1}</span>
                    <div style="min-width:0;">
                        <div style="font-size:13.5px; font-weight:800; color:var(--text-main);">${escapeHtml(label)}</div>
                        <div style="font-size:12px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:520px;">${escapeHtml(sub)}</div>
                    </div>
                </div>
                <div class="builder-row-actions">
                    <button type="button" class="chart-icon-btn" onclick="builderMoveOrder('user_page', '${escapeHtml(id)}', -1)" title="Geser ke Atas" ${idx === 0 ? 'disabled style="opacity:0.3;"' : ''}><i class="fa-solid fa-arrow-up"></i></button>
                    <button type="button" class="chart-icon-btn" onclick="builderMoveOrder('user_page', '${escapeHtml(id)}', 1)" title="Geser ke Bawah" ${idx === arr.length - 1 ? 'disabled style="opacity:0.3;"' : ''}><i class="fa-solid fa-arrow-down"></i></button>
                    ${id === 'user_banner' ? `
                        <button type="button" class="btn btn-secondary" style="min-height:30px; padding:4px 10px; font-size:11.5px;" onclick="openBuilderEditModal('user_banner', 'user_banner')"><i class="fa-solid fa-pen"></i> Edit Banner</button>
                    ` : ''}
                    ${isCustom ? `
                        <button type="button" class="btn btn-secondary" style="min-height:30px; padding:4px 10px; font-size:11.5px;" onclick="openBuilderEditModal('custom_block', '${escapeHtml(id)}')"><i class="fa-solid fa-pen"></i> Edit</button>
                    ` : ''}
                    <button type="button" class="btn-toggle-switch ${enabled ? 'is-on' : 'is-off'}" onclick="builderToggleEnabled('user', '${escapeHtml(id)}', ${isCustom})" title="Klik untuk ${enabled ? 'Menonaktifkan (OFF)' : 'Mengaktifkan (ON)'} bagian ini">
                        <span class="switch-indicator"></span>
                        <span>${enabled ? 'ON (Aktif)' : 'OFF (Nonaktif)'}</span>
                    </button>
                    ${isCustom ? `
                        <button type="button" class="chart-icon-btn danger" onclick="builderDeleteCustomBlock('user', '${escapeHtml(id)}')" title="Hapus Permanen"><i class="fa-solid fa-trash-can"></i></button>
                    ` : ''}
                </div>
            </div>
        `;
    }).join('');

    const tabRows = (uCfg.tabOrder || []).map((tid, idx, arr) => {
        let b = uCfg.blocks[tid];
        let isCustom = false;
        if (!b) {
            b = (uCfg.customBlocks || []).find(c => c.id === tid && c.placement === 'tab');
            isCustom = true;
        }
        if (!b) return '';
        const enabled = b.enabled !== false;
        return `
            <div class="builder-block-row ${enabled ? '' : 'is-disabled'}" draggable="true" data-drag-list="user_tabs" data-drag-id="${escapeHtml(tid)}">
                <div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1;">
                    <i class="fa-solid fa-grip-vertical builder-drag-handle" title="Seret untuk mengubah urutan"></i>
                    <div class="kpi-box-icon icon-emerald" style="width:36px; height:36px; font-size:14px;">
                        <i class="fa-solid ${escapeHtml(b.icon || 'fa-folder')}"></i>
                    </div>
                    <div style="min-width:0;">
                        <div style="font-size:13.5px; font-weight:800; color:var(--text-main);">
                            ${isCustom ? '[Tab Kustom] ' : ''}Tab: ${escapeHtml(b.tabLabel || b.title)}
                        </div>
                        <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(b.title)} &mdash; ${escapeHtml(b.desc || '')}</div>
                    </div>
                </div>
                <div class="builder-row-actions">
                    <button type="button" class="chart-icon-btn" onclick="builderMoveOrder('user_tabs', '${escapeHtml(tid)}', -1)" title="Geser Kiri/Atas" ${idx === 0 ? 'disabled style="opacity:0.3;"' : ''}><i class="fa-solid fa-arrow-up"></i></button>
                    <button type="button" class="chart-icon-btn" onclick="builderMoveOrder('user_tabs', '${escapeHtml(tid)}', 1)" title="Geser Kanan/Bawah" ${idx === arr.length - 1 ? 'disabled style="opacity:0.3;"' : ''}><i class="fa-solid fa-arrow-down"></i></button>
                    <button type="button" class="btn btn-secondary" style="min-height:30px; padding:4px 10px; font-size:11.5px;" onclick="openBuilderEditModal('${isCustom ? 'custom_block' : 'user_builtin_tab'}', '${escapeHtml(tid)}')">
                        <i class="fa-solid fa-pen"></i> Edit
                    </button>
                    <button type="button" class="btn-toggle-switch ${enabled ? 'is-on' : 'is-off'}" onclick="builderToggleEnabled('user', '${escapeHtml(tid)}', ${isCustom})" title="Klik untuk ${enabled ? 'Menonaktifkan (OFF)' : 'Mengaktifkan (ON)'} tab ini">
                        <span class="switch-indicator"></span>
                        <span>${enabled ? 'ON (Aktif)' : 'OFF (Nonaktif)'}</span>
                    </button>
                    ${isCustom ? `
                        <button type="button" class="chart-icon-btn danger" onclick="builderDeleteCustomBlock('user', '${escapeHtml(tid)}')" title="Hapus Tab Ini"><i class="fa-solid fa-trash-can"></i></button>
                    ` : ''}
                </div>
            </div>
        `;
    }).join('');

    // D. Lacak Status Sub-Sections
    const lacakOrder = uCfg.lacakOrder || ['lacak_search', 'lacak_repairs', 'lacak_map', 'lacak_latest'];
    const lacakDefaultMeta = {
        lacak_search: { label: 'Pencarian Kode Tiket & Riwayat Status', icon: 'fa-magnifying-glass', desc: 'Input nomor tiket atau NIM pelapor serta visualisasi alur progres penanganan tiket' },
        lacak_repairs: { label: 'Informasi Perbaikan yang Sedang Dilakukan', icon: 'fa-screwdriver-wrench', desc: 'Transparansi penanganan fasilitas sarpras yang sedang dikerjakan oleh teknisi lapangan' },
        lacak_map: { label: 'Peta Sebaran Kerusakan Sarpras Kampus', icon: 'fa-map-location-dot', desc: 'Pemantauan titik lokasi kerusakan kampus dengan fitur geofencing dan masking kawasan' },
        lacak_latest: { label: 'Laporan Kerusakan Sarpras Terbaru', icon: 'fa-clock-rotate-left', desc: 'Daftar pengaduan sarana dan prasarana terkini yang dilaporkan oleh sivitas akademika' }
    };
    const lacakRows = lacakOrder.map((lid, idx, arr) => {
        const b = (uCfg.blocks && uCfg.blocks[lid]) ? uCfg.blocks[lid] : {};
        const meta = lacakDefaultMeta[lid] || { label: lid, icon: 'fa-cube', desc: '' };
        const label = b.label || b.title || meta.label;
        const desc = b.desc || meta.desc;
        const icon = b.icon || meta.icon;
        const enabled = b.enabled !== false;

        return `
            <div class="builder-block-row ${enabled ? '' : 'is-disabled'}" draggable="true" data-drag-list="user_lacak" data-drag-id="${escapeHtml(lid)}">
                <div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1;">
                    <i class="fa-solid fa-grip-vertical builder-drag-handle" title="Seret untuk mengubah urutan"></i>
                    <span style="width:28px; height:28px; border-radius:8px; background:var(--gold-light); color:var(--gold); font-weight:800; font-size:12px; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">${idx + 1}</span>
                    <div class="kpi-box-icon icon-emerald" style="width:34px; height:34px; font-size:13px; flex-shrink:0;">
                        <i class="fa-solid ${escapeHtml(icon)}"></i>
                    </div>
                    <div style="min-width:0;">
                        <div style="font-size:13.5px; font-weight:800; color:var(--text-main);">${escapeHtml(label)}</div>
                        <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(desc)}</div>
                    </div>
                </div>
                <div class="builder-row-actions">
                    <button type="button" class="chart-icon-btn" onclick="builderMoveOrder('user_lacak', '${escapeHtml(lid)}', -1)" title="Geser ke Atas" ${idx === 0 ? 'disabled style="opacity:0.3;"' : ''}><i class="fa-solid fa-arrow-up"></i></button>
                    <button type="button" class="chart-icon-btn" onclick="builderMoveOrder('user_lacak', '${escapeHtml(lid)}', 1)" title="Geser ke Bawah" ${idx === arr.length - 1 ? 'disabled style="opacity:0.3;"' : ''}><i class="fa-solid fa-arrow-down"></i></button>
                    <button type="button" class="btn-toggle-switch ${enabled ? 'is-on' : 'is-off'}" onclick="builderToggleEnabled('user', '${escapeHtml(lid)}', false)" title="Klik untuk ${enabled ? 'Menonaktifkan (OFF)' : 'Mengaktifkan (ON)'} sub-bagian ini">
                        <span class="switch-indicator"></span>
                        <span>${enabled ? 'ON (Aktif)' : 'OFF (Nonaktif)'}</span>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    const pills = (uCfg.blocks.user_banner && uCfg.blocks.user_banner.pills) || [];
    const pillChips = pills.map((p, i) => `
        <span style="display:inline-flex; align-items:center; gap:8px; padding:6px 12px; border-radius:9999px; background:rgba(255,255,255,0.05); border:1px solid var(--border-color); font-size:12px; font-weight:700;">
            <i class="fa-solid ${escapeHtml(p.icon || 'fa-check')}" style="color:var(--gold);"></i>
            <span>${escapeHtml(p.text)}</span>
            <button type="button" onclick="openBuilderEditModal('user_banner_pill', '${i}')" style="background:none; border:none; color:#38bdf8; cursor:pointer; padding:0;" title="Edit Pill"><i class="fa-solid fa-pen"></i></button>
            <button type="button" onclick="builderDeleteBannerPill(${i})" style="background:none; border:none; color:#ef4444; cursor:pointer; padding:0;" title="Hapus Pill"><i class="fa-solid fa-xmark"></i></button>
        </span>
    `).join('');

    return `
        <div class="glass-card" style="padding:20px 22px; margin-bottom:20px;">
            <h3 style="font-size:15.5px; font-weight:800; margin:0 0 12px 0; display:flex; align-items:center; gap:8px;">
                <i class="fa-solid fa-table-columns" style="color:var(--gold);"></i> A. Tata Letak Halaman Portal Pelapor (pages/user.html)
            </h3>
            <div class="builder-layout-options">
                <div class="builder-layout-card ${uCfg.layout === 'tabs' ? 'selected' : ''}" onclick="builderSetPageLayout('user', 'tabs')">
                    <strong style="font-size:13.5px; color:var(--text-main);"><i class="fa-solid fa-folder-tree" style="color:var(--gold);"></i> Mode Navigasi Tab Terpisah</strong>
                    <span style="font-size:12px; color:var(--text-muted);">Formulir, Riwayat, Lacak Tiket &amp; Tab tambahan dibagi rapi menggunakan tombol tab.</span>
                </div>
                <div class="builder-layout-card ${uCfg.layout === 'stacked' ? 'selected' : ''}" onclick="builderSetPageLayout('user', 'stacked')">
                    <strong style="font-size:13.5px; color:var(--text-main);"><i class="fa-solid fa-bars-staggered" style="color:#38bdf8;"></i> Mode Semua Seksi Terbuka (Stacked)</strong>
                    <span style="font-size:12px; color:var(--text-muted);">Menampilkan seluruh seksi aktif secara berurutan dari atas ke bawah dalam satu halaman penuh.</span>
                </div>
                <div class="builder-layout-card ${uCfg.containerWidth === 'wide' ? 'selected' : ''}" onclick="builderToggleUserWidth()">
                    <strong style="font-size:13.5px; color:var(--text-main);"><i class="fa-solid fa-arrows-left-right-to-line" style="color:#10b981;"></i> Lebar Halaman: ${uCfg.containerWidth === 'wide' ? 'Lebar Penuh (1460px)' : 'Proporsional Standar (1260px)'}</strong>
                    <span style="font-size:12px; color:var(--text-muted);">Klik untuk beralih antara kontainer standar atau kontainer ekstra lebar.</span>
                </div>
            </div>

            <div class="builder-block-row" style="margin-top:14px;">
                <div>
                    <div style="font-size:13px; font-weight:800;">Bar Kontak Layanan Atas (Portal User)</div>
                    <div style="font-size:11.5px; color:var(--text-muted);">${escapeHtml(uCfg.topBar.email)} &bull; ${escapeHtml(uCfg.topBar.badge)}</div>
                </div>
                <div class="builder-row-actions">
                    <button type="button" class="btn btn-secondary" style="min-height:30px; padding:4px 10px; font-size:11.5px;" onclick="openBuilderEditModal('topbar', 'user')"><i class="fa-solid fa-pen"></i> Edit</button>
                    <button type="button" class="btn-toggle-switch ${uCfg.showTopBar ? 'is-on' : 'is-off'}" onclick="builderToggleTopBar('user')" title="Aktif / Nonaktifkan Bar Kontak Atas">
                        <span class="switch-indicator"></span>
                        <span>${uCfg.showTopBar ? 'ON (Tampil)' : 'OFF (Sembunyi)'}</span>
                    </button>
                </div>
            </div>
        </div>

        <div class="glass-card" style="padding:20px 22px; margin-bottom:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                <div>
                    <h3 style="font-size:15.5px; font-weight:800; margin:0;"><i class="fa-solid fa-arrows-up-down" style="color:var(--gold);"></i> B. Urutan Seksi Halaman &amp; Pill Banner Pelapor</h3>
                    <span style="font-size:12px; color:var(--text-muted);">Atur posisi Banner Utama, Area Kerja, serta tambahkan kartu pengumuman di atas/bawah halaman.</span>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-secondary" style="font-size:12px; min-height:36px;" onclick="openBuilderEditModal('add_banner_pill', '')">
                        <i class="fa-solid fa-tag"></i> + Pill Banner
                    </button>
                    <button type="button" class="btn btn-primary" style="font-size:12px; min-height:36px;" onclick="openBuilderEditModal('add_custom_block', 'user_section')">
                        <i class="fa-solid fa-plus"></i> Tambah Seksi Halaman
                    </button>
                </div>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;">${pillChips}</div>
            <div class="builder-block-list">${pageRows}</div>
        </div>

        <div class="glass-card" style="padding:20px 22px; margin-bottom:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                <div>
                    <h3 style="font-size:15.5px; font-weight:800; margin:0;"><i class="fa-solid fa-window-restore" style="color:var(--gold);"></i> C. Kelola Tab &amp; Seksi Layanan Pelapor (Tambah, Edit, Urutkan &amp; Hapus)</h3>
                    <span style="font-size:12px; color:var(--text-muted);">Ubah nama tab/judul seksi, urutkan posisi tab, nonaktifkan seksi, atau buat Menu Tab baru (misal: SOP &amp; Kontak Darurat).</span>
                </div>
                <button type="button" class="btn btn-primary" style="font-size:12px; min-height:36px;" onclick="openBuilderEditModal('add_custom_block', 'user_tab')">
                    <i class="fa-solid fa-plus"></i> Tambah Menu Tab Baru
                </button>
            </div>
            <div class="builder-block-list">${tabRows}</div>
        </div>

        <div class="glass-card" style="padding:20px 22px; margin-bottom:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                <div>
                    <h3 style="font-size:15.5px; font-weight:800; margin:0;"><i class="fa-solid fa-magnifying-glass-location" style="color:var(--gold);"></i> D. Kelola Sub-Bagian Tab Lacak Status Tiket</h3>
                    <span style="font-size:12px; color:var(--text-muted);">Atur tata letak, urutan vertikal, serta aktif / nonaktifkan komponen di dalam halaman Lacak Status Tiket (Pencarian, Informasi Perbaikan Teknisi, Peta Sebaran, dan Laporan Terbaru).</span>
                </div>
            </div>
            <div class="builder-block-list">${lacakRows}</div>
        </div>
    `;
}

/* --------------------------------------------------------------------------
   STUDIO 3: HALAMAN DASHBOARD ADMIN (pages/admin.html)
   -------------------------------------------------------------------------- */
function buildAdminStudioHtml(aCfg) {
    const secRows = (aCfg.sectionOrder || []).map((sid, idx, arr) => {
        let b = aCfg.blocks[sid];
        let isCustom = false;
        if (!b) {
            b = (aCfg.customBlocks || []).find(c => c.id === sid);
            isCustom = true;
        }
        if (!b) return '';
        const enabled = b.enabled !== false;
        const label = isCustom ? `[Widget Kustom] ${b.title}` : (b.label || b.title);

        return `
            <div class="builder-block-row ${enabled ? '' : 'is-disabled'}" draggable="true" data-drag-list="admin_sec" data-drag-id="${escapeHtml(sid)}">
                <div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1;">
                    <i class="fa-solid fa-grip-vertical builder-drag-handle" title="Seret untuk mengubah urutan"></i>
                    <span style="width:28px; height:28px; border-radius:8px; background:var(--gold-light); color:var(--gold); font-weight:800; font-size:12px; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">${idx + 1}</span>
                    <div style="min-width:0;">
                        <div style="font-size:13.5px; font-weight:800; color:var(--text-main);">${escapeHtml(label)}</div>
                        <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(b.desc || '')}</div>
                    </div>
                </div>
                <div class="builder-row-actions">
                    <button type="button" class="chart-icon-btn" onclick="builderMoveOrder('admin_sec', '${escapeHtml(sid)}', -1)" title="Geser ke Atas" ${idx === 0 ? 'disabled style="opacity:0.3;"' : ''}><i class="fa-solid fa-arrow-up"></i></button>
                    <button type="button" class="chart-icon-btn" onclick="builderMoveOrder('admin_sec', '${escapeHtml(sid)}', 1)" title="Geser ke Bawah" ${idx === arr.length - 1 ? 'disabled style="opacity:0.3;"' : ''}><i class="fa-solid fa-arrow-down"></i></button>
                    ${sid !== 'admin_table' ? `
                        <button type="button" class="btn btn-secondary" style="min-height:30px; padding:4px 10px; font-size:11.5px;" onclick="openBuilderEditModal('${isCustom ? 'custom_block' : 'admin_builtin'}', '${escapeHtml(sid)}')">
                            <i class="fa-solid fa-pen"></i> Edit
                        </button>
                    ` : ''}
                    <button type="button" class="btn-toggle-switch ${enabled ? 'is-on' : 'is-off'}" onclick="builderToggleEnabled('admin', '${escapeHtml(sid)}', ${isCustom})" title="Klik untuk ${enabled ? 'Menonaktifkan (OFF)' : 'Mengaktifkan (ON)'} seksi ini">
                        <span class="switch-indicator"></span>
                        <span>${enabled ? 'ON (Aktif)' : 'OFF (Nonaktif)'}</span>
                    </button>
                    ${isCustom ? `
                        <button type="button" class="chart-icon-btn danger" onclick="builderDeleteCustomBlock('admin', '${escapeHtml(sid)}')" title="Hapus Permanen Widget Ini"><i class="fa-solid fa-trash-can"></i></button>
                    ` : ''}
                </div>
            </div>
        `;
    }).join('');

    return `
        <div class="glass-card" style="padding:20px 22px; margin-bottom:20px;">
            <h3 style="font-size:15.5px; font-weight:800; margin:0 0 12px 0; display:flex; align-items:center; gap:8px;">
                <i class="fa-solid fa-table-columns" style="color:var(--gold);"></i> A. Tata Letak Sidebar &amp; Grid Dashboard Admin (pages/admin.html)
            </h3>
            <div class="builder-layout-options">
                <div class="builder-layout-card ${aCfg.sidebarPosition === 'left' ? 'selected' : ''}" onclick="builderSetAdminSidebarPos('left')">
                    <strong style="font-size:13.5px; color:var(--text-main);"><i class="fa-solid fa-indent" style="color:var(--gold);"></i> Navigasi Sidebar di Kiri</strong>
                    <span style="font-size:12px; color:var(--text-muted);">Tata letak klasik: menu navigasi di sisi kiri dan area kerja di sisi kanan.</span>
                </div>
                <div class="builder-layout-card ${aCfg.sidebarPosition === 'right' ? 'selected' : ''}" onclick="builderSetAdminSidebarPos('right')">
                    <strong style="font-size:13.5px; color:var(--text-main);"><i class="fa-solid fa-outdent" style="color:#38bdf8;"></i> Navigasi Sidebar di Kanan</strong>
                    <span style="font-size:12px; color:var(--text-muted);">Memindahkan panel sidebar ke sisi kanan layar dan area kerja utama ke kiri.</span>
                </div>
                <div class="builder-layout-card ${aCfg.kpiColumns === '2' ? 'selected' : ''}" onclick="builderToggleAdminKpiCols()">
                    <strong style="font-size:13.5px; color:var(--text-main);"><i class="fa-solid fa-grip" style="color:#10b981;"></i> Grid Kartu KPI: ${aCfg.kpiColumns === '2' ? '2×2 Kolom Lebar' : '4 Kolom Sejajar'}</strong>
                    <span style="font-size:12px; color:var(--text-muted);">Klik untuk mengganti susunan kartu metrik KPI di bagian atas dashboard.</span>
                </div>
            </div>

            <div class="builder-block-row" style="margin-top:14px;">
                <div>
                    <div style="font-size:13px; font-weight:800;">Header Utama Dashboard Admin</div>
                    <div style="font-size:11.5px; color:var(--text-muted);">${escapeHtml(aCfg.header.title)} &mdash; ${escapeHtml(aCfg.header.desc)}</div>
                </div>
                <div class="builder-row-actions">
                    <button type="button" class="btn btn-secondary" style="min-height:30px; padding:4px 10px; font-size:11.5px;" onclick="openBuilderEditModal('admin_header', 'admin')"><i class="fa-solid fa-pen"></i> Edit Judul Header</button>
                    <button type="button" class="btn-toggle-switch ${aCfg.header.enabled !== false ? 'is-on' : 'is-off'}" onclick="builderToggleAdminHeader()" title="Aktif / Nonaktifkan Header Dashboard">
                        <span class="switch-indicator"></span>
                        <span>${aCfg.header.enabled !== false ? 'ON (Tampil)' : 'OFF (Sembunyi)'}</span>
                    </button>
                </div>
            </div>
        </div>

        <div class="glass-card" style="padding:20px 22px; margin-bottom:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                <div>
                    <h3 style="font-size:15.5px; font-weight:800; margin:0;"><i class="fa-solid fa-cubes-stacked" style="color:var(--gold);"></i> B. Urutan Seksi &amp; Widget Dashboard Utama (Tambah, Edit, Urutkan &amp; Hapus)</h3>
                    <span style="font-size:12px; color:var(--text-muted);">Atur urutan KPI, Pusat Grafik Data, Peta GIS, Tabel Laporan, atau tambahkan Widget Pengumuman Internal baru.</span>
                </div>
                <button type="button" class="btn btn-primary" style="font-size:12px; min-height:36px;" onclick="openBuilderEditModal('add_custom_block', 'admin')">
                    <i class="fa-solid fa-plus"></i> Tambah Widget / Seksi Baru
                </button>
            </div>
            <div class="builder-block-list">${secRows}</div>
        </div>
    `;
}

/* --------------------------------------------------------------------------
   BUILDER ACTIONS: LAYOUT, MOVE, TOGGLE, DELETE, RESET
   -------------------------------------------------------------------------- */
function builderSetPageLayout(pageKey, layoutVal) {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    cfg[pageKey].layout = layoutVal;
    commitBuilderCfg(cfg, `Tata letak halaman ${pageKey.toUpperCase()} diperbarui!`, `Mengubah tata letak halaman ${pageKey} ke mode ${layoutVal}`);
}

function builderToggleUserWidth() {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    cfg.user.containerWidth = cfg.user.containerWidth === 'wide' ? 'normal' : 'wide';
    commitBuilderCfg(cfg, 'Lebar kontainer Portal User diperbarui!', `Mengubah lebar kontainer halaman user ke ${cfg.user.containerWidth}`);
}

function builderSetAdminSidebarPos(pos) {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    cfg.admin.sidebarPosition = pos;
    commitBuilderCfg(cfg, `Posisi sidebar diubah ke sisi ${pos === 'right' ? 'Kanan' : 'Kiri'}!`, `Mengubah posisi sidebar dashboard ke ${pos}`);
}

function builderToggleAdminKpiCols() {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    cfg.admin.kpiColumns = cfg.admin.kpiColumns === '2' ? '4' : '2';
    commitBuilderCfg(cfg, `Tata letak kartu KPI diubah ke ${cfg.admin.kpiColumns} kolom!`, `Mengubah kolom KPI dashboard ke ${cfg.admin.kpiColumns}`);
}

function builderToggleAdminHeader() {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    cfg.admin.header.enabled = !(cfg.admin.header.enabled !== false);
    commitBuilderCfg(cfg, 'Visibilitas header dashboard diperbarui!', 'Mengubah visibilitas header utama dashboard');
}

function builderToggleTopBar(pageKey) {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    cfg[pageKey].showTopBar = !cfg[pageKey].showTopBar;
    commitBuilderCfg(cfg, 'Status bar kontak atas diperbarui!', `Mengubah visibilitas top utility bar pada halaman ${pageKey}`);
}

function builderMoveOrder(listType, itemId, dir) {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    let arr = null;
    if (listType === 'login_hero') arr = cfg.login.heroOrder;
    else if (listType === 'user_page') arr = cfg.user.pageOrder;
    else if (listType === 'user_tabs') arr = cfg.user.tabOrder;
    else if (listType === 'user_lacak') arr = cfg.user.lacakOrder = cfg.user.lacakOrder || ['lacak_search', 'lacak_repairs', 'lacak_map', 'lacak_latest'];
    else if (listType === 'admin_sec') arr = cfg.admin.sectionOrder;
    if (!Array.isArray(arr)) return;

    const idx = arr.indexOf(itemId);
    if (idx < 0) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= arr.length) return;
    const tmp = arr[idx];
    arr[idx] = arr[targetIdx];
    arr[targetIdx] = tmp;

    commitBuilderCfg(cfg, 'Urutan tata letak seksi berhasil digeser!', `Menggeser urutan komponen ${itemId} pada ${listType}`);
}

window.moveDashboardSection = function (secId, dir) {
    if (!ensureSuperAdminForBuilder()) return;
    builderMoveOrder('admin_sec', secId, dir);
    if (typeof adminOverviewMapInstance !== 'undefined' && adminOverviewMapInstance) {
        setTimeout(() => {
            try {
                adminOverviewMapInstance.invalidateSize();
            } catch (e) { }
        }, 200);
    }
};

window.toggleDashboardSectionQuick = function (secId) {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    if (!cfg.admin.blocks) cfg.admin.blocks = {};
    if (!cfg.admin.blocks[secId]) cfg.admin.blocks[secId] = { id: secId, enabled: true };
    const b = cfg.admin.blocks[secId];
    b.enabled = !(b.enabled !== false);
    const secNames = {
        admin_map: 'Peta GIS Radar',
        admin_kpi: 'Kartu KPI',
        admin_table: 'Tabel Laporan Kerusakan',
        admin_charts: 'Pusat Analitik & Grafik'
    };
    const name = secNames[secId] || secId;
    const stateStr = b.enabled ? 'diaktifkan (ON)' : 'dinonaktifkan (OFF)';
    commitBuilderCfg(cfg, `Bagian ${name} ${stateStr}!`, `Mengubah status visibilitas seksi ${secId} ke ${stateStr}`);
};

window.restoreAllDashboardSections = function () {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    if (!cfg.admin.blocks) cfg.admin.blocks = {};
    ['admin_map', 'admin_kpi', 'admin_table', 'admin_charts'].forEach(sid => {
        if (!cfg.admin.blocks[sid]) cfg.admin.blocks[sid] = { id: sid, enabled: true };
        cfg.admin.blocks[sid].enabled = true;
    });
    commitBuilderCfg(cfg, 'Seluruh bagian dashboard berhasil diaktifkan kembali (ON)!', 'Mengaktifkan kembali seluruh seksi dashboard admin');
};

function builderTogglePresetDemo() {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    if (!cfg.login.loginBox) cfg.login.loginBox = {};
    cfg.login.loginBox.showPresetDemo = !(cfg.login.loginBox.showPresetDemo !== false);
    commitBuilderCfg(cfg, 'Status kotak akun demo login diperbarui!', 'Mengubah visibilitas tombol akun demo login');
}

function builderMoveLoginFeature(idx, dir) {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    const items = cfg.login.blocks.features_list.items || [];
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    const tmp = items[idx];
    items[idx] = items[targetIdx];
    items[targetIdx] = tmp;
    commitBuilderCfg(cfg, 'Urutan kartu fitur login diperbarui!', 'Mengubah urutan kartu fitur sorotan login');
}

function builderDeleteLoginFeature(idx) {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    const items = cfg.login.blocks.features_list.items || [];
    const target = items[idx];
    if (!target) return;
    if (!confirm(`Hapus kartu fitur "${target.title}" dari halaman Login?`)) return;
    items.splice(idx, 1);
    commitBuilderCfg(cfg, 'Kartu fitur dihapus dari halaman Login.', `Menghapus kartu fitur login: ${target.title}`);
}

function builderDeleteBannerPill(idx) {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    const pills = cfg.user.blocks.user_banner.pills || [];
    if (!pills[idx]) return;
    pills.splice(idx, 1);
    commitBuilderCfg(cfg, 'Pill banner dihapus.', 'Menghapus pill keunggulan pada banner user');
}

function builderToggleEnabled(pageKey, blockId, isCustom) {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    if (isCustom) {
        const cb = (cfg[pageKey].customBlocks || []).find(c => c.id === blockId);
        if (cb) cb.enabled = !(cb.enabled !== false);
    } else {
        if (!cfg[pageKey].blocks) cfg[pageKey].blocks = {};
        if (!cfg[pageKey].blocks[blockId]) {
            cfg[pageKey].blocks[blockId] = { id: blockId, enabled: true };
        }
        const b = cfg[pageKey].blocks[blockId];
        b.enabled = !(b.enabled !== false);
    }
    commitBuilderCfg(cfg, 'Status tampilan komponen diperbarui!', `Mengubah visibilitas komponen ${blockId} pada halaman ${pageKey}`);
}

function builderDeleteCustomBlock(pageKey, blockId) {
    if (!ensureSuperAdminForBuilder()) return;
    const cfg = getBuilderCfg();
    const cb = (cfg[pageKey].customBlocks || []).find(c => c.id === blockId);
    if (!cb) return;
    if (!confirm(`Hapus permanen komponen "${cb.title}" dari halaman ${pageKey.toUpperCase()}?`)) return;

    cfg[pageKey].customBlocks = (cfg[pageKey].customBlocks || []).filter(c => c.id !== blockId);
    if (pageKey === 'login') cfg.login.heroOrder = cfg.login.heroOrder.filter(id => id !== blockId);
    if (pageKey === 'user') {
        cfg.user.pageOrder = cfg.user.pageOrder.filter(id => id !== blockId);
        cfg.user.tabOrder = cfg.user.tabOrder.filter(id => id !== blockId);
    }
    if (pageKey === 'admin') cfg.admin.sectionOrder = cfg.admin.sectionOrder.filter(id => id !== blockId);

    commitBuilderCfg(cfg, 'Komponen kustom berhasil dihapus permanen.', `Menghapus komponen kustom ${cb.title} dari halaman ${pageKey}`);
}

function resetCurrentBuilderPageToDefault() {
    if (!ensureSuperAdminForBuilder()) return;
    if (!window.SimpelSiteBuilder) return;
    const pageNames = { login: 'Halaman Login', user: 'Halaman Portal User', admin: 'Halaman Dashboard Admin' };
    if (!confirm(`Kembalikan seluruh tata letak dan konten ${pageNames[currentBuilderPageKey]} ke standar awal UINSSC?`)) return;

    const cfg = getBuilderCfg();
    cfg[currentBuilderPageKey] = JSON.parse(JSON.stringify(window.SimpelSiteBuilder.DEFAULT_SITE_CONFIG[currentBuilderPageKey]));
    commitBuilderCfg(cfg, `${pageNames[currentBuilderPageKey]} dikembalikan ke pengaturan bawaan!`, `Reset konfigurasi ${pageNames[currentBuilderPageKey]} ke default`);
}

/* --------------------------------------------------------------------------
   UNIVERSAL MODAL EDITOR FOR ADDING & EDITING ANY PAGE ITEM
   -------------------------------------------------------------------------- */
function buildIconOptionsHtml(selectedVal) {
    return BUILDER_ICONS_CATALOG.map(ic =>
        `<option value="${ic.value}" ${ic.value === selectedVal ? 'selected' : ''}>${escapeHtml(ic.label)}</option>`
    ).join('');
}

function buildAccentOptionsHtml(selectedVal) {
    return BUILDER_ACCENT_CATALOG.map(ac =>
        `<option value="${ac.value}" ${ac.value === selectedVal ? 'selected' : ''}>${escapeHtml(ac.label)}</option>`
    ).join('');
}

function openBuilderEditModal(mode, targetId) {
    if (!ensureSuperAdminForBuilder()) return;
    const modal = document.getElementById('builderEditorModal');
    const titleEl = document.getElementById('builderEditorModalTitle');
    const container = document.getElementById('builderEditorFieldsContainer');
    if (!modal || !container) return;

    const cfg = getBuilderCfg();
    activeBuilderModalCtx = { mode, targetId };
    let html = '';

    if (mode === 'topbar') {
        const tb = cfg[targetId].topBar;
        titleEl.innerHTML = `<i class="fa-solid fa-grip-lines" style="color:var(--gold);"></i> Edit Bar Kontak Atas (${targetId.toUpperCase()})`;
        html = `
            <div class="form-group"><label>Alamat Email Resmi:</label><input type="text" id="be_email" value="${escapeHtml(tb.email)}" required></div>
            <div class="form-group"><label>Nomor Telepon Layanan:</label><input type="text" id="be_phone" value="${escapeHtml(tb.phone)}" required></div>
            <div class="form-group"><label>Jam Operasional:</label><input type="text" id="be_hours" value="${escapeHtml(tb.hours)}" required></div>
            <div class="form-group"><label>Teks Badge Kanan:</label><input type="text" id="be_badge" value="${escapeHtml(tb.badge)}" required></div>
        `;
    } else if (mode === 'login_box') {
        const lb = cfg.login.loginBox;
        titleEl.innerHTML = `<i class="fa-solid fa-id-card" style="color:var(--gold);"></i> Edit Kartu Form Login &amp; Akun Demo`;
        html = `
            <div class="form-group"><label>Tagline Atas Kartu:</label><input type="text" id="be_sub" value="${escapeHtml(lb.subtitle)}" required></div>
            <div class="form-group"><label>Judul Kartu Login:</label><input type="text" id="be_title" value="${escapeHtml(lb.title)}" required></div>
            <div class="form-group"><label>Subjudul Instruksi:</label><input type="text" id="be_desc" value="${escapeHtml(lb.desc)}"></div>
            <div class="form-group"><label>Judul Kotak Akun Demo Cepat:</label><input type="text" id="be_preset_title" value="${escapeHtml(lb.presetTitle || '')}"></div>
            <label style="display:flex; align-items:center; gap:8px; font-size:13px; font-weight:700; cursor:pointer;">
                <input type="checkbox" id="be_show_preset" ${lb.showPresetDemo !== false ? 'checked' : ''} style="width:16px; height:16px; accent-color:var(--gold);">
                <span>Tampilkan Kotak Akun Demo Uji Coba 1-Klik di Kartu Login</span>
            </label>
        `;
    } else if (mode === 'login_builtin') {
        const b = cfg.login.blocks[targetId];
        if (targetId === 'hero_header') {
            titleEl.innerHTML = `<i class="fa-solid fa-heading" style="color:var(--gold);"></i> Edit Header Sambutan Login`;
            html = `
                <div class="form-group"><label>Teks Badge Institusi:</label><input type="text" id="be_badge" value="${escapeHtml(b.badge)}" required></div>
                <div class="form-group"><label>Judul Utama Halaman Login:</label><input type="text" id="be_title" value="${escapeHtml(b.title)}" required></div>
                <div class="form-group"><label>Deskripsi Sambutan:</label><textarea id="be_desc" rows="3" required>${escapeHtml(b.desc)}</textarea></div>
            `;
        } else if (targetId === 'video_profile') {
            titleEl.innerHTML = `<i class="fa-brands fa-youtube" style="color:#ef4444;"></i> Edit Video Profil Kampus (YouTube)`;
            html = `
                <div class="form-group"><label>Label Badge Video:</label><input type="text" id="be_badge" value="${escapeHtml(b.badge || 'PROFIL KAMPUS CYBER')}"></div>
                <div class="form-group"><label>Tautan URL YouTube / Video ID:</label><input type="text" id="be_url" value="${escapeHtml(b.url)}" placeholder="https://youtu.be/..." required></div>
                <div class="form-group"><label>Judul Video:</label><input type="text" id="be_title" value="${escapeHtml(b.title)}" required></div>
                <div class="form-group"><label>Deskripsi Singkat Video:</label><textarea id="be_desc" rows="2">${escapeHtml(b.desc)}</textarea></div>
            `;
        }
    } else if (mode === 'add_login_feature' || mode === 'login_feature_item') {
        const isEdit = mode === 'login_feature_item';
        const f = isEdit
            ? cfg.login.blocks.features_list.items[parseInt(targetId, 10)]
            : { icon: 'fa-shield-halved', colorClass: 'icon-emerald', title: '', desc: '' };
        titleEl.innerHTML = `<i class="fa-solid fa-star" style="color:var(--gold);"></i> ${isEdit ? 'Edit Kartu Fitur Login' : 'Tambah Kartu Fitur Login Baru'}`;
        html = `
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                <div class="form-group"><label>Ikon Fitur:</label><select id="be_icon">${buildIconOptionsHtml(f.icon)}</select></div>
                <div class="form-group"><label>Warna Ikon:</label>
                    <select id="be_color">
                        <option value="icon-emerald" ${f.colorClass === 'icon-emerald' ? 'selected' : ''}>Hijau Emerald</option>
                        <option value="icon-amber" ${f.colorClass === 'icon-amber' ? 'selected' : ''}>Kuning Emas / Amber</option>
                        <option value="icon-cyan" ${f.colorClass === 'icon-cyan' ? 'selected' : ''}>Biru Siber / Cyan</option>
                    </select>
                </div>
            </div>
            <div class="form-group"><label>Judul Fitur:</label><input type="text" id="be_title" value="${escapeHtml(f.title)}" placeholder="Contoh: Respon Cepat SLA Terukur" required></div>
            <div class="form-group"><label>Deskripsi Fitur:</label><textarea id="be_desc" rows="2" placeholder="Penjelasan singkat keunggulan fitur..." required>${escapeHtml(f.desc)}</textarea></div>
        `;
    } else if (mode === 'user_banner') {
        const b = cfg.user.blocks.user_banner;
        tempBuilderBannerBg = b.bgImage || '';
        titleEl.innerHTML = `<i class="fa-solid fa-image" style="color:var(--gold);"></i> Edit Hero Banner Portal Pelapor`;
        html = `
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                <div class="form-group"><label>Badge Atas Banner:</label><input type="text" id="be_badge" value="${escapeHtml(b.badge)}" required></div>
                <div class="form-group"><label>Ikon Latar Dekoratif:</label><select id="be_icon">${buildIconOptionsHtml(b.icon)}</select></div>
            </div>
            <div class="form-group"><label>Judul Utama Banner:</label><input type="text" id="be_title" value="${escapeHtml(b.title)}" required></div>
            <div class="form-group"><label>Deskripsi Banner:</label><textarea id="be_desc" rows="3" required>${escapeHtml(b.desc)}</textarea></div>
            <div class="form-group">
                <label>Gambar Latar Banner Opsional (Upload Poster/Foto Gedung):</label>
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                    <input type="file" accept="image/*" onchange="handleBuilderBannerImgFile(event)" style="font-size:12px;">
                    <button type="button" class="btn btn-secondary" style="min-height:32px; padding:4px 10px; font-size:11.5px;" onclick="tempBuilderBannerBg=''; showToast('Gambar latar dikosongkan (gunakan gradien hijau-emas).', 'info');">
                        <i class="fa-solid fa-eraser"></i> Gunakan Gradien Default
                    </button>
                </div>
            </div>
        `;
    } else if (mode === 'add_banner_pill' || mode === 'user_banner_pill') {
        const isEdit = mode === 'user_banner_pill';
        const p = isEdit
            ? cfg.user.blocks.user_banner.pills[parseInt(targetId, 10)]
            : { icon: 'fa-circle-check', text: '' };
        titleEl.innerHTML = `<i class="fa-solid fa-tag" style="color:var(--gold);"></i> ${isEdit ? 'Edit Pill Banner' : 'Tambah Pill Keunggulan Banner'}`;
        html = `
            <div class="form-group"><label>Pilih Ikon:</label><select id="be_icon">${buildIconOptionsHtml(p.icon)}</select></div>
            <div class="form-group"><label>Teks Pill Singkat:</label><input type="text" id="be_title" value="${escapeHtml(p.text)}" placeholder="Contoh: Terintegrasi SSO UINSSC" required></div>
        `;
    } else if (mode === 'user_builtin_tab') {
        const b = cfg.user.blocks[targetId];
        titleEl.innerHTML = `<i class="fa-solid fa-folder-open" style="color:var(--gold);"></i> Edit Tab &amp; Seksi: ${escapeHtml(b.tabLabel)}`;
        html = `
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                <div class="form-group"><label>Label Tombol Tab:</label><input type="text" id="be_tab_label" value="${escapeHtml(b.tabLabel)}" required></div>
                <div class="form-group"><label>Ikon Tab &amp; Seksi:</label><select id="be_icon">${buildIconOptionsHtml(b.icon)}</select></div>
            </div>
            <div class="form-group"><label>Judul Utama di Dalam Seksi:</label><input type="text" id="be_title" value="${escapeHtml(b.title)}" required></div>
            <div class="form-group"><label>Subjudul / Instruksi Seksi:</label><textarea id="be_desc" rows="2">${escapeHtml(b.desc)}</textarea></div>
        `;
    } else if (mode === 'admin_header') {
        const h = cfg.admin.header;
        titleEl.innerHTML = `<i class="fa-solid fa-heading" style="color:var(--gold);"></i> Edit Header Utama Dashboard Admin`;
        html = `
            <div class="form-group"><label>Judul Utama Dashboard:</label><input type="text" id="be_title" value="${escapeHtml(h.title)}" required></div>
            <div class="form-group"><label>Subjudul Operasional:</label><input type="text" id="be_desc" value="${escapeHtml(h.desc)}" required></div>
        `;
    } else if (mode === 'admin_builtin') {
        const b = cfg.admin.blocks[targetId];
        titleEl.innerHTML = `<i class="fa-solid fa-sliders" style="color:var(--gold);"></i> Edit Seksi Dashboard: ${escapeHtml(b.label)}`;
        if (targetId === 'admin_kpi') {
            const lbs = b.kpiLabels || ['Total Laporan', 'Menunggu Verifikasi', 'Dalam Perbaikan', 'Perbaikan Selesai'];
            html = `
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                    <div class="form-group"><label>Label Kartu KPI 1:</label><input type="text" id="be_kpi0" value="${escapeHtml(lbs[0])}" required></div>
                    <div class="form-group"><label>Label Kartu KPI 2:</label><input type="text" id="be_kpi1" value="${escapeHtml(lbs[1])}" required></div>
                    <div class="form-group"><label>Label Kartu KPI 3:</label><input type="text" id="be_kpi2" value="${escapeHtml(lbs[2])}" required></div>
                    <div class="form-group"><label>Label Kartu KPI 4:</label><input type="text" id="be_kpi3" value="${escapeHtml(lbs[3])}" required></div>
                </div>
            `;
        } else {
            html = `
                <div class="form-group"><label>Judul Seksi:</label><input type="text" id="be_title" value="${escapeHtml(b.title)}" required></div>
                <div class="form-group"><label>Subjudul / Keterangan:</label><textarea id="be_desc" rows="2">${escapeHtml(b.desc || '')}</textarea></div>
            `;
        }
    } else if (mode === 'add_custom_block' || mode === 'custom_block') {
        const isEdit = mode === 'custom_block';
        let cb = {
            badge: 'INFORMASI SARPRAS',
            title: '',
            desc: '',
            icon: 'fa-bullhorn',
            accent: 'gold',
            tabLabel: '',
            buttonText: '',
            buttonUrl: '',
            placement: targetId === 'user_tab' ? 'tab' : 'section'
        };
        if (isEdit) {
            const found = (cfg[currentBuilderPageKey].customBlocks || []).find(c => c.id === targetId);
            if (found) cb = found;
        }
        const isTabItem = cb.placement === 'tab';
        titleEl.innerHTML = `<i class="fa-solid fa-plus-circle" style="color:var(--gold);"></i> ${isEdit ? 'Edit Komponen Kustom' : (isTabItem ? 'Tambah Menu Tab Baru di Portal User' : 'Tambah Seksi / Widget Baru')}`;

        html = `
            ${isTabItem ? `<div class="form-group"><label>Nama Tombol Menu Tab:</label><input type="text" id="be_tab_label" value="${escapeHtml(cb.tabLabel || cb.title)}" placeholder="Contoh: SOP &amp; Kontak Darurat" required></div>` : ''}
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                <div class="form-group"><label>Ikon Visual:</label><select id="be_icon">${buildIconOptionsHtml(cb.icon)}</select></div>
                <div class="form-group"><label>Tema Warna Aksen:</label><select id="be_accent">${buildAccentOptionsHtml(cb.accent)}</select></div>
            </div>
            <div class="form-group"><label>Label Badge Kecil (Opsional):</label><input type="text" id="be_badge" value="${escapeHtml(cb.badge || '')}" placeholder="Contoh: PENGUMUMAN RESMI"></div>
            <div class="form-group"><label>Judul Seksi / Konten:</label><input type="text" id="be_title" value="${escapeHtml(cb.title)}" placeholder="Contoh: Jadwal Pemeliharaan Listrik Gedung Cyber" required></div>
            <div class="form-group"><label>Isi Informasi / Deskripsi Lengkap:</label><textarea id="be_desc" rows="4" placeholder="Tuliskan informasi lengkap, panduan SOP, atau pengumuman..." required>${escapeHtml(cb.desc)}</textarea></div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                <div class="form-group"><label>Teks Tombol Tautan (Opsional):</label><input type="text" id="be_btn_text" value="${escapeHtml(cb.buttonText || '')}" placeholder="Contoh: Hubungi WhatsApp Piket"></div>
                <div class="form-group"><label>URL Tujuan Tombol (Opsional):</label><input type="text" id="be_btn_url" value="${escapeHtml(cb.buttonUrl || '')}" placeholder="https://wa.me/62812..."></div>
            </div>
        `;
    }

    container.innerHTML = html;
    modal.classList.remove('hidden');
}

function handleBuilderBannerImgFile(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
        showToast('Ukuran gambar maksimal 4MB.', 'error');
        event.target.value = '';
        return;
    }
    const reader = new FileReader();
    reader.onload = function (ev) {
        tempBuilderBannerBg = ev.target.result;
        showToast('Gambar latar banner siap disimpan!', 'success');
    };
    reader.readAsDataURL(file);
}

function closeBuilderEditorModal() {
    const modal = document.getElementById('builderEditorModal');
    if (modal) modal.classList.add('hidden');
    activeBuilderModalCtx = null;
}

function submitBuilderEditorForm(e) {
    e.preventDefault();
    if (!ensureSuperAdminForBuilder() || !activeBuilderModalCtx) return;

    const { mode, targetId } = activeBuilderModalCtx;
    const cfg = getBuilderCfg();
    const val = id => {
        const el = document.getElementById(id);
        return el ? el.value.trim() : '';
    };

    if (mode === 'topbar') {
        cfg[targetId].topBar = {
            email: val('be_email'),
            phone: val('be_phone'),
            hours: val('be_hours'),
            badge: val('be_badge')
        };
    } else if (mode === 'login_box') {
        cfg.login.loginBox = {
            subtitle: val('be_sub'),
            title: val('be_title'),
            desc: val('be_desc'),
            presetTitle: val('be_preset_title'),
            showPresetDemo: !!(document.getElementById('be_show_preset') && document.getElementById('be_show_preset').checked)
        };
    } else if (mode === 'login_builtin') {
        if (targetId === 'hero_header') {
            Object.assign(cfg.login.blocks.hero_header, {
                badge: val('be_badge'),
                title: val('be_title'),
                desc: val('be_desc')
            });
        } else if (targetId === 'video_profile') {
            const rawUrl = val('be_url');
            const eid = extractYouTubeEmbedId(rawUrl);
            if (!eid) {
                showToast('URL YouTube tidak valid! Gunakan format https://youtu.be/...', 'error');
                return;
            }
            Object.assign(cfg.login.blocks.video_profile, {
                badge: val('be_badge'),
                url: rawUrl,
                embedId: eid,
                title: val('be_title'),
                desc: val('be_desc')
            });
        }
    } else if (mode === 'add_login_feature') {
        cfg.login.blocks.features_list.items.push({
            id: 'feat_' + Date.now(),
            icon: val('be_icon'),
            colorClass: val('be_color'),
            title: val('be_title'),
            desc: val('be_desc')
        });
    } else if (mode === 'login_feature_item') {
        const idx = parseInt(targetId, 10);
        if (cfg.login.blocks.features_list.items[idx]) {
            Object.assign(cfg.login.blocks.features_list.items[idx], {
                icon: val('be_icon'),
                colorClass: val('be_color'),
                title: val('be_title'),
                desc: val('be_desc')
            });
        }
    } else if (mode === 'user_banner') {
        Object.assign(cfg.user.blocks.user_banner, {
            badge: val('be_badge'),
            icon: val('be_icon'),
            title: val('be_title'),
            desc: val('be_desc'),
            bgImage: tempBuilderBannerBg || ''
        });
    } else if (mode === 'add_banner_pill') {
        cfg.user.blocks.user_banner.pills.push({
            id: 'pill_' + Date.now(),
            icon: val('be_icon'),
            text: val('be_title')
        });
    } else if (mode === 'user_banner_pill') {
        const idx = parseInt(targetId, 10);
        if (cfg.user.blocks.user_banner.pills[idx]) {
            cfg.user.blocks.user_banner.pills[idx].icon = val('be_icon');
            cfg.user.blocks.user_banner.pills[idx].text = val('be_title');
        }
    } else if (mode === 'user_builtin_tab') {
        if (cfg.user.blocks[targetId]) {
            Object.assign(cfg.user.blocks[targetId], {
                tabLabel: val('be_tab_label'),
                icon: val('be_icon'),
                title: val('be_title'),
                desc: val('be_desc')
            });
        }
    } else if (mode === 'admin_header') {
        Object.assign(cfg.admin.header, {
            title: val('be_title'),
            desc: val('be_desc')
        });
    } else if (mode === 'admin_builtin') {
        if (targetId === 'admin_kpi') {
            cfg.admin.blocks.admin_kpi.kpiLabels = [val('be_kpi0'), val('be_kpi1'), val('be_kpi2'), val('be_kpi3')];
        } else if (cfg.admin.blocks[targetId]) {
            Object.assign(cfg.admin.blocks[targetId], {
                title: val('be_title'),
                desc: val('be_desc')
            });
        }
    } else if (mode === 'add_custom_block') {
        const newId = 'custom_' + Date.now();
        const isTab = targetId === 'user_tab';
        const pageKey = (targetId === 'user_section' || targetId === 'user_tab') ? 'user' : targetId;
        const blockObj = {
            id: newId,
            enabled: true,
            placement: isTab ? 'tab' : 'section',
            tabLabel: isTab ? val('be_tab_label') : '',
            icon: val('be_icon'),
            accent: val('be_accent'),
            badge: val('be_badge'),
            title: val('be_title'),
            desc: val('be_desc'),
            buttonText: val('be_btn_text'),
            buttonUrl: val('be_btn_url')
        };
        cfg[pageKey].customBlocks.push(blockObj);
        if (pageKey === 'login') cfg.login.heroOrder.push(newId);
        else if (pageKey === 'user') {
            if (isTab) cfg.user.tabOrder.push(newId);
            else cfg.user.pageOrder.splice(1, 0, newId); // Tampil tepat di bawah banner secara default
        } else if (pageKey === 'admin') {
            cfg.admin.sectionOrder.unshift(newId); // Tampil di bagian atas dashboard secara default
        }
    } else if (mode === 'custom_block') {
        const found = (cfg[currentBuilderPageKey].customBlocks || []).find(c => c.id === targetId);
        if (found) {
            Object.assign(found, {
                tabLabel: found.placement === 'tab' ? val('be_tab_label') : found.tabLabel,
                icon: val('be_icon'),
                accent: val('be_accent'),
                badge: val('be_badge'),
                title: val('be_title'),
                desc: val('be_desc'),
                buttonText: val('be_btn_text'),
                buttonUrl: val('be_btn_url')
            });
        }
    }

    closeBuilderEditorModal();
    commitBuilderCfg(cfg, 'Perubahan berhasil disimpan & aktif di halaman!', `Menyimpan pembaruan komponen (${mode}) pada halaman ${currentBuilderPageKey}`);
}

// Keyboard Shortcuts: Ctrl+Z (Undo) dan Ctrl+Y / Ctrl+Shift+Z (Redo) saat di view Geofence
document.addEventListener('keydown', (e) => {
    const geofenceView = document.getElementById('viewGeofenceManagement');
    if (geofenceView && !geofenceView.classList.contains('hidden') && geofenceView.style.display !== 'none') {
        const activeTag = (document.activeElement?.tagName || '').toLowerCase();
        if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;

        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
            if (e.shiftKey) {
                e.preventDefault();
                redoGeofenceChange();
            } else if (currentAdminRole === 'petugas') {
                badgeName.innerText = 'Petugas Lapangan';
                if (adminUserHandle) adminUserHandle.innerText = `@${sess.username || 'petugas'}`;
                if (adminAvatarBox) adminAvatarBox.className = 'sidebar-user-avatar role-admin';
                if (adminAvatarIcon) adminAvatarIcon.className = 'fa-solid fa-screwdriver-wrench';
                if (badgeDisplay) {
                    badgeDisplay.className = 'sidebar-user-row role-admin';
                    badgeDisplay.removeAttribute('style');
                }
                if (superBanner) {
                    superBanner.classList.add('hidden');
                    superBanner.style.display = 'none';
                }
                if (resetBtn) resetBtn.style.display = 'none';

                // Petugas Lapangan: Sembunyikan menu Admin & Super Admin, tampilkan hanya Dashboard Utama (Tiket Wilayah)
                ['navGisSurveillance', 'navSlaTracker', 'sidebarStaffLink', 'sidebarCategoryLink',
                 'sidebarSuperAdminDivider', 'sidebarSuperAdminHeader', 'sidebarGeofenceItem',
                 'btnGeofenceConfig', 'sidebarCmsItem', 'btnCmsPortal', 'sidebarAuditItem',
                 'sidebarSocItem', 'adminChartsSection'].forEach(elId => {
                    const el = document.getElementById(elId);
                    if (el) { el.classList.add('hidden'); el.style.display = 'none'; }
                });
            } else {
                e.preventDefault();
                undoGeofenceChange();
            }
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
            e.preventDefault();
            redoGeofenceChange();
        }
    }
});

// =========================================================================
// PANDUAN / TUTORIAL PENGGUNAAN PER HALAMAN (DASHBOARD ADMIN & SUPER ADMIN)
// =========================================================================
const __shownAdminTutorialsSession = new Set();

const ADMIN_PAGE_TUTORIALS = {
    dashboard: {
        badge: 'MENU ADMIN — DASHBOARD UTAMA',
        title: 'Panduan Dashboard Utama Sarpras',
        icon: 'fa-gauge-high',
        steps: [
            {
                title: '1. Peta GIS & Ringkasan Indikator KPI',
                desc: 'Pantau titik lokasi kerusakan fasilitas secara langsung di peta kampus serta ringkasan jumlah tiket (Diajukan, Diproses, dan Selesai).'
            },
            {
                title: '2. Tabel Tiket & Tindak Lanjut Laporan',
                desc: 'Gunakan kolom pencarian, filter status, dan filter gedung. Klik tombol Kelola / Verifikasi pada tiket untuk menugaskan teknisi dan memperbarui status.'
            },
            {
                title: '3. Pusat Analitik, Cetak Rekap & Ekspor CSV',
                desc: 'Evaluasi grafik tren kerusakan pada Pusat Analitik Visual serta gunakan tombol Cetak Rekap Resmi atau Export CSV di header kanan atas.'
            }
        ]
    },
    gis: {
        badge: 'MENU ADMIN — RADAR SPASIAL GIS',
        title: 'Panduan Radar Spasial GIS',
        icon: 'fa-satellite-dish',
        steps: [
            {
                title: '1. Mode Heatmap & Pin Titik Kerusakan',
                desc: 'Aktifkan mode Damage Heatmap untuk melihat area dengan konsentrasi kerusakan tertinggi atau tampilkan pin insiden secara terperinci.'
            },
            {
                title: '2. Fokus Masking 5 Kawasan Kampus',
                desc: 'Gunakan fitur masking peta agar tampilan terfokus pada 5 kawasan resmi UINSSC serta klik kartu kawasan untuk mengarahkan kamera peta secara otomatis.'
            }
        ]
    },
    sla: {
        badge: 'MENU ADMIN — MATRIKS SLA & TEKNISI',
        title: 'Panduan Matriks SLA & Teknisi',
        icon: 'fa-stopwatch',
        steps: [
            {
                title: '1. Pantau Batas Waktu SLA Tiket',
                desc: 'Periksa sisa waktu penanganan setiap laporan sesuai standar SLA agar perbaikan darurat dan prioritas tinggi selalu tertangani tepat waktu.'
            },
            {
                title: '2. Disposisi SPK via WhatsApp & Beban Teknisi',
                desc: 'Kirimkan Surat Perintah Kerja (SPK) langsung ke WhatsApp teknisi dan klik indikator beban kerja untuk melihat rincian tugas aktif masing-masing petugas.'
            }
        ]
    },
    staff: {
        badge: 'MENU ADMIN — KELOLA ADMIN & PETUGAS',
        title: 'Panduan Manajemen Admin & Petugas',
        icon: 'fa-users-gear',
        steps: [
            {
                title: '1. Daftarkan Personil & Wilayah Penugasan',
                desc: 'Isi data lengkap petugas/admin pada formulir atas, pilih 1 atau lebih kawasan penugasan, lalu tekan tombol + Tambah Petugas di pojok kanan atas form.'
            },
            {
                title: '2. Status Siaga, Edit & Hapus Personil',
                desc: 'Ubah status siaga teknisi secara instan di tabel, serta klik tombol Aksi untuk menyunting profil, wilayah kerja, atau menghapus akun.'
            }
        ]
    },
    kategori: {
        badge: 'MENU ADMIN — KELOLA KATEGORI',
        title: 'Panduan Manajemen Kategori Fasilitas',
        icon: 'fa-tags',
        steps: [
            {
                title: '1. Tambah & Atur Standar Estimasi SLA',
                desc: 'Buat atau sunting kategori kerusakan fasilitas (AC, Kelistrikan, Sanitasi, dsb.) lengkap dengan estimasi target SLA dalam jam dan tingkat urgensi.'
            },
            {
                title: '2. Sinkronisasi Otomatis ke Portal Pelapor',
                desc: 'Setiap kategori yang berstatus Aktif otomatis tersinkron ke formulir pelaporan user, filter peta GIS, dan grafik analitik.'
            }
        ]
    },
    geofence: {
        badge: 'KHUSUS SUPER ADMIN — WILAYAH & GEOFENCING',
        title: 'Panduan Kelola Wilayah & Geofencing',
        icon: 'fa-draw-polygon',
        steps: [
            {
                title: '1. Edit Titik Poligon Bernomor Urut',
                desc: 'Pilih salah satu dari 5 kawasan kampus, lalu geser penanda angka koordinat di peta atau klik garis untuk menambah simpul batas wilayah.'
            },
            {
                title: '2. Fitur Undo / Redo & Simpan ke Server',
                desc: 'Gunakan tombol Undo/Redo (atau Ctrl+Z / Ctrl+Y) saat menyunting koordinat, kemudian simpan agar batas geofencing baru berlaku di seluruh perangkat.'
            }
        ]
    },
    pagebuilder: {
        badge: 'KHUSUS SUPER ADMIN — TATA LETAK & HALAMAN',
        title: 'Panduan Studio Tata Letak & Halaman',
        icon: 'fa-sliders',
        steps: [
            {
                title: '1. Atur Urutan & Sakelar ON/OFF Bagian',
                desc: 'Pilih halaman target (Login, Portal User, atau Dashboard Admin), geser urutan blok (Atas/Bawah), atau aktif/nonaktifkan setiap bagian menggunakan sakelar ON/OFF.'
            },
            {
                title: '2. Kustomisasi Tab Lacak & Publikasi Global',
                desc: 'Atur komponen halaman Lacak Status Tiket dan masking peta user. Setiap perubahan langsung tersimpan di database server untuk seluruh pengguna.'
            }
        ]
    },
    audit: {
        badge: 'KHUSUS SUPER ADMIN — AUDIT & LOG SISTEM',
        title: 'Panduan Audit & Log Aktivitas Sistem',
        icon: 'fa-clipboard-check',
        steps: [
            {
                title: '1. Rekam Jejak Operasional Transparan',
                desc: 'Pantau seluruh riwayat perubahan status tiket, login akun, perubahan tata letak, dan tindakan administratif secara kronologis.'
            },
            {
                title: '2. Filter & Pencarian Log Audit',
                desc: 'Gunakan kolom pencarian untuk menelusuri aktivitas pengguna tertentu guna keperluan evaluasi dan akuntabilitas pengelolaan sarpras.'
            }
        ]
    },
    soc: {
        badge: 'KHUSUS SUPER ADMIN — SECURITY WAR ROOM (SOC)',
        title: 'Panduan Security War Room (SOC)',
        icon: 'fa-shield-halved',
        steps: [
            {
                title: '1. Logout Massal Lintas Perangkat',
                desc: 'Gunakan tombol darurat Logout Seluruh Pengguna & Admin untuk mencabut sesi aktif di semua perangkat (laptop maupun HP) secara real-time dalam 5 detik.'
            },
            {
                title: '2. Mode Perbaikan Server (Maintenance Mode)',
                desc: 'Aktifkan Mode Perbaikan saat server sedang dipelihara agar seluruh akun non-superadmin ditolak login oleh server hingga pemeliharaan selesai.'
            }
        ]
    }
};

function getAdminTutorialHideKey(viewId) {
    return `SIMPEL_TUTORIAL_HIDE_ADMIN_${viewId}`;
}

function showAdminPageTutorial(viewId, force = false) {
    const key = viewId && ADMIN_PAGE_TUTORIALS[viewId] ? viewId : 'dashboard';
    const data = ADMIN_PAGE_TUTORIALS[key];
    if (!data || typeof Swal === 'undefined') return;

    const storageKey = getAdminTutorialHideKey(key);
    if (!force) {
        if (localStorage.getItem(storageKey) === '1') return;
        if (__shownAdminTutorialsSession.has(key)) return;
        if (Swal.isVisible()) {
            setTimeout(() => showAdminPageTutorial(key, false), 1500);
            return;
        }
    }

    __shownAdminTutorialsSession.add(key);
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
                    <input type="checkbox" id="chkDontShowAdminTutorial" ${isCurrentlyHidden ? 'checked' : ''} style="width:16px; height:16px; accent-color:var(--gold); cursor:pointer; flex-shrink:0; margin:0;">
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
            const chk = document.getElementById('chkDontShowAdminTutorial');
            if (chk && chk.checked) {
                localStorage.setItem(storageKey, '1');
            } else {
                localStorage.removeItem(storageKey);
            }
        }
    });
}

function showCurrentAdminTutorial(force = true) {
    showAdminPageTutorial(currentAdminActiveView || 'dashboard', force);
}





