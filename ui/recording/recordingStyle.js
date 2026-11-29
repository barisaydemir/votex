/**
 * recordingStyle.js — KAYIT ANALİZİ'nin GÖRSEL DİLİ (tek kaynak).
 *
 * Üç hüküm, iki yüzey (3B sahne + 2B plan). Renk/kalınlık/kesik kararı BURADA
 * verilir; çiziciler kendi kuralını yazmaz:
 *
 *   draw      → DOLU  · tam opaklık · halka açık
 *   candidate → SOLUK · kesikli kenar · düşük opaklık
 *   drop      → ÇİZİLMEZ (hiçbir yüzeye girmez)
 *
 * 3B'de "kesikli" kenar `LineDashedMaterial` ile, 2B'de `setLineDash` ile
 * uygulanır; ikisi de AYNI `dash` değerlerini okur (2B piksel, 3B metre).
 */

export const VERDICT_STYLE = Object.freeze({
  draw: Object.freeze({
    word: "dolu",
    /** Gövde opaklığı çarpanı (1 = çizicinin kendi opaklığı korunur). */
    opacity: 1,
    /** 2B kontur kesik deseni (px) — `null` = düz çizgi. */
    dashPx: null,
    /** 3B kenar kesik deseni (m) — `null` = kesik kenar yok. */
    edgeDashM: null,
  }),
  candidate: Object.freeze({
    word: "soluk · kesikli",
    opacity: 0.3,
    dashPx: Object.freeze([5, 4]),
    edgeDashM: Object.freeze([0.25, 0.18]),
  }),
  drop: Object.freeze({
    word: "çizilmez",
    opacity: 0,
    dashPx: null,
    edgeDashM: null,
  }),
  /**
   * EN GÜÇLÜ ADAY: adayın kendi soluk/kesikli gövdesi + amber vurgu.
   * Yeni bir "çiz" hükmü DEĞİLDİR (hüküm `candidate` kalır); yalnız aday
   * kümesinden seçileni işaretler — seçim `recordingVerdict.strongest`tir.
   */
  strongest: Object.freeze({
    word: "en güçlü aday · vurgulu",
    opacity: 0.55,
    dashPx: Object.freeze([5, 4]),
    edgeDashM: Object.freeze([0.25, 0.18]),
    /** Vurgu rengi (3B emissive + 2B kontur) — tek değer, iki yüzey. */
    accent: 0xffc24a,
  }),
});

/** Çizilen hükümler (sıra: dolular altta, adaylar üstte). */
export const DRAWN_VERDICTS = Object.freeze(["draw", "candidate", "strongest"]);

export function styleOf(verdict) {
  return VERDICT_STYLE[verdict] || VERDICT_STYLE.candidate;
}

export function isDrawn(verdict) {
  return DRAWN_VERDICTS.includes(verdict);
}

/** 2B kontur desenini uygula (ctx desteklemiyorsa sessizce düz çizgi). */
export function applyPlanDash(ctx, verdict) {
  if (!ctx || typeof ctx.setLineDash !== "function") return;
  const dash = styleOf(verdict).dashPx;
  ctx.setLineDash(dash ? [...dash] : []);
}
