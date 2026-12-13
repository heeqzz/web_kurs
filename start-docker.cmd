@echo off
setlocal
cd /d "%~dp0"
if /I "%~1"=="--offline" (
  docker compose up --no-build --pull never -d --wait
) else (
  docker compose up --build -d --wait
)
if errorlevel 1 (
  echo Docker startup failed. Check Docker Desktop and run docker compose logs.
  pause
  exit /b 1
)
docker compose exec -T db sh /usr/local/share/touragent/repair-discounts.sh
if errorlevel 1 (
  echo Discount label repair failed. Check the database output above.
  pause
  exit /b 1
)
for /f "delims=" %%A in ('docker compose port client 80') do set "TOURAGENT_WEB_ADDRESS=%%A"
if defined TOURAGENT_WEB_ADDRESS start "" "http://%TOURAGENT_WEB_ADDRESS%/"
