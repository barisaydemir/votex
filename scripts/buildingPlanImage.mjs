#!/usr/bin/env node
/**
 * buildingPlanImage.mjs — üretim çiziminin PLAN GÖRSELİ (tek kayıt).
 *
 * Amaç: "düzeltmeden sonra çizim gerçekten doğru görünüyor mu?" sorusunu
 * kullanıcının gözüyle yanıtlamak. Üretim zinciri koşar
 * (kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells`)
 * ve SON turun çizimini SVG olarak yazar:
 *   - hücreler manyetik değerle (gri-mavi ölçek),
 *   - METAL kırmızı kare,
 *   - MANYETİK İZ gri kesikli çerçeve (yapı DEĞİL),
 *   - DOĞRULANMIŞ yapı (varsa) yeşil dolgu + etiket.
 * Renkler üretim paletinden (`structureMeshes.STRUCTURE_COLORS`).
 *
 * ÇALIŞTIRMA: `npx vitest run scripts/buildingPlanImage.test.js`
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { STRUCTURE_COLORS } from "../ui/hybrid/structureMeshes.js";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
export const PLAN_SVG = path.join(ROOT, "reports", "canli-bina", "plan.svg");

const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const hex = (value) => `#${(Number(value) >>> 0).toString(16).padStart(6, "0").slice(-6)}`;

/** Tek kaydın son turunu üretim zincirinden geçirip plan verisi döndürür. */
export function planOfRecord(file, sensitivity = 50) {
  const { source, points } = pointsOf(file, savedRoles());
  if (!points.length) throw new Error("nokta yok");
  const framePlan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: framePlan?.frame ?? null, gridRes: framePlan?.gridRes });
  const analysis = analyzeLiveCells({ cells: grid.cells, frame: grid.frame, gridRes: grid.gridRes, sensitivity });
  return { name: path.basename(file), grid, detections: analysis.detections || [] };
}

/** Üretim sınıflarını SVG'ye çizer (tek kaynak: tespit `type` alanı). */
export function renderPlanSvg({ name, grid, detections }, size = 900) {
  const pad = 48;
  const height = size + 84; // alt lejant şeridi (görselde kırpılmasın)
  const inner = size - pad * 2;
  const frame = grid.frame || {};
  const widthM = Number(frame.widthM) || 1;
  const lengthM = Number(frame.lengthM) || 1;
  const res = Number(grid.gridRes) || 24;
  const stepX = inner / res;
  const stepY = inner / res;
  const valueOf = (cell) => (Number.isFinite(Number(cell?.magnetic)) ? Number(cell.magnetic) : 0);
  const values = grid.cells.map(valueOf);
  const sorted = [...values].sort((a, b) => a - b);
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)))] ?? 0;
  const lo = q(0.02);
  const hi = q(0.98);
  const colorOf = (value) => {
    const t = hi > lo ? Math.min(1, Math.max(0, (value - lo) / (hi - lo))) : 0.5;
    const from = [236, 239, 244];
    const to = [42, 60, 92];
    const mix = from.map((c, i) => Math.round(c + (to[i] - c) * t));
    return `rgb(${mix[0]},${mix[1]},${mix[2]})`;
  };
  const types = detections.reduce((acc, det) => {
    const key = String(det?.type || "other");
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${height}" viewBox="0 0 ${size} ${height}" font-family="Segoe UI, sans-serif">`);
  parts.push(`<rect width="${size}" height="${height}" fill="#ffffff"/>`);
  parts.push(`<text x="${pad}" y="26" font-size="16" font-weight="600" fill="#1f2937">ÜRETİM ÇİZİMİ — son tur plan (${esc(name)})</text>`);
  parts.push(`<text x="${pad}" y="42" font-size="11" fill="#4b5563">çerçeve ${widthM.toFixed(1)} × ${lengthM.toFixed(1)} m · ızgara ${res}×${res} · hassasiyet %50</text>`);
  parts.push(`<rect x="${pad}" y="${pad}" width="${inner}" height="${inner}" fill="#eef1f6" stroke="#111827" stroke-width="1.5"/>`);
  for (const cell of grid.cells) {
    const gx = Number(cell.gx);
    const gy = Number(cell.gy);
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) continue;
    parts.push(`<rect x="${(pad + gx * stepX).toFixed(2)}" y="${(pad + gy * stepY).toFixed(2)}" width="${stepX.toFixed(2)}" height="${stepY.toFixed(2)}" fill="${colorOf(valueOf(cell))}"/>`);
  }
  // Tespitler: ölçülen ayak izi kutusu (gx/gy aralığı tespit merkezinden ± ölçü).
  const boxOf = (det) => {
    const x = Number(det.x);
    const z = Number(det.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const w = Number(det.widthM) || 0;
    const l = Number(det.lengthM) || 0;
    const px = pad + ((x + widthM / 2) / widthM) * inner;
    const py = pad + ((z + lengthM / 2) / lengthM) * inner;
    // Çerçeve dışına taşan ölçü kutusu çizim alanına kırpılır (görsel yanıltmasın).
    const bw = Math.max(6, (w / widthM) * inner);
    const bh = Math.max(6, (l / lengthM) * inner);
    const left = Math.min(pad + inner - 6, Math.max(pad, px - bw / 2));
    const top = Math.min(pad + inner - 6, Math.max(pad, py - bh / 2));
    return {
      x: left,
      y: top,
      w: Math.min(bw, pad + inner - left),
      h: Math.min(bh, pad + inner - top),
    };
  };
  for (const det of detections) {
    const type = String(det?.type);
    if (type !== "trace" && type !== "metal" && type !== "tunnel" && type !== "void" && type !== "chamber") continue;
    const box = boxOf(det);
    if (!box) continue;
    const color = hex(STRUCTURE_COLORS[type] ?? 0x94a3b8);
    if (type === "metal") {
      parts.push(`<rect x="${box.x.toFixed(1)}" y="${box.y.toFixed(1)}" width="${box.w.toFixed(1)}" height="${box.h.toFixed(1)}" fill="none" stroke="${color}" stroke-width="1.5"/>`);
    } else if (type === "trace") {
      parts.push(`<rect x="${box.x.toFixed(1)}" y="${box.y.toFixed(1)}" width="${box.w.toFixed(1)}" height="${box.h.toFixed(1)}" fill="none" stroke="${color}" stroke-width="1.5" stroke-dasharray="5 4"/>`);
    } else {
      parts.push(`<rect x="${box.x.toFixed(1)}" y="${box.y.toFixed(1)}" width="${box.w.toFixed(1)}" height="${box.h.toFixed(1)}" fill="${color}" fill-opacity="0.25" stroke="${color}" stroke-width="2"/>`);
      parts.push(`<text x="${(box.x + 4).toFixed(1)}" y="${(box.y + 13).toFixed(1)}" font-size="10" fill="${color}">${esc(type.toUpperCase())}</text>`);
    }
  }
  const legend = [
    ["metal", "metal (donatı)"],
    ["trace", "manyetik iz — yapı doğrulanmadı"],
    ["tunnel", "tünel (doğrulanmış)"],
    ["void", "boşluk (doğrulanmış)"],
    ["chamber", "oda (doğrulanmış)"],
  ];
  parts.push(`<text x="${pad}" y="${size - 12}" font-size="11" fill="#111827">Zemin: tarama çerçevesi (prizma taraması) — bina konturu değil · Sınıf sayımı: ${esc(Object.entries(types).map(([k, v]) => `${k} ${v}`).join(" · ") || "tespit yok")}</text>`);
  let y = size + 10;
  for (const [key, label] of legend) {
    parts.push(`<rect x="${pad}" y="${y - 7}" width="14" height="10" fill="none" stroke="${hex(STRUCTURE_COLORS[key] ?? 0x94a3b8)}" stroke-width="1.5"${key === "trace" ? ' stroke-dasharray="4 3"' : ""}/>`);
    parts.push(`<text x="${pad + 20}" y="${y + 2}" font-size="10" fill="#374151">${esc(label)}</text>`);
    y += 14;
  }
  parts.push(`<text x="${size - pad}" y="${height - 8}" font-size="9" fill="#6b7280" text-anchor="end">kaynak: üretim zinciri · analyzeLiveCells</text>`);
  parts.push("</svg>");
  return parts.join("\n");
}

export function writePlanSvg(file, { outPath = PLAN_SVG, size = 900 } = {}) {
  const plan = planOfRecord(file);
  const svg = renderPlanSvg(plan, size);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${svg}\n`, "utf-8");
  return { plan, svg, outPath };
}

export const RECORD_DIR = path.resolve(process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings"));
