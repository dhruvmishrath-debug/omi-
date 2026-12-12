@echo off
setlocal
cd /d "%~dp0"
py -3 host.py %*
if errorlevel 1 pause
