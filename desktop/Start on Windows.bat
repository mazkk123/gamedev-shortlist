@echo off
title Gamedev Shortlist
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed first. Opening the download page.
  echo Install the LTS version, then double-click this file again.
  start "" https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules\.installed (
  echo Setting up for the first time. This can take a minute.
  call npm install
  if errorlevel 1 (
    echo Setup did not finish. Check your internet connection and try again.
    pause
    exit /b 1
  )
  echo ok> node_modules\.installed
)
echo Keep this window open while you use the app.
node server/index.js --open
pause
