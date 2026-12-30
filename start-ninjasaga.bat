@echo off
title Ninja Saga Offline - Control Center

:: 1. Pastikan dijalankan sebagai Administrator (dibutuhkan oleh Caddy untuk port 443 & sertifikat lokal)
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo Meminta izin Administrator...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)

cd /d "%~dp0"

:: 2. Cari Python (utamakan pythonw.exe agar tidak ada jendela hitam CMD tersisa)
set "PY_CMD="
for /f "delims=" %%i in ('where pythonw 2^>nul') do (
    if not defined PY_CMD set "PY_CMD=%%i"
)
if not defined PY_CMD (
    if exist "C:\Program Files\Python313\pythonw.exe" set "PY_CMD=C:\Program Files\Python313\pythonw.exe"
)
if not defined PY_CMD (
    for /f "delims=" %%i in ('where python 2^>nul') do (
        if not defined PY_CMD set "PY_CMD=%%i"
    )
)

if not defined PY_CMD (
    echo [ERROR] Python tidak ditemukan! Pastikan Python 3 sudah terinstal di PATH.
    pause
    exit /b 1
)

if not exist "%~dp0launcher.py" (
    echo [ERROR] launcher.py tidak ditemukan di %~dp0
    pause
    exit /b 1
)

:: 3. Jalankan Ninja Saga Control Center GUI dengan auto-start semua layanan
start "" "%PY_CMD%" "%~dp0launcher.py" --autostart
exit /b 0
