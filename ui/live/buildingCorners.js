/**
 * buildingCorners.js — ÖLÇÜLEN AYAK İZİNDEN DİKDÖRTGEN (CAD) PLAN ÇIKARIMI.
 *
 * Neden ayrı modül: operatör "bina/yapının dikey ve yatay köşelerini bulup
 * yeraltındaki yapıyı CAD gibi, kılavuz çizgileriyle çiz" istedi. Tespit
 * kutuları zaten ÖLÇÜLMÜŞ ayak izleridir (`scanX/scanY` + `widthM/lengthM`);
 * bu modül onları mimar planı diline çevirir: eksen-hizalı duvar parçaları,
 * 90° köşeler, kapalı dış halka, köşe kılavuzları (yatay/dikey uzatma
 * çizgileri) ve kenar ölçüleri.
 *
 * DÜRÜSTLÜK KURALLARI:
 *  - Geometri YALNIZ ölçülen kutulardan türetilir. Kutu yoksa çizim YOKTUR
 *    (`ok:false` + sebep) — boş sahaya köşe/duvar uydurulmaz.
 *  - Çözünürlük ÖLÇÜLEN ızgara adımıdır (`cellM`; canlı haritada çerçeve /
 *    `gridRes`). Adım okunamazsa kutu kenarlarından türetilir ve bu
 *    `resolutionSource` alanında yazılır; "santimetre hassasiyeti" iddia
 *    edilmez.
 *  - Kapalı halka ancak duvarlar gerçekten kapanıyorsa yazılır (`closed`).
 *    Kapanmayan parçalar "açık" olarak raporlanır, halka zorlanmaz.
 *  - `trace` (manyetik iz) varsayılan kaynaklardan biridir çünkü ayak izi
 *    ÖLÇÜLMÜŞTÜR; ama sınıf iddiası taşımaz — metin "yapı doğrulaması
 *    değildir" der (`BUILDING_OUTLINE_NOTE`).
 *
 * Tek kaynaklar (paralel kural yazma):
 *   tespit kutusu → `structureMerge.detectionBox` yerine buradaki `scanX/scanY`
 *   alanları (2B haritanın kendi konumu; `liveAnalysis.withScanPosition`).
 *   harita yerleşimi → `livePlanMap.planOutlineSpots` → `gridRender.projectToMap`.
 */

/** Ayak izi olarak çizilebilen ölçülmüş tespit türleri (varsayılan). */
export const BUILDING_OUTLINE_TYPES = Object.freeze(["void", "tunnel", "chamber", "trace"]);

/** Çizimin ne olduğunu söyleyen tek cümle — arayüz bunu aynen basar. */
export const BUILDING_OUTLINE_NOTE =
  "ölçülen ayak izinden türetildi — yapı doğrulaması değildir";

/**
 * Çizimin GEOMETRİ KAYNAĞI sözlüğü (2B harita ve 3B sahne aynı sözcüğü yazar).
 *
 * Sıra: montaj (oda/koridor) → birleşik gövde → ham tespit. Montaj ve gövde
 * ÖLÇÜLEN ayak izleridir; ham tespit kutuları (iz şeritleri) bina biçimini
 * temsil etmez, yalnız son çare kaynaktır.
 */
export const OUTLINE_SOURCE_LABELS = Object.freeze({
  assembly: "montaj",
  bodies: "birleşik gövde",
  detections: "tespit",
});

/** Halka alanı bu hücre sayısından küçükse çizim sayılmaz (tek hücre artığı). */
export const MIN_LOOP_CELLS = 1;

/**
 * Izgara güvenlik sınırı: çok büyük çerçevelerde raster bellek şişmesin.
 * Sınır aşılırsa çizim YAPILMAZ (sebep yazılır) — kırpılmış harita çizilmez.
 */
export const MAX_OUTLINE_CELLS = 400000;

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const positive = (value) => {
  const n = num(value);
  return n !== null && n > 0 ? n : null;
};

const round = (value, digits = 2) => Number(Number(value).toFixed(digits));

/**
 * Ölçülen tespitleri metre uzayında dikdörtgenlere çevir.
 *
 * Kutu YALNIZ konum + iki kenar ölçüsü okunabiliyorsa doğar; eksik ölçü
 * "0" sayılmaz (uydurma kutu yok). `types` verilmezse varsayılan küme.
 *
 * @param {Array} detections — `scanX/scanY/widthM/lengthM/type` taşıyan tespitler
 * @param {{types?:string[]|Set<string>|null}} [options]
 * @returns {Array<{index:number,type:string,x0:number,x1:number,y0:number,y1:number,
 *   cx:number,cy:number,widthM:number,lengthM:number}>}
 */
export function detectionRects(detections = [], { types = BUILDING_OUTLINE_TYPES } = {}) {
  const list = Array.isArray(detections) ? detections : [];
  const allowed = types instanceof Set ? types : new Set(Array.isArray(types) ? types : []);
  const rects = [];
  list.forEach((det, index) => {
    if (!det || typeof det !== "object") return;
    const type = String(det.type || "");
    if (allowed.size > 0 && !allowed.has(type)) return;
    const cx = num(det.scanX);
    const cy = num(det.scanY);
    const widthM = positive(det.widthM);
    const lengthM = positive(det.lengthM);
    if (cx === null || cy === null || widthM === null || lengthM === null) return;
    rects.push({
      index,
      type,
      cx,
      cy,
      widthM,
      lengthM,
      x0: cx - widthM / 2,
      x1: cx + widthM / 2,
      y0: cy - lengthM / 2,
      y1: cy + lengthM / 2,
    });
  });
  return rects;
}

/**
 * YAPI AYAK İZLERİNİ ÇİZİM KUTUSUNA çevir (montaj → gövde sırası).
 *
 * Konum tespitlerle AYNI sözleşmededir: montaj/gövde SAHNE uzayındadır
 * (`withScanPosition` yazar: `sahne = tarama − (origin + çerçeve/2)`), burada
 * geri çevrilir — 2B harita ve 3B sahne aynı kaynaktan çizer.
 *
 * `assembly.specs` ölçülen duvar koşularından kurulan bileşenlerdir (oda =
 * kapalı, koridor = açık bileşen); ayak izi kutuları ÖLÇÜLMÜŞTÜR, uydurma yok.
 * Montaj yoksa birleşik boşluk gövdeleri, o da yoksa `rects` boş döner ve
 * çağıran ham tespit yoluna düşer.
 *
 * @param {{bodies?:Array, assembly?:object|null, frame?:object|null,
 *   origin?:{x:number,y:number}|null}} [input]
 * @returns {{rects:Array, source:"assembly"|"bodies"|null}}
 */
export function structureFootprintRects({ bodies = [], assembly = null, frame = null, origin = null } = {}) {
  const widthM = num(frame?.widthM);
  const lengthM = num(frame?.lengthM);
  const ox = num(origin?.x);
  const oy = num(origin?.y);
  if (!(widthM > 0) || !(lengthM > 0) || ox === null || oy === null) {
    return { rects: [], source: null };
  }
  const shiftX = ox + widthM / 2;
  const shiftY = oy + lengthM / 2;
  const toRect = (item, index, source) => {
    const x = num(item?.x);
    const z = num(item?.z);
    const w = positive(item?.widthM);
    const l = positive(item?.lengthM);
    if (x === null || z === null || !w || !l) return null;
    const cx = x + shiftX;
    const cy = z + shiftY;
    return {
      index,
      type: "outline",
      source,
      cx,
      cy,
      widthM: w,
      lengthM: l,
      x0: cx - w / 2,
      x1: cx + w / 2,
      y0: cy - l / 2,
      y1: cy + l / 2,
    };
  };
  const specs = (Array.isArray(assembly?.specs) ? assembly.specs : [])
    .filter((spec) => spec?.footprint
      && (spec.componentKind === "room" || spec.componentKind === "corridor"));
  const assemblyRects = specs
    .map((spec, index) => toRect(spec.footprint, index, "assembly"))
    .filter(Boolean);
  if (assemblyRects.length > 0) return { rects: assemblyRects, source: "assembly" };
  const merged = (Array.isArray(bodies) ? bodies : []).filter((body) => body?.merged === true);
  const bodyRects = merged
    .map((body, index) => toRect(body, index, "bodies"))
    .filter(Boolean);
  if (bodyRects.length > 0) return { rects: bodyRects, source: "bodies" };
  return { rects: [], source: null };
}

/**
 * Ölçülen ızgara adımı; yoksa kutuların EN KÜÇÜK kenarından türetilir.
 *
 * Türetme bir iddia değildir: çözünürlüğün nereden geldiği `source`ta yazılır.
 *
 * @param {Array} rects
 * @param {number|null} cellM
 * @returns {{cellM:number|null, source:"measured"|"rects"|"none"}}
 */
export function outlineCellStep(rects = [], cellM = null) {
  const given = positive(cellM);
  if (given) return { cellM: given, source: "measured" };
  const sides = [];
  for (const rect of Array.isArray(rects) ? rects : []) {
    const w = positive(rect?.widthM);
    const l = positive(rect?.lengthM);
    if (w) sides.push(w);
    if (l) sides.push(l);
  }
  if (sides.length === 0) return { cellM: null, source: "none" };
  return { cellM: Math.min(...sides), source: "rects" };
}

/**
 * Dikdörtgenleri ızgaraya çevir (hücre merkezi kutunun içindeyse dolu).
 *
 * @param {Array} rects — `detectionRects` çıktısı
 * @param {number} cellM — ölçülen ızgara adımı (m)
 * @returns {{x0:number,y0:number,cols:number,rows:number,cellM:number,
 *   mask:Uint8Array}|null} sınır aşılırsa/okunamazsa null
 */
export function rasterizeRects(rects = [], cellM = 1) {
  const step = positive(cellM);
  const list = Array.isArray(rects) ? rects : [];
  if (!step || list.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const rect of list) {
    minX = Math.min(minX, rect.x0);
    minY = Math.min(minY, rect.y0);
    maxX = Math.max(maxX, rect.x1);
    maxY = Math.max(maxY, rect.y1);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  // Tabanı adımın katına çak: aynı girdi aynı ızgarayı verir (test edilebilir).
  const x0 = Math.floor(minX / step) * step;
  const y0 = Math.floor(minY / step) * step;
  const cols = Math.max(1, Math.ceil((maxX - x0) / step - 1e-9));
  const rows = Math.max(1, Math.ceil((maxY - y0) / step - 1e-9));
  if (cols * rows > MAX_OUTLINE_CELLS) return null;
  const mask = new Uint8Array(cols * rows);
  for (const rect of list) {
    const c0 = Math.max(0, Math.floor((rect.x0 - x0) / step));
    const c1 = Math.min(cols - 1, Math.ceil((rect.x1 - x0) / step) - 1);
    const r0 = Math.max(0, Math.floor((rect.y0 - y0) / step));
    const r1 = Math.min(rows - 1, Math.ceil((rect.y1 - y0) / step) - 1);
    let marked = 0;
    for (let row = r0; row <= r1; row += 1) {
      const cy = y0 + (row + 0.5) * step;
      for (let col = c0; col <= c1; col += 1) {
        const cx = x0 + (col + 0.5) * step;
        // Yarı açık aralık: komşu kutular arasında çift dolgu olmasın.
        if (cx < rect.x0 - 1e-9 || cx >= rect.x1 - 1e-9) continue;
        if (cy < rect.y0 - 1e-9 || cy >= rect.y1 - 1e-9) continue;
        mask[row * cols + col] = 1;
        marked += 1;
      }
    }
    // Ölçü ızgaradan KÜÇÜKSE kutu kaybolmaz: kendi merkez hücresi işaretlenir.
    // Bu bir çözünürlük etkisidir (`cellM`), uydurma genişletme değil.
    if (marked === 0) {
      const col = Math.max(0, Math.min(cols - 1, Math.floor((rect.cx - x0) / step)));
      const row = Math.max(0, Math.min(rows - 1, Math.floor((rect.cy - y0) / step)));
      mask[row * cols + col] = 1;
    }
  }
  return { x0, y0, cols, rows, cellM: step, mask };
}

/**
 * Dolu hücrelerin dış sınırını YÖNLÜ birim kenarlara çevir (iç sol tarafta).
 *
 * Kafes düğümleri tam sayıdır (kolon/satır), yani birleşimler kaymaz.
 */
function boundaryEdges(grid) {
  const { cols, rows, mask } = grid;
  const edges = [];
  const at = (col, row) => (col < 0 || row < 0 || col >= cols || row >= rows ? 0 : mask[row * cols + col]);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      if (!at(col, row)) continue;
      if (!at(col, row - 1)) edges.push({ x1: col, y1: row, x2: col + 1, y2: row });
      if (!at(col, row + 1)) edges.push({ x1: col + 1, y1: row + 1, x2: col, y2: row + 1 });
      if (!at(col - 1, row)) edges.push({ x1: col, y1: row + 1, x2: col, y2: row });
      if (!at(col + 1, row)) edges.push({ x1: col + 1, y1: row, x2: col + 1, y2: row + 1 });
    }
  }
  return edges;
}

const keyOf = (x, y) => `${x},${y}`;

/**
 * Yönlü kenarlardan kapalı halkalar kur.
 *
 * Düğümde birden çok çıkış varsa (köşegen temas) girilen yönün TERSİNE
 * dönülmez; kalanlar arasında sabit sıra (önce aynı yön, sonra saat yönünde
 * dönüş) izlenir — aynı girdi aynı halkayı verir.
 */
function traceLoops(edges) {
  const outgoing = new Map();
  for (const edge of edges) {
    const key = keyOf(edge.x1, edge.y1);
    if (!outgoing.has(key)) outgoing.set(key, []);
    outgoing.get(key).push(edge);
  }
  const used = new Set();
  const loops = [];
  const dirOf = (edge) => ({ dx: Math.sign(edge.x2 - edge.x1), dy: Math.sign(edge.y2 - edge.y1) });

  for (const start of edges) {
    const startKey = `${start.x1},${start.y1},${start.x2},${start.y2}`;
    if (used.has(startKey)) continue;
    const loop = [];
    let edge = start;
    let guard = 0;
    let tip = { x: start.x1, y: start.y1 };
    let closed = false;
    while (edge && guard < edges.length * 4) {
      const edgeKey = `${edge.x1},${edge.y1},${edge.x2},${edge.y2}`;
      if (used.has(edgeKey)) break;
      used.add(edgeKey);
      loop.push({ x: edge.x1, y: edge.y1 });
      tip = { x: edge.x2, y: edge.y2 };
      const from = dirOf(edge);
      const candidates = (outgoing.get(keyOf(edge.x2, edge.y2)) || [])
        .filter((next) => !used.has(`${next.x1},${next.y1},${next.x2},${next.y2}`));
      if (candidates.length === 0) {
        // Kenar bitti: başlangıç noktasına döndüyse halka KAPALIDIR.
        closed = tip.x === start.x1 && tip.y === start.y1;
        edge = null;
        break;
      }
      // Ters yön önce elenir; sonra düz devam, sonra saat yönünde dönüş.
      const ranked = candidates.slice().sort((a, b) => {
        const score = (candidate) => {
          const d = dirOf(candidate);
          const back = d.dx === -from.dx && d.dy === -from.dy ? 100 : 0;
          const straight = d.dx === from.dx && d.dy === from.dy ? 0 : 1;
          // Saat yönünde dönüş (iç solda kalır) tercih edilir.
          const cross = from.dx * d.dy - from.dy * d.dx;
          const turn = cross < 0 ? 0 : cross > 0 ? 2 : 1;
          return back + straight + turn;
        };
        return score(a) - score(b);
      });
      edge = ranked[0];
      guard += 1;
    }
    if (loop.length >= 4 && closed) loops.push(loop);
  }
  return loops;
}

/** Ardışık aynı yöndeki kenarları tek duvara indir (köşe = yön değişimi). */
function simplifyLoop(points) {
  if (!Array.isArray(points) || points.length < 4) return [];
  const keep = [];
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    const prev = points[(i - 1 + n) % n];
    const cur = points[i];
    const next = points[(i + 1) % n];
    const d1x = Math.sign(cur.x - prev.x);
    const d1y = Math.sign(cur.y - prev.y);
    const d2x = Math.sign(next.x - cur.x);
    const d2y = Math.sign(next.y - cur.y);
    if (d1x !== d2x || d1y !== d2y) keep.push(cur);
  }
  return keep;
}

function loopArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

/**
 * Ölçülen ayak izlerinden CAD planı: duvarlar, köşeler, halka, kılavuzlar.
 *
 * @param {Array} detections — `scanX/scanY/widthM/lengthM/type`
 * @param {{cellM?:number|null, types?:string[]|Set<string>|null,
 *   minLoopCells?:number}} [options]
 * @returns {{ok:boolean, note:string, resolutionSource:string, cellM:number|null,
 *   rects:Array, loops:Array, loop:Array, closed:boolean,
 *   walls:{horizontal:number, vertical:number},
 *   segments:Array<{orientation:"horizontal"|"vertical", x1:number,y1:number,
 *     x2:number,y2:number, lengthM:number}>,
 *   corners:Array<{x:number,y:number,horizontalM:number,verticalM:number}>,
 *   guides:Array<{orientation:"horizontal"|"vertical", at:number,
 *     x1:number,y1:number,x2:number,y2:number}>,
 *   widthM:number|null, lengthM:number|null}}
 */
export function planBuildingOutline(detections = [], {
  cellM = null,
  types = BUILDING_OUTLINE_TYPES,
  minLoopCells = MIN_LOOP_CELLS,
  // Yapı ayak izi kutuları (`structureFootprintRects`): verilirse tespit
  // kutuları KULLANILMAZ — iz şeridi bina biçimini temsil etmez.
  rects = null,
  source = null,
} = {}) {
  const given = Array.isArray(rects) ? rects.filter(Boolean) : [];
  const fromStructure = given.length > 0;
  const resolvedRects = fromStructure ? given : detectionRects(detections, { types });
  const empty = {
    ok: false,
    note: "çizim yok — ölçülen ayak izi (konum + iki kenar) yok",
    source: fromStructure ? (source || "bodies") : "detections",
    resolutionSource: "none",
    cellM: null,
    rects,
    loops: [],
    loop: [],
    closed: false,
    walls: { horizontal: 0, vertical: 0 },
    segments: [],
    corners: [],
    guides: [],
    widthM: null,
    lengthM: null,
  };
  if (resolvedRects.length === 0) return empty;
  const step = outlineCellStep(resolvedRects, cellM);
  if (!step.cellM) return { ...empty, note: "çizim yok — ızgara adımı okunamadı" };
  const grid = rasterizeRects(resolvedRects, step.cellM);
  if (!grid) {
    return {
      ...empty,
      resolutionSource: step.source,
      cellM: step.cellM,
      note: "çizim yok — ayak izi ızgara sınırını aştı",
    };
  }
  const rawLoops = traceLoops(boundaryEdges(grid))
    .map((lattice) => simplifyLoop(lattice));
  const minArea = Math.max(0, Number(minLoopCells) || 0) * step.cellM * step.cellM;
  const toMeters = (point) => ({
    x: round(grid.x0 + point.x * grid.cellM),
    y: round(grid.y0 + point.y * grid.cellM),
  });
  const loops = rawLoops
    .map((lattice) => lattice.map(toMeters))
    .filter((ring) => ring.length >= 4 && Math.abs(loopArea(ring)) > minArea)
    .sort((a, b) => Math.abs(loopArea(b)) - Math.abs(loopArea(a)));
  if (loops.length === 0) {
    return {
      ...empty,
      resolutionSource: step.source,
      cellM: step.cellM,
      note: "çizim yok — ayak izleri kapalı halka oluşturmadı",
    };
  }
  const loop = loops[0];
  const segments = [];
  const corners = [];
  let horizontal = 0;
  let vertical = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const lengthM = round(Math.hypot(b.x - a.x, b.y - a.y));
    const orientation = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? "horizontal" : "vertical";
    if (orientation === "horizontal") horizontal += 1;
    else vertical += 1;
    segments.push({ orientation, x1: a.x, y1: a.y, x2: b.x, y2: b.y, lengthM });
  }
  for (let i = 0; i < loop.length; i += 1) {
    const prev = loop[(i - 1 + loop.length) % loop.length];
    const cur = loop[i];
    const next = loop[(i + 1) % loop.length];
    corners.push({
      x: cur.x,
      y: cur.y,
      horizontalM: round(Math.abs(next.x - cur.x) >= Math.abs(next.y - cur.y)
        ? Math.hypot(next.x - cur.x, next.y - cur.y)
        : Math.hypot(cur.x - prev.x, cur.y - prev.y)),
      verticalM: round(Math.abs(next.x - cur.x) >= Math.abs(next.y - cur.y)
        ? Math.hypot(cur.x - prev.x, cur.y - prev.y)
        : Math.hypot(next.x - cur.x, next.y - cur.y)),
    });
  }
  const xs = [...new Set(corners.map((c) => c.x))].sort((a, b) => a - b);
  const ys = [...new Set(corners.map((c) => c.y))].sort((a, b) => a - b);
  const xsAll = loop.map((p) => p.x);
  const ysAll = loop.map((p) => p.y);
  const padM = Math.max(step.cellM, (Math.max(...xsAll) - Math.min(...xsAll)) * 0.12);
  const lowX = round(Math.min(...xsAll) - padM);
  const highX = round(Math.max(...xsAll) + padM);
  const lowY = round(Math.min(...ysAll) - padM);
  const highY = round(Math.max(...ysAll) + padM);
  const guides = [
    ...xs.map((x) => ({
      orientation: "vertical", at: x, x1: x, y1: lowY, x2: x, y2: highY,
    })),
    ...ys.map((y) => ({
      orientation: "horizontal", at: y, x1: lowX, y1: y, x2: highX, y2: y,
    })),
  ];
  const widthM = round(Math.max(...xsAll) - Math.min(...xsAll));
  const lengthM = round(Math.max(...ysAll) - Math.min(...ysAll));
  return {
    ok: true,
    note: BUILDING_OUTLINE_NOTE,
    resolutionSource: step.source,
    cellM: step.cellM,
    source: fromStructure ? (source || "bodies") : "detections",
    rects: resolvedRects,
    loops,
    loop,
    closed: loops.length > 0,
    walls: { horizontal, vertical },
    segments,
    corners,
    guides,
    widthM,
    lengthM,
  };
}

/**
 * Plan satırı — panel/kart cümle KURMAZ (tek metin kaynağı).
 * Çizim yoksa boş dize döner (satıra "0 köşe" yazılmaz).
 */
export function buildingOutlineText(outline = null) {
  if (!outline || outline.ok !== true) return "";
  const corners = outline.corners.length;
  const horizontal = outline.walls.horizontal;
  const vertical = outline.walls.vertical;
  const size = outline.widthM !== null && outline.lengthM !== null
    ? `${outline.widthM.toFixed(1).replace(".", ",")} × ${outline.lengthM.toFixed(1).replace(".", ",")} m`
    : "";
  const ring = outline.closed ? "kapalı halka" : "açık parça";
  const sourceLabel = OUTLINE_SOURCE_LABELS[outline.source] || "";
  return [
    sourceLabel ? `bina ayak izi planı (${sourceLabel}): ${corners} köşe` : `bina ayak izi planı: ${corners} köşe`,
    `${vertical} dikey + ${horizontal} yatay duvar`,
    ring,
    size,
  ].filter(Boolean).join(" · ");
}
