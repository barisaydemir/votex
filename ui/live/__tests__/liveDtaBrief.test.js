/**
 * liveDtaBrief.test.js — CANLI 3D → DTA bağlamı.
 *
 * Ölçülen sözleşmeler (operatör: "cihaz VOTEX'e gelen veriyi yorumlayabilsin"):
 *   - özet YALNIZ panelin gerçek verisinden kurulur; içerik yoksa özet yok,
 *   - ölçülen çerçeve ile operatör çerçevesi metinde AYRILIR,
 *   - metin ölçüm dilini korur: hücre = tarama sırası, tespit = aday,
 *     defterden korunan satır "önceki turdan" der,
 *   - liste kırpılır (token bütçesi) ve kırpıldığı yazılır,
 *   - DTA sistem promptu CANLI 3D semantiğini ve `votex_live3d` şemasını taşır,
 *   - panelde 🧠 düğmesi + durum satırı vardır (tek gönderim yolu).
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  LIVE_DTA_BRIEF_SCHEMA,
  buildLiveDtaBrief,
  formatLiveDtaBriefText,
} from "../liveDtaBrief.js";

const root = process.cwd();
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const promptTxt = fs.readFileSync(
  path.join(root, "Derin_Tarama_Asistan", "core", "prompt.txt"),
  "utf8",
);

function sampleBrief(overrides = {}) {
  return buildLiveDtaBrief({
    frame: { widthM: 24.1, lengthM: 12.1 },
    source: "measured",
    cells: Array.from({ length: 120 }, (_, i) => ({ magnetic: 40 + (i % 7) })),
    sensitivity: 62,
    ntRange: 5.2,
    positionNote: "Konum ölçüldü: 8,4 m yürüyüş izi",
    analysis: {
      gridRes: 32,
      rows: [
        {
          index: 0,
          label: "1. BOŞLUK",
          tier: "güçlü",
          widthM: 1.4,
          lengthM: 2.2,
          depthM: 3.1,
          magnetic: 58.2,
          confidence: 0.72,
          scanPosition: "x4/y7",
        },
        {
          index: 1,
          label: "2. BOŞLUK",
          tier: "orta",
          widthM: 0.9,
          lengthM: 1.1,
          depthM: null,
          depthKnown: false,
          magnetic: 49.5,
          stale: true,
        },
      ],
      detections: [{}, {}],
      keptCount: 1,
      claimedArea: 6,
      text: "120 hücre · 2 küme",
    },
    passes: [{ direction: "+x", level: 2, fromCount: 0, toCount: 18 }],
    cadence: { auto: true, intervalMs: 2500 },
    viewMode: "probe-radar",
    ...overrides,
  });
}

describe("buildLiveDtaBrief", () => {
  it("içerik yoksa özet üretmez", () => {
    expect(buildLiveDtaBrief({})).toBeNull();
    expect(buildLiveDtaBrief({ frame: null, cells: [], analysis: null })).toBeNull();
  });

  it("çerçeve, yüzey ve analiz sayılarını taşır", () => {
    const brief = sampleBrief();
    expect(brief.schema).toBe(LIVE_DTA_BRIEF_SCHEMA);
    expect(brief.caseType).toBe("live3d");
    expect(brief.frame).toMatchObject({ widthM: 24.1, lengthM: 12.1, measured: true, hasFrame: true });
    expect(brief.surface.cells).toBe(120);
    expect(brief.surface.ntRange).toBe(5.2);
    expect(brief.surface.signal).toBe("|B|");
    expect(brief.analysis).toMatchObject({ rows: 2, detections: 2, keptCount: 1, claimedArea: 6 });
    expect(brief.position.note).toContain("8,4 m");
    expect(brief.cadence).toEqual({ auto: true, intervalMs: 2500 });
  });

  it("satır metni panel biçiminden gelir; ölçülmeyen değer 'belirsiz' der", () => {
    const brief = sampleBrief();
    expect(brief.detections[0]).toMatchObject({ label: "1. BOŞLUK", index: 1 });
    expect(brief.detections[0].text).toContain("1. BOŞLUK");
    expect(brief.detections[1]).toMatchObject({ stale: true });
    expect(brief.detections[1].text).toContain("önceki turdan");
  });

  it("operatör çerçevesini ölçülen çerçeveden ayırır", () => {
    const brief = sampleBrief({ source: "operator" });
    expect(brief.frame.measured).toBe(false);
    expect(formatLiveDtaBriefText(brief)).toContain("operatör çerçevesi");
  });

  it("listeleri kırpar ve kırpıldığını yazar", () => {
    const rows = Array.from({ length: 25 }, (_, i) => ({ index: i, label: `#${i}` }));
    const brief = sampleBrief({
      analysis: { gridRes: 32, rows, detections: rows, keptCount: 0, claimedArea: 1, text: "" },
    });
    expect(brief.detections).toHaveLength(20);
    expect(brief.truncated).toBe(true);
    const text = formatLiveDtaBriefText(brief);
    expect(text).toContain("liste kırpıldı");
  });
});

describe("formatLiveDtaBriefText", () => {
  it("ölçüm dilini ve sınırları taşır", () => {
    const text = formatLiveDtaBriefText(sampleBrief());
    expect(text).toContain("CANLI 3D VAKA ÖZETİ");
    expect(text).toContain("24,1 × 12,1 m (measured) · ölçülen çerçeve");
    expect(text).toContain("TARAMA SIRASI");
    expect(text).toContain("nesne kimliği/kesin teşhis değildir");
    expect(text).toContain("OPERATÖR GEÇİŞ BEYANLARI");
    expect(text).toContain("2. BOŞLUK");
    expect(text).toContain("önceki turdan");
    expect(text).toContain("derinlik belirsiz");
  });

  it("metnin tamamı tek biçim: çerçeve/poz/yüzey/tespit ondalıkları virgüllü", () => {
    const brief = buildLiveDtaBrief({
      frame: { widthM: 24.1, lengthM: 12.3 },
      source: "measured",
      cells: [{ magnetic: 40 }, { magnetic: 41 }],
      ntRange: 5.2,
      sensitivity: 62,
      pose: { xM: 10.2, yM: 15.7, headingDeg: 12.5, headingOk: true, frame: "scan-m" },
      analysis: {
        gridRes: 16,
        rows: [{ index: 0, label: "1. BOŞLUK", widthM: 1.4, lengthM: 2.2, depthM: 3.1 }],
        detections: [{}],
      },
    });
    const text = formatLiveDtaBriefText(brief);
    expect(text).toContain("24,1 × 12,3 m");
    expect(text).toContain("nT aralığı 5,2");
    expect(text).toContain("operatör pozu 10,2, 15,7 m");
    expect(text).toContain("baş 12,5°");
    expect(text).toContain("1,4 × 2,2 m");
    expect(text).toContain("3,1 m");
    // Tek biçim kilidi: metinde noktalı ondalık KALMAZ (JSON sayı kalır).
    expect(text).not.toMatch(/\d\.\d/);
    expect(brief.frame.widthM).toBe(24.1);
  });

  it("sayısal manyetik kanıtı taşır: taban/σ/tepe sapma, tespit |B| + sapma + z", () => {
    const brief = buildLiveDtaBrief({
      frame: { widthM: 24, lengthM: 12 },
      source: "measured",
      cells: [{ magnetic: 40 }, { magnetic: 41 }, { magnetic: 42 }, { magnetic: 58 }],
      lowField: { median: 41.5, sigma: 2.5, threshold: 34, cells: 0, share: 0, measured: true },
      noiseFloor: { floor: 1.4, measured: true },
      analysis: {
        gridRes: 16,
        sensitivityParams: {
          seedZ: 1.75, confirmedZ: 3.5, confirmedConf: 0.62,
          minConfidence: 0.45, minArea: 40, lowSeedZ: 2.5,
        },
        rows: [{
          index: 0, label: "1. METAL", magnetic: 58, zScore: 6.6, widthM: 1, lengthM: 1, depthM: 2,
          tier: "confirmed", strengthWord: "güçlü", score: 0.74, confidencePct: 72, measuredRegion: false,
        }],
        detections: [{}],
      },
    });
    expect(brief.field).toMatchObject({
      unit: "nT", median: 41.5, sigma: 2.5, min: 40, max: 58, peakAnomaly: 16.5,
      lowThreshold: 34, noiseFloor: 1.4, cells: 4,
    });
    expect(brief.detections[0]).toMatchObject({
      magnetic: 58, zScore: 6.6, anomaly: 16.5,
      // Kademe UYGULAMADAN gelir: sabit z bandı yok. `tier` kod, `tierWord` sözcük.
      tier: "confirmed", tierWord: "güçlü", score: 0.74, confidencePct: 72, measuredRegion: false,
    });
    // Alanlar tekrar taşınmaz: `signal` metni ve `tierWhy` kaldırıldı.
    expect(brief.detections[0].signal).toBeUndefined();
    expect(brief.detections[0].tierWhy).toBeUndefined();
    expect(brief.field.signal).toBeUndefined();
    expect(brief.analysis.sensitivity).toMatchObject({
      seedZ: 1.75, confirmedZ: 3.5, confirmedConf: 0.62, minConfidence: 0.45, minArea: 40, lowSeedZ: 2.5,
    });
    const text = formatLiveDtaBriefText(brief);
    // METİN Türkçe ondalık virgülle yazar (prompt örnekleriyle aynı biçim);
    // JSON alanları sayı kalır (yukarıdaki `toMatchObject` 41.5 doğrular).
    expect(text).toContain("Manyetik alan: taban 41,5 nT");
    expect(text).toContain("σ 2,5 nT");
    expect(text).toContain("tepe sapma +16,5 nT");
    expect(text).toContain("gürültü tabanı 1,4 nT");
    expect(text).toContain("|B| 58 nT · sapma +16,5 nT · z 6,6");
    expect(text).not.toContain("41.5");
    expect(text).toContain("renk yalnız gösterimdir");
    expect(text).toContain("Gürültü tabanından küçük sapma bulgu değildir");
    expect(text).toContain("Kademe eşikleri (uygulama ölçümü): onaylı z ≥ 3,5");
    expect(text).toContain("aday güven ≥ 0,45");
    expect(text).toContain("{kademe: confirmed}");
    expect(text).toContain("sabit z bandından DEĞİL");
  });

  it("gürültü tabanı ölçülemediyse sebebi yazılır (0 nT denmez)", () => {
    const brief = buildLiveDtaBrief({
      frame: { widthM: 12, lengthM: 9 },
      cells: [{ magnetic: 41 }, { magnetic: 42 }],
      lowField: { median: 41.5, sigma: 2.5, threshold: 34, cells: 0, share: 0 },
      noiseFloor: { measured: false, floor: null, why: "durgun durak yok" },
      analysis: { gridRes: 16, rows: [{ label: "1. BOŞLUK", magnetic: 41 }], detections: [{}] },
    });
    expect(brief.field.noiseFloor).toBeNull();
    expect(brief.field.noiseFloorWhy).toBe("durgun durak yok");
    const text = formatLiveDtaBriefText(brief);
    expect(text).toContain("gürültü tabanı ölçülemedi: durgun durak yok");
    expect(text).not.toContain("gürültü tabanı 0 nT");
  });

  it("özet yoksa boş metin döner", () => {
    expect(formatLiveDtaBriefText(null)).toBe("");
  });
});

describe("DTA sözleşmesi", () => {
  it("sistem promptu CANLI 3D semantiğini ve şemayı anlatır", () => {
    expect(promptTxt).toContain("VOTEX CANLI 3D");
    expect(promptTxt).toContain("votex_live3d");
    // Sayısal okuma DTA'ya öğretilir: renk değil |B|/taban/sigma/z.
    expect(promptTxt).toContain("SAYISAL OKUMA");
    expect(promptTxt).toContain("field.lowThreshold");
    expect(promptTxt).toContain("anomali = |B| − taban");
    // Sabit z bandı YOK: kademe uygulamanın kendi eşiğinden okunur.
    expect(promptTxt).toContain("KADEME = UYGULAMANIN ESIGI");
    expect(promptTxt).not.toContain("|z| < 3");
    expect(promptTxt).toContain("analysis.sensitivity");
    expect(promptTxt).toContain("hucre = TARAMA SIRASI");
    expect(promptTxt).toContain("KONUM KAPISI");
    expect(promptTxt).toContain("Metre iddiasi yoktur");
    expect(promptTxt).toContain("|B| = hypot(bx,by,bz)");
  });

  it("panelde 🧠 DTA'ya özet düğmesi ve durum satırı var", () => {
    expect(indexHtml).toContain('id="btn-live-dta"');
    expect(indexHtml).toMatch(/id="btn-live-dta"[\s\S]{0,200}DTA'ya özet/);
    expect(indexHtml).toContain('id="live-dta-note"');
    // Çekim raporu tek yoldan istenir: DTA oturum kaydından üretir.
    expect(indexHtml).toContain('id="btn-live-report"');
    expect(indexHtml).toMatch(/id="btn-live-report"[\s\S]{0,220}rapor/);
  });
});

describe("operatör pozu → yönlü tarif", () => {
  it("poz verilmezse yön yok der", () => {
    const brief = sampleBrief();
    expect(brief.pose).toEqual({
      xM: null, yM: null, headingDeg: null, headingOk: false, frame: "", note: "",
    });
    expect(formatLiveDtaBriefText(brief)).toContain("operatör pozu ölçülmedi");
  });

  it("tespit metreleri ve poz özete taşınır", () => {
    const brief = buildLiveDtaBrief({
      frame: { widthM: 10, lengthM: 10, measured: true },
      source: "measured",
      cells: [{ magnetic: 44 }],
      pose: { xM: 12, yM: 13, headingDeg: 90, headingOk: true, frame: "scan-m", note: "" },
      analysis: {
        gridRes: 32,
        rows: [
          { label: "1. BOŞLUK", scanX: 12.5, scanY: 17.2, depthM: 2.4, widthM: 1.4, lengthM: 2.2 },
          { label: "2. METAL", depthM: null, depthKnown: false },
        ],
        detections: [{}, {}],
      },
    });
    expect(brief.pose).toEqual({
      xM: 12, yM: 13, headingDeg: 90, headingOk: true, frame: "scan-m", note: "",
    });
    expect(brief.detections[0]).toMatchObject({
      xM: 12.5, yM: 17.2, depthM: 2.4, depthKnown: true, widthM: 1.4, lengthM: 2.2,
    });
    // Metre TEK kaynaktan (`scanX/scanY`); yoksa koordinat UYDURULMAZ.
    expect(brief.detections[1]).toMatchObject({ xM: null, yM: null, depthKnown: false });
    const text = formatLiveDtaBriefText(brief);
    expect(text).toContain("operatör pozu 12, 13 m (tarama uzayı)");
    expect(text).toContain("baş 90°");
  });

  it("baş kanıtı yoksa metin yön verilemez der", () => {
    const brief = buildLiveDtaBrief({
      frame: { widthM: 10, lengthM: 10, measured: true },
      source: "measured",
      cells: [{ magnetic: 44 }],
      pose: { xM: 3, yM: 4, headingDeg: null, headingOk: false, frame: "scan-m", note: "" },
      analysis: { rows: [], detections: [] },
    });
    const text = formatLiveDtaBriefText(brief);
    expect(text).toContain("baş ölçülmedi: sağ/sol/arka söylenemez");
  });

  it("panel pozu canlı akıştan hesaplar", () => {
    const src = fs.readFileSync(path.join(root, "ui", "live", "livePanel.js"), "utf8");
    expect(src).toContain("function liveOperatorPose()");
    expect(src).toContain("pose: liveOperatorPose(),");
    // Konum ham noktadan (kaydırma YOK); baş kanıt kapılı `facing`ten.
    const body = src.slice(src.indexOf("function liveOperatorPose()"));
    expect(body.slice(0, 2200)).toContain("lastMeasurementPoint");
    expect(body.slice(0, 2200)).toContain("panel.scene?.facing");
    expect(body.slice(0, 2200)).toContain('source === "measured"');
    // Ölçülen kaydırma pozu alanın dışına atıyordu (poz-eksen.md) → geri getirme.
    expect(body.slice(0, 2200)).not.toContain("origin + width / 2");
  });
});
