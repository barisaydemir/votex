/**
 * objectTree.js — birleşik gövde satırlarını AĞAÇ olarak gruplar.
 *
 * `objectRows` gövde satırını (`merged: true`) ve HEMEN ardından üyelerini
 * (`parentBody: true`) üretir. Ağaç görünümü bu sırayı bozmaz; yalnız
 * gruplar ve KAPALI gövdenin üyelerini gizler. İkinci bir sıralama/numara
 * kuralı yazılmaz — gövde/üye alanları `objectRows` çıktısından okunur.
 */

/**
 * Satırları gövde + üyeleri olarak grupla. Üyesi olmayan satır tek başına
 * gruptur; üyesiz `parentBody` satırı yine kendi grubunda durur (kaybolmaz).
 *
 * @param {Array} rows — `objectRows` satırları
 * @returns {Array<{row:Object, members:Array<Object>}>}
 */
export function objectTreeGroups(rows = []) {
  const groups = [];
  let current = null;
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== "object") continue;
    if (row.parentBody === true) {
      if (current && current.row.merged === true) current.members.push(row);
      else groups.push({ row, members: [] });
      continue;
    }
    current = { row, members: [] };
    groups.push(current);
  }
  return groups;
}

/**
 * Ağaçta GÖRÜNEN satırlar: kapalı gövdenin üyeleri listeden çıkar.
 *
 * Üyeler gövdenin hemen ardından geldiği için "son gövde açık mı" durumu tek
 * bayrakta taşınır. Anahtar gövde NUMARASIDIR (`row.number`, "1" · "2" …):
 * analiz yenilense de numara aynı gövdeyi gösterir.
 *
 * @param {Array} rows
 * @param {Set<string>|Array<string>|null} expanded — açık gövde numaraları
 * @returns {Array}
 */
export function objectTreeVisibleRows(rows = [], expanded = null) {
  const open = expanded instanceof Set
    ? expanded
    : new Set(Array.isArray(expanded) ? expanded : []);
  const out = [];
  let parentOpen = true;
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== "object") continue;
    if (row.parentBody === true) {
      if (parentOpen) out.push(row);
      continue;
    }
    parentOpen = row.merged === true ? open.has(String(row.number ?? "")) : true;
    out.push(row);
  }
  return out;
}
