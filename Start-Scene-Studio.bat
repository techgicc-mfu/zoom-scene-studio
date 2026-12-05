@echo off
setlocal
cd /d "%~dp0"

echo ========================================================
echo   Zoom MS-50G Scene Studio - Desktop Configurator
echo ========================================================

if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" -m firmware.scene_zdl.build_zdl
    ".venv\Scripts\python.exe" -m firmware.midistomp_patch.generate_patches
)

echo Checking npm requirements...

call :check_node
if not errorlevel 1 goto :node_ok

echo Node.js 18 or newer with npm was not found. Installing Node.js LTS...
where winget >nul 2>nul
if errorlevel 1 goto :manual_node
winget install -e --id OpenJS.NodeJS.LTS
rem This window does not see the new PATH yet, so add the default Node folder
set "PATH=%ProgramFiles%\nodejs;%PATH%"
call :check_node
if errorlevel 1 goto :manual_node

:node_ok
if not exist "app\package.json" (
    echo [ERROR] app\package.json is missing. Run this file from the project folder.
    goto :fail
)

rem npm ls fails when a package is missing or has the wrong version
call npm --prefix app ls --depth=0 >nul 2>nul
if errorlevel 1 (
    echo Installing Scene Studio UI dependencies...
    call npm --prefix app install
    if errorlevel 1 (
        echo [ERROR] npm install failed. Check your internet connection and the messages above.
        goto :fail
    )
)

echo Requirements OK.

echo Starting Scene Studio local server on http://127.0.0.1:5173 ...
start "SceneStudioServer" /min cmd /c "npm --prefix app run dev -- --host 127.0.0.1 --port 5173"

timeout /t 2 /nobreak >nul

where msedge >nul 2>nul
if %errorlevel%==0 (
    start "" msedge --app=http://127.0.0.1:5173
    goto :eof
)

where chrome >nul 2>nul
if %errorlevel%==0 (
    start "" chrome --app=http://127.0.0.1:5173
    goto :eof
)

start "" http://127.0.0.1:5173

goto :eof

:fail
echo.
pause
exit /b 1

:check_node
where node >nul 2>nul
if errorlevel 1 exit /b 1
where npm >nul 2>nul
if errorlevel 1 exit /b 1
set "NODE_MAJOR=0"
for /f "tokens=1 delims=v." %%v in ('node -v') do set "NODE_MAJOR=%%v"
if %NODE_MAJOR% LSS 18 exit /b 1
exit /b 0

:manual_node
echo [ERROR] Node.js could not be installed automatically.
echo Install the LTS version from https://nodejs.org then run this file again.
start "" https://nodejs.org/en/download
goto :fail
