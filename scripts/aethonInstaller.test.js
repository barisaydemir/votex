/**
 * aethonInstaller.test.js — AETHON kurulum exe'sinin saf kararları.
 *
 * Ölçülen iddialar:
 *  - sürüm ölçülmemişse paket ÜRETİLMEZ (uydurma sürüm yok),
 *  - üretilen Inno betiği kurulum anında patlayacak sabit içermez,
 *  - HER [Icons] satırı yan etki kapısı (`Check: RunSideEffects`) taşır,
 *  - SMOKETEST ayrı AppId kullanır (gerçek kaldırma kaydı ellenmez),
 *  - duman argümanları dizi (kabuk yok) ve `/SMOKETEST=1` taşır,
 *  - duman hükmü beş şart ister; kısayol sızıntısı veya kayıt yoksa "kuruldu" DEMEZ.
 */
import { describe, expect, it } from "vitest";

import {
  AETHON_APP_ID,
  AETHON_INSTALL_DIR,
  aethonInnoScript,
  desktopCandidates,
  desktopDir,
  innoPath,
  innoScriptCheck,
  installVerdict,
  requiredBundleFiles,
  requireVersion,
  smokeInstallArgs,
  uninstallKeyFor,
} from "./aethonInstaller.mjs";

const BASE = { version: "0.2.8", bundleDir: "D:\\votex_Artemis\\AETHON-PAKET\\AETHON", outputDir: "D:\\votex_Artemis\\AETHON-PAKET" };

describe("requireVersion", () => {
  it("ölçülmemiş/bozuk sürümde paket üretmez", () => {
    expect(() => requireVersion("")).toThrow(/ölçülmemiş/);
    expect(() => requireVersion("0.2")).toThrow(/geçersiz/);
    expect(requireVersion(" 0.2.8 ")).toBe("0.2.8");
  });
});

describe("aethonInnoScript", () => {
  const text = aethonInnoScript(BASE);

  it("sürümü, kurulum yerini ve kaldırma kaydını yazar", () => {
    expect(text).toContain('#define MyAppVersion "0.2.8"');
    expect(text).toContain(`DefaultDirName=${AETHON_INSTALL_DIR}`);
    expect(text).toContain("CreateUninstallRegKey=yes");
    expect(text).toContain("AppId={code:GetAppId}");
    expect(text).toContain("PrivilegesRequired=lowest");
  });

  it("masaüstü kısayolu KOŞULSUZ tanımlanır (görev değil — sessiz kurulumda seçili gelmiyordu)", () => {
    const iconLines = text.split(/\r?\n/).filter((line) => line.includes("{userdesktop}"));
    expect(iconLines).toHaveLength(1);
    expect(iconLines[0]).not.toContain("Tasks:");
    expect(text).not.toContain("[Tasks]");
  });

  it("kurulum anında patlayacak sabit/kod sorunu YOK", () => {
    expect(innoScriptCheck(text)).toEqual([]);
    expect(innoScriptCheck(text).join("|")).not.toContain("userprofile");
  });

  it("AppId duman testinde -SMOKE kimliğine döner (gerçek kayıt ellenmez)", () => {
    expect(text).toContain(`Result := '${AETHON_APP_ID}-SMOKE'`);
    expect(text).toContain(`Result := '${AETHON_APP_ID}';`);
  });

  it("ISCC yolları ileri bölüyle yazılır (ters bölü Inno'da kaçış)", () => {
    expect(innoPath(BASE.bundleDir)).toBe("D:/votex_Artemis/AETHON-PAKET/AETHON");
    expect(text).toContain('Source: "D:/votex_Artemis/AETHON-PAKET/AETHON/*"');
  });

  it("[Tasks]/[Languages] satırları kapı istemez (bölüm ayrımı)", () => {
    expect(innoScriptCheck(text).join("|")).not.toContain("desktopicon");
    expect(innoScriptCheck(text).join("|")).not.toContain("turkish");
  });

  it("kısayol kapısı eksik satırı yakalar", () => {
    const broken = text.replace('Name: "{group}\\AETHON"; Filename: "{app}\\aethon.exe"; WorkingDir: "{app}"; Check: RunSideEffects', 'Name: "{group}\\AETHON"; Filename: "{app}\\aethon.exe"');
    expect(innoScriptCheck(broken).join("|")).toContain("[Icons] satırı");
  });

  it("sürüm yoksa betik üretmez", () => {
    expect(() => aethonInnoScript({ ...BASE, version: "" })).toThrow(/sürüm/);
  });
});

describe("desktopCandidates / desktopDir", () => {
  it("yönlendirilmiş (OneDrive) masaüstünü de aday sayar", () => {
    const list = desktopCandidates({ USERPROFILE: "C:\\Users\\x" });
    expect(list.join("|")).toContain("Desktop");
    expect(list.join("|")).toContain("OneDrive");
    expect(desktopCandidates({})).toEqual([]);
  });

  it("boş olmayan bir masaüstü yolu döner", () => {
    expect(desktopDir({ USERPROFILE: "C:\\Users\\x" })).toContain("Desktop");
    expect(desktopDir({})).toBe("");
  });
});

describe("uninstallKeyFor", () => {
  it("ÖLÇÜLEN biçim: AppId + `_is1` (fazladan parantez yok)", () => {
    expect(uninstallKeyFor("{ABC}")).toBe("HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{ABC}_is1");
    expect(uninstallKeyFor(AETHON_APP_ID)).toContain("VOTEXAETH001}_is1");
    expect(uninstallKeyFor(`${AETHON_APP_ID}-SMOKE`)).toContain("VOTEXAETH001}-SMOKE_is1");
  });
});

describe("smokeInstallArgs", () => {
  it("geçici klasör + SMOKETEST + kısayolsuz sessiz kurulum", () => {
    const args = smokeInstallArgs({ dir: "C:\\tmp\\x", log: "C:\\tmp\\x\\i.log" });
    expect(Array.isArray(args)).toBe(true);
    expect(args).toContain("/SMOKETEST=1");
    expect(args).toContain("/DIR=C:\\tmp\\x");
    expect(args).toContain("/NOICONS");
    expect(args).toContain("/CURRENTUSER");
    expect(args.filter((a) => a.startsWith("/TASKS="))).toHaveLength(1);
  });
});

describe("installVerdict", () => {
  const expected = requiredBundleFiles().map((rel) => rel.split("/").pop());
  const good = { exitCode: 0, files: [...expected, "unins000.exe"], expected, logText: "Installation process succeeded.", leakedIcons: [], registryWritten: true };

  it("temiz kurulum → kuruldu", () => {
    expect(installVerdict(good).ok).toBe(true);
  });

  it("kısayol sızıntısı veya kayıt yoksa 'kuruldu' DEMEZ", () => {
    expect(installVerdict({ ...good, leakedIcons: ["masaüstü değişti"] }).reason).toContain("kısayol sızdı");
    expect(installVerdict({ ...good, registryWritten: false }).reason).toContain("kaldırma kaydı");
  });

  it("eksik dosya / çıkış kodu / günlük hatası ayrı sebepler", () => {
    expect(installVerdict({ ...good, files: ["aethon.exe"] }).reason).toContain("beklenen dosya yok");
    expect(installVerdict({ ...good, exitCode: 3 }).reason).toContain("çıkış kodu 3");
    expect(installVerdict({ ...good, logText: "Runtime error: Unknown constant" }).reason).toContain("günlükte hata");
  });
});

describe("requiredBundleFiles", () => {
  it("manifest dışındaki tüm paket dosyalarını kurar (paket köküne göre adlar)", () => {
    const files = requiredBundleFiles();
    expect(files).toContain("aethon.exe");
    expect(files).toContain("BASLAT.cmd");
    expect(files.join("|")).not.toContain("manifest.json");
    expect(files.join("|")).not.toContain("AETHON/");
  });
});
