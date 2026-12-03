@echo off
setlocal EnableExtensions EnableDelayedExpansion
title PulseJam - Windows Installer

set "ROOT=%~dp0"

echo ============================================
echo   PulseJam Windows Dependency Installer
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Please install Node.js LTS ^(v20 or newer^) from https://nodejs.org/
    echo After installing, close and reopen this window and run install-windows.bat again.
    echo.
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm was not found in PATH.
    echo Please reinstall Node.js LTS from https://nodejs.org/
    echo.
    pause
    exit /b 1
)

for /f "tokens=1 delims=." %%V in ('node -p "process.versions.node"') do set "NODE_MAJOR=%%V"
echo Detected Node.js major version: %NODE_MAJOR%
if %NODE_MAJOR% LSS 20 (
    echo [WARNING] Node.js 20 or newer is recommended. Found v%NODE_MAJOR%.
)

echo.
echo [1/3] Installing backend dependencies in server\...
call npm install --prefix "%ROOT%server"
if errorlevel 1 (
    echo.
    echo [ERROR] Backend dependency installation failed. Check the error output above.
    pause
    exit /b 1
)

echo.
echo [2/3] Installing frontend dependencies in client\...
call npm install --prefix "%ROOT%client"
if errorlevel 1 (
    echo.
    echo [ERROR] Frontend dependency installation failed. Check the error output above.
    pause
    exit /b 1
)

echo.
echo [3/3] Checking server\.env configuration...
if not exist "%ROOT%server\.env" (
    copy "%ROOT%server\.env.example" "%ROOT%server\.env" >nul
    if errorlevel 1 (
        echo [ERROR] Could not create server\.env from server\.env.example.
        pause
        exit /b 1
    )
    echo Created server\.env from server\.env.example.
    echo.
    echo [ACTION REQUIRED] Before starting the server:
    echo   1. Open "%ROOT%server\.env" in Notepad or VS Code.
    echo   2. Replace MONGO_URI with your MongoDB Atlas connection string.
    echo   3. Replace JWT_SECRET and STREAM_SECRET with long random strings.
    echo   4. Run: npm run seed --prefix server
) else (
    echo Found existing server\.env ^(preserved untouched^).
)

echo.
echo ============================================
echo   Installation complete!
echo ============================================
echo Next steps:
echo   1. Ensure server\.env has your MongoDB Atlas MONGO_URI.
echo   2. Seed demo data once: npm run seed --prefix server
echo   3. Start backend:  start-server-windows.bat
echo   4. Start frontend: start-client-windows.bat
echo.
pause
exit /b 0
