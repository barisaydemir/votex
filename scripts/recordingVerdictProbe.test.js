/**
 * recordingVerdictProbe.test.js — GERÇEK kayıtlarda hüküm dağılımı + eşik süpürmesi (opt-in).
 *
 * Koşum: `VOTEX_RECORDING_AUDIT=1 npx vitest run scripts/recordingVerdictProbe.test.js`
 *
 * İki rapor yazar:
 *   `reports/kayit-analizi/hukum-dagilimi.md` — ÜRETİM ayarında (hassasiyet %50,
 *     ölçü toleransı `MERGE.SIZE_TOLERANCE`) tek koşum.
 *   `reports/kayit-analizi/esik-supurme.md` — hassasiyet × ölçü toleransı ızgarası.
 *
 * KURAL DEĞİŞMEZ: süpürme yalnız PARAMETRE geçirir (`recordingVerdict.sizeTolerance`,
 * `analyzeRecording.sensitivity`); üretim varsayılanları `MERGE`te kalır.
 *
 * SINIR: tespit nesne kanıtı değildir; "çiz" tekrar + onay birleşimidir, olasılık
 * değildir. Konum kapısı kaydı reddederse birim tarama sırasıdır.
 */

import { describe, it, expect } from "vitest";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { analyzeRecording } from "../ui/recording/recordingAnalysis.js";
import { drawnDetectionsOf, recordingVerdict } from "../ui/recording/recordingVerdict.js";
import { drawRecordingStructures, paintRecordingPlan } from "../ui/recording/recordingScene.js";
import { MERGE } from "../ui/live/structureMerge.js";
import { radarDepthFromPoints } from "../ui/radar/radarReplay.js";
import { sliceIntoWindows, temporalRepeats, timeWindowVerdict } from "../ui/recording/timeWindows.js";

// `viewer/scene.invalidate` kare ister; başsız koşumda tarayıcı döngüsü yok.
globalThis.requestAnimationFrame = globalThis.requestAnimationFrame || (() => 0);

const AUDIT = process.env.VOTEX_RECORDING_AUDIT === "1";
const LIMIT = Math.max(1, Number(process.env.VOTEX_RECORDING_LIMIT) || 10);
const RECORDINGS_DIR = join(process.env.APPDATA || "", "Votex", "recordings");
const REPORT_DIR = join(process.cwd(), "reports", "kayit-analizi");
const REPORT_PATH = join(REPORT_DIR, "hukum-dagilimi.md");
const SWEEP_PATH = join(REPORT_DIR, "esik-supurme.md");
const TIME_PATH = join(REPORT_DIR, "zaman-penceresi.md");

/** Süpürülen hassasiyet yüzdeleri (üretim varsayılanı %50). */
export const SWEEP_SENSITIVITIES = Object.freeze([20, 35, 50, 65, 80]);
/** Süpürülen göreli ölçü toleransları (üretim varsayılanı MERGE.SIZE_TOLERANCE). */
export const SWEEP_TOLERANCES = Object.freeze([0.1, 0.25, 0.4, 0.55]);

function newestRecordings(dir, limit) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".bin"))
    .map((name) => {
      const path = join(dir, name);
      return { name, path, mtimeMs: statSync(path).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, limit);
}

function sidecarMeta(path) {
  const metaPath = path.replace(/\.bin$/i, ".meta.json");
  if (!existsSync(metaPath)) return {};
  try {
    const raw = JSON.parse(readFileSync(metaPath, "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function reportMarkdown(rows) {
  const lines = [
    "# Kayıt analizi — hüküm dağılımı ve çizim (tek çekim · tek analiz)",
    "",
    `Ölçüm: ${new Date().toISOString().slice(0, 10)} · ${rows.length} kayıt`,
    "",
    "Kural: `recurringSizeBands` (aynı EN/BOY bandında ≥2 tespit) + tespitin kendi",
    "`tier`ı (`confirmed`) → **çiz**; yalnız biri → **aday**; ikisi de yok → **ele**.",
    "Görsel dil (`recordingStyle`): çiz dolu · aday soluk/kesikli · ele çizilmez.",
    `Üretim ayarı: hassasiyet %50 · ölçü toleransı ${MERGE.SIZE_TOLERANCE}.`,
    "Konum yoksa birim tarama sırasıdır (hücre).",
    "",
    "| kayıt | nokta | konum | tespit | çiz | aday | ele | bant | çizilen yapı | 3B nesne | 2B kutu | çekim noktası (ilk çiz) |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const r of rows) {
    lines.push(
      `| ${r.name} | ${r.points} | ${r.positionKnown ? "var" : "yok"} | ${r.total} | `
      + `${r.draw} | ${r.candidate} | ${r.drop} | ${r.bands} | ${r.drawn} | ${r.objects} | ${r.planBoxes} | `
      + `${r.firstRange || "—"} |`,
    );
  }
  const totals = rows.reduce((acc, r) => {
    acc.total += r.total;
    acc.draw += r.draw;
    acc.candidate += r.candidate;
    acc.drop += r.drop;
    acc.drawn += r.drawn;
    return acc;
  }, { total: 0, draw: 0, candidate: 0, drop: 0, drawn: 0 });
  lines.push(
    "",
    `**Toplam**: ${totals.total} tespit · ${totals.draw} çiz · ${totals.candidate} aday · `
    + `${totals.drop} ele · **${totals.drawn} yapı çizildi** (3B + 2B aynı liste).`,
    "",
  );
  return lines.join("\n");
}

function sweepMarkdown(cells, perRecording) {
  const best = pickBest(cells);
  const lines = [
    "# Kayıt analizi — eşik süpürmesi (hassasiyet × ölçü toleransı)",
    "",
    `Ölçüm: ${new Date().toISOString().slice(0, 10)} · ${new Set(perRecording.map((r) => r.name)).size} kayıt`,
    "",
    "Süpürme YALNIZ parametre geçirir; üretim kuralı ve varsayılanları",
    `(\`MERGE.SIZE_TOLERANCE\` = ${MERGE.SIZE_TOLERANCE}, hassasiyet %50) DEĞİŞMEDİ.`,
    "",
    "Seçim ölçütü (sondada yazılı): **kapsam** = en az bir \"çiz\" üreten kayıt sayısı;",
    "eşit kapsamda **oran** = çiz/toplam tespit KÜÇÜK olan (daha çok eleyen) kazanır.",
    "",
    "| hassasiyet | tolerans | tespit | çiz | aday | ele | çiz/toplam | kapsam (kayıt) |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const c of cells) {
    const mark = best && c.sensitivity === best.sensitivity && c.tolerance === best.tolerance ? " ⭐" : "";
    lines.push(
      `| %${c.sensitivity}${mark} | ${c.tolerance} | ${c.total} | ${c.draw} | ${c.candidate} | ${c.drop} | `
      + `${c.total ? (c.draw / c.total).toFixed(2) : "—"} | ${c.coverage}/${c.recordings} |`,
    );
  }
  lines.push(
    "",
    best
      ? `**Seçilen (yalnız öneri, üretime uygulanmadı):** hassasiyet %${best.sensitivity} · `
        + `tolerans ${best.tolerance} → ${best.draw} çiz / ${best.total} tespit `
        + `(${best.total ? (best.draw / best.total).toFixed(2) : "—"} oran), ${best.coverage}/${best.recordings} kayıtta kapsam.`
      : "**Seçim yok** — hiçbir ayar kapsam üretmedi.",
    "",
    `## Kayıt bazında — ${best ? `%${best.sensitivity} · t=${best.tolerance}` : "seçim yok"}`,
    "",
    "| kayıt | tespit | çiz | aday | ele |",
    "| --- | --- | --- | --- | --- |",
  );
  for (const r of perRecording) {
    lines.push(`| ${r.name} | ${r.total} | ${r.draw} | ${r.candidate} | ${r.drop} |`);
  }
  lines.push(
    "",
    "SINIR: tespitler nesne kanıtı değildir; yüksek hassasiyet tespit SAYISINI da",
    "artırır, yani \"daha çok çiz\" daha iyi eşleşme demek değildir.",
    "",
  );
  return lines.join("\n");
}

/** Zaman penceresi adayları: pencere sayısı × örtüşme. */
export const TIME_CONFIGS = Object.freeze([
  { windows: 2, overlap: 0 },
  { windows: 4, overlap: 0 },
  { windows: 8, overlap: 0 },
  { windows: 4, overlap: 0.5 },
  { windows: 8, overlap: 0.5 },
  { windows: 16, overlap: 0.5 },
]);

function timeWindowMarkdown(cells, best) {
  const lines = [
    "# Kayıt analizi — zaman penceresi değerlendirmesi (kare kare)",
    "",
    `Ölçüm: ${new Date().toISOString().slice(0, 10)} · ${cells[0]?.recordings ?? 0} kayıt`,
    "",
    "Kayıt satırları ZAMAN sırasıyla gelir; kayıt eşit satır sayılı pencerelere bölünür",
    "(örnekleme hızı sabit varsayılır — gerçek zaman damgası okunmuyor). Her pencere",
    "AYNI çerçeve/ızgara çözünürlüğüyle ayrı değerlendirilir; bir tespit kaç AYRI",
    "pencerede yeniden ölçüldüyse o kadar tekrar sayılır.",
    "",
    "Eşleştirme yeni kural değil: `sameSizeBand` (ölçü bandı) + merkez ≤ 1 hücre.",
    "Hüküm: tekrar ≥ 2 pencere + onay → **çiz**; biri → **aday**; hiçbiri → **ele**.",
    "",
    "| pencere | örtüşme | tespit | çiz | aday | kapsam (kayıt) | pencere başına tespit |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const c of cells) {
    const mark = best && c.windows === best.windows && c.overlap === best.overlap ? " ⭐" : "";
    lines.push(
      `| ${c.windows}${mark} | ${c.overlap} | ${c.total} | ${c.draw} | ${c.candidate} | `
      + `${c.coverage}/${c.recordings} | ${c.meanWindowDetections} |`,
    );
  }
  lines.push(
    "",
    best
      ? `**Seçilen (yalnız öneri, üretime uygulanmadı):** ${best.windows} pencere · `
        + `örtüşme ${best.overlap} → ${best.draw} çiz / ${best.total} tespit, `
        + `${best.coverage}/${best.recordings} kayıtta kapsam.`
      : "**Seçim yok** — hiçbir bölme zaman tekrarı üretmedi.",
    "",
    `## Kayıt bazında — ${best ? `${best.windows} pencere · örtüşme ${best.overlap}` : "seçim yok"}`,
    "",
    "| kayıt | tespit | mevcut kural çiz | zaman kuralı çiz | zaman aday | ort. tekrar |",
    "| --- | --- | --- | --- | --- | --- |",
  );
  for (const r of best?.perRecording || []) {
    lines.push(`| ${r.name} | ${r.total} | ${r.currentDraw} | ${r.timeDraw} | ${r.timeCandidate} | ${r.meanRepeat} |`);
  }
  lines.push(
    "",
    "SINIR: pencere sınırı sayı iledir; tespitler nesne kanıtı değildir.",
    "",
  );
  return lines.join("\n");
}

/** Zaman kuralı seçimi: kapsam en yüksek; eşitse çiz sayısı yüksek. */
function pickBestTime(cells) {
  let best = null;
  for (const c of cells) {
    if (c.coverage === 0) continue;
    if (!best || c.coverage > best.coverage || (c.coverage === best.coverage && c.draw > best.draw)) {
      best = c;
    }
  }
  return best;
}

/** Kapsam en yüksek; eşit kapsamda çiz/toplam oranı en küçük. */
function pickBest(cells) {
  let best = null;
  for (const c of cells) {
    if (c.coverage === 0) continue;
    const ratio = c.total ? c.draw / c.total : 1;
    const bestRatio = best && best.total ? best.draw / best.total : 1;
    if (!best || c.coverage > best.coverage
      || (c.coverage === best.coverage && ratio < bestRatio)) {
      best = c;
    }
  }
  return best;
}

async function readFileAsSupplied(file) {
  const bytes = readFileSync(file.path);
  return {
    fileName: file.name,
    base64: bytes.toString("base64"),
    bytes: bytes.length,
    totalBytes: bytes.length,
    truncated: false,
    ...sidecarMeta(file.path),
  };
}

describe("kayıt analizi sondası — gerçek kayıtlarda hüküm dağılımı", () => {
  it("opt-in koşumda kayıtları analiz eder, üretim raporu ve eşik süpürmesi yazar", async () => {
    if (!AUDIT) {
      expect(AUDIT).toBe(false);
      return;
    }
    const files = newestRecordings(RECORDINGS_DIR, LIMIT);
    expect(files.length, `kayıt bulunamadı: ${RECORDINGS_DIR}`).toBeGreaterThan(0);
    mkdirSync(REPORT_DIR, { recursive: true });

    // ── 1) ÜRETİM ayarıyla tek koşum ───────────────────────────────
    const rows = [];
    for (const file of files) {
      const result = await analyzeRecording({ path: file.path, file: await readFileAsSupplied(file) });
      expect(result.ok, `${file.name}: ${result.reason}`).toBe(true);
      const groups = drawnDetectionsOf(result.analysis?.detections || [], result.verdict);
      const poolSizeM = Math.max(
        Number(result.analysis?.frame?.widthM) || 0,
        Number(result.analysis?.frame?.lengthM) || 0,
        30,
      );
      const drawn = drawRecordingStructures(groups, { scene: new THREE.Scene(), poolSizeM });
      const plan = paintRecordingPlan({ width: 360, height: 240 }, groups, {
        ctx: { clearRect() {}, fillRect() {}, strokeRect() {} },
      });
      rows.push({
        name: file.name,
        points: Number(result.points) || 0,
        positionKnown: result.positionKnown === true,
        total: result.verdict.counts.total,
        draw: result.verdict.counts.draw,
        candidate: result.verdict.counts.candidate,
        drop: result.verdict.counts.drop,
        bands: result.verdict.counts.bands,
        drawn: drawn.drawn,
        objects: drawn.objects,
        planBoxes: plan.drawn,
        // Çekim noktasına uzaklık/yön: ilk "çiz" satırının metni (yoksa tire).
        // Nokta taranan alanın dışındaysa raporda da işaretlenir.
        firstRange: (() => {
          const row = result.verdict.rows.find((item) => item.verdict === "draw");
          if (!row?.rangeText) return "";
          const o = result.captureOrigin;
          // Noktanın yeri + alan içi/dışı raporda görünsün (uzaklığın ölçeği).
          const at = o ? `(${Number(o.x.toFixed(2))} · ${Number(o.z.toFixed(2))}) → ` : "";
          const outside = o?.inside === false ? " · alan dışı" : "";
          return `${at}${row.rangeText}${outside}`;
        })(),
      });
    }
    writeFileSync(REPORT_PATH, reportMarkdown(rows), "utf8");
    for (const row of rows) expect(row.planBoxes).toBe(row.drawn);

    // ── 2) EŞİK SÜPÜRMESİ: hassasiyet × ölçü toleransı ────────────
    const supplied = await Promise.all(files.map(readFileAsSupplied));
    const cells = [];
    const perRecordingByKey = new Map();
    for (const sensitivity of SWEEP_SENSITIVITIES) {
      const analyses = [];
      for (let i = 0; i < files.length; i += 1) {
        const result = await analyzeRecording({
          path: files[i].path,
          file: supplied[i],
          sensitivity,
        });
        expect(result.ok, `${files[i].name} @%${sensitivity}: ${result.reason}`).toBe(true);
        analyses.push({ name: files[i].name, detections: result.analysis?.detections || [] });
      }
      for (const tolerance of SWEEP_TOLERANCES) {
        const cell = {
          sensitivity,
          tolerance,
          total: 0,
          draw: 0,
          candidate: 0,
          drop: 0,
          coverage: 0,
          recordings: files.length,
        };
        const perRecording = [];
        for (const a of analyses) {
          const verdict = recordingVerdict({ detections: a.detections, sizeTolerance: tolerance });
          const c = verdict.counts;
          cell.total += c.total;
          cell.draw += c.draw;
          cell.candidate += c.candidate;
          cell.drop += c.drop;
          if (c.draw > 0) cell.coverage += 1;
          perRecording.push({ name: a.name, total: c.total, draw: c.draw, candidate: c.candidate, drop: c.drop });
        }
        cells.push(cell);
        perRecordingByKey.set(`${sensitivity}:${tolerance}`, perRecording);
      }
    }
    const best = pickBest(cells);
    expect(cells.length).toBe(SWEEP_SENSITIVITIES.length * SWEEP_TOLERANCES.length);
    writeFileSync(
      SWEEP_PATH,
      sweepMarkdown(cells, best ? perRecordingByKey.get(`${best.sensitivity}:${best.tolerance}`) : []),
      "utf8",
    );

    // Üretim varsayılanı DEĞİŞMEDİ: parametresiz hüküm, üretim toleransıyla aynı.
    const sample = rows.length ? (await analyzeRecording({ path: files[0].path, file: supplied[0] })) : null;
    if (sample?.ok) {
      const dets = sample.analysis?.detections || [];
      expect(recordingVerdict({ detections: dets }).counts)
        .toEqual(recordingVerdict({ detections: dets, sizeTolerance: MERGE.SIZE_TOLERANCE }).counts);
    }
    expect(existsSync(REPORT_PATH)).toBe(true);
    expect(existsSync(SWEEP_PATH)).toBe(true);

    // ── 3) ZAMAN PENCERESİ: kare kare değerlendirme (bölme süpürmesi) ──
    const timeCells = [];
    for (const cfg of TIME_CONFIGS) {
      const cell = {
        windows: cfg.windows,
        overlap: cfg.overlap,
        total: 0,
        draw: 0,
        candidate: 0,
        coverage: 0,
        recordings: files.length,
        meanWindowDetections: 0,
        perRecording: [],
      };
      let windowDet = 0;
      let windowCount = 0;
      for (let i = 0; i < files.length; i += 1) {
        const result = await analyzeRecording({ path: files[i].path, file: supplied[i] });
        expect(result.ok, `${files[i].name}: ${result.reason}`).toBe(true);
        const detections = result.analysis?.detections || [];
        const rec = result.recording;
        const geometry = rec?.points?.length ? rec.points : (rec?.radarPoints || []);
        const frame = result.built?.frame || null;
        const gridRes = result.built?.gridRes || 0;
        const cellStepM = frame && gridRes > 0
          ? ((Number(frame.widthM) + Number(frame.lengthM)) / 2) / gridRes
          : 0;
        const windows = sliceIntoWindows(geometry, cfg.windows, { overlap: cfg.overlap });
        const perWindow = windows.map((chunk) => (
          radarDepthFromPoints({ points: chunk, frame, gridRes }).analysis?.detections || []
        ));
        windowDet += perWindow.reduce((s, list) => s + list.length, 0);
        windowCount += windows.length;
        const repeats = temporalRepeats(detections, perWindow, { maxCenterM: cellStepM });
        const time = timeWindowVerdict({ detections, repeats });
        cell.total += detections.length;
        cell.draw += time.counts.draw;
        cell.candidate += time.counts.candidate;
        if (time.counts.draw > 0) cell.coverage += 1;
        cell.perRecording.push({
          name: files[i].name,
          total: detections.length,
          currentDraw: result.verdict.counts.draw,
          timeDraw: time.counts.draw,
          timeCandidate: time.counts.candidate,
          meanRepeat: repeats.length
            ? Number((repeats.reduce((s, r) => s + r.repeat, 0) / repeats.length).toFixed(2))
            : 0,
        });
      }
      cell.meanWindowDetections = windowCount ? Number((windowDet / windowCount).toFixed(2)) : 0;
      timeCells.push(cell);
    }
    // TEŞHİS: ölçü bandı şartı kaldırılırsa (yalnız merkez ≤ 2 hücre) pencere
    // tekrarı oluşuyor mu? 0 kalırsa sebep "band" değil, yeniden tarama yok.
    let centerOnlyRepeat = 0;
    for (let i = 0; i < files.length; i += 1) {
      const result = await analyzeRecording({ path: files[i].path, file: supplied[i] });
      const detections = result.analysis?.detections || [];
      const rec = result.recording;
      const geometry = rec?.points?.length ? rec.points : (rec?.radarPoints || []);
      const frame = result.built?.frame || null;
      const gridRes = result.built?.gridRes || 0;
      const cellStepM = frame && gridRes > 0
        ? ((Number(frame.widthM) + Number(frame.lengthM)) / 2) / gridRes
        : 0;
      const windows = sliceIntoWindows(geometry, 8, { overlap: 0.5 });
      const perWindow = windows.map((chunk) => (
        radarDepthFromPoints({ points: chunk, frame, gridRes }).analysis?.detections || []
      ));
      const repeats = temporalRepeats(detections, perWindow, {
        maxCenterM: cellStepM * 2,
        requireBand: false,
      });
      centerOnlyRepeat += repeats.filter((r) => r.repeat >= 2).length;
    }
    writeFileSync(
      TIME_PATH,
      `${timeWindowMarkdown(timeCells, pickBestTime(timeCells))}\n`
      + `**Teşhis — ölçü şartı kaldırıldı (merkez ≤ 2 hücre, 8 pencere / 0.5):** `
      + `${centerOnlyRepeat} tespit ≥2 pencerede tekrarlandı.\n`,
      "utf8",
    );
    expect(existsSync(TIME_PATH)).toBe(true);
  }, 300_000);
});
