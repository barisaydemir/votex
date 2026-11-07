/**
 * installerScript.test.js — kurulum betiklerindeki Inno Setup sabitleri.
 *
 * Neden: tanımsız bir sabit (ör. `{userprofile}`) DERLEMEDE değil KURULUM
 * SIRASINDA patlar — kullanıcı "Runtime error: Internal error: Unknown
 * constant 'userprofile'" görür ve kurulum yarıda kalır. Bu yüzden 0.4.333
 * Artemis paketi kurulamadı. Kullanıcı profili Inno'da `{%USERPROFILE}`
 * (ortam değişkeni) ile okunur.
 *
 * Kural: .iss dosyalarında süslü parantez içindeki sabit adları yalnız
 * aşağıdaki listeden olabilir. Ortam değişkeni (`{%AD}`) ve ön-işlemci
 * tanımı (`{#Ad}`) ayrı sözdizimidir, bu taramaya girmez.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  KNOWN_INNO_CONSTANTS,
  codeConstantNames,
  innoConstantsIn,
  unknownCodeConstants,
  unknownInnoConstants,
} from "./innoScript.js";

const PACKAGER_DIR = join(process.cwd(), "modules", "dft_packager");
const SCRIPTS = ["DFT_Suite.iss", "VotexArtemis.iss"];

describe("kurulum betikleri — Inno Setup sabitleri", () => {
  it("kullanıcı profili {userprofile} sabiti DEĞİLDİR — {%USERPROFILE} kullanılır", () => {
    expect(unknownInnoConstants("Result := ExpandConstant('{userprofile}\\.cargo');")).toEqual([
      "userprofile",
    ]);
    expect(unknownInnoConstants("Result := ExpandConstant('{%USERPROFILE}\\.cargo');")).toEqual([]);
  });

  it("GUID, ön-işlemci tanımı ve ortam değişkeni sabit sayılmaz", () => {
    expect(
      innoConstantsIn(
        "{#MyAppVersion} {%USERPROFILE} {F3017226-FE2A-4295-8BDF-00C3A9A7E4C5} {app}",
      ),
    ).toEqual(["app"]);
  });

  it.each(SCRIPTS)("%s yalnız tanımlı sabitleri kullanır", (file) => {
    const text = readFileSync(join(PACKAGER_DIR, file), "utf-8");
    expect(unknownInnoConstants(text)).toEqual([]);
  });

  it("Artemis Rust kontrolü ortam değişkenini okur", () => {
    const text = readFileSync(join(PACKAGER_DIR, "VotexArtemis.iss"), "utf-8");
    expect(text).toContain("{%USERPROFILE}\\.cargo");
  });

  it("tanımsız {code:...} sabiti yakalanır", () => {
    expect(unknownCodeConstants('DestDir: "{code:AppRoot}\\X"')).toEqual(["AppRoot"]);
    expect(
      unknownCodeConstants('DestDir: "{code:AppRoot}\\X"\nfunction AppRoot(Param: String): String;\nbegin\nend;'),
    ).toEqual([]);
  });

  it.each(SCRIPTS)("%s içindeki {code:...} sabitleri tanımlı", (file) => {
    const text = readFileSync(join(PACKAGER_DIR, file), "utf-8");
    expect(codeConstantNames(text).length).toBeGreaterThan(0);
    expect(unknownCodeConstants(text)).toEqual([]);
  });
});

describe("kurulum betikleri — duman testi (SMOKETEST) kapıları", () => {
  // Satır sonları normalize edilir: .iss dosyaları CRLF, eklenen bölümler LF olabilir.
  const read = (file) => readFileSync(join(PACKAGER_DIR, file), "utf-8").replace(/\r\n/g, "\n");

  it.each(SCRIPTS)("%s yöneticisiz duman kurulumuna izin verir", (file) => {
    const text = read(file);
    expect(text).toContain("PrivilegesRequiredOverridesAllowed=commandline");
    expect(text).toContain("ExpandConstant('{param:SMOKETEST|0}') = '1'");
  });

  it.each(SCRIPTS)("%s duman testinde ayrı AppId kullanır", (file) => {
    const text = read(file);
    expect(text).toContain("AppId={code:GetAppId}");
    // AppId sabit içerdiği için Inno bunu zorunlu tutar.
    expect(text).toContain("UsePreviousLanguage=no");
    expect(text).toContain("-SMOKE'");
    // Gerçek kimlik korunur: gerçek kurulumun kaldırma kaydı bozulmaz.
    // Kapanış parantezi İKİ tane: kurulu paketlerin kaldırma kaydı adı bu.
    const realId = file === "DFT_Suite.iss"
      ? "{A7E3C2B1-DFT1-4E8A-9F01-VOTEXDTA0001}}"
      : "{B8F4D3C2-ART2-5F9B-A012-VOTEXART0002}}";
    expect(text).toContain(`Result := '${realId}';`);
  });

  it.each(SCRIPTS)("%s [Run] yan etkileri duman testinde atlanır", (file) => {
    const text = read(file);
    expect(text).toContain("Check: RunSideEffects");
    expect(text).toContain("function RunSideEffects(): Boolean;");
  });

  // ÖLÇÜLDÜ (0.4.353): Votex duman kurulumu gerçek Başlat menüsüne kısayol bıraktı
  // ve paket kanala yazılmadı. `/NOICONS` açık {group}/{autodesktop} girdilerini
  // durdurmaz — kısayollar da `RunSideEffects` ile kapılanmalı.
  it.each(SCRIPTS)("%s [Icons] kısayolları duman testinde yazılmaz", (file) => {
    const text = read(file);
    const start = text.indexOf("\n[Icons]");
    const end = text.indexOf("\n[Run]");
    expect(start, "[Icons] bölümü olmalı").toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const entries = text
      .slice(start, end)
      .split("\n")
      .filter((line) => line.startsWith("Name:"));
    expect(entries.length, "en az bir kısayol").toBeGreaterThan(0);
    for (const entry of entries) {
      expect(entry, entry).toContain("Check: RunSideEffects");
    }
  });

  it("DFT_Suite duman testinde gerçek kuruluma dokunmaz", () => {
    const text = read("DFT_Suite.iss");
    // Yük + kısayollar AppRoot'tan geçer: duman testinde /DIR, normalde {autopf}.
    expect(text).toContain('DestDir: "{code:AppRoot}\\VOTEX"');
    expect(text).toContain('DestDir: "{code:AppRoot}\\DerinTaramaAsistan"');
    expect(text).not.toContain('DestDir: "{autopf}\\VOTEX"');
    // Süreç kapatma ve eski kurulum kaldırma duman testinde KOŞMAZ.
    const guard = text.indexOf("  if IsSmokeTest() then\n    exit;\n\n  { Sadece VOTEX");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(text.indexOf("taskkill /F /IM Votex.exe"));
    expect(guard).toBeLessThan(text.indexOf("  RunLegacyUninstallers();"));
  });

  it("VotexArtemis duman testinde runtime kurmaz ve süreç kapatmaz", () => {
    const text = read("VotexArtemis.iss");
    expect(text.indexOf("  if IsSmokeTest() then\n    exit;\n\n  // [Run] girdileri")).toBeGreaterThan(-1);
    expect(text.indexOf("  if IsSmokeTest() then\n    exit;\n\n  // [Run] girdileri")).toBeLessThan(
      text.indexOf("if not HasVCRedist() then"),
    );
    expect(text.indexOf("  { DUMAN TESTİ: çalışan uygulama kapatılmaz. }")).toBeLessThan(
      text.indexOf("taskkill /F /IM VotexArtemis.exe"),
    );
  });
});
