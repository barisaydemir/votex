import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  GAP_BUCKETS,
  GATE_MIN_MS,
  GATE_STEP_MS,
  MIN_GAPS,
  gapGate,
  gapHistogram,
  gapStats,
  gapsOf,
  liveRecoverySection,
  liveSilenceSection,
  readRecoveryEvidence,
  roundUpTo,
  runArrivalGapProbe,
} from "./arrivalGapProbe.mjs";
import { LINK_SILENT_MS } from "../ui/device/linkHealth.js";

describe("arrivalGapProbe — boşluklar", () => {
  it("ardışık damga farkını alır, sıra bozulmasını sayar", () => {
    const { gaps, outOfOrder } = gapsOf([
      { ms: 1000 }, { ms: 1060 }, { ms: 1050 }, { ms: 1060 }, { ms: 1120 },
    ]);
    // Fark ≤ 0 boşluk değil; iki kez sayılır (gizlenmez).
    expect(gaps).toEqual([60, 60]);
    expect(outOfOrder).toBe(2);
    expect(gapsOf([{ ms: 5 }])).toEqual({ gaps: [], outOfOrder: 0 });
    expect(gapsOf([{ ms: null }, { ms: 1000 }, { ms: "abc" }])).toEqual({ gaps: [], outOfOrder: 0 });
  });
});

describe("arrivalGapProbe — dağılım", () => {
  it("seçim kuralı sorted[floor(n·p)]: dört değerde p50 üçüncüsüdür", () => {
    const stats = gapStats([10, 20, 30, 40]);
    expect(stats.count).toBe(4);
    expect(stats.p50).toBe(30);
    expect(stats.max).toBe(40);
    expect(stats.gte2s).toBe(0);
    expect(gapStats([10, 2000, 4000])).toMatchObject({ gte1s: 2, gte2s: 2, gte4s: 1 });
    expect(gapStats([]).count).toBe(0);
    expect(gapStats([]).max).toBe(null);
    // Bozuk (negatif/NaN) değer dağılıma girmez.
    expect(gapStats([10, -5, "abc", 20]).count).toBe(2);
  });

  it("her boşluk TEK kovaya düşer, sınırlar kapalı aralık", () => {
    const rows = gapHistogram([49, 50, 999, 1000, 3999, 4000]);
    expect(rows.map((r) => r.count)).toEqual([1, 1, 0, 0, 0, 0, 1, 1, 1, 1]);
    expect(rows.reduce((sum, r) => sum + r.count, 0)).toBe(6);
    expect(rows[rows.length - 1].share).toBe(1 / 6);
    // Kovalar aralıksız ve sıralı: komşu sınırlar birbirini izler.
    for (let i = 1; i < GAP_BUCKETS.length; i += 1) {
      expect(GAP_BUCKETS[i].min).toBe(GAP_BUCKETS[i - 1].max + 1);
    }
    expect(gapHistogram([])[0].share).toBe(null);
  });

  it("yukarı yuvarlama ölçüsüzse sayı uydurmaz", () => {
    expect(roundUpTo(1399)).toBe(1500);
    expect(roundUpTo(1399 * 1.5)).toBe(2500);
    expect(roundUpTo(0)).toBe(null);
    expect(roundUpTo(null)).toBe(null);
    expect(roundUpTo(1399, GATE_STEP_MS)).toBe(1500);
  });
});

describe("arrivalGapProbe — duraklama kapısı", () => {
  const decisive = { count: 487_531, p999: 241, p9999: 361, max: 1399 };

  it("net ölçümde kapı 1,5 × en büyük, 500 ms katına yuvarlanır", () => {
    // Ölçüm 0.4.762'de eski kapıya (4 000 ms) karşı koştu; karar o gün verildi.
    const gate = gapGate({ stats: decisive, records: 92, currentMs: 4000 });
    expect(gate.decisive).toBe(true);
    expect(gate.tightens).toBe(true);
    expect(gate.wantedMs).toBe(2500);
    expect(gate.gateMs).toBe(2500);
    expect(gate.currentMs).toBe(4000);
    expect(gate.gateMs / decisive.max).toBeGreaterThan(1.5);
    // Bugünkü kapı (LINK_SILENT_MS) bu ölçümle DOĞRULANIR: daraltma yok.
    const today = gapGate({ stats: decisive, records: 92 });
    expect(today.currentMs).toBe(LINK_SILENT_MS);
    expect(today.gateMs).toBe(LINK_SILENT_MS);
    expect(today.tightens).toBe(false);
  });

  it("ölçüm yalnız DARALTIR: mevcut kapıyı büyüten öneri kapı sayılmaz", () => {
    const gate = gapGate({ stats: { ...decisive, p999: 361, max: 3000 }, records: 92, currentMs: 4000 });
    expect(gate.decisive).toBe(true);
    expect(gate.wantedMs).toBe(4500);
    expect(gate.tightens).toBe(false);
    expect(gate.gateMs).toBe(4000);
    // Zaten 2 500 ms'deyken ölçüm aynı sayıyı doğrular, "daralttı" demez.
    expect(gapGate({ stats: decisive, records: 92, currentMs: 2500 }).tightens).toBe(false);
  });

  it("kapı tabanın altına inmez", () => {
    const gate = gapGate({ stats: { count: 20_000, p999: 5, max: 20 }, records: 5, currentMs: 4000 });
    expect(gate.wantedMs).toBe(500);
    expect(gate.gateMs).toBe(GATE_MIN_MS);
    expect(gate.tightens).toBe(true);
  });

  it("iki kümeli dağılım (duraklama) varken eşik YAZILMAZ", () => {
    const gate = gapGate({
      stats: { count: 20_000, p999: 361, max: 361 * 10 },
      records: 5,
    });
    expect(gate.decisive).toBe(false);
    expect(gate.gateMs).toBe(null);
    expect(gate.reason).toContain("iki kümeli");
  });

  it("kanıt yetersizse ölçüm yok (eşik 0 yazılmaz)", () => {
    expect(gapGate({ stats: decisive, records: 1 }).decisive).toBe(false);
    expect(gapGate({ stats: { ...decisive, count: MIN_GAPS - 1 }, records: 5 }).gateMs).toBe(null);
    expect(gapGate({ stats: { count: MIN_GAPS, max: 0 }, records: 5 }).gateMs).toBe(null);
    expect(gapGate({}).reason).toContain("kayıt yetersiz");
  });
});

describe("arrivalGapProbe — canlı doğrulama bölümü", () => {
  const cycle = {
    measuredAt: "2026-12-02T20:00:00.000Z",
    gateMs: 2500,
    device: { name: "PROTON · -55 dBm", id: "PeripheralId(AA:BB)" },
    page: { title: "Votex 0.4.763 — Magnetic Anomaly Analysis" },
    samples: [
      { t: 1000, level: "ok", text: "Bağlı · 40 paket/sn · son veri 60 ms önce" },
      { t: 3500, level: "silent", text: "Bağlı ama 2.5 sn veri yok — cihaz sessiz" },
      { t: 4100, level: "ok", text: "Bağlı · 0 paket/sn · son veri 0 ms önce" },
    ],
  };

  it("kanıttan sayıları ve hükmü yazar", () => {
    const lines = liveSilenceSection(cycle).join("\n");
    expect(lines).toContain("## 4) Canlı doğrulama — gerçek cihaz");
    expect(lines).toContain("2,5 sn");
    expect(lines).toContain("3,1 sn");
    expect(lines).toContain("canlı akışta doğrulandı");
    expect(lines).toContain("PROTON");
    // Sınırlar canlı bölümün altında ayrıca yazılır.
    expect(lines).toContain("Canlı doğrulama sınırları");
  });

  it("çevrim yoksa hüküm 'doğrulanamadı' olur, uydurulmaz", () => {
    const lines = liveSilenceSection({ ...cycle, samples: [cycle.samples[0]] }).join("\n");
    expect(lines).toContain("doğrulanamadı");
  });

  it("kanıt yoksa bölüm hiç yazılmaz", () => {
    expect(liveSilenceSection(null)).toEqual([]);
    expect(liveSilenceSection({})).toEqual([]);
    expect(liveSilenceSection({ samples: [] })).toEqual([]);
  });

  it("rapor üreticisi kanıt JSON'unu okur ve bölümü ekler", () => {
    const dir = mkdtempSync(join(tmpdir(), "votex-alim-canli-"));
    const outDir = mkdtempSync(join(tmpdir(), "votex-alim-canli-rapor-"));
    try {
      const writeRecord = (name, gaps) => {
        writeFileSync(join(dir, `${name}.bin`), Buffer.from([1]));
        let ms = 1_000_000;
        const rows = ["arrived_ms,offset,bytes", `${ms},0,41`];
        gaps.forEach((gap, i) => {
          ms += gap;
          rows.push(`${ms},${(i + 1) * 41},41`);
        });
        writeFileSync(join(dir, `${name}.arrivals.csv`), `${rows.join("\n")}\n`);
      };
      writeRecord("kayit-a", Array(30).fill(60));
      writeRecord("kayit-b", Array(30).fill(60));
      writeFileSync(join(outDir, "alim-boslugu-canli.json"), `${JSON.stringify(cycle)}\n`);
      const result = runArrivalGapProbe({ dir, outDir, limit: 10 });
      expect(readFileSync(result.reportPath, "utf8")).toContain("## 4) Canlı doğrulama");
      // Bozuk kanıt raporu DÜŞÜRMEZ; bölüm sessizce yazılmaz.
      writeFileSync(join(outDir, "alim-boslugu-canli.json"), "{bozuk");
      const again = runArrivalGapProbe({ dir, outDir, limit: 10 });
      expect(readFileSync(again.reportPath, "utf8")).not.toContain("## 4) Canlı doğrulama");
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});

describe("arrivalGapProbe — kontrollü kesinti bölümü", () => {
  const cycle = {
    version: 1,
    kind: "recovery",
    artificial: true,
    manualReconnect: false,
    measuredAt: "2026-12-03T09:18:56.000Z",
    cutAt: Date.parse("2026-12-03T09:18:56.885Z"),
    reconnectBaseDelayMs: 1500,
    device: { link: "Bağlı: PROTON", option: "PROTON · -62 dBm", dbm: -62 },
    samples: [
      { t: 1_000, level: "ok", text: "Bağlı · 16 paket/sn · son veri 33 ms önce" },
      { t: 1_000, level: "offline", text: "Bağlı değil" },
      { t: 9_000, level: "waiting", text: "Bağlı · henüz veri yok (2 ms)" },
      { t: 14_200, level: "ok", text: "Bağlı · 16 paket/sn · son veri 33 ms önce" },
    ],
  };

  it("kesinti ve toparlanmayı sınırlarıyla yazar", () => {
    const lines = liveRecoverySection(cycle).join("\n");
    expect(lines).toContain("## 5) Kontrollü kesinti — toparlanma (yapay)");
    expect(lines).toContain("13,2 sn");
    expect(lines).toContain("16/sn");
    expect(lines).toContain("-62 dBm");
    expect(lines).toContain("MENZİL testi DEĞİL");
    expect(lines).toContain("Kontrollü kesinti sınırları");
  });

  it("kanıt yoksa/bozuksa bölüm hiç yazılmaz", () => {
    expect(liveRecoverySection(null)).toEqual([]);
    expect(liveRecoverySection({})).toEqual([]);
    expect(liveRecoverySection({ kind: "recovery", samples: [] })).toEqual([]);
  });

  it("rapor üreticisi kontrollü kanıtı okur ve §5'i ekler", () => {
    const dir = mkdtempSync(join(tmpdir(), "votex-toparlanma-"));
    const outDir = mkdtempSync(join(tmpdir(), "votex-toparlanma-rapor-"));
    try {
      writeFileSync(join(dir, "kayit-a.bin"), Buffer.from([1]));
      let ms = 1_000_000;
      const rows = ["arrived_ms,offset,bytes", `${ms},0,41`];
      for (let i = 0; i < 30; i += 1) {
        ms += 60;
        rows.push(`${ms},${(i + 1) * 41},41`);
      }
      writeFileSync(join(dir, "kayit-a.arrivals.csv"), `${rows.join("\n")}\n`);
      expect(readRecoveryEvidence(outDir)).toBeNull();
      writeFileSync(join(outDir, "alim-boslugu-toparlanma.json"), `${JSON.stringify(cycle)}\n`);
      expect(readRecoveryEvidence(outDir)?.kind).toBe("recovery");
      const result = runArrivalGapProbe({ dir, outDir, limit: 10 });
      expect(readFileSync(result.reportPath, "utf8")).toContain("## 5) Kontrollü kesinti");
      // Bozuk kanıt raporu DÜŞÜRMEZ; yalnız bölüm sessizce yazılmaz.
      writeFileSync(join(outDir, "alim-boslugu-toparlanma.json"), "{bozuk");
      const again = runArrivalGapProbe({ dir, outDir, limit: 10 });
      expect(readFileSync(again.reportPath, "utf8")).not.toContain("## 5) Kontrollü kesinti");
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});

describe("arrivalGapProbe — rapor metni ölçümden türer", () => {
  it("sabit 1 399 ms / 361 ms yazmaz; kaydı adıyla ve binlik ayırıcıyla yazar", () => {
    const dir = mkdtempSync(join(tmpdir(), "votex-alim-bosluk-"));
    const outDir = mkdtempSync(join(tmpdir(), "votex-alim-rapor-"));
    try {
      const writeRecord = (name, gaps) => {
        writeFileSync(join(dir, `${name}.bin`), Buffer.from([1]));
        let ms = 1_000_000;
        const rows = ["arrived_ms,offset,bytes", `${ms},0,41`];
        gaps.forEach((gap, i) => {
          ms += gap;
          rows.push(`${ms},${(i + 1) * 41},41`);
        });
        writeFileSync(join(dir, `${name}.arrivals.csv`), `${rows.join("\n")}\n`);
      };
      // 10 001 + 200 boşluk: p99,9 400 ms · en büyük 1 234 ms → tek kümeli.
      writeRecord("kayit-a", [...Array(9_989).fill(60), ...Array(11).fill(400), 1_234]);
      writeRecord("kayit-b", Array(200).fill(60));
      const result = runArrivalGapProbe({ dir, outDir, limit: 10 });
      const report = readFileSync(result.reportPath, "utf8");
      expect(result.gate.decisive).toBe(true);
      expect(result.stats.max).toBe(1_234);
      // Binlik ayırıcı TEK biçim: özet tablosu ve başlık aynı yazımı kullanır.
      expect(report).toContain("| en büyük | 1 234 |");
      expect(report).toContain("- En büyük boşluk: **1 234 ms**");
      expect(report).not.toContain("1 399");
      expect(report).not.toContain("361");
      // Sınır satırı VERİDEN türer: en büyük boşluğun kaydı adıyla yazılır.
      expect(report).toContain("Tek bir 1 234 ms boşluk (kayit-a kaydında)");
      expect(report).toContain("p99,99 yalnız 400 ms olsa da");
      expect(report).toContain("Duraklama kapısı (`LINK_SILENT_MS`): **2 500 → 2 000 ms**");
      expect(report).toContain("Ölçümde ≥2 s boşluk **0** çıktı");
      expect(report).toContain("yani bu arşivde kayıt içi duraklama yok");
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});

describe.runIf(process.env.VOTEX_ARRIVAL_GAP_AUDIT === "1")("arrivalGapProbe — gerçek kayıt", () => {
  it("gerçek kayıtlarda boşluk dağılımını ölçer ve raporu yazar", () => {
    // 0.4.762 kararı 4 000 ms'lik ESKİ kapıya karşı verildi; rapor o kararı kaydeder.
    const result = runArrivalGapProbe({ currentMs: 4000 });
    expect(result.error ?? null).toBeNull();
    // Sınır satırı SABİT sayı taşımaz: en kötü boşluğun KAYDI adıyla yazılır.
    const worst = [...result.records].sort((a, b) => (b.stats.max ?? 0) - (a.stats.max ?? 0))[0];
    const report = readFileSync(result.reportPath, "utf8");
    expect(report).toContain(`(${worst.name.replace(/\.bin$/i, "")} kaydında) kapıyı belirler`);
    const groupedMax = String(worst.stats.max).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    expect(report).toContain(`Tek bir ${groupedMax} ms boşluk`);
    // Karar kaydı korunur, bugünkü sabit ayrı yazılır.
    expect(report).toContain("**4 000 → 2 500 ms**");
    expect(report).toContain("Bugünkü sabit (`LINK_SILENT_MS`): **2 500 ms**");
    expect(result.reportPath).toMatch(/alim-boslugu\.md$/);
    expect(result.stats.count).toBeGreaterThan(0);
    expect(result.records.length).toBeGreaterThan(0);
    expect(Number.isFinite(result.stats.max)).toBe(true);
  });
});
