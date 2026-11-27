@echo off
setlocal
cd /d "%~dp0"

set "SE_PROJECT_LMS_EXE=%USERPROFILE%\.lmstudio\bin\lms.exe"
if not exist "%SE_PROJECT_LMS_EXE%" (
  echo LM Studio CLI was not found. Open LM Studio and install its lms CLI first.
  goto failed
)

echo Starting the LM Studio server...
"%SE_PROJECT_LMS_EXE%" server start
if errorlevel 1 goto failed

"%SE_PROJECT_LMS_EXE%" ps --json | powershell -NoProfile -Command "$loadedModels = $input | Out-String | ConvertFrom-Json; if (@($loadedModels | Where-Object { $_.identifier -eq 'SE_PROJECT-Analyst' }).Count -gt 0) { exit 0 }; exit 1"
if not errorlevel 1 goto ready

echo Loading SE_PROJECT-Analyst, powered by Qwen3.5-9B...
"%SE_PROJECT_LMS_EXE%" load qwen3.5-9b --identifier SE_PROJECT-Analyst --context-length 16384 --parallel 1 --yes
if errorlevel 1 goto failed

:ready
echo SE_PROJECT-Analyst is ready. The underlying model is Qwen3.5-9B.
call npx --yes --package=node@24 --call "npm run doctor"
if errorlevel 1 goto failed
pause
exit /b 0

:failed
echo Could not prepare SE_PROJECT-Analyst. Check LM Studio and the downloaded Qwen3.5-9B model.
pause
exit /b 1
