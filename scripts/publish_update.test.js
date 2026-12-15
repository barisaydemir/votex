import { describe, it, expect } from "vitest";
import {
  parseChangelogSection,
  manifestNotes,
  releaseDateIso,
  buildUpdateManifest,
  assertVersionsAligned,
  channelReadme,
  configuredChannelFromSettings,
  engineVersionFromSchema,
  vpePublishPlan,
} from "./publish_update.mjs";

const CHANGELOG = [
  "# Değişiklik Günlüğü",
  "",
  "## 0.4.304 — 16 Ekim 2026",
  "",
  "### Hassasiyet çubuğu: kare birleştirmesi",
  "",
  "- Çubuk sürüklenirken ağır tazleme kare başına bir kez koşar.",
  "- En son değer kaybolmaz:",
  "  bekleyen kare en son değeri uygular.",
  "- VOTEX 0.4.304 Windows setup üretildi.",
  "",
  "## 0.4.301 — 12 Ekim 2026",
  "",
  "### Obje kartı",
  "",
  "- Obje kartı kademenin gerekçesini yazar.",
  "",
].join("\n");

describe("publish_update.mjs — CHANGELOG bölümü çıkarma", () => {
  it("sürüm bölümünü başlık + maddeler + tarihle bulur", () => {
    const s = parseChangelogSection(CHANGELOG, "0.4.304");
    expect(s.heading).toBe("## 0.4.304 — 16 Ekim 2026");
    expect(s.dateText).toBe("16 Ekim 2026");
    expect(s.title).toBe("Hassasiyet çubuğu: kare birleştirmesi");
    expect(s.bullets).toHaveLength(3);
    expect(s.bullets[2]).toBe("VOTEX 0.4.304 Windows setup üretildi.");
  });

  it("sarma satırını (maddenin devamını) maddeye ekler, düşürmez", () => {
    const s = parseChangelogSection(CHANGELOG, "0.4.304");
    expect(s.bullets[1]).toBe("En son değer kaybolmaz: bekleyen kare en son değeri uygular.");
  });

  it("sonraki sürümün maddelerini karıştırmaz", () => {
    const s = parseChangelogSection(CHANGELOG, "0.4.304");
    expect(s.bullets.join(" ")).not.toContain("Obje kartı");
    expect(s.bullets.join(" ")).not.toContain("gerekçesini");
  });

  it("sürüm yoksa null döner; kısmi sürüm adını eşleştirmez", () => {
    expect(parseChangelogSection(CHANGELOG, "0.4.399")).toBeNull();
    // "0.4.30" bir başlığa değil, "0.4.304"ün içine düşmemeli
    expect(parseChangelogSection(CHANGELOG, "0.4.30")).toBeNull();
    expect(parseChangelogSection("", "0.4.304")).toBeNull();
  });

  it("notlar alt başlıkla başlar ve sırayı korur", () => {
    const notes = manifestNotes(parseChangelogSection(CHANGELOG, "0.4.304"));
    expect(notes[0]).toBe("Hassasiyet çubuğu: kare birleştirmesi");
    expect(notes).toHaveLength(4);
    expect(manifestNotes(null)).toEqual([]);
  });

  it("tarihi ISO'ya çevirir; okuyamazsa tarih uydurmaz", () => {
    expect(releaseDateIso("16 Ekim 2026")).toBe("2026-10-16");
    expect(releaseDateIso("5 Şubat 2026")).toBe("2026-02-05");
    expect(releaseDateIso("belli değil")).toBe("");
    expect(releaseDateIso("")).toBe("");
  });
});

describe("publish_update.mjs — manifest (updater.rs sözleşmesi)", () => {
  it("alan adları Rust UpdateManifest ile birebir (camelCase)", () => {
    const m = buildUpdateManifest({ version: "0.4.304", changelog: CHANGELOG });
    expect(m).toEqual({
      schemaVersion: 1,
      product: "votex-suite",
      version: "0.4.304",
      votexVersion: "0.4.304",
      vpeVersion: "",
      releasedAt: "2026-10-16",
      notes: [
        "Hassasiyet çubuğu: kare birleştirmesi",
        "Çubuk sürüklenirken ağır tazleme kare başına bir kez koşar.",
        "En son değer kaybolmaz: bekleyen kare en son değeri uygular.",
        "VOTEX 0.4.304 Windows setup üretildi.",
      ],
      files: { votex: "Votex.exe", vpe: "VotexProb.exe" },
    });
  });

  it("kaynak parmak izini manifeste taşır (git SHA + kirli ağaç)", () => {
    const source = {
      gitSha: "a".repeat(40),
      branch: "main",
      dirty: true,
      dirtyCount: 1,
      dirtyFiles: ["M Derin_Tarama_Asistan/ui.py"],
    };
    const withSource = buildUpdateManifest({ version: "0.4.304", changelog: CHANGELOG, source });
    expect(withSource.source).toEqual(source);
    // Parmak izi verilmezse alan UYDURULMAZ (eski yayınlar gibi kalır).
    const without = buildUpdateManifest({ version: "0.4.304", changelog: CHANGELOG });
    expect(without.source).toBeUndefined();
  });

  it("devralınan VPE sürümünü taşır", () => {
    const m = buildUpdateManifest({
      version: "0.4.304",
      changelog: CHANGELOG,
      vpeVersion: "0.1.0-D",
    });
    expect(m.vpeVersion).toBe("0.1.0-D");
  });

  it("bölüm yoksa yayınlamaz", () => {
    expect(() => buildUpdateManifest({ version: "9.9.9", changelog: CHANGELOG })).toThrow(
      /9\.9\.9 bölümü yok/
    );
  });

  it("not YOKSA yayınlamaz (0.4.303 dersi: boş notlu manifest)", () => {
    const empty = ["## 0.4.303 — 16 Ekim 2026", "", "## 0.4.302 — 16 Ekim 2026", "", "- Not", ""].join("\n");
    expect(() => buildUpdateManifest({ version: "0.4.303", changelog: empty })).toThrow(
      /sürüm notu yok/
    );
  });

  it("ayrıntı satırı olmayan sürümde de alt başlık yeter (not boş sayılmaz)", () => {
    const onlyTitle = ["## 0.4.302 — 16 Ekim 2026", "", "### Yalnız başlık", ""].join("\n");
    const m = buildUpdateManifest({ version: "0.4.302", changelog: onlyTitle });
    expect(m.notes).toEqual(["Yalnız başlık"]);
  });
});

describe("publish_update.mjs — sürüm senkron kapısı", () => {
  const cargo = '[package]\nname = "votex"\nversion = "0.4.304"\nedition = "2021"\n';
  const tauri = '{\n  "version": "0.4.304",\n  "app": {}\n}\n';

  it("üç dosya aynı sürümdeyse geçer", () => {
    expect(assertVersionsAligned({ pkgVersion: "0.4.304", cargoToml: cargo, tauriConf: tauri })).toEqual({
      cargo: "0.4.304",
      tauri: "0.4.304",
    });
  });

  it("Cargo.toml kayarsa hangi dosya olduğunu söyleyip durur", () => {
    expect(() =>
      assertVersionsAligned({
        pkgVersion: "0.4.304",
        cargoToml: cargo.replace("0.4.304", "0.4.303"),
        tauriConf: tauri,
      })
    ).toThrow(/Cargo\.toml: 0\.4\.303/);
  });

  it("tauri.conf.json kayarsa durur", () => {
    expect(() =>
      assertVersionsAligned({
        pkgVersion: "0.4.304",
        cargoToml: cargo,
        tauriConf: tauri.replace("0.4.304", "0.4.300"),
      })
    ).toThrow(/tauri\.conf\.json: 0\.4\.300/);
  });
});

describe("publish_update.mjs — kanal readme + kayıtlı kanal", () => {
  it("readme sürüm + notları BİREBİR taşır (metin bozulmaz)", () => {
    const txt = channelReadme({
      version: "0.4.304",
      notes: ["Hassasiyet çubuğu: kare birleştirmesi", "Ölçüldü: 12 olay 82–97 ms"],
      dateText: "16 Ekim 2026",
    });
    const lines = txt.split("\n");
    expect(lines[0]).toBe("VOTEX Suite UpdatePackage 0.4.304");
    expect(lines[1]).toBe("=".repeat(lines[0].length));
    expect(txt).toContain("- Hassasiyet çubuğu: kare birleştirmesi");
    expect(txt).toContain("- Ölçüldü: 12 olay 82–97 ms");
    expect(txt).toContain("16 Ekim 2026");
    expect(txt).toContain("SISTEM > Guncelleme");
  });

  it("ayarlardaki kayıtlı kanal yolunu okur (kaçışlı ters eğik çizgi dahil)", () => {
    expect(configuredChannelFromSettings('{"updatePackagePath": "C:\\\\votex\\\\dist\\\\UpdatePackage"}')).toBe(
      "C:\\votex\\dist\\UpdatePackage"
    );
    expect(configuredChannelFromSettings('{"other": 1}')).toBe("");
    expect(configuredChannelFromSettings("")).toBe("");
  });
});

describe("publish_update.mjs — motor (VPE) kapısı", () => {
  // 0.4.796 dersi: manifest `files.vpe` diyordu ama kanalda dosya yoktu ve yayın
  // adımı `--vpe` almadığı için sahada sürümsüz `200 OK` yazan eski motor kaldı.
  it("motor verilirse yeni kopya olarak yayınlanır", () => {
    const plan = vpePublishPlan({ vpe: "target/release/VotexProb.exe" });
    expect(plan.ok).toBe(true);
    expect(plan.mode).toBe("new");
    expect(plan.vpeFile).toBe("VotexProb.exe");
  });

  it("motor verilmez ama kanalda dosya varsa kopya korunur", () => {
    const plan = vpePublishPlan({ channelHasFile: true });
    expect(plan.ok).toBe(true);
    expect(plan.mode).toBe("keep");
  });

  it("ne motor ne kanal dosyası: yayın DURUR (motor taşıdığını söyleyen boş kanal)", () => {
    const plan = vpePublishPlan({});
    expect(plan.ok).toBe(false);
    expect(plan.message).toContain("--vpe");
    expect(plan.vpeFile).toBe("");
  });

  it("--no-vpe bilinçli atlar; manifestte motor adı yazılmaz", () => {
    const plan = vpePublishPlan({ skip: true, vpe: "x.exe" });
    expect(plan.ok).toBe(true);
    expect(plan.mode).toBe("skip");
    const m = buildUpdateManifest({ version: "0.4.304", changelog: CHANGELOG, vpeFile: plan.vpeFile });
    expect(m.files.vpe).toBe("");
  });

  it("motor sürümü schema.rs'ten okunur (ikinci sürüm kaynağı yok)", () => {
    const src = 'pub const SCHEMA_VERSION: &str = "1";\npub const ENGINE_VERSION: &str = "0.1.1-D";\n';
    expect(engineVersionFromSchema(src)).toBe("0.1.1-D");
    expect(engineVersionFromSchema("pub const ENGINE_VERSION: &str = 'x';")).toBe("");
    expect(engineVersionFromSchema("")).toBe("");
  });
});
