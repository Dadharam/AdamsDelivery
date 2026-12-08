@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ============================================================
echo   ADAM'S DELIVERY // Launching Game
echo ============================================================
echo.

set "VENV_PY=%~dp0.venv\Scripts\python.exe"
set "NEED_VENV_REPAIR=0"

if exist "%VENV_PY%" (
    "%VENV_PY%" -c "import sys" >nul 2>&1
    if errorlevel 1 (
        echo [Warning] Existing .venv Python launcher is not functional on this machine.
        set "NEED_VENV_REPAIR=1"
    )
) else (
    set "NEED_VENV_REPAIR=1"
)

if "%NEED_VENV_REPAIR%"=="1" (
    echo [Info] Locating Python on system to configure environment...
    set "SYS_PY="
    for /f "delims=" %%I in ('where python 2^>nul') do (
        if not defined SYS_PY (
            "%%I" -c "import sys" >nul 2>&1
            if not errorlevel 1 set "SYS_PY=%%I"
        )
    )
    if not defined SYS_PY (
        for /f "delims=" %%I in ('where py 2^>nul') do (
            if not defined SYS_PY (
                "%%I" -3 -c "import sys" >nul 2>&1
                if not errorlevel 1 set "SYS_PY=%%I -3"
            )
        )
    )
    if not defined SYS_PY (
        if exist "C:\Python313\python.exe" (
            set "SYS_PY=C:\Python313\python.exe"
        )
    )

    if defined SYS_PY (
        echo [Info] Found Python: !SYS_PY!
        if exist "%~dp0.venv\pyvenv.cfg" (
            echo [Info] Repairing .venv configuration...
            for /f "delims=" %%P in ('!SYS_PY! -c "import sys, pathlib; print(pathlib.Path(sys.executable).parent)"') do set "PY_HOME=%%P"
            for /f "delims=" %%E in ('!SYS_PY! -c "import sys; print(sys.executable)"') do set "PY_EXE=%%E"
            for /f "delims=" %%V in ('!SYS_PY! -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}')"') do set "PY_VER=%%V"
            (
                echo home = !PY_HOME!
                echo include-system-site-packages = false
                echo version = !PY_VER!
                echo executable = !PY_EXE!
                echo command = !PY_EXE! -m venv "%~dp0.venv"
            ) > "%~dp0.venv\pyvenv.cfg"
        )
        "%VENV_PY%" -c "import sys" >nul 2>&1
        if errorlevel 1 (
            echo [Info] Re-creating virtual environment...
            !SYS_PY! -m venv "%~dp0.venv"
        )
    ) else (
        echo [Error] No Python installation found on PATH or standard directories.
        echo Please install Python 3.10+ from https://www.python.org/
        pause
        exit /b 1
    )
)

if not exist "%VENV_PY%" (
    echo [Error] Virtual environment executable not found at: %VENV_PY%
    pause
    exit /b 1
)

:: Verify dependencies
"%VENV_PY%" -c "import fastapi, uvicorn" >nul 2>&1
if errorlevel 1 (
    echo [Info] Installing required packages from requirements.txt...
    "%VENV_PY%" -m pip install -r "%~dp0requirements.txt"
    if errorlevel 1 (
        echo [Error] Failed to install dependencies.
        pause
        exit /b 1
    )
)

echo [Info] Starting ADAM'S DELIVERY local server...
echo.
"%VENV_PY%" "%~dp0server.py" %*
if errorlevel 1 (
    echo.
    echo [Notice] Server exited with code %ERRORLEVEL%.
    pause
)
