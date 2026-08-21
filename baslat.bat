@echo off
chcp 65001 >nul
cd /d "%~dp0"
title AU VPN Kullanicilari Sunucusu

echo.
echo   ============================================
echo    AU VPN KULLANICILARI baslatiliyor...
echo   ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   [HATA] Node.js bulunamadi.
  echo   https://nodejs.org adresinden Node.js 22 veya uzerini kurun.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo   Bagimliliklar kuruluyor, lutfen bekleyin...
  call npm install --no-audit --no-fund
  echo.
)

start "" http://localhost:3000
node server\index.js

echo.
echo   Sunucu durdu.
pause
