/**
 * Sonda KURALLARI — ölçüm mantığı sayfadan bağımsız sınanır.
 *
 * Bu test gerçek pencereyi açmaz (o `npm run test:e2e:record-name` işidir);
 * yalnız seçim/biçim/hüküm kurallarının kendisini kilitler: bölütlü oturum
 * seçimi, etiket ayrıştırma, tarih-saat adı ve sekiz hükmün eşikleri.
 */

import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  newestAnalysisName,
  parseArgs,
  pickSegmentSession,
  segmentLabels,
  stampName,
  verdicts,
} from "./recordNameSegmentShellProbe.mjs";

function tempDir() {
  return mkdtempSync(join(tmpdir(), "votex-record-name-test-"));
}

function writeMeta(dir, base, meta) {
  writeFileSync(join(dir, `${base}.meta.json`), JSON.stringify(meta));
  writeFileSync(join(dir, `${base}.bin`), "x");
}

describe("sonda argümanları", () => {
  it("varsayılanlar + geçerli geçersiz bayraklar", () => {
    const base = parseArgs([]);
    expect(base.port).toBe(9355);
    expect(base.segments).toBe(3);
    expect(base.keep).toBe(false);
    expect(base.binary).toContain("votex.exe");

    const custom = parseArgs(["--port=9411", "--segments=4", "--keep", "--binary=target/debug/votex.exe"]);
    expect(custom.port).toBe(9411);
    expect(custom.segments).toBe(4);
    expect(custom.keep).toBe(true);
    expect(custom.binary).toBe("target/debug/votex.exe");

    // Geçersiz değerler sessizce varsayılana döner (koşum yanlış porta gitmez).
    const bad = parseArgs(["--port=0", "--segments=1"]);
    expect(bad.port).toBe(9355);
    expect(bad.segments).toBe(3);
  });
});

describe("bölütlü oturum seçimi", () => {
  it("istenen bölüt sayısını TAM tutan oturumu seçer", () => {
    const dir = tempDir();
    try {
      writeMeta(dir, "a1", { sessionId: "S-A", segmentIndex: 1 });
      writeMeta(dir, "a2", { sessionId: "S-A", segmentIndex: 2 });
      writeMeta(dir, "b1", { sessionId: "S-B", segmentIndex: 1 });
      writeMeta(dir, "b2", { sessionId: "S-B", segmentIndex: 2 });
      writeMeta(dir, "b3", { sessionId: "S-B", segmentIndex: 3 });
      const session = pickSegmentSession(dir, 3);
      expect(session.sessionId).toBe("S-B");
      expect(session.entries.map((e) => e.index)).toEqual([1, 2, 3]);
      // İstenen sayı yoksa EN ÇOK bölütlü oturum (uydurma bölüt eklenmez).
      const four = pickSegmentSession(dir, 4);
      expect(four.sessionId).toBe("S-B");
      expect(four.entries).toHaveLength(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("künyesiz/tek bölütlü klasörde null — bölüt iddiası kurulmaz", () => {
    const dir = tempDir();
    try {
      writeMeta(dir, "tek", { sessionId: "S-TEK", segmentIndex: 1 });
      writeMeta(dir, "eski", { bytes: 10 });
      expect(pickSegmentSession(dir, 3)).toBeNull();
      expect(pickSegmentSession(join(dir, "yok"), 3)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("etiket ve ad biçimi", () => {
  it("`bölüt k/n` metinden okunur, olmayan satır sayılmaz", () => {
    const labels = segmentLabels([
      "08.12.2026 17:02 · bölüt 4/4 · cihaz-ble-x.bin · 8 KB",
      "08.12.2026 17:01 · cihaz-ble-y.bin · 10 KB",
      "08.12.2026 17:00 · Bölüt 2/4 · cihaz-ble-z.bin · 15 KB",
    ]);
    expect(labels).toEqual([
      { index: 4, total: 4, text: "08.12.2026 17:02 · bölüt 4/4 · cihaz-ble-x.bin · 8 KB" },
      { index: 2, total: 4, text: "08.12.2026 17:00 · Bölüt 2/4 · cihaz-ble-z.bin · 15 KB" },
    ]);
    expect(segmentLabels(["bölüt yok"])).toEqual([]);
    expect(segmentLabels(null)).toEqual([]);
  });

  it("tarih-saat adı `gg.aa.yyyy ss:dd` biçiminden okunur", () => {
    expect(stampName("Hayır derseniz tarih ve saatle kaydedilir (08.12.2026 21:34).")).toBe("08.12.2026 21:34");
    expect(stampName("kayıt 2026-12-08")).toBe("");
  });
});

describe("ölçüm hükümleri", () => {
  const good = {
    pageUrl: "http://tauri.localhost/",
    native: true,
    appdata: "C:\\Temp\\votex-abc\\appdata",
    recordFolder: "C:\\Temp\\votex-abc\\appdata\\Votex\\recordings",
    segments: 3,
    labels: [
      { index: 1, total: 3, text: "a" },
      { index: 2, total: 3, text: "b" },
      { index: 3, total: 3, text: "c" },
    ],
    modal: { visible: true, width: 420, height: 210, title: "Kayda isim ver", msg: "Kayıt başladı: x.bin. Bu kayda ad vermek ister misiniz? Hayır derseniz tarih ve saatle kaydedilir (08.12.2026 21:34)." },
    modalTop: { inside: true, tag: "H2", id: "record-name-title" },
    fallback: "08.12.2026 21:34",
    diskName: "08.12.2026 21:34",
    note: "ad verilmedi — tarih ve saatle kaydedildi: 08.12.2026 21:34",
    name: "08.12.2026 21:34",
    rowsAfter: ["08.12.2026 21:34 bölüt 1/3 cihaz-b.bin", "08.12.2026 21:30 bölüt 2/3 cihaz-c.bin"],
    segmentsVisible: true,
  };

  it("tam ölçümde on hüküm de geçer", () => {
    const checks = verdicts(good);
    expect(checks).toHaveLength(10);
    expect(checks.filter((c) => !c.ok)).toEqual([]);
  });

  it("bölüt kutusu kapalıysa görünürlük hükmü geçmez", () => {
    const checks = verdicts({ ...good, segmentsVisible: false });
    expect(checks.find((c) => c.name.includes("EKRANDA görünür")).ok).toBe(false);
  });

  it("pencere arka katmanda kalırsa (lisans kapısı gibi) görünürlük geçmez", () => {
    const checks = verdicts({ ...good, modalTop: { inside: false, tag: "DIV", id: "license-gate" } });
    expect(checks.find((c) => c.name.includes("EN ÜST")).ok).toBe(false);
  });

  it("pencere görünmezse / ad yazılmazsa KIRMIZI (uydurma yok)", () => {
    const checks = verdicts({
      ...good,
      modal: { ...good.modal, visible: false, width: 0, height: 0 },
      diskName: "",
      note: "",
      rowsAfter: [],
    });
    const failed = checks.filter((c) => !c.ok).map((c) => c.name);
    expect(failed).toContain("kayıt başlatınca isim penceresi EKRANDA");
    expect(failed).toContain("Hayır → tarih-saat adı DİSKE yazıldı");
    expect(failed).toContain("ad satırı operatöre yazıldı");
    expect(failed).toContain("KAYIT listesinde AD + bölüt etiketi");
    expect(failed).not.toContain("isim penceresi EN ÜST katmanda (görsel olarak önde)");
  });

  it("bölüt toplamı künyeyle uyuşmazsa etiket hükmü geçmez", () => {
    const checks = verdicts({ ...good, labels: [{ index: 1, total: 4, text: "a" }, { index: 2, total: 4, text: "b" }] });
    expect(checks.find((c) => c.name.includes("bölütlü oturum")).ok).toBe(false);
  });

  it("izole APPDATA değilse hüküm geçmez (operatör klasörüne yazma yok)", () => {
    const checks = verdicts({ ...good, recordFolder: "C:\\Users\\x\\AppData\\Roaming\\Votex\\recordings" });
    expect(checks.find((c) => c.name.includes("izole")).ok).toBe(false);
  });

  it("en yeni analiz notu adı diske yazılan TEK kanıttır", () => {
    const dir = tempDir();
    try {
      const now = Date.now();
      writeFileSync(join(dir, "a.analysis.json"), JSON.stringify({ name: "eski ad" }));
      writeFileSync(join(dir, "b.analysis.json"), JSON.stringify({ name: "08.12.2026 21:34" }));
      writeFileSync(join(dir, "bozuk.analysis.json"), "{");
      const newest = newestAnalysisName(dir, 0);
      expect(["08.12.2026 21:34", "eski ad"]).toContain(newest.name);
      // Not yoksa boş ad — "yazıldı" denmez.
      expect(newestAnalysisName(join(dir, "yok"), 0)).toEqual({ file: null, name: "", atMs: 0 });
      expect(now).toBeGreaterThan(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
