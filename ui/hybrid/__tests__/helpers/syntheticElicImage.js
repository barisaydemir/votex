/**
 * syntheticElicImage.js — testler için SENTETİK Proton ELIC ekranı.
 *
 * TEK KAYNAK: `tierBucketsAnalysis` ve `dataGridAnalysis` aynı görüntüyü okur.
 * Ayrı bir canvas/taklit yazma — başsız 3B altyapısının canvas stub'ı
 * (`helpers/headlessScene.js`) DOM geneldir; bu dosya YALNIZ görüntü pikselini
 * (LUT şeridi + yeşil zemin + ton blokları) ve o pikseli döndüren canvas
 * taklidini kurar.
 *
 * Görüntü, ölçüm konusu tespitlerin doğruluğu DEĞİL, hücre/kaynak akışıdır:
 * sol LUT şeridi kırmızı→mavi, zemin yeşil (eşleşmez), bloklar farklı tonlarda.
 */

/** Sentetik ELIC ekranı: LUT şeridi + yeşil zemin + tonu farklı bloklar. */
export function syntheticImage(w = 160, h = 160) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const t = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (x < 20) {
        // LUT: üst kırmızı (+), alt mavi (−)
        data[i] = Math.round(255 * (1 - t));
        data[i + 1] = 0;
        data[i + 2] = Math.round(255 * t);
      } else {
        // Yeşil zemin = veri yok (eşleşmez, atlanır)
        data[i] = 0;
        data[i + 1] = 255;
        data[i + 2] = 0;
      }
      data[i + 3] = 255;
    }
  }
  for (const [bx, by, bw, bh, rgb] of [
    [40, 40, 12, 12, [255, 0, 0]],
    [90, 40, 10, 10, [210, 0, 140]],
    [40, 100, 9, 9, [0, 0, 255]],
    [100, 100, 8, 8, [120, 0, 220]],
  ]) {
    for (let y = by; y < by + bh; y++) {
      for (let x = bx; x < bx + bw; x++) {
        const i = (y * w + x) * 4;
        data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
      }
    }
  }
  return { naturalWidth: w, naturalHeight: h, width: w, height: h, data };
}

/** Kendi pikselini döndüren canvas taklidi (grid çıkarımı bunu okur). */
export function installPixelCanvas(img) {
  const base = globalThis.document;
  globalThis.document = {
    ...base,
    createElement: (tag) => {
      if (tag !== "canvas") return base.createElement(tag);
      const canvas = { width: 0, height: 0, style: {} };
      canvas.getContext = () => ({
        font: "", fillStyle: "", strokeStyle: "", lineWidth: 1,
        textAlign: "", textBaseline: "", shadowColor: "", shadowBlur: 0,
        measureText: (text) => ({ width: String(text ?? "").length * 20 }),
        fillRect() {}, strokeRect() {}, fillText() {}, beginPath() {}, arc() {}, fill() {},
        stroke() {}, moveTo() {}, lineTo() {}, closePath() {}, clearRect() {}, drawImage() {},
        getImageData: () => ({ data: img.data, width: img.width, height: img.height }),
      });
      return canvas;
    },
  };
}
