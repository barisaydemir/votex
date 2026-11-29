/**
 * recordingStructureProbe.test.js — GERÇEK kayıtlarda 3B gövde/gömülme ölçümü (opt-in).
 *
 * Koşum: `VOTEX_RECORDING_AUDIT=1 npx vitest run scripts/recordingStructureProbe.test.js`
 *
 * Ölçülen sorular (hiçbiri eşik/parametre DEĞİŞTİRMEZ):
 *   1) GÖMÜLME BOŞLUĞU: çizilen gövdenin tepesi ölçülen yüzeyin ne kadar altında?
 *      (Madde 1 — toprak hacmi çizilmediği için seçilen gösterim: düşey kılavuz.)
 *   2) GÖVDE / AYAK İZİ UYUMU: tünel gövdesinin uzunluğu `lengthM` ile aynı mı?
 *      (Madde 3 — uçlar hücre merkezi, `lengthM` +1 hücre adımı.)
 *   3) DERİNLİK YAYILIMI: tespitin hücreleri içinde derinlik farkı ne kadar?
 *      (Madde 4 — yükseklik TÜRETİLMEDİ; önce ölçüm.)
 *   4) DELİK / BOŞLUK-İÇİ METAL: gerçek kayıtta oda (delik) ve kapsanan metal
 *      hiç oluşuyor mu? (Madde 9 — kod yolu gerçek veriyle sınanır.)
 *
 * Çıktı: `reports/kayit-analizi/gomulme-ve-govde.md`
 */

import { describe, it, expect } from "vitest";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { analyzeRecording } from "../ui/recording/recordingAnalysis.js";
import { drawnDetectionsOf } from "../ui/recording/recordingVerdict.js";
import { RECORDING_SURFACE_Y } from "../ui/recording/recordingScene.js";
import { classifyObjectShape } from "../ui/hybrid/objectShape.js";
import { buildStructureMesh, nominalHeightFor } from "../ui/hybrid/structureMeshes.js";
import { breachSpec, metalInsideRule } from "../ui/hybrid/structureDefects.js";

// `viewer/scene.invalidate` kare ister; başsız koşumda tarayıcı döngüsü yok.
globalThis.requestAnimationFrame = globalThis.requestAnimationFrame || (() => 0);

const AUDIT = process.env.VOTEX_RECORDING_AUDIT === "1";
const LIMIT = Math.max(1, Number(process.env.VOTEX_RECORDING_LIMIT) || 10);
const RECORDINGS_DIR = join(process.env.APPDATA || "", "Votex", "recordings");
const REPORT_DIR = join(process.cwd(), "reports", "kayit-analizi");
const REPORT_PATH = join(REPORT_DIR, "gomulme-ve-govde.md");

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

const median = (values) => {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
};
const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : "—");

/** Gövde yüksekliği — panel ve 3B ile AYNI kural (`nominalHeightFor`). */
function heightOfDetection(det) {
  const shape = det.shape || classifyObjectShape({
    type: det.type, widthM: det.widthM, lengthM: det.lengthM, region: det.region,
  }).shape;
  return nominalHeightFor(shape, {
    widthM: det.widthM, lengthM: det.lengthM, heightM: det.heightM ?? null,
  }).heightM;
}

/** Tespitin ayak izine düşen derinlik hücrelerinin yayılımı (tarama birimi). */
function depthSpreadOf(det, depthGrid, frame, gridRes) {
  if (!Array.isArray(depthGrid) || !(gridRes > 0)) return null;
  const spanW = Number(frame?.widthM);
  const spanL = Number(frame?.lengthM);
  if (!(spanW > 0) || !(spanL > 0)) return null;
  const x = Number(det.x);
  const z = Number(det.z);
  const halfW = (Number(det.widthM) || 0) / 2;
  const halfL = (Number(det.lengthM) || 0) / 2;
  const depths = [];
  for (const cell of depthGrid) {
    const cx = ((Number(cell.gx) + 0.5) / gridRes - 0.5) * spanW;
    const cz = ((Number(cell.gy) + 0.5) / gridRes - 0.5) * spanL;
    if (Math.abs(cx - x) > halfW || Math.abs(cz - z) > halfL) continue;
    const depth = Number(cell.depth);
    if (Number.isFinite(depth)) depths.push(depth);
  }
  if (depths.length === 0) return { cells: 0, spread: null };
  return {
    cells: depths.length,
    spread: Math.max(...depths) - Math.min(...depths),
  };
}

function report(rows) {
  const gaps = rows.flatMap((r) => r.gaps);
  const tunnels = rows.flatMap((r) => r.tunnels);
  const spreads = rows.flatMap((r) => r.spreads);
  const rooms = rows.reduce((s, r) => s + r.rooms, 0);
  const inside = rows.reduce((s, r) => s + r.inside, 0);
  const detections = rows.reduce((s, r) => s + r.detections, 0);

  const lines = [
    "# Kayıt analizi — gömülme, gövde/ayak izi, derinlik yayılımı (ölçüm)",
    "",
    `Ölçüm: ${new Date().toISOString().slice(0, 10)} · ${rows.length} gerçek kayıt · ${detections} çizilen tespit`,
    "",
    "Bu rapor hiçbir eşik/parametre DEĞİŞTİRMEZ; üretim zinciri (`analyzeRecording`)",
    "ve üretim gövde kurucusu (`buildStructureMesh`) koşar.",
    "",
    "## 1) Gömülme boşluğu — yüzey ile gövde tepesi arası",
    "",
    `Ölçülen yüzey y = ${fmt(RECORDING_SURFACE_Y, 2)} (tarama birimi); gövde tepesi = ölçülen y + gösterim yüksekliği/2.`,
    "Gövde yüzeyin altındaysa düşey kılavuz + yüzeyde ayak izi çerçevesi çizilir.",
    "Toprak HACMİ çizilmez (ölçülmemiş hacim iddiası olur).",
    "",
    `- Boşluk ölçülen tespit: **${gaps.length}** / ${detections}`,
    `- Boşluk medyan **${fmt(median(gaps))}** · en küçük **${fmt(gaps.length ? Math.min(...gaps) : null)}** · en büyük **${fmt(gaps.length ? Math.max(...gaps) : null)}** (tarama birimi)`,
    "",
    "## 2) Tünel gövdesi / ölçülen ayak izi",
    "",
    "`widthM`/`lengthM` EKSEN yayılımlarıdır (X/Z); koridor BOYU eksene düşen",
    "yayılımdır (+ BİR HÜCRE ADIMI), `x0..z1` uçları yalnız hücre MERKEZLERİDİR.",
    "Gövde eksen boyuyla çizilir; uçlar yön/merkez verir (kesit dik eksenden).",
    "",
    "| kayıt | tespit | eksen boyu | uç (segment) | gövde | bbox ekseni |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const t of tunnels) {
    lines.push(
      `| ${t.name} | #${t.index + 1} | ${fmt(t.alongM)} | ${fmt(t.segmentM)} | ${fmt(t.bodyM)} | ${fmt(t.bboxM)} |`,
    );
  }
  if (tunnels.length === 0) lines.push("| — | — | — | — | — | — |");
  lines.push(
    "",
    `- Tünel tespiti: **${tunnels.length}** · gövde = eksen boyu: **${tunnels.filter((t) => Math.abs(t.bodyM - t.alongM) < 0.005).length}**`,
    "",
    "## 3) Derinlik yayılımı (yükseklik TÜRETİLMEDİ)",
    "",
    "Tespitin ayak izine düşen `depthGrid` hücrelerinin derinlik farkı (tarama birimi).",
    "Bu, gövde YÜKSEKLİĞİ değildir: hücre derinliği tespitin yüzey noktalarının",
    "dağılımıdır. Ölçüm olmadan yükseklik türetmek eşik uydurmak olurdu.",
    "",
    `- Yayılım okunabilen tespit: **${spreads.length}** / ${detections}`,
    `- Yayılım medyan **${fmt(median(spreads))}** · p90 **${fmt(percentile(spreads, 0.9))}** · en büyük **${fmt(spreads.length ? Math.max(...spreads) : null)}**`,
    `- Aynı tespitlerin GÖSTERİM yüksekliği medyanı **${fmt(median(rows.flatMap((r) => r.heights)))}** (ölçüm değil)`,
    "",
    "**Karar:** yükseklik derinlik yayılımından türetilmedi — yayılım gövde",
    "yüksekliğinin kanıtı değil, hücre derinliği dağılımıdır; eşik yazılmadı.",
    "",
    "## 4) Delik (oda) ve boşluk-içi metal — gerçek kayıtta",
    "",
    `- Oda/boşluk biçimli tespit (delik kuralı uygulanabilir): **${rooms}**`,
    `- Bir boşluğun ayak izine düşen metal: **${inside}**`,
    "",
    rooms === 0
      ? "**Sonuç:** gerçek kayıtlarda duvarlı oda/delik tespiti oluşmadı; `breachSpec` yolu bu veriyle sınanamadı (kod değişmedi)."
      : "**Sonuç:** oda tespiti var; delik kuralı bu kayıtlarda uygulandı.",
    inside === 0
      ? "**Sonuç:** boşluk-içi metal bu kayıtlarda oluşmadı; `metalInsideRule` yolu bu veriyle sınanamadı (kod değişmedi)."
      : "**Sonuç:** kapsanan metal var; kural bu kayıtlarda çalıştı.",
    "",
    "SINIR: tespitler nesne kanıtı değildir; \"oda yok\" sahadaki oda yokluğunun",
    "kanıtı değil, bu veri kümesinde o sınıfın oluşmadığının kaydıdır.",
    "",
  );
  return lines.join("\n");
}

function percentile(values, p) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const idx = Math.min(list.length - 1, Math.max(0, Math.ceil(p * list.length) - 1));
  return list[idx];
}

describe("kayıt analizi — gövde/gömülme sondası", () => {
  it("opt-in koşumda gerçek kayıtları ölçer ve raporu yazar", async () => {
    if (!AUDIT) {
      expect(AUDIT).toBe(false);
      return;
    }
    const files = newestRecordings(RECORDINGS_DIR, LIMIT);
    expect(files.length, `kayıt bulunamadı: ${RECORDINGS_DIR}`).toBeGreaterThan(0);
    mkdirSync(REPORT_DIR, { recursive: true });

    const rows = [];
    for (const file of files) {
      const result = await analyzeRecording({ path: file.path, file: await readFileAsSupplied(file) });
      expect(result.ok, `${file.name}: ${result.reason}`).toBe(true);
      const detections = result.analysis?.detections || [];
      const groups = drawnDetectionsOf(detections, result.verdict);
      const drawn = [...groups.draw, ...groups.candidate, ...groups.strongest];
      const frame = result.analysis?.frame || null;
      const gridRes = Number(result.built?.gridRes) || 0;
      const depthGrid = result.analysis?.depth?.depthGrid || null;
      const row = {
        name: file.name,
        detections: drawn.length,
        gaps: [],
        tunnels: [],
        spreads: [],
        heights: [],
        rooms: 0,
        inside: 0,
      };
      for (const det of drawn) {
        const height = heightOfDetection(det);
        row.heights.push(height);
        const top = Number(det.y) + height / 2;
        const gap = RECORDING_SURFACE_Y - top;
        if (Number.isFinite(gap) && gap > 0) row.gaps.push(gap);
        const shape = String(det.shape || "").toLowerCase();
        if (["tombroom", "void", "room"].includes(shape) || String(det.type).toLowerCase() === "void") {
          if (breachSpec({
            shape: det.shape || "tombRoom",
            widthM: det.widthM,
            lengthM: det.lengthM,
            heightM: height,
          })) row.rooms += 1;
        }
        if (String(det.type).toLowerCase() === "tunnel" || shape === "tunnel") {
          const body = buildStructureMesh({
            shape: "tunnel",
            widthM: det.widthM,
            lengthM: det.lengthM,
            heightM: height,
            x0: det.x0, z0: det.z0, x1: det.x1, z1: det.z1,
            material: new THREE.MeshStandardMaterial(),
          });
          const size = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3());
          const horiz = Math.abs(Number(det.x1) - Number(det.x0)) >= Math.abs(Number(det.z1) - Number(det.z0));
          // Eksen boyu: `widthM`/`lengthM` EKSEN yayılımlarıdır — koridor
          // eksenine düşen ölçü (yatayda X, düşeyde Z).
          const alongM = horiz ? Number(det.widthM) : Number(det.lengthM);
          row.tunnels.push({
            name: file.name,
            index: detections.indexOf(det),
            alongM,
            segmentM: Number(body.userData?.vault?.segmentLengthM),
            bodyM: Number(body.userData?.vault?.lengthM),
            bboxM: horiz ? size.x : size.z,
          });
          expect(body.userData?.vault?.lengthM).toBeCloseTo(alongM, 6);
        }
        const spread = depthSpreadOf(det, depthGrid, frame, gridRes);
        if (spread?.spread !== null && spread?.spread !== undefined) row.spreads.push(spread.spread);
      }
      row.inside = metalInsideRule(detections).insideOf.size;
      rows.push(row);
    }
    writeFileSync(REPORT_PATH, report(rows), "utf8");
    expect(existsSync(REPORT_PATH)).toBe(true);
  }, 300_000);
});
