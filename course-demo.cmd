@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if exist ".tools\node-v24.21.0-win-x64\npm.cmd" set "PATH=%CD%\.tools\node-v24.21.0-win-x64;%PATH%"
where npm.cmd >nul 2>nul || goto :runtime
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major===24 && minor>=15?0:1)" || goto :runtime
if not exist "node_modules\.bin\tsc.cmd" call npm.cmd ci
if errorlevel 1 goto :failure
if not exist "coursework\demo\node_modules\@electric-sql\pglite-postgis\package.json" call npm.cmd ci --prefix coursework/demo --ignore-scripts
if errorlevel 1 goto :failure
call npm.cmd run course:demo
if errorlevel 1 goto :failure
exit /b 0

:runtime
echo This demo requires Node.js 24.15 or later in the 24.x line and npm 11.
:failure
echo See coursework\README.md for setup and offline results.
pause
exit /b 1
