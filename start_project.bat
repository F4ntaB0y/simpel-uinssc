@echo off
title SIMPEL UINSSC - Local Web Server
color 0A

echo ========================================================
echo   SIMPEL UINSSC - SISTEM INFORMASI SARPRAS KAMPUS
echo ========================================================
echo   Memulai Web Server Lokal...
echo.

set PHP_BIN=C:\laragon\bin\php\php-8.1.10-Win32-vs16-x64\php.exe

if not exist "%PHP_BIN%" (
    where php >nul 2>&1
    if %errorlevel% equ 0 (
        set PHP_BIN=php
    ) else (
        echo [ERROR] PHP tidak ditemukan di Laragon atau PATH.
        echo Silakan buka aplikasi Laragon dan klik Start All,
        echo atau instal PHP terlebih dahulu.
        pause
        exit /b
    )
)

echo Menggunakan PHP dari: %PHP_BIN%
echo Server aktif di: http://localhost:8000
echo Membuka peramban...
echo.
echo Tekan Ctrl+C untuk menghentikan server.
echo ========================================================

start "" "http://localhost:8000/index.html"
"%PHP_BIN%" -S 127.0.0.1:8000
