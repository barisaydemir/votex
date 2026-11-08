@echo off
REM ============================================================
REM  yeni-surum.bat - Votex surum artirma + iki setup uretimi
REM
REM  Kullanim:
REM    yeni-surum.bat                 -> patch artis (0.4.448 -> 0.4.449)
REM    yeni-surum.bat minor
REM    yeni-surum.bat major
REM    yeni-surum.bat 0.5.0           -> dogrudan surum
REM    yeni-surum.bat patch deneme    -> yalniz PROVA (dry-run):
REM                                      dosya yazilmaz, derleme yapilmaz
REM
REM  Basligi ve notlari betik SORAR; bos birakilirsa calismaz
REM  (yer tutucu notla paket uretilmiyor - AGENTS.md kurali).
REM  Not metninde "!" karakteri kullanmayin (cmd gecikmeli acilma).
REM ============================================================
setlocal EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"
title Votex - yeni surum + setup

echo.
echo  ==========================================================
echo   VOTEX - YENI SURUM + KURULUM PAKETLERI
echo   Uretir: KURULUM_PAKETLERI\Votex_^<surum^>_Kurulum.exe
echo           Artemis setup URETILMEZ ^(--only votex^)
echo  ==========================================================
echo.

REM ------------------------------------------------------------
REM  0) Argumanlar
REM ------------------------------------------------------------
set "KIND=%~1"
if "%KIND%"=="" set "KIND=patch"
set "DRY="
if /i "%~2"=="deneme" set "DRY=--dry-run"

REM ------------------------------------------------------------
REM  1) Gerekli araclar
REM ------------------------------------------------------------
set "BROKEN="
where node >nul 2>&1
if errorlevel 1 (
  echo  [HATA] Node.js bulunamadi. https://nodejs.org ^(LTS^) kurup tekrar deneyin.
  set "BROKEN=1"
)
where npm >nul 2>&1
if errorlevel 1 (
  echo  [HATA] npm bulunamadi - Node.js kurulumu eksik.
  set "BROKEN=1"
)
where cargo >nul 2>&1
if errorlevel 1 (
  echo  [HATA] cargo bulunamadi. Rust kurun: https://rustup.rs
  set "BROKEN=1"
)
where python >nul 2>&1
if errorlevel 1 (
  echo  [HATA] python bulunamadi - paketleyici Python ister.
  set "BROKEN=1"
)

set "PF=%ProgramFiles%"
set "PF86=%ProgramFiles(x86)%"
set "LA=%LOCALAPPDATA%"
set "ISCC="
if exist "%LA%\Programs\Inno Setup 6\ISCC.exe" set "ISCC=%LA%\Programs\Inno Setup 6\ISCC.exe"
if not defined ISCC if exist "%PF86%\Inno Setup 6\ISCC.exe" set "ISCC=%PF86%\Inno Setup 6\ISCC.exe"
if not defined ISCC if exist "%PF%\Inno Setup 6\ISCC.exe" set "ISCC=%PF%\Inno Setup 6\ISCC.exe"
if not defined ISCC (
  for /f "delims=" %%p in ('where ISCC.exe 2^>nul') do if not defined ISCC set "ISCC=%%p"
)
if not defined ISCC (
  echo  [HATA] Inno Setup 6 bulunamadi ^(ISCC.exe^).
  echo         https://jrsoftware.org/isdl.php adresinden kurun ^(varsayilan yol^).
  set "BROKEN=1"
)

if defined BROKEN (
  echo.
  echo  Eksik araclar var - betik durdu. Hicbir dosya degistirilmedi.
  echo.
  pause
  endlocal
  exit /b 1
)
echo  [ok] node, npm, cargo, python, Inno Setup bulundu.
if defined ISCC echo       ISCC: %ISCC%

REM ------------------------------------------------------------
REM  2) Bagimliliklar (vitest yoksa npm ci)
REM ------------------------------------------------------------
if not exist "node_modules\vitest\package.json" (
  echo  [..] node_modules eksik - bagimliliklar kuruluyor ^(npm ci^)...
  call npm ci
  if errorlevel 1 (
    echo  [HATA] npm ci basarisiz.
    pause
    endlocal
    exit /b 1
  )
)
echo  [ok] bagimliliklar yerinde.

REM ------------------------------------------------------------
REM  3) Baslik + gercek notlar (bos birakilirsa calismaz)
REM ------------------------------------------------------------
echo.
echo  Surum artisi: !KIND!
if defined DRY echo  Mod         : PROVA ^(dry-run - hicbir sey yazilmaz^)
echo.

:ask_title
set "TITLE="
set /p "TITLE=Baslik (kisa, ornek: Isi haritasi etiket duzeni): "
if not defined TITLE (
  echo   [!] Baslik bos olamaz - CHANGELOG'a ne degistigini yazan gercek bir baslik girin.
  goto :ask_title
)

:ask_note1
set "N1="
set /p "N1=Not 1 (ne degisti / olculen sonuc - zorunlu): "
if not defined N1 (
  echo   [!] Ilk not zorunlu. Yer tutucu notla paket uretilmiyor.
  goto :ask_note1
)

set "N2="
set /p "N2=Not 2 (opsiyonel, bos birakilabilir): "
set "N3="
set /p "N3=Not 3 (opsiyonel, bos birakilabilir): "

set "N2ARG="
if defined N2 set "N2ARG=-m "!N2!""
set "N3ARG="
if defined N3 set "N3ARG=-m "!N3!""

echo.
echo  ----------------------------------------------------------
echo   Surum artisi : !KIND!
echo   Baslik       : !TITLE!
echo   Not 1        : !N1!
if defined N2 echo   Not 2        : !N2!
if defined N3 echo   Not 3        : !N3!
echo   Yapilacak    : 8 dosyada surum senkronu + testler + yalniz Votex
echo                  derlemesi + Votex Inno setup + duman testi ^(Artemis URETILMEZ^)
echo  ----------------------------------------------------------
echo.
if defined DRY echo  [PROVA] Derleme ve yazma adimlari atlanacak.
choice /c EH /n /m "Devam edilsin mi? (E/H) "
if errorlevel 2 goto :cancelled

REM ------------------------------------------------------------
REM  4) Release
REM ------------------------------------------------------------
echo.
echo  === RELEASE BASLIYOR - uzun surebilir: Rust derlemesi + Votex setup ===
echo      (pencereyi kapatmayin; cikti asagida akar^)
echo.
call npm run release -- !KIND! --title "!TITLE!" -m "!N1!" !N2ARG! !N3ARG! --only votex !DRY!
set "RC=!ERRORLEVEL!"

set "VER="
for /f "usebackq delims=" %%v in (`node -p "require('./package.json').version"`) do set "VER=%%v"
if not defined VER (
  echo  [HATA] Surum package.json'dan okunamadi.
  goto :release_failed
)

if defined DRY (
  echo.
  if not "!RC!"=="0" (
    echo  [HATA] Prova kosturulamadi - yukaridaki satirlara bakin.
    pause
    endlocal
    exit /b 1
  )
  echo  [ok] Prova tamam - dosya yazilmadi, derleme yapilmadi.
  echo       Gercek uretim icin ayni komutu "deneme" OLMADAN calistirin.
  echo.
  pause
  endlocal
  exit /b 0
)

if not "!RC!"=="0" goto :release_failed

REM ------------------------------------------------------------
REM  5) Cikti dogrulama (surum + tek Votex paketi)
REM ------------------------------------------------------------
set "VX=KURULUM_PAKETLERI\Votex_!VER!_Kurulum.exe"
rem  Artemis paketi uretilmiyor (--only votex): AR beklenmiyor
set "MISSING="
if not exist "!VX!" set "MISSING=1"
rem  Artemis kontrolu yok
if defined MISSING (
  echo.
  echo  [HATA] Release basarili gorunuyor ama beklenen paket(ler) yok:
  echo         !VX!
  echo         (Artemis paketi bu hatta uretilmez)
  echo         Surum: !VER!
  goto :release_failed
)

echo.
echo  ==========================================================
echo   TAMAM - SURUM !VER!
echo  ==========================================================
for %%f in ("!VX!") do echo   Votex        : !VX!  - %%~zf bayt
echo   Artemis      : uretilmedi ^(--only votex^)
echo.
echo   Kullaniciya bu klasorden verin: KURULUM_PAKETLERI
echo   Kanal yayini ve guncelleme dogrulamasi release icinde yapildi.
echo.
if exist "KURULUM_PAKETLERI" start "" explorer "KURULUM_PAKETLERI"
pause
endlocal
exit /b 0

:release_failed
echo.
echo  ==========================================================
echo   [HATA] RELEASE TAMAMLANMADI  ^(surum: !VER!  cikis: !RC!^)
echo  ==========================================================
echo   Sirayla bakin:
echo     1. Yukarida ilk [HATA] satiri - asil sebep orada.
echo     2. Kurulum duman testi dustuyse: node scripts/installerSmoke.mjs --version !VER!
echo        ^(makinede paralel kurulum/kaldirma kosuyorsa once onu bitirin^)
echo     3. Hash uyusmazligi: target\release\votex-elic.exe ile
echo        modules\dft_packager\staging\VOTEX\Votex.exe ayni mi?
echo     4. Kanal dogrulamasi dustuyse: npm run release -- --channel-check-only
echo   Not: surum dosyalari coktan artirilmis olabilir; tekrar denemek icin
echo        ayni betigi calistirmayin, once yukaridaki sebebi giderin.
echo.
pause
endlocal
exit /b 1

:cancelled
echo.
echo  Iptal edildi - hicbir dosya degistirilmedi.
echo.
pause
endlocal
exit /b 0
