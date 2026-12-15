@echo off
rem Deploy to Azure: sends this folder to GitHub (main); GitHub Actions puts it on Azure App Service.
rem Needs Git for Windows. See DEPLOY.md.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\deploy.ps1"
