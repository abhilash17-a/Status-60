@echo off
setlocal EnableDelayedExpansion
title Status 60 - Ageing Invoice

cd /d "%~dp0"

echo ============================================================
echo   Status 60 - Ageing Invoice
echo ============================================================
echo.

REM Prefer Python Launcher (py -3.13 / py -3), fallback to python
set "PYTHON_CMD="
where py >nul 2>nul
if %ERRORLEVEL%==0 (
    py -3.13 -c "import sys" >nul 2>nul
    if !ERRORLEVEL!==0 (
        set "PYTHON_CMD=py -3.13"
    ) else (
        py -3 -c "import sys" >nul 2>nul
        if !ERRORLEVEL!==0 set "PYTHON_CMD=py -3"
    )
)
if not defined PYTHON_CMD (
    where python >nul 2>nul
    if !ERRORLEVEL!==0 set "PYTHON_CMD=python"
)
if not defined PYTHON_CMD (
    echo [ERROR] Python 3 was not found on this system.
    echo Please install Python 3.10+ and re-run run_app.bat.
    pause
    exit /b 1
)

echo [1/4] Using Python: %PYTHON_CMD%

REM Ensure backend packages exist
%PYTHON_CMD% -c "import fastapi, uvicorn, pandas, openpyxl, pyarrow, reportlab" >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [2/4] Installing required Python dependencies...
    %PYTHON_CMD% -m pip install -r requirements.txt
    if %ERRORLEVEL% neq 0 (
        echo [ERROR] Failed to install Python dependencies.
        pause
        exit /b 1
    )
) else (
    echo [2/4] Python backend dependencies verified.
)

REM Build React frontend if dist/ does not exist yet
if not exist "frontend\dist\index.html" (
    echo [3/4] Building React frontend dashboard...
    pushd frontend
    if not exist "node_modules" (
        call npm install
    )
    call npm run build
    if !ERRORLEVEL! neq 0 (
        popd
        echo [ERROR] Frontend build failed. Ensure Node.js is installed.
        pause
        exit /b 1
    )
    popd
) else (
    echo [3/4] Frontend production build found.
)

REM Ensure runtime folders exist
if not exist "uploads" mkdir "uploads"
if not exist "data\cache" mkdir "data\cache"

REM Check if an older server is already occupying port 8000
set "OLD_PID="
for /f "tokens=5" %%p in ('netstat -aon ^| findstr ":8000 " ^| findstr "LISTENING"') do (
    set "OLD_PID=%%p"
)
if defined OLD_PID (
    echo [INFO] Port 8000 is currently in use by PID !OLD_PID!.
    echo        Restarting so the latest Status 60 updates load cleanly...
    taskkill /PID !OLD_PID! /F >nul 2>nul
    timeout /t 1 /nobreak >nul
)

echo [4/4] Starting local server on http://127.0.0.1:8000 ...
echo Keep this window open while using Status 60. Press Ctrl+C to stop.
echo.

REM Open default browser shortly after server starts
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://127.0.0.1:8000"

%PYTHON_CMD% -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload

endlocal
