/**
 * targetLock.js — CANLI 3D'de OBJE KİLİDİ (saf, DOM'suz).
 *
 * Neden ayrı: analiz her turda YENİ tespit listesi üretir; seçimin numarası
 * (`panel.selectedIndices`) yeni listede BAŞKA objeyi gösterebilir. Operatörün
 * gözü aynı objede kalsın diye kilit objeyi NUMARAYLA değil ÖLÇÜLMÜŞ
 * KONUMUYLA izler: yeni turda aynı yerde duran aday kilidi korur.
 *
 * Dürüstlük kapıları:
 *  1. Kilit yalnız ÖLÇÜLMÜŞ konumu olan adaya takılır (`x/z` harita ya da
 *     `scanX/scanY` tarama çerçevesi). İki çerçeve KARIŞTIRILMAZ: kilidin
 *     çerçevesi kaydedilir, eşleşme aynı çerçevedeki adaylarla yapılır.
 *  2. Yer değiştirme sınırı (`TARGET_LOCK_MAX_JUMP_M`) GÖSTERİM POLİTİKASIDIR
 *     (ölçüm eşiği değil): sınır aşılırsa kilit BIRAKILIR ve sebep ÖLÇÜLEN
 *     mesafeyle yazılır.
 *  3. Ölçüm yoksa sayı uydurulmaz: "kilit yok — obje seçilmedi" ya da
 *     "hedef kayboldu …" cümlesi döner.
 *  4. Dikey fark (üstünde/altında) YALNIZ iki ucun ölçülmüş dikey konumu
 *     varsa yazılır (`verticalOffsetM`); konum yoksa `null` döner.
 */

/** Kilidin izin verdiği yer değiştirme (m) — gösterim politikası. */
export const TARGET_LOCK_MAX_JUMP_M = 3;

/**
 * TAHMİNLİ EŞLEŞMENİN en büyük belirsizliği (hücre).
 *
 * Neden 4: `reports/canli-sinyal/kilit-kayma-telafisi.md` (20 kayıt · 90 s ·
 * 15 110 kilit-tur) süpürmesi — 4 hücreye kadar izin veren model bırakmayı
 * %54 → %53'e düşürdü ve kabul edilen 125 tahminin 2'si (%2) imza kapısından
 * geçmedi (taban eşleşmelerinde %51). Daha gevşek model (hız×1 + 2 hücre)
 * yanlış birleştirmeyi %13'e çıkardığı için SEÇİLMEDİ. Sınır ÖLÇÜMDEN gelir,
 * uydurulmaz: belirsizlik üstündeyse tahmin YAPILMAZ ve sebep yazılır.
 */
export const TARGET_LOCK_PREDICT_MAX_CELLS = 4;

/**
 * Tahminli eşleştirme VARSAYILANI — ölçüm kararı (2026-12-05 taze koşum).
 *
 * `reports/canli-sinyal/kilit-kayma-telafisi.md` (40 kayıt · 90 s · 29 497
 * kilit-tur): bırakma %49 → %48 (kazanç duruyor) AMA kabul edilen 207 tahminden
 * 6'sı (%2,9 ≈ 125'te 3,6) imza kapısından geçmedi; operatör bütçesi 125'te 3
 * (%2,4). Tekrar koşumda 8/210 (%3,8 ≈ 125'te 4,8) oldu; önceki 20 kayıtlık
 * koşumda 2/125 (%2) idi — marj tazelenmiş, daha geniş fikstürde eridi. Bu
 * yüzden KAPALI: kilit tahmini YALNIZ bu bayrak
 * açıkken hesaplanır (`lockTarget({predict})`), varsayılan yolda hiç çağrılmaz.
 * Sonda kararı bu bütçeyle yeniden üretir; gerekçe raporda yazılıdır.
 */
export const TARGET_LOCK_PREDICT_DEFAULT = false;

/**
 * Belirsizlik MODELİ (ölçümle seçilir): sabit hız varsayımının bedeli
 * `hız × katsayı + hücre × dolgu`. Varsayılan model sondayla süpürülür
 * (`scripts/liveLockDriftProbe`) — kazanan model raporda yazılıdır.
 */
export const TARGET_LOCK_PREDICT_MODEL = Object.freeze({
  velocityScale: 1,
  padCells: 1,
  maxCells: TARGET_LOCK_PREDICT_MAX_CELLS,
});

/** Kilit yokken satırın başı — tek kaynak. */
export const TARGET_LOCK_NONE = "kilit yok — obje seçilmedi";

/** Kilit bırakıldığında satırın başı — tek kaynak. */
export const TARGET_LOCK_LOST = "hedef kayboldu";

// Eşleştirme kapıları: kutuplar TEK kaynaktan (`liveDetectionLedger`), ölçü bandı
// `structureMerge.sameSizeBand` — burada ikinci bir kutu/ölçü kuralı yok.
import { detectionPolarity } from "./liveDetectionLedger.js";
import { sameSizeBand } from "./structureMerge.js";

/**
 * Çerçeve alanı TAŞIYAN konum (`{frame,x,z}`) → çerçevesiyle birlikte.
 *
 * `targetPosition` ham tespit için `x/z` = harita kuralını uygular; kilit
 * konumu ise çerçeveyi kendi alanında taşır — portreyi yeniden yorumlama.
 */
function positionOf(value) {
  const frame = value?.frame === "map" || value?.frame === "scan" ? value.frame : null;
  if (frame) {
    const x = coord(value.x);
    const z = coord(value.z);
    if (x !== null && z !== null) return { frame, x, z };
    return null;
  }
  return targetPosition(value);
}

/** Okunmuş koordinat: yokluk/bozuk değer `null` (0 uydurulmaz). */
function coord(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Okunur tek ondalık (etiketlerle aynı okunurluk). */
function round1(value) {
  return Math.round(value * 10) / 10;
}

/** Metinde ondalık virgül (uygulamanın yazı dili). */
function fmtM(value) {
  return String(round1(value)).replace(".", ",");
}

/**
 * Tespitin ÖLÇÜLMÜŞ konumu — çerçevesiyle birlikte.
 *
 * Harita çerçevesi `x`/`z`, tarama çerçevesi `scanX`/`scanY`dir; tarama
 * değerleri ikinci eksende `z` alanına yazılır (ad yalnız çerçeveyi söyler).
 *
 * @param {Object|null} det
 * @returns {{frame:"map"|"scan", x:number, z:number}|null}
 */
export function targetPosition(det) {
  if (!det || typeof det !== "object") return null;
  const x = coord(det.x);
  const z = coord(det.z);
  if (x !== null && z !== null) return { frame: "map", x, z };
  const scanX = coord(det.scanX);
  const scanY = coord(det.scanY);
  if (scanX !== null && scanY !== null) return { frame: "scan", x: scanX, z: scanY };
  return null;
}

/** Tespitin adı (yoksa `null`) — metne uydurma ad yazılmaz. */
export function targetName(det) {
  return typeof det?.label === "string" && det.label ? det.label : null;
}

/**
 * SEÇİLEN objeyi kilide çevir (kilit YOKKEN kurulan kilit).
 *
 * Neden gerekli (0.4.783'te canlı hatta ölçüldü): panel kilidi yalnız
 * `lockTarget`ın başarısıyla saklıyordu, ama `lockTarget` önceki kilit olmadan
 * "kilit yok" dönüyor — yani kilit HİÇ kurulmuyordu ve rozet `kilitli` yazısını
 * hiç göremiyordu. İlk kilit buradan kurulur; sonraki turlar `lockTarget`la
 * ÖLÇÜLMÜŞ konuma yeniden bağlanır.
 *
 * @param {Object|null} det — seçili tespit
 * @returns {{key:string, name:string|null, position:object}|null}
 *   konum okunamıyorsa `null` (kilitlenecek yer yok)
 */
export function lockFrom(det) {
  const position = targetPosition(det);
  if (!position) return null;
  const name = targetName(det);
  return {
    key: `${name || "adsız"}|${position.frame}|${position.x.toFixed(2)}|${position.z.toFixed(2)}`,
    name,
    position,
  };
}

/**
 * Kilidin son turlardaki KONUM GEÇMİŞİ → tur başına hız (m/tur).
 *
 * Konum yoksa ya da iki uç farklı çerçevedeyse `null` (hız uydurulmaz).
 *
 * @param {{history?:Array}} [previous] — en yeni sonda; öğe `{frame,x,z}`
 *   ya da `{position:{frame,x,z}}` olabilir.
 * @returns {{frame:"map"|"scan", x:number, z:number, magnitudeM:number}|null}
 */
export function lockVelocity({ history = [] } = {}) {
  const list = (Array.isArray(history) ? history : []).map((entry) => entry?.position ?? entry);
  const last = list.length >= 2 ? positionOf(list[list.length - 1]) : null;
  const prev = list.length >= 2 ? positionOf(list[list.length - 2]) : null;
  if (!last || !prev || last.frame !== prev.frame) return null;
  const x = last.x - prev.x;
  const z = last.z - prev.z;
  return { frame: last.frame, x, z, magnitudeM: Math.hypot(x, z) };
}

/**
 * TAHMİN: son konum + hız → sonraki turun beklenen konumu ve BELİRSİZLİĞİ.
 *
 * Belirsizlik ÖLÇÜLÜR, uydurulmaz: `hız × katsayı + hücre × dolgu` (sabit hız
 * varsayımının bedeli; katsayılar sondayla seçilir). Hücre boyu verilmezse
 * tahmin YAPILMAZ — hücre cinsinden sayı yazılmadan eşleştirme olmaz.
 *
 * @param {{previous?:object|null, stepM?:number}} [input]
 * @returns {{ok:boolean, frame?:string, predicted?:{frame:string,x:number,z:number},
 *   velocityM?:number, uncertaintyM?:number, uncertaintyCells?:number|null,
 *   reason?:string|null}}
 */
export function lockPrediction({
  previous = null,
  stepM = 0,
  model = TARGET_LOCK_PREDICT_MODEL,
} = {}) {
  const velocity = lockVelocity({ history: previous?.history });
  const kept = positionOf(previous?.position);
  if (!kept) return { ok: false, reason: "kilit konumu yok" };
  if (!velocity || velocity.frame !== kept.frame) return { ok: false, reason: "hız ölçülmedi (iki tur gerekli)" };
  const step = Number(stepM);
  if (!(step > 0)) return { ok: false, reason: "hücre boyu ölçülmedi (tahmin yapılmadı)" };
  const predicted = { frame: kept.frame, x: kept.x + velocity.x, z: kept.z + velocity.z };
  const maxCells = Number(model?.maxCells) > 0 ? Number(model.maxCells) : TARGET_LOCK_PREDICT_MAX_CELLS;
  const uncertaintyM = velocity.magnitudeM * Number(model?.velocityScale ?? 0.5)
    + step * Number(model?.padCells ?? 0.5);
  const uncertaintyCells = Math.round((uncertaintyM / step) * 10) / 10;
  if (uncertaintyCells > maxCells) {
    return {
      ok: false,
      frame: kept.frame,
      predicted,
      velocityM: round1(velocity.magnitudeM),
      uncertaintyM: round1(uncertaintyM),
      uncertaintyCells,
      reason: `tahmin belirsizliği ±${fmtM(uncertaintyCells)} hücre > ${maxCells} (eşleştirilmedi)`,
    };
  }
  return {
    ok: true,
    frame: kept.frame,
    predicted,
    velocityM: round1(velocity.magnitudeM),
    uncertaintyM: round1(uncertaintyM),
    uncertaintyCells,
    reason: null,
  };
}

/**
 * Yeni turda kilidi AYNI objeye yeniden bağla.
 *
 * KURAL (tek kaynak):
 *  1. Önce ÖLÇÜLMÜŞ konuma en yakın aday (taban). Sıçrama sınırı içindeyse kilit
 *     ona bağlanır — tahmin devreye girmez.
 *  2. Sınır aşılırsa ve `predict` açıksa son iki turun hızıyla kutu TAHMİN
 *     edilir; tahmin çevresinde (±belirsizlik) tek ve aynı ölçü bandındaki aday
 *     varsa kilit ona bağlanır ve `estimated:true` + `uncertaintyCells` yazılır.
 *  3. Belirsizlik sınırı aşılırsa / aday belirsizse / aday yoksa kilit BIRAKILIR
 *     ve sebep ÖLÇÜLEN sayılarla yazılır. Tahmin "ölçüm" diye sunulmaz.
 *
 * @param {{detections?:Array, previous?:{key?:string, name?:string|null,
 *   position?:{frame:string, x:number, z:number}|null, detection?:object|null,
 *   history?:Array}|null,
 *   maxJumpM?:number, stepM?:number, predict?:boolean}} [input]
 * @returns {{ok:boolean, locked:boolean, released:boolean, index:number|null,
 *   name:string|null, position:object|null, movedM:number|null, key:string|null,
 *   reason:string|null, estimated?:boolean, uncertaintyCells?:number|null,
 *   predicted?:object|null,
 *   nearest?:{position:object, movedM:number}|null}}
 */
export function lockTarget({
  detections = [],
  previous = null,
  maxJumpM = TARGET_LOCK_MAX_JUMP_M,
  stepM = 0,
  predict = TARGET_LOCK_PREDICT_DEFAULT,
  predictModel = TARGET_LOCK_PREDICT_MODEL,
} = {}) {
  const list = Array.isArray(detections) ? detections : [];
  const kept = previous?.position || null;
  const frame = kept?.frame === "map" || kept?.frame === "scan" ? kept.frame : null;
  const keptX = coord(kept?.x);
  const keptZ = coord(kept?.z);
  const miss = {
    ok: false,
    locked: false,
    released: false,
    index: null,
    name: null,
    position: null,
    movedM: null,
    key: null,
    reason: TARGET_LOCK_NONE,
  };
  if (!frame || keptX === null || keptZ === null) return miss;

  const released = (reason, movedM = null) => ({
    ...miss,
    released: true,
    movedM,
    reason,
  });

  if (list.length === 0) {
    return released(`${TARGET_LOCK_LOST} — tespit yok (kilit bırakıldı)`);
  }

  const limit = Number(maxJumpM) > 0 ? Number(maxJumpM) : TARGET_LOCK_MAX_JUMP_M;
  let best = null;
  for (let index = 0; index < list.length; index += 1) {
    const position = targetPosition(list[index]);
    if (!position || position.frame !== frame) continue;
    const movedM = Math.hypot(position.x - keptX, position.z - keptZ);
    if (!best || movedM < best.movedM) best = { index, position, movedM };
  }
  if (!best) {
    return released(`${TARGET_LOCK_LOST} — ${frame === "map" ? "harita" : "tarama"} çerçevesinde ölçülmüş aday yok (kilit bırakıldı)`);
  }
  const nearest = { position: best.position, movedM: round1(best.movedM) };
  if (best.movedM > limit) {
    // TAHMİNLİ EŞLEŞTİRME: kutu boşaldı diye kimlik düşmesin — son iki turun
    // hızıyla beklenen yere bak. Kapı: aynı çerçeve + aynı kutup + aynı ölçü
    // bandı + tahmin çevresinde TEK aday + belirsizlik ≤ sınır.
    const prediction = predict === true
      ? lockPrediction({ previous, stepM, model: predictModel })
      : null;
    if (prediction?.ok) {
      const polarity = previous?.detection ? detectionPolarity(previous.detection) : null;
      let pick = null;
      let second = null;
      for (let index = 0; index < list.length; index += 1) {
        const position = targetPosition(list[index]);
        if (!position || position.frame !== frame) continue;
        if (polarity !== null && detectionPolarity(list[index]) !== polarity) continue;
        if (previous?.detection && !sameSizeBand(previous.detection, list[index])) continue;
        const distance = Math.hypot(position.x - prediction.predicted.x, position.z - prediction.predicted.z);
        if (distance > prediction.uncertaintyM) continue;
        if (!pick || distance < pick.distance) {
          second = pick;
          pick = { index, position, distance };
        } else if (!second || distance < second.distance) {
          second = { index, position, distance };
        }
      }
      const ambiguous = Boolean(
        pick && second && second.distance < pick.distance + Math.max(Number(stepM) || 0, 1e-9),
      );
      if (pick && !ambiguous) {
        const name = targetName(list[pick.index]);
        return {
          ok: true,
          locked: true,
          released: false,
          index: pick.index,
          name,
          position: pick.position,
          movedM: round1(best.movedM),
          key: `${name || "adsız"}|${frame}|${pick.position.x.toFixed(2)}|${pick.position.z.toFixed(2)}`,
          reason: `tahmini eşleşme ±${fmtM(prediction.uncertaintyCells)} hücre`,
          estimated: true,
          uncertaintyCells: prediction.uncertaintyCells,
          predicted: prediction.predicted,
          nearest,
        };
      }
      const why = ambiguous
        ? "tahmin çevresinde iki tespit var (belirsiz, eşleştirilmedi)"
        : "tahmin çevresinde bandı uyan tespit yok (eşleştirilmedi)";
      return {
        ...released(
          `${TARGET_LOCK_LOST} — aday ${fmtM(best.movedM)} m uzakta (> ${fmtM(limit)} m) · ${why}`,
          round1(best.movedM),
        ),
        nearest,
      };
    }
    const extra = prediction?.reason ? ` · ${prediction.reason}` : "";
    return {
      ...released(
        `${TARGET_LOCK_LOST} — aday ${fmtM(best.movedM)} m uzakta (> ${fmtM(limit)} m, kilit bırakıldı)${extra}`,
        round1(best.movedM),
      ),
      nearest,
    };
  }
  const name = targetName(list[best.index]);
  return {
    ok: true,
    locked: true,
    released: false,
    index: best.index,
    name,
    position: best.position,
    movedM: round1(best.movedM),
    // Tur anahtarı: kimlik DEĞİL, bu turda kilidin nereye oturduğudur.
    key: `${name || "adsız"}|${frame}|${best.position.x.toFixed(2)}|${best.position.z.toFixed(2)}`,
    reason: name ? null : "hedefin adı okunamadı",
    estimated: false,
    uncertaintyCells: null,
    nearest,
  };
}

/**
 * Ölçülmüş DİKEY fark (m): pozitif = hedef cihazın ÜSTÜNDE (sahne +y).
 *
 * İki uçtan biri okunamıyorsa `null` (uydurma 0 yok). Bu bir DERİNLİK
 * iddiası değildir: yalnız iki ölçülmüş sahne yüksekliğinin farkıdır.
 *
 * @param {{probe?:Object|null, target?:Object|null}} [input]
 * @returns {number|null} metre
 */
export function verticalOffsetM({ probe = null, target = null } = {}) {
  const probeY = coord(probe?.y);
  const targetY = coord(target?.y);
  if (probeY === null || targetY === null) return null;
  return round1(targetY - probeY);
}
