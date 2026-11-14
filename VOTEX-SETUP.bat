@echo off
REM ============================================================
REM  VOTEX-SETUP.bat - TEK TIK: yalniz Votex kurulum paketi
REM
REM  Basligi ve notlari SORAR, sonra setup hattini (yeni-surum.bat)
REM  `--only votex` ile kosturur: Artemis derlemesi/paketi URETILMEZ.
REM  Cikti: KURULUM_PAKETLERI\Votex_<surum>_Kurulum.exe
REM
REM  Bu dosya kisayol hedefidir: masaustune kopyalamayin, KISAYOL
REM  olarak ekleyin (kisayol-olustur.bat bunu kendisi yapar) - cunku
REM  betik once kendi klasorune gecer ve depo kokunu oradan bulur.
REM
REM  Istege bagli arguman aynen gecer:  VOTEX-SETUP.bat minor
REM                                     VOTEX-SETUP.bat patch deneme
REM ============================================================
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title Votex - setup uret (yalniz Votex)

if not exist "%~dp0yeni-surum.bat" (
  echo.
  echo  [HATA] yeni-surum.bat bulunamadi.
  echo         Bu kisayol depo klasorundeki VOTEX-SETUP.bat'i gostermeli:
  echo         %~dp0
  echo         Klasor tasindiysa kisayol-olustur.bat ile yeniden olusturun.
  echo.
  pause
  endlocal
  exit /b 1
)

if not exist "%~dp0package.json" (
  echo.
  echo  [HATA] package.json yok - burasi Votex depo koku degil: %~dp0
  echo.
  pause
  endlocal
  exit /b 1
)

echo.
echo  Votex setup uretimi - baslik ve notlar sorulacak, sonra yalniz
echo  Votex paketi derlenip KURULUM_PAKETLERI klasorune yazilacak.
echo  (Artemis setup'i bu hatta uretilmez.)
echo.

call "%~dp0yeni-surum.bat" %*
set "RC=%ERRORLEVEL%"
endlocal & exit /b %RC%
