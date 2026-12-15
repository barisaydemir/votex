#!/usr/bin/env node
/**
 * patternBadgeRateProbe.mjs — DESEN ROZETİ KAYIT OYNATIMINDA KAÇ SATIRDA GÖRÜNÜYOR?
 *
 * Soru (operatör, 2026-11-10): tespit satırındaki " · desen tutarlılığı %NN"
 * rozeti gerçek kayıt oynatımında kaç satırda çıkıyor? Tahminle cevap verilmez:
 * kayıt, panelin oynatma yolundan AYNEN geçirilir ve her karede üretim rozet
 * kuralı (`ui/live/patternFollow.js`) koşar.
 *
 * Zincir ÜRETİMİN kendisidir (ikinci bir kural yok):
 *   kayıt dosyası → `pointsFromRecordingBase64` (konumlu çözüm)
 *                 → `createRecording` (TEK seferlik seviyeleme + oynatma planı)
 *                 → kare dilimi (`recordingSlice`, plan.steps)
 *                 → `buildDataGrid` (kaydın çerçevesi + plan.gridRes — yüzeyin
 *                    oynatma yolunda yaptığı şey, `liveSurface` "recording")
 *                 → `analyzeLiveCells` (+ panel defteri)
 *                 → `followPatternConsistency` (panel rozet kuralı)
 *
 * ÖLÇÜLEN ŞEYLER (tur = oynatma karesi):
 *  - o karede rozet ALABİLECEK satır (kimlikli + bu karede ölçülmüş = taze),
 *  - bunlardan kaçında desen ÖLÇÜLEBİLDİ (korelasyon ≥3 ortak kutu) ve metin yazıldı,
 *  - oynatma boyunca rozet alan BENZERSİZ satır kimliği / benzersiz aday kimliği,
 *  - son karede (operatörün durduğu an) listedeki rozetli satır payı.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır, Vite gerekir):
 *   VOTEX_PATTERN_BADGE_AUDIT=1 npx vitest run scripts/patternBadgeRateProbe.test.js
 *   (isteğe bağlı: VOTEX_BADGE_LIMIT=3 · VOTEX_BADGE_TURNS=40 · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/desen-rozeti.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { createDetectionLedger } from "../ui/live/liveDetectionLedger.js";
import { createRecording, recordingSlice } from "../ui/live/liveRecording.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { followPatternConsistency } from "../ui/live/patternFollow.js";
import { measureChurn } from "./liveAnalysisChurnProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-sinyal");

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const share = (part, total) => (Number(total) > 0 ? round((100 * Number(part)) / Number(total), 1) : null);

/**
 * Tur satırlarından rozet özeti (SAF — sonda/test aynı hesabı okur).
 *
 * `candidates` = o karede rozet alabilecek satır (kimlikli + taze);
 * `badged` = bunlardan metni YAZILAN (desen ölçülebildi ve önceki tur eşleşti).
 * Pay `null` = ölçüm yok (`%0` YAZILMAZ: sıfır satır "hiç çıkmıyor" demek değil).
 *
 * @param {Array<{candidates:number, badged:number, rows?:number}>} turns
 */
export function badgeRate(turns) {
  const list = Array.isArray(turns) ? turns : [];
  const measured = list.filter((turn) => turn && !turn.skipped);
  const candidates = measured.reduce((sum, turn) => sum + (Number(turn.candidates) || 0), 0);
  const badged = measured.reduce((sum, turn) => sum + (Number(turn.badged) || 0), 0);
  const withCandidates = measured.filter((turn) => (Number(turn.candidates) || 0) > 0).length;
  const withBadge = measured.filter((turn) => (Number(turn.badged) || 0) > 0).length;
  const last = measured.length ? measured[measured.length - 1] : null;
  return {
    turns: measured.length,
    skipped: list.length - measured.length,
    candidates,
    badged,
    // Satır başına ölçülebilme oranı: rozetin görünme sıklığının ölçüsü.
    share: share(badged, candidates),
    turnsWithCandidates: withCandidates,
    turnsWithBadge: withBadge,
    // Tur başına: kaç karede hiç aday yok (o karede rozet SORULAMAZ).
    turnShare: share(withBadge, measured.length),
    lastRows: last ? Number(last.rows) || 0 : 0,
    lastBadged: last ? Number(last.badged) || 0 : 0,
    lastShare: last ? share(last.badged, last.rows) : null,
  };
}

/**
 * Bir kaydı panelin OYNATMA yolundan geçirip her karede rozet kuralını koşar.
 *
 * @param {string} file
 * @param {{key?:string, fieldRoles?:object, unit?:string}|null} roles
 * @param {{turns?:number, sensitivity?:number}} [options]
 */
export function measurePlaybackBadges(file, roles, { turns = 40, sensitivity = 50, points: given = null } = {}) {
  const name = path.basename(file);
  // Noktalar tarama adımında çözüldüyse dosya İKİNCİ kez çözülmez.
  const positional = Array.isArray(given)
    ? { points: given }
    : pointsFromRecordingBase64(fs.readFileSync(file).toString("base64"), {
      fieldRoles: roles?.fieldRoles ?? null,
      unit: roles?.unit ?? "cm",
    });
  const points = positional.points || [];
  // Konum reddedilen kayıtta harita yok: panelde de yüzey çizilmez, analiz ve
  // rozet doğmaz. "0 rozet" DEĞİL — bu kayıtta rozet SORULAMAZ.
  if (!points.length) {
    return { name, points: 0, skippedReason: positional.note || "konumlu nokta yok (harita çizilmez)", turns: [] };
  }
  const recording = createRecording({ points });
  const plan = recording.plan;
  const total = recording.points.length;
  const steps = Array.isArray(plan?.steps) ? plan.steps.filter((value) => Number(value) > 0) : [];
  if (!steps.length) return { name, points: total, skippedReason: "oynatma adımı yok", turns: [] };

  // Kare sayısı: plan adımları çok olabilir (48 kare) — ölçüm için eşit aralıkla
  // SEÇİLİR, ama dizinin SONU her zaman tam kayıttır (oynatma orada biter).
  const want = Math.max(2, Math.floor(Number(turns) || 40));
  const picked = [];
  if (steps.length <= want) {
    picked.push(...steps);
  } else {
    for (let i = 0; i < want - 1; i += 1) {
      picked.push(steps[Math.floor((i * (steps.length - 1)) / (want - 1))]);
    }
    picked.push(steps[steps.length - 1]);
  }
  const unique = [...new Set(picked)].sort((a, b) => a - b);

  // PANEL OYNATMA YOLU: defter oynatma başında SIFIRLANIR (`startReplay`) ve
  // sonra tüm kareler boyunca TAŞINIR.
  const ledger = createDetectionLedger();
  let previous = null;
  const turnRows = [];
  const everCandidates = new Set();
  const everBadged = new Set();
  for (const [index, played] of unique.entries()) {
    const slice = recordingSlice(recording, played);
    // `liveSurface` oynatma dalı: çerçeve kaydın planından, ızgara çözünürlüğü
    // plan.gridRes (kafes planı YOK — "measured" yolu değil).
    const built = buildDataGrid({ points: slice, frame: plan.frame, gridRes: plan.gridRes });
    const analysis = analyzeLiveCells({
      cells: built.cells,
      frame: built.frame,
      gridRes: built.gridRes,
      ledger,
      origin: built.stats?.origin ?? null,
    });
    // Rozet kuralı: panel `renderAnalysis` içinde AYNI fonksiyonu çağırır.
    const follow = followPatternConsistency({
      detections: analysis.detections,
      cells: built.cells,
      frame: built.frame,
      previous: (Number(ledger.pass) || 0) > 1 ? previous : null,
    });
    previous = follow.profiles;
    const rows = analysis.detections.length;
    const candidates = analysis.detections.filter((d) => d?.ledger?.id && d.ledger.stale !== true).length;
    const badged = follow.texts.size;
    for (const detection of analysis.detections) {
      const id = detection?.ledger?.id;
      if (!id || detection.ledger.stale === true) continue;
      everCandidates.add(id);
      if (follow.texts.has(id)) everBadged.add(id);
    }
    turnRows.push({
      turn: index + 1,
      played,
      points: slice.length,
      cells: built.cells.length,
      res: built.gridRes,
      rows,
      candidates,
      badged,
      texts: [...follow.texts.values()].slice(0, 3),
      pass: Number(ledger.pass) || 0,
    });
  }

  const summary = badgeRate(turnRows);
  return {
    name,
    points: total,
    plan: { frame: plan.frame, gridRes: plan.gridRes, steps: steps.length },
    everCandidates: everCandidates.size,
    everBadged: everBadged.size,
    everShare: share(everBadged.size, everCandidates.size),
    turns: turnRows,
    summary,
  };
}

/**
 * Ölçümü koş, raporu yaz. Dönüş ÖZET ÖLÇÜMDÜR (hüküm değil).
 * @param {{limit?:number, dir?:string, turns?:number}} [options]
 */
export function runPatternBadgeProbe({ limit: limitArg = null, dir: dirArg = null, turns = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_BADGE_LIMIT ?? 3) || 3);
  const turnCount = Math.max(2, Number(turns ?? process.env.VOTEX_BADGE_TURNS ?? 40) || 40);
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
    : [];
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null };

  // HARİTA ŞARTI: oynatmada yüzey ancak konumlu nokta varsa çizilir. Konum
  // kapısı reddeden kayıtta panel harita çizmez → analiz ve rozet de doğmaz;
  // orada "0 rozet" değil "SORULAMAZ" geçerlidir. Bu yüzden TÜM kayıtlar
  // taranır, ölçüm yalnız haritalı olanlarda koşar.
  const playable = [];
  const unplayable = [];
  for (const file of files) {
    const decoded = pointsFromRecordingBase64(fs.readFileSync(file).toString("base64"), {
      fieldRoles: roles?.fieldRoles ?? null,
      unit: roles?.unit ?? "cm",
    });
    const points = decoded.points || [];
    if (points.length) playable.push({ file, points });
    else unplayable.push({ name: path.basename(file), reason: decoded.note || "konumlu nokta yok" });
  }

  console.log(`desen rozeti · oynatma: ${files.length} kayıt tarandı · ${playable.length} haritalı · ≤${turnCount} kare · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok)"}`);
  const records = playable.slice(0, limit).map(({ file, points }) => {
    const rec = measurePlaybackBadges(file, roles, { turns: turnCount, points });
    if (rec.skippedReason) {
      console.log(`${rec.name} · SORULAMADI: ${rec.skippedReason}`);
      return rec;
    }
    const s = rec.summary;
    console.log(
      `${rec.name} · ${rec.points} nokta · ${s.turns} kare`
      + ` · aday ${s.candidates} · rozetli ${s.badged} (%${s.share ?? "—"})`
      + ` · rozetli kare ${s.turnsWithBadge}/${s.turns} (%${s.turnShare ?? "—"})`
      + ` · benzersiz ${rec.everBadged}/${rec.everCandidates} (%${rec.everShare ?? "—"})`
      + ` · son kare ${s.lastBadged}/${s.lastRows} satır`,
    );
    return rec;
  });

  const measured = records.filter((rec) => (rec.turns || []).length);
  const totalCandidates = measured.reduce((sum, rec) => sum + rec.summary.candidates, 0);
  const totalBadged = measured.reduce((sum, rec) => sum + rec.summary.badged, 0);
  const everC = measured.reduce((sum, rec) => sum + rec.everCandidates, 0);
  const everB = measured.reduce((sum, rec) => sum + rec.everBadged, 0);

  const lines = [
    "# Desen rozeti — kayıt oynatımında görünme oranı",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Kare sınırı: ≤${turnCount} · ölçüm: ${new Date().toISOString()}`,
    `- Taranan kayıt: **${files.length}** · haritalı (oynatmada yüzey çizilir): **${playable.length}** · haritasız: **${unplayable.length}**`,
    "- Zincir: `pointsFromRecordingBase64` → `createRecording` → `recordingSlice` → `buildDataGrid` → `analyzeLiveCells` → `followPatternConsistency` (üretim panelinin oynatma yolu).",
    "",
    "## Kayıt özeti",
    "",
    "| kayıt | nokta | kare | rozet adayı satır | rozetli satır | pay | rozetli kare | benzersiz rozetli/aday | son kare |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (rec.skippedReason) {
      lines.push(`| ${rec.name} | ${rec.points ?? 0} | — | — | — | — | — | — | SORULAMADI: ${rec.skippedReason} |`);
      continue;
    }
    const s = rec.summary;
    lines.push(
      `| ${rec.name} | ${rec.points} | ${s.turns}`
      + ` | ${s.candidates} | ${s.badged} | %${s.share ?? "—"}`
      + ` | ${s.turnsWithBadge}/${s.turns} (%${s.turnShare ?? "—"})`
      + ` | ${rec.everBadged}/${rec.everCandidates} (%${rec.everShare ?? "—"})`
      + ` | ${s.lastBadged}/${s.lastRows} (%${s.lastShare ?? "—"}) |`,
    );
  }
  if (unplayable.length) {
    lines.push("", "## Haritasız kayıtlar (oynatmada rozet SORULAMAZ)", "", "| kayıt | sebep |", "|---|---|");
    for (const row of unplayable) lines.push(`| ${row.name} | ${row.reason} |`);
  }
  // OYNATMA ölçülemiyorsa en yakın ÖLÇÜM: aynı kayıtlar CANLI yolda (sıra
  // ızgarası) panelde nasıl görünüyor? Bu oynatma DEĞİLDİR ve öyle etiketlenir.
  if (totalCandidates === 0) {
    const liveRows = files.slice(0, limit).map((file) => {
        const live = measureChurn(file, roles, { turns: turnCount, modes: ["karekok"], badge: true });
        return { name: live.name, run: (live.runs || []).find((run) => run.summary && run.summary.turns > 0) || null };
      });
    if (liveRows.length) {
      lines.push(
        "",
        "## Aynı kayıtlar CANLI yolda (oynatma DEĞİL) — rozet ölçümü",
        "",
        "Oynatma ölçülemediği için en yakın ölçüm: kayıt canlı akış gibi beslenir,",
        "sıra ızgarası (|B|) + canlı pencere + aynı rozet kuralı. Panelde canlı yol",
        "haritayı bu ızgaradan çizer; oynatma ise konumlu nokta ister.",
        "",
        "| kayıt | tur | rozet adayı | rozetli | pay | benzersiz rozetli/aday |",
        "|---|---|---|---|---|---|",
      );
      for (const row of liveRows) {
        const s = row.run?.summary;
        if (!s) { lines.push(`| ${row.name} | — | — | — | — | ölçülemedi |`); continue; }
        lines.push(
          `| ${row.name} | ${s.turns} | ${s.badgeCandidates} | ${s.badged}`
          + ` | %${s.badgeShare ?? "—"} | ${s.badgeEverBadged}/${s.badgeEverCandidates} |`,
        );
      }
    }
  }
  lines.push(
    "",
    "## Toplam (ölçülen kayıtlar)",
    "",
    `- Rozet adayı satır-kare: **${totalCandidates}** · rozetli: **${totalBadged}** → **%${share(totalBadged, totalCandidates) ?? "—"}**`,
    `- Benzersiz satır kimliği: aday **${everC}** · rozetli **${everB}** → **%${share(everB, everC) ?? "—"}**`,
    "",
    "## Kare tablosu (ilk ölçülen kayıt)",
    "",
    "| kare | nokta | hücre | gridRes | liste satırı | aday | rozetli | pass |",
    "|---|---|---|---|---|---|---|---|",
  );
  for (const row of measured[0]?.turns || []) {
    lines.push(
      `| ${row.turn} | ${row.played} | ${row.cells} | ${row.res} | ${row.rows} | ${row.candidates} | ${row.badged} | ${row.pass} |`,
    );
  }
  lines.push(
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Oynatma SİMÜLASYONU: kareler zamanlayıcıyla değil, plan adımlarından eşit aralıkla seçilir — 120 ms'lik kare ritmi ve operatörün duraklatması yok.",
    "- Rozet yalnız **ölçülebilen** (korelasyon ≥3 ortak kutu) ve **bu karede yeniden ölçülen** satırda doğar; korunan (bayat) satır ve kimliksiz tespit rozet almaz.",
    "- Desen ölçütü 3 kayıtta GENELLENMEDİ (0.4.525): rozet teşhis göstergesidir, nesne kanıtı değildir.",
    "- Tespitler nesne kanıtı değildir; bu rapor yalnız \"rozet kaç satırda görünüyor\" sorusunu sayar.",
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "desen-rozeti.md");
  // Bölüm blokları: sayılar JSON'dan, markdown ondan üretilir.
  const report = writeSectionsReport({
    reportPath,
    jsonPath: path.join(OUT_DIR, "desen-rozeti.json"),
    lines,
  });
  console.log(`\nrapor: ${reportPath} (${report.changed ? "tazelendi" : "değişmedi"})`);
  return {
    files: files.length,
    playable: playable.length,
    unplayable: unplayable.length,
    records,
    reportPath,
    totalCandidates,
    totalBadged,
    everCandidates: everC,
    everBadged: everB,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/desen-rozeti.md",
];
