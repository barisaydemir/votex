/**
 * reportCheck.test.js — RAPORU YAZMADAN DENETLEME YOLU.
 *
 * Kilitlenen değişmezler:
 *  1. Kayıtlı her bölüm raporu ölçümüyle aynıdır (bayat rapor yok).
 *  2. Denetim HİÇBİR dosyaya yazmaz; markdown olduğu gibi kalır.
 *  3. Ölçüm değişince denetim fark bulur.
 *  4. Fark `refreshReport` ile kapatılır; ikisi AYNI üreteci kullanır
 *     (tazeleme sonrası denetim temiz).
 *  5. CLI farkta çıkış kodu 1, temizde 0 verir.
 *  6. MANAGED listesinin TAMAMI denetlenir (bölüm + blok haritalı); kapsam
 *     kilidi: bir rapor listeden düşerse bu test kırmızı olur.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { dateOf, refreshReport, sectionBlocks } from "./reportBlocks.mjs";
import { checkReport, checkReports } from "./reportCheck.mjs";
import {
  BLOCK_REPORTS,
  MANAGED,
  SECTION_REPORTS,
  checkedReportPaths,
} from "./reportRegistry.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SAMPLE = SECTION_REPORTS[0];
const CLI = path.join(ROOT, "scripts", "reportCheck.mjs");

/** Örnek raporu aynı göreli yollarla geçici klasöre kopyalar. */
function copySample(tamper = "") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-check-"));
  const mdPath = path.join(dir, SAMPLE.md);
  const jsonPath = path.join(dir, SAMPLE.json);
  fs.mkdirSync(path.dirname(mdPath), { recursive: true });
  fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
  let md = fs.readFileSync(path.join(ROOT, SAMPLE.md), "utf8");
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, SAMPLE.json), "utf8"));
  if (tamper === "md") {
    // Blok İÇİNE elle satır ekle: tazeleme bunu ölçümden yeniden üretir.
    md = md.replace("<!-- AUTO:s1 -->\n", "<!-- AUTO:s1 -->\nBayat satır: 7\n");
    if (!md.includes("Bayat satır: 7")) throw new Error("test kurulumu: s1 bloğu bulunamadı");
  }
  fs.writeFileSync(mdPath, md, "utf8");
  if (tamper === "json") data.sections[0].body.push("ölçüm notu: 7");
  fs.writeFileSync(jsonPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  return { dir, mdPath, jsonPath, md };
}

function runCli(dir) {
  return spawnSync(process.execPath, [CLI, "--check", "--root", dir, "--only", SAMPLE.md], {
    cwd: ROOT,
    encoding: "utf8",
  });
}

describe("rapor denetimi — yazmadan karşılaştır", () => {
  // Tam paket yükü altında tüm raporları ölçmek 5 s sınırına (5054 ms ölçüldü)
  // dayanıyordu; iddia aynı, yalnız bounded zaman sınırı yükseltildi.
  it("kayıtlı her rapor (bölüm + blok haritalı) ölçümüyle aynı", async () => {
    const rows = await checkReports({ root: ROOT });
    expect(rows).toHaveLength(checkedReportPaths().length);
    expect(rows.filter((row) => !row.ok)).toEqual([]);
  }, 30_000);

  it("denetim dosyaya YAZMAZ (bayat markdown yerinde kalır)", () => {
    const { dir, mdPath } = copySample("md");
    const before = fs.readFileSync(mdPath, "utf8");
    const result = checkReport({ root: dir, reportPath: SAMPLE.md, jsonPath: SAMPLE.json });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("farklı");
    expect(fs.readFileSync(mdPath, "utf8")).toBe(before);
    expect(before).toContain("Bayat satır: 7");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("ölçüm değişince fark bulur", () => {
    const { dir, mdPath } = copySample("json");
    const before = fs.readFileSync(mdPath, "utf8");
    const result = checkReport({ root: dir, reportPath: SAMPLE.md, jsonPath: SAMPLE.json });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("farklı");
    expect(fs.readFileSync(mdPath, "utf8")).toBe(before);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("tazeleme aynı üreteçle kapatır: fark → refresh → temiz", () => {
    const { dir, mdPath } = copySample("md");
    expect(checkReport({ root: dir, reportPath: SAMPLE.md, jsonPath: SAMPLE.json }).ok).toBe(false);
    const data = JSON.parse(fs.readFileSync(path.join(dir, SAMPLE.json), "utf8"));
    const refreshed = refreshReport({
      reportPath: mdPath,
      measurement: data,
      blocks: sectionBlocks(data),
      meta: { date: dateOf(data.at), version: String(data.version || "—") },
    });
    expect(refreshed.changed).toBe(true);
    expect(refreshed.written).toBe(true);
    expect(checkReport({ root: dir, reportPath: SAMPLE.md, jsonPath: SAMPLE.json }).ok).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("eksik rapor fark sayılır (sessizce geçilmez)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-check-bos-"));
    const result = checkReport({ root: dir, reportPath: SAMPLE.md, jsonPath: SAMPLE.json });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("rapor yok");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("CLI temizde 0, farkta 1 ve yazmaz", () => {
    const clean = copySample();
    const ok = runCli(clean.dir);
    expect(ok.status, ok.stdout + ok.stderr).toBe(0);
    expect(ok.stdout).toContain("ölçümle aynı");
    expect(fs.readFileSync(clean.mdPath, "utf8")).toBe(clean.md);
    fs.rmSync(clean.dir, { recursive: true, force: true });

    const stale = copySample("md");
    const staleBefore = fs.readFileSync(stale.mdPath, "utf8");
    const bad = runCli(stale.dir);
    expect(bad.status, bad.stdout + bad.stderr).toBe(1);
    expect(bad.stdout).toContain("FARK:");
    expect(fs.readFileSync(stale.mdPath, "utf8")).toBe(staleBefore);
    fs.rmSync(stale.dir, { recursive: true, force: true });
  });
});

describe("denetim kapsamı — MANAGED listesinin tamamı", () => {
  it("MANAGED dışında denetlenen rapor yok, MANAGED içinde denetlenmeyen yok", () => {
    const checked = checkedReportPaths();
    // İki yön de kilitli: yeni MANAGED satırı denetim listesine de girmeli,
    // denetim listesine MANAGED olmayan bir yol da eklenemez.
    expect([...new Set(checked)].sort()).toEqual([...MANAGED].sort());
  });

  it("blok haritalı her satırın modülü ve ölçüm JSON'u var", () => {
    // Blok haritasının gerçekten yüklendiğini üstteki denetim testi ölçer
    // (`checkReports` satırı kırmızı olur); burada dosya varlığı kilitlenir.
    for (const entry of BLOCK_REPORTS) {
      expect(fs.existsSync(path.join(ROOT, entry.module)), `modül yok: ${entry.module}`).toBe(true);
      expect(fs.existsSync(path.join(ROOT, entry.json)), `ölçüm yok: ${entry.json}`).toBe(true);
    }
  });
});

/* ── "YEŞİL AMA BAYAT": VERİ ÖLÇÜMDEN YENİ ─────────────────────────────── */

describe("kaynak veri tazeliği — uyarı, çıkış kodunu değiştirmez", () => {
  /** Örnek rapor + veri kökü: `at` ve en yeni veri dosyası ayarlanabilir. */
  function copyWithData({ at, dataAt }) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-fresh-"));
    const mdPath = path.join(dir, SAMPLE.md);
    const jsonPath = path.join(dir, SAMPLE.json);
    fs.mkdirSync(path.dirname(mdPath), { recursive: true });
    fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
    const dataDir = path.join(dir, "veri");
    fs.mkdirSync(dataDir, { recursive: true });
    const record = path.join(dataDir, "kayit.bin");
    fs.writeFileSync(record, "0123456789");
    fs.utimesSync(record, new Date(dataAt), new Date(dataAt));

    const md = fs.readFileSync(path.join(ROOT, SAMPLE.md), "utf8");
    fs.writeFileSync(mdPath, md, "utf8");
    const data = JSON.parse(fs.readFileSync(path.join(ROOT, SAMPLE.json), "utf8"));
    data.at = at;
    data.dir = dataDir;
    fs.writeFileSync(jsonPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
    return { dir, mdPath };
  }

  it("veri ölçümden yeniyse staleData dolar, ok true kalır", () => {
    const { dir } = copyWithData({
      at: "2026-01-01T00:00:00.000Z",
      dataAt: "2026-02-01T00:00:00.000Z",
    });
    const row = checkReport({ root: dir, reportPath: SAMPLE.md, jsonPath: SAMPLE.json });
    expect(row.ok).toBe(true);
    expect(row.staleData.newestAt).toBe(new Date("2026-02-01T00:00:00Z").toISOString());
    expect(row.staleData.files).toBe(1);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("veri ölçümden eskiyse uyarı YOK", () => {
    const { dir } = copyWithData({
      at: "2026-03-01T00:00:00.000Z",
      dataAt: "2026-02-01T00:00:00.000Z",
    });
    const row = checkReport({ root: dir, reportPath: SAMPLE.md, jsonPath: SAMPLE.json });
    expect(row.ok).toBe(true);
    expect(row.staleData).toBeNull();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("CLI BAYAT VERİ basar ama çıkış kodu 0 kalır (metin ölçümle aynı)", () => {
    const { dir, mdPath } = copyWithData({
      at: "2026-01-01T00:00:00.000Z",
      dataAt: "2026-02-01T00:00:00.000Z",
    });
    const before = fs.readFileSync(mdPath, "utf8");
    const out = spawnSync(process.execPath, [CLI, "--root", dir, "--only", SAMPLE.md], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(out.status, out.stdout + out.stderr).toBe(0);
    expect(out.stdout).toContain(`BAYAT VERİ: ${SAMPLE.md}`);
    expect(out.stdout).toContain("kaynak verisi ölçümden yeni");
    expect(fs.readFileSync(mdPath, "utf8")).toBe(before);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
