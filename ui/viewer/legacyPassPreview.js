/**
 * legacyPassPreview.js — ölçüm dosyası analiz edilmeden ÖNCE gösterilen küçük
 * 2D geçiş önizlemesinin TEK karar yeri (saf, DOM'suz, testli).
 *
 * Neden: `legacyScanPasses.detectScanPasses` nokta sırasından serpantin
 * hatlarını çıkarıyor ama operatör bunu ancak analiz bittikten sonra 3B'de
 * görüyordu. Yanlış bölünme (ör. eğrisel taramanın hat sanılması) veriyi
 * motora sokmadan yakalanmalı. Burada noktalar ölçüldükleri SIRAYLA, geçiş
 * başına bir çizgi olarak yerleştirilir; karar/aralık ÜRETİLMEZ — geçiş
 * listesi `detectScanPasses`ten geldiği gibi çizilir, yoksa tek hat olarak
 * çizilir ve sebep yazılır (uydurma bölme yok).
 *
 * Çizim koordinatı: metraj çerçevesindeki gibi x sağa, y YUKARI (ekranda
 * ters çevrilir) — operatörün sahadaki tarama yönüyle aynı okunur.
 *
 * Matris: satır×sütun geçişlerden türetilir (`deriveScanMatrix`, tek kural) ve
 * satır olarak gösterilir — önizleme onaylandığında panel aynı değeri girdilere
 * yazar. Türetilemeyen taramada satır YAZILMAZ (uydurma matris yok).
 */

import { PASS_MIN_SEGMENT_POINTS, deriveScanMatrix, passShapeText } from "./legacyScanPasses.js";

/** Geçiş renkleri: sırayla, koyu zeminde ayırt edilebilir tonlar. */
export const PASS_PREVIEW_COLORS = Object.freeze([
  "#4bd0ff",
  "#ffd166",
  "#8bf58b",
  "#ff8fd0",
  "#b9a2ff",
  "#ff9f68",
]);

/** Önizleme tuvali (SVG viewBox birimi = px). Liste panelinde dar kolona sığar. */
export const PASS_PREVIEW_SIZE = Object.freeze({ width: 268, height: 148 });

/** Kenar payı: ilk/son nokta çerçeve çizgisine yapışmaz. */
export const PASS_PREVIEW_PADDING = 10;

/**
 * Güvenilmez taramada tek hattın rengi: geçiş renkleriyle karışmaz, "bu bir
 * geçiş değil, ham nokta sırası" okunur.
 */
export const PASS_PREVIEW_UNRELIABLE_COLOR = "#ffb4a2";

function round1(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const rounded = Math.round(n * 10) / 10;
  // "-0" yazılmasın (SVG'de zararsız ama metinde çirkin).
  return Object.is(rounded, -0) ? 0 : rounded;
}

function isFinitePoint(point) {
  return Number.isFinite(Number(point?.x)) && Number.isFinite(Number(point?.y));
}

function clampSegments(segments, count) {
  const out = [];
  for (const range of Array.isArray(segments) ? segments : []) {
    if (!Array.isArray(range) || range.length < 2) continue;
    const from = Math.max(0, Math.trunc(Number(range[0])));
    const to = Math.min(count, Math.trunc(Number(range[1])));
    if (!Number.isFinite(from) || !Number.isFinite(to) || to - from <= 0) continue;
    out.push([from, to]);
  }
  return out;
}

/**
 * Noktalar + çıkarılan geçişler → önizleme modeli.
 *
 * @param {Object} [input]
 * @param {Array<{x:number,y:number}>} [input.points] — ölçüm SIRASINDA, metre
 * @param {{segments?:number[][], counts?:number[], axis?:string,
 *          reliable?:boolean, reason?:string}} [input.passes] — `detectScanPasses` çıktısı
 * @param {{rows?:number, cols?:number, cells?:number, reliable?:boolean}} [input.matrix]
 *   — `deriveScanMatrix` çıktısı; verilmezse geçişlerden türetilir
 * @param {{width?:number, height?:number}} [input.size]
 * @param {boolean} [input.edited] — aralıklar operatör tarafından düzeltildi mi
 * @returns {{width:number, height:number, pointCount:number, passCount:number,
 *            passes:Array<{index:number, count:number, color:string,
 *                          polyline:string, start:{x:number,y:number},
 *                          end:{x:number,y:number}}>,
 *            points:Array<{x:number,y:number}>,
 *            segments:number[][],
 *            boundaries:Array<{ordinal:number, index:number, x:number, y:number}>,
 *            editable:boolean, edited:boolean,
 *            matrix:Object, reliable:boolean, detail:string, extentText:string,
 *            shape:string, warning:{title:string, lines:string[]}|null,
 *            empty:boolean}}
 *   `points`/`boundaries` ekran koordinatıdır: panel sınır sürüklemesinde
 *   en yakın noktayı `legacyPassEdit.nearestPointIndex` ile bulur — kural
 *   burada, panelde ikinci bir eşleme yok.
 *   `warning` güvenilmez sonuçta ÖLÇÜLEN nedeni taşır (geçiş çıkarımı ya da
 *   matris) — panel yalnız basar, gerekçe metni burada kurulur.
 */
export function buildPassPreview({
  points = [],
  passes = {},
  matrix = null,
  size = PASS_PREVIEW_SIZE,
  edited = false,
} = {}) {
  const width = Math.max(60, Number(size?.width) || PASS_PREVIEW_SIZE.width);
  const height = Math.max(60, Number(size?.height) || PASS_PREVIEW_SIZE.height);
  const pad = PASS_PREVIEW_PADDING;
  const pt = (Array.isArray(points) ? points : []).filter(isFinitePoint);

  if (!pt.length) {
    return {
      width,
      height,
      pointCount: 0,
      passCount: 0,
      passes: [],
      matrix: { rows: 0, cols: 0, cells: 0 },
      reliable: false,
      shape: "",
      points: [],
      segments: [],
      boundaries: [],
      editable: false,
      edited: false,
      detail: "önizleme için nokta yok",
      extentText: "",
      warning: { title: "Önizleme kurulamadı", lines: ["nokta bulunamadı"] },
      empty: true,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of pt) {
    const x = Number(point.x);
    const y = Number(point.y);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;

  // En-boy oranı korunur: kare bir tarama kare görünür, çizim esnetilmez.
  const usableW = Math.max(1, width - pad * 2);
  const usableH = Math.max(1, height - pad * 2);
  const scales = [];
  if (spanX > 0) scales.push(usableW / spanX);
  if (spanY > 0) scales.push(usableH / spanY);
  const scale = scales.length ? Math.min(...scales) : 0;
  const offsetX = pad + (usableW - spanX * scale) / 2;
  const offsetY = pad + (usableH - spanY * scale) / 2;
  const toX = (x) => offsetX + (Number(x) - minX) * scale;
  const toY = (y) => offsetY + (maxY - Number(y)) * scale;

  const reliable = Boolean(passes?.reliable);
  const segments = reliable ? clampSegments(passes?.segments, pt.length) : [];
  // Güvenilir aralık yoksa noktalar KENDİ sırasında tek hat olarak çizilir.
  const ranges = segments.length ? segments : [[0, pt.length]];
  // Ekran koordinatları: sınır sürüklemesi bu noktalara yapışır.
  const screenPoints = pt.map((point) => ({ x: round1(toX(point.x)), y: round1(toY(point.y)) }));
  const boundaries = ranges.slice(1).map(([from], i) => ({
    ordinal: i + 1,
    index: from,
    x: screenPoints[from].x,
    y: screenPoints[from].y,
  }));

  const passesOut = ranges.map(([from, to], index) => {
    const slice = pt.slice(from, to);
    const polyline = slice
      .map((point) => `${round1(toX(point.x))},${round1(toY(point.y))}`)
      .join(" ");
    return {
      index: index + 1,
      count: slice.length,
      color: reliable
        ? PASS_PREVIEW_COLORS[index % PASS_PREVIEW_COLORS.length]
        : PASS_PREVIEW_UNRELIABLE_COLOR,
      polyline,
      start: { x: round1(toX(pt[from].x)), y: round1(toY(pt[from].y)) },
      end: { x: round1(toX(pt[to - 1].x)), y: round1(toY(pt[to - 1].y)) },
    };
  });

  const counts = passesOut.map((entry) => entry.count);
  const shapeText = reliable ? passShapeText(passes) : "";
  const derivedMatrix = matrix && typeof matrix === "object"
    ? matrix
    : deriveScanMatrix(passes);
  // Boş hücre (dikdörtgen olmayan taramanın eksik adımı) SAYILARAK yazılır;
  // matris kurulduğu için uyarı üretilmez, numara o hücrede boş kalır.
  const emptyCells = Math.max(0, Number(derivedMatrix?.emptyCells) || 0);
  const matrixText = derivedMatrix?.reliable
    ? `${Number(derivedMatrix.rows)}×${Number(derivedMatrix.cols)} matris`
      + (emptyCells > 0 ? ` · ${emptyCells} boş hücre` : "")
    : "";
  const manualText = edited ? " · elle düzeltildi" : "";
  const detail = reliable
    ? `${counts.length} geçiş · ${counts.join("/")} nokta${shapeText ? ` · ${shapeText}` : ""}`
      + `${matrixText ? ` · ${matrixText}` : ""}${manualText}`
    : `geçiş çıkarılamadı — ${String(passes?.reason || "sebep okunamadı")}`
      + " · noktalar tek hat olarak gösterildi";

  // Güvenilmezliğin NEDENİ ölçülen satırlarla: geçiş çıkarımı düştüyse
  // `detectScanPasses` tanıları, yalnız matris düştüyse matris gerekçesi.
  let warning = null;
  if (!reliable) {
    const lines = (Array.isArray(passes?.diagnostics) ? passes.diagnostics : [])
      .map((line) => String(line))
      .filter(Boolean);
    warning = {
      title: "Geçişler çıkarılamadı — bölme yapılmadı",
      lines: lines.length ? lines : [String(passes?.reason || "sebep okunamadı")],
    };
  } else if (!derivedMatrix?.reliable) {
    warning = {
      title: "Matris türetilemedi — 2D hücre numarası kurulmaz",
      lines: [
        String(derivedMatrix?.reason || "sebep okunamadı"),
        "geçişler adım listesi olarak kullanılır; hücre numarası için matrisi elle gir",
      ],
    };
  }

  return {
    width,
    height,
    pointCount: pt.length,
    passCount: passesOut.length,
    passes: passesOut,
    matrix: {
      rows: Number(derivedMatrix?.rows) || 0,
      cols: Number(derivedMatrix?.cols) || 0,
      cells: Number(derivedMatrix?.cells) || 0,
      filledCells: Number(derivedMatrix?.filledCells) || 0,
      emptyCells,
      reliable: Boolean(derivedMatrix?.reliable),
    },
    reliable: reliable && segments.length > 0,
    detail,
    extentText: `${round1(spanX)} × ${round1(spanY)} m`,
    shape: String(passes?.shape || ""),
    points: screenPoints,
    segments: ranges.map(([from, to]) => [from, to]),
    boundaries,
    editable: pt.length >= PASS_MIN_SEGMENT_POINTS,
    edited: Boolean(edited),
    warning,
    empty: false,
  };
}

/**
 * Model → SVG iç markup. Panel yalnız basar (çizim kuralı burada).
 * Sayısal değerler modelden gelir; serbest metin yazılmaz (kaçış gerekmez).
 */
export function passPreviewMarkup(model = {}) {
  const parts = [];
  const passCount = Number(model?.passCount) || 0;
  const labelled = passCount > 1;
  for (const pass of Array.isArray(model?.passes) ? model.passes : []) {
    if (!pass?.polyline) continue;
    parts.push(
      `<polyline data-pass="${pass.index}" fill="none" stroke="${pass.color}"`
      + ` stroke-width="${labelled ? 1.6 : 1.3}" stroke-linejoin="round"`
      + ` stroke-linecap="round"${labelled ? "" : ' stroke-dasharray="3 2"'}`
      + ` points="${pass.polyline}" />`
    );
    // Geçiş BAŞLANGICI numaralı halka: hangi hattın kaçıncı geçiş olduğu
    // paneli okumadan görünür (serpantin dönüşü burada başlar). Tek hatta
    // (bölme yok) halka/numara ÜRETİLMEZ: "1" yazmak onu geçiş gibi gösterirdi.
    if (!labelled) continue;
    parts.push(
      `<circle data-pass-start="${pass.index}" cx="${pass.start.x}" cy="${pass.start.y}"`
      + ` r="4.2" fill="#08121c" stroke="${pass.color}" stroke-width="1.2" />`
    );
    parts.push(
      `<text data-pass-label="${pass.index}" x="${pass.start.x}" y="${pass.start.y + 2.2}"`
      + ` text-anchor="middle" font-size="5.4" fill="${pass.color}">${pass.index}</text>`
    );
  }
  // Sınır TUTAMAKLARI: ölçüm sırasındaki bir noktaya yapışır; operatör
  // sürükleyerek sınırı taşır (kural `legacyPassEdit.movePassBoundary`).
  for (const boundary of Array.isArray(model?.boundaries) ? model.boundaries : []) {
    const owner = Array.isArray(model?.passes) ? model.passes[boundary.ordinal - 1] : null;
    const color = owner?.color || PASS_PREVIEW_UNRELIABLE_COLOR;
    parts.push(
      `<circle class="legacy-pass-handle" data-boundary="${boundary.ordinal}"`
      + ` data-point-index="${boundary.index}" cx="${boundary.x}" cy="${boundary.y}"`
      + ` r="5.2" fill="#08121c" stroke="${color}" stroke-width="1.4" />`
    );
    parts.push(
      `<circle class="legacy-pass-handle-dot" data-boundary-dot="${boundary.ordinal}"`
      + ` cx="${boundary.x}" cy="${boundary.y}" r="1.6" fill="${color}" />`
    );
  }
  return parts.join("");
}

/**
 * Düzenleme denetimleri (SVG'nin altında): hat başına ✂ böl, sınır başına ⇄
 * birleştir, ↺ otomatik. Model `editable` değilse markup ÜRETİLMEZ; hiçbir
 * düğme ikinci bir bölme/birleştirme kuralı taşımaz — panel yalnız olayı iletir.
 *
 * @param {Object} model — `buildPassPreview` çıktısı
 * @returns {string}
 */
export function passEditMarkup(model = {}) {
  if (!model?.editable || !Array.isArray(model.passes) || !model.passes.length) return "";
  const parts = [];
  for (let i = 0; i < model.passes.length; i += 1) {
    const pass = model.passes[i];
    const splittable = Number(pass.count) >= PASS_MIN_SEGMENT_POINTS * 2;
    parts.push(
      `<button type="button" class="legacy-pass-chip" data-pass-split="${i}"`
      + `${splittable ? "" : " disabled"}`
      + ` title="${pass.index}. hattı ortadan ikiye böl">${pass.index} · ${pass.count} ✂</button>`
    );
    if (i < model.passes.length - 1) {
      parts.push(
        `<button type="button" class="legacy-pass-merge" data-pass-merge="${i + 1}"`
        + ` title="${pass.index} ile ${pass.index + 1}. hattı birleştir">⇄</button>`
      );
    }
  }
  parts.push(
    `<button type="button" class="legacy-pass-reset" data-pass-reset="1"`
    + `${model.edited ? "" : " disabled"}`
    + ` title="Otomatik çıkarılan aralıklara dön">↺ Otomatik</button>`
  );
  return parts.join("");
}
