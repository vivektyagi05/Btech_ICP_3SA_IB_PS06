@echo off
setlocal EnableExtensions EnableDelayedExpansion
title PulseJam - Backend Server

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

if not exist "%ROOT%server\node_modules" (
    echo [ERROR] Backend dependencies are not installed.
    echo Run install-windows.bat first.
    pause
    exit /b 1
)

if not exist "%ROOT%server\.env" (
    echo [ERROR] Missing server\.env file.
    echo Run install-windows.bat or copy server\.env.example to server\.env and add your MongoDB Atlas credentials.
    pause
    exit /b 1
)

findstr /C:"<username>" "%ROOT%server\.env" >nul 2>nul
if not errorlevel 1 (
    echo [ERROR] server\.env still contains placeholder ^<username^> in MONGO_URI.
    echo Open "%ROOT%server\.env" and replace MONGO_URI with your real MongoDB Atlas connection string.
    pause
    exit /b 1
)

set "APP_PORT=5001"
for /f "usebackq tokens=1,* delims==" %%A in ("%ROOT%server\.env") do (
    if /I "%%A"=="PORT" if not "%%B"=="" set "APP_PORT=%%B"
)

netstat -ano -p TCP | findstr /R /C:":%APP_PORT% .*LISTENING" >nul 2>nul
if not errorlevel 1 (
    echo [ERROR] Port %APP_PORT% is already in use ^(another backend instance or service is running^).
    echo Stop the existing process or change PORT in server\.env before starting PulseJam server.
    netstat -ano -p TCP | findstr /R /C:":%APP_PORT% .*LISTENING"
    pause
    exit /b 1
)

echo Starting PulseJam backend server on port %APP_PORT%...
echo Press Ctrl+C to stop.
echo.
call npm run dev --prefix "%ROOT%server"
if errorlevel 1 (
    echo.
    echo [ERROR] Backend server exited with an error.
)

echo.
pause
exit /b 0
