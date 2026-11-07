@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title Votex - Guncelleme Araci

rem ===========================================================================
rem  GUNCELLE.bat - gelistirme bittikten sonra tek tikla surum yayinlama.
rem
rem  Varsayilan (1): "ship" hatti = SETUP URETMEZ. Surumu artirir, ikiliyi
rem  derler (tauri build --no-bundle), guncelleme kanalina yazar ve kanali
rem  update_probe ile dogrular. Kullanicida kurulum calismaz:
rem  uygulama icinde SISTEM menusunden Guncelleme.
rem
rem  Yayin basarili olursa arac AYRICA "kanal bu surumu tasiyor mu?" kontrolunu
rem  kendisi kosar (--channel-check-only); yani dogrulama elle kalmaz.
rem
rem  Setup yalniz YENI MAKINE / paylasim icin gerekir (secenek 3).
rem  Karar TEK yerde: scripts/release.mjs -> resolveArtifactLane.
rem ===========================================================================

if not exist "package.json" (
  echo [HATA] package.json bulunamadi.
  echo        Bu dosyayi Votex deposunun kok klasorunde calistirin.
  echo        Dosya konumu: %~f0
  goto :son
)
where node >nul 2>nul
if errorlevel 1 (
  echo [HATA] Node.js bulunamadi. https://nodejs.org kurup tekrar deneyin.
  goto :son
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [HATA] npm bulunamadi. Node.js kurulumunu onarin.
  goto :son
)
if not exist "node_modules" (
  echo [BILGI] Bagimliliklar yok - npm ci kosuluyor...
  call npm ci --no-audit --no-fund
  if errorlevel 1 (
    echo [HATA] npm ci basarisiz. Once "npm ci" komutunu elle deneyin.
    goto :son
  )
)
if not exist "logs" mkdir "logs"
set "LOG=logs\guncelleme.log"

:menu
cls
echo ============================================================
echo   VOTEX - GUNCELLEME ARACI
echo ============================================================
echo   Konum: %~f0
echo ============================================================
echo   1  Guncelleme yayinla  (setup YOK, kanal)      [varsayilan]
echo   2  Prova / dry-run     (hicbir sey yazilmaz)
echo   3  Setup'li yayin      (yeni makine / paylasim)
echo   4  Kanal kontrolu      (bu surum kanalda mi?)
echo   5  Disk raporu         (ne silinir, kac MB)
echo   6  Diski bosalt        (eski setuplari sil)
echo   0  Cikis
echo.
set "SECIM="
set /p "SECIM=Secim [1]: "
if not defined SECIM set "SECIM=1"
if "%SECIM%"=="0" goto :son
if "%SECIM%"=="1" goto :bilgi
if "%SECIM%"=="2" goto :bilgi
if "%SECIM%"=="3" goto :bilgi
if "%SECIM%"=="4" goto :kanal
if "%SECIM%"=="5" goto :rapor
if "%SECIM%"=="6" goto :temizle
echo Gecersiz secim.
timeout /t 2 >nul
goto :menu

:bilgi
echo.
echo   Surum basligi ve degisiklik notu ZORUNLU (yer tutucu notla paket uretilmez).
echo   Notu sade yazin - ozel isaret kullanmayin.
echo.
set "BASLIK="
set /p "BASLIK=Surum basligi (kisa): "
if not defined BASLIK (
  echo [HATA] Baslik bos - yayin baslamaz.
  pause
  goto :menu
)
set "NOT1="
set /p "NOT1=Degisiklik notu: "
if not defined NOT1 (
  echo [HATA] Not bos - yayin baslamaz.
  pause
  goto :menu
)
set "NOT2="
set /p "NOT2=Ek not (bos birakilabilir): "
set "NOT2ARG="
if defined NOT2 set NOT2ARG=-m "%NOT2%"

echo "%NOT1%%NOT2%"| findstr /r /c:"[&|<>^]" >nul
if not errorlevel 1 (
  echo.
  echo [HATA] Notta ozel isaret var - komut bozulur.
  echo        Notu sade yazip tekrar deneyin.
  pause
  goto :menu
)

echo.
echo   Baslik : %BASLIK%
echo   Not    : %NOT1%
if defined NOT2 echo   Ek not : %NOT2%
echo.
set "ONAY="
set /p "ONAY=Onayliyor musun? (e/h) [e]: "
if /i "%ONAY%"=="h" goto :menu

if "%SECIM%"=="1" set KOMUT=npm run ship -- patch --title "%BASLIK%" -m "%NOT1%" %NOT2ARG%
if "%SECIM%"=="2" set KOMUT=npm run ship -- patch --title "%BASLIK%" -m "%NOT1%" %NOT2ARG% --dry-run
if "%SECIM%"=="3" set KOMUT=npm run release -- patch --title "%BASLIK%" -m "%NOT1%" %NOT2ARG%
goto :kos

:kanal
set KOMUT=npm run release -- --channel-check-only
goto :kos

:rapor
set KOMUT=npm run setup:prune
goto :kos

:temizle
echo.
echo   Bu islem saklama penceresi disindaki setup dosyalarini SILER
echo   (her klasor ve urun icin en yeni 2 kalir; kanal ikilisine dokunulmaz).
echo   Once 5 numarali raporu gormek icin kuru kosum yapabilirsiniz.
echo.
set "ONAY2="
set /p "ONAY2=Devam? (e/h) [h]: "
if /i not "%ONAY2%"=="e" goto :menu
set KOMUT=npm run setup:prune -- --apply --keep 2
goto :kos

:kos
echo ==== %DATE% %TIME% ==== > "%LOG%"
echo Komut: %KOMUT%>> "%LOG%"
echo.
call %KOMUT% >> "%LOG%" 2>&1
set "RC=%ERRORLEVEL%"
type "%LOG%"
echo.
if not "%RC%"=="0" (
  echo [HATA] Islem basarisiz - cikis kodu %RC%
  echo        Ayrinti yukarida ve %LOG% icinde.
  goto :kosson
)
echo [TAMAM] Islem bitti.
if "%SECIM%"=="1" goto :dogrula
if "%SECIM%"=="3" goto :dogrula
goto :kosson

:dogrula
echo.
echo   Yayin sonrasi kanal dogrulamasi kosuluyor (--channel-check-only)...
call npm run release -- --channel-check-only >> "%LOG%" 2>&1
set "VR=%ERRORLEVEL%"
if "%VR%"=="0" (
  echo   [OK] Kanal bu surumu tasiyor; notlar ve ikili hash tutuyor.
  echo        Guncelleme: uygulama icinde SISTEM menusunden Guncelleme.
) else (
  echo   [DIKKAT] Kanal dogrulamasi basarisiz - ayrinti: %LOG%
  echo            Yayin tamam sayilmaz; once logu inceleyin.
)
goto :kosson

:kosson
echo         Gunluk: %LOG%
pause
goto :menu

:son
endlocal
echo.
echo Kapatmak icin bir tusa basin...
pause >nul
