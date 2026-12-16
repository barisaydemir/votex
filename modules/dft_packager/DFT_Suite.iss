; DFT Suite — tek Setup.exe (kullanıcı sadece bunu çalıştırır)
; Derleme: build_single_setup.py → ISCC
;
; Ayrıcalık modeli: PrivilegesRequired=admin + makine-başı {autopf} kurulum.
; TEK istisna duman testidir (`/CURRENTUSER /SMOKETEST=1`, yalnız komut
; satırından): o modda her şey /DIR ile verilen geçici klasörde kalır ve
; süreç kapatma/eski kaldırma/runtime adımları koşmaz (bkz. [Code]).
; Bu ikisi birlikte tutarlıdır: yönetici modunda kurulan dosyalar her kullanıcının
; erişebileceği ortak Program Files konumuna yazılır. Eski model (admin + {localappdata})
; yönetici hesabının kendi profiline kuruyordu; normal kullanıcı uygulamayı göremezdi.

#define MyAppName "DFT Suite"
#define MyAppVersion "0.4.908"
#define MyAppPublisher "Digital Future Tech"
#define MyAppURL "https://digitalfuture.tech"

[Setup]
; AppId sabitten gelir: duman testi AYRI kimlikle kurar, gerçek kurulumun
; kaldırma kaydı (Add/Remove) ne yazılır ne silinir.
AppId={code:GetAppId}
; AppId sabit içerdiği için zorunlu (tek dil var — davranış değişmez).
UsePreviousLanguage=no
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
DefaultDirName={autopf}\DFT_Suite
; Eski per-user kurulumun HKCU AppDir kaydı yeni makine-başı kurulumu eski
; konuma çekmesin: hedef her zaman {autopf}.
UsePreviousAppDir=no
DefaultGroupName=DFT Suite
DisableProgramGroupPage=yes
OutputDir=dist
OutputBaseFilename=DFT_Suite_Setup_0.4.908
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\VOTEX\Votex.exe
; Duman testi yönetici olmayan modda koşabilsin (UAC istemi olmadan);
; sihirbazdan seçilemez, normal kurulum admin olarak devam eder.
PrivilegesRequiredOverridesAllowed=commandline
InfoBeforeFile=staging\INFO_BEFORE.txt
DisableWelcomePage=no
; Yükseltmede VOTEX ve hesap motorunun dosya kilitlerini Inno Setup Restart Manager ile kapat.
; VOTEX doğrudan staging\VOTEX içinden tek kez kurulur; nested Tauri setup kullanılmaz.
CloseApplications=yes
CloseApplicationsFilter=Votex.exe,VotexProb.exe
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Masaüstü kısayolları"; GroupDescription: "Ek görevler:"; Flags: checkedonce

[Files]
; --- Runtimes (kurulum sırasında sessiz çalıştırılır) ---
Source: "staging\runtimes\*"; DestDir: "{tmp}\dft_runtimes"; Flags: ignoreversion recursesubdirs createallsubdirs

; --- VOTEX uygulama (makine-başı: {autopf}) ---
Source: "staging\VOTEX\*"; DestDir: "{code:AppRoot}\VOTEX"; Flags: ignoreversion recursesubdirs createallsubdirs

; --- DTA uygulama (Python yığını, makine-başı: {autopf}) ---
Source: "staging\DTA\*"; DestDir: "{code:AppRoot}\DerinTaramaAsistan"; Flags: ignoreversion recursesubdirs createallsubdirs

; Kısayollar da bir YAN ETKİDİR: duman testinde (SMOKETEST=1) yazılmaz. `/NOICONS`
; yalnız sihirbazın grup görevini kapatır, açık {group}/{autodesktop} girdilerini
; DURDURMAZ — ölçüldü (0.4.353): duman kurulumu gerçek Başlat menüsüne ulaşan
; bir kısayol bıraktı ve paket kanala yazılmadı. Yeni [Icons] satırı eklerken
; `Check: RunSideEffects` yaz; `scripts/installerScript.test.js` bunu kilitler.
[Icons]
Name: "{group}\VOTEX"; Filename: "{code:AppRoot}\VOTEX\Votex.exe"; WorkingDir: "{code:AppRoot}\VOTEX"; Check: RunSideEffects
Name: "{group}\Derin Tarama Asistan"; Filename: "{code:AppRoot}\DerinTaramaAsistan\baslat.vbs"; WorkingDir: "{code:AppRoot}\DerinTaramaAsistan"; Check: RunSideEffects
Name: "{autodesktop}\VOTEX"; Filename: "{code:AppRoot}\VOTEX\Votex.exe"; Tasks: desktopicon; Check: RunSideEffects
Name: "{autodesktop}\Derin Tarama Asistan"; Filename: "{code:AppRoot}\DerinTaramaAsistan\baslat.vbs"; Tasks: desktopicon; Check: RunSideEffects

[Run]
; VC++
Filename: "{tmp}\dft_runtimes\VC_redist.x64.exe"; Parameters: "/install /quiet /norestart"; StatusMsg: "VC++ kuruluyor…"; Flags: waituntilterminated skipifdoesntexist; Check: RunSideEffects

; WebView2
Filename: "{tmp}\dft_runtimes\MicrosoftEdgeWebView2RuntimeInstallerX64.exe"; Parameters: "/silent /install"; StatusMsg: "WebView2 kuruluyor…"; Flags: waituntilterminated skipifdoesntexist; Check: RunSideEffects

; Node.js (VOTEX)
Filename: "msiexec.exe"; Parameters: "/i ""{tmp}\dft_runtimes\node-lts-x64.msi"" /qn /norestart"; StatusMsg: "Node.js kuruluyor (VOTEX)…"; Flags: waituntilterminated skipifdoesntexist; Check: RunSideEffects

; Rust (VOTEX)
Filename: "{tmp}\dft_runtimes\rustup-init.exe"; Parameters: "-y --default-toolchain stable"; StatusMsg: "Rust kuruluyor (VOTEX)…"; Flags: waituntilterminated skipifdoesntexist; Check: RunSideEffects

; Ayar yaz
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{tmp}\dft_runtimes\write_settings.ps1"""; StatusMsg: "Ayarlar…"; Flags: waituntilterminated skipifdoesntexist runhidden; Check: RunSideEffects

; DTA paketleri gömülü Python'a (venv yok) — VoteX'e dokunmaz
Filename: "{code:AppRoot}\DerinTaramaAsistan\runtime\python312-amd64\python.exe"; Parameters: """{code:AppRoot}\DerinTaramaAsistan\launcher.py"" --silent-setup"; WorkingDir: "{code:AppRoot}\DerinTaramaAsistan"; StatusMsg: "Derin Tarama Asistan hazırlanıyor…"; Flags: waituntilterminated skipifdoesntexist; Check: RunSideEffects

Filename: "{code:AppRoot}\VOTEX\Votex.exe"; Description: "VOTEX'i aç"; Flags: nowait postinstall skipifsilent skipifdoesntexist

[Code]
const
  LegacyVotexDir = 'Programs\VOTEX';
  LegacySuiteDir = 'Programs\DFT_Suite';

{ DUMAN TESTİ kapısı: `SMOKETEST=1` kurulumu geçici klasöre yapar;
  runtime/eski-kaldırıcı/süreç adımları koşmaz. Tek kaynak burasıdır. }
function IsSmokeTest(): Boolean;
begin
  Result := ExpandConstant('{param:SMOKETEST|0}') = '1';
end;

{ AppId TEK kaynaktan gelir: duman testi ayrı kimlikle kurar, gerçek
  kurulumun kaldırma kaydı (Add/Remove) ne yazılır ne silinir. }
function GetAppId(Param: String): String;
begin
  if IsSmokeTest() then
    Result := '{A7E3C2B1-DFT1-4E8A-9F01-VOTEXDTA0001}-SMOKE'
  else
    // Kapanış parantezi İKİ tane: mevcut paketlerin AppId'si bu (kaldırma
    // kaydının adı); değiştirmek kurulu kullanıcıların kaydını ikiye böler.
    Result := '{A7E3C2B1-DFT1-4E8A-9F01-VOTEXDTA0001}}';
end;

// Kurulum kökü: normal kurulumda autopf (makine-başı); duman testinde
// /DIR ile verilen geçici klasör, yani gerçek kuruluma dokunulmaz.
// (Süslü parantezli yorum içine sabit yazma: ilk kapanış parantezi yorumu
// bitirir — bu yüzden bu blok // ile yazılır.)
function AppRoot(Param: String): String;
begin
  if IsSmokeTest() then
    Result := ExpandConstant('{app}')
  else
    Result := ExpandConstant('{autopf}');
end;

{ [Run] yan etkileri (runtime, ayar, DTA hazırlık) duman testinde çalışmaz. }
function RunSideEffects(): Boolean;
begin
  Result := not IsSmokeTest();
end;

// Eski per-user kurulum konumları (localappdata) ve yeni makine-başı konum.
// Eski kaldırıcılar mevcutsa sessiz çalıştır; başarısız olsa da kurulum devam eder.
function RunSilentUninstaller(const Uninstaller, Parameters: String): Boolean;
var
  ResultCode: Integer;
begin
  Result := True;
  if not FileExists(Uninstaller) then
    exit;

  Log(Format('Eski kurulum kaldırılıyor: %s', [Uninstaller]));
  if not Exec(Uninstaller, Parameters, '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
  begin
    Result := False;
    Log(Format('Kaldırıcı başlatılamadı (%d): %s', [ResultCode, Uninstaller]));
  end
  else if ResultCode <> 0 then
  begin
    Result := False;
    Log(Format('Kaldırıcı başarısız (%d): %s', [ResultCode, Uninstaller]));
  end;
end;

procedure RunLegacyUninstallers();
var
  LocalBase: String;
  FilesBase: String;
begin
  // Eski per-user kurulumlar (0.4.96 oncesi): localappdata\Programs\...
  LocalBase := ExpandConstant('{localappdata}');
  RunSilentUninstaller(LocalBase + '\' + LegacyVotexDir + '\uninstall.exe', '/S');
  RunSilentUninstaller(LocalBase + '\' + LegacySuiteDir + '\unins000.exe', '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART');

  // Onceki makine-basi kurulum (varsa): Program Files\DFT_Suite
  FilesBase := ExpandConstant('{autopf}');
  RunSilentUninstaller(FilesBase + '\DFT_Suite\unins000.exe', '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Result := '';
  NeedsRestart := False;

  { DUMAN TESTİ: süreç kapatılmaz, eski kurulum kaldırılmaz — kullanıcının
    gerçek VOTEX/DTA kurulumu ve verileri ellenmez. }
  if IsSmokeTest() then
    exit;

  { Sadece VOTEX sürecini kapat; kullanıcı verilerine dokunma. }
  Exec(ExpandConstant('{cmd}'), '/C taskkill /F /IM Votex.exe', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);

  { Eski kaldırıcı kilitli/eksik olsa bile yeni paket kurulabilir.
    Kaldırma yalnızca temizlik kolaylığıdır; hata kurulumu durdurmaz. }
  RunLegacyUninstallers();
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := False;
end;
