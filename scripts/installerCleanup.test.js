/**
 * installerCleanup.test.js — kırık paketleri indirme yüzeyinden çekme kararı.
 *
 * Bu testler dosya SİLMEZ/TAŞIMAZ (o iş `--apply` ile gerçek arşivde koşar);
 * kuralı kilitlerler: kırık listesi taramanın satırlarından gelir, şüpheli
 * sürümler varsayılan olarak çekilir ama metinde "ölçülmedi" diye anılır,
 * ve hiçbir şey silinmez (yalnız taşınır, geri alınabilir).
 */
import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  BROKEN_STATES,
  POINTER_FILE,
  QUARANTINE_DIR,
  SUSPECT_STATE,
  isWithdrawable,
  movePlan,
  newestWorking,
  pointerText,
  restorePlan,
  rowsToWithdraw,
} from "./installerCleanup.mjs";

const temps = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "votex-cleanup-test-"));
  temps.push(dir);
  return dir;
};
afterEach(() => {
  while (temps.length) rmSync(temps.pop(), { recursive: true, force: true });
});

const row = (version, state, product = "artemis", extra = {}) => ({
  product,
  label: product === "artemis" ? "VotexArtemis" : "Votex",
  version,
  name: `${product === "artemis" ? "VotexArtemis" : "Votex"}_${version}_Kurulum.exe`,
  state,
  quarantined: false,
  sizeMB: 60,
  ...extra,
});

describe("installerCleanup — kırık seçimi", () => {
  it("ölçülmüş/statik/belgelenmiş kırıkları çeker", () => {
    expect(BROKEN_STATES).toEqual(["measured-fail", "static-broken", "documented-broken"]);
    const rows = [
      row("0.4.151", "static-broken"),
      row("0.4.333", "documented-broken"),
      row("0.4.335", "measured-ok"),
      row("0.4.335", "unmeasured"),
    ];
    expect(rowsToWithdraw(rows).map((r) => r.state)).toEqual([
      "static-broken",
      "documented-broken",
    ]);
  });

  it("şüpheliler varsayılan olarak çekilir, --only-measured ile kalır", () => {
    const rows = [row("0.4.300", SUSPECT_STATE), row("0.4.333", "documented-broken")];
    expect(rowsToWithdraw(rows)).toHaveLength(2);
    expect(rowsToWithdraw(rows, { includeSuspect: false })).toHaveLength(1);
    expect(isWithdrawable(row("0.4.300", SUSPECT_STATE))).toBe(true);
    expect(isWithdrawable(row("0.4.300", SUSPECT_STATE), { includeSuspect: false })).toBe(false);
  });

  it("çalışan/ölçülemedi satırları çekmez", () => {
    expect(isWithdrawable(row("0.4.335", "measured-ok"))).toBe(false);
    expect(isWithdrawable(row("0.4.300", "unmeasured", "votex"))).toBe(false);
    expect(isWithdrawable(row("0.4.173", "static-ok", "votex"))).toBe(false);
  });

  it("çalışan sürüm en yüksek sürümdür ve Votex satırına kaymaz", () => {
    const rows = [
      row("0.4.334", "unmeasured"),
      row("0.4.335", "measured-ok"),
      row("0.4.336", "measured-ok"),
      row("0.4.400", "measured-ok", "votex"),
    ];
    expect(newestWorking(rows).version).toBe("0.4.336");
    expect(newestWorking(rows, "votex").version).toBe("0.4.400");
    expect(newestWorking([row("0.4.333", "documented-broken")])).toBeNull();
  });

  it("KARANTİNADAKİ paket çalışan sürüm sayılmaz (sandbox ölçümü eskisini 'kuruldu' yapınca)", () => {
    const rows = [
      row("0.4.300", "measured-ok", "artemis", { quarantined: true }),
      row("0.4.335", "measured-ok"),
    ];
    // En yüksek çalışan sürüm download yüzeyinde duran dosyadır; işaretçi
    // operatörün bulamayacağı karantina dosyasını gösteremez.
    expect(newestWorking(rows).version).toBe("0.4.335");
    expect(newestWorking([row("0.4.300", "measured-ok", "artemis", { quarantined: true })])).toBeNull();
  });
});

describe("installerCleanup — taşıma planı", () => {
  it("yalnız arşivde VAR OLAN dosyaları planlar (idempotent)", () => {
    const archive = tempDir();
    writeFileSync(join(archive, "VotexArtemis_0.4.151_Kurulum.exe"), "x");
    writeFileSync(join(archive, "VotexArtemis_0.4.300_Kurulum.exe"), "x");
    const rows = [
      row("0.4.151", "static-broken"),
      row("0.4.300", SUSPECT_STATE),
      row("0.4.333", "documented-broken"), // arşivde yok
    ];
    const plan = movePlan({ rows: rowsToWithdraw(rows), archiveDir: archive });
    expect(plan.map((item) => item.version)).toEqual(["0.4.151", "0.4.300"]);
    expect(plan[0].to).toBe(join(archive, QUARANTINE_DIR, "VotexArtemis_0.4.151_Kurulum.exe"));
    // Plan hedefi karantina; kök dosya adı korunur (geri alma kolay olsun).
    expect(plan[0].to.endsWith(plan[0].name)).toBe(true);
  });

  it("karantinadaki paketleri geri alma planı üretir", () => {
    const archive = tempDir();
    const quarantine = join(archive, QUARANTINE_DIR);
    mkdirSync(quarantine, { recursive: true });
    writeFileSync(join(quarantine, "VotexArtemis_0.4.333_Kurulum.exe"), "x");
    writeFileSync(join(quarantine, "OKU.txt"), "not");
    const plan = restorePlan({ archiveDir: archive });
    expect(plan).toHaveLength(1);
    expect(plan[0].to).toBe(join(archive, "VotexArtemis_0.4.333_Kurulum.exe"));
    expect(restorePlan({ archiveDir: tempDir() })).toEqual([]);
  });
});

describe("installerCleanup — GERÇEK CLI yolu (geçici arşiv)", () => {
  const cli = (...args) =>
    spawnSync(process.execPath, ["scripts/installerCleanup.mjs", ...args], {
      cwd: join(import.meta.dirname, ".."),
      encoding: "utf8",
      timeout: 120_000,
    });

  // CLI testleri gerçek `node` süreci başlatır (git geçmişi okunur) — tam
  // paket koşumunda 5 s varsayılan zaman aşımına sığmıyor, süre açıkça verilir.
  it("kuru koşum hiçbir şeyi taşımaz", () => {
    const archive = tempDir();
    writeFileSync(join(archive, "VotexArtemis_0.4.300_Kurulum.exe"), "x");
    const result = cli("--dir", archive);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("kuru koşum");
    expect(existsSync(join(archive, "VotexArtemis_0.4.300_Kurulum.exe"))).toBe(true);
    expect(existsSync(join(archive, QUARANTINE_DIR))).toBe(false);
  }, 60_000);

  it("--apply kökten karantinaya taşır, işaretçiyi yazar; --restore geri alır", () => {
    const archive = tempDir();
    writeFileSync(join(archive, "VotexArtemis_0.4.300_Kurulum.exe"), "eski");
    writeFileSync(join(archive, "VotexArtemis_0.4.336_Kurulum.exe"), "yeni");
    writeFileSync(join(archive, "Votex_0.4.336_Kurulum.exe"), "votex");

    const applied = cli("--dir", archive, "--apply");
    expect(applied.status).toBe(0);
    // Kırık olan çekildi, çalışan kökte kaldı, Votex hattına dokunulmadı.
    expect(existsSync(join(archive, "VotexArtemis_0.4.300_Kurulum.exe"))).toBe(false);
    expect(existsSync(join(archive, QUARANTINE_DIR, "VotexArtemis_0.4.300_Kurulum.exe"))).toBe(
      true
    );
    expect(existsSync(join(archive, "VotexArtemis_0.4.336_Kurulum.exe"))).toBe(true);
    expect(existsSync(join(archive, "Votex_0.4.336_Kurulum.exe"))).toBe(true);
    // İşaretçi çalışan sürümü söyler (indirme yüzeyi kendi kendini açıklar).
    const pointer = readFileSync(join(archive, POINTER_FILE), "utf-8");
    expect(pointer).toContain("ÇALIŞAN PAKET: VotexArtemis_0.4.336_Kurulum.exe");
    expect(pointer).toContain("Unknown constant");

    // İkinci koşum idempotent: taşınmışı yeniden planlamaz.
    const again = cli("--dir", archive, "--apply");
    expect(again.status).toBe(0);
    expect(again.stdout).toContain("(taşınacak dosya yok");

    const restored = cli("--dir", archive, "--restore");
    expect(restored.status).toBe(0);
    expect(existsSync(join(archive, "VotexArtemis_0.4.300_Kurulum.exe"))).toBe(true);
  }, 120_000);
});

describe("installerCleanup — sürüm yayınına bağlı", () => {
  it("release adımı temizliği --apply ile çağırır ve atlanabilir bayrağı sunar", () => {
    const source = readFileSync(join(import.meta.dirname, "release.mjs"), "utf-8");
    expect(source).toContain("node scripts/installerCleanup.mjs --apply");
    expect(source).toContain("--skip-archive-cleanup");
    // Yayından SONRA, yayın doğrulamasından ÖNCE koşar (sıra sabit).
    const cleanup = source.indexOf("installerCleanup.mjs --apply");
    expect(cleanup).toBeGreaterThan(source.indexOf("publishChannelStep({ plan: publishPlan })"));
    expect(cleanup).toBeLessThan(source.indexOf("const okChannel = verifyChannelStep("));
  });
});

describe("installerCleanup — işaretçi metni", () => {
  it("çalışan paketi, aralığı ve geri alma komutunu yazar", () => {
    const withdrawn = [
      row("0.4.151", "static-broken"),
      row("0.4.300", SUSPECT_STATE),
      row("0.4.333", "documented-broken"),
    ];
    const newest = row("0.4.336", "measured-ok");
    const text = pointerText({ withdrawn, newest });
    expect(text).toContain(POINTER_FILE.replace(".txt", ""));
    expect(text).toContain("0.4.151 – 0.4.333");
    expect(text).toContain("ÇALIŞAN PAKET: VotexArtemis_0.4.336_Kurulum.exe");
    expect(text).toContain("--restore");
    expect(text).toContain("reports/installer-scan/latest.md");
    // Kanıt ayrımı korunur: şüpheli sürümler "ölçülmedi" diye yazılır.
    expect(text).toContain("statik kanıtla kırık: 2 paket");
    expect(text).toContain("ölçülmedi (şüpheli): 1 paket");
    expect(text).toContain("Unknown constant");
  });

  it("sandbox ölçümü varsa 'ölçülmedi' yerine ölçülen sayıları yazar", () => {
    const withdrawn = [
      row("0.4.300", "measured-fail"),
      row("0.4.301", "measured-ok"),
      row("0.4.302", SUSPECT_STATE),
    ];
    const text = pointerText({ withdrawn, newest: row("0.4.337", "measured-ok") });
    expect(text).toContain("sandbox'ta ölçüldü, kurulamadı: 1 paket");
    expect(text).toContain("kuruldu ama ESKİ sürüm: 1 paket");
    expect(text).toContain("ölçülmedi (şüpheli): 1 paket");
    expect(text).toContain("installerVerify.mjs --run");
  });

  it("çalışan paket yoksa uydurmaz", () => {
    const text = pointerText({ withdrawn: [row("0.4.333", "documented-broken")], newest: null });
    expect(text).toContain("doğrulanmış Artemis paketi yok");
    expect(text).not.toContain("ÇALIŞAN PAKET: VotexArtemis_");
  });
});
