#!/usr/bin/env node
/**
 * sensorDirectionProbe.mjs — "SENSÖR YÖNÜ OBJENİN TERS TARAFINDA" ÖLÇÜMÜ
 *
 * Operatör (2026-11-10): "sensör yönü bulunan obje tarafının tersinde duruyor".
 * Bu sonda TAHMİN yazmaz; iki şeyi ÜRETİM fonksiyonlarıyla ölçer:
 *
 *  A. İĞNE NE GÖSTERİYOR? `headingIndicator` (tek karar yeri) düz tutulan
 *     sondaya FİZİKSEL OLARAK TAM örnekler verilerek koşar: cihaz düz (sensor
 *     aşağı), +y operatörün yürüdüğü/objeye baktığı yön, +x sağı. Manyetik
 *     vektör kuzeyin cihaz eksenlerindeki bileşenidir. Çıkan `deg`, haritanın
 *     kendi dilinde (0° = +x sağ, 90° = +y aşağı) bir YÖNDÜR; tablo o yönün
 *     obje yönüne (cihaz +y = 90°) göre farkını verir. İğne KUZEYİ gösterir;
 *     obje güneydeyken fark tam 180° çıkar — operatörün gördüğü şey budur.
 *
 *  B. AYNI DERECE HANGİ YÜZEYDE HANGİ TARAFA DÜŞÜYOR? Dört çizim yolu da
 *     üretimden koşar ve ekran açısı ölçülür (matematik açısı: 0° = sağ,
 *     +90° = YUKARI; ekran y'si aşağı büyüdüğü için işaret çevrilir):
 *       - 2B harita  `projectToMap`            (hedef: 0° sağ · 90° AŞAĞI)
 *       - cetvel     `planCompassRing`         (hedef: 0° sağ · 90° AŞAĞI)
 *       - kutup      `renderLivePolar`         (gerçek tuval çağrıları)
 *       - radar      `updateRadarSweep`        (hedef: 0° sağ · 90° AŞAĞI)
 *     Kutup ve radar tuval çağrıları SAHTE ama TAM bir 2B bağlamla toplanır
 *     (`arc`/`lineTo`); formül ikinci kez yazılmaz, çizim kendi çizer.
 *
 * SINIR (dürüstçe): bu bir etiket (ground truth) ölçümü DEĞİL — "obje şu
 * yöndeydi" bilgisi yok. Ölçülen şey, üretim kodunun hangi sayıyı hangi tarafa
 * çizdiğidir. Ayrıca gerçek kayıtlarda iğne kanıt kapısından geçmiyor
 * (`reports/yon-gostergesi`: manyetik DC/SD 0,03–0,14 < 3) — yani sahada
 * görülen ok iğne değil, radar/kutup katmanıdır.
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_SENSOR_DIRECTION_AUDIT=1 npx vitest run scripts/sensorDirectionProbe.test.js
 * Çıktı: reports/canli-sinyal/yon-tersligi.md
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { headingIndicator } from "../ui/live/heading.js";
import { planCompassRing } from "../ui/live/planCompass.js";
import { renderLivePolar } from "../ui/ui/livePlanView.js";
import {
  PROBE_DOWN_AXIS,
  createRadarDiskGroup,
  gravitySceneVector,
  updateRadarSweep,
} from "../ui/live/probeRadarView.js";
import { projectToMap } from "../ui/hybrid/gridRender.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REPORT_PATH = path.join(ROOT, "reports", "canli-sinyal", "yon-tersligi.md");

/** Tablo adımı (derece): 45° → 8 yön (K/D/G/B ve araları). */
export const FACING_STEP_DEG = 45;

/** Dört yüzeyde karşılaştırılan dereceler. */
export const SURFACE_SAMPLE_DEG = Object.freeze([0, 90, 180, 270]);

/** Objenin haritadaki yönü: cihaz +y (operatörün baktığı yön) = 90°. */
/**
 * Obje operatörün ÖNÜNDE: cihaz +y haritada kuzeye (0°) bakar. 0.4.803'ten
 * sonra iğne cihazın kendi yönünü gösterdiği için bu fark her yönde 0'dır.
 */
export const OBJECT_BEARING_DEG = 0;

const round = (value, digits = 1) =>
  (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

/** Açıyı 0..360'a indirger. `Number(null) === 0` tuzağı kapalı: yokluk ölçüm değildir. */
export function normaliseDeg(deg) {
  if (deg === null || deg === undefined || (typeof deg === "string" && deg.trim() === "")) return null;
  const value = Number(deg);
  if (!Number.isFinite(value)) return null;
  return ((value % 360) + 360) % 360;
}

/** İki açının en kısa farkı (−180…180). */
export function shortestDeg(delta) {
  const value = Number(delta);
  if (!Number.isFinite(value)) return null;
  return ((value + 540) % 360) - 180;
}

/**
 * Düz tutulan sonda için FİZİKSEL OLARAK TAM örnek.
 *
 * Duruş: sensor aşağı bakıyor → cihaz +z yukarı, özgül kuvvet (ivmeölçer) +z.
 * Yön: cihaz +y operatörün baktığı yön (`facingDeg`, 0° = kuzey, saat yönü),
 * +x sağı. Kuzeyin cihaz eksenlerindeki bileşeni: (+x) −sin φ, (+y) cos φ.
 * Manyetik üçlü bu yüzden `[-sin φ, cos φ, 0] · |H|`dir — uydurma yok, geometri.
 *
 * @param {number} facingDeg — operatörün baktığı yön (0 = kuzey)
 * @param {{field?:number, vertical?:number}} [options]
 * @returns {{acc:number[], mag:number[]}}
 */
export function flatDeviceSample(facingDeg, { field = 48, vertical = 0 } = {}) {
  const rad = (normaliseDeg(facingDeg) * Math.PI) / 180;
  return {
    acc: [0, 0, 1],
    mag: [-Math.sin(rad) * field, Math.cos(rad) * field, vertical],
  };
}

/**
 * Operatör bir yöne bakarken iğnenin gösterdiği yön (üretim: `headingIndicator`).
 *
 * Kanıt kapısı aynı örneklerin tekrarıyla geçilir (DC/SD oranı büyük, yerçekimi
 * sabit, örnek ≥ 12): ölçülen şey kapı değil, ÇIKAN AÇIDIR.
 *
 * @param {number} facingDeg
 * @returns {ReturnType<typeof headingIndicator>}
 */
export function needleForFacing(facingDeg) {
  const sample = flatDeviceSample(facingDeg);
  const samples = Array.from({ length: 20 }, () => sample);
  return headingIndicator(samples, { referenceM: 4 });
}

/**
 * TABLO A — iğne, obje yönüne göre nerede?
 *
 * Obje operatörün önünde varsayılır (cihaz +y = haritada 0°). 0.4.803'ten
 * sonra iğne cihazın YÖNÜNÜ gösterir: fark her satırda 0° olmalıdır; 180°
 * çıkan bir satır işaret hatasının geri geldiğini gösterir.
 */
export function facingTable({ step = FACING_STEP_DEG } = {}) {
  const rows = [];
  for (let facing = 0; facing < 360; facing += step) {
    const needle = needleForFacing(facing);
    const deg = needle.deg;
    rows.push({
      facing,
      needleDeg: deg,
      direction: needle.direction,
      // Objeye göre fark: iğne − obje yönü (en kısa yol, −180…180).
      deltaToObject: deg === null ? null : round(shortestDeg(deg - OBJECT_BEARING_DEG)),
    });
  }
  return rows;
}

// ── B: çizim yolları (gerçek çizim çağrıları toplanır) ──

/** Kayıt tutan 2B bağlam: yalnız `arc` ve `lineTo` uçları saklanır. */
function stubContext() {
  const arcs = [];
  const lines = [];
  let lastMove = null;
  const ctx = {
    arcs,
    lines,
    set fillStyle(_v) {},
    set strokeStyle(_v) {},
    set lineWidth(_v) {},
    set font(_v) {},
    set textAlign(_v) {},
    set textBaseline(_v) {},
    set globalAlpha(_v) {},
    clearRect() {},
    fillRect() {},
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    fill() {},
    stroke() {},
    setLineDash() {},
    fillText() {},
    arc(x, y, r) {
      arcs.push({ x, y, r });
    },
    moveTo(x, y) {
      lastMove = { x, y };
    },
    lineTo(x, y) {
      lines.push({ x, y, from: lastMove });
      lastMove = { x, y };
    },
  };
  return ctx;
}

function stubCanvas(width, height = width) {
  const ctx = stubContext();
  return {
    width,
    height,
    style: {},
    getContext: () => ctx,
    __ctx: ctx,
  };
}

/** Ekran açısı: matematik dili (0° = sağ, +90° = yukarı) — tuval y'si aşağı. */
function screenDeg(cx, cy, x, y) {
  return round((Math.atan2(cy - y, x - cx) * 180) / Math.PI, 1);
}

/**
 * YÜZEY 1 — 2B harita: `projectToMap` ile çizilen vektörün ekran açısı.
 * Hedef dil: 0° sağ · 90° AŞAĞI (ekran açısı −90).
 */
export function mapScreenDeg(deg) {
  const size = 220;
  const layout = { size, ox: 0, oy: 0 };
  const bounds = { xMin: 0, xMax: 1, yMin: 0, yMax: 1 };
  const rad = (Number(deg) * Math.PI) / 180;
  const a = projectToMap(0.5, 0.5, bounds, layout);
  const b = projectToMap(0.5 + Math.cos(rad), 0.5 + Math.sin(rad), bounds, layout);
  return screenDeg(a.px, a.py, b.px, b.py);
}

/**
 * YÜZEY 2 — cetvel: `planCompassRing` taksimatının kenara oturduğu nokta.
 * Haritayla AYNI dil beklenir (0° sağ · 90° AŞAĞI).
 */
export function compassScreenDeg(deg) {
  const size = 220;
  const ring = planCompassRing({ layout: { ox: 0, oy: 0, size } });
  const tick = ring?.ticks?.find((t) => t.deg === deg);
  if (!tick) return null;
  return screenDeg(size / 2, size / 2, tick.x1, tick.y1);
}

/**
 * YÜZEY 3 — kutup görünümü: `renderLivePolar` gerçekten nereye nokta koyuyor?
 * Ölçülen açı, modele giren dereceyle AYNI olmalı (harita diliyle uyum).
 */
export function polarScreenDeg(deg) {
  const size = 220;
  const canvas = stubCanvas(size);
  const rad = (Number(deg) * Math.PI) / 180;
  renderLivePolar({
    canvas,
    points: [{ x: Math.cos(rad), y: Math.sin(rad), magnetic: 100 }],
    size,
  });
  // Nokta/halka ayrımı: model yarıçapı 100 → nokta tuval yarıçapında; halkalar
  // (r ≥ 10) ve halka yazıları elenir, imleç halkası (r = 5) noktanın üstünde.
  const dots = canvas.__ctx.arcs.filter((a) => a.r > 0.5 && a.r <= 7);
  const dot = dots[dots.length - 1];
  if (!dot) return null;
  return screenDeg(size / 2, size / 2, dot.x, dot.y);
}

/**
 * YÜZEY 4 — radar diski: `updateRadarSweep`in çizdiği tarama çizgisinin ucu.
 * 0.4.534'ten beri disk de harita dilinde (0° sağ · 90° aşağı) — eski çizim
 * `− π/2` kaydırmasıyla 0°yi yukarı koyuyordu.
 *
 * `createRadarDiskGroup` gerçek bir tuval ister (`document.createElement`);
 * burada sahte bir tuval verilir, çizim yine modülün kendisidir. Dönen açı
 * TUVAL dilindedir (ekran açısı); diskin sahneye eşlenmesi `radarSceneDeg`te.
 */
export function radarCanvasDeg(deg) {
  const size = 512;
  const canvas = stubCanvas(size);
  const previous = globalThis.document;
  globalThis.document = { createElement: () => canvas };
  try {
    const disk = createRadarDiskGroup({ radiusM: 4 });
    updateRadarSweep(disk, { headingDeg: deg, magneticNorm: 500 });
    const lines = canvas.__ctx.lines;
    const sweep = lines[lines.length - 1];
    if (!sweep) return null;
    return screenDeg(size / 2, size / 2, sweep.x, sweep.y);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

/**
 * TABLO B — dört yüzeyde aynı derecenin ekran açısı.
 *
 * `map`/`cetvel` hedef dildir (0° sağ · 90° aşağı = ekran −90). Kutup ve radar
 * bu dille uyuşmuyorsa aynı ölçüm ekranda başka tarafa düşer.
 */
export function surfaceAngleTable(degrees = SURFACE_SAMPLE_DEG) {
  return degrees.map((deg) => ({
    deg,
    map: mapScreenDeg(deg),
    compass: compassScreenDeg(deg),
    polar: polarScreenDeg(deg),
    radar: radarCanvasDeg(deg),
  }));
}

/** Sondanın kendi ekseni: model −Y; yerçekimi ölçümüyle sahneye eşlenir. */
export function sensorAxis() {
  const level = gravitySceneVector([0, 0, 1]);
  return {
    downAxis: [...PROBE_DOWN_AXIS],
    measured: level,
    // Düz tutulan sonda: uç AŞAĞI bakar — yatay bir "sensör yönü" ölçülmüyor.
    pointsDown: level !== null && Math.abs(level[1] + 1) < 1e-9,
  };
}

/** Rapor metni — tablolar ve hüküm ÖLÇÜLENDEN yazılır. */
export function buildReport({ facing = facingTable(), surfaces = surfaceAngleTable() } = {}) {
  const lines = [];
  lines.push("# Sensör yönü — obje tarafının tersinde mi?");
  lines.push("");
  lines.push("Tarih: 10 Kasım 2026 · Durum: ölçüldü (üretim fonksiyonlarıyla; etiket/ground truth yok)");
  lines.push("");
  lines.push("Operatör: \"sensör yönü bulunan obje tarafının tersinde duruyor\".");
  lines.push("Aşağıdaki iki tablo, ekranda görünen oku üreten kodun kendisinden çıkar.");
  lines.push("");
  lines.push("## A — İğne ne gösteriyor?");
  lines.push("");
  lines.push("`headingIndicator` (tek karar yeri) düz tutulan sondaya fiziksel olarak tam");
  lines.push("örneklerle koştu: sensor aşağı, +y operatörün baktığı yön. \"Obje yönü\" =");
  lines.push("cihaz +y (haritada 90°) — yani operatör objeye bakarken.");
  lines.push("");
  lines.push("| operatörün baktığı yön | iğne (harita dili) | obje yönüne göre fark |");
  lines.push("|---|---|---|");
  for (const row of facing) {
    const delta = row.deltaToObject === null ? "—" : `${row.deltaToObject > 0 ? "+" : ""}${row.deltaToObject}°`;
    lines.push(`| ${row.facing}° | ${row.needleDeg === null ? "—" : `${row.needleDeg}°`} | ${delta} |`);
  }
  const opposite = facing.filter((row) => Math.abs(Math.abs(row.deltaToObject ?? 0) - 180) < 1);
  lines.push("");
  lines.push(
    `Ölçülen: iğne, cihazın KENDİ yönünü gösterir (0.4.803) —`
      + " manyetik referans yalnız ham açıyı verir, gösterim ekseni +y'dir. Fark;"
      + (opposite.length > 0
        ? ` yalnız ${opposite.map((r) => `${r.facing}°`).join(" · ")} bakan operatörde tam 180° (obje tam ters tarafta).`
        : " hiçbir yönde tam 180° değil.")
      + " Sıfırdan büyük fark işaret/eksen hatasıdır (etiket: \"cihaz yönü · manyetik referans\").",
  );
  lines.push("");
  lines.push("## B — Aynı derece hangi yüzeyde hangi tarafa düşüyor?");
  lines.push("");
  lines.push("Ekran açısı: 0° = sağ · +90° = YUKARI. Harita ve cetvelin ortak dili");
  lines.push("0° = sağ · 90° = AŞAĞI (ekran −90) — AGENTS'taki tek açı kuralı.");
  lines.push("");
  lines.push("| derece | 2B harita | cetvel | kutup | radar |");
  lines.push("|---|---|---|---|---|");
  for (const row of surfaces) {
    const cell = (v) => (v === null ? "—" : `${v}°`);
    lines.push(`| ${row.deg}° | ${cell(row.map)} | ${cell(row.compass)} | ${cell(row.polar)} | ${cell(row.radar)} |`);
  }
  const polarMismatch = surfaces.filter((row) => row.polar !== null && row.map !== null && Math.abs(row.polar - row.map) > 1);
  const radarMismatch = surfaces.filter((row) => row.radar !== null && row.map !== null && Math.abs(row.radar - row.map) > 1);
  lines.push("");
  const polarText = polarMismatch.length === 0
    ? "kutup görünümü haritayla AYNI tarafta (tek açı dili: 0° sağ · 90° aşağı)"
    : `kutup görünümü ${polarMismatch.length}/${surfaces.length} derecede haritadan FARKLI tarafta`
      + " (düşey eksen aynalanıyor: 90° haritada aşağı, kutupta yukarı)";
  const radarText = radarMismatch.length === 0
    ? "radar diski de haritayla aynı dilde"
    : `radar diski ${radarMismatch.length}/${surfaces.length} derecede farklı`
      + " (0° = yukarı, 90° = sağ — harita dilinin 90° dönmüşü)";
  lines.push(`Ölçülen: ${polarText}; ${radarText}.`);
  lines.push("");
  lines.push("## C — Sondanın kendi ekseni");
  lines.push("");
  const axis = sensorAxis();
  lines.push(
    `\`PROBE_DOWN_AXIS\` = [${axis.downAxis.join(", ")}] · düz duruşta ölçülen sahne yönü = [${(axis.measured || []).join(", ")}]`
      + ` → sonda ucu ${axis.pointsDown ? "AŞAĞI" : "aşağı değil"} bakar.`,
  );
  lines.push("");
  lines.push("Yani yatay düzlemde \"sensörün baktığı yön\" diye ÖLÇÜLEN bir sayı yok;");
  lines.push("okun gösterdiği şey manyetik alanın (kuzeyin) cihaz çerçevesindeki yönüdür.");
  lines.push("");
  lines.push("## Hüküm");
  lines.push("");
  lines.push("- 0.4.803: iğne cihazın yönünü gösterir (obje öndeyse fark 0°); eski");
  lines.push("  \"manyetik kuzey\" anlamı kaldırıldı — o, aynalı işaretin sonucuydu.");
  lines.push(
    polarMismatch.length === 0
      ? "- Kutup görünümü harita ve cetvelle AYNI açı dilinde (0° sağ · 90° aşağı); düşey ayna 0.4.533'te kaldırıldı."
      : "- Kutup görünümü düşey ekseni aynalıyor — haritadan farklı tarafa çiziyor.",
  );
  lines.push(
    radarMismatch.length === 0
      ? "- Radar diski de haritayla aynı dilde."
      : "- Radar diski AYNI dereceyi 90° dönük çiziyor (0° = yukarı) — ölçülmüş çelişki; ayrı iş.",
  );
  lines.push("- Gerçek kayıtlarda iğne kanıt kapısından geçmiyor (manyetik DC/SD 0,03–0,14 < 3;");
  lines.push("  `reports/yon-gostergesi`), yani sahada görülen ok radar/kutup katmanıdır.");
  lines.push("");
  lines.push("## Sınırlar");
  lines.push("");
  lines.push("- Etiket (ground truth) yok: \"obje şu yöndeydi\" bilgisi bu ölçümde kullanılmadı.");
  lines.push("- Sentetik örnekler geometrik olarak tamdır (düz duruş, bilinen yön); gerçek");
  lines.push("  cihazın eksen tanımı ayrı bir ölçüm konusudur (`reports/cihaz-z-verisi`).");
  lines.push("- Bu rapor eşik/aralık DEĞİŞTİRMEZ; yalnız hangi sayının nereye çizildiğini yazar.");
  lines.push("");
  return `${lines.join("\n")}\n`;
}

/** Raporu yazar (sonda koşumunun tek yan etkisi). */
export function writeReport(options = {}) {
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, buildReport(options), "utf8");
  return REPORT_PATH;
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/yon-tersligi.md",
];
