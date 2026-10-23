@echo off
setlocal
title Zombie City

:: Navigate to project directory
cd /d "%~dp0"

echo ========================================================
echo                  ZOMBIE CITY LAUNCHER
echo ========================================================
echo.

:: Check for Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js was not found on your system!
    echo Please install Node.js (version 18 or newer) from https://nodejs.org/
    echo.
    pause
    exit /b 1
)

:: Check for npm
where npm >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] npm was not found on your system!
    echo.
    pause
    exit /b 1
)

:: Check for node_modules
if not exist "node_modules" (
    echo [INFO] First time setup: installing dependencies...
    echo This may take a minute. Please wait...
    call npm install
    if %errorlevel% neq 0 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
    echo [SUCCESS] Dependencies installed!
    echo.
)

echo Starting game server and opening your browser...
echo Close this window to stop the game.
echo.

call npm run dev -- --open

if %errorlevel% neq 0 (
    echo.
    echo [INFO] Game server stopped or encountered an error.
    pause
)
