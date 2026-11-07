@echo off
chcp 65001 >nul
title Votex - Guncelleme yaz
rem ===========================================================================
rem  YENI-SETUP.bat - guncelleme dosyasini BULUNDUGU klasore yazar.
rem
rem  Kasitli olarak KISA ve ETIKETSIZ: goto/etiket yok, blok yok. Boylece
rem  dosya Not Defteri'ne elle yazilsa bile (farkli satir sonu/kodlama)
rem  cmd onu bozmadan kosar ve hata olsa da pencere KAPANMAZ (sonda pause).
rem
rem  Kanal = bu dosyanin durdugu klasor; yayin acikca --dir "%KANAL%" ile
rem  oraya gider. Depo (package.json) once kendi klasorunde, sonra bilinen
rem  yerlerde aranir.
rem ===========================================================================

for %%I in ("%~dp0.") do set "KANAL=%%~fI"

set "REPO="
if exist "%KANAL%\package.json" set "REPO=%KANAL%"
if not defined REPO if exist "%KANAL%\..\package.json" set "REPO=%KANAL%\.."
if not defined REPO if exist "%KANAL%\..\..\package.json" set "REPO=%KANAL%\..\.."
if not defined REPO if exist "C:\votex\package.json" set "REPO=C:\votex"
if not defined REPO if exist "D:\votex\package.json" set "REPO=D:\votex"
if not defined REPO (echo [HATA] Votex deposu ^(package.json^) bulunamadi. & echo        Bu dosyayi depo klasorunun altinda tutun. & echo        Dosya: %~f0 & pause & exit /b 1)

cd /d "%REPO%"
where npm >nul 2>nul
if errorlevel 1 (echo [HATA] npm bulunamadi - Node.js kurulu mu? & pause & exit /b 1)

echo ============================================================
echo   VOTEX - YENI GUNCELLEME
echo ============================================================
echo   Kanal : %KANAL%
echo   Depo  : %REPO%
echo ============================================================
echo.
echo   Baslik ve not ZORUNLU (bos birakilirsa yayin baslamaz).
echo.

set /p "BASLIK=Surum basligi: "
if not defined BASLIK (echo [HATA] Baslik bos - yayin baslamaz. & pause & exit /b 1)

set /p "NOT1=Degisiklik notu: "
if not defined NOT1 (echo [HATA] Not bos - yayin baslamaz. & pause & exit /b 1)

echo.
echo   Yayin basliyor: surum artar, ikili derlenir, paket kanal klasorune yazilir.
echo   Bu islem birkac dakika surer; pencereyi KAPATMAYIN.
echo.

call npm run ship -- patch --title "%BASLIK%" -m "%NOT1%" --dir "%KANAL%"
echo.
echo   Cikis kodu: %ERRORLEVEL%
if not "%ERRORLEVEL%"=="0" echo   [HATA] Yayin tamamlanmadi - yukaridaki satirlari okuyun.
if "%ERRORLEVEL%"=="0" echo   [TAMAM] Paket yazildi: %KANAL%\manifest.json + Votex.exe
echo.
pause
