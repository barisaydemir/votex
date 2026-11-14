@echo off
REM ============================================================
REM  kisayol-olustur.bat - masaustune "Votex Setup" kisayolu
REM
REM  Kisayol VOTEX-SETUP.bat'i gosterir (tek tik: baslik/not sorar,
REM  yalniz Votex setup'ini uretir). Depo klasoru tasinirsa bu bat'i
REM  yeniden calistirmak yeterli - kisayol yeni yolu gosterir.
REM ============================================================
setlocal EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"

set "TARGET=%~dp0VOTEX-SETUP.bat"
if not exist "!TARGET!" (
  echo  [HATA] VOTEX-SETUP.bat yok: !TARGET!
  pause
  endlocal
  exit /b 1
)

set "ICON=%~dp0src-tauri\icons\icon.ico"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$d=[Environment]::GetFolderPath('Desktop'); if (-not $d) { Write-Host '[HATA] Masaustu klasoru bulunamadi.'; exit 1 }; $lnk=Join-Path $d 'Votex Setup.lnk'; $w=New-Object -ComObject WScript.Shell; $s=$w.CreateShortcut($lnk); $s.TargetPath='!TARGET!'; $s.WorkingDirectory='%~dp0'; if (Test-Path -LiteralPath '!ICON!') { $s.IconLocation='!ICON!' }; $s.Description='Votex setup uret - baslik/not sorar'; $s.Save(); Write-Host ('[ok] kisayol: ' + $lnk)"; 
set "RC=%ERRORLEVEL%"

echo.
if not "%RC%"=="0" (
  echo  [HATA] Kisayol olusturulamadi ^(cikis: %RC%^).
) else (
  echo  Masaustundeki "Votex Setup" simgesine cift tiklayin:
  echo    - baslik ve notlari sorar,
  echo    - yalniz Votex setup'ini uretir ^(Artemis URETILMEZ^),
  echo    - bitince KURULUM_PAKETLERI klasorunu acar.
)
echo.
pause
endlocal
exit /b %RC%
