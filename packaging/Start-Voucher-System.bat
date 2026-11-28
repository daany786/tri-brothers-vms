@echo off
title TRI Brothers Voucher System
setlocal EnableExtensions
cd /d "%~dp0"

set "APP_DIR=%~dp0app"
set "NODE_EXE=%~dp0node\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"

set "VMS_DATA_DIR=%APPDATA%\TriBrothersVMS"
if not exist "%VMS_DATA_DIR%" mkdir "%VMS_DATA_DIR%"
if not exist "%VMS_DATA_DIR%\uploads" mkdir "%VMS_DATA_DIR%\uploads"

if not exist "%VMS_DATA_DIR%\vms.db" (
  if exist "%~dp0data\vms.db" copy /Y "%~dp0data\vms.db" "%VMS_DATA_DIR%\vms.db" >nul
)

set "DBFILE=%VMS_DATA_DIR%\vms.db"
set "DBFILE_UNIX=%DBFILE:\=/%"
set "DATABASE_URL=file:%DBFILE_UNIX%"
set "VMS_DATA_DIR=%VMS_DATA_DIR%"
set "AUTH_SECRET=local-tri-brothers-vms-do-not-share"
set "AUTH_BOOT_ID=%DATE%-%TIME%-%RANDOM%%RANDOM%"
set "AUTH_URL=http://localhost:3000"
set "NEXTAUTH_URL=http://localhost:3000"
set "PORT=3000"
set "HOSTNAME=127.0.0.1"
set "DB_PROVIDER=sqlite"

echo.
echo  TRI Brothers Voucher System
echo  Leave this window open while you work.
echo  Close it to stop the software.
echo.
echo  Opening http://localhost:3000 ...
echo.

cd /d "%APP_DIR%"
start "" cmd /c "timeout /t 4 /nobreak >nul && start http://localhost:3000"
"%NODE_EXE%" server.js
if errorlevel 1 (
  echo.
  echo The app could not start. If Node.js is missing, install Node 20 from https://nodejs.org
  pause
)
