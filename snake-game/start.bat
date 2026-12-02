@echo off
title Neon Snake 3D
cd /d "%~dp0"

echo Starting local server at http://localhost:8000 ...
start "Neon Snake Server" /min py -m http.server 8000 --bind 127.0.0.1
timeout /t 1 /nobreak >nul
start "" http://localhost:8000
