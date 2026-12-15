/**
 * liveDetectionLedger.test.js — CANLI 3D tespit defteri.
 *
 * Ölçülen sözleşmeler (operatör: "boşlukları yakalıyor sonra kaybediyor,
 * birleştirmiyor"):
 *   - bir turda yakalanan boşluk sonraki turda yeniden bulunamasa da KALIR,
 *   - aynı cisim yeniden ölçülünce satır GÜNCELLENİR (kopya satır açılmaz),
 *   - geri çekme yalnız "alan yeniden tarandı ve bulunamadı" iken ve 3 tur
 *     üst üste olunca yapılır; taranmayan alanın tespiti silinmez,
 *   - farklı turlarda yakalanan komşu iki boşluk birleşebilir (defter
 *     birleştirmenin girdisidir),
 *   - kutup ayrıdır: metal ile boşluk aynı satıra girmez.
 */

import { describe, expect, it } from "vitest";

import { STALE_DETECTION_NOTE } from "../../hybrid/objectSummary.js";
import {
  LEDGER_RETRACT_PASSES,
  createDetectionLedger,
  detectionPolarity,
  resetDetectionLedger,
  updateDetectionLedger,
} from "../liveDetectionLedger.js";
import { mergeVoids } from "../structureMerge.js";
import { analyzeLiveCells, liveLedgerSummaryText } from "../liveAnalysis.js";
import { formatObjectRow, objectRows } from "../../hybrid/objectSummary.js";

const FRAME = { widthM: 10, lengthM: 10 };
const GRID = 40; // hücre adımı (10+10)/2/40 = 0,25 m

/** `structureTiers` alanlarıyla aynı biçimde boşluk tespiti. */
const voidAt = (x, z, { widthM = 2, lengthM = 1, type = "void" } = {}) => ({
  type,
  sign: type === "void" ? -1 : 1,
  x,
  z,
  y: -2,
  widthM,
  lengthM,
  depth: 2,
  depthKnown: true,
  area: 12,
  symmetry: 0.95,
  symmetryAxes: { x: 0.95, y: 0.6 },
  symmetryReliable: true,
});

/** Ayak izini örten hücreler (normalize 0..1; `buildDataGrid` ile aynı uzay). */
const cellsAt = (mx, mz, count = 9) => {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push({ x: 0.5 + (mx + (i % 3) * 0.25) / FRAME.widthM, y: 0.5 + (mz + Math.floor(i / 3) * 0.25) / FRAME.lengthM });
  }
  return out;
};

const run = (ledger, detections, cells = [], options = {}) => updateDetectionLedger(ledger, detections, { frame: FRAME, gridRes: GRID, cells, ...options });

describe("tespit defteri — kaybolma", () => {
  it("yakalanan boşluk sonraki turda bulunamasa da KALIR ve işaretlenir", () => {
    const ledger = createDetectionLedger();
    const first = run(ledger, [voidAt(0, 0)]);
    expect(first.detections).toHaveLength(1);

    const second = run(ledger, [], cellsAt(0, 0));
    expect(second.detections).toHaveLength(1);
    expect(second.detections[0].ledger.stale).toBe(true);
    expect(second.detections[0].ledger.misses).toBe(1);
    expect(second.kept).toBe(1);
    expect(second.note).toContain("korundu");
  });

  it("aynı cisim yeniden ölçülünce satır GÜNCELLENİR (kopya açılmaz)", () => {
    const ledger = createDetectionLedger();
    run(ledger, [voidAt(0, 0)]);
    const out = run(ledger, [voidAt(0.2, 0, { widthM: 2.4 })], cellsAt(0, 0));
    expect(out.detections).toHaveLength(1);
    expect(out.refreshed).toBe(1);
    expect(out.detections[0].widthM).toBe(2.4);
    expect(out.detections[0].ledger.stale).toBe(false);
  });

  it(`aynı alan ${LEDGER_RETRACT_PASSES} tur yeniden ölçülüp bulunamazsa geri çekilir`, () => {
    const ledger = createDetectionLedger();
    run(ledger, [voidAt(0, 0)]);
    for (let i = 1; i < LEDGER_RETRACT_PASSES; i += 1) {
      const mid = run(ledger, [], cellsAt(0, 0));
      expect(mid.detections).toHaveLength(1);
    }
    const last = run(ledger, [], cellsAt(0, 0));
    expect(last.detections).toHaveLength(0);
    expect(last.retracted).toBe(1);
    expect(last.note).toContain("geri çekildi");
  });

  it("TARANMAYAN alanın tespiti geri çekilmez (eksik sayılmaz)", () => {
    const ledger = createDetectionLedger();
    run(ledger, [voidAt(0, 0)]);
    let out = null;
    for (let i = 0; i < LEDGER_RETRACT_PASSES + 1; i += 1) out = run(ledger, [], cellsAt(4, 4));
    expect(out.detections).toHaveLength(1);
    expect(out.detections[0].ledger.misses).toBe(0);
    expect(out.retracted).toBe(0);
  });

  it("üretim (açgözlü) kesişen iki tespitte BİR çift kurar; küresel atama A/B adayıdır", () => {
    const ledger = createDetectionLedger();
    // Açgözlü (üretim): D1 en iyi A'yı yer, D2 için aday kalmaz → 1 tazelenen
    // + 1 yeni. Küresel atama aynı geometride D1→B, D2→A kurardı (2 çift);
    // 0.4.775'te üretimdeydi, ölçülen churn/kimlik kaybı düşmediği için geri
    // alındı — yalnız `scripts/liveLedgerIdentityProbe` A/B ölçümünde koşar.
    // Kutular 1 m geniş: A [−0,5;0,5] · B [0,6;1,6] · D1 [−0,1;0,9] · D2 [−0,6;0,4].
    // Süreklilik aşamaları KAPALI: bu test yalnız açgözlü ÖRTÜŞME atamasını
    // kilitler (sabit yarıçap/motion A/B bayrakları ayrı testlerde).
    run(ledger, [voidAt(0, 0, { widthM: 1 }), voidAt(1.1, 0, { widthM: 1 })], null, { matchRadiusCells: 0, motionMatch: false });
    const out = run(ledger, [voidAt(0.4, 0, { widthM: 1 }), voidAt(-0.1, 0, { widthM: 1 })], null, { matchRadiusCells: 0, motionMatch: false });
    // HAREKET KAPISI (2026-12-12): D2 → B uzaklığı 1,2 m, kutu 1 m, kapı 1,15 m
    // → BAĞLANMAZ (komşu ayrı cisim birleşmez). Açgözlü atama tek çift kurar.
    expect(out.refreshed).toBe(1);
    expect(out.added).toBe(1);
    expect(out.retracted).toBe(0);
    // Bir tazelenen + bir yeni + dokunulmayan boşluk satırı: 3 satır.
    expect(out.detections).toHaveLength(3);
  });

  it("kutup ayrıdır: metal ile boşluk aynı satıra girmez", () => {
    const ledger = createDetectionLedger();
    run(ledger, [voidAt(0, 0)]);
    const out = run(ledger, [voidAt(0, 0, { type: "metal" })], cellsAt(0, 0));
    expect(out.detections).toHaveLength(2);
    expect(out.added).toBe(1);
    expect(detectionPolarity({ type: "chamber" })).toBe("low");
    expect(detectionPolarity({ type: "metal" })).toBe("high");
  });

  it("kenar teması 'aynı cisim' DEĞİLDİR (komşu boşluk yeni satır açar)", () => {
    const ledger = createDetectionLedger();
    run(ledger, [voidAt(0, 0)]);
    // x: −1..1 ile 1..3 yalnız DEĞER; kesişim alanı 0 → ayrı satır.
    const out = run(ledger, [voidAt(2, 0)], cellsAt(0, 0));
    expect(out.detections).toHaveLength(2);
  });

  it("sahne sıfırlanınca defter boşalır", () => {
    const ledger = createDetectionLedger();
    run(ledger, [voidAt(0, 0)]);
    resetDetectionLedger(ledger);
    expect(ledger.entries).toEqual([]);
    expect(run(ledger, []).detections).toEqual([]);
  });
});

describe("tespit defteri — birleştirme", () => {
  it("FARKLI turlarda yakalanan komşu boşluklar tek gövdeye birleşir", () => {
    const ledger = createDetectionLedger();
    // 1. tur: yalnız sol parça bulundu (tek başına birleşme yok).
    const first = run(ledger, [voidAt(0, 0)]);
    expect(mergeVoids(first.detections, { frame: FRAME, gridRes: GRID }).bodies).toHaveLength(0);
    // 2. tur: yalnız sağ parça bulundu — defter ikisini birlikte taşır.
    const second = run(ledger, [voidAt(2, 0)], cellsAt(2, 0));
    expect(second.detections).toHaveLength(2);
    const merge = mergeVoids(second.detections, { frame: FRAME, gridRes: GRID });
    expect(merge.bodies).toHaveLength(1);
    expect(merge.bodies[0].memberCount).toBe(2);
    expect(merge.note).toContain("birleşik: 1 gövde · 2 tespit");
  });
});

describe("tespit defteri — analiz hattı", () => {
  const res = 40;
  const gridOf = (hollow = null) => {
    const cells = [];
    for (let gy = 0; gy < res; gy += 1) {
      for (let gx = 0; gx < res; gx += 1) {
        const mx = ((gx + 0.5) / res) * FRAME.widthM - FRAME.widthM / 2;
        const mz = ((gy + 0.5) / res) * FRAME.lengthM - FRAME.lengthM / 2;
        const value = hollow
          ? hollow.peak * Math.exp(-(((mx - hollow.x) ** 2) + ((mz - hollow.z) ** 2)) / (2 * hollow.sigma ** 2))
          : 0;
        cells.push({ gx, gy, x: (gx + 0.5) / res, y: (gy + 0.5) / res, magnetic: value, nT: value });
      }
    }
    return { cells, gridRes: res };
  };

  it("analyzeLiveCells defterli yolda yakalanan boşluğu sonraki turda korur", () => {
    const ledger = createDetectionLedger();
    const hollow = gridOf({ x: -1.4, z: -1.1, peak: -700, sigma: 1.1 });
    const first = analyzeLiveCells({ cells: hollow.cells, frame: FRAME, gridRes: res, ledger });
    expect(first.detections.length).toBeGreaterThan(0);
    const lost = analyzeLiveCells({ cells: gridOf().cells, frame: FRAME, gridRes: res, ledger });
    expect(lost.detections).toHaveLength(first.detections.length);
    expect(lost.detections.some((det) => det.ledger && det.ledger.stale)).toBe(true);
    expect(lost.text).toContain("korundu");
    // Kanıt kütlesi BU TURUN ölçümünden: korunan tespit güncel kanıt sayılmaz.
    expect(lost.claimedArea).toBe(0);
  });

  it("defter verilmezse davranış eskisi gibi anlık görüntüdür", () => {
    const hollow = gridOf({ x: -1.4, z: -1.1, peak: -700, sigma: 1.1 });
    const first = analyzeLiveCells({ cells: hollow.cells, frame: FRAME, gridRes: res });
    const second = analyzeLiveCells({ cells: gridOf().cells, frame: FRAME, gridRes: res });
    expect(first.detections.length).toBeGreaterThan(0);
    expect(second.detections).toHaveLength(0);
    expect(second.text).not.toContain("korundu");
  });
});

describe("tespit defteri — kimlik çapası (kayıt analizi)", () => {
  // ÖLÇÜLEN SORUN (0.4.675): satır her turda son ölçüyle taşınınca komşu
  // tespitleri yutuyor; zincir A → B → C tek satırda kalıyor ve tur sayısı
  // arttıkça görünür yapı düşüyor. Çapa AÇIKKEN eşleşme İLK ölçü kutusuyla.
  const shiftedRun = (ledger, detections, matchAnchor) => updateDetectionLedger(ledger, detections, {
    frame: FRAME,
    gridRes: GRID,
    cells: [],
    ...(matchAnchor ? { matchAnchor: true } : {}),
  });

  it("çapasız defter satır zinciri kurar (kayma) — çapalı kurmaz", () => {
    const chain = createDetectionLedger();
    shiftedRun(chain, [voidAt(0, 0, { widthM: 2, lengthM: 2 })], false);
    shiftedRun(chain, [voidAt(1.5, 0, { widthM: 2, lengthM: 2 })], false);
    const chained = shiftedRun(chain, [voidAt(2.2, 0, { widthM: 2, lengthM: 2 })], false);
    // Zincir: üç ayrı konum TEK satırda temsil edilir (kayma).
    expect(chained.detections).toHaveLength(1);

    const anchored = createDetectionLedger();
    shiftedRun(anchored, [voidAt(0, 0, { widthM: 2, lengthM: 2 })], true);
    const refreshed = shiftedRun(anchored, [voidAt(1.5, 0, { widthM: 2, lengthM: 2 })], true);
    // Aynı bölge örtüşüyor: satır TAZELENİR (kopya açılmaz).
    expect(refreshed.detections).toHaveLength(1);
    expect(refreshed.refreshed).toBe(1);
    const added = shiftedRun(anchored, [voidAt(2.2, 0, { widthM: 2, lengthM: 2 })], true);
    // Çapa kutusu (0 ± 1) ile örtüşmeyen ölçüm YENİ satır olur — yutulmaz.
    expect(added.detections).toHaveLength(2);
  });

  it("çapalı satırda ÖLÇÜ bu turunkidir, kimlik ilk ölçüde kalır", () => {
    const ledger = createDetectionLedger();
    shiftedRun(ledger, [voidAt(0, 0, { widthM: 2, lengthM: 2 })], true);
    const out = shiftedRun(ledger, [voidAt(0.4, 0, { widthM: 3, lengthM: 2 })], true);
    expect(out.detections).toHaveLength(1);
    // Gösterilen ölçü tazelenir (canlı ölçüm modeli korunur).
    expect(out.detections[0].widthM).toBe(3);
    // Kimlik aynı satırdır: yeniden doğmadı.
    expect(out.detections[0].ledger.id).toBe("1.1");
  });
});

describe("tespit defteri — listede işaret", () => {
  it("bu turda yeniden bulunmayan tespit satırda 'önceki turdan' yazar", () => {
    const fresh = objectRows([voidAt(0, 0)]).rows[0];
    expect(fresh.stale).toBe(false);
    expect(formatObjectRow(fresh, 1)).not.toContain("önceki turdan");

    const stale = objectRows([{ ...voidAt(0, 0), ledger: { id: "1.1", stale: true, misses: 1 } }]).rows[0];
    expect(stale.stale).toBe(true);
    expect(formatObjectRow(stale, 1)).toContain("önceki turdan");
  });

  it("satır rozet sözcüğünü taşır; metinde tekrar etmez", () => {
    const fresh = objectRows([voidAt(0, 0)]).rows[0];
    expect(fresh.staleLabel).toBe("");

    const stale = objectRows([{ ...voidAt(0, 0), ledger: { id: "1.1", stale: true, misses: 1 } }]).rows[0];
    // ROZET metni tek kaynaktan: `row.staleLabel`.
    expect(stale.staleLabel).toBe(STALE_DETECTION_NOTE);
    // CANLI 3D rozeti bastığında cümleyi metne İKİNCİ kez yazmaz.
    expect(formatObjectRow(stale, 1, { staleNote: false })).not.toContain("önceki turdan");
    // Varsayılan (HİBRİT listesi) değişmedi: not metinde kalır.
    expect(formatObjectRow(stale, 1)).toContain(STALE_DETECTION_NOTE);
  });

  it("durum satırı özeti korunan SAYISINI kısa yazar, sıfırda yazmaz", () => {
    // Sözcük de sayı da tek kaynaktan: `objectSummary` + defter `kept`.
    expect(liveLedgerSummaryText({ kept: 0 })).toBe("");
    expect(liveLedgerSummaryText({})).toBe("");
    expect(liveLedgerSummaryText({ kept: 2 })).toBe(`2 tespit ${STALE_DETECTION_NOTE}`);
    // Okunamayan sayı sıfır sayılır (satıra "NaN tespit" yazılmaz).
    expect(liveLedgerSummaryText({ kept: "abc" })).toBe("");
  });
});

describe("kimlik sürekliliği (2026-12-12)", () => {
  it("kutunun 1 hücre kayması yeni satır açmaz: aynı id korunur", () => {
    const ledger = createDetectionLedger();
    const base = { type: "metal", sign: 1, depth: 3, depthKnown: true, widthM: 2, lengthM: 2 };
    const first = updateDetectionLedger(ledger, [{ ...base, x: 10, z: 10 }], { frame: { widthM: 11, lengthM: 6.3 }, gridRes: 64 });
    const id = first.detections[0].ledger.id;
    // 1,2 m kayma: kutular ARTIK ÖRTÜŞMÜYOR (2 m'lik kutu 1,2 m kayınca
    // 0,8 m örtüşür → örtüşme var; 2,2 m kaydır ki örtüşme bitsin).
    const second = updateDetectionLedger(ledger, [{ ...base, x: 12.2, z: 10 }], { frame: { widthM: 11, lengthM: 6.3 }, gridRes: 64 });
    expect(second.added).toBe(0);
    expect(second.detections).toHaveLength(1);
    expect(second.detections[0].ledger.id).toBe(id);
  });

  it("süreklilik KAPALIYKEN (matchRadiusCells 0) aynı kayma yeni satır açar", () => {
    const ledger = createDetectionLedger();
    const base = { type: "metal", sign: 1, depth: 3, depthKnown: true, widthM: 2, lengthM: 2 };
    updateDetectionLedger(ledger, [{ ...base, x: 10, z: 10 }], { frame: { widthM: 11, lengthM: 6.3 }, gridRes: 64 });
    const out = updateDetectionLedger(ledger, [{ ...base, x: 12.2, z: 10 }], {
      frame: { widthM: 11, lengthM: 6.3 }, gridRes: 64, matchRadiusCells: 0, motionMatch: false,
    });
    expect(out.detections.length).toBe(2);
  });


});
