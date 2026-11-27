@echo off
cd /d "%~dp0"
if not exist "node_modules\tsx\dist\cli.mjs" (
  echo Installing the e-commerce generator dependencies...
  call npx --yes --package=node@24 --call "npm install"
  if errorlevel 1 goto failed
)
echo Starting SE_PROJECT. Open the local address shown below.
call npx --yes --package=node@24 --call "npm run dev"
:failed
pause
