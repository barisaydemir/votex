; VotexArtemis — bağımsız kurulum (kullanıcı sadece bunu çalıştırır)
; Derleme: build_single_setup.py --artemis → ISCC
;
; Ayrı program sözleşmesi:
;   • Kendi AppId'si ve {autopf}\VotexArtemis klasörü vardır; mevcut
;     DFT_Suite / VOTEX / DerinTaramaAsistan kurulumlarına DOKUNMAZ.
;   • Eski kurulum kaldırıcılarını çalıştırmaz, süreç kapatmaz
;     (yalnız kendi VotexArtemis.exe sürecini kapatır).
;   • Runtime'lar (VC++/WebView2/Node/Rust) sistemde yoksa sessiz kurulur;
;     varsa atlanır (Pascal kodundaki HasX kontrolleri).
;   • Kullanıcı verileri %APPDATA%\VotexArtemis altında ayrık tutulur.

#define MyAppName "VotexArtemis"
#define MyAppVersion "0.4.396"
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
DefaultDirName={autopf}\VotexArtemis
UsePreviousAppDir=no
DefaultGroupName=VotexArtemis
DisableProgramGroupPage=yes
OutputDir=dist
OutputBaseFilename=VotexArtemis_Setup_0.4.396
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\VotexArtemis.exe
; Duman testi yönetici olmayan modda koşabilsin (UAC istemi olmadan);
; sihirbazdan seçilemez, normal kurulum admin olarak devam eder.
PrivilegesRequiredOverridesAllowed=commandline
InfoBeforeFile=staging_artemis\INFO_BEFORE.txt
DisableWelcomePage=no
; Yalnız kendi sürecini kapatır — Votex.exe'ye dokunmaz.
CloseApplications=yes
CloseApplicationsFilter=VotexArtemis.exe
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

; Autostart görevi işaretliyse Run kaydı yazılır (motor başlangıçta otomatik)
[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "VotexProbEngine"; ValueData: """{app}\VotexProb.exe"""; Flags: uninsdeletevalue; Tasks: autostartprob

[Tasks]
Name: "desktopicon"; Description: "Masaüstü kısayolu"; GroupDescription: "Ek görevler:"; Flags: checkedonce
Name: "autostartprob"; Description: "Hesap motorunu (VotexProb.exe) Windows başlangıcında otomatik çalıştır"; GroupDescription: "Motor:"; Flags: unchecked

[Files]
; --- Runtimes (Pascal kodunda varlık kontrolüyle koşullu kurulur) ---
Source: "staging_artemis\runtimes\*"; DestDir: "{tmp}\artemis_runtimes"; Flags: ignoreversion recursesubdirs createallsubdirs

; --- VotexArtemis uygulaması (ayrı klasör; DFT_Suite ile çakışmaz) ---
Source: "staging_artemis\VotexArtemis\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

; --- Hesap motoru (DTA yok; VotexProb.exe 18766 portunu kullanır) ---
Source: "staging_artemis\ProbEngine\*"; DestDir: "{app}"; Flags: ignoreversion

; Kısayollar da bir YAN ETKİDİR: duman testinde (SMOKETEST=1) yazılmaz. `/NOICONS`
; yalnız sihirbazın grup görevini kapatır, açık {group}/{autodesktop} girdilerini
; DURDURMAZ. Yeni [Icons] satırı eklerken `Check: RunSideEffects` yaz —
; `scripts/installerScript.test.js` bunu kilitler.
[Icons]
Name: "{group}\VotexArtemis"; Filename: "{app}\VotexArtemis.exe"; WorkingDir: "{app}"; Check: RunSideEffects
Name: "{autodesktop}\VotexArtemis"; Filename: "{app}\VotexArtemis.exe"; WorkingDir: "{app}"; Tasks: desktopicon; Check: RunSideEffects
Name: "{group}\VotexProb Hesap Motoru"; Filename: "{app}\VotexProb.exe"; WorkingDir: "{app}"; Tasks: autostartprob; Check: RunSideEffects

[Run]
; VC++ — yalnız eksikse
Filename: "{tmp}\artemis_runtimes\VC_redist.x64.exe"; Parameters: "/install /quiet /norestart"; StatusMsg: "VC++ kuruluyor…"; Flags: waituntilterminated skipifdoesntexist; Check: RunSideEffects

; WebView2 — yalnız eksikse
Filename: "{tmp}\artemis_runtimes\MicrosoftEdgeWebView2RuntimeInstallerX64.exe"; Parameters: "/silent /install"; StatusMsg: "WebView2 kuruluyor…"; Flags: waituntilterminated skipifdoesntexist; Check: RunSideEffects

; Node.js — yalnız eksikse
Filename: "msiexec.exe"; Parameters: "/i ""{tmp}\artemis_runtimes\node-lts-x64.msi"" /qn /norestart"; StatusMsg: "Node.js kuruluyor…"; Flags: waituntilterminated skipifdoesntexist; Check: RunSideEffects

; Rust — yalnız eksikse
Filename: "{tmp}\artemis_runtimes\rustup-init.exe"; Parameters: "-y --default-toolchain stable"; StatusMsg: "Rust kuruluyor…"; Flags: waituntilterminated skipifdoesntexist; Check: RunSideEffects

Filename: "{app}\VotexArtemis.exe"; Description: "VotexArtemis'i aç"; Flags: nowait postinstall skipifsilent skipifdoesntexist

[Code]
function HasVCRedist(): Boolean;
begin
  Result := RegKeyExists(HKEY_LOCAL_MACHINE,
    'SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64');
end;

function HasWebView2(): Boolean;
var
  Ver: String;
begin
  Result := RegQueryStringValue(HKEY_LOCAL_MACHINE,
    'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'pv', Ver)
    or RegQueryStringValue(HKEY_CURRENT_USER,
    'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'pv', Ver);
end;

function HasNode(): Boolean;
begin
  Result := DirExists(ExpandConstant('{pf}\nodejs'))
    or RegKeyExists(HKEY_LOCAL_MACHINE, 'SOFTWARE\Node.js');
end;

function HasRust(): Boolean;
begin
  // Kullanıcı profili Inno sabitiyle DEĞİL ortam değişkeniyle okunur:
  // tanımsız bir sabit kurulumda "Unknown constant" hatası verir.
  Result := DirExists(ExpandConstant('{%USERPROFILE}\.cargo\bin'))
    and FileExists(ExpandConstant('{%USERPROFILE}\.cargo\bin\rustc.exe'));
end;

{ DUMAN TESTİ kapısı: `SMOKETEST=1` kurulumu geçici klasöre yapar;
  runtime kurulumları ve süreç kapatma atlanır. Tek kaynak burasıdır. }
function IsSmokeTest(): Boolean;
begin
  Result := ExpandConstant('{param:SMOKETEST|0}') = '1';
end;

{ AppId TEK kaynaktan gelir: duman testi ayrı kimlikle kurar, gerçek
  kurulumun kaldırma kaydı (Add/Remove) ne yazılır ne silinir. }
function GetAppId(Param: String): String;
begin
  if IsSmokeTest() then
    Result := '{B8F4D3C2-ART2-5F9B-A012-VOTEXART0002}-SMOKE'
  else
    // Kapanış parantezi İKİ tane: mevcut paketlerin AppId'si bu (kaldırma
    // kaydının adı); değiştirmek kurulu kullanıcıların kaydını ikiye böler.
    Result := '{B8F4D3C2-ART2-5F9B-A012-VOTEXART0002}}';
end;

{ [Run] yan etkileri (runtime kurulumları) duman testinde çalışmaz. }
function RunSideEffects(): Boolean;
begin
  Result := not IsSmokeTest();
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Result := '';
  NeedsRestart := False;
  { DUMAN TESTİ: çalışan uygulama kapatılmaz. }
  if IsSmokeTest() then
    exit;

  // Yalnız kendi süreci; Votex.exe/DTA süreçlerine dokunulmaz.
  Exec(ExpandConstant('{cmd}'), '/C taskkill /F /IM VotexArtemis.exe', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec(ExpandConstant('{cmd}'), '/C taskkill /F /IM VotexProb.exe', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
  NodeMsi, RustInit: String;
begin
  if CurStep <> ssPostInstall then
    exit;

  { DUMAN TESTİ: runtime'lar (VC++/WebView2/Node/Rust) kurulmaz —
    sistem değişmez, ölçüm yalnız paketin kendisini sınar. }
  if IsSmokeTest() then
    exit;

  // [Run] girdileri koşulsuz listelendiği için koşullu çalıştırma burada yapılır.
  NodeMsi := ExpandConstant('{tmp}\artemis_runtimes\node-lts-x64.msi');
  RustInit := ExpandConstant('{tmp}\artemis_runtimes\rustup-init.exe');

  if not HasVCRedist() then
    Exec(ExpandConstant('{tmp}\artemis_runtimes\VC_redist.x64.exe'),
      '/install /quiet /norestart', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);

  if not HasWebView2() then
    Exec(ExpandConstant('{tmp}\artemis_runtimes\MicrosoftEdgeWebView2RuntimeInstallerX64.exe'),
      '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);

  if (not HasNode()) and FileExists(NodeMsi) then
    Exec('msiexec.exe', '/i "' + NodeMsi + '" /qn /norestart', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);

  if (not HasRust()) and FileExists(RustInit) then
    Exec(RustInit, '-y --default-toolchain stable', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;
