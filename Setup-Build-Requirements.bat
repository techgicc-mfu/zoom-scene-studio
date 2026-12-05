@echo off
setlocal
cd /d "%~dp0"

echo ============================================================
echo   Zoom MS-50G Scene Studio - Firmware Build Requirements
echo ============================================================
echo.

echo [1/4] Checking Git...
call :check_git
if not errorlevel 1 goto :git_ok
call :need_winget
if errorlevel 1 goto :fail
echo Installing Git...
winget install -e --id Git.Git
rem This window does not see the new PATH yet, so add the default folder
set "PATH=%ProgramFiles%\Git\cmd;%PATH%"
call :check_git
if errorlevel 1 goto :git_failed
:git_ok
git --version

echo.
echo [2/4] Checking Python 3.10 or newer...
call :find_python
if not errorlevel 1 goto :python_ok
call :need_winget
if errorlevel 1 goto :fail
echo Installing Python 3.12...
winget install -e --id Python.Python.3.12
set "PATH=%LocalAppData%\Programs\Python\Python312;%LocalAppData%\Programs\Python\Python312\Scripts;%PATH%"
set "PATH=%ProgramFiles%\Python312;%ProgramFiles%\Python312\Scripts;%PATH%"
call :find_python
if errorlevel 1 goto :python_failed
:python_ok
%PY% --version

echo.
echo [3/4] Preparing the Python environment in .venv ...
set "VENV_PY=.venv\Scripts\python.exe"
if exist "%VENV_PY%" goto :venv_check
%PY% -m venv .venv
if errorlevel 1 goto :venv_failed
:venv_check
"%VENV_PY%" -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
if errorlevel 1 goto :venv_broken

echo.
echo [4/4] Installing Python packages from requirements.txt ...
if not exist "requirements.txt" goto :no_requirements
"%VENV_PY%" -m pip install -r requirements.txt
if errorlevel 1 goto :pip_failed

echo.
echo All build requirements are installed.
echo.

rem Zoom's official updater has to be downloaded by hand
if exist "*70CDR*2.10*.exe" goto :updater_found
if exist "dist\*70CDR*2.10*.exe" goto :updater_found
if exist "%USERPROFILE%\Downloads\*70CDR*2.10*.exe" goto :updater_found
if exist "%USERPROFILE%\Desktop\*70CDR*2.10*.exe" goto :updater_found
echo [NOTE] "ZOOM MS-70CDR v2.10 Updater.exe" was not found.
echo Download it from Zoom's website and put it in this folder:
echo https://zoomcorp.com/en/us/multi-effects/multistomp-pedals/ms-70cdr/ms-70cdr-support/
echo Then double-click Build-Scene-Updater.bat
goto :done

:updater_found
echo Next step: double-click Build-Scene-Updater.bat

:done
echo.
pause
exit /b 0

:check_git
where git >nul 2>nul
if errorlevel 1 exit /b 1
git --version >nul 2>nul
if errorlevel 1 exit /b 1
exit /b 0

:find_python
rem Run Python instead of only locating it: the Microsoft Store placeholder is not a real install
set "PY=python"
python -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
if not errorlevel 1 exit /b 0
set "PY=py -3"
py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
if not errorlevel 1 exit /b 0
set "PY="
exit /b 1

:need_winget
where winget >nul 2>nul
if not errorlevel 1 exit /b 0
echo [ERROR] winget was not found, so nothing can be installed automatically.
echo Install Git from https://git-scm.com/download/win
echo Install Python from https://www.python.org/downloads/windows/ and tick "Add python.exe to PATH"
exit /b 1

:git_failed
echo [ERROR] Git is still not available. Close this window and run this file again.
echo If that does not help, install it from https://git-scm.com/download/win
goto :fail

:python_failed
echo [ERROR] Python is still not available. Close this window and run this file again.
echo If that does not help, install it from https://www.python.org/downloads/windows/
goto :fail

:venv_failed
echo [ERROR] Could not create the .venv folder.
goto :fail

:venv_broken
echo [ERROR] The existing .venv folder does not work or uses an old Python.
echo Delete the .venv folder and run this file again.
goto :fail

:no_requirements
echo [ERROR] requirements.txt is missing. Download the project again.
goto :fail

:pip_failed
echo [ERROR] Package installation failed. Check your internet connection and the messages above.
goto :fail

:fail
echo.
pause
exit /b 1
