/**
 * thermalView.js — PROTON THERMAL ANAHTARI: 8×8 TERMAL DİZİNİN CANLI GÖSTERİMİ
 * (özet ve renk saf/testli; çizim yalnız `drawThermal`).
 *
 * ÖLÇÜM (2026-12-16, `cihaz-ble-20261215-212846-720`): THERMAL anahtarında
 * satır 12 kanal + 64 değer taşır. Birim büyük olasılıkla 0,1 °C (oda ~23,7,
 * çakmak 70 cm'de en sıcak piksel 29 → 34–40). Değerler Rust satır
 * onarıcısından (`line_rejoin.rs`) `bt-thermal` olayıyla gelir: satırların
 * çoğu radyoda ORTA paketini kaybettiği için kare bileşiktir — her piksel
 * bilinen son değerini ve yaşını (son okunmadan beri geçen termal satır)
 * taşır. Ölçülen kapsam: 0–1. ve 5–7. sıralar saniyede ~2–5, 2–4. sıralar
 * ~5 saniyede bir okunur → bayat pikseller SOLUK çizilir, uydurulmaz.
 *
 * YÖN: dizinin cihaz üstündeki yönü (hangi sıra yukarı) ÖLÇÜLMEDİ; sıra 0
 * üstte çizilir. Doğrulama: sıcak cisim lidarın sağından/üstünden geçirilir.
 */

/** Ham değer × birim = °C (tahmini birim, bkz. üst not). */
export const THERMAL_UNIT_C = 0.1;
export const THERMAL_SIDE = 8;
/** Bu kadar termal satırdır okunmayan piksel bayat sayılır (~10 satır/s). */
export const THERMAL_STALE_ROWS = 20;
/** Renk ölçeğinin en dar aralığı (°C): durgun sahnede gürültü büyütülmez. */
export const THERMAL_MIN_SPAN_C = 2;

/**
 * Bileşik karenin özeti (yalnız okunmuş pikseller).
 * @param {{ pixels: Array<number|null>, age?: number[] }} update
 */
export function thermalSummary(update) {
  const pixels = Array.isArray(update?.pixels) ? update.pixels : [];
  const age = Array.isArray(update?.age) ? update.age : [];
  let known = 0;
  let stale = 0;
  let min = Infinity;
  let max = -Infinity;
  let hotIndex = -1;
  for (let k = 0; k < pixels.length; k += 1) {
    const raw = pixels[k];
    if (raw == null || !Number.isFinite(Number(raw))) continue;
    known += 1;
    if (Number(age[k]) > THERMAL_STALE_ROWS) stale += 1;
    const c = Number(raw) * THERMAL_UNIT_C;
    if (c < min) min = c;
    if (c > max) {
      max = c;
      hotIndex = k;
    }
  }
  if (!known) return { known: 0, stale: 0, minC: null, maxC: null, hot: null };
  return {
    known,
    stale,
    minC: min,
    maxC: max,
    hot: { index: hotIndex, row: Math.floor(hotIndex / THERMAL_SIDE), col: hotIndex % THERMAL_SIDE },
  };
}

/** Renk ölçeği sınırları: en az `THERMAL_MIN_SPAN_C` geniş, ortalanmış. */
export function thermalScale(summary) {
  if (!summary || summary.minC == null) return null;
  const span = summary.maxC - summary.minC;
  if (span >= THERMAL_MIN_SPAN_C) return { lo: summary.minC, hi: summary.maxC };
  const mid = (summary.maxC + summary.minC) / 2;
  return { lo: mid - THERMAL_MIN_SPAN_C / 2, hi: mid + THERMAL_MIN_SPAN_C / 2 };
}

// Demir (ironbow) ölçeği: soğuk koyu mor → kırmızı → sarı → beyaz.
const STOPS = [
  [0, [12, 6, 40]],
  [0.25, [92, 18, 120]],
  [0.5, [200, 40, 60]],
  [0.75, [245, 150, 20]],
  [1, [255, 250, 210]],
];

/** 0–1 konumunun rengi [r, g, b]. */
export function thermalColor(t) {
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  for (let i = 1; i < STOPS.length; i += 1) {
    const [t1, c1] = STOPS[i];
    if (x <= t1) {
      const [t0, c0] = STOPS[i - 1];
      const f = (x - t0) / (t1 - t0);
      return c0.map((v, j) => Math.round(v + (c1[j] - v) * f));
    }
  }
  return STOPS[STOPS.length - 1][1].slice();
}

const fmtC = (c) => `${c.toFixed(1).replace(".", ",")} °C`;

/** Sağlık satırının altındaki tek satırlık termal özet. */
export function thermalText(summary) {
  if (!summary?.known) return "Termal 8×8 · henüz okunmadı";
  const parts = [
    `Termal 8×8 · en sıcak ${fmtC(summary.maxC)} (sıra ${summary.hot.row + 1}, sütun ${summary.hot.col + 1})`,
    `en soğuk ${fmtC(summary.minC)}`,
  ];
  const missing = THERMAL_SIDE * THERMAL_SIDE - summary.known;
  if (missing > 0) parts.push(`${missing} piksel okunmadı`);
  if (summary.stale > 0) parts.push(`${summary.stale} piksel bayat (soluk)`);
  return parts.join(" · ");
}

/**
 * Kareyi tuvale çizer (okunmamış piksel gri, bayat piksel soluk, en sıcak
 * piksel çerçeveli). Özet döner (metin satırı için).
 * @param {HTMLCanvasElement} canvas
 */
export function drawThermal(canvas, update) {
  const summary = thermalSummary(update);
  const ctx = canvas?.getContext?.("2d");
  if (!ctx) return summary;
  const cell = Math.floor(Math.min(canvas.width, canvas.height) / THERMAL_SIDE);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const scale = thermalScale(summary);
  const pixels = update?.pixels || [];
  const age = update?.age || [];
  for (let k = 0; k < THERMAL_SIDE * THERMAL_SIDE; k += 1) {
    const x = (k % THERMAL_SIDE) * cell;
    const y = Math.floor(k / THERMAL_SIDE) * cell;
    const raw = pixels[k];
    if (raw == null || !scale) {
      ctx.fillStyle = "rgba(128,128,128,0.25)";
    } else {
      const c = Number(raw) * THERMAL_UNIT_C;
      const [r, g, b] = thermalColor((c - scale.lo) / (scale.hi - scale.lo));
      const alpha = Number(age[k]) > THERMAL_STALE_ROWS ? 0.35 : 1;
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
    }
    ctx.fillRect(x, y, cell - 1, cell - 1);
  }
  if (summary.hot) {
    ctx.strokeStyle = "#3edc8c";
    ctx.lineWidth = 2;
    ctx.strokeRect(summary.hot.col * cell + 1, summary.hot.row * cell + 1, cell - 3, cell - 3);
  }
  return summary;
}
