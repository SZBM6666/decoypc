@echo off
title decoypc
where node >nul 2>nul
if errorlevel 1 (
  echo decoypc needs Node.js 22 or newer. Get it at https://nodejs.org and try again.
  pause
  exit /b 1
)
node "%~dp0bin\decoypc.js" web
if errorlevel 1 pause
