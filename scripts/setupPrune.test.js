import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  ALL_SETUP_DIRS,
  ARCHIVE_KEEP,
  ARCHIVE_SETUP_DIR,
  DEFAULT_KEEP,
  KEEP_BY_DIR,
  QUARANTINE_KEEP,
  QUARANTINE_SETUP_DIR,
  SETUP_DIRS,
  formatBytes,
  parseSetupName,
  pruneSetups,
  retentionPlan,
} from "./setupPrune.mjs";

const made = [];

/** Geçici klasör: `[[ad, bayt], …]` (bayt varsayılan 10). */
function makeDir(files) {
  const dir = mkdtempSync(join(tmpdir(), "votex-prune-"));
  made.push(dir);
  for (const [name, bytes] of files) writeFileSync(join(dir, name), Buffer.alloc(bytes ?? 10));
  return dir;
}

afterEach(async () => {
  // Windows'ta taranmış bir dosya tutamacı birkaç ms daha açık kalabiliyor ve
  // `rmSync` ENOTEMPTY/EPERM veriyor (temizlik yarışı; klasör BOŞ kalıyordu).
  // Node'un kendi yeniden-denemesi — iddialar değişmiyor. Tam paket yükü
  // altında EPERM 5 denemeyi aştı: sınırlı bekleme (en çok 3 s) + son deneme.
  for (const dir of made.splice(0)) {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 300));
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      } catch {
        // Geçici klasör (%TEMP%) temizlenemedi — iddialar zaten ölçüldü.
      }
    }
  }
});

describe("parseSetupName — yalnız tanınan setup adları", () => {
  it("Votex ve Artemis adlarını ürüne/sürüme ayırır", () => {
    expect(parseSetupName("Votex_0.4.450_Kurulum.exe")).toEqual({ product: "votex", version: "0.4.450" });
    expect(parseSetupName("Votex_0.4.450_x64-setup.exe")).toEqual({ product: "votex", version: "0.4.450" });
    expect(parseSetupName("DFT_Suite_Setup_0.4.450.exe")).toEqual({ product: "votex", version: "0.4.450" });
    expect(parseSetupName("VotexArtemis_0.4.450_Kurulum.exe")).toEqual({
      product: "artemis",
      version: "0.4.450",
    });
    expect(parseSetupName("VotexArtemis_Setup_0.4.450.exe")).toEqual({
      product: "artemis",
      version: "0.4.450",
    });
  });

  it("taşınabilir ikiliyi ve işaretçiyi setup SANMAZ", () => {
    expect(parseSetupName("Votex.exe")).toBeNull();
    expect(parseSetupName("votex-elic.exe")).toBeNull();
    expect(parseSetupName("ARTEMIS-OKU.txt")).toBeNull();
    expect(parseSetupName("Votex_Kurulum.exe")).toBeNull();
    expect(parseSetupName(undefined)).toBeNull();
  });
});

describe("retentionPlan — en yeni N sürüm kalır", () => {
  it("sürümleri sayısal karşılaştırır (0.4.100 > 0.4.99)", () => {
    const dir = makeDir([
      ["Votex_0.4.99_Kurulum.exe", 100],
      ["Votex_0.4.100_Kurulum.exe", 200],
      ["Votex_0.4.98_Kurulum.exe", 300],
    ]);
    const plan = retentionPlan({ dirs: [dir], keep: 1 });
    expect(plan.keep.map((f) => f.version)).toEqual(["0.4.100"]);
    expect(plan.remove.map((f) => f.version).sort()).toEqual(["0.4.98", "0.4.99"]);
    expect(plan.removeBytes).toBe(400);
  });

  it("varsayılan pencere DEFAULT_KEEP, en yeni ikisi kalır", () => {
    const dir = makeDir([
      ["Votex_0.4.1_Kurulum.exe"],
      ["Votex_0.4.2_Kurulum.exe"],
      ["Votex_0.4.3_Kurulum.exe"],
      ["Votex_0.4.4_Kurulum.exe"],
    ]);
    const plan = retentionPlan({ dirs: [dir] });
    expect(DEFAULT_KEEP).toBe(2);
    expect(plan.keep.map((f) => f.version).sort()).toEqual(["0.4.3", "0.4.4"]);
    expect(plan.remove.map((f) => f.version).sort()).toEqual(["0.4.1", "0.4.2"]);
  });

  it("ürünler ve klasörler AYRI gruplar (biri diğerini silmez)", () => {
    const votexDir = makeDir([
      ["Votex_0.4.10_Kurulum.exe"],
      ["Votex_0.4.11_Kurulum.exe"],
    ]);
    const nsisDir = makeDir([
      ["Votex_0.4.9_x64-setup.exe"],
      ["Votex_0.4.11_x64-setup.exe"],
    ]);
    const artemisDir = makeDir([
      ["VotexArtemis_0.4.8_Kurulum.exe"],
      ["VotexArtemis_0.4.11_Kurulum.exe"],
    ]);
    const plan = retentionPlan({ dirs: [votexDir, nsisDir, artemisDir], keep: 1 });
    expect(plan.keep.map((f) => f.path)).toEqual([
      join(votexDir, "Votex_0.4.11_Kurulum.exe"),
      join(nsisDir, "Votex_0.4.11_x64-setup.exe"),
      join(artemisDir, "VotexArtemis_0.4.11_Kurulum.exe"),
    ]);
    expect(plan.remove).toHaveLength(3);
  });

  it("setup OLMAYAN dosyaya dokunmaz (kanal ikilisi korunur)", () => {
    const dir = makeDir([
      ["Votex_0.4.1_Kurulum.exe"],
      ["Votex_0.4.2_Kurulum.exe"],
      ["Votex_0.4.3_Kurulum.exe"],
      ["Votex.exe", 50],
      ["manifest.json", 5],
      ["ARTEMIS-OKU.txt", 1],
    ]);
    const plan = retentionPlan({ dirs: [dir], keep: 1 });
    // Plan sürümleri yeniden eskiye dizer; silme listesi bu sırayı korur.
    expect(plan.remove.map((f) => f.name)).toEqual(["Votex_0.4.2_Kurulum.exe", "Votex_0.4.1_Kurulum.exe"]);
    expect(plan.keep.map((f) => f.name)).toEqual(["Votex_0.4.3_Kurulum.exe"]);
  });

  it("olmayan klasör sessizce atlanır", () => {
    const dir = makeDir([["Votex_0.4.1_Kurulum.exe"]]);
    const plan = retentionPlan({ dirs: [dir, join(dir, "yok")] });
    expect(plan.keep).toHaveLength(1);
    expect(plan.remove).toHaveLength(0);
  });

  it("keep=1 altına inmez (pencere 0 her şeyi silerdi)", () => {
    const dir = makeDir([["Votex_0.4.1_Kurulum.exe"], ["Votex_0.4.2_Kurulum.exe"]]);
    const plan = retentionPlan({ dirs: [dir], keep: 0 });
    expect(plan.keep).toHaveLength(1);
  });

  it("karantina VARSAYILAN taramaya girmez (--restore ile geri alınabilir kalır)", () => {
    expect(SETUP_DIRS).not.toContain(QUARANTINE_SETUP_DIR);
    expect(QUARANTINE_SETUP_DIR).toBe("KURULUM_PAKETLERI/_kirik-artemis");
  });

  it("karantina klasörü verilirse orada da pencere uygulanır", () => {
    const dir = makeDir([
      ["VotexArtemis_0.4.151_Kurulum.exe", 500],
      ["VotexArtemis_0.4.333_Kurulum.exe", 700],
      ["VotexArtemis_0.4.360_Kurulum.exe", 900],
    ]);
    const plan = retentionPlan({ dirs: [dir], keep: 1 });
    expect(plan.keep.map((f) => f.version)).toEqual(["0.4.360"]);
    expect(plan.removeBytes).toBe(1200);
  });

  it("varsayılan olarak üç setup klasörünü tarar", () => {
    expect(SETUP_DIRS).toEqual([
      "KURULUM_PAKETLERI",
      "modules/dft_packager/dist",
      "target/release/bundle/nsis",
    ]);
  });
});

describe("saklama penceresi ARSIV + karantinayı da kapsar (tek kaynak)", () => {
  it("pencereler tek yerde tanımlı", () => {
    expect(ARCHIVE_SETUP_DIR).toBe("KURULUM_PAKETLERI/ARSIV");
    expect(ARCHIVE_KEEP).toBe(6);
    expect(QUARANTINE_KEEP).toBe(1);
    expect(KEEP_BY_DIR).toEqual({
      "KURULUM_PAKETLERI/ARSIV": 6,
      "KURULUM_PAKETLERI/_kirik-artemis": 1,
    });
  });

  it("--all üretim klasörleri + arşiv + karantinayı tarar", () => {
    expect(ALL_SETUP_DIRS).toEqual([...SETUP_DIRS, ARCHIVE_SETUP_DIR, QUARANTINE_SETUP_DIR]);
    expect(ALL_SETUP_DIRS).toHaveLength(5);
  });

  it("klasöre özel pencere uygulanır, diğerleri --keep ile koşar", () => {
    const production = makeDir([
      ["Votex_0.4.1_Kurulum.exe"],
      ["Votex_0.4.2_Kurulum.exe"],
      ["Votex_0.4.3_Kurulum.exe"],
    ]);
    const archive = makeDir(
      Array.from({ length: 8 }, (_, i) => [`Votex_0.4.${100 + i}_Kurulum.exe`]),
    );
    const quarantine = makeDir([
      ["VotexArtemis_0.4.151_Kurulum.exe"],
      ["VotexArtemis_0.4.300_Kurulum.exe"],
      ["VotexArtemis_0.4.333_Kurulum.exe"],
    ]);
    const plan = retentionPlan({
      dirs: [production, archive, quarantine],
      keep: 2,
      keepByDir: { [archive]: 6, [quarantine]: 1 },
    });
    const versionsIn = (dir) => plan.keep.filter((f) => f.dir === dir).map((f) => f.version).sort();
    expect(versionsIn(production)).toEqual(["0.4.2", "0.4.3"]);
    expect(versionsIn(archive)).toHaveLength(6);
    expect(versionsIn(archive)).not.toContain("0.4.100");
    expect(versionsIn(archive)).not.toContain("0.4.101");
    expect(versionsIn(quarantine)).toEqual(["0.4.333"]);
  });

  it("MUTLAK klasör yolu göreli `KEEP_BY_DIR` anahtarıyla eşleşir", () => {
    // Regresyon (0.4.452): CLI klasörleri mutlak yola çözüyor, anahtarlar göreli;
    // yalnız tam eşleşmeye bakmak ARSIV'de pencereyi 2'ye düşürüyordu.
    const plan = retentionPlan({
      dirs: ["D:\\votex_Artemis\\KURULUM_PAKETLERI\\ARSIV"],
      keep: 2,
      keepByDir: { [ARCHIVE_SETUP_DIR]: 3 },
      exists: () => true,
      list: () => [
        "Votex_0.4.1_Kurulum.exe",
        "Votex_0.4.2_Kurulum.exe",
        "Votex_0.4.3_Kurulum.exe",
        "Votex_0.4.4_Kurulum.exe",
      ],
      sizeOf: () => 10,
    });
    expect(plan.keep).toHaveLength(3);
    expect(plan.remove.map((f) => f.version)).toEqual(["0.4.1"]);
  });

  it("pruneSetups keepByDir'i uygular (pencere dışı silinir, içi kalır)", async () => {
    const archive = makeDir(
      Array.from({ length: 4 }, (_, i) => [`Votex_0.4.${200 + i}_Kurulum.exe`]),
    );
    const { removed } = pruneSetups({ dirs: [archive], keep: 2, keepByDir: { [archive]: 3 }, apply: true });
    expect(removed.map((f) => f.version)).toEqual(["0.4.200"]);
    // Windows'ta klasör listesi ağır yükte birkaç ms gecikebiliyor (silme
    // başarılı, `readdirSync` hâlâ eski listeyi veriyor — tam pakette ölçüldü).
    // İddia gevşemez: son hâl 3 olana kadar beklenir.
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline && readdirSync(archive).length !== 3) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(readdirSync(archive)).toHaveLength(3);
  });

  it("release 6d adımı --all ile bağlanır (ikinci pencere yazılmaz)", async () => {
    const source = readFileSync(join(import.meta.dirname, "release.mjs"), "utf8");
    expect(source).toContain("setupPrune.mjs --apply --all --keep");
    expect(source).not.toContain("setupPrune.mjs --apply --keep");
  });
});

describe("pruneSetups — kuru koşum silmez, apply siler", () => {
  it("kuru koşumda dosyalar yerinde kalır", () => {
    const dir = makeDir([["Votex_0.4.1_Kurulum.exe"], ["Votex_0.4.2_Kurulum.exe"]]);
    const { plan, removed } = pruneSetups({ dirs: [dir], keep: 1 });
    expect(plan.remove).toHaveLength(1);
    expect(removed).toEqual([]);
    expect(readdirSync(dir).sort()).toEqual(["Votex_0.4.1_Kurulum.exe", "Votex_0.4.2_Kurulum.exe"]);
  });

  it("apply yalnız pencere dışını siler", () => {
    const dir = makeDir([
      ["Votex_0.4.1_Kurulum.exe"],
      ["Votex_0.4.2_Kurulum.exe"],
      ["Votex_0.4.3_Kurulum.exe"],
      ["Votex.exe"],
    ]);
    const { removed } = pruneSetups({ dirs: [dir], keep: 2, apply: true });
    expect(removed.map((f) => f.name)).toEqual(["Votex_0.4.1_Kurulum.exe"]);
    expect(readdirSync(dir).sort()).toEqual([
      "Votex.exe",
      "Votex_0.4.2_Kurulum.exe",
      "Votex_0.4.3_Kurulum.exe",
    ]);
  });

  it("ikinci koşum idempotent (silinecek bir şey kalmaz)", () => {
    const dir = makeDir([["Votex_0.4.1_Kurulum.exe"], ["Votex_0.4.2_Kurulum.exe"]]);
    pruneSetups({ dirs: [dir], keep: 1, apply: true });
    const again = pruneSetups({ dirs: [dir], keep: 1, apply: true });
    expect(again.plan.remove).toEqual([]);
    expect(again.removed).toEqual([]);
  });

  it("silinemeyen dosya hata olarak döner, sessizce yutulmaz", () => {
    const dir = makeDir([["Votex_0.4.1_Kurulum.exe"], ["Votex_0.4.2_Kurulum.exe"]]);
    const { removed, failed } = pruneSetups({
      dirs: [dir],
      keep: 1,
      apply: true,
      remove: () => {
        throw new Error("izin yok");
      },
    });
    expect(removed).toEqual([]);
    expect(failed).toHaveLength(1);
    expect(failed[0].error).toContain("izin yok");
    expect(readdirSync(dir)).toHaveLength(2);
  });
});

describe("formatBytes — okunur boyut", () => {
  it("MB/GB ve boş değeri yazar", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(null)).toBe("0 B");
    expect(formatBytes(1536)).toBe("1,5 KB");
    expect(formatBytes(200 * 1024 * 1024)).toBe("200,0 MB");
    expect(formatBytes(3 * 1024 ** 3)).toBe("3,0 GB");
  });
});
