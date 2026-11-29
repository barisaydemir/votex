/**
 * scanUp.js — HARİTANIN ÜSTÜNÜ ÇEKİM EKSENİNE ÇEVİRME (saf + testli).
 *
 * Operatör: "haritanın üstünü cihazın gittiği yöne çevir". Eksen ölçüm
 * SIRASINDAN gelir (`viewer/scanDirection`): açı iki katlanıp toplandığı için
 * yön ±180 BELİRSİZDİR (gidiş-dönüş aynı hattır) — bu yüzden tek ok değil
 * ÇİFT UÇLU işaret çizilir ve dönme 180°'lik eksene göre yapılır.
 *
 * Kanıt yoksa (adım az / adımlar tek eksende değil) HİÇBİR ŞEY yazılmaz:
 * dönme yok, işaret yok, metin yok. Sessiz kalmak "yön yok" demekten iyidir —
 * operatör seçeneği açtığında harita kendiliğinden dönmez.
 *
 * Açı dili haritanın kendi diliyle AYNIdır (`live/planCompass`): 0° = haritanın
 * sağı (D), 90° = aşağısı (G), tuval y'si aşağı büyür. İkinci bir açı kuralı
 * yazma.
 */

import { scanDirection } from "../viewer/scanDirection.js";

/** İşaretin harita karesine oranı (gösterim uzunluğu, ölçüm değil). */
export const SCAN_UP_MARK_SHARE = 0.36;

/** Çizim üst sınırı: 45°'de kare kendini √2 ile örter (ölçüm değil, geometri). */
export const SCAN_UP_MAX_COVER = Math.SQRT2;

/**
 * Döndürülmüş karenin EKRAN karesini boşluksuz örtmesi için gereken ölçek.
 *
 * Kare θ kadar döndürülünce kenarları ekran karesinden içeri çekilir ve
 * köşelerde boş üçgenler kalır; eksen hizalı en büyük iç kare `1/(|cos θ|+|sin θ|)`
 * olduğundan içerik `|cos θ|+|sin θ|` kat büyütülür (0°/90° → 1, 45° → √2).
 * Dönme kapalıyken/okunamayan açıda 1 (ölçek yok).
 *
 * @param {number} rotateDeg — uygulanan dönme (derece)
 * @returns {number} 1..√2
 */
export function scanUpCoverScale(rotateDeg) {
  const deg = Number(rotateDeg);
  if (!Number.isFinite(deg)) return 1;
  const rad = (deg * Math.PI) / 180;
  const scale = Math.abs(Math.cos(rad)) + Math.abs(Math.sin(rad));
  if (!Number.isFinite(scale) || scale <= 0) return 1;
  return Math.min(SCAN_UP_MAX_COVER, Math.max(1, scale));
}

/**
 * Çekim eksenini "haritanın üstü" yapan dönme.
 *
 * @param {Array<{x:number,y:number}>} points ölçüm SIRASI (satır sırası)
 * @param {{enabled?:boolean}} [options] `enabled:false` → hiçbir hesap yazılmaz
 * @returns {{active:boolean, axis:object, rotateDeg:number, rotateRad:number,
 *   coverScale:number, note:string}}
 */
export function scanUpRotation(points, { enabled = false } = {}) {
  const list = Array.isArray(points) ? points : [];
  const axis = scanDirection(list);
  if (!enabled) {
    return { active: false, axis, rotateDeg: 0, rotateRad: 0, coverScale: 1, note: "" };
  }
  // Kanıt yok: SESSİZ — harita dönmez, işaret/metin yazılmaz.
  if (!axis.ok) {
    return { active: false, axis, rotateDeg: 0, rotateRad: 0, coverScale: 1, note: "" };
  }
  // Eksen açısı θ → ekranda yukarı (270°) gelsin: φ = 270 − θ (mod 180).
  const rotateDeg = ((270 - axis.axisDeg) % 180 + 180) % 180;
  const share = Math.round((Number(axis.share) || 0) * 100);
  return {
    active: true,
    axis,
    rotateDeg,
    rotateRad: (rotateDeg * Math.PI) / 180,
    // ÖRTME ÖLÇEĞİ: dönme köşeleri boş bırakmasın (45°'de √2).
    coverScale: scanUpCoverScale(rotateDeg),
    // Metin YALNIZ kanıt varken yazılır (operatör: "kanıt yoksa hiçbir şey yazma").
    note: `harita üstü = çekim ekseni (${axis.label} · ${Math.round(axis.axisDeg)}° · uzunluk payı %${share})`,
  };
}

/**
 * Çekim eksenini 3B SAHNENİN AZİMUTUNA çevir (kamera yönü, hedeften kameraya).
 *
 * 2B harita ekseni ekranın DİKEYİNE getirdiğinde 3B'nin de aynı yönü anlatması
 * için kamera eksenin ÜZERİNDE, eksenin ters tarafında durmalıdır: o zaman
 * eksen ekranda yukarı (kameradan uzağa) bakar — harita ile aynı hat.
 *
 * Dünya eşlemesi ikinci kez yazılmaz: harita x = sahne x, harita y = sahne z
 * (`liveScene` yerleştirmesi). Eksen açısı haritanın kendi dilidir (0° = sağ,
 * 90° = aşağı).
 *
 * YÜKSELİŞ KORUNUR: operatörün açısı (üstten/eğik/yan) bu seçeneğin konusu
 * değil; yalnız yatay yön değişir. Kamera yönü okunamazsa/eaks kanıtı yoksa
 * `ok:false` — çağıran kameraı KIPIRDATMAZ (uydurma azimut yok).
 *
 * @param {{active?:boolean, axis?:{axisDeg?:number}}|null} rotation — `scanUpRotation` çıktısı
 * @param {{current?:{x:number,y:number,z:number}|null}} [options] — kameranın şu
 *   anki yönü (yükseliş buradan taşınır)
 * @returns {{ok:boolean, deg:number|null, direction:{x:number,y:number,z:number}|null}}
 */
export function scanUpAzimuth(rotation, { current = null } = {}) {
  if (rotation?.active !== true) return { ok: false, deg: null, direction: null };
  const axisDeg = Number(rotation?.axis?.axisDeg);
  if (!Number.isFinite(axisDeg)) return { ok: false, deg: null, direction: null };
  const x = Number(current?.x);
  const y = Number(current?.y);
  const z = Number(current?.z);
  if (![x, y, z].every(Number.isFinite)) return { ok: false, deg: null, direction: null };
  const rad = (axisDeg * Math.PI) / 180;
  // Kamera eksenin TERSİNDE: eksen kameradan uzağa (ekranın üstüne) bakar.
  const ax = -Math.cos(rad);
  const az = -Math.sin(rad);
  const horizontal = Math.hypot(x, z);
  // Tam üstten bakışta yatay yön yok: birim yatay yeter (yükseliş zaten baskın).
  const magnitude = horizontal > 1e-9 ? horizontal : 1;
  return {
    ok: true,
    deg: ((Math.atan2(az, ax) * 180) / Math.PI + 360) % 360,
    direction: { x: ax * magnitude, y, z: az * magnitude },
  };
}

/**
 * ÇİFT UÇLU eksen işareti: harita karesinin ortasından geçen dikey çizgi.
 *
 * Dönme uygulandıktan sonra eksen ekranda DİKEY durur; işaret de dikey çizilir
 * ve iki ucunda ok başı taşır (±180 belirsizliği tek oktan ayırt edilsin).
 *
 * @param {{layout?:{size?:number, ox?:number, oy?:number}|null}} [input]
 * @returns {{x:number, y1:number, y2:number}|null} kare yoksa `null`
 */
export function scanUpMark({ layout = null } = {}) {
  const size = Number(layout?.size);
  if (!Number.isFinite(size) || size <= 0) return null;
  const ox = Number(layout?.ox) || 0;
  const oy = Number(layout?.oy) || 0;
  const half = (size * SCAN_UP_MARK_SHARE) / 2;
  const x = ox + size / 2;
  const cy = oy + size / 2;
  return { x, y1: cy - half, y2: cy + half };
}
