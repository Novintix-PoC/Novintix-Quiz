@echo off
rem Deploy to Azure: takes the newest build zip from Downloads (if newer), then sends it to GitHub (main);
rem GitHub Actions puts it on Azure App Service. Needs Git for Windows. See DEPLOY.md.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\deploy.ps1" & exit /b
