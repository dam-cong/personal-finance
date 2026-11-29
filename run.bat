@echo off
rem Chay thu FamFin tren may: bam doi file nay (hoac go run.bat trong thu muc du an).
rem   run.bat          -> chay o cong 8000
rem   run.bat 3000     -> chay o cong khac
rem Dat NO_BROWSER=1 de khong tu mo trinh duyet.
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title FamFin - chạy thử trên máy

set PORT=8000
if not "%~1"=="" set PORT=%~1

where node >nul 2>&1
if errorlevel 1 (
  echo [LỖI] Chưa cài Node.js ^(cần bản 20 trở lên^). Tải tại https://nodejs.org
  pause
  exit /b 1
)

if not exist ".env.local" (
  echo [CẢNH BÁO] Chưa có file .env.local nên đăng nhập sẽ không chạy.
  echo            Tạo file này với 2 dòng: APPS_SCRIPT_URL=... và APPS_TOKEN=...
  echo.
)

if not exist "node_modules" (
  echo Đang cài thư viện lần đầu ^(npm install^)...
  call npm install
  if errorlevel 1 (
    echo [LỖI] npm install thất bại.
    pause
    exit /b 1
  )
)

netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul
if not errorlevel 1 (
  echo Cổng %PORT% đang có chương trình chạy sẵn ^(có thể FamFin đã chạy^).
  echo Mở http://localhost:%PORT% hoặc chạy: run.bat 3000
  if not defined NO_BROWSER start "" "http://localhost:%PORT%"
  pause
  exit /b 0
)

if not defined NO_BROWSER start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:%PORT%"

echo FamFin đang chạy tại http://localhost:%PORT%
echo ^(Nhấn Ctrl+C hoặc đóng cửa sổ này để dừng^)
echo.
node dev-server.js
pause
