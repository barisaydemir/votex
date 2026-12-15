/**
 * lockLog.js — CANLI 3D: kilit DEĞİŞTİĞİNDE \"ne oldu?\" satırı + kısa
 * oturum geçmişi (saf, DOM'suz).
 *
 * Neden: ölçüm raporları (defter-eslestirme, kurtarilan-ciftler) kaybın
 * büyüklüğünü biliyordu ama OPERATÖR sahada kilidin neden düştüğünü göremiyordu.
 * Satır yalnız gerçek bir değişimde doğar: kilit düştü, tahminli eşleşmeyle
 * taşındı, kimliği (adı) değişti. Her turda basılmaz.
 *
 * GEÇMİŞ: son `LOCK_LOG_CAPACITY` olay, en YENİ başta, tek metinde (satır
 * başına bir olay) tutulur. Depo panelde ikinci bir dizi değil, `#live-lock-log`
 * yuvasının kendi metnidir; sıralama/kırpma kuralı YALNIZ burada.
 *
 * Dürüstlük:
 *  - Hücre cinsinden sayı yalnız hücre boyu ÖLÇÜLDÜYSE yazılır; yoksa \"hücre
 *    boyu ölçülmedi\" yazar, 0 uydurulmaz.
 *  - Tahmin ile ölçüm karışmaz: tahminli satır \"(tahmin)\" der ve belirsizliği
 *    ±N hücre olarak taşır.
 *  - Eşiklerin KAYNAĞI satırdadır: sıçrama sınırı gösterim politikası, tahmin
 *    sınırı ölçüm (rapor `kilit-kayma-telafisi`), ölçü bandı üretim kuralı.
 */

import { TARGET_LOCK_MAX_JUMP_M, TARGET_LOCK_PREDICT_MAX_CELLS } from "./targetLock.js";

/** Oturum günlüğünün kapasitesi (olay sayısı) — tek kaynak, çağrıya göre değişmez. */
export const LOCK_LOG_CAPACITY = 5;

/** Günlük metni → olay listesi (boş/bozuk satır sayılmaz) — iç kural. */
function logLines(text = "") {
  return String(text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Günlük metnine YENİ olayı başa ekle ve `LOCK_LOG_CAPACITY`e kırp.
 *
 * Boş olay günlüğü TEMİZLER — panelin yeni seçim ve sıfırlama noktaları tek bu
 * kapıyı kullanır. Olay metnindeki satır sonları boşluğa çevrilir: bir olay her
 * zaman tek satırdır. Kapasite parametresi YOKTUR: tek kural, tek sabit —
 * testler de gerçek kapasiteyle (0/1/5/6. olay) yazılır.
 *
 * @param {string} text — mevcut günlük metni
 * @param {string} event — yeni olay (boş → temizle)
 * @returns {string} yeni günlük metni (en yeni ilk satır)
 */
export function pushLockLog(text = "", event = "") {
  const value = String(event ?? "").replace(/\s*\n+\s*/g, " ").trim();
  if (!value) return "";
  return [value, ...logLines(text).slice(0, LOCK_LOG_CAPACITY - 1)].join("\n");
}

const round1 = (value) => Math.round(Number(value) * 10) / 10;

/** Metinde ondalık virgül (uygulamanın yazı dili). */
function fmt(value) {
  const n = Number(value);
  return Number.isFinite(n) ? String(round1(n)).replace(".", ",") : "—";
}

/** Eşiklerin kaynağı — kısa, tek kaynak. */
export function lockThresholdText() {
  return `eşik ${fmt(TARGET_LOCK_MAX_JUMP_M)} m (gösterim politikası) · tahmin ≤ ${TARGET_LOCK_PREDICT_MAX_CELLS} hücre (ölçüm) · bant sameSizeBand (üretim)`;
}

/** Konum → \"x 12,4 · z 3,1 (tarama)\". Konum yoksa \"konum yok\". */
export function lockPositionText(position) {
  const frame = position?.frame === "map" ? "harita" : position?.frame === "scan" ? "tarama" : null;
  const x = Number(position?.x);
  const z = Number(position?.z);
  if (!frame || !Number.isFinite(x) || !Number.isFinite(z)) return "konum yok";
  return `x ${fmt(x)} · z ${fmt(z)} (${frame})`;
}

/**
 * Kilit değişti mi? Değiştiyse TEK satır; değişmediyse `null`.
 *
 * \"Değişim\" tanımı: bırakma, tahminli eşleşme, ad (kimlik) değişimi.
 * Sıradan tazeleme (aynı ad, sınır içinde kayma) GÜNLÜK BASMAZ.
 *
 * @param {{previous?:object|null, next?:object|null, stepM?:number}} [input]
 * @returns {string|null}
 */
export function lockChangeText({ previous = null, next = null, stepM = 0 } = {}) {
  if (!next || typeof next !== "object") return null;
  const step = Number(stepM);
  const cellsOf = (movedM) => {
    const m = Number(movedM);
    if (!Number.isFinite(m)) return null;
    if (!(step > 0)) return "hücre boyu ölçülmedi";
    return `${fmt(m / step)} hücre (≈ ${fmt(m)} m)`;
  };
  const thresholds = lockThresholdText();

  if (next.released === true && previous) {
    const where = next.nearest?.position ? lockPositionText(next.nearest.position) : null;
    const newSpot = where ? `yeni tespit ${where}` : "bu çerçevede yeni tespit yok";
    const loss = cellsOf(next.movedM);
    const lossText = loss ? `kimlik kaybı ${loss}` : "kimlik kaybı ölçülmedi (aday yok)";
    const reason = typeof next.reason === "string" && next.reason ? ` · ${next.reason}` : "";
    return `kilit düştü — ${lossText} · ${newSpot}${reason} · ${thresholds}`;
  }

  if (next.estimated === true) {
    const uncertainty = Number.isFinite(Number(next.uncertaintyCells))
      ? ` ±${fmt(next.uncertaintyCells)} hücre`
      : "";
    const loss = cellsOf(next.movedM);
    const moved = loss ? `taşıma ${loss}` : "taşıma ölçülmedi";
    return `kilit taşındı (tahmin) — ${moved} · ${lockPositionText(next.position)} · belirsizlik${uncertainty} · ${thresholds}`;
  }

  const before = typeof previous?.name === "string" ? previous.name : null;
  const after = typeof next?.name === "string" ? next.name : null;
  if (next.ok === true && before && after && before !== after) {
    return `kilit kimliği değişti — \"${before}\" → \"${after}\" · ${lockPositionText(next.position)} · ${thresholds}`;
  }
  return null;
}
