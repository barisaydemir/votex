/**
 * liveDetectionLedger.js — CANLI 3D: yakalanan tespit sonraki tazelemede
 * KAYBOLMAZ. Ölçülen her tespit bir "defter" satırı olur; sonraki tur aynı
 * cismi YENİDEN ÖLÇERSE satır güncellenir, yeniden bulunamazsa satır KALIR
 * (yakalandığı andaki ölçüsüyle) ve "son turda bulunmadı" diye işaretlenir.
 *
 * Neden (operatör: "boşlukları yakalıyor sonra kaybediyor, birleştirmiyor"):
 * `analyzeLiveCells` her tazelemede tespitleri sıfırdan üretiyordu. Hücreler
 * biriktikçe z-skor eşiği kayıyor, aynı boşluk bir turda bulunup sonraki turda
 * bulunmuyordu; ayrıca birleştirme ("aynı EN/BOY bandında ≥ 2 tespit") iki
 * parçanın AYNI karede görünmesini istediği için hiç devreye girmiyordu.
 *
 * Kurallar (TEK kaynak; ikinci eşleştirme/mesafe kuralı yazma):
 *  - Eşleştirme AYAK İZİ ÖRTÜŞMESİDİR: iki tespit aynı cismin ölçümü sayılır
 *    ancak kutuları KESİŞİYORSA (kenar teması yetmez — komşu iki boşluk ayrı
 *    satırdır, birleşmeleri `mergeVoids`ün işidir). Kutu kaynağı `structureMerge`
 *    → `detectionBox`; burada ikinci bir kutu/komşuluk tanımı yok.
 *  - Kutup AYNI olmalı: düşük (boşluk/oda/tünel) ile yüksek (metal) aynı satıra
 *    girmez — kanıtları ayrı (genlik ↔ biçim/derinlik).
 *  - GERİ ÇEKME yalnız "yeniden ölçüldü ve bulunamadı" iken sayılır: satırın
 *    ayak izinde bu turda hücre yoksa (alan TARANMADI) eksik sayılmaz —
 *    taranmayan yerin kaybolduğunu söylemek ölçüm değil varsayım olurdu.
 *  - `LEDGER_RETRACT_PASSES` bir ALAN eşiği değil, gösterim histerezisidir:
 *    kanal izleme/sınıf etiketinde kullanılan aynı 3 pencerelik onay penceresi
 *    (`channelFollow.FOLLOW_CONFIRM_WINDOWS`) — tek karelik düşüş tespiti silmez.
 */

import { detectionBox as detectionBoxOf } from "./structureMerge.js";

/**
 * "Yeniden ölçüldü, bulunamadı" kaç tur üst üste olursa satır geri çekilir.
 *
 * 3 → 6 (0.4.549): operatör "birden fazla hızla yeni bir şey buluyoruz ve çoğu
 * kalıcı olmuyor" dedi. Ömür süpürmesi (`scripts/liveDwellProbe.mjs`, gerçek
 * kayıtlar, 2,5 s analiz) 3 turda kimliklerin yalnız %9,9'unun ≥5 analiz
 * yaşadığını, 6 turda bunun %64,4'e çıktığını ve churn'ün 206 → 166 düştüğünü
 * ölçtü. Bedeli: korunan (bayat) satır sayısı 36 → 70 liste / 27 → 59 bayat.
 * Bu bir ALAN eşiği değil, gösterim histerezisidir — eşleştirme kuralı
 * (ayak izi örtüşmesi) DEĞİŞMEDİ.
 */
export const LEDGER_RETRACT_PASSES = 6;

/**
 * OYNATMA geri çekme penceresi: kare aralığı 120 ms olduğu için 6 kare
 * (~0,7 s) "makul solma" değil, toplu düşüş gibi görünüyordu (ölçüldü: 15.
 * karede 5 hedef 1'e indi). Oynatma'da 12 kare (~1,4 s) korunur.
 */
export const REPLAY_LEDGER_RETRACT_PASSES = 12;

/** Düşük (negatif) aile: birleşme/şekil kararında aynı kutupta sayılan türler. */
export const LOW_FIELD_TYPES = ["void", "chamber", "tunnel"];

/** Tespit DÜŞÜK alan mı? (tür ya da işaret; ikisi de yoksa `null`). */
export function detectionPolarity(detection) {
  if (!detection || typeof detection !== "object") return null;
  if (LOW_FIELD_TYPES.includes(String(detection.type))) return "low";
  const sign = Number(detection.sign);
  if (Number.isFinite(sign) && sign !== 0) return sign < 0 ? "low" : "high";
  return String(detection.type || "") ? "high" : null;
}

/** Boş defter: ilk canlı tur (ya da sahne temizliği) bununla başlar. */
export function createDetectionLedger() {
  return { entries: [], pass: 0 };
}

/** Defteri boşalt (canlı tur / oynatma / sahne temizliği). */
export function resetDetectionLedger(ledger) {
  if (!ledger || typeof ledger !== "object") return createDetectionLedger();
  ledger.entries = [];
  ledger.pass = 0;
  return ledger;
}

/**
 * Hücre adımı (m) — `mergeVoids` ile AYNI kural (ikinci formül yok).
 *
 * Dışa açıktır: eşleştirme adayı ölçen sonda (`scripts/liveLedgerIdentityProbe.mjs`)
 * hücre boyunu BURADAN okur — ikinci bir adım formülü yazılmaz.
 */
export function cellStepOf({ frame = null, gridRes = 0 } = {}) {
  const width = Number(frame?.widthM);
  const length = Number(frame?.lengthM);
  const res = Number(gridRes);
  if (!(width > 0) || !(length > 0) || !(res > 0)) return null;
  return (width + length) / 2 / res;
}

/** Hücrenin çerçeve metre koordinatı (`symmetricProtrusions` ile AYNI uzay). */
function cellMeters(cell, frame) {
  const nx = Number(cell?.x);
  const ny = Number(cell?.y);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
  return { x: (nx - 0.5) * Number(frame.widthM), z: (ny - 0.5) * Number(frame.lengthM) };
}

/**
 * İki kutunun kesişim ALANI (m²) — kenar teması 0'dır (komşu ≠ aynı cisim).
 *
 * Dışa açıktır: üretim eşleştirmesinin KENDİSİ (ölçüm tabanı) sondada bununla
 * koşar — ikinci bir örtüşme formülü yazılmaz.
 */
export function overlapArea(a, b) {
  if (!a || !b) return 0;
  const dx = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const dz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  return dx > 0 && dz > 0 ? dx * dz : 0;
}

/**
 * Satırın ayak izi bu turda TARANDI mı? (en az bir hücre kutusunun içinde)
 *
 * İz katmanı AYNI kapsama kuralını okur (`liveDetectionTrack`) — ikinci bir
 * "taranmadı" tanımı yazılmaz.
 */
export function detectionCoveredThisPass(detection, { cells = [], frame = null, stepM = 0 } = {}) {
  const box = detectionBoxOf(detection);
  if (!box || !frame) return null;
  const pad = Math.max(0, Number(stepM) || 0);
  const list = Array.isArray(cells) ? cells : [];
  if (!list.length) return null;
  for (const cell of list) {
    const p = cellMeters(cell, frame);
    if (!p) continue;
    if (p.x >= box.x0 - pad && p.x <= box.x1 + pad && p.z >= box.z0 - pad && p.z <= box.z1 + pad) return true;
  }
  return false;
}

/**
 * Yeni turdaki tespitleri defterle birleştir.
 *
 * @param {{entries:Array, pass:number}} ledger — yerinde güncellenir
 * @param {Array} detections — bu turun ÖLÇÜLEN tespitleri (`analyzeLiveCells`)
 * @param {{frame?:object|null, gridRes?:number, cells?:Array}} [input]
 *   `cells`: bu tur çizilen hücreler — "yeniden ölçüldü mü" sorusu bundan okunur.
 * @returns {{detections:Array, added:number, refreshed:number, retracted:number,
 *   kept:number, note:string}} — `detections` defterin BİRLEŞİK listesi
 *   (`ledger` alanıyla: `{id, firstPass, lastPass, misses, stale}`).
 */
export function updateDetectionLedger(ledger, detections = [], {
  frame = null,
  gridRes = 0,
  cells = [],
  // Geri çekme penceresi SONDADAN ayarlanabilir; varsayılan üretim sabitidir
  // (`LEDGER_RETRACT_PASSES`). Kural burada kalır — ikinci eşik yazılmaz.
  retractPasses = LEDGER_RETRACT_PASSES,
  // KİMLİK ÇAPASI (0.4.675): eşleştirme satırın İLK ölçü kutusuna göre yapılır;
  // ölçü yine tazelenir. Varsayılan KAPALI (canlı yol değişmez).
  //
  // Neden: ölçüldü (`scripts/recordingPassMergeProbe.test.js`, 1761 noktalı
  // kayıt) — satır her turda son ölçüyle TAŞININCA komşu tespitleri yutuyordu:
  // tur sayısı 12 → 48 olunca görünür yapı 76 → 42'ye düşüyordu (ölçü
  // tazelenirken kutu 3 hücre medyan, 10 hücre p90 kayıyor). İlk kutuya
  // sabitlenen eşleştirmede aynı süpürme 76 → 100 veriyor (düşüş yok);
  // "merkez kutunun içinde" adayı 186'ya şişirdiği için seçilmedi.
  matchAnchor = false,
} = {}) {
  const deck = ledger && typeof ledger === "object" ? ledger : createDetectionLedger();
  if (!Array.isArray(deck.entries)) deck.entries = [];
  deck.pass = Math.max(0, Math.floor(Number(deck.pass) || 0)) + 1;
  const pass = deck.pass;
  const list = (Array.isArray(detections) ? detections : []).filter((d) => d && typeof d === "object");
  const stepM = cellStepOf({ frame, gridRes });
  const retractAfter = Math.max(1, Math.floor(Number(retractPasses) || LEDGER_RETRACT_PASSES));

  let added = 0;
  let refreshed = 0;
  const untouched = new Set(deck.entries);

  for (const detection of list) {
    const polarity = detectionPolarity(detection);
    const box = detectionBoxOf(detection);
    let best = null;
    let bestOverlap = 0;
    if (box) {
      for (const entry of deck.entries) {
        if (!entry || detectionPolarity(entry.detection) !== polarity) continue;
        // Çapa AÇIKKEN eşleşme ilk ölçü kutusuyla: satır kimliği kaymaz.
        const matchOn = matchAnchor === true && entry.anchor ? entry.anchor : entry.detection;
        const area = overlapArea(detectionBoxOf(matchOn), box);
        if (area > bestOverlap) {
          best = entry;
          bestOverlap = area;
        }
      }
    }
    if (best) {
      // Aynı cisim yeniden ölçüldü: ÖLÇÜ bu turunkidir (eski kutu taşınmaz).
      best.detection = detection;
      best.lastPass = pass;
      best.misses = 0;
      untouched.delete(best);
      refreshed += 1;
      continue;
    }
    deck.entries.push({
      id: `${pass}.${deck.entries.length + 1}`,
      detection,
      // Çapa yalnız açıkken saklanır (kapalı yolda defter kaydı değişmez).
      ...(matchAnchor === true ? { anchor: detection } : {}),
      firstPass: pass,
      lastPass: pass,
      misses: 0,
    });
    added += 1;
  }

  let retracted = 0;
  const survivors = [];
  for (const entry of deck.entries) {
    if (!entry) continue;
    if (!untouched.has(entry)) {
      survivors.push(entry);
      continue;
    }
    const covered = detectionCoveredThisPass(entry.detection, { cells, frame, stepM: stepM ?? 0 });
    // Taranmadıysa (ya da kapsama okunamadıysa) eksik SAYILMAZ: satır korunur.
    if (covered === true) entry.misses = (Number(entry.misses) || 0) + 1;
    if (covered === true && entry.misses >= retractAfter) {
      retracted += 1;
      continue;
    }
    survivors.push(entry);
  }
  deck.entries = survivors;

  const kept = deck.entries.filter((entry) => entry.misses > 0).length;
  const parts = [];
  if (kept > 0) parts.push(`${kept} tespit önceki turdan korundu`);
  if (added > 0) parts.push(`${added} yeni`);
  if (refreshed > 0) parts.push(`${refreshed} yenilendi`);
  if (retracted > 0) parts.push(`${retracted} geri çekildi (${retractAfter} tur yeniden ölçüldü, bulunamadı)`);

  const ordered = deck.entries.map((entry) => ({
    ...entry.detection,
    ledger: {
      id: entry.id,
      firstPass: entry.firstPass,
      lastPass: entry.lastPass,
      misses: entry.misses,
      stale: entry.misses > 0,
      // Solma ölçeği: sahne, kaç turun dolduğunu BURADAN okur (ikinci sabit yok).
      retractPasses: retractAfter,
    },
  }));
  return {
    detections: ordered,
    added,
    refreshed,
    retracted,
    kept,
    note: parts.length ? `defter: ${parts.join(" · ")}` : "",
  };
}
