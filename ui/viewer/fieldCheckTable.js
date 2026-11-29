/**
 * Saha kontrol tablosu — dikdörtgen sahanın köşegenlerini beklenen değerle karşılaştırır.
 * Beklenen köşegen = √(genişlik² + uzunluk²). Ölçülmemiş köşegen "bekliyor" olarak kalır;
 * uydurma değer yazılmaz.
 *
 * @param {{ width: number, length: number, diagonals?: Array<number|null|undefined> }} input
 * @returns {{ width: number, length: number, expectedDiagonal: number,
 *             rows: Array<{ label: string, measured: number|null, deviation: number|null, status: "bekliyor"|"ölçüldü" }> }}
 */
export function buildFieldCheckTable(input) {
  const width = Number(input?.width);
  const length = Number(input?.length);
  if (!(width > 0) || !(length > 0)) {
    throw new Error("Genişlik ve uzunluk pozitif olmalı.");
  }
  const expectedDiagonal = Math.hypot(width, length);
  const diagonals = Array.isArray(input.diagonals) ? input.diagonals : [];
  const rows = [1, 2].map((n) => {
    const raw = diagonals[n - 1];
    const measured = raw === null || raw === undefined || raw === "" ? null : Number(raw);
    if (measured === null || !Number.isFinite(measured)) {
      return { label: `Köşegen ${n}`, measured: null, deviation: null, status: "bekliyor" };
    }
    return {
      label: `Köşegen ${n}`,
      measured,
      deviation: measured - expectedDiagonal,
      status: "ölçüldü",
    };
  });
  return { width, length, expectedDiagonal, rows };
}
