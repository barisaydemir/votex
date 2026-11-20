/**
 * radarField.js — 3D RADAR'ın SAHA yüzeyi için saf model.
 *
 * Masaüstü radar HUD'u değişmez; bu modül yalnız saha modunda basılan büyük
 * derinlik skalasının bantlarını üretir. Bantlar ÖLÇÜLEN derinlik hücrelerinden
 * gelir — ölçüm yoksa bant da yoktur, sabit 0–15 m cetveli uydurulmaz.
 *
 * Eşikler:
 *   · En az 0,2 m aralık varsa aralık eşit dilimlere bölünür.
 *   · Dilim sayısı `maxBands` ile sınırlıdır (tablette tek bakışta 4 büyük
 *     dokunma hedefi).
 *   · Tek derinlikte dilim, ölçülen noktanın çevresinde 1,2 m'lik tek kesittir;
 *     etiket ÖLÇÜLEN derinliği yazar, aralık uydurmaz.
 */

export const RADAR_FIELD_MAX_BANDS = 4;

/** Saha dilim ölçeğinin görünür olduğu en küçük ölçülen derinlik (m). */
export const RADAR_FIELD_MIN_DEPTH_M = 0.05;

function measuredDepth(value) {
  const depth = Number(value);
  return Number.isFinite(depth) && depth > RADAR_FIELD_MIN_DEPTH_M ? depth : null;
}

/**
 * Ölçülen hücrelerden büyük dokunmatik derinlik skalası bantları.
 *
 * @param {Array} cells — `state.voxelRadarDepthCells`
 * @param {{maxBands?:number, unitWord?:string}} [options] — `unitWord`: "m"
 *   yalnız derinlik metre ise; adım ızgarasında "birim" (etiket iddiası).
 * @returns {{visible:boolean, min:number|null, max:number|null, count:number,
 *   rangeLabel:string, bands:Array<{fromM:number,toM:number,label:string,
 *   count:number,title:string}>}}
 */
export function radarFieldDepthBands(cells = [], { maxBands = RADAR_FIELD_MAX_BANDS, unitWord = "m" } = {}) {
  const values = (Array.isArray(cells) ? cells : [])
    .map((cell) => measuredDepth(cell?.depth))
    .filter((depth) => depth !== null)
    .sort((a, b) => a - b);

  if (values.length === 0) {
    return {
      visible: false,
      min: null,
      max: null,
      count: 0,
      rangeLabel: "Ölçülen derinlik yok",
      bands: [],
    };
  }

  const min = values[0];
  const max = values[values.length - 1];
  const count = values.length;
  const columns = Math.max(1, Math.min(
    Math.floor(Number(maxBands)) || RADAR_FIELD_MAX_BANDS,
    RADAR_FIELD_MAX_BANDS,
  ));

  // Tek/çok yakın derinlik: sıfır genişlikli düğme olmaz. Ölçülen noktanın
  // çevresindeki 1,2 m'lik kesit, ölçülen derinlik etiketiyle sunulur.
  if (max - min < 0.2) {
    const mid = (min + max) / 2;
    const fromM = Math.max(0, Number((mid - 0.6).toFixed(2)));
    const toM = Number((mid + 0.6).toFixed(2));
    return {
      visible: true,
      min,
      max,
      count,
      rangeLabel: `${min.toFixed(1)} ${unitWord} · ${count} hücre`,
      bands: [{
        fromM,
        toM,
        label: `${min.toFixed(1)} ${unitWord}`,
        count,
        title: `Ölçülen ${min.toFixed(1)} ${unitWord} · ${fromM.toFixed(1)}–${toM.toFixed(1)} ${unitWord} kesiti göster`,
      }],
    };
  }

  const bandCount = Math.max(1, Math.min(columns, Math.ceil((max - min) / 1.2)));
  const bands = [];
  for (let i = 0; i < bandCount; i += 1) {
    const fromM = i === 0 ? min : min + ((max - min) * i) / bandCount;
    const toM = i === bandCount - 1 ? max : min + ((max - min) * (i + 1)) / bandCount;
    const isLast = i === bandCount - 1;
    const bandCountCells = values.filter((depth) => depth >= fromM && (isLast ? depth <= toM : depth < toM)).length;
    bands.push({
      fromM: Number(fromM.toFixed(2)),
      toM: Number(toM.toFixed(2)),
      label: `${fromM.toFixed(1)}–${toM.toFixed(1)} ${unitWord}`,
      count: bandCountCells,
      title: `${fromM.toFixed(1)}–${toM.toFixed(1)} ${unitWord} dilimi · ${bandCountCells} hücre`,
    });
  }

  return {
    visible: true,
    min,
    max,
    count,
    rangeLabel: `${min.toFixed(1)}–${max.toFixed(1)} ${unitWord} · ${count} hücre`,
    bands,
  };
}

/** Durum satırı: seçili dilim ya da tüm derinlik. */
export function radarFieldSliceLabel(slice = null, unitWord = "m") {
  if (!slice) return "dilim: tüm derinlik";
  const fromM = Number(slice.fromM);
  const toM = Number(slice.toM);
  if (!Number.isFinite(fromM) || !Number.isFinite(toM)) return "dilim: tüm derinlik";
  return `dilim: ${fromM.toFixed(1)}–${toM.toFixed(1)} ${unitWord}`;
}

/** Odak düğmesi: durum hem yazıda hem `aria-pressed`ta. */
export function radarFieldFocusLabel(focused = false) {
  return focused ? "◱ Odak açık" : "◱ Odak";
}
