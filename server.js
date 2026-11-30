const { spawn, exec } = require('child_process');
const fs = require('fs');
const path = require('path');

// Cari binary PHP di Laragon atau System PATH
function findPhpBinary() {
    const knownPaths = [
        'C:\\laragon\\bin\\php\\php-8.1.10-Win32-vs16-x64\\php.exe',
        'C:\\laragon\\bin\\php\\php-8.2.0-Win32-vs16-x64\\php.exe',
        'C:\\xampp\\php\\php.exe'
    ];

    for (const p of knownPaths) {
        if (fs.existsSync(p)) return p;
    }

    // Cek folder C:\laragon\bin\php secara dinamis jika ada versi lain
    const laragonPhpDir = 'C:\\laragon\\bin\\php';
    if (fs.existsSync(laragonPhpDir)) {
        try {
            const dirs = fs.readdirSync(laragonPhpDir);
            for (const d of dirs) {
                const candidate = path.join(laragonPhpDir, d, 'php.exe');
                if (fs.existsSync(candidate)) return candidate;
            }
        } catch (e) {}
    }

    return 'php';
}

const phpPath = findPhpBinary();
const PORT = 8000;
const HOST = '127.0.0.1';
const URL = `http://localhost:${PORT}/index.html`;

console.log('\n======================================================');
console.log('  SIMPEL UINSSC - DEVELOPMENT SERVER');
console.log('======================================================');
console.log(`  Engine    : PHP (${phpPath})`);
console.log(`  Local URL : http://localhost:${PORT}`);
console.log(`  Gateway   : ${URL}`);
console.log('------------------------------------------------------');
console.log('  Tekan Ctrl+C untuk menghentikan server.');
console.log('======================================================\n');

// Jalankan PHP built-in server
const server = spawn(phpPath, ['-S', `${HOST}:${PORT}`], {
    cwd: __dirname,
    stdio: 'inherit'
});

server.on('error', (err) => {
    console.error('\n[ERROR] Gagal menjalankan PHP server:', err.message);
    console.log('Pastikan Laragon sudah terpasang atau PHP terdaftar di Environment Variable PATH.\n');
});

// Buka peramban otomatis setelah jeda singkat
setTimeout(() => {
    if (process.platform === 'win32') {
        exec(`start "" "${URL}"`);
    } else if (process.platform === 'darwin') {
        exec(`open "${URL}"`);
    } else {
        exec(`xdg-open "${URL}"`);
    }
}, 800);

process.on('SIGINT', () => {
    console.log('\nMenghentikan development server...');
    server.kill();
    process.exit();
});
