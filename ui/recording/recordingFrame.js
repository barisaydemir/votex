/**
 * recordingFrame.js — 3B KARE KÜNYESİ (saf metin) + künyeli/2× kare üretimi.
 *
 * Künye neden gerekli: kaydedilen PNG tek başına hangi kaydın, hangi ölçüm
 * biriminin ve hangi görsel dilin karesi olduğunu söylemiyordu. Künye bu
 * bilgiyi karenin ALTINA yazar; renk/kesik kararı `recordingStyle`tir, burada
 * ikinci bir görsel dil yazılmaz — yalnız sözcükleri taşınır.
 */

/** Karenin görsel dil anahtarı (2B/3B ile aynı hükümler). */
export const FRAME_LEGEND = "dolu = çiz · soluk/kesikli = aday · amber = en güçlü aday";

const int = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

/**
 * Künye satırları (üstten alta).
 *
 * @param {{fileName?:string, counts?:object, unit?:string, depthText?:string,
 *   approved?:number}} [options]
 *   `counts`: `recordingVerdict().counts` (total/draw/candidate/drop)
 *   `unit`: \"m\" | \"birim\" — ölçüm birimi; boşsa birim yazılmaz
 *   `approved`: operatör onaylı aday sayısı (0 ise satıra girmez)
 * @returns {string[]} en az iki satır (kayıt adı + sayılar), sonra birim/derinlik ve anahtar
 */
export function frameCaptionLines({
  fileName = "", counts = null, unit = "", depthText = "", approved = 0,
} = {}) {
  const name = String(fileName || "").trim() || "kayıt";
  const total = int(counts?.total);
  const draw = int(counts?.draw);
  const candidate = int(counts?.candidate);
  const drop = int(counts?.drop);
  const numbers = total > 0
    ? [
      `${total} tespit`,
      `${draw} dolu`,
      `${candidate} aday`,
      drop > 0 ? `${drop} ele` : "",
      int(approved) > 0 ? `${int(approved)} operatör onaylı` : "",
    ].filter(Boolean).join(" · ")
    : "tespit yok";
  // BİRİM SATIRI: panel metrajsız yolda birim SÖZCÜĞÜNÜ ("birim") geçiriyor;
  // künye onu olduğu gibi yazınca "birim: birim" gibi anlamsız bir satır
  // doğuyordu (0.4.663 görsel kontrolünde okundu). Künye birim ADINI yazar.
  const unitName = String(unit || "").trim();
  const unitLabel = unitName === "birim" ? "tarama birimi" : unitName;
  const meta = [
    unitLabel ? `birim: ${unitLabel}` : "",
    String(depthText || "").trim(),
  ].filter(Boolean).join(" · ");
  return meta ? [name, numbers, meta, FRAME_LEGEND] : [name, numbers, FRAME_LEGEND];
}

/**
 * Sahne karesini künye bandıyla birlikte, `scale` katı boyutta üretir.
 *
 * Tarayıcı yoksa (başsız test) ya da görüntü çözülemezse GİRDİ AYNEN döner —
 * yakalama sessizce kaybolmaz, künye iddiası da üretilmez.
 *
 * @param {string} dataUrl — `captureSceneImage` çıktısı
 * @param {{lines?:string[], scale?:number}} [options]
 * @returns {Promise<string>}
 */
export function composeFrameImage(dataUrl, { lines = [], scale = 2 } = {}) {
  const factor = Math.min(4, Math.max(1, Number(scale) || 1));
  const ImageCtor = globalThis.Image;
  if (!dataUrl || !ImageCtor || typeof document === "undefined") {
    return Promise.resolve(dataUrl);
  }
  return new Promise((resolve) => {
    const img = new ImageCtor();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => {
      try {
        const text = (Array.isArray(lines) ? lines : []).filter((line) => String(line || "").trim());
        const lineH = Math.round(18 * factor);
        const pad = Math.round(12 * factor);
        const band = text.length > 0 ? text.length * lineH + pad : 0;
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * factor));
        canvas.height = Math.max(1, Math.round(img.height * factor) + band);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height - band);
        if (band > 0) {
          ctx.fillStyle = "rgba(7,10,14,0.94)";
          ctx.fillRect(0, canvas.height - band, canvas.width, band);
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          text.forEach((line, i) => {
            const strong = i === 0;
            ctx.font = `${strong ? "600 " : ""}${Math.round((strong ? 12 : 11) * factor)}px system-ui, sans-serif`;
            ctx.fillStyle = strong ? "rgba(240,247,255,0.96)" : "rgba(200,214,230,0.9)";
            ctx.fillText(String(line), pad, canvas.height - band + pad / 2 + i * lineH + lineH / 2);
          });
        }
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(dataUrl);
      }
    };
    img.src = dataUrl;
  });
}
