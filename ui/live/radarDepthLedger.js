/**
 * radarDepthLedger.js — 3B RADAR derinlik hücreleri turdan tura KAYBOLMAZ (saf).
 *
 * Neden: `syncVoxelRadarDepth` her analizde `state.voxelRadarDepthCells`i
 * tümüyle yenisiyle değiştiriyordu. Canlı taramada ızgara/kapsama değişince
 * bir turda ölçülen derinlik hücresi sonraki turda düşüyor, radar katmanındaki
 * yapı "bulundu → kayboldu" gibi davranıyordu. Tespit listesi bunu
 * `liveDetectionLedger` ile çözüyor; derinlik hücrelerinin karşılığı yoktu.
 *
 * Kurallar (tek kaynak — ikinci bir eşleştirme kuralı yazma):
 *  - Hücre kimliği ızgara hücresidir (`gx:gy`). Izgara yoksa metre koordinatı
 *    (3 ondalık) kullanılır; ikisi de yoksa hücre izlenemez, bu tur eklenir.
 *  - Bu turda ölçülen hücre ÖLÇÜLEN değerle tazelenir (eski derinlik taşınmaz).
 *  - Bu turda ölçülmeyen hücre, ölçülen alanın SINIRI içindeyse "eksik" sayılır;
 *    `RADAR_DEPTH_RETRACT_PASSES` (48) tur KORUNUR, 49. eksik turda düşer.
 *    Sınır dışındaki hücre taranmamıştır — eksik sayılmaz, korunur
 *    (taranmayan yerin kaybolduğunu söylemek ölçüm değil varsayım olurdu).
 *  - Boş analiz (hücre yok) HİÇBİR ŞEYİ SİLMEZ: kapsama bilinmiyordur.
 *    Sahne temizliği ayrı ve açık bir çağrıdır (`resetRadarDepthLedger`).
 *  - Korunan hücre `radarLedger.stale` ile işaretlenir; panel "kaç hücre
 *    önceki turdan" diyebilir. Derinlik değeri DEĞİŞTİRİLMEZ.
 */

/**
 * Derinlik hücresinin kaç tur KORUNACAĞI.
 *
 * ÖLÇÜM (gerçek kayıt `cihaz-ble-20261115-161539-102.bin`, 48 oynatma karesi):
 * 12 karelik pencere 1.684 eko, 24 kare 87 eko emekliye ayırdı; 48 kare 0.
 * Emekliye ayrılanlar ölçülen kapsamanın İÇİNDEydi (`coveredBy`), yani yalnız
 * kadraj dışına çıkanlar değildi. Bu yüzden derinlik defteri 48 tur tutar;
 * tespit defterinin kendi 12 karelik penceresi DEĞİŞMEZ.
 */
export const RADAR_DEPTH_RETRACT_PASSES = 48;

/** Oynatma derinlik defteri — canlıyla aynı, ölçülmüş 48 kare. */
export const REPLAY_RADAR_DEPTH_RETENTION_PASSES = RADAR_DEPTH_RETRACT_PASSES;

export function createRadarDepthLedger() {
  return { entries: [], pass: 0 };
}

export function resetRadarDepthLedger(ledger) {
  if (!ledger || typeof ledger !== "object") return createRadarDepthLedger();
  ledger.entries = [];
  ledger.pass = 0;
  return ledger;
}

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Hücre kimliği: ızgara varsa `gx:gy`, yoksa 3 ondalıklı koordinat. */
export function depthCellKey(cell) {
  if (!cell || typeof cell !== "object") return null;
  const gx = num(cell.gx);
  const gy = num(cell.gy);
  if (gx !== null && gy !== null && Number.isInteger(gx) && Number.isInteger(gy)) {
    return `g:${gx}:${gy}`;
  }
  const wx = num(cell.worldX);
  const wy = num(cell.worldY);
  if (wx !== null && wy !== null) return `w:${wx.toFixed(3)}:${wy.toFixed(3)}`;
  const x = num(cell.x);
  const y = num(cell.y);
  if (x !== null && y !== null) return `m:${x.toFixed(3)}:${y.toFixed(3)}`;
  return null;
}

/** Ölçülen hücrelerin kapsama sınırı (ızgara birimi ya da metre). */
function boundsOf(cells) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (const cell of cells) {
    const gx = num(cell?.gx);
    const gy = num(cell?.gy);
    const grid = gx !== null && gy !== null && Number.isInteger(gx) && Number.isInteger(gy);
    const x = grid ? gx : num(cell?.worldX) ?? num(cell?.x);
    const y = grid ? gy : num(cell?.worldY) ?? num(cell?.y);
    if (x === null || y === null) continue;
    count += 1;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (count === 0) return null;
  return { minX, maxX, minY, maxY, grid: Number.isInteger(num(cells[0]?.gx)) };
}

/** Eski hücre bu tur ölçülen alanın içinde mi? (bir hücre pay) */
function coveredBy(entry, bounds) {
  if (!bounds) return false;
  const cell = entry.cell;
  const gridCoord = num(cell?.gx);
  const x = bounds.grid ? gridCoord : num(cell?.worldX) ?? num(cell?.x);
  const y = bounds.grid ? num(cell?.gy) : num(cell?.worldY) ?? num(cell?.y);
  if (x === null || y === null) return false;
  const pad = 1;
  return x >= bounds.minX - pad && x <= bounds.maxX + pad
    && y >= bounds.minY - pad && y <= bounds.maxY + pad;
}

/**
 * Derinlik hücrelerini defterle birleştir.
 *
 * @param {{entries:Array, pass:number}} ledger — yerinde güncellenir
 * @param {Array} cells — bu turun ÖLÇÜLEN derinlik hücreleri
 * @param {{retractPasses?:number}} [options]
 * @returns {{cells:Array, added:number, refreshed:number, kept:number,
 *   retracted:number, note:string}}
 */
export function updateRadarDepthLedger(ledger, cells = [], {
  retractPasses = RADAR_DEPTH_RETRACT_PASSES,
  // Yeni derinliğin eskiye karışma oranı (0 = eski davranış: ölçülen değer
  // doğrudan yazılır). Oynatma kare kare ilerlerken bu >0 verilir; canlı yol
  // varsayılanı DEĞİŞTİRMEZ.
  smoothing = 0,
} = {}) {
  const deck = ledger && typeof ledger === "object" ? ledger : createRadarDepthLedger();
  if (!Array.isArray(deck.entries)) deck.entries = [];
  deck.pass = Math.max(0, Math.floor(Number(deck.pass) || 0)) + 1;
  const pass = deck.pass;
  const list = (Array.isArray(cells) ? cells : []).filter((cell) => cell && typeof cell === "object");
  const bounds = boundsOf(list);
  const retractAfter = Math.max(1, Math.floor(Number(retractPasses) || RADAR_DEPTH_RETRACT_PASSES));
  const seen = new Map();
  for (const entry of deck.entries) {
    const key = depthCellKey(entry?.cell);
    if (key) seen.set(key, entry);
  }

  let added = 0;
  let refreshed = 0;
  const untouched = new Set(deck.entries);
  for (const cell of list) {
    const key = depthCellKey(cell);
    const entry = key ? seen.get(key) : null;
    if (entry) {
      const previousDepth = Number(entry.cell?.depth);
      const nextDepth = Number(cell?.depth);
      const alpha = Math.max(0, Math.min(1, Number(smoothing) || 0));
      entry.cell = alpha > 0 && Number.isFinite(previousDepth) && Number.isFinite(nextDepth)
        ? { ...cell, depth: previousDepth + (nextDepth - previousDepth) * alpha }
        : cell;
      entry.lastPass = pass;
      entry.misses = 0;
      untouched.delete(entry);
      refreshed += 1;
      continue;
    }
    const addedEntry = {
      key: key || `${pass}.${deck.entries.length + 1}`,
      cell,
      firstPass: pass,
      lastPass: pass,
      misses: 0,
    };
    deck.entries.push(addedEntry);
    if (key) seen.set(key, addedEntry);
    added += 1;
  }

  let retracted = 0;
  const survivors = [];
  for (const entry of deck.entries) {
    if (!entry) continue;
    if (!untouched.has(entry)) {
      survivors.push(entry);
      continue;
    }
    // Boş analiz kapsama bilgisi taşımaz: hiçbir şey eksik sayılmaz.
    if (list.length > 0 && coveredBy(entry, bounds)) {
      entry.misses = (Number(entry.misses) || 0) + 1;
    }
    // 6. eksik turda HÂLÂ korunur; 7. eksik turda düşer.
    if (list.length > 0 && entry.misses > retractAfter) {
      retracted += 1;
      continue;
    }
    survivors.push(entry);
  }
  deck.entries = survivors;

  const kept = deck.entries.filter((entry) => entry.misses > 0).length;
  const out = deck.entries.map((entry) => ({
    ...entry.cell,
    radarLedger: {
      key: entry.key,
      firstPass: entry.firstPass,
      lastPass: entry.lastPass,
      misses: entry.misses,
      retractPasses: retractAfter,
      stale: entry.misses > 0,
    },
  }));
  const parts = [];
  if (kept > 0) parts.push(`${kept} derinlik hücresi önceki turdan korundu`);
  if (added > 0) parts.push(`${added} yeni`);
  if (refreshed > 0) parts.push(`${refreshed} yenilendi`);
  if (retracted > 0) parts.push(`${retracted} geri çekildi (${retractAfter} tur korundu, ${retractAfter + 1}. turda ölçülmedi)`);
  return {
    cells: out,
    added,
    refreshed,
    kept,
    retracted,
    note: parts.length ? `derinlik defteri: ${parts.join(" · ")}` : "",
  };
}
