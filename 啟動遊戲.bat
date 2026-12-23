@echo off
chcp 65001 >nul
powershell -NoExit -ExecutionPolicy Bypass -File "%~dp0tools\serve-game.ps1" -Port 8766
