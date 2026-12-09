@echo off
setlocal enableextensions
rem ====================================================================
rem  Build-N8.bat  -  builds the Scene Studio firmware updater (N8).
rem
rem  What you need:  Git, Python 3.10+, and Zoom's own
rem                 "ZOOM MS-70CDR v2.10 Updater.exe" (download it from Zoom;
rem                 it is NOT part of this project).
rem  Put that .exe in the main project folder (zoom-scene-studio), next to
rem  this firmware folder, or give its full path:  Build-N8.bat "C:\path\updater.exe"
rem
rem  Result:  dist\MIDISTOMP-N8.exe   (run it with the pedal in update mode)
rem  Nothing here needs the TI C compiler; that is only for changing the C code.
rem ====================================================================
cd /d "%~dp0"
set HERE=%CD%
for %%I in ("%HERE%\..\..") do set ROOT=%%~fI
set WORK=%ROOT%\build\n8-work
set OUTDIR=%ROOT%\dist

where git >nul 2>nul || (echo Git is not installed. Get it from https://git-scm.com & goto :fail)
where python >nul 2>nul || (echo Python is not installed. Get Python 3.10 or newer from https://www.python.org & goto :fail)

rem ---- find Zoom's updater ----
set UPD=%~1
if "%UPD%"=="" if exist "%ROOT%\ZOOM MS-70CDR v2.10 Updater.exe" set UPD=%ROOT%\ZOOM MS-70CDR v2.10 Updater.exe
if "%UPD%"=="" if exist "%HERE%\ZOOM MS-70CDR v2.10 Updater.exe" set UPD=%HERE%\ZOOM MS-70CDR v2.10 Updater.exe
if "%UPD%"=="" (
  echo Could not find "ZOOM MS-70CDR v2.10 Updater.exe".
  echo Download it from Zoom, put it in %ROOT% and run this again,
  echo or run:  Build-N8.bat "full\path\to\the\updater.exe"
  goto :fail
)
if not exist "%UPD%" (echo File not found: %UPD% & goto :fail)
echo Using Zoom updater: %UPD%

set /p COMMIT=<"%HERE%\UPSTREAM_COMMIT.txt"

rem ---- get the MIDISTOMP tooling at the exact commit this was built on ----
if exist "%WORK%" rmdir /s /q "%WORK%"
mkdir "%WORK%" || goto :fail
cd /d "%WORK%"
echo.
echo [1/4] Downloading the MIDISTOMP tooling (matujuice/zoom-ms-modding)...
git init -q up || goto :fail
cd up
git remote add origin https://github.com/matujuice/zoom-ms-modding || goto :fail
git fetch -q --depth 1 origin %COMMIT% || (echo Could not download the tooling. Check your internet connection. & goto :fail)
git checkout -q FETCH_HEAD || goto :fail

echo [2/4] Adding the Scene Studio files...
xcopy /e /i /y /q "%HERE%\asm" asm >nul || goto :fail
xcopy /e /i /y /q "%HERE%\patches" patches >nul || goto :fail
xcopy /e /i /y /q "%HERE%\scripts" scripts >nul || goto :fail
xcopy /e /i /y /q "%HERE%\tests" tests >nul || goto :fail
git apply "%HERE%\upstream-looper-changes.patch" || (echo Could not apply upstream-looper-changes.patch & goto :fail)

echo [3/4] Installing the build tool (a private Python environment)...
python -m venv "%WORK%\venv" || goto :fail
"%WORK%\venv\Scripts\python.exe" -m pip install -q --disable-pip-version-check -e . || goto :fail

echo [4/4] Building the updater...
if not exist "%OUTDIR%" mkdir "%OUTDIR%"
"%WORK%\venv\Scripts\zoomms.exe" build "%UPD%" --build-id ms70cdr-2.10 --out "%OUTDIR%\MIDISTOMP-N8.exe" ^
  --stamp version=V0.9 --stamp label=SCENE-N8 ^
  --patch patches/version-0.9.yaml --patch patches/boot-logo-scene.yaml --patch patches/midi-cc.yaml ^
  --patch patches/midi-clock.yaml --patch patches/midi-settings.yaml --patch patches/tempo-hold.yaml ^
  --patch patches/scroll.yaml --patch patches/looper.yaml --patch patches/mixer-m2.yaml ^
  --patch patches/diag.yaml --patch patches/fx-category.yaml --patch patches/pc-force-reload.yaml ^
  --patch patches/sysex-fx-slots.yaml --patch patches/identity-tag.yaml --patch patches/scene-store.yaml ^
  --patch patches/nsa-h1.yaml --patch patches/scene-engine.yaml --patch patches/scene-badge.yaml ^
  --patch patches/scene-sysex.yaml --patch patches/scene-save.yaml --patch patches/studio-label.yaml || goto :fail

echo.
echo ====================================================================
echo  Done:  %OUTDIR%\MIDISTOMP-N8.exe
echo.
echo  Next: back up your patches, then put the pedal in update mode
echo  (hold UP + DOWN while plugging in the Mini-USB) and run that file.
echo  Do not unplug anything until it says 100%%.
echo  Afterwards set PC START NO. = 0 in the pedal's MIDI settings.
echo  Do not share the .exe: it contains Zoom's firmware.
echo ====================================================================
pause
exit /b 0

:fail
echo.
echo The build did not finish. Read the message above, fix it and run again.
pause
exit /b 1
