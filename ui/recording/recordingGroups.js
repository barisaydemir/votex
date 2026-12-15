/**
 * recordingGroups.js — KAYIT ANALİZİ tablosunun kategori sırası.
 *
 * İstek: "türe göre kategori olsun, aday olanlar en üstte olsun".
 * Kural TEK yerde: satırlar TÜRE göre gruplanır; aday grubu (hüküm `aday` ya
 * da kademe `candidate`) EN ÜSTTE durur. Grup içinde de aday satırı önce
 * gelir. Sıra kararlıdır (eşitlikte özgün tablo sırası korunur).
 *
 * Panel kendi sıralamasını/grup etiketini YAZMAZ; bu modülü okur.
 */

/** Satır aday mı? Hüküm `candidate` ya da kademe `candidate`. */
export function isCandidateRow(row) {
  return row?.verdict === "candidate" || row?.tier === "candidate";
}

/**
 * @param {Array} rows — `recordingVerdict().rows` (ya da süzülmüş küme)
 * @returns {Array<{key:string,type:string,candidate:boolean,label:string,rows:Array}>}
 */
export function groupRecordingRows(rows = []) {
  const groups = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== "object") continue;
    const type = String(row.type ?? "").trim() || "diğer";
    const candidate = isCandidateRow(row);
    const key = `${candidate ? "aday:" : "tur:"}${type}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        type,
        candidate,
        label: candidate ? `ADAY · ${type}` : type,
        rows: [],
      });
    }
    groups.get(key).rows.push(row);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      rows: group.rows.slice().sort((a, b) => Number(isCandidateRow(b)) - Number(isCandidateRow(a))),
    }))
    .sort((a, b) => (Number(b.candidate) - Number(a.candidate))
      || (b.rows.length - a.rows.length)
      || a.type.localeCompare(b.type, "tr"));
}
