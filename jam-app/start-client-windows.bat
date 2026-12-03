@echo off
setlocal EnableExtensions EnableDelayedExpansion
title PulseJam - Frontend Client

set "ROOT=%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed. Install Node.js LTS from https://nodejs.org/
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm is not installed or not in PATH.
    pause
    exit /b 1
)

if not exist "%ROOT%client\node_modules" (
    echo [ERROR] Frontend dependencies are not installed.
    echo Run install-windows.bat first.
    pause
    exit /b 1
)

netstat -ano -p TCP | findstr /R /C:":5173 .*LISTENING" >nul 2>nul
if not errorlevel 1 (
    echo [ERROR] Port 5173 is already in use ^(another Vite client instance may already be running^).
    netstat -ano -p TCP | findstr /R /C:":5173 .*LISTENING"
    pause
    exit /b 1
)

echo Starting PulseJam frontend ^(http://localhost:5173^)...
echo Make sure the backend server is also running ^(start-server-windows.bat^).
echo Press Ctrl+C to stop.
echo.
call npm run dev --prefix "%ROOT%client"
if errorlevel 1 (
    echo.
    echo [ERROR] Frontend dev server exited with an error.
)

echo.
pause
exit /b 0
