@echo off
setlocal
cd /d "%~dp0"
docker info >nul 2>nul
if errorlevel 1 (
  echo Start Docker Desktop and wait for it to be ready, then run this file again.
  pause
  exit /b 1
)
if not exist "touragent-images.tar" (
  echo Missing touragent-images.tar in this folder.
  pause
  exit /b 1
)
docker image load -i "touragent-images.tar"
if errorlevel 1 (
  echo Could not load the TourAgent images.
  pause
  exit /b 1
)
call "%~dp0start-docker.cmd" --offline
exit /b %errorlevel%
