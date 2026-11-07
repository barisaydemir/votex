/**
 * versionNotesCheck.test.js — sürüm notu tutarlılık kapısının sözleşmesi.
 *
 * Ölçülen iddialar:
 *  - Notlar CHANGELOG'dan ÜRETİM fonksiyonuyla türetilir (`publish_update.manifestNotes`),
 *    OKU.txt aynı okuyucuyla (`channelReadme`) kurulur — kapı ikinci bir biçim yazmaz.
 *  - Not / sürüm / tarih / okuyucu metni ayrışırsa ilgili kontrol DÜŞER ve sebebi yazar.
 *  - Yer tutucu not (boş · tekrar · yalnız sürüm numarası) ekran metni sayılmaz.
 *  - Dosya okunamazsa "tutarlı" DENMEZ (C0 düşer).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { channelReadme } from "./publish_update.mjs";
import {
  checkVersionNotes,
  normalizeNote,
  placeholderProblems,
  runVersionNotesCheck,
} from "./versionNotesCheck.mjs";

const CHANGELOG = `## 0.4.508 — 7 Kasım 2026

### Canli akis sinamasi

- Ilk not
- Ikinci not

## 0.4.507 — 7 Kasım 2026

### Eski surum

- Eski not
`;

const NOTES = ["Canli akis sinamasi", "Ilk not", "Ikinci not"];

const channel = (over = {}) => {
  const opts = { label: "kok", version: "0.4.508", notes: NOTES, dateText: "7 Kasım 2026", okuNotes: NOTES, ...over };
  return {
    label: opts.label,
    manifest: { version: opts.version, releasedAt: "2026-11-07", notes: [...opts.notes] },
    oku: channelReadme({ version: opts.version, notes: opts.okuNotes, dateText: opts.dateText }),
  };
};

const consistent = () =>
  checkVersionNotes({
    changelog: CHANGELOG,
    expectedVersion: "0.4.508",
    channels: [channel(), channel({ label: "dist" })],
  });

const failedIds = (result) => result.checks.filter((c) => !c.ok).map((c) => c.id);

describe("tutarlı hâl", () => {
  it("üç kaynak aynıysa bütün kontroller geçer", () => {
    const result = consistent();
    expect(result.ok).toBe(true);
    expect(failedIds(result)).toEqual([]);
    expect(result.checks.map((c) => c.id)).toEqual(["C0", "C1", "C2", "C3", "C4", "C5", "C6", "C7"]);
  });
});

describe("ayrışma yakalanır", () => {
  it("manifest notu CHANGELOG'dan farklıysa C4 düşer", () => {
    const result = checkVersionNotes({
      changelog: CHANGELOG,
      expectedVersion: "0.4.508",
      channels: [channel({ notes: ["Canli akis sinamasi", "Elle yazilmis not"] })],
    });
    expect(result.ok).toBe(false);
    expect(failedIds(result)).toContain("C4");
    expect(result.checks.find((c) => c.id === "C4").detail).toContain("CHANGELOG");
  });

  it("OKU.txt bir satır kaymışsa C5 düşer, kanalı ve satırı söyler", () => {
    const result = checkVersionNotes({
      changelog: CHANGELOG,
      expectedVersion: "0.4.508",
      channels: [channel(), channel({ label: "dist", okuNotes: ["Eski not"] })],
    });
    expect(result.ok).toBe(false);
    const c5 = result.checks.find((c) => c.id === "C5");
    expect(c5.ok).toBe(false);
    expect(c5.detail).toContain("dist");
    expect(c5.detail).toMatch(/satır \d+/);
  });

  it("kanallar farklı sürüm taşıyorsa C1 ve C2 düşer", () => {
    const result = checkVersionNotes({
      changelog: CHANGELOG,
      expectedVersion: "0.4.508",
      channels: [channel(), channel({ label: "dist", version: "0.4.507", notes: ["Eski surum", "Eski not"] })],
    });
    expect(failedIds(result)).toEqual(expect.arrayContaining(["C1", "C2"]));
  });

  it("tek kanal bayat sürümdeyse beklenen sürüm kapısı C1'i düşürür", () => {
    const result = checkVersionNotes({
      changelog: CHANGELOG,
      expectedVersion: "0.4.508",
      channels: [channel({ version: "0.4.507", notes: ["Eski surum", "Eski not"] })],
    });
    expect(failedIds(result)).toContain("C1");
    expect(result.checks.find((c) => c.id === "C1").detail).toContain("beklenen 0.4.508");
  });

  it("CHANGELOG'da bölüm yoksa C3 düşer ve C4/C5 hüküm vermez", () => {
    const result = checkVersionNotes({
      changelog: CHANGELOG,
      expectedVersion: "0.4.599",
      channels: [channel({ version: "0.4.599" })],
    });
    expect(failedIds(result)).toEqual(expect.arrayContaining(["C3", "C4", "C5", "C7"]));
  });

  it("manifest tarihi CHANGELOG başlığıyla tutmazsa C7 düşer", () => {
    const bad = channel();
    bad.manifest.releasedAt = "2026-11-06";
    const result = checkVersionNotes({
      changelog: CHANGELOG,
      expectedVersion: "0.4.508",
      channels: [bad],
    });
    expect(failedIds(result)).toContain("C7");
  });

  it("dosya okunamazsa C0 düşer — 'tutarlı' denmez", () => {
    const result = checkVersionNotes({
      changelog: "",
      channels: [{ label: "kok", manifest: null, oku: "" }],
      readErrors: ["manifest.json: ENOENT"],
    });
    expect(result.ok).toBe(false);
    expect(failedIds(result)).toContain("C0");
    expect(result.checks.find((c) => c.id === "C0").detail).toContain("ENOENT");
  });
});

describe("yer tutucu not", () => {
  it("boş not, aynı notun tekrarı ve yalnız sürüm numarası yakalanır", () => {
    expect(placeholderProblems([], "0.4.508")).toContain(
      "not listesi boş — ekranın not alanı boş görünür",
    );
    const twice = placeholderProblems(["tablet2", "tablet2"], "0.4.507");
    expect(twice.join(" ")).toContain("aynı not 2 kez");
    const bare = placeholderProblems(["0.4.508"], "0.4.508");
    expect(bare.join(" ")).toContain("yalnız sürüm numarası");
    expect(placeholderProblems(NOTES, "0.4.508")).toEqual([]);
  });

  it("0.4.507'deki gerçek vaka: tekrarlı yer tutucu manifest C6 düşürür", () => {
    const result = checkVersionNotes({
      changelog: CHANGELOG,
      expectedVersion: "0.4.508",
      channels: [channel({ notes: ["tablet2", "tablet2"], okuNotes: ["tablet2", "tablet2"] })],
    });
    expect(failedIds(result)).toContain("C6");
    expect(result.checks.find((c) => c.id === "C6").detail).toContain("tablet2");
  });

  it("normalizeNote boşluk ve büyük/küçük harf farkını yutar", () => {
    expect(normalizeNote("  Aynı   Not \n")).toBe("aynı not");
  });
});

describe("dosyadan koşum (uçtan uca)", () => {
  const writeRepo = (dir, { changelog = CHANGELOG, notes = NOTES, version = "0.4.508", okuNotes = NOTES } = {}) => {
    const dist = path.join(dir, "modules", "dft_packager", "dist", "UpdatePackage");
    fs.mkdirSync(dist, { recursive: true });
    const body = { version, releasedAt: "2026-11-07", notes };
    fs.writeFileSync(path.join(dir, "CHANGELOG.md"), changelog, "utf8");
    for (const d of [dir, dist]) {
      fs.writeFileSync(path.join(d, "manifest.json"), JSON.stringify(body, null, 2), "utf8");
      fs.writeFileSync(
        path.join(d, "OKU.txt"),
        channelReadme({ version, notes: okuNotes, dateText: "7 Kasım 2026" }),
        "utf8",
      );
    }
    return dir;
  };

  it("tutarlı depo kopyasında geçer (kök + dist kanal)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-notes-"));
    writeRepo(dir);
    const result = runVersionNotesCheck({ rootDir: dir });
    expect(result.ok).toBe(true);
    expect(result.version).toBe("0.4.508");
    expect(result.channels).toEqual(["kok", "dist"]);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("OKU.txt kaymış depo kopyasında C5 ile düşer", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-notes-"));
    writeRepo(dir, { okuNotes: ["Eski not"] });
    const result = runVersionNotesCheck({ rootDir: dir });
    expect(result.ok).toBe(false);
    expect(result.checks.filter((c) => !c.ok).map((c) => c.id)).toContain("C5");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("eksik kanal dosyası 'ölçülemedi' değil, düşen kontroldür", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-notes-"));
    const result = runVersionNotesCheck({ rootDir: dir });
    expect(result.ok).toBe(false);
    expect(result.readErrors.length).toBeGreaterThan(0);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
