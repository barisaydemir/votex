#!/usr/bin/env node
/**
 * aethonInstaller.mjs — AETHON paketini GERÇEK kurulum exe'sine çevirir (Inno Setup).
 *
 * `scripts/aethonBundle.mjs` klasör paketi üretir; bu betik o klasörü tek bir
 * `AETHON_<sürüm>_Kurulum.exe` içine sarar:
 *   · dosyalar `%LOCALAPPDATA%\Programs\AETHON` altına kurulur (yönetici GEREKMEZ),
 *   · **kaldırma kaydı** yazılır (`CreateUninstallRegKey=yes` → Ayarlar > Uygulamalar),
 *   · **masaüstü kısayolu** + Başlat menüsü grubu oluşur,
 *   · sessiz kaldırıcı (`unins000.exe`) kurulur.
 *
 * Dürüstlük ve yan etki kapıları (VOTEX paketleriyle AYNI sözleşme):
 *  - sürüm YALNIZ ölçülmüş AETHON sürümünden gelir (bundle `manifest.json`);
 *    sürüm yoksa paket ÜRETİLMEZ — uydurma sürüm yazılmaz,
 *  - `SMOKETEST=1`: `[Icons]`/`[Run]` yan etkileri ATLANIR (`Check: RunSideEffects`),
 *    AppId `-SMOKE` ekiyle AYRIDIR (gerçek kaldırma kaydı ellenmez),
 *  - `--smoke` kurulumu geçici klasöre (`/DIR`) sessizce kurar, dosyaları,
 *    kaldırma kaydını ve günlüğü doğrular, kaldırır; masaüstüne sızıntı olursa
 *    paket "hazır" DENMEZ.
 *
 * Kullanım:
 *   node scripts/aethonBundle.mjs --build --smoke        ← önce klasör paketi
 *   node scripts/aethonInstaller.mjs --build --smoke     ← sonra kurulum exe'si
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { BUNDLE_FILES } from "./aethonBundle.mjs";
import { installLogProblems, logSucceeded, snapshotDir } from "./installerSmoke.mjs";
import { codeConstantNames, declaredFunctions, innoScriptProblems } from "./innoScript.js";

/** AETHON ürün kimliği — gerçek kurulumun kaldırma kaydı bunun altında. */
export const AETHON_APP_ID = "{D4B7E2A0-AE7H-4F31-B7C2-VOTEXAETH001}";

/** Kurulumda dosyaların kopyalanacağı yer (yöneticisiz, kullanıcı başına). */
export const AETHON_INSTALL_DIR = "{localappdata}\\Programs\\AETHON";

/**
 * Paket içinde kurulması ZORUNLU dosyalar — KÖKE GÖRE adlar (bundle sabit
 * listesinden). Paket kökü `AETHON/` klasörüdür; burada ad tekrar edilmez.
 */
export function requiredBundleFiles() {
  return BUNDLE_FILES.map((rel) => basename(rel)).filter((name) => name !== "manifest.json");
}

/** ISCC adayları (Inno Setup 6 kurulum yerleri). */
export function isccCandidates(env = process.env) {
  const local = env.LOCALAPPDATA ? join(env.LOCALAPPDATA, "Programs", "Inno Setup 6", "ISCC.exe") : "";
  const x86 = env["ProgramFiles(x86)"] ? join(env["ProgramFiles(x86)"], "Inno Setup 6", "ISCC.exe") : "";
  const x64 = env.ProgramFiles ? join(env.ProgramFiles, "Inno Setup 6", "ISCC.exe") : "";
  return [local, x86, x64].filter(Boolean);
}

/**
 * Masaüstü klasörü — Windows'ta OneDrive'a YÖNLENDİRİLEBİLİR.
 *
 * Ölçüldü: `{userdesktop}` kısayolu `%USERPROFILE%\Desktop` yerine shell
 * klasörüne (ör. `…\OneDrive\Masaüstü`) yazılıyor; yanlış klasöre bakan bir
 * sızıntı kontrolü kısayolu göremez. Kaynak: `User Shell Folders\Desktop`.
 */
export function desktopCandidates(env = process.env) {
  const home = env.USERPROFILE || "";
  if (!home) return [];
  return [
    join(home, "Desktop"),
    // OneDrive yönlendirmesi: dil ne olursa olsun iki yaygın ad denenir.
    join(home, "OneDrive", "Desktop"),
    join(home, "OneDrive", "Masaüstü"),
  ];
}

/** Var olan masaüstü klasörü (yoksa klasik `…\Desktop`). */
export function desktopDir(env = process.env) {
  const candidates = desktopCandidates(env);
  return candidates.find((path) => existsSync(path)) || candidates[0] || "";
}

/** İlk var olan yol (yoksa boş dize). */
export function firstExisting(paths = []) {
  for (const path of paths) {
    try {
      if (path && existsSync(path)) return path;
    } catch {
      /* atlanır */
    }
  }
  return "";
}

/** Inno için yol biçimi (ters bölü Inno'da kaçış karakteridir — ileri bölü kullan). */
export function innoPath(path) {
  return String(path ?? "").replace(/\\/g, "/");
}

/**
 * `AppId` → kaldırma kaydı anahtarı.
 *
 * ÖLÇÜLDÜ (0.2.8 kurulum günlüğü): Inno anahtarı `AppId` + `_is1` olarak yazar —
 * `…\\Uninstall\\{D4B7E2A0-…-VOTEXAETH001}-SMOKE_is1`. Fazladan kapanış parantezi
 * EKLEME (önceki varsayım `}}_is1`di ve duman testi bu yüzden kaydı bulamadı).
 */
export function uninstallKeyFor(appId = AETHON_APP_ID, hive = "HKCU") {
  return `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${appId}_is1`;
}

/** Geriye dönük biçim de denenir (başka paketlerde `}}_is1` görüldü). */
export function uninstallKeyCandidates(appId = AETHON_APP_ID, hive = "HKCU") {
  return [uninstallKeyFor(appId, hive), `${uninstallKeyFor(appId, hive)}}`];
}

/** Sürüm doğrulaması: yalnız `x.y.z` (ölçülmüş sürüm dışında bir şey yazılmaz). */
export function requireVersion(version) {
  const text = String(version ?? "").trim();
  if (!/^\d+\.\d+\.\d+$/.test(text)) {
    throw new Error(`geçersiz/ölçülmemiş sürüm: "${text}" — paket üretilmez`);
  }
  return text;
}

/**
 * Kurulum betiğini üretir (Inno Setup 6).
 *
 * `[Icons]` satırlarının HER biri `Check: RunSideEffects` taşır: duman testinde
 * kısayol yazılmaz (0.4.353'te VOTEX duman kurulumu gerçek Başlat menüsüne
 * kısayol bırakmıştı — bu kapı o vakayı kapatır).
 */
export function aethonInnoScript({ version, bundleDir, outputDir, port = 9000, apiPort = 9090 } = {}) {
  const ver = requireVersion(version);
  const bundle = innoPath(resolve(bundleDir || "."));
  const out = innoPath(resolve(outputDir || "."));
  return [
    "; AETHON — düğüm kurulum paketi (scripts/aethonInstaller.mjs üretti; elle düzenleme).",
    "; Kapılar: SMOKETEST=1 → yan etki yok (kısayol/çalıştırma/gerçek kayıt), AppId -SMOKE,",
    "; kurulum yeri /DIR ile geçici klasör. Bu satırları SİLME.",
    "",
    `#define MyAppVersion "${ver}"`,
    `#define MyMeshPort "${Number(port)}"`,
    `#define MyApiPort "${Number(apiPort)}"`,
    "",
    "[Setup]",
    "AppId={code:GetAppId}",
    // Inno zorunluluğu (derlemede ölçüldü): AppId sabit içeriyorsa dil hafızası KAPALI olmalı.
    "UsePreviousLanguage=no",
    "AppName=AETHON",
    "AppVersion={#MyAppVersion}",
    "AppPublisher=Digital Future Tech",
    "AppVerName=AETHON {#MyAppVersion}",
    `DefaultDirName=${AETHON_INSTALL_DIR}`,
    "DefaultGroupName=AETHON",
    "DisableProgramGroupPage=yes",
    `OutputDir=${out}`,
    `OutputBaseFilename=AETHON_{#MyAppVersion}_Kurulum`,
    "Compression=lzma2",
    "SolidCompression=yes",
    "WizardStyle=modern",
    // Yöneticisiz kurulum: Program Files değil, kullanıcı profili.
    "PrivilegesRequired=lowest",
    "PrivilegesRequiredOverridesAllowed=commandline",
    "ArchitecturesAllowed=x64compatible",
    "ArchitecturesInstallIn64BitMode=x64compatible",
    // KALDIRMA KAYDI: Ayarlar > Uygulamalar listesinde görünür.
    "CreateUninstallRegKey=yes",
    "UninstallDisplayName=AETHON düğümü",
    "UninstallDisplayIcon={app}\\aethon.exe",
    "CloseApplications=no",
    "RestartApplications=no",
    "",
    "[Languages]",
    'Name: "turkish"; MessagesFile: "compiler:Languages\\Turkish.isl"',
    "",
    // Masaüstü kısayolu GÖREV DEĞİL: sessiz kurulumda görev seçili gelmiyor
    // (ölçüldü: /VERYSILENT + task → masaüstünde AETHON.lnk YOK).
    "[Files]",
    `Source: "${bundle}/*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs`,
    "",
    "[Icons]",
    'Name: "{group}\\AETHON"; Filename: "{app}\\aethon.exe"; WorkingDir: "{app}"; Check: RunSideEffects',
    'Name: "{group}\\AETHON — OKU"; Filename: "{app}\\OKU.txt"; WorkingDir: "{app}"; Check: RunSideEffects',
    'Name: "{group}\\AETHON — Durdur"; Filename: "{app}\\DURDUR.cmd"; WorkingDir: "{app}"; Check: RunSideEffects',
    'Name: "{userdesktop}\\AETHON"; Filename: "{app}\\aethon.exe"; WorkingDir: "{app}"; Check: RunSideEffects',
    "",
    "[Run]",
    'Filename: "{app}\\aethon.exe"; Description: "AETHON düğümünü başlat"; Flags: nowait postinstall skipifsilent; Check: RunSideEffects',
    "",
    "[Code]",
    "{ DUMAN TESTİ kapısı — tek kaynak burasıdır. }",
    "function IsSmokeTest(): Boolean;",
    "begin",
    "  Result := ExpandConstant('{param:SMOKETEST|0}') = '1';",
    "end;",
    "",
    "{ AppId TEK kaynaktan: duman testi AYRI kimlikle kurar, gerçek kayıt ellenmez. }",
    "function GetAppId(Param: String): String;",
    "begin",
    `  if IsSmokeTest() then`,
    `    Result := '${AETHON_APP_ID}-SMOKE'`,
    "  else",
    `    Result := '${AETHON_APP_ID}';`,
    "end;",
    "",
    "{ [Icons]/[Run] yan etkileri duman testinde çalışmaz. }",
    "function RunSideEffects(): Boolean;",
    "begin",
    "  Result := not IsSmokeTest();",
    "end;",
    "",
  ].join("\r\n");
}

/** Üretilen betiğin kurulum anında patlayacak sorunları (boş dizi = temiz). */
export function innoScriptCheck(text) {
  const problems = innoScriptProblems(text);
  // Yalnız [Icons] bölümü taranır: [Tasks]/[Languages] satırları da `Name: "…"`
  // ile başlar, bölüm ayrımı yapılmazsa onlar da yanlışlıkla kapı ister.
  let section = "";
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const heading = line.match(/^\s*\[([A-Za-z]+)\]\s*$/);
    if (heading) {
      section = heading[1].toLowerCase();
      continue;
    }
    if (section !== "icons" || !/^\s*Name:\s*"/.test(line)) continue;
    if (!/Check:\s*RunSideEffects/.test(line)) {
      problems.push(`[Icons] satırı yan etki kapısı taşımıyor: ${line.trim()}`);
    }
  }
  return problems;
}

/** Duman kurulumu argümanları (dizi — kabuk yok: `/SMOKETEST=1` yola çevrilmez). */
export function smokeInstallArgs({ dir, log }) {
  return [
    "/CURRENTUSER",
    "/VERYSILENT",
    "/SUPPRESSMSGBOXES",
    "/NORESTART",
    "/SP-",
    "/NOICONS",
    '/TASKS=""',
    `/DIR=${dir}`,
    `/LOG=${log}`,
    "/SMOKETEST=1",
  ];
}

/** Duman hükmü: çıkış 0 · her dosya · günlük başarı · kısayol sızıntısı yok. */
export function installVerdict({ exitCode = 0, files = [], expected = [], logText = "", leakedIcons = [], registryWritten = true } = {}) {
  const missing = expected.filter((rel) => !files.includes(rel));
  const fatal = installLogProblems(logText);
  if (Number(exitCode) !== 0) return { ok: false, reason: `kurulum çıkış kodu ${exitCode}`, missing, fatal };
  if (missing.length) return { ok: false, reason: `beklenen dosya yok: ${missing.join(", ")}`, missing, fatal };
  if (fatal.length) return { ok: false, reason: `günlükte hata: ${fatal[0]}`, missing, fatal };
  if (!logSucceeded(logText)) return { ok: false, reason: "günlükte başarı satırı yok", missing, fatal };
  if (leakedIcons.length) return { ok: false, reason: `kısayol sızdı: ${leakedIcons.join(", ")}`, missing, fatal };
  if (!registryWritten) return { ok: false, reason: "kaldırma kaydı yazılmadı (SMOKE kimliği bulunamadı)", missing, fatal };
  return { ok: true, reason: null, missing, fatal };
}

function registryExists(key) {
  if (process.platform !== "win32") return false;
  try {
    execFileSync("reg", ["query", key], { stdio: "ignore", windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

function sha256Of(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** Paketi derler; betik hatalıysa ISCC koşmaz. */
export function compileInstaller({ issText, version, outputDir, iscc = "" }) {
  const problems = innoScriptCheck(issText);
  if (problems.length) throw new Error(`kurulum betiği hatalı:\n${problems.join("\n")}`);
  const compiler = iscc || firstExisting(isccCandidates());
  if (!compiler) throw new Error("Inno Setup (ISCC.exe) bulunamadı — paket ÜRETİLMEDİ");
  mkdirSync(outputDir, { recursive: true });
  const workDir = join(tmpdir(), "aethon-iss");
  mkdirSync(workDir, { recursive: true });
  const issPath = join(workDir, "AETHON.iss");
  writeFileSync(issPath, issText, "utf8");
  let compileOutput = "";
  try {
    compileOutput = execFileSync(compiler, [`/DMyAppVersion=${requireVersion(version)}`, issPath], { encoding: "utf8" });
  } catch (error) {
    const text = `${error?.stdout ?? ""}${error?.stderr ?? ""}`;
    throw new Error(`ISCC başarısız — paket ÜRETİLMEDİ\n${String(text).split(/\r?\n/).slice(-8).join("\n")}`);
  }
  const artifact = join(outputDir, `AETHON_${requireVersion(version)}_Kurulum.exe`);
  if (!existsSync(artifact)) {
    throw new Error(`ISCC çıktı vermedi — beklenen dosya yok: ${artifact}\n${String(compileOutput).slice(-400)}`);
  }
  return { artifact, bytes: statSync(artifact).size, sha256: sha256Of(artifact), issPath };
}

/**
 * Kurulum exe'sini GEÇİCİ klasöre kurar, doğrular, kaldırır.
 * Masaüstü ve gerçek kaldırma kaydı ÖNCE/SONRA karşılaştırılır (sızıntı kapısı).
 */
export async function smokeInstaller(exePath, { root = process.cwd(), keep = false } = {}) {
  const dir = join(root, ".tmp-smoke-aethon");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const log = join(dir, "install.log");
  const desktopBefore = desktopCandidates().map((path) => ({ path, dump: snapshotDir(path) }));
  const realKey = uninstallKeyFor(AETHON_APP_ID);
  const realKeyBefore = uninstallKeyCandidates(AETHON_APP_ID).some((key) => registryExists(key));

  let exitCode = 0;
  try {
    execFileSync(exePath, smokeInstallArgs({ dir, log }), { stdio: "ignore", windowsHide: true });
  } catch (error) {
    exitCode = Number(error?.status) || 1;
  }

  const expected = [...requiredBundleFiles(), "unins000.exe"];
  const files = readdirSync(dir).filter((name) => !name.endsWith(".log"));
  const logText = existsSync(log) ? readFileSync(log, "utf8") : "";
  const registryWritten = uninstallKeyCandidates(`${AETHON_APP_ID}-SMOKE`).some((key) => registryExists(key));
  // Her masaüstü adayı ayrı izlenir: yönlendirilmiş masaüstü (OneDrive) de
  // sızıntı sayılır — yalnız `…\Desktop`a bakmak kısayolu göremezdi.
  const leakedIcons = desktopBefore
    .filter((entry) => entry.dump !== snapshotDir(entry.path))
    .map((entry) => entry.path);

  const verdict = installVerdict({ exitCode, files, expected, logText, leakedIcons, registryWritten });

  const uninstaller = join(dir, "unins000.exe");
  let uninstallOk = false;
  if (existsSync(uninstaller)) {
    try {
      execFileSync(uninstaller, ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"], { stdio: "ignore", windowsHide: true });
      uninstallOk = !existsSync(join(dir, "aethon.exe"));
    } catch {
      uninstallOk = false;
    }
  }
  const realKeyAfter = uninstallKeyCandidates(AETHON_APP_ID).some((key) => registryExists(key));
  if (realKeyAfter !== realKeyBefore) {
    verdict.ok = false;
    verdict.reason = `gerçek kaldırma kaydı değişti: ${realKey}`;
  }
  if (!keep) rmSync(dir, { recursive: true, force: true });
  return { ...verdict, exitCode, files, uninstallOk, registryWritten, realKeyTouched: realKeyAfter !== realKeyBefore, dir, log };
}

/** Bundle manifestinden ÖLÇÜLMÜŞ sürüm (yoksa boş dize — uydurma yok). */
export function bundleVersion(bundleDir) {
  try {
    const manifest = JSON.parse(readFileSync(join(bundleDir, "manifest.json"), "utf8"));
    return String(manifest?.version || "").trim();
  } catch {
    return "";
  }
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const args = process.argv.slice(2);
  const argOf = (name, fallback = "") => {
    const index = args.indexOf(name);
    return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
  };
  if (!args.includes("--build")) {
    console.log("AETHON kurulum paketi — kullanım:");
    console.log("  node scripts/aethonInstaller.mjs --build [--bundle ./AETHON-PAKET/AETHON] [--out ./AETHON-PAKET] [--smoke]");
    console.log("  Önce klasör paketi gerekir: node scripts/aethonBundle.mjs --build --smoke");
    process.exitCode = 0;
  } else {
    const bundleDir = resolve(argOf("--bundle", join(process.cwd(), "AETHON-PAKET", "AETHON")));
    const outputDir = resolve(argOf("--out", join(process.cwd(), "AETHON-PAKET")));
    const version = argOf("--version", bundleVersion(bundleDir));
    const missing = requiredBundleFiles().filter((rel) => !existsSync(join(bundleDir, rel)));
    if (missing.length) {
      console.error(`✗ paket eksik — ${missing.join(", ")} (önce: node scripts/aethonBundle.mjs --build --smoke)`);
      process.exitCode = 2;
    } else if (!/^\d+\.\d+\.\d+$/.test(version)) {
      console.error("✗ AETHON sürümü ölçülemedi (bundle manifest.json boş) — --version ile ölçülmüş sürüm ver");
      process.exitCode = 2;
    } else {
      const issText = aethonInnoScript({ version, bundleDir, outputDir, port: Number(argOf("--port", "9000")), apiPort: Number(argOf("--api", "9090")) });
      const problems = innoScriptCheck(issText);
      if (problems.length) {
        console.error(`✗ kurulum betiği hatalı — paket ÜRETİLMEDİ:\n${problems.join("\n")}`);
        process.exitCode = 2;
      } else {
        const built = compileInstaller({ issText, version, outputDir });
        console.log(`✅ AETHON kurulum paketi: ${built.artifact}`);
        console.log(`   sürüm: ${version} · ${built.bytes} B · sha256 ${built.sha256.slice(0, 16)}…`);
        if (args.includes("--smoke")) {
          const smoke = await smokeInstaller(built.artifact, { root: process.cwd() });
          console.log(`   duman: ${smoke.ok ? "✅" : "❌"} ${smoke.ok ? "kuruldu · kaldırma kaydı yazıldı · kısayol yazılmadı · kaldırıldı" : smoke.reason}`);
          if (!smoke.ok) {
            console.error(`   günlük: ${smoke.log}`);
            process.exitCode = 1;
          }
        }
      }
    }
  }
}
