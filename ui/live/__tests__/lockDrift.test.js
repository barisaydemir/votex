/**
 * lockDrift.test.js — KİLİT KAYMA TELAFİSİ + "ne oldu?" günlüğü.
 *
 * Kilitlenenler:
 *  1. Eski kutu boşalınca kilit KİMLİK DÜŞÜRMEZ: son iki turun hızıyla kutu
 *     tahmin edilir, aynı ölçü bandındaki tek adayla eşleştirilir ve belirsizlik
 *     ±N hücre olarak etiketlenir.
 *  2. Tahmin GÜVENİLİR DEĞİLSE eşleştirme YAPILMAZ: belirsizlik sınırı aşılır,
 *     hücre boyu yoksa, aday iki tane ise veya ölçü bandı uymuyorsa kilit bırakılır
 *     ve sebep yazılır (yanlış birleştirme yerine dürüst "eşleştirilmedi").
 *  3. Günlük YALNIZ gerçek değişimde doğar (bırakma / tahminli taşıma / kimlik
 *     değişimi); sıradan tazelemede susar.
 *  4. Günlük hücreyi ölçülmedikçe uydurmaz; eşiklerin kaynağını yazar.
 */
import { describe, expect, it } from "vitest";

import {
  TARGET_LOCK_MAX_JUMP_M,
  TARGET_LOCK_PREDICT_DEFAULT,
  TARGET_LOCK_PREDICT_MAX_CELLS,
  TARGET_LOCK_PREDICT_MODEL,
  lockPrediction,
  lockTarget,
  lockVelocity,
} from "../targetLock.js";
import { lockChangeText, lockPositionText, lockThresholdText } from "../lockLog.js";

const STEP = 1; // 1 m/hücre (fıkstür)

/** Tarama çerçevesinde tespit (ölçü bandı `widthM`/`lengthM`). */
const det = (scanX, scanY = 0, { w = 1, l = 0.8, type = "void", sign = -1 } = {}) => ({
  scanX,
  scanY,
  widthM: w,
  lengthM: l,
  type,
  sign,
});

/** Kilit: konum + son iki turun geçmişi + son ölçü (band kapısı). */
const lockAt = (x, z, { history = [], detection = null, name = "1 · DEMİR" } = {}) => ({
  name,
  position: { frame: "scan", x, z },
  detection: detection || det(x, z),
  history: history.map(([hx, hz]) => ({ frame: "scan", x: hx, z: hz })),
});

describe("lockVelocity / lockPrediction — hız ve belirsizlik", () => {
  it("iki turdan hız okur; tek turda hız uydurmaz", () => {
    expect(lockVelocity({ history: [{ frame: "scan", x: 4, z: 0 }] })).toBeNull();
    const v = lockVelocity({
      history: [{ frame: "scan", x: 2, z: 0 }, { frame: "scan", x: 4, z: 0 }],
    });
    expect(v.magnitudeM).toBeCloseTo(2, 6);
    expect(v.x).toBeCloseTo(2, 6);
    // Çerçeve karışırsa hız yok.
    expect(lockVelocity({
      history: [{ frame: "map", x: 2, z: 0 }, { frame: "scan", x: 4, z: 0 }],
    })).toBeNull();
  });

  it("beklenen konumu ve ±hücre belirsizliğini yazar (hız×1 + 1 hücre)", () => {
    const p = lockPrediction({
      previous: lockAt(4, 0, { history: [[2, 0], [4, 0]] }),
      stepM: STEP,
    });
    expect(p.ok).toBe(true);
    expect(p.predicted).toEqual({ frame: "scan", x: 6, z: 0 });
    // 2 m hız × 1 + 1 hücre dolgu = 3 m = 3 hücre.
    expect(p.uncertaintyCells).toBeCloseTo(3, 6);
  });

  it("ölçüm sabitleri tek yerde: model sınırı sabitle aynı, varsayılan ölçüm kararı", () => {
    expect(TARGET_LOCK_PREDICT_MODEL.maxCells).toBe(TARGET_LOCK_PREDICT_MAX_CELLS);
    // 2026-12-05 taze koşum (40 kayıt): yanlış birleştirme bütçesi aşıldı → KAPALI.
    expect(TARGET_LOCK_PREDICT_DEFAULT).toBe(false);
  });

  it("hücre boyu yoksa tahmin yapılmaz (hücre cinsinden sayı uydurulmaz)", () => {
    const p = lockPrediction({ previous: lockAt(4, 0, { history: [[2, 0], [4, 0]] }), stepM: 0 });
    expect(p.ok).toBe(false);
    expect(p.reason).toContain("hücre boyu ölçülmedi");
  });
});

describe("kilit kayma telafisi — kimlik korunur", () => {
  it("sıçrama sınırını aşan ama tahminle örtüşen adaya kilit TAŞINIR (±N hücre)", () => {
    const previous = lockAt(2, 0, { history: [[0, 0], [2, 0]] });
    // Taban: en yakın aday 3,4 m uzakta (> 3 m) → eski davranışta kilit düşerdi.
    const base = lockTarget({ detections: [det(5.4)], previous, stepM: STEP, predict: false });
    expect(base.released).toBe(true);
    expect(base.movedM).toBeCloseTo(3.4, 6);

    // Tahmin: beklenen konum 4,0; aday 1,4 m ötede, belirsizlik 1,5 m → eşleşir.
    const kept = lockTarget({ detections: [det(5.4)], previous, stepM: STEP, predict: true });
    expect(kept.ok).toBe(true);
    expect(kept.released).toBe(false);
    expect(kept.estimated).toBe(true);
    expect(kept.index).toBe(0);
    expect(kept.uncertaintyCells).toBeCloseTo(3, 6);
    expect(kept.uncertaintyCells).toBeLessThanOrEqual(TARGET_LOCK_PREDICT_MAX_CELLS);
    expect(kept.predicted).toEqual({ frame: "scan", x: 4, z: 0 });
    expect(kept.reason).toContain("tahmini eşleşme");
    expect(kept.reason).toContain("hücre");
  });

  it("sınır içindeki adayda tahmin DEVREYE GİRMEZ (taban aynı kalır)", () => {
    const previous = lockAt(2, 0, { history: [[0, 0], [2, 0]] });
    const kept = lockTarget({ detections: [det(3.5)], previous, stepM: STEP, predict: true });
    expect(kept.ok).toBe(true);
    expect(kept.estimated).toBe(false);
    expect(kept.movedM).toBeCloseTo(1.5, 6);
    expect(kept.uncertaintyCells).toBeNull();
  });

  it("belirsizlik sınırı aşılırsa eşleştirme YAPILMAZ, sebep yazılır", () => {
    // 8 m/tur: belirsizlik 4,5 m = 4,5 hücre > 3 → tahmin güvenilmez.
    const previous = lockAt(8, 0, { history: [[0, 0], [8, 0]] });
    const out = lockTarget({ detections: [det(16)], previous, stepM: STEP, predict: true });
    expect(out.released).toBe(true);
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("tahmin belirsizliği");
    expect(out.reason).toContain(String(TARGET_LOCK_PREDICT_MAX_CELLS));
  });

  it("ölçü bandı uymayan aday tahminle birleştirilmez (yanlış birleştirme kapısı)", () => {
    const previous = lockAt(2, 0, { history: [[0, 0], [2, 0]] });
    // Aday sıçrama sınırını aşıyor (3,4 m > 3 m): taban kilidi bırakır; tahmin
    // çevresinde ama ölçü bandı farklı → taşınmaz.
    const out = lockTarget({
      detections: [det(5.4, 0, { w: 3, l: 2.4 })],
      previous,
      stepM: STEP,
      predict: true,
    });
    expect(out.released).toBe(true);
    expect(out.reason).toContain("bandı uyan tespit yok");
  });

  it("tahmin çevresinde iki aday varsa belirsiz sayılır (eşleştirilmez)", () => {
    const previous = lockAt(2, 0, { history: [[0, 0], [2, 0]] });
    const out = lockTarget({
      detections: [det(5.2), det(5.4)],
      previous,
      stepM: STEP,
      predict: true,
    });
    expect(out.released).toBe(true);
    expect(out.reason).toContain("belirsiz");
  });

  it("hücre boyu ölçülmediyse tahmin devre dışı; kilit ölçülen sınırla düşer", () => {
    const previous = lockAt(2, 0, { history: [[0, 0], [2, 0]] });
    const out = lockTarget({ detections: [det(5.4)], previous, stepM: 0, predict: true });
    expect(out.released).toBe(true);
    expect(out.movedM).toBeCloseTo(3.4, 6);
    expect(out.reason).toContain("hücre boyu ölçülmedi");
  });

  it("predict KAPALIYKEN tahmin hesaplanmaz: aday tahmin çevresinde olsa da bırakır", () => {
    const previous = lockAt(2, 0, { history: [[0, 0], [2, 0]] });
    // Tahmin açıkken AYNI fikstür eşleşir (yukarıdaki test); bayrak kapalıyken
    // sıçrama sınırı aşılır ve hiçbir tahmin alanı/ifadesi doğmaz.
    const out = lockTarget({ detections: [det(5.4)], previous, stepM: STEP, predict: false });
    expect(out.released).toBe(true);
    expect(out.estimated).not.toBe(true);
    expect(out.uncertaintyCells).toBeUndefined();
    expect(String(out.reason)).not.toContain("tahmini");
  });

  it("sınır sabiti gösterim politikasıdır (3 m) — değişmedi", () => {
    expect(TARGET_LOCK_MAX_JUMP_M).toBe(3);
  });
});

describe("kilit günlüğü — yalnız gerçek değişimde tek satır", () => {
  const previous = lockAt(2, 0, { history: [[0, 0], [2, 0]] });

  it("kilit düştüğünde kimlik kaybını hücre/metre, yeni tespiti ve eşik kaynağını yazar", () => {
    const next = lockTarget({ detections: [det(7)], previous, stepM: STEP, predict: false });
    expect(next.released).toBe(true);
    const text = lockChangeText({ previous, next, stepM: STEP });
    expect(text).toContain("kilit düştü");
    expect(text).toContain("kimlik kaybı 5 hücre");
    expect(text).toContain("yeni tespit x 7");
    expect(text).toContain("gösterim politikası");
    expect(text).toContain("sameSizeBand");
  });

  it("tahminli taşımada '(tahmin)' ve ±belirsizlik yazar (ölçümle karışmaz)", () => {
    const next = lockTarget({ detections: [det(5.4)], previous, stepM: STEP, predict: true });
    expect(next.estimated).toBe(true);
    const text = lockChangeText({ previous, next, stepM: STEP });
    expect(text).toContain("kilit taşındı (tahmin)");
    expect(text).toContain("belirsizlik ±3 hücre");
  });

  it("sıradan tazelemede ve ilk kilitte SUSAR (her turda basmaz)", () => {
    const same = lockTarget({ detections: [det(2.2)], previous, stepM: STEP, predict: true });
    expect(same.ok).toBe(true);
    expect(lockChangeText({ previous, next: same, stepM: STEP })).toBeNull();
    const first = lockTarget({ detections: [det(0)], previous: null, stepM: STEP, predict: true });
    expect(lockChangeText({ previous: null, next: first, stepM: STEP })).toBeNull();
  });

  it("kimlik (ad) değişimini yazar", () => {
    const renamed = lockTarget({
      detections: [{ ...det(2.1), label: "2 · DEMİR" }],
      previous,
      stepM: STEP,
      predict: true,
    });
    const text = lockChangeText({ previous, next: renamed, stepM: STEP });
    expect(text).toContain("kimliği değişti");
    expect(text).toContain("1 · DEMİR");
    expect(text).toContain("2 · DEMİR");
  });

  it("hücre boyu yoksa hücre sayısı uydurmaz", () => {
    const next = lockTarget({ detections: [det(7)], previous, stepM: 0, predict: false });
    const text = lockChangeText({ previous, next, stepM: 0 });
    expect(text).toContain("hücre boyu ölçülmedi");
  });

  it("eşik metni kaynakları tek yerden yazar", () => {
    expect(lockThresholdText()).toContain("gösterim politikası");
    expect(lockThresholdText()).toContain("ölçüm");
    expect(lockPositionText({ frame: "map", x: 1, z: 2 })).toContain("harita");
    expect(lockPositionText(null)).toBe("konum yok");
  });
});
