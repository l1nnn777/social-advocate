@echo off
cd /d "%~dp0"
echo.
echo  =============================================
echo   Social Advocate - Starting server...
echo  =============================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo  ERROR: Node.js not found!
    echo  Download from https://nodejs.org
    pause
    exit /b 1
)

echo  [1/3] Installing dependencies...
call npm install
if %errorlevel% neq 0 (
    echo  ERROR: npm install failed
    pause
    exit /b 1
)

echo  [2/3] Initializing database...
node server/initDb.js

echo  [3/3] Starting server...
echo.
echo  Site:   http://localhost:3000
echo  Admin:  http://localhost:3000/admin
echo  Login:  admin / admin123
echo.
start "" "http://localhost:3000"
node server/index.js
pause
