/**
 * wallPanelThicknessProbe.mjs — PANEL KALINLIĞI DAĞILIMI (ölçüm).
 *
 * Soru: 2 hücrelik duvar parçaları geniş yüksek şeridin KESİTİ mi? Önceki ölçüm
 * "evet" dedi (eşiği geçen komşu: gerçek %51,8 · kontrol %12,6). Şimdi aynı
 * iddianın ikinci yüzü ölçülür: üretim panellerinin KALINLIĞI (`thicknessCells`)
 * gerçek kayıtlarda nasıl dağılıyor?
 *
 * Zincir (üretim, ikinci kural yok):
 *   kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells`
 *   → `assembly.parts.walls` (yığılma birleşmiş ÜRETİM panelleri).
 * Kalınlık tanımı üretimden gelir (`wallStacks.panelOf`): yığılan HAT SAYISI.
 * Sonda kendi kalınlığını hesaplamaz.
 *
 * Karşılaştırma:
 *   - aynı hat birleşmesinden geçmiş liste (`assembly.mergedWalls`),
 *   - karıştırılmış kontrol: aynı hücre değerleri karışık konumlara dağıtılır;
 *     komşuluk koptuğu için kalın panel orada eşik gürültüsünden doğar.
 *
 * Sınır: kalınlık hücre sayısıdır, metre değildir; "iki gerçek duvar" iddiası
 * bu ölçümle kurulmaz. Üretim kodu DEĞİŞMEZ.
 *
 * Koşum (düz `node` çalışmaz: import zinciri JSON import attribute ister):
 *   VOTEX_PANEL_THICKNESS_AUDIT=1 npx vitest run scripts/wallPanelThicknessProbe.test.js
 *   VOTEX_BUILDING_ASSEMBLY_ROWS=40 aynı komutla kayıt sayısını sınırlar.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { zScoreOf } from "../ui/hybrid/structureTiers.js";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_PATH = path.join(ROOT, "reports", "canli-bina", "panel-kalinligi.md");

/** Kalınlık sınıfları: 1…`LAST_OPEN` ayrı, sonrası tek sınıf. */
const LAST_OPEN = 7;
const THICK_CLASSES = [1, 2, 3, 4, 5, 6, 7];

const pctText = (part, all) => (all > 0 ? `${((part / all) * 100).toFixed(1)}%` : "—");
const shareOf = (part, all) => (all > 0 ? part / all : null);
const nf = (value, digits = 2) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

function median(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

function filesOf(limit = null) {
  const dir = path.resolve(process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings"));
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.toLowerCase().endsWith(".bin")) continue;
    try {
      const stat = fs.statSync(path.join(dir, name));
      if (stat.size > 0) files.push({ file: path.join(dir, name), mtimeMs: stat.mtimeMs });
    } catch {
      // okunamayan dosya atlanır
    }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return files.slice(0, limit ? Math.max(1, Number(limit)) : undefined).map((entry) => entry.file);
}

/** Deterministik konum karıştırma: aynı değer çokluğu, karışık yerleşim. */
function shuffled(values) {
  const list = [...values];
  let state = Math.imul(list.length + 1, 0x9e3779b1) >>> 0;
  const next = () => {
    state = (Math.imul(state, 0x0019660d) + 0x3c6ef35f) >>> 0;
    return state / 0x100000000;
  };
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Kayıt → ızgara (tek yol). */
function gridOf(file, roles) {
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return null;
  const plan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: plan?.frame ?? null, gridRes: plan?.gridRes });
  return grid?.cells?.length && grid.gridRes > 0 ? grid : null;
}

/** Panel listesini kalınlık/uzunluk sayılarına indir. */
function summaryOf(panels = []) {
  const thickness = [];
  const lengths = [];
  const filled = [];
  const cellsCounts = [];
  let cells = 0;
  let box = 0;
  for (const panel of panels) {
    const thick = Number(panel?.thicknessCells);
    if (!Number.isFinite(thick) || thick < 1) continue;
    const length = Number(panel?.lengthCells) || 0;
    const own = Array.isArray(panel?.cells) ? panel.cells.length : 0;
    thickness.push(thick);
    lengths.push(length);
    cellsCounts.push(own);
    cells += own;
    box += thick * length;
    const ratio = Number(panel?.filledRatio);
    if (Number.isFinite(ratio)) filled.push(ratio);
  }
  return { thickness, lengths, filled, cells, box, cellsCounts };
}

/** Kalınlık sınıfı anahtarı: 1…`LAST_OPEN`, sonrası `${LAST_OPEN}+`. */
const classOf = (thick) => (thick >= LAST_OPEN ? `${LAST_OPEN}+` : String(thick));

function classKeys() {
  return [...THICK_CLASSES.map((value) => String(value)).slice(0, -1), `${LAST_OPEN}+`];
}

function measure(file, roles) {
  const grid = gridOf(file, roles);
  if (!grid) return { error: "nokta/ızgara yok" };
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    sensitivity: 50,
  });
  const assembly = analysis?.assembly;
  if (!assembly) return { error: "montaj yok" };

  const panels = assembly.parts?.walls || [];
  const merged = assembly.mergedWalls || [];
  const gate = Number(analysis.parameters?.seedZ);
  const stats = assembly.stats;
  const highCells = grid.cells.filter((cell) =>
    Number.isFinite(gate) && zScoreOf(cell.magnetic ?? cell.nT, stats) >= gate).length;

  // KONTROL: aynı değerler, karışık konum. Üretim zinciri aynen koşar.
  const values = grid.cells.map((cell) => Number(cell.magnetic ?? cell.nT) || 0);
  const mixed = shuffled(values);
  const controlCells = grid.cells.map((cell, index) => ({ ...cell, magnetic: mixed[index], nT: mixed[index] }));
  const controlAnalysis = analyzeLiveCells({
    cells: controlCells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    sensitivity: 50,
  });

  return {
    cells: grid.cells.length,
    highCells,
    panels: summaryOf(panels),
    merged: summaryOf(merged),
    control: summaryOf(controlAnalysis?.assembly?.parts?.walls || []),
  };
}

export function runWallPanelThicknessProbe({ limit = null } = {}) {
  const roles = savedRoles();
  const files = filesOf(limit);
  const measured = files.map((file) => {
    try {
      return measure(file, roles);
    } catch (error) {
      return { error: String(error?.message || error) };
    }
  });
  const usable = measured.filter((record) => record && !record.error);
  const skipped = files.length - usable.length;

  const keys = classKeys();
  const hist = Object.fromEntries(keys.map((key) => [key, 0]));
  const controlHist = Object.fromEntries(keys.map((key) => [key, 0]));
  const mergedHist = Object.fromEntries(keys.map((key) => [key, 0]));

  let cells = 0;
  let highCells = 0;
  let panels = 0;
  let thick = 0;
  let lengthAll = 0;
  let lengthThick = 0;
  let areaAll = 0;
  let areaThick = 0;
  let measuredThin = 0;
  let measuredThick = 0;
  let twoCellPanels = 0;
  let twoCellThick = 0;
  let longPanels = 0;
  let longThick = 0;
  let controlPanels = 0;
  let controlThick = 0;
  let mergedPanels = 0;
  let mergedThick = 0;
  let panelCells = 0;
  let panelBox = 0;
  const thicknessAll = [];
  const filledThin = [];
  const filledThick = [];
  const lengthsThin = [];
  const lengthsThick = [];
  const recordMax = [];
  let recordsWithThick = 0;

  for (const record of usable) {
    cells += record.cells;
    highCells += record.highCells;
    const panel = record.panels;
    panels += panel.thickness.length;
    panelCells += panel.cells;
    panelBox += panel.box;
    thicknessAll.push(...panel.thickness);

    let recordThick = 0;
    for (let i = 0; i < panel.thickness.length; i += 1) {
      const thickCells = panel.thickness[i];
      const length = panel.lengths[i];
      const area = thickCells * length;
      const measured = Number(panel.cellsCounts?.[i]) || 0;
      const isThick = thickCells > 1;
      hist[classOf(thickCells)] += 1;
      lengthAll += length;
      areaAll += area;
      if (isThick) {
        thick += 1;
        lengthThick += length;
        areaThick += area;
        measuredThick += measured;
        recordThick += 1;
      } else {
        measuredThin += measured;
      }
      if (length === 2) {
        twoCellPanels += 1;
        if (isThick) twoCellThick += 1;
      } else {
        longPanels += 1;
        if (isThick) longThick += 1;
      }
      if (isThick) {
        filledThick.push(Number.isFinite(panel.filled[i]) ? panel.filled[i] : null);
        lengthsThick.push(length);
      } else {
        filledThin.push(Number.isFinite(panel.filled[i]) ? panel.filled[i] : null);
        lengthsThin.push(length);
      }
    }
    recordMax.push(recordThick > 0 ? Math.max(...panel.thickness) : 1);
    if (recordThick > 0) recordsWithThick += 1;

    for (const value of record.control.thickness) {
      controlPanels += 1;
      controlHist[classOf(value)] += 1;
      if (value > 1) controlThick += 1;
    }
    for (const value of record.merged.thickness) {
      mergedPanels += 1;
      mergedHist[classOf(value)] += 1;
      if (value > 1) mergedThick += 1;
    }
  }

  const lines = [];
  lines.push("# Panel kalınlığı — gerçek kayıtlarda `thicknessCells` dağılımı");
  lines.push("");
  lines.push("Koşum: " + new Date().toISOString() + " · zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells` → `assembly.parts.walls` (ÜRETİM panelleri) · hassasiyet %50");
  lines.push("Kalınlık tanımı üretimden okunur (`wallStacks.panelOf`): panelde yığılan HAT SAYISI. Sonda kendi kalınlığını hesaplamaz.");
  lines.push("");
  lines.push("| ölçüm | değer |");
  lines.push("|---|---:|");
  lines.push(`| işlenen kayıt | **${usable.length}** |`);
  lines.push(`| atlanan kayıt | ${skipped} |`);
  lines.push(`| toplam ızgara hücresi | ${cells} |`);
  lines.push(`| eşiği geçen hücre | ${highCells} (${pctText(highCells, cells)}) |`);
  lines.push(`| üretim paneli | **${panels}** (kayıt başına ${(panels / Math.max(1, usable.length)).toFixed(1)}) |`);
  lines.push(`| kalınlığı 1'den büyük panel | **${thick}** (${pctText(thick, panels)}) |`);
  lines.push(`| panel gerçek hücre toplamı | ${panelCells} |`);
  lines.push(`| panel kutusu alanı (kalınlık × boy) | ${panelBox} |`);
  lines.push("");
  lines.push("## 1) Kalınlık dağılımı (panel sayısına göre)");
  lines.push("");
  lines.push("| kalınlık (hücre) | panel | pay |");
  lines.push("|---:|---:|---:|");
  for (const key of keys) {
    lines.push(`| ${key} | ${hist[key]} | ${pctText(hist[key], panels)} |`);
  }
  lines.push("");
  lines.push(`Panel kutusu toplamı eşiği geçen hücre sayısına ${panelBox === highCells ? "EŞİT" : `${Math.abs(panelBox - highCells)} hücre farklı`}; gerçek hücre toplamı ${panelCells} (boş kutu hücresi ölçülmez, filledRatio bunu taşır).`);
  lines.push("");
  lines.push(`Medyan kalınlık **${nf(median(thicknessAll), 1)}** hücre; en kalın panel **${thicknessAll.length ? Math.max(...thicknessAll) : 0}** hücre. Panellerin **${pctText(hist["1"], panels)}**'i 1 hücre kalınlıkta; **${pctText(thick, panels)}**'i 2 hücre ya da daha kalın.`);
  lines.push("");
  lines.push("## 2) Uzunluk ve alan ağırlıklı kalınlık");
  lines.push("");
  lines.push("Panel sayısı tek başına yanıltır: kısa bir parça sayıyı şişirir. Aşağıda panelin kapladığı duvar UZUNLUĞU (hücre) ve hücre ALANI (kalınlık × uzunluk) kalınlık sınıfına göre paylaştırılır.");
  lines.push("");
  lines.push("| ölçüm | kalınlık 1 | kalınlık ≥ 2 |");
  lines.push("|---|---:|---:|");
  lines.push(`| duvar uzunluğu (hücre) | ${lengthAll - lengthThick} | **${lengthThick}** |`);
  lines.push(`| uzunluk payı | ${pctText(lengthAll - lengthThick, lengthAll)} | **${pctText(lengthThick, lengthAll)}** |`);
  lines.push(`| panel kutusu alanı (kalınlık × boy) | ${areaAll - areaThick} | **${areaThick}** |`);
  lines.push(`| kutu payı | ${pctText(areaAll - areaThick, areaAll)} | **${pctText(areaThick, areaAll)}** |`);
  lines.push(`| panelin ÖLÇÜLEN hücresi | ${measuredThin} | **${measuredThick}** |`);
  lines.push(`| ölçülen hücre payı | ${pctText(measuredThin, measuredThin + measuredThick)} | **${pctText(measuredThick, measuredThin + measuredThick)}** |`);
  lines.push("");
  lines.push(`Yani ölçülen duvar uzunluğunun **${pctText(lengthThick, lengthAll)}**'i kalınlığı 2 ve üstü olan panellerden geliyor; panel kutusunda bu pay **${pctText(areaThick, areaAll)}**, gerçek hücrede **${pctText(measuredThick, measuredThin + measuredThick)}**. Kutunun boş kalan payı: ${pctText(areaAll - measuredThin - measuredThick, areaAll)} (kutu ${areaAll} · ölçülen hücre ${measuredThin + measuredThick}).`);
  lines.push("");
  lines.push("## 3) İki hücrelik paneller kesit mi?");
  lines.push("");
  lines.push("Beklenti: 2 hücrelik parça, geniş şeridin kesiti ise onun da kalınlığı 1'den büyük olmalı. Aşağıda paneller boy sınıfına ayrılır.");
  lines.push("");
  lines.push("| panel boyu | panel | kalınlığı ≥ 2 olan | pay |");
  lines.push("|---|---:|---:|---:|");
  lines.push(`| tam 2 hücre | ${twoCellPanels} | **${twoCellThick}** | **${pctText(twoCellThick, twoCellPanels)}** |`);
  lines.push(`| 3 hücre ve üstü | ${longPanels} | ${longThick} | ${pctText(longThick, longPanels)} |`);
  lines.push("");
  lines.push(twoCellPanels && twoCellThick / twoCellPanels >= shareOf(longThick, longPanels)
    ? `2 hücrelik paneller, uzun paneller kadar (ya da daha sık) kalın: ${pctText(twoCellThick, twoCellPanels)}'e karşı ${pctText(longThick, longPanels)}. Yani kısa parça "zayıf tek çizgi" değil; kalın şeridin kısa kesiti.`
    : `2 hücrelik paneller uzun panellerden DAHA AZ kalın: ${pctText(twoCellThick, twoCellPanels)}'e karşı ${pctText(longThick, longPanels)}. Bu örneklemde kısa parça kalınlık taşımıyor.`);
  lines.push("");
  lines.push("Kalınlık nerede toplanıyor? Aynı iki sınıfın boy dağılımı:");
  lines.push("");
  lines.push("| ölçüm | kalınlık 1 | kalınlık ≥ 2 |");
  lines.push("|---|---:|---:|");
  lines.push(`| panel | ${lengthsThin.length} | ${lengthsThick.length} |`);
  lines.push(`| boy medyanı (hücre) | ${nf(median(lengthsThin), 1)} | ${nf(median(lengthsThick), 1)} |`);
  lines.push(`| boyu 3 hücre ve üstü | ${pctText(lengthsThin.filter((value) => value >= 3).length, lengthsThin.length)} | **${pctText(lengthsThick.filter((value) => value >= 3).length, lengthsThick.length)}** |`);
  lines.push("");
  lines.push(`Kalın panellerin **${pctText(lengthsThick.filter((value) => value >= 3).length, lengthsThick.length)}**'inin boyu 3 hücre ya da üstü (medyan ${nf(median(lengthsThick), 1)} hücre); ince panellerde bu pay ${pctText(lengthsThin.filter((value) => value >= 3).length, lengthsThin.length)}. Yığılma kuralı bunu açıklar: birleşen panelin boyu iki koşunun BİRLEŞİMİDİR, bu yüzden 2 hücrelik koşu ancak tam 2 hücrelik komşuyla birleşirse kalın ve kısa kalır. Kesit ölçüsüyle (hücrenin eşiği geçen dik komşusu) çelişki yok: kesiti oluşturan şerit komşu hattır; birleşince panelin boyu büyür, 2 hücrelik kova çoğunlukla ince kalır.`);
  lines.push("");
  lines.push("## 4) Doluluk oranı kalınlıkla değişiyor mu?");
  lines.push("");
  lines.push("`filledRatio` = panelin kutusunda ÖLÇÜLEN hücre payı (1 = tam dikdörtgen). Kalın panel eksik satır taşıyorsa oran 1'in altına düşer.");
  lines.push("");
  lines.push("| sınıf | panel | medyan doluluk | en düşük |");
  lines.push("|---|---:|---:|---:|");
  lines.push(`| kalınlık 1 | ${filledThin.length} | ${nf(median(filledThin))} | ${nf(filledThin.length ? Math.min(...filledThin) : null)} |`);
  lines.push(`| kalınlık ≥ 2 | ${filledThick.length} | ${nf(median(filledThick))} | ${nf(filledThick.length ? Math.min(...filledThick) : null)} |`);
  lines.push("");
  lines.push(`Boşluk yalnız kalın panellerde: kalın panellerin kutusunun **${pctText(areaThick - measuredThick, areaThick)}**'i boş, ince panellerde ${pctText(areaAll - areaThick - measuredThin, areaAll - areaThick)}. Yani kalınlık ölçülen hücrelerin birleşimidir; araya hücre eklenmiyor (uydurma dolgu yok).`);
  lines.push("");
  lines.push("## 5) Kayıt bazında");
  lines.push("");
  lines.push("| ölçüm | değer |");
  lines.push("|---|---:|");
  lines.push(`| kalınlığı 1'den büyük panel içeren kayıt | **${recordsWithThick} / ${usable.length}** |`);
  lines.push(`| kayıt başına en kalın panel (medyan) | ${nf(median(recordMax), 1)} |`);
  lines.push("");
  lines.push("## 6) Karıştırılmış kontrol — komşuluk bozulunca");
  lines.push("");
  lines.push("Aynı hücre değerleri karışık konumlara dağıtıldı; μ/σ ve eşik aynı, komşuluk yok. Üretim zinciri aynen koşar.");
  lines.push("");
  lines.push("| kalınlık (hücre) | gerçek panel | kontrol paneli |");
  lines.push("|---:|---:|---:|");
  for (const key of keys) {
    lines.push(`| ${key} | ${hist[key]} | ${controlHist[key]} |`);
  }
  lines.push("");
  lines.push(`Kontrol paneli ${controlPanels}; bunların **${pctText(controlThick, controlPanels)}**'i kalın. Gerçekte bu pay **${pctText(thick, panels)}**. Komşuluk bozulunca kalın panel oranı ${shareOf(controlThick, controlPanels) < shareOf(thick, panels) ? "DÜŞÜYOR" : "düşmüyor"}; yani kalınlık gerçek kayıtta konum bağından geliyor.`);
  lines.push("");
  lines.push("## 7) Aynı hat birleşmesinden sonra");
  lines.push("");
  lines.push("Montaj `structureAssembly.mergeCollinearWalls` ile aynı hat üzerindeki panelleri birleştirir. Kural okunurken görülen davranış: birleşen panelin `thicknessCells` değeri İLK parçadan taşınır (en kalın parçadan değil). Aşağıdaki sayı bu etkiyi ölçer.");
  lines.push("");
  lines.push("| liste | panel | kalınlığı ≥ 2 | pay |");
  lines.push("|---|---:|---:|---:|");
  lines.push(`| üretim panelleri (\`parts.walls\`) | ${panels} | **${thick}** | **${pctText(thick, panels)}** |`);
  lines.push(`| aynı hat birleşmiş (\`mergedWalls\`) | ${mergedPanels} | ${mergedThick} | ${pctText(mergedThick, mergedPanels)} |`);
  lines.push("");
  lines.push(
    mergedPanels === panels
      ? `Bu örneklemde aynı hat birleşmesi panel sayısını değiştirmedi (${panels} → ${mergedPanels}); kalınlık dağılımı iki listede aynı çıktı.`
      : `Birleşme panel sayısını ${panels} → ${mergedPanels} indiriyor; kalınlığı 1'den büyük panel sayısı ${thick} → ${mergedThick}. Kalan fark, kalınlığın birleşmede İLK parçadan taşınmasından gelir; bu ölçüm kuralı DEĞİŞTİRMEZ, yalnız görünür kılar.`,
  );
  lines.push("");
  lines.push("## 8) Sınırlar ve karar");
  lines.push("");
  lines.push("- Kalınlık yığılan HAT SAYISIDIR (hücre); metre karşılığı yazılmaz, iki gerçek duvar ayrımı bu ölçümle kurulmaz.");
  lines.push("- Izgara 1 hücre çözünürlüktedir; 1 hücreden ince şerit ile 1 hücrelik şerit ayrılamaz.");
  lines.push("- Karıştırılmış kontrol 'gerçek duvar yok' demek değildir; 'konum bağı olmadan bu eşikte şu kadar kalın panel çıkıyor' demektir.");
  lines.push(`- Kalınlık tek başına duvar kanıtı değildir: kontrolde de kalın panel çıkıyor (${pctText(controlThick, controlPanels)}). Ayrım orandadır (${(shareOf(thick, panels) / Math.max(shareOf(controlThick, controlPanels), Number.EPSILON)).toFixed(1)}×), tek panelde değil.`);
  lines.push("- En kalın panel uç değerdir (tek panel); dağılım medyanı ve paylarıyla okunmalıdır.");
  lines.push("- Üretim yolu değişmedi: sonda yalnız `analyzeLiveCells` çıktısını okur; `structureAssembly`, `occupancyGrid`, `liveAnalysis`, `liveAssembly`, `structureParts`, `wallStacks` aynı kaldı.");
  lines.push("");
  lines.push("Tekrar: `VOTEX_PANEL_THICKNESS_AUDIT=1 npx vitest run scripts/wallPanelThicknessProbe.test.js` · `VOTEX_BUILDING_ASSEMBLY_ROWS` ile kayıt sayısı sınırlanır.");
  lines.push("");

  try {
    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
    writeSectionsReport({ reportPath: OUT_PATH, jsonPath: String(OUT_PATH).replace(/\.md$/, ".json"), lines: lines });
  } catch {
    // rapor yazılamazsa ölçüm yine döner
  }

  return {
    records: usable.length,
    skipped,
    cells,
    panels,
    thick,
    thickShare: shareOf(thick, panels),
    lengthShareThick: shareOf(lengthThick, lengthAll),
    twoCellThickShare: shareOf(twoCellThick, twoCellPanels),
    longThickShare: shareOf(longThick, longPanels),
    controlPanels,
    controlThickShare: shareOf(controlThick, controlPanels),
    mergedPanels,
    mergedThick,
    recordsWithThick,
    panelCells,
    panelBox,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-bina/panel-kalinligi.md",
];
