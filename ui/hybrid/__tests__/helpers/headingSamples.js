/**
 * headingSamples.js — baş (yönelim) testlerinin SENTETİK örnekleri.
 *
 * Gerçek kayıtlarda manyetik kanalın DC bileşeni yok (ölçüldü: |ort|/SD
 * 0,029–0,14), yani orada baş ölçülemez. Kapının AÇIK tarafını sınamak için
 * pusula gibi davranan bir akış üretilir: yerçekimi sabit (yer düzlemi) ve
 * manyetik üçlü sabit bir yönü gösterir. Fiziksel işaretler 0.4.803'te
 * düzeltildi (ivme = aşağı; gösterim ekseni +y) — `compassSamples(deg)`
 * EKRANDAKİ cihaz yönünü verir.
 */

/**
 * Sabit baş üreten akış: `count` örnek, hepsi aynı yönü gösterir.
 * @param {number} deg — 0° = +x (haritanın sağı), saat yönünde
 * @param {{count?:number, magLen?:number, tilt?:number[]|null}} [options]
 *   `tilt`: yerçekimi üçlüsü (varsayılan düz zemin `[0,0,1000]`).
 */
export function compassSamples(deg, { count = 12, magLen = 300, tilt = null } = {}) {
  // `deg` EKRANDAKİ cihaz yönüdür (0° = +x, saat yönü). Fizik: cihazın +x'i
  // ψ = deg − 90° azimutundadır (gösterim ekseni +y, sabit `HEADING_DEVICE_AXIS_DEG`);
  // kuzeyin (harita +x) cihaz çerçevesindeki bileşeni (cosψ, −sinψ, 0), ivme
  // üçlüsü AŞAĞI yönüdür ([0,0,+1] düz tutuş) — 0.4.803 kinematik tablosu.
  const psi = ((deg - 90) * Math.PI) / 180;
  const mag = [magLen * Math.cos(psi), -magLen * Math.sin(psi), 0];
  const acc = Array.isArray(tilt) ? tilt.slice() : [0, 0, 1000];
  return Array.from({ length: count }, () => ({ acc: acc.slice(), mag: mag.slice() }));
}

/**
 * Sıfır ortalamalı anomali akışı (gerçek kayıtların sınıfı): manyetik üçlü
 * DC taşımaz → pusula değildir. `seed` deterministik gürültü üretir.
 */
export function anomalySamples({ count = 24, seed = 7, amp = 300, tilt = null } = {}) {
  let s = seed;
  const rnd = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648 - 0.5;
  };
  const acc = Array.isArray(tilt) ? tilt.slice() : [0, 0, 1000];
  return Array.from({ length: count }, () => ({
    acc: acc.slice(),
    mag: [amp * rnd(), amp * rnd(), amp * rnd()],
  }));
}
