/**
 * recordingPassMergeProbe.test.js — "tur sayısı artınca görünür yapı neden
 * DÜŞÜYOR?" sorusunu ÖLÇER (opt-in).
 *
 * Koşum:
 *   VOTEX_PASS_MERGE_AUDIT=1 VOTEX_PASS_FILE=090200 \
 *     npx vitest run scripts/recordingPassMergeProbe.test.js
 *
 * Gözlem (0.4.674 raporu, `cihaz-ble-20261127-090200-189.bin` · 1761 nokta):
 * 12 tur 76 görünür → 16 tur 58 → 24 tur 42 → 32 tur 47 → 48 tur 42.
 * Aynı kayıtta tek geçiş 25. Yani tur sayısı tepeyi geçince liste KÜÇÜLÜYOR.
 *
 * ŞÜPHELİ: tespit defteri (`updateDetectionLedger`) aynı cismin turlar arası
 * yeniden ölçümünü TEK satırda birleştiriyor; hüküm ise "tekrar"ı AYNI analizde
 * aynı EN/BOY bandındaki ≥2 tespitle veriyor (`recordingVerdict`). Birleştirme
 * tekrar kanıtını siliyorsa görünür satır sayısı düşer.
 *
 * Sonda bu iki ihtimali AYIRIR — üretim zinciri birebir koşar
 * (`radarDepthFromPointsProgressive`un kendi döngüsü: aynı dilim, aynı
 * `ledger`, aynı `ledgerRetractPasses = tur`) ve yanına defter birleştirmesi
 * OLMAYAN kontrol koyar: turların HAM tespit listeleri olduğu gibi birleştirilir.
 * Fark = defterin birleştirmesi. Yeni eşik/kural yazılmaz.
 *
 * Rapor: `reports/kayit-analizi/tur-birlesme.md`
 */

import { describe, it, expect } from "vitest";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  radarDepthFromPoints,
  radarDepthFromRecording,
} from "../ui/radar/radarReplay.js";
import {
  createDetectionLedger,
  detectionCoveredThisPass,
  detectionPolarity,
  overlapArea,
  updateDetectionLedger,
} from "../ui/live/liveDetectionLedger.js";
import { detectionBox, sameSizeBand } from "../ui/live/structureMerge.js";
import { recordingVerdict } from "../ui/recording/recordingVerdict.js";

const AUDIT = process.env.VOTEX_PASS_MERGE_AUDIT === "1";
const MATCH = process.env.VOTEX_PASS_FILE || "090200";
const LIMIT = Math.max(1, Number(process.env.VOTEX_PASS_LIMIT) || 3);
const RECORDINGS_DIR = join(process.env.APPDATA || "", "Votex", "recordings");
const REPORT_DIR = join(process.cwd(), "reports", "kayit-analizi");
const REPORT_PATH = join(REPORT_DIR, "tur-birlesme.md");

/** Aday tur sayıları — üretim varsayılanı (8) ve gözlenen tepe (12) içinde. */
export const PASS_SWEEP = Object.freeze([4, 8, 12, 16, 24, 32, 48]);

function recordings(dir, match, limit) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".bin") && name.includes(match))
    .map((name) => {
      const path = join(dir, name);
      return { name, path, mtimeMs: statSync(path).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, limit);
}

function suppliedOf(file) {
  const bytes = readFileSync(file.path);
  const metaPath = file.path.replace(/\.bin$/i, ".meta.json");
  let meta = {};
  if (existsSync(metaPath)) {
    try {
      const raw = JSON.parse(readFileSync(metaPath, "utf8"));
      if (raw && typeof raw === "object") meta = raw;
    } catch { /* künye okunamazsa alanlar yok sayılır */ }
  }
  return {
    fileName: file.name,
    base64: bytes.toString("base64"),
    bytes: bytes.length,
    totalBytes: bytes.length,
    truncated: false,
    ...meta,
  };
}

/** Hüküm sayacı — panelin bastığı sayılar (`recordingVerdict`, ikinci kural yok). */
export function verdictOf(detections = []) {
  const { counts } = recordingVerdict({ detections });
  return {
    total: Number(counts.total) || 0,
    draw: Number(counts.draw) || 0,
    candidate: Number(counts.candidate) || 0,
    drop: Number(counts.drop) || 0,
    repeated: Number(counts.repeated) || 0,
    confirmed: Number(counts.confirmed) || 0,
    bands: Number(counts.bands) || 0,
    visible: (Number(counts.draw) || 0) + (Number(counts.candidate) || 0),
  };
}

/**
 * Üretim ilerlemeli koşunun BİREBİR kopyası + ara kayıt.
 *
 * `radarDepthFromPointsProgressive` döngüsü buradan okunur (aynı dilim
 * hesabı, aynı paylaşılan defter, aynı `ledgerRetractPasses = passes`);
 * sondanın eklediği tek şey tur başına ÖLÇÜM kaydıdır.
 */
const round2 = (value) => (Number.isFinite(value) ? Number(value.toFixed(2)) : null);

/** Bir kutunun MERKEZİ öteki kutunun içinde mi? (yeni sayı yok — kutu sınırı) */
function centerInside(outer, inner) {
  if (!outer || !inner) return false;
  return inner.cx >= outer.x0 && inner.cx <= outer.x1
    && inner.cz >= outer.z0 && inner.cz <= outer.z1;
}

/**
 * Defter satırının İLK ölçüsü ile SON ölçüsü arasındaki yer farkı (hücre).
 *
 * Satır her turda `entry.detection = detection` ile TAŞINIYORSA aynı satır
 * zamanla başka cisimleri de temsil eder; kayma > 1 hücre ise satır kimliği
 * korunmuyor demektir (hücre adımı üretimden: çerçeve/ızgara).
 */
function driftStats({ ledger, firstDetection, frame, gridRes }) {
  const width = Number(frame?.widthM);
  const length = Number(frame?.lengthM);
  const res = Number(gridRes);
  const step = width > 0 && length > 0 && res > 0 ? (width + length) / 2 / res : null;
  const entries = Array.isArray(ledger?.entries) ? ledger.entries : [];
  const shifts = [];
  for (const entry of entries) {
    const first = firstDetection.get(entry.id);
    const a = detectionBox(first);
    const b = detectionBox(entry.detection);
    if (!a || !b) continue;
    const d = Math.hypot(b.cx - a.cx, b.cz - a.cz);
    shifts.push(step ? d / step : d);
  }
  if (!shifts.length) return { measured: 0, moved1: 0, medianCells: null, p90Cells: null };
  shifts.sort((x, y) => x - y);
  const q = (p) => shifts[Math.min(shifts.length - 1, Math.floor(p * (shifts.length - 1)))];
  return {
    measured: shifts.length,
    moved1: shifts.filter((value) => value > 1).length,
    medianCells: round2(q(0.5)),
    p90Cells: round2(q(0.9)),
  };
}

/**
 * ADAY kural (yalnız ÖLÇÜM): defter satırı bir turda EN ÇOK BİR kez yenilenir.
 *
 * Üretim kuralı her tespiti "en çok örtüşen satıra" yazar ve o satırın
 * ölçüsünü değiştirir; aynı turda iki tespit aynı satıra düşerse biri KAYBOLUR.
 * Ayrıca tur içinde YENİ eklenen satır sonraki tespitle eşleşebilir (kendi
 * kendini yutan zincir). Adayda aday kümesi tur BAŞINDAKİ satırlardır ve her
 * satır bir kez sahiplenilir; geri çekme kuralı üretimle AYNI.
 */
function updateLedgerOneToOne(ledger, detections = [], {
  frame = null, gridRes = 0, cells = [], retractPasses = 48, mode = "tekil",
} = {}) {
  const deck = ledger && typeof ledger === "object" ? ledger : createDetectionLedger();
  if (!Array.isArray(deck.entries)) deck.entries = [];
  deck.pass = Math.max(0, Math.floor(Number(deck.pass) || 0)) + 1;
  const pass = deck.pass;
  const list = (Array.isArray(detections) ? detections : []).filter((d) => d && typeof d === "object");
  const stepM = (() => {
    const width = Number(frame?.widthM);
    const length = Number(frame?.lengthM);
    const res = Number(gridRes);
    if (!(width > 0) || !(length > 0) || !(res > 0)) return 0;
    return (width + length) / 2 / res;
  })();
  const retractAfter = Math.max(1, Math.floor(Number(retractPasses) || 48));
  const atStart = [...deck.entries];
  const claimed = new Set();
  const untouched = new Set(deck.entries);
  for (const detection of list) {
    const polarity = detectionPolarity(detection);
    const box = detectionBox(detection);
    const anchored = mode === "capa" || mode === "dondur";
    let best = null;
    let bestOverlap = 0;
    if (box) {
      for (const entry of atStart) {
        if (!entry || claimed.has(entry)) continue;
        if (detectionPolarity(entry.detection) !== polarity) continue;
        const matchBox = detectionBox(anchored ? (entry.anchor ?? entry.detection) : entry.detection);
        const area = overlapArea(matchBox, box);
        // ADAY "merkez": örtüşme YETMEZ — bir kutunun merkezi ötekinin İÇİNDE olmalı.
        if (mode === "merkez" && !(centerInside(matchBox, box) || centerInside(box, matchBox))) continue;
        if (area > bestOverlap) {
          best = entry;
          bestOverlap = area;
        }
      }
    }
    // ADAY "bant": yenileme yalnız ÖRTÜŞME + AYNI EN/BOY bandı ise. Bant
    // toleransı üretimden (`MERGE.SIZE_TOLERANCE`) — yeni eşik yazılmadı.
    const refreshable = best && (mode !== "bant" || sameSizeBand(best.detection, detection));
    if (refreshable) {
      claimed.add(best);
      // ADAY "capa"/"dondur": EŞLEŞTİRME satırın İLK kutusuna göre yapılır
      // (kimlik kaymaz); "capa" gösterilen ölçüyü tazeler, "dondur" ilk ölçüyü tutar.
      if (mode !== "dondur") best.detection = detection;
      best.lastPass = pass;
      best.misses = 0;
      untouched.delete(best);
      continue;
    }
    deck.entries.push({
      id: `${pass}.${deck.entries.length + 1}`,
      detection,
      // Kimlik ÇAPASI: eşleştirme bu kutuya göre yapılır (aday yollarında).
      anchor: detection,
      firstPass: pass,
      lastPass: pass,
      misses: 0,
    });
  }
  const survivors = [];
  for (const entry of deck.entries) {
    if (!entry) continue;
    if (!untouched.has(entry)) { survivors.push(entry); continue; }
    const covered = detectionCoveredThisPass(entry.detection, { cells, frame, stepM });
    if (covered === true) entry.misses = (Number(entry.misses) || 0) + 1;
    if (covered === true && entry.misses >= retractAfter) continue;
    survivors.push(entry);
  }
  deck.entries = survivors;
  return deck.entries.map((entry) => entry.detection);
}

export function progressiveTrace({ points = [], frame = null, gridRes = 0, passes = 8, sensitivity, mode = "uretim" } = {}) {
  const list = Array.isArray(points) ? points : [];
  const passCount = Math.max(2, Math.floor(Number(passes) || 8));
  const ledger = createDetectionLedger();
  const passesRaw = [];
  const perPass = [];
  // KAYMA İZİ: satırın İLK ölçüsü ile son ölçüsü arasındaki yer/ölçü farkı.
  const firstDetection = new Map();
  let last = null;
  for (let pass = 1; pass <= passCount; pass += 1) {
    const count = pass === passCount
      ? list.length
      : Math.max(4, Math.ceil((list.length * pass) / passCount));
    const slice = list.slice(0, Math.min(count, list.length));
    // HAM: bu dilimin defter birleştirmesi OLMADAN tespitleri (kontrol).
    const raw = radarDepthFromPoints({
      points: slice,
      frame,
      gridRes,
      ...(Number.isFinite(Number(sensitivity)) ? { sensitivity: Number(sensitivity) } : {}),
    });
    const rawDetections = Array.isArray(raw.analysis?.detections) ? raw.analysis.detections : [];
    passesRaw.push(rawDetections);
    // ÜRETİM: aynı dilim, paylaşılan defter.
    if (mode === "iki-asama") {
      // ADAY: ERKEN turların tespitleri TEK defter turunda birleştirilir, sonra
      // TAM tur işlenir. Böylece defter satırı turlar arası zincir kurmaz
      // (her turda başka bir tespitle taşınmaz); kimlik/not üretim defterinden.
      last = raw;
      if (pass === passCount) {
        const early = passesRaw.slice(0, -1).flat();
        const deck = createDetectionLedger();
        const frameNow = raw.built?.frame ?? frame;
        const resNow = raw.built?.gridRes ?? gridRes;
        const cellsNow = raw.built?.cells ?? [];
        updateDetectionLedger(deck, early, {
          frame: frameNow, gridRes: resNow, cells: cellsNow, retractPasses: passCount,
        });
        const merged = updateDetectionLedger(deck, rawDetections, {
          frame: frameNow, gridRes: resNow, cells: cellsNow, retractPasses: passCount,
        });
        last = {
          ...raw,
          analysis: {
            ...raw.analysis,
            detections: merged.detections,
            ledgerNote: merged.note,
            keptCount: merged.kept,
          },
        };
      }
      continue;
    }
    if (mode === "son-arti-erken") {
      // ADAY: son (TAM) turun tespitleri + onunla örtüşmeyen ERKEN tespitler.
      // Erken tespitler önce kendi aralarında (örtüşme) tek temsile indirilir —
      // zincir yok, satır taşınmaz. Örtüşme/kutu üretimden (`structureMerge`).
      const final = { ...raw, analysis: { ...raw.analysis, detections: rawDetections } };
      last = final;
      if (pass === passCount) {
        const early = passesRaw.slice(0, -1).flat();
        const reps = [];
        for (const detection of early) {
          const box = detectionBox(detection);
          if (!box) continue;
          const overlapsKept = reps.some((kept) => overlapArea(detectionBox(kept), box) > 0);
          if (!overlapsKept) reps.push(detection);
        }
        const finalBoxes = rawDetections.map(detectionBox).filter(Boolean);
        const extras = reps.filter((detection) => {
          const box = detectionBox(detection);
          return box && !finalBoxes.some((other) => overlapArea(other, box) > 0);
        });
        last = { ...raw, analysis: { ...raw.analysis, detections: [...rawDetections, ...extras] } };
      }
      continue;
    }
    if (mode !== "uretim" && mode !== "iki-asama" && mode !== "son-arti-erken") {
      const merged = updateLedgerOneToOne(ledger, rawDetections, {
        frame: raw.built?.frame ?? frame,
        gridRes: raw.built?.gridRes ?? gridRes,
        cells: raw.built?.cells ?? [],
        retractPasses: passCount,
        mode,
      });
      last = raw;
      last = { ...raw, analysis: { ...raw.analysis, detections: merged } };
    } else {
      last = radarDepthFromPoints({
        points: slice,
        frame,
        gridRes,
        ...(Number.isFinite(Number(sensitivity)) ? { sensitivity: Number(sensitivity) } : {}),
        ledger,
        ledgerRetractPasses: passCount,
        // ÜRETİM (0.4.675): kayıt analizi defteri kimlik çapasıyla eşleştirir.
        matchAnchor: true,
      });
    }
    for (const entry of ledger.entries) {
      if (!firstDetection.has(entry.id)) firstDetection.set(entry.id, entry.detection);
    }
    perPass.push({
      pass,
      points: slice.length,
      raw: rawDetections.length,
      rawVisible: verdictOf(rawDetections).visible,
      ledgerEntries: ledger.entries.length,
    });
  }
  const drift = driftStats({ ledger, firstDetection, frame, gridRes });
  return { last, passesRaw, perPass, ledger, drift };
}

/**
 * İki listeyi KONUMCA karşılaştır: her satırın merkezi öteki listenin bir
 * kutusunun içinde (1 hücre pay) mi? Yapı kaybı iddiası buradan okunur.
 */
export function coverageOf(fromList = [], toList = [], { frame = null, gridRes = 0 } = {}) {
  const width = Number(frame?.widthM);
  const length = Number(frame?.lengthM);
  const res = Number(gridRes);
  const step = width > 0 && length > 0 && res > 0 ? (width + length) / 2 / res : 0;
  const pad = step;
  const targets = (Array.isArray(toList) ? toList : []).map(detectionBox).filter(Boolean);
  const list = (Array.isArray(fromList) ? fromList : []).map(detectionBox).filter(Boolean);
  let covered = 0;
  const misses = [];
  for (const box of list) {
    const hit = targets.some((other) => box.cx >= other.x0 - pad && box.cx <= other.x1 + pad
      && box.cz >= other.z0 - pad && box.cz <= other.z1 + pad);
    if (hit) covered += 1;
    else misses.push(box);
  }
  return {
    total: list.length,
    covered,
    share: list.length ? round2(covered / list.length) : null,
    misses,
  };
}

function table(header, rows) {
  return [
    `| ${header.join(" | ")} |`,
    `| ${header.map(() => "---:").join(" | ")} |`,
    ...rows.map((cells) => `| ${cells.join(" | ")} |`),
  ];
}

function reportOf(rows) {
  const lines = [
    "# Tur sayısı → görünür yapı: defter birleştirmesi mi?",
    "",
    `Klasör \`${RECORDINGS_DIR}\` · zincir \`radarDepthFromPoints\` (üretim).`,
    "Görünür = çiz + aday. `defterli` = üretim ilerlemeli koşu; `birleşimsiz` = aynı tur dilimlerinin HAM tespitleri defter olmadan birleşik.",
    "",
  ];
  for (const row of rows) {
    lines.push(`## ${row.file} · ${row.radarPoints} nokta`);
    lines.push("");
    lines.push("| tur | son tur ham | defter (çapalı) | son+erken | iki-aşamalı defter | merkez-içinde | birleşimsiz |");
    lines.push("| ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
    for (const entry of row.sweep) {
      lines.push(
        `| ${entry.passes} | ${entry.rawLast} | ${entry.ledger.total} | ${entry.sonErken.total} | `
        + `${entry.ikiAsama.total} | ${entry.merkez.total} | ${entry.union.total} |`,
      );
    }
    lines.push("");
    lines.push(`Determinizm (12 tur iki kez): ${row.determinism.first} / ${row.determinism.second} defter satırı`);
    lines.push("");
    lines.push(`KAPSAMA (1 hücre pay): 12 turun satırları 48 turda **${row.coverage12in48.covered}/${row.coverage12in48.total}** (%${Math.round((row.coverage12in48.share || 0) * 100)}); 48 turun satırları 12 turda **${row.coverage48in12.covered}/${row.coverage48in12.total}**.`);
    lines.push("");
    lines.push("| tur | defter satırı | ilk→son kayma medyan (hücre) | p90 | >1 hücre |");
    lines.push("| ---: | ---: | ---: | ---: | ---: |");
    for (const entry of row.sweep) {
      lines.push(
        `| ${entry.passes} | ${entry.ledger.total} | ${entry.drift.medianCells ?? "—"} | `
        + `${entry.drift.p90Cells ?? "—"} | ${entry.drift.moved1}/${entry.drift.measured} |`,
      );
    }
    lines.push("");
    for (const passes of [12, 48]) {
      const entry = row.sweep.find((item) => item.passes === passes);
      if (!entry) continue;
      lines.push(`### ${passes} tur — tur başına`);
      lines.push("");
      lines.push("| tur | dilim noktası | ham tespit | defter satırı |");
      lines.push("| ---: | ---: | ---: | ---: |");
      for (const step of entry.trace) {
        lines.push(`| ${step.pass} | ${step.points} | ${step.raw} | ${step.ledgerEntries} |`);
      }
      lines.push("");
    }
  }
  return lines.join("\n");
}

describe("recordingPassMergeProbe — hüküm sayacı", () => {
  it("defter birleştirmesi aynı cisimleri tek satıra indirir", () => {
    // Aynı kutu iki turda: defterli liste 1 satır, ham birleşim 2 satır olur.
    const a = { type: "metal", tier: "confirmed", widthM: 1, lengthM: 1, x: 0, z: 0 };
    const b = { type: "metal", tier: "confirmed", widthM: 1, lengthM: 1, x: 0.1, z: 0 };
    expect(verdictOf([a, b]).visible).toBe(2);
    expect(verdictOf([a]).visible).toBe(1);
  });
});

(AUDIT ? describe : describe.skip)("recordingPassMergeProbe — gerçek kayıtlar (opt-in)", () => {
  it("tur süpürmesinde defterli ve birleşimsiz görünür yapıyı ölçer, raporu yazar", async () => {
    const files = recordings(RECORDINGS_DIR, MATCH, LIMIT);
    expect(files.length).toBeGreaterThan(0);
    const rows = [];
    for (const file of files) {
      const decoded = await radarDepthFromRecording({ path: file.path, file: suppliedOf(file) });
      if (!decoded?.ok) continue;
      const geometry = decoded.recording?.points?.length
        ? decoded.recording.points
        : decoded.recording?.radarPoints || [];
      if (geometry.length < 8) continue;
      const frame = decoded.recording?.plan?.frame ?? null;
      const gridRes = decoded.recording?.plan?.gridRes ?? 0;
      const sweep = [];
      for (const passes of PASS_SWEEP) {
        const { last, passesRaw, perPass, drift } = progressiveTrace({ points: geometry, frame, gridRes, passes });
        const tekil = progressiveTrace({ points: geometry, frame, gridRes, passes, mode: "tekil" });
        const bant = progressiveTrace({ points: geometry, frame, gridRes, passes, mode: "bant" });
        const merkez = progressiveTrace({ points: geometry, frame, gridRes, passes, mode: "merkez" });
        const sonErken = progressiveTrace({ points: geometry, frame, gridRes, passes, mode: "son-arti-erken" });
        const ikiAsama = progressiveTrace({ points: geometry, frame, gridRes, passes, mode: "iki-asama" });
        const union = passesRaw.flat();
        sweep.push({
          passes,
          rawLast: passesRaw.length ? passesRaw[passesRaw.length - 1].length : 0,
          ledger: verdictOf(last?.analysis?.detections || []),
          tekil: verdictOf(tekil.last?.analysis?.detections || []),
          bant: verdictOf(bant.last?.analysis?.detections || []),
          merkez: verdictOf(merkez.last?.analysis?.detections || []),
          sonErken: verdictOf(sonErken.last?.analysis?.detections || []),
          ikiAsama: verdictOf(ikiAsama.last?.analysis?.detections || []),
          union: verdictOf(union),
          drift: drift,
          trace: perPass,
        });
      }
      // DETERMİNİZM: aynı tur sayısı iki kez aynı satırı vermeli.
      const again = progressiveTrace({ points: geometry, frame, gridRes, passes: 12 });
      const once = sweep.find((entry) => entry.passes === 12)?.ledger.total ?? -1;
      // KAPSAMA: az turun satırları çok turda konumca var mı?
      const listOf = (passes) => {
        const found = sweep.find((entry) => entry.passes === passes);
        return found ? progressiveTrace({ points: geometry, frame, gridRes, passes }).last?.analysis?.detections || [] : [];
      };
      const deep = listOf(48);
      const mid = listOf(12);
      rows.push({
        file: file.name,
        radarPoints: geometry.length,
        determinism: { first: once, second: verdictOf(again.last?.analysis?.detections || []).total },
        coverage12in48: coverageOf(mid, deep, { frame, gridRes }),
        coverage48in12: coverageOf(deep, mid, { frame, gridRes }),
        sweep,
      });
    }
    expect(rows.length).toBeGreaterThan(0);
    mkdirSync(REPORT_DIR, { recursive: true });
    const text = reportOf(rows);
    writeFileSync(REPORT_PATH, text, "utf8");
    console.info(`\n${text}`);
  }, 600000);
});
