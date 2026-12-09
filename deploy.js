/**
 * SIMPEL UINSSC - AUTO DEPLOY CLIENT SCRIPT
 * 
 * Skrip satu-perintah untuk mengemas dan mengunggah seluruh pembaruan sistem
 * langsung ke server aaPanel secara otomatis dan aman.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function loadDeploySecret() {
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

    const envFilePath = path.resolve(__dirname, '.env');
    if (fs.existsSync(envFilePath)) {
        const envContent = fs.readFileSync(envFilePath, 'utf8');
        const match = envContent.match(/^(?:DEPLOY_SECRET_TOKEN|DEPLOY_TOKEN)\s*=\s*(.+)$/m);
        if (match && match[1]) {
            return match[1].trim().replace(/^['"]|['"]$/g, '');
        }
    }

    return '';
}

// Konfigurasi Target Server & Kunci Otentikasi
const CONFIG = {
    SERVER_URL: 'http://simpel.103.140.22.112.nip.io/api/deploy_runner.php',
    SECRET_TOKEN: loadDeploySecret(),
    ZIP_NAME: 'simpel_uinssc_deploy.zip',
    DEPLOY_ITEMS: [
        '.htaccess',
        'pages',
        'css',
        'js',
        'api',
        'config',
        'assets',
        'uploads',
        'index.html',
        'schema.sql',
        'sw.js',
        'manifest.json',
        'api.php'
    ]
};

async function runDeploy() {
    if (!CONFIG.SECRET_TOKEN) {
        console.error('ERROR: Token deployment tidak ditemukan.');
        console.error('Set environment variable DEPLOY_SECRET_TOKEN atau isi config/deploy_secret.php.');
        process.exit(1);
    }
    console.log('====================================================');
    console.log('  SIMPEL UINSSC - AUTO DEPLOYMENT KE SERVER PRODUKSI');
    console.log('====================================================');
    console.log(`Target Server: ${CONFIG.SERVER_URL}`);
    console.log(`Waktu Mulai  : ${new Date().toLocaleString('id-ID')}\n`);

    // Langkah 1: Paketkan Ulang Berkas Menjadi ZIP
    console.log('[1/3] Mengompresi berkas terbaru ke dalam arsip zip...');
    const zipPath = path.resolve(__dirname, CONFIG.ZIP_NAME);
    
    try {
        if (fs.existsSync(zipPath)) {
            fs.unlinkSync(zipPath);
        }
        
        // Gunakan bsdtar bawaan Windows untuk membuat struktur zip standar dengan slash forward (/)
        const itemsSpace = CONFIG.DEPLOY_ITEMS.join(' ');
        try {
            execSync(`tar -a -c -f "${CONFIG.ZIP_NAME}" ${itemsSpace}`, { stdio: 'pipe' });
        } catch (tarErr) {
            // Fallback ke PowerShell jika tar tidak tersedia
            const itemsStr = CONFIG.DEPLOY_ITEMS.map(i => `'${i}'`).join(',');
            const psCmd = `Compress-Archive -Path ${itemsStr} -DestinationPath '${CONFIG.ZIP_NAME}' -Force`;
            execSync(`powershell -NoProfile -Command "${psCmd}"`, { stdio: 'pipe' });
        }

        const stats = fs.statSync(zipPath);
        const mb = (stats.size / (1024 * 1024)).toFixed(2);
        console.log(`      Arsip siap: ${CONFIG.ZIP_NAME} (${mb} MB)`);
    } catch (err) {
        console.error('ERROR saat mengompresi zip:', err.message);
        process.exit(1);
    }

    // Langkah 2: Verifikasi Kesiapan Endpoint Remote Server
    console.log('\n[2/3] Memeriksa status kesiapan endpoint remote server...');
    let isServerReady = false;
    try {
        const pingRes = await fetch(CONFIG.SERVER_URL, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${CONFIG.SECRET_TOKEN}`
            }
        });
        
        if (pingRes.ok) {
            const pingJson = await pingRes.json();
            if (pingJson.status === 'ready') {
                isServerReady = true;
                console.log('      Endpoint aktif dan siap menerima data.');
            }
        }
    } catch (e) {
        // Abaikan error jaringan saat ping
    }

    if (!isServerReady) {
        console.log('\n[PERHATIAN - PENGAKTIFAN PERDANA]');
        console.log('Endpoint deploy_runner.php belum aktif di server Anda.');
        console.log('Silakan unggah dan ekstrak berkas ' + CONFIG.ZIP_NAME + ' ini SEKALI SAJA secara manual melalui file manager aaPanel.');
        console.log('Setelah diekstrak di server, skrip auto-deploy ini akan langsung aktif dan dapat digunakan seterusnya tanpa perlu membuka aaPanel lagi!\n');
        return;
    }

    // Langkah 3: Mengunggah dan Menerapkan Pembaruan ke Server
    console.log('\n[3/3] Mengunggah paket pembaruan ke server...');
    try {
        const fileBuffer = fs.readFileSync(zipPath);
        const blob = new Blob([fileBuffer], { type: 'application/zip' });
        const formData = new FormData();
        formData.append('package', blob, CONFIG.ZIP_NAME);
        formData.append('prune', '1');

        const uploadRes = await fetch(CONFIG.SERVER_URL, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${CONFIG.SECRET_TOKEN}`,
                'X-Deploy-Token': CONFIG.SECRET_TOKEN
            },
            body: formData
        });

        const resText = await uploadRes.text();
        let resJson;
        try {
            resJson = JSON.parse(resText);
        } catch (e) {
            console.error('\nERROR: Server tidak mengembalikan format JSON yang valid.');
            console.error('Respons server mentah:', resText.substring(0, 300));
            process.exit(1);
        }

        if (uploadRes.ok && resJson.status === 'success') {
            console.log('\n====================================================');
            console.log('  HASIL DEPLOYMENT: BERHASIL PENUH!');
            console.log('====================================================');
            console.log(`Pesan            : ${resJson.message}`);
            console.log(`Waktu Selesai    : ${resJson.timestamp}`);
            console.log(`Berkas Terekstrak: ${resJson.files_extracted} berkas`);
            if (typeof resJson.files_pruned === 'number') {
                console.log(`Berkas Usang Dihapus: ${resJson.files_pruned} berkas`);
                if (Array.isArray(resJson.pruned_items) && resJson.pruned_items.length > 0) {
                    resJson.pruned_items.forEach(item => console.log(`  - ${item}`));
                }
            }
            console.log(`Direktori Target : ${resJson.target_directory}`);
            console.log('\nSemua file telah diperbarui secara langsung di server tanpa perlu login aaPanel.');
        } else {
            console.error('\nGAGAL MENERAPKAN PEMBARUAN:');
            console.error(`Pesan: ${resJson.message || 'Unknown error'}`);
            process.exit(1);
        }

    } catch (err) {
        console.error('\nERROR koneksi saat mengunggah paket:', err.message);
        console.error('Pastikan koneksi internet aktif dan server dapat diakses.');
        process.exit(1);
    }
}

runDeploy();
