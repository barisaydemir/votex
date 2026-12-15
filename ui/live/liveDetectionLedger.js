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

import { detectionBox as detectionBoxOf, sameSizeBand } from "./structureMerge.js";
import { expandBoxMeters, timePadMeters } from "./timeAwareMatch.js";
// KÜRESEL VERİ İLİŞKİLENDİRME (`globalAssign`) ÜRETİMDE DEĞİL: 0.4.775'te
// üretime alınmıştı, operatör kararıyla geri alındı — kesişen tespitlerin
// yoğun olduğu kayıtta churn/kimlik kaybı düşmedi (`reports/canli-sinyal/`).
// Küresel atama yalnız A/B ölçüm adayıdır (`scripts/liveLedgerIdentityProbe`).

import { captureTag } from "./detectionCapture.js";

/** Sayı oku (boş/null → null; `Number(null) === 0` tuzağı kapalı). */
const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * "Yeniden ölçüldü, bulunamadı" kaç tur üst üste olursa satır geri çekilir.
 *
 * 3 → 6 (0.4.549): operatör "birden fazla hızla yeni bir şey buluyoruz ve çoğu
 * kalıcı olmuyor" dedi. Ömür süpürmesi (`scripts/liveDwellProbe.mjs`, gerçek
 * kayıtlar, 2,5 s analiz) 3 turda kimliklerin yalnız %9,9'unun ≥5 analiz
 * yaşadığını, 6 turda bunun %64,4'e çıktığını ve churn'ün 206 → 166 düştüğünü
 * ölçtü. Bedeli: korunan (bayat) satır sayısı 36 → 70 liste / 27 → 59 bayat.
 * 6 → 10 (0.4.790): operatör "çizilen yapı çok hızlı kayboluyor, kilitleme zor
 * oluyor" dedi — canlı ritim 2,5 s olduğu için 10 tur ≈ 25 s korunur.
 * Bu bir ALAN eşiği değil, gösterim histerezisidir — eşleştirme kuralı
 * (ayak izi örtüşmesi) DEĞİŞMEDİ.
 */
// GERİ ÇEKME PENCERESİ 40 TUR (operatör kuralı, 2026-12-12): "tespit edilen
// yapılar turdan tura kaybolmasın". Ölçüm (metraj yolu, kayıt 665, 20 tur):
// pencere 10 iken taze tespitlerin %92'si bir sonraki turda listeden düşüyordu;
// 40 turda bir satır ~100 s (2,5 s analiz ritmi) bayat olarak görünür kalır.
// Bu bir ALAN eşiği DEĞİLDİR: yalnız gösterim histerezisidir.
export const LEDGER_RETRACT_PASSES = 40;

/**
 * OYNATMA geri çekme penceresi: kare aralığı 120 ms olduğu için 6 kare
 * (~0,7 s) "makul solma" değil, toplu düşüş gibi görünüyordu (ölçüldü: 15.
 * karede 5 hedef 1'e indi). Oynatma'da 12 kare (~1,4 s) korunur.
 */
export const REPLAY_LEDGER_RETRACT_PASSES = 12;

/**
 * KİMLİK SÜREKLİLİĞİ BOŞLUĞU (hücre) — 2026-12-12.
 *
 * Ölçüm (metraj yolu, kayıt 665, 20 tur): yalnız ayak izi örtüşmesiyle
 * eşleştirmede taze tespitlerin %92'si her turda YENİ kimlik alıyordu — kutu
 * bir hücreden fazla kayınca örtüşme bitiyor, cisim "yeniden doğuyordu".
 * İki kutu arasındaki EN KISA BOŞLUK bu sınır içindeyse, aynı kutupta ve aynı
 * boyut bandındaki kutu AYNI satıra bağlanır; kimlik (`ledger.id`) korunur.
 * Sınır hücre cinsindendir → ızgara çözünürlüğüyle ölçeklenir.
 */
export const LEDGER_MATCH_RADIUS_CELLS = 2;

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
  // HAREKET ÖNGÖRÜLÜ EŞLEŞTİRME (üretim varsayılanı AÇIK). `false` yalnız
  // eski sabit yarıçap yolunu koşar (A/B ölçümü).
  motionMatch = true,
  // ÖNGÖRÜ KAPISI ölçeği: kapı = max(0.75×kutu, bu ölçek × kutu). Replay
  // ölçümüyle seçilir; küçük ölçek = az eşleşme (komşu birleşmez), büyük ölçek
  // = çok eşleşme (kimlik korunur, komşu riski artar).
  motionGateScale = 4,
  // Kimlik sürekliliği yarıçapı (hücre). `0` = süreklilik kapalı (eski
  // davranış, A/B ölçümü) — üretim varsayılanı `LEDGER_MATCH_RADIUS_CELLS`.
  matchRadiusCells = LEDGER_MATCH_RADIUS_CELLS,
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
  // ZAMAN-FARKINDA EŞLEŞTİRME (0.4.765, isteğe bağlı): `dtMs` verilirse
  // satır kutusu geçen zamana göre genişletilir (`timeAwareMatch`); verilmezse
  // davranış DEĞİŞMEZ (canlı varsayılanı saf örtüşme kalır).
  dtMs = null,
  // YAKALAMA ETİKETİ (0.4.805): `{atMs, devicePoint, unit}` verilirse YENİ satıra
  // bir kez yazılır; satır tazelenince KORUNUR (yakalama anı sonradan değişmez).
  capture = null,
} = {}) {
  const deck = ledger && typeof ledger === "object" ? ledger : createDetectionLedger();
  const captureOf = (detection) => captureTag({
    atMs: capture?.atMs,
    scanX: detection?.scanX,
    scanY: detection?.scanY,
    devicePoint: capture?.devicePoint ?? null,
    unit: capture?.unit ?? null,
  });
  if (!Array.isArray(deck.entries)) deck.entries = [];
  deck.pass = Math.max(0, Math.floor(Number(deck.pass) || 0)) + 1;
  const pass = deck.pass;
  const list = (Array.isArray(detections) ? detections : []).filter((d) => d && typeof d === "object");
  const stepM = cellStepOf({ frame, gridRes });
  const retractAfter = Math.max(1, Math.floor(Number(retractPasses) || LEDGER_RETRACT_PASSES));
  // Geçen zaman → kutu genişletmesi (m). 0 ise eşleştirme AYNEN eskisidir.
  const padM = timePadMeters({ dtMs, stepM });
  // Süreklilik yarıçapı: hücre adımı yoksa 1 m varsayılır (ölçek bilinmiyor).
  const radiusCells = Math.max(0, Number(matchRadiusCells) || 0);
  const radiusM = radiusCells * (Number(stepM) > 0 ? Number(stepM) : 1);

  let added = 0;
  let refreshed = 0;
  let relinked = 0;
  let motionLinked = 0;
  const untouched = new Set(deck.entries);

  // HAREKET SÜREKLİLİĞİ (2026-12-12): her satır son iki ölçümünden tur başına
  // hız taşır (`entry.velM`). Bir sonraki turun kutusu bu hızla ÖNGÖRÜLÜR;
  // kapı öngörülen merkez çevresinde ve KUTUNUN KENDİ BOYUTUYLA ölçeklenir
  // (sabit hücre yarıçapı değil). Bu, hızlı kayan bir cismi aynı satırda tutar.
  const centerOf = (det) => {
    const box = detectionBoxOf(det);
    return box ? { x: box.cx, z: box.cz, box } : null;
  };
  const predictOf = (entry) => {
    const c = centerOf(entry?.detection);
    if (!c) return null;
    const vel = entry?.velM && Number.isFinite(entry.velM.x) && Number.isFinite(entry.velM.z)
      ? entry.velM
      : { x: 0, z: 0 };
    return { x: c.x + vel.x, z: c.z + vel.z, box: c.box, vel };
  };
  // Hızı güncelle: iki ölçümün merkez farkı (tur başına). EMA yok — tek turluk
  // sıçrama öngörüyü bozar; hız her zaman son iki ölçümdür.
  const learnVelocity = (entry, detection) => {
    const prev = centerOf(entry.detection);
    const next = centerOf(detection);
    if (!prev || !next) return;
    entry.velM = { x: next.x - prev.x, z: next.z - prev.z };
  };

  // ÜRETİM: AÇGÖZLÜ örtüşme eşleştirmesi. Kapı AYNI (aynı kutup + ayak izi
  // örtüşmesi > 0); 0.4.775'te küresel atama üretime alınmıştı, operatör
  // kararıyla geri alındı: kesişen tespitlerin yoğun olduğu kayıtta churn ve
  // kimlik kaybı düşmedi. Küresel atama yalnız A/B ölçüm adayıdır.
  for (let index = 0; index < list.length; index += 1) {
    const detection = list[index];
    const polarity = detectionPolarity(detection);
    const box = detectionBoxOf(detection);
    // Açgözlü seçim: eşleşmemiş satırlar arasından aynı kutuplu ve EN BÜYÜK
    // örtüşmeli olan; eşitlikte önceki satır (deterministik).
    let best = null;
    let bestArea = 0;
    if (box) {
      for (const entry of deck.entries) {
        if (!entry || !untouched.has(entry)) continue;
        if (detectionPolarity(entry.detection) !== polarity) continue;
        const matchOn = matchAnchor === true && entry?.anchor ? entry.anchor : entry?.detection;
        const matchBox = expandBoxMeters(detectionBoxOf(matchOn), padM);
        const area = overlapArea(matchBox, box);
        if (area > bestArea) {
          bestArea = area;
          best = entry;
        }
      }
    }
    if (best) {
      // Aynı cisim yeniden ölçüldü: ÖLÇÜ bu turunkidir (eski kutu taşınmaz).
      best.detection = detection;
      // İlk yakalama etiketi korunur; yoksa (eski kayıt) ilk okunan turda yazılır.
      if (!best.capture) best.capture = captureOf(detection);
      best.lastPass = pass;
      best.misses = 0;
      untouched.delete(best);
      refreshed += 1;
      continue;
    }
    // 2. AŞAMA — HAREKET ÖNGÖRÜLÜ BİRE-BİR ATAMA.
    // Maliyet = (öngörülen merkez uzaklığı / kapı) + boyut farkı + hız tutarsızlığı.
    // Kapı: en az 0,75 × kutunun büyük kenarı, en az 2 hücre (ölçek tabanlı).
    // Bire-bir: eşleşen satır `untouched`ten düşer → iki yeni kutu aynı satıra
    // bağlanamaz. Karşılıklı en yakın: komşu iki cisim birbirinin adayını çalmaz.
    const here = centerOf(detection);
    let nearest = null;
    let nearestCost = Infinity;
    if (motionMatch !== false && here) {
      const scale = Math.max(0.75 * Math.max(here.box.widthM, here.box.lengthM), 2 * (Number(stepM) > 0 ? Number(stepM) : 1));
      const candidates = [];
      for (const entry of deck.entries) {
        if (!entry || !untouched.has(entry)) continue;
        if (detectionPolarity(entry.detection) !== polarity) continue;
        if (!sameSizeBand(entry.detection, detection, 0.5)) continue;
        const predicted = predictOf(entry);
        if (!predicted) continue;
        const dist = Math.max(Math.abs(predicted.x - here.x), Math.abs(predicted.z - here.z));
        // Gate = ÖNGÖRÜLEN konum çevresinde, kutunun boyuyla ölçeklenir.
        const gate = Math.max(scale, motionGateScale * Math.max(predicted.box.widthM, predicted.box.lengthM));
        if (dist > gate) continue;
        // KOMŞU AYRI CISIM KORUMASI: yeni kutu öngörülen kutuya DEĞİYORSA
        // (boşluk 0) "aynı cisim" kanıtlanamaz; iki komşu boşluk birleşmez.
        // Örtüşme zaten 1. aşamada ele alınır; burada yalnız ARADA boşluk
        // olan kaymalar bağlanır.
        const pb = predicted.box;
        const nb = here.box;
        const gap = Math.max(0, pb.x0 - nb.x1, nb.x0 - pb.x1, pb.z0 - nb.z1, nb.z0 - pb.z1);
        if (!(gap > 0)) continue;
        const prev = centerOf(entry.detection);
        const dx = here.x - prev.x;
        const dz = here.z - prev.z;
        const velErr = Math.max(Math.abs(dx - predicted.vel.x), Math.abs(dz - predicted.vel.z));
        const sizeDiff = Math.abs(here.box.widthM - predicted.box.widthM) / Math.max(here.box.widthM, predicted.box.widthM, 1e-6)
          + Math.abs(here.box.lengthM - predicted.box.lengthM) / Math.max(here.box.lengthM, predicted.box.lengthM, 1e-6);
        candidates.push({ entry, cost: dist / gate + sizeDiff + velErr / gate, dist });
      }
      // Karşılıklı en yakın: bu tespit, bu satırın da en yakın adayı olmalı.
      if (candidates.length) {
        candidates.sort((a, b) => (a.cost - b.cost) || (a.dist - b.dist));
        const top = candidates[0];
        const rival = candidates[1];
        // AYRIŞTIRMA: iki satır neredeyse aynı uzaklıktaysa HANGİSİ olduğu
        // kanıtlanamaz → bağlama (yeni satır açar). Karar eşiği: maliyet farkı
        // %10'un altındaysa belirsiz sayılır.
        const ambiguous = rival && Math.abs(rival.cost - top.cost) / Math.max(top.cost, 1e-6) < 0.1;
        if (!ambiguous) {
          nearest = top.entry;
          nearestCost = top.cost;
        }
      }
    }
    // SABİT YARIÇAP YOLU (yalnız A/B: `motionMatch:false`). Eski davranış
    // birebir korunur; üretimde motionMatch açıktır.
    if (!nearest && motionMatch === false && radiusM > 0 && here) {
      const boxNew = here.box;
      for (const entry of deck.entries) {
        if (!entry || !untouched.has(entry)) continue;
        if (detectionPolarity(entry.detection) !== polarity) continue;
        if (!sameSizeBand(entry.detection, detection, 0.5)) continue;
        const boxPrev = detectionBoxOf(entry.detection);
        if (!boxPrev) continue;
        const gap = Math.max(0, boxPrev.x0 - boxNew.x1, boxNew.x0 - boxPrev.x1, boxPrev.z0 - boxNew.z1, boxNew.z0 - boxPrev.z1);
        if (gap > 0 && gap <= radiusM) {
          nearest = entry;
          break;
        }
      }
    }
    if (nearest) {
      learnVelocity(nearest, detection);
      nearest.detection = detection;
      if (!nearest.capture) nearest.capture = captureOf(detection);
      nearest.lastPass = pass;
      nearest.misses = 0;
      untouched.delete(nearest);
      refreshed += 1;
      relinked += 1;
      if (motionMatch !== false && Number.isFinite(nearestCost)) motionLinked += 1;
      continue;
    }
    deck.entries.push({
      id: `${pass}.${deck.entries.length + 1}`,
      detection,
      capture: captureOf(detection),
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
    capture: entry.capture || null,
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
    // Süreklilikle eski satıra bağlanan tespit sayısı (teşhis).
    relinked,
    motionLinked,
    retracted,
    kept,
    note: parts.length ? `defter: ${parts.join(" · ")}` : "",
  };
}
