/**
 * Tarama matrisi etiketi vs analiz adım sayısı — saf karşılaştırma (UI bağımsız).
 *
 * Dikdörtgen olmayan taramada (ör. 10/10/9) matris en uzun geçişe göre kurulur
 * ve eksik hücre BOŞ kalır. Bu durumda satır×sütun çarpımı ölçülen adım
 * sayısından BÜYÜKTÜR; karşılaştırma `options.emptyCells` ile boş hücreleri
 * düşerek yapılır — "uyuşmuyor" denmez, çünkü uyuşmama yok.
 *
 * @param {{ matrixRows: number, matrixCols: number, scanStepCount: number }} matrix
 * @param {number | null | undefined} analyzedStepCount
 * @param {{ emptyCells?: number }} [options] — türetilen matriste ölçümsüz hücre sayısı
 * @returns {{ text: string, status: "auto" | "label" | "match" | "mismatch" | "error" }}
 */
export function formatLegacyMatrixProductStatus(matrix, analyzedStepCount, options = {}) {
  const rows = Number(matrix?.matrixRows) || 0;
  const cols = Number(matrix?.matrixCols) || 0;
  const product = Number(matrix?.scanStepCount) || 0;
  if (!(product > 0) || rows <= 0 || cols <= 0) {
    return { text: "0 = otomatik · yalnızca adım no", status: "auto" };
  }
  // Boş hücre sayısı matrisin kendi hücre sayısını aşamaz; geçersizse 0 sayılır.
  const emptyCells = Math.max(0, Math.min(product - 1, Math.floor(Number(options?.emptyCells) || 0)));
  const filled = product - emptyCells;
  const holesText = emptyCells > 0 ? ` · ${emptyCells} hücre boş` : "";
  if (analyzedStepCount == null || analyzedStepCount === "") {
    return {
      text: emptyCells > 0
        ? `${rows}×${cols} = ${filled} adım${holesText} (etiket)`
        : `${rows}×${cols} = ${product} adım (etiket)`,
      status: "label",
    };
  }
  const analyzed = Number(analyzedStepCount);
  if (!Number.isFinite(analyzed) || analyzed < 0) {
    return {
      text: emptyCells > 0
        ? `${rows}×${cols} = ${filled} adım${holesText} (etiket)`
        : `${rows}×${cols} = ${product} adım (etiket)`,
      status: "label",
    };
  }
  if (analyzed === product || (emptyCells > 0 && analyzed === filled)) {
    return {
      text: `${rows}×${cols} = ${filled} adım${holesText} · analiz eşleşti`,
      status: "match",
    };
  }
  return {
    text: `Etiket ${filled} · analiz ${analyzed} adım — yeniden JSON Seç / Uygula`,
    status: "mismatch",
  };
}
