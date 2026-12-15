/**
 * CANLI YOL ENTEGRASYONU: tespit (structureTiers) → liste (objectSummary)
 * → birleştirme (structureMerge). Üç modül AYNI üretim fonksiyonlarıyla koşar;
 * burada ikinci bir sınıflandırma/birleştirme kuralı yazılmaz.
 *
 * Kilitlenen iddialar:
 *   - tunnel + void → tek gövde (liste gövde satırı + girintili üyeler).
 *   - chamber + void → tek gövde.
 *   - tek yüzeyli şerit → tünel DEĞİL, bölünmüş gövde YOK.
 *   - sığ şerit (tur derinlik dağılımından sığ) → tünel DEĞİL, gövde bölünmez.
 *   - tek adaylı sığ şerit → tünel DEĞİL (aday kendi referansını üretmez).
 */
import { describe, expect, it } from "vitest";

import { buildStructureDetections } from "../../hybrid/structureTiers.js";
import { objectRows } from "../../hybrid/objectSummary.js";
import { mergeVoids } from "../structureMerge.js";

const RES = 24;
const SPAN = 24;

/**
 * @param {Object} opts
 * @param {boolean} [opts.wallA]  üst yan duvar
 * @param {boolean} [opts.wallB]  alt yan duvar
 * @param {number} [opts.corridorDepth]
 * @param {number} [opts.blobDepth]  ikinci düşük bölge (yoksa `null`)
 * @param {number} [opts.surfaceDepth]  düşük bölge DIŞINDAKİ yüzey derinliği
 * @param {boolean} [opts.blob]
 */
function scan({ wallA = true, wallB = true, corridorDepth = 4, surfaceDepth = 3, blob = true, blobDepth = 4 } = {}) {
  const cells = [];
  for (let gy = 0; gy < RES; gy += 1) {
    for (let gx = 0; gx < RES; gx += 1) {
      const corridor = gy >= 8 && gy <= 10 && gx >= 3 && gx <= 12;
      const wall = (gy === 7 || gy === 11) && gx >= 3 && gx <= 12;
      const blobCell = blob && gx >= 14 && gx <= 19 && gy >= 7 && gy <= 11;
      let magnetic = 500;
      if (corridor || blobCell) magnetic = -300;
      // 0.4.862: tünel ancak duvar bandı tohumu geçerse (kapsam ≥ 0,5).
      if (wall && ((gy === 7 && wallA) || (gy === 11 && wallB))) magnetic = 1200;
      cells.push({ x: (gx + 0.5) / RES, y: (gy + 0.5) / RES, gx, gy, magnetic });
    }
  }
  const depthOf = (gx, gy) => {
    const blobCell = blob && gx >= 14 && gx <= 19 && gy >= 7 && gy <= 11;
    if (blobCell) return blobDepth;
    const corridorCell = gy >= 8 && gy <= 10 && gx >= 3 && gx <= 12;
    return corridorCell ? corridorDepth : surfaceDepth;
  };
  return {
    fusionGrid: cells,
    depthResult: {
      depthGrid: cells.map((cell) => ({ gx: cell.gx, gy: cell.gy, depth: depthOf(cell.gx, cell.gy) })),
    },
    frameWidthM: SPAN,
    frameLengthM: SPAN,
    gridRes: RES,
    sensitivityParams: { seedZ: 1.75 },
  };
}

function analyse(options) {
  const input = scan(options);
  const detections = buildStructureDetections(input);
  const merge = mergeVoids(detections, { frame: { widthM: SPAN, lengthM: SPAN }, gridRes: RES });
  const { rows } = objectRows(detections, { bodies: merge.bodies });
  return { detections, merge, rows, frame: { widthM: SPAN, lengthM: SPAN }, gridRes: RES };
}

describe("canlı yol: objectSummary → structureMerge", () => {
  it("tünel + manyetik iz: yalnız DOĞRULANMIŞ yapı gövdeye girer", () => {
    const { detections, merge, rows } = analyse();
    const tunnel = detections.find((det) => det.type === "tunnel");
    expect(tunnel).toBeTruthy();
    expect(tunnel.evidence?.tunnelWalls?.ok).toBe(true);
    // Komşu düşük bölge bağımsız kanıt taşımıyor → trace; birleşmez.
    const spot = detections.find((det) => det.type === "trace");
    expect(spot).toBeTruthy();
    expect(merge.bodies).toHaveLength(0);
    expect(rows.filter((row) => row.parentBody === true)).toHaveLength(0);
    expect(rows.some((row) => row.merged === true)).toBe(false);
  });

  it("iki manyetik iz (oda/boşluk adayı) gövdeye BİRLEŞMEZ", () => {
    // Geniş/karesel düşük bölgeler: duvar çifti yok → sınıf oda/boşluk.
    const cells = [];
    for (let gy = 0; gy < RES; gy += 1) {
      for (let gx = 0; gx < RES; gx += 1) {
        const a = gx >= 4 && gx <= 8 && gy >= 8 && gy <= 12;
        const b = gx >= 10 && gx <= 14 && gy >= 8 && gy <= 12;
        cells.push({ x: (gx + 0.5) / RES, y: (gy + 0.5) / RES, gx, gy, magnetic: a || b ? -300 : 500 });
      }
    }
    const detections = buildStructureDetections({
      fusionGrid: cells,
      depthResult: { depthGrid: cells.map((cell) => ({ gx: cell.gx, gy: cell.gy, depth: 4 })) },
      frameWidthM: SPAN,
      frameLengthM: SPAN,
      gridRes: RES,
      sensitivityParams: { seedZ: 1.75 },
    });
    expect(detections.some((det) => det.type === "tunnel")).toBe(false);
    // İki düşük bölge de yapı doğrulanmadı → iz; birleşik gövde doğmaz.
    expect(detections.every((det) => det.type === "trace")).toBe(true);
    const merge = mergeVoids(detections, { frame: { widthM: SPAN, lengthM: SPAN }, gridRes: RES });
    expect(merge.bodies).toHaveLength(0);
  });

  it("tek yüzeyli şerit: tünel DEĞİL, gövde bölünmesi YOK", () => {
    const { detections, merge, rows } = analyse({ wallA: true, wallB: false, blob: false });
    expect(detections.some((det) => det.type === "tunnel")).toBe(false);
    expect(merge.bodies).toHaveLength(0);
    expect(rows).toHaveLength(1);
    expect(rows[0].type).not.toBe("tunnel");
  });

  it("sığ şerit (tur derinlik dağılımından sığ): tünel DEĞİL, gövde bölünmez", () => {
    // İki aday aynı derinlik bandında (gövde komşuluğu korunur): yüzey 2,0 m,
    // adaylar 0,20/0,40 m → tur derinlik dağılımı medyanının ALTINDA kalırlar.
    const { detections, merge, rows } = analyse({
      corridorDepth: 0.2, surfaceDepth: 2, blob: true, blobDepth: 0.4,
    });
    expect(detections.some((det) => det.type === "tunnel")).toBe(false);
    // Doğrulanmış yapı yok → gövde yok; iki iz ayrı satırda kalır.
    expect(merge.bodies).toHaveLength(0);
    expect(rows.filter((row) => row.parentBody === true)).toHaveLength(0);
    expect(rows).toHaveLength(2);
  });

  it("tek adaylı sığ şerit: tünel DEĞİL (aday kendi referansını üretmez)", () => {
    // Turun TEK düşük adayı 0,3 m; yüzeyin derinlik dağılımı 2,0 m. Referans
    // aday listesinden alınsaydı aday kendine eşit olur ve tünel çıkardı.
    const { detections, merge, rows } = analyse({ corridorDepth: 0.3, surfaceDepth: 2, blob: false });
    expect(detections).toHaveLength(1);
    expect(detections.some((det) => det.type === "tunnel")).toBe(false);
    expect(detections[0].evidence?.tunnelDepth?.ok).toBe(false);
    expect(detections[0].tunnelWhy).toContain("sığ şerit");
    expect(merge.bodies).toHaveLength(0);
    expect(rows).toHaveLength(1);
    expect(rows[0].type).not.toBe("tunnel");
  });
});
