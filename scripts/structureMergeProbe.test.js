/**
 * structureMergeProbe.test.js — GERÇEK kayıtta birleşik boşluk katmanı.
 *
 * Operatör sorusu: "tekrar eden EN/BOY/derinlikten gerçek forma yakın gövde
 * çıkıyor mu, giriş adayı ölçülüyor mu?" Betik ÜRETİM zincirini çağırır, ikinci
 * bir tespit/birleştirme kuralı yazmaz:
 *
 *   nokta  → `liveStream.pointsFromRecordingBase64` (konum kapısı, kayıtlı roller)
 *   ızgara → `dataGrid.buildDataGrid`
 *   analiz → `liveAnalysis.analyzeLiveCells` (birleşik gövde + çıkıntı/giriş dâhil)
 *
 * KONTROL: aynı hücre geometrisi, DEĞERLERİ karıştırılmış ızgara. Karıştırılmış
 * değer de birleşik gövde üretiyorsa gövde sinyalden değil ızgara geometrisinden
 * doğuyor demektir — sayı o zaman "kanıt" diye sunulmaz (rapor hüküm vermez).
 *
 * Opt-in (gerçek kayıt okur):
 *   VOTEX_STRUCTURE_MERGE_AUDIT=1 npx vitest run scripts/structureMergeProbe.test.js
 * Çıktı: reports/birlesik-bosluk/latest.md
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appData = process.env.APPDATA || "";
const RUN = process.env.VOTEX_STRUCTURE_MERGE_AUDIT === "1";
const LIMIT = Math.max(1, Number(process.env.VOTEX_MERGE_LIMIT || 4));
const DIR = process.env.VOTEX_RECORD_DIR || path.join(appData, "Votex", "recordings");
const OUT_DIR = path.join(root, "reports", "birlesik-bosluk");

/** Uygulamanın KAYITLI alan eşlemesi (probe kendi eşlemesini uydurmaz). */
function savedRoles() {
  try {
    const file = path.join(appData, "Votex", "settings.json");
    if (!fs.existsSync(file)) return null;
    const settings = JSON.parse(fs.readFileSync(file, "utf8"));
    const roles = settings.deviceFieldRoles || {};
    const profiles = settings.deviceProfiles || {};
    const key = Object.keys(roles)[0] || null;
    if (!key || !roles[key] || typeof roles[key] !== "object") return null;
    return { key, fieldRoles: roles[key], unit: String(profiles[key]?.unit || "cm") };
  } catch {
    return null;
  }
}

function recordings() {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR)
    .filter((name) => name.endsWith(".bin"))
    .map((name) => path.join(DIR, name))
    .filter((file) => {
      try { return fs.statSync(file).size > 0; } catch { return false; }
    })
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    .slice(0, LIMIT);
}

/** Deterministik karıştırma (kontrol grubu). */
export function shuffled(values, seed = 20261108) {
  const list = [...values];
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function analyzePoints(points) {
  const grid = buildDataGrid({ points, frame: null });
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    origin: grid.stats?.origin || null,
  });
  return analysis;
}

function analyzeControl(points) {
  const grid = buildDataGrid({ points, frame: null });
  const values = shuffled(grid.cells.map((cell) => cell.magnetic));
  const cells = grid.cells.map((cell, index) => ({ ...cell, magnetic: values[index], nT: values[index] }));
  return analyzeLiveCells({
    cells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    origin: grid.stats?.origin || null,
  });
}

function summary(analysis) {
  const bodies = analysis.bodies || [];
  const voids = (analysis.detections || []).filter((det) => det.type === "void");
  return {
    cells: analysis.cells,
    voids: voids.length,
    bodies: bodies.length,
    members: bodies.reduce((sum, body) => sum + (body.memberCount || 0), 0),
    entrances: bodies.filter((body) => body.entrance && Number.isFinite(Number(body.entrance.x))).length,
    shapes: [...new Set(bodies.map((body) => body.shapeLabel || body.shape).filter(Boolean))],
    note: analysis.mergeNote,
  };
}

describe.skipIf(!RUN)("birleşik boşluk — gerçek kayıt ölçümü", () => {
  it("kayıtları üretim zincirinden geçirir ve kontrolle birlikte raporlar", () => {
    const roles = savedRoles();
    expect(roles, "kayıtlı alan eşlemesi yok — ölçüm yapılamaz").toBeTruthy();
    const files = recordings();
    expect(files.length, `kayıt yok: ${DIR}`).toBeGreaterThan(0);

    const rows = [];
    for (const file of files) {
      const name = path.basename(file);
      let points = [];
      try {
        const base64 = fs.readFileSync(file).toString("base64");
        points = pointsFromRecordingBase64(base64, { fieldRoles: roles.fieldRoles, unit: roles.unit }).points || [];
      } catch (error) {
        rows.push({ name, error: String(error.message || error) });
        continue;
      }
      if (!points.length) {
        rows.push({ name, error: "nokta yok (konum kapısı veri döndürmedi)" });
        continue;
      }
      const real = summary(analyzePoints(points));
      const control = summary(analyzeControl(points));
      rows.push({ name, real, control });
      console.log(`${name} · hücre ${real.cells}`);
      console.log(`   gerçek  : boşluk ${real.voids} · birleşik ${real.bodies} (üye ${real.members}) · giriş ${real.entrances} · ${real.shapes.join(", ") || "biçim yok"} · ${real.note}`);
      console.log(`   kontrol : boşluk ${control.voids} · birleşik ${control.bodies} (üye ${control.members}) · giriş ${control.entrances}`);
    }

    const lines = [
      "# Birleşik boşluk katmanı — gerçek kayıt ölçümü",
      "",
      `- Kayıt klasörü: \`${DIR}\``,
      `- Alan eşlemesi: \`${roles.key}\` (kayıtlı roller, uygulamanın gördüğü eşleme)`,
      `- Ölçüm: ${new Date().toISOString()}`,
      "",
      "| kayıt | hücre | gerçek boşluk | gerçek birleşik | üye | giriş adayı | biçim | kontrol birleşik | kontrol giriş |",
      "|---|---|---|---|---|---|---|---|---|",
    ];
    for (const row of rows) {
      if (row.error) {
        lines.push(`| ${row.name} | — | ölçülemedi: ${row.error} | — | — | — | — | — | — |`);
        continue;
      }
      const { real, control } = row;
      lines.push(`| ${row.name} | ${real.cells} | ${real.voids} | ${real.bodies} | ${real.members} | ${real.entrances} | ${real.shapes.join(", ") || "—"} | ${control.bodies} | ${control.entrances} |`);
    }
    lines.push("");
    lines.push("**Okuma kuralı**: birleşik gövde SAYISI tek başına kanıt değildir; kontrol (karıştırılmış değer) gerçeği geçiyorsa sayı ızgara geometrisinden doğuyor demektir. Bu rapor hüküm vermez, `structureMerge` eşiklerini ölçmek için zemin verir.");
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(path.join(OUT_DIR, "latest.md"), `${lines.join("\n")}\n`, "utf8");
    expect(rows.length).toBeGreaterThan(0);
  });
});
