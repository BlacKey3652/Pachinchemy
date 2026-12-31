@echo off
chcp 65001 >nul
powershell -NoExit -ExecutionPolicy Bypass -File "%~dp0serve-game.ps1" -Port 8767 -OpenPath "tools/playtest-lab.html"
