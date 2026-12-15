/**
 * SENTETİK FİKSTÜR — SAHA ÖLÇÜMÜ DEĞİL.
 *
 * Bu dosya gerçek bir cihaz kaydı DEĞİLDİR. Testlerin "cihaz → obje" yolunu
 * uçtan uca koşabilmesi için TASARLANMIŞ bir yürüyüştür:
 *
 *   - cihaz +x boyunca 5 m, +y boyunca ~1 m yürür (31 satır),
 *   - kalibrasyon 1 m kaydırmada 1000 birim/m ölçmüş gibi verilir,
 *   - hedef, izin son noktasından tam (3, 4) m uzakta → 5,00 m · 53,1°.
 *
 * Beklenen sayılar bu yüzden kesindir; fikstür yalnız KOD yolunu sınar, sahada
 * ölçülmüş bir doğruluk iddiası taşımaz (gerçek doğrulama P0 saha koşumuna bağlı).
 */

/** Fikstürün kaynağı — test adlarında/raporlarda bu cümle geçer. */
export const SYNTHETIC_FIXTURE_NOTE = "sentetik fikstür — saha ölçümü değil";

/** Sütun adları: kalibrasyon `#1` → X, `#2` → Y. */
export const SYNTHETIC_NAMES = ["#1", "#2", "#3"];

/** Dosya sözleşmesiyle AYNI biçim (`shared/positionCalibration.json`). */
export const SYNTHETIC_CALIBRATION = Object.freeze({
  version: 1,
  distanceM: 1,
  roles: { x_pos: "#1", y_pos: "#2" },
  unitsPerMetre: { x: 1000, y: 1000 },
  sign: { x: 1, y: 1 },
});

/** Bilinen yürüyüş: 31 satır, x 0→5,01 m · y 0→0,99 m. */
export function deviceWalkRows() {
  const rows = [];
  for (let i = 0; i < 31; i += 1) {
    rows.push([i * 167, i * 33, 0]);
  }
  return rows;
}

/**
 * Hedefi bilinen yürüyüş: iz (`x, y`) noktasında BİTER; her iki eksende de
 * hareket vardır (kapı "eksen ayrışmadı / durgun" demez). Panel testi bu izi
 * gerçek tespitin tarama koordinatına göre kurar.
 */
export function walkRowsEndingAt({ x, y, steps = 31 } = {}) {
  // İz ORİJİNE yakın başlar: |çift| gerçekten büyür (kapı "sabit büyüklüklü vektör"
  // demez); iki eksen de hareket eder (eksen ayrışması).
  const startX = Number(x) * 0.1;
  const startY = Number(y) * 0.1;
  const rows = [];
  for (let i = 0; i < steps; i += 1) {
    const t = i / (steps - 1);
    rows.push([
      Math.round((startX + t * (Number(x) - startX)) * 1000),
      Math.round((startY + t * (Number(y) - startY)) * 1000),
      0,
    ]);
  }
  return rows;
}

/**
 * Kapının reddettiği çift: sabit yarıçaplı daire (|çift| sabit) — gerçek
 * kayıtlarda görülen "dönen vektör" imzasının sentetik karşılığı.
 */
export function rotatingRows() {
  const rows = [];
  for (let i = 0; i < 60; i += 1) {
    const angle = (i / 60) * Math.PI * 2;
    rows.push([
      Math.round(2000 * Math.cos(angle)),
      Math.round(2000 * Math.sin(angle)),
      0,
    ]);
  }
  return rows;
}

/** Bilinen hedef: izin son noktasından (3, 4) m uzakta. */
export const SYNTHETIC_TARGET = Object.freeze({
  scanX: 8.01,
  scanY: 4.99,
  label: "METAL",
});

/** Beklenen değerler (fikstürün tanımından). */
export const SYNTHETIC_EXPECTED = Object.freeze({
  distanceM: 5,
  bearingDeg: 53.1,
  /** Kabul: ölçülen mesafe hatası bu payın altında olmalı. */
  toleranceShare: 0.1,
});
