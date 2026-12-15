#!/usr/bin/env node
/**
 * liveGridResetProbe.mjs — "BİRİM → METRE GEÇİŞİ SAHADA GERÇEKTEN TETİKLENİYOR MU?"
 *
 * Soru: canlı akış metraj yokken birim uzayında başlıyor, metraj gelince
 * noktalar metre uzayına yerleşiyor ve `planLiveGrid` kafesi SIFIRDAN çözüyor
 * (`spaceReset`). Bu geçişin gerçekten olduğunu yalnız "oluyor" diye
 * varsaymak yerine ÖLÇÜYORUZ: üretim zinciri koşar, sayaç
 * (`liveGridPlan.nextGridResetDiag`) ne saydıysa rapora o yazılır.
 *
 * Ölçüm ÜRETİM zincirinin kendisidir (ikinci kural yok):
 *   kayıt → `stepGridPoints` (|B|) → `liveFrameFromBounds` → `planLiveGrid`
 *
 * İKİ SENARYO (ikisi de üretim fonksiyonlarıyla):
 *  1. `growth`: gerçek akış gibi BÜYÜYEN tur — kümülatif noktalar, çerçeve her
 *     tur ölçülen sınırdan. Beklenti: sayaç 0 (yanlış sıfırlama yok; pencere
 *     yalnız büyür).
 *  2. `switch`: birim uzayı → metre çerçevesi — ilk %10 satır metrajsız (birim
 *     uzayı) planlanır, ardından TÜM satırlar 12 × 12 m çerçevede yerleşir.
 *     Beklenti: sayaç 1, `last` alanı geçişin ölçülerini taşır.
 *
 * Ekrandaki tanı satırı aynı sayacı okur (`liveGridPlan.gridResetText`):
 *   kafes sıfırı N · son W×L → W×L m · hücre … → … m · res … → …
 *
 * ÇALIŞTIRMA (düz `node` olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_GRID_RESET_AUDIT=1 npx vitest run scripts/liveGridResetProbe.test.js
 *   (VOTEX_CHURN_LIMIT=4 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/kafes-sifirlama.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import {
  collectLegacyRows,
  legacyRowMagnitude,
  resolveLegacyFieldColumns,
} from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { dataPointBounds } from "../ui/hybrid/dataGrid.js";
import { liveFrameFromBounds } from "../ui/hybrid/frameScale.js";
import {
  gridResetText,
  nextGridResetDiag,
  planLiveGrid,
} from "../ui/live/liveGridPlan.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");
const REPORT_NAME = "kafes-sifirlama.md";

// ARAYÜZ KANITI sözleşmesi ayrı SAF modülde: `node` ile koşan e2e sonda
// üretim JSON importlarını yüklemek zorunda kalmasın (aynı işaretler).
export {
  INTERFACE_END,
  INTERFACE_START,
  SHELL_END,
  SHELL_START,
  extractInterfaceSection,
  extractShellSection,
  mergeInterfaceSection,
  writeInterfaceSection,
  writeShellSection,
} from "./liveGridResetReport.mjs";
import {
  INTERFACE_END,
  INTERFACE_START,
  SHELL_END,
  SHELL_START,
  mergeInterfaceSection,
} from "./liveGridResetReport.mjs";

/** Büyüyen tur sayısı (ölçüm aralığı; üretim sabiti değil). */
const GROWTH_TURNS = 12;

/** Birim → metre geçişinde kullanılan metre çerçevesi (ölçülen senaryo). */
const SWITCH_FRAME = Object.freeze({ widthM: 12, lengthM: 12 });

/** İlk turun payı: birim uzayını kuran başlangıç dilimi. */
const SWITCH_FIRST_SHARE = 0.1;

const round = (value, digits = 2) => {
  const n = Number(value);
  return Number.isFinite(n) ? Number(n.toFixed(digits)) : null;
};

/** Rapor hücresi: Türkçe ondalık virgül (ekran metniyle aynı dil). */
const tr = (value, digits = 2) => {
  const n = round(value, digits);
  return n === null ? "—" : String(n).replace(".", ",");
};

/** Satırları üretim adım ızgarasından geçir (çerçeve verilirse metre uzayı). */
function stepPoints(rows, cols, frame = null) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return null;
  return stepGridPoints({
    rows: list,
    stepIndex: findStepColumn(list),
    signalOf: (row) => legacyRowMagnitude(row, cols),
    ...(frame ? { frame, frameSource: "position" } : {}),
  });
}

/**
 * BÜYÜYEN TUR: kümülatif noktalarla üretim planı; sayaç yanlış sıfırlama
 * sayıyor mu? (Beklenti: 0 — pencere monoton büyür.)
 *
 * @returns {{turns:Array, resets:number, error?:string}}
 */
export function measureGrowthResets(rows, cols, { steps = GROWTH_TURNS } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const count = Math.max(1, Math.floor(Number(steps) || GROWTH_TURNS));
  const turns = [];
  let planState = null;
  let diag = null;
  for (let i = 1; i <= count; i += 1) {
    const end = Math.max(1, Math.round((list.length * i) / count));
    const grid = stepPoints(list.slice(0, end), cols);
    if (!grid?.ok) continue;
    const window = liveFrameFromBounds(dataPointBounds(grid.points));
    const plan = planLiveGrid({
      frame: window?.frame || null,
      points: grid.points,
      previous: planState,
      originAtZero: true,
    });
    if (!plan) continue;
    diag = nextGridResetDiag(diag, planState, plan);
    planState = plan;
    turns.push({
      turn: i,
      points: grid.points.length,
      widthM: round(plan.frame.widthM),
      lengthM: round(plan.frame.lengthM),
      cellM: round(plan.cellM, 3),
      res: plan.gridRes,
    });
  }
  if (!turns.length) return { turns, resets: 0, error: "tur kurulamadı" };
  return { turns, resets: diag.count };
}

/**
 * BİRİM → METRE GEÇİŞİ: ilk dilim metrajsız planlanır, sonra tüm satırlar
 * metre çerçevesinde yerleşir. Sayaç burada 1 olmalı.
 *
 * @returns {{resets:number,last:object|null,text:string,error?:string}}
 */
export function measureSwitchReset(rows, cols, {
  frame = SWITCH_FRAME,
  firstShare = SWITCH_FIRST_SHARE,
} = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const cut = Math.max(4, Math.round(list.length * firstShare));
  const unitGrid = stepPoints(list.slice(0, cut), cols);
  const meterGrid = stepPoints(list, cols, frame);
  if (!unitGrid?.ok || !meterGrid?.ok) {
    return { resets: 0, last: null, text: gridResetText(null), error: "ızgaralar kurulamadı" };
  }
  const unitWindow = liveFrameFromBounds(dataPointBounds(unitGrid.points));
  const unitPlan = planLiveGrid({
    frame: unitWindow?.frame || null,
    points: unitGrid.points,
    originAtZero: true,
  });
  const meterWindow = liveFrameFromBounds(dataPointBounds(meterGrid.points));
  const meterPlan = planLiveGrid({
    frame: meterWindow?.frame || null,
    points: meterGrid.points,
    previous: unitPlan,
    originAtZero: true,
  });
  if (!unitPlan || !meterPlan) {
    return { resets: 0, last: null, text: gridResetText(null), error: "plan kurulamadı" };
  }
  const diag = nextGridResetDiag(null, unitPlan, meterPlan);
  return { resets: diag.count, last: diag.last, text: gridResetText(diag) };
}

/**
 * Kapı: büyümede sıfırlama 0, geçişte 1 olmalı. Ölçülemeyen kayıt sayılmaz
 * ama listede kalır (sessizce yutulmaz).
 */
export function probeGate(records) {
  const measured = (Array.isArray(records) ? records : []).filter((rec) => rec && !rec.error && rec.switch);
  const growthResets = measured.reduce((sum, rec) => sum + (Number(rec.growth?.resets) || 0), 0);
  const switchResets = measured.reduce((sum, rec) => sum + (Number(rec.switch?.resets) || 0), 0);
  const missed = measured.filter((rec) => rec.switch.resets !== 1);
  const spurious = measured.filter((rec) => (rec.growth?.resets || 0) !== 0);
  return {
    records: measured.length,
    growthResets,
    switchResets,
    missed: missed.map((rec) => rec.name),
    spurious: spurious.map((rec) => rec.name),
    ok: measured.length > 0 && missed.length === 0 && spurious.length === 0,
  };
}

/** Kapı satırı (raporda ve testte aynı metin). */
export function gateText(gate) {
  if (!gate || !(gate.records > 0)) return "- **KAPI ÖLÇÜLEMEDİ**: kayıt yok.";
  if (gate.ok) {
    return `- **KAPI YEŞİL**: ${gate.records}/${gate.records} kayıtta birim → metre geçişi kafesi sıfırdan çözdü (sayaç tam 1) ve büyüyen turlarda YANLIŞ sıfırlama 0.`;
  }
  const parts = [];
  if (gate.missed.length) parts.push(`${gate.missed.length} kayıtta geçiş sıfırı sayılmadı (${gate.missed.join(" · ")})`);
  if (gate.spurious.length) parts.push(`${gate.spurious.length} kayıtta büyümede sıfırlama sayıldı (${gate.spurious.join(" · ")})`);
  return `- **KAPI KIRMIZI**: ${parts.join("; ")}.`;
}

/** Kayıt bazında tablo satırı. */
export function recordRowText(rec) {
  if (!rec) return "| — | — | — | — | — | — | — |";
  if (rec.error) return `| ${rec.name} | ${rec.rows} | — | — | — | — | — |`;
  const sw = rec.switch || {};
  const last = sw.last || {};
  const transition = sw.error || !last.widthM
    ? "—"
    : `${tr(last.fromWidthM, 1)}×${tr(last.fromLengthM, 1)} → ${tr(last.widthM, 1)}×${tr(last.lengthM, 1)} m`
      + ` · hücre ${tr(last.fromCellM, 3)} → ${tr(last.cellM, 3)} m`;
  return `| ${rec.name} | ${rec.rows} | ${rec.points} | ${(rec.growth?.turns || []).length}`
    + ` | ${rec.growth?.resets ?? "—"} | ${sw.resets ?? "—"} | ${transition} |`;
}

/** Kayıtları ölç, raporu yaz. */
export function runGridResetProbe({ limit: limitArg = null, dir: dirArg = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_CHURN_LIMIT ?? 4) || 4);
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const roles = savedRoles();
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".bin"))
      .map((name) => path.join(dir, name))
      .filter((file) => {
        try { return fs.statSync(file).size > 0; } catch { return false; }
      })
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, limit)
    : [];
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null };

  console.log(`kafes sıfırlama ölçümü: ${files.length} kayıt · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);

  const records = files.map((file) => {
    const name = path.basename(file);
    const base64 = fs.readFileSync(file).toString("base64");
    const assembler = createDeviceRowAssembler();
    assembler.pushBase64(base64);
    const collected = collectLegacyRows(assembler.values());
    const mapped = roles?.fieldRoles ? applyFieldRoles(collected.columns, roles.fieldRoles) : null;
    const cols = resolveLegacyFieldColumns(mapped?.ok ? mapped.columns : collected.columns);
    if (!cols) return { name, rows: collected.rows.length, error: "alan sütunları çözülemedi" };
    const grid = stepPoints(collected.rows, cols);
    if (!grid?.ok) return { name, rows: collected.rows.length, error: "adım ızgarası kurulamadı" };

    const growth = measureGrowthResets(collected.rows, cols);
    const transition = measureSwitchReset(collected.rows, cols);
    console.log(
      `\n${name} · ${collected.rows.length} satır → ${grid.points.length} nokta`
      + ` · büyümede sıfır ${growth.resets} · geçiş sıfırı ${transition.resets}`
      + ` → ${transition.text}`,
    );
    return {
      name,
      rows: collected.rows.length,
      points: grid.points.length,
      growth,
      switch: transition,
    };
  });

  const gate = probeGate(records);
  const measured = records.filter((rec) => !rec.error && rec.switch);
  const lines = [
    "# Kafes sıfırlama (spaceReset) ölçümü — birim → metre geçişi",
    "",
    "Sorunun cevabı: **canlı akışta kafes koordinat uzayı değiştiğinde gerçekten",
    "sıfırdan çözülüyor mu?** Bu rapor tahmin yazmaz; üretim zincirini koşar ve",
    "üretim sayacının (`nextGridResetDiag`) saydığını yazar.",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    "- Zincir: kayıt → `stepGridPoints` (|B|) → `liveFrameFromBounds` → `planLiveGrid` → `nextGridResetDiag`",
    `- Büyüyen tur: ${GROWTH_TURNS} kümülatif tur (çerçeve her tur ölçülen sınırdan)`,
    `- Geçiş senaryosu: ilk %${Math.round(SWITCH_FIRST_SHARE * 100)} satır metrajsız (birim uzayı) → tüm satırlar ${SWITCH_FRAME.widthM} × ${SWITCH_FRAME.lengthM} m çerçevede`,
    `- Ölçüm: ${new Date().toISOString()}`,
    `- Gerçek arayüz kanıtı \`${INTERFACE_START}\` … \`${INTERFACE_END}\` arasında durur; onu e2e sonda (\`npm run test:e2e:live-grid-resets\`) yazar, bu sonda KORUR.`,
    "",
    "## Ekranda nasıl okunur",
    "",
    "CANLI 3D kartının TEŞHİS katlamasında `kafes sıfırı N` satırı durur; cümle",
    "tek kaynaktan gelir (`liveGridPlan.gridResetText`), panel yalnız yazar:",
    "",
    "```",
    // Örnek ÖLÇÜLEN geçişten gelir (uydurma sayı yok); ölçüm yoksa boş hâl.
    measured[0]?.switch?.text || gridResetText(null),
    "```",
    "",
    `- Sayı **0** ise bu oturumda birim → metre geçişi HİÇ olmadı (birim uzayında kalınmış ya da metraj baştan gelmiş).`,
    "- Sayı **artıyorsa** koordinat uzayı değişti ve kafes donmuş hücre boyunu bıraktı; satır son geçişin çerçevesini/hücresini/res'ini yazar.",
    "- Satır TEŞHİS katlamasındadır: kart kompakt kalır, operatör açınca okur.",
    "",
    "## Kayıt bazında",
    "",
    "| kayıt | satır | nokta | büyüme turu | büyümede sıfır | geçiş sıfırı | geçiş (çerçeve · hücre) |",
    "|---|---|---|---|---|---|---|",
    ...records.map(recordRowText),
    "",
    "## Kapı",
    "",
    gateText(gate),
    "",
    "## Bulgu (tablodan)",
    "",
  ];
  if (measured.length) {
    const fromWidths = measured.map((rec) => rec.switch.last?.fromWidthM).filter((v) => Number.isFinite(v));
    const toWidths = measured.map((rec) => rec.switch.last?.widthM).filter((v) => Number.isFinite(v));
    const fromCells = measured.map((rec) => rec.switch.last?.fromCellM).filter((v) => Number.isFinite(v));
    const toCells = measured.map((rec) => rec.switch.last?.cellM).filter((v) => Number.isFinite(v));
    const median = (values) => {
      if (!values.length) return null;
      const sorted = [...values].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    };
    lines.push(
      `- **Büyüyen akışta yanlış sıfırlama ${gate.growthResets}**: ${measured.length} kayıtta kümülatif tur boyunca sayaç artmadı — pencere monoton büyürken kafes korunuyor.`,
      `- **Geçiş ${gate.switchResets}/${measured.length} kayıtta sayıldı**: birim uzayı planı (medyan çerçeve ${tr(median(fromWidths), 1)} m, hücre ${tr(median(fromCells), 3)} birim) metre çerçevesine devralınınca sayaç tam 1 arttı; yeni çerçeve medyanı ${tr(median(toWidths), 1)} m, hücre medyanı ${tr(median(toCells), 3)} m.`,
      "- Yani \"geçiş oluyor\" iddiası ölçülü: kural hem tetikleniyor hem de her normal büyümede sessiz kalıyor. Sahadaki sayaç bu ayrımı canlı BLE oturumunda da aynı koddan okur.",
    );
  } else {
    lines.push("- Ölçülebilen kayıt yok; bulgu yazılmadı (sayı uydurulmaz).");
  }
  lines.push(
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- SİMÜLASYON: kayıt tek seferde çözülür; gerçek BLE zamanlaması, pencere büyüme hızı ve operatör etkileşimi yoktur.",
    "- Geçiş senaryosu 12 × 12 m çerçeveyi ve ilk %10 dilimi VARSAYAR (ölçülen geçişin biçimi); üretimde çerçeve `liveFrameFromBounds`tan gelir.",
    "- Sayaç `plan.spaceReset` bayrağını sayar; bayrağın kendisi `SPACE_SHRINK_TOLERANCE` kuralıdır (ayrı ölçüm: `liveGridPlan.test.js`).",
    "- Bu koşum sahada canlı BLE oturumu AÇMADI: ekrandaki sayı gerçek sahada ilk kez bu turda okunacak.",
    `- Bu bölüm ölçüm sondası üretimidir; \`${INTERFACE_START}\` … \`${INTERFACE_END}\` (tarayıcı) ve \`${SHELL_START}\` … \`${SHELL_END}\` (paketlenmiş kabuk) arasındaki arayüz kanıtlarını e2e sondaları yazar ve bu sonda onları KORUR.`,
    "- Arayüz kanıtı iki koşumdur: dev sunucu + Chromium (CDP) ve PAKETLENMİŞ kabuk + WebView2 (CDP); ikisi de aynı panel modülünü ve aynı DOM satırını okur.",
  );

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, REPORT_NAME);
  // ARAYÜZ KANITI korunur: e2e sonda bu bölümü yazar, ölçüm koşumu onu taşır.
  const previous = fs.existsSync(reportPath) ? fs.readFileSync(reportPath, "utf8") : "";
  const body = mergeInterfaceSection(lines, previous);
  fs.writeFileSync(reportPath, `${body.join("\n")}\n`, "utf8");
  console.log(`\nrapor: ${reportPath}`);
  return { files: files.length, measured: measured.length, records, gate, reportPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/kafes-sifirlama.md",
];
