@echo off
chcp 65001 >nul
title SonarGuard — Yerel Radar Sunucusu
cd /d "%~dp0"

echo ========================================================
echo   SonarGuard Akustik Uzamsal Radar Baslatiliyor...
echo   Adres: http://127.0.0.1:5174
echo   (Mikrofon ve AudioWorklet tam desteklidir)
echo   Kapatmak icin bu pencereyi kapatabilirsiniz.
echo ========================================================
echo.

if not exist "dist\index.html" (
  echo [Bilgi] dist klasoru bulunamadi, derleniyor...
  call npm run build
)

start "" "http://127.0.0.1:5174"

where python >nul 2>&1
if %errorlevel%==0 (
  python -m http.server 5174 --bind 127.0.0.1 --directory dist
  goto :eof
)

where npx >nul 2>&1
if %errorlevel%==0 (
  npx vite preview --host 127.0.0.1 --port 5174
  goto :eof
)

echo [Hata] Python veya Node.js bulunamadi.
pause
