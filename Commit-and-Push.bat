@echo off
setlocal
rem Run from the project root (zoom-scene-studio-main). Asks for your name, commits and pushes.
cd /d "%~dp0"

set /p GITNAME=Your name for the commit author: 
set /p GITMAIL=Your email (the one on your GitHub account): 
if "%GITNAME%"=="" (echo Name is required.& pause & exit /b 1)
if "%GITMAIL%"=="" (echo Email is required.& pause & exit /b 1)
git config user.name "%GITNAME%"
git config user.email "%GITMAIL%"

echo.
git status --short
echo.
echo The files above will be committed. Zoom updaters (*.exe, *.upd) are ignored by .gitignore.
set /p OK=Commit and push to GitHub? (y/n): 
if /i not "%OK%"=="y" (echo Cancelled.& pause & exit /b 0)

git add -A
git commit -m "Scene Studio: new editor UI, faster changed-rigs sync, N8 scene firmware source"
if errorlevel 1 (echo Nothing was committed.& pause & exit /b 1)
git push origin main
if errorlevel 1 (
  echo.
  echo Push was refused or failed. If GitHub says the remote has new commits, run:  git pull --rebase origin main
  echo then run this file again.
)
pause
