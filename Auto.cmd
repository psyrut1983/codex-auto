@echo off
chcp 65001 >nul
cd /d "%~dp0"
"C:\Program Files\nodejs\node.exe" "src\desktop.js" --router luna --mode balanced --project "%USERPROFILE%\Documents\Codex" %1
if errorlevel 1 pause
