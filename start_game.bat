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
if %errorlevel% neq 0 goto :no_node

:: Check for npm
where npm >nul 2>nul
if %errorlevel% neq 0 goto :no_npm

:: Check that dependencies are installed (an empty node_modules folder is not enough)
if not exist "node_modules\.bin\vite.cmd" (
    echo [INFO] First time setup: installing dependencies...
    echo This may take a minute. Please wait...
    call npm install
    if errorlevel 1 goto :install_failed
    echo [SUCCESS] Dependencies installed!
    echo.
)

echo Starting game server and opening your browser...
echo Close this window to stop the game.
echo.

call npm run dev -- --open
goto :end

:no_node
echo [ERROR] Node.js was not found on your system!
echo Please install Node.js 18 or newer from https://nodejs.org/
echo.
pause
exit /b 1

:no_npm
echo [ERROR] npm was not found on your system!
echo.
pause
exit /b 1

:install_failed
echo [ERROR] npm install failed.
echo.
pause
exit /b 1

:end
if %errorlevel% neq 0 (
    echo.
    echo [INFO] Game server stopped or encountered an error.
    pause
)
