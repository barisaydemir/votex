/**
 * verticalSceneProbe.mjs — DİKEY GÖVDENİN GERÇEK KAYITTA ÇİZİLDİĞİNİN KANITI.
 *
 * Zincir: gerçek .bin kayıt → `pointsOf` → `planRecording` → `buildDataGrid` →
 * `analyzeLiveCells` (üretim) → her tespit için `buildStructureMesh` (üretim
 * gövde kurucusu) → sahne dökümü (JSON) + izometrik görüntü (SVG).
 *
 * Yerleşim kuralı CANLI sahnenin kendisidir: tespit `x/z` sahne uzayında,
 * dikey gövde (kuyu + dikey metal) ağzı y=0'da, diğerleri `det.y` kotasında
 * (`ui/live/liveScene.showLiveStructures`).
 *
 * Kayıt seçimi: en yeni kayıtlardan dikey gövdeli ilk kayıt (en çok dikey
 * gövde taşıyan).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import * as THREE from "three";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";
import { buildStructureMesh } from "../ui/hybrid/structureMeshes.js";
import { formatObjectCounts, formatObjectRow, objectRows } from "../ui/hybrid/objectSummary.js";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");

function filesOf(limit) {
  const dir = path.resolve(process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings"));
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.toLowerCase().endsWith(".bin")) continue;
    try {
      const stat = fs.statSync(path.join(dir, name));
      if (stat.size > 0) files.push({ file: path.join(dir, name), mtimeMs: stat.mtimeMs });
    } catch {
      // atla
    }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return files.slice(0, Math.max(1, Number(limit) || 60)).map((entry) => entry.file);
}

function chainOf(file) {
  const roles = savedRoles ? savedRoles() : null;
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return null;
  const framePlan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: framePlan?.frame ?? null, gridRes: framePlan?.gridRes });
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    sensitivity: 0.5,
  });
  if (!analysis) return null;
  return { grid, analysis };
}

/** Tespit → sahne gövdesi (CANLI kuralı: dikey gövde ağzı y=0). */
function bodyOf(det) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.6,
  });
  const mesh = buildStructureMesh({
    shape: det.shape || "unknown",
    widthM: det.widthM ?? null,
    lengthM: det.lengthM ?? null,
    heightM: det.heightM ?? null,
    material,
    metalClass: det.metalClass ?? null,
    metalSpread: det.metalSpread ?? null,
    independent: det.independent === true,
    depthM: (det.type === "shaft" || det.shape === "column") && det.depthKnown === true ? det.depth : null,
    x0: det.x0,
    z0: det.z0,
    x1: det.x1,
    z1: det.z1,
  });
  const vertical = det.type === "shaft" || det.shape === "column";
  mesh.position.set(Number(det.x) || 0, vertical ? 0 : (Number(det.y) || 0), Number(det.z) || 0);
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  return { mesh, vertical, box };
}

const fmt = (value, digits = 2) => (Number.isFinite(Number(value)) ? Number(Number(value).toFixed(digits)) : null);

/** İzometrik izdüşüm: 3B nokta → SVG piksel. */
function projector(frame, size) {
  const w = Math.max(1, Number(frame?.widthM) || 10);
  const l = Math.max(1, Number(frame?.lengthM) || 10);
  const pad = 70;
  const scale = Math.min((size.w - 2 * pad) / (w + l) * 1.35, (size.h - 2 * pad) / (w + l) * 2.1);
  const cos = Math.cos(Math.PI / 6);
  return (x, y, z) => ({
    sx: pad + size.w / 2 - pad + ((x - z) * cos * scale),
    sy: pad + 40 + ((x + z) * 0.5 * scale) + (-y) * scale * 0.85,
  });
}

function svgOf({ frame, bodies, counts, record }) {
  const size = { w: 1200, h: 820 };
  const p = projector(frame, size);
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${size.w}" height="${size.h}" viewBox="0 0 ${size.w} ${size.h}">`);
  parts.push(`<rect width="100%" height="100%" fill="#0b1020"/>`);
  parts.push(`<text x="24" y="34" fill="#e6ecff" font-family="Segoe UI, sans-serif" font-size="20">DİKEY GÖVDELER — gerçek kayıt: ${record}</text>`);
  parts.push(`<text x="24" y="58" fill="#9fb0d0" font-family="Segoe UI, sans-serif" font-size="14">${counts}</text>`);
  // Zemin ızgarası (ölçülen çerçeve).
  const halfW = (Number(frame?.widthM) || 10) / 2;
  const halfL = (Number(frame?.lengthM) || 10) / 2;
  parts.push(`<rect x="${p(-halfW, 0, -halfL).sx}" y="${p(-halfW, 0, -halfL).sy}" width="${(halfW * 2) * (p(1, 0, 0).sx - p(0, 0, 0).sx)}" height="${(halfL * 2) * (p(0, 0, 1).sy - p(0, 0, 0).sy)}" fill="none" stroke="#2a3a5c" stroke-width="1.2"/>`);
  for (let x = -halfW; x <= halfW + 0.001; x += 1) {
    const a = p(x, 0, -halfL);
    const b = p(x, 0, halfL);
    parts.push(`<line x1="${a.sx}" y1="${a.sy}" x2="${b.sx}" y2="${b.sy}" stroke="#1b2740" stroke-width="0.6"/>`);
  }
  for (let z = -halfL; z <= halfL + 0.001; z += 1) {
    const a = p(-halfW, 0, z);
    const b = p(halfW, 0, z);
    parts.push(`<line x1="${a.sx}" y1="${a.sy}" x2="${b.sx}" y2="${b.sy}" stroke="#1b2740" stroke-width="0.6"/>`);
  }
  const vertical = bodies.filter((b) => b.vertical);
  const others = bodies.filter((b) => !b.vertical);
  for (const body of others) {
    const { box, det } = body;
    const cx = (box.min.x + box.max.x) / 2;
    const cz = (box.min.z + box.max.z) / 2;
    const top = Math.max(box.min.y, box.max.y);
    const bottom = Math.min(box.min.y, box.max.y);
    const a = p(cx, top, cz);
    const b = p(cx, bottom, cz);
    parts.push(`<line x1="${a.sx}" y1="${a.sy}" x2="${b.sx}" y2="${b.sy}" stroke="#4a5568" stroke-width="2" opacity="0.5"/>`);
  }
  for (const body of vertical) {
    const { box, det } = body;
    const cx = (box.min.x + box.max.x) / 2;
    const cz = (box.min.z + box.max.z) / 2;
    const top = Math.max(box.min.y, box.max.y);
    const bottom = Math.min(box.min.y, box.max.y);
    const a = p(cx, top, cz);
    const b = p(cx, bottom, cz);
    const color = det.shape === "column" ? "#ff5c5c" : "#22c3a6";
    const rx = Math.max(3, Math.min(9, ((box.max.x - box.min.x) / 2) * (p(1, 0, 0).sx - p(0, 0, 0).sx)));
    parts.push(`<line x1="${a.sx}" y1="${a.sy}" x2="${b.sx}" y2="${b.sy}" stroke="${color}" stroke-width="3"/>`);
    parts.push(`<ellipse cx="${a.sx}" cy="${a.sy}" rx="${rx}" ry="${rx * 0.45}" fill="none" stroke="${color}" stroke-width="2"/>`);
    parts.push(`<ellipse cx="${b.sx}" cy="${b.sy}" rx="${rx}" ry="${rx * 0.45}" fill="none" stroke="${color}" stroke-width="1.4" opacity="0.8"/>`);
    if (body.first) {
      parts.push(`<text x="${a.sx + rx + 6}" y="${a.sy - 6}" fill="#ffd6d6" font-family="Segoe UI, sans-serif" font-size="12">${det.shape === "column" ? "dikey metal" : "kuyu"} · derinlik ${fmt(det.depth)} m</text>`);
    }
  }
  parts.push(`<text x="24" y="${size.h - 52}" fill="#ff5c5c" font-family="Segoe UI, sans-serif" font-size="14">kırmızı çubuk = dikey metal (yüzeyden ölçülen derinliğe) · ${vertical.filter((b) => b.det.shape === "column").length} adet</text>`);
  parts.push(`<text x="24" y="${size.h - 30}" fill="#22c3a6" font-family="Segoe UI, sans-serif" font-size="14">camgöbeği = kuyu · ${vertical.filter((b) => b.det.shape !== "column").length} adet · gri = yatay gövde · ${others.length} adet</text>`);
  parts.push(`</svg>`);
  return parts.join("\n");
}

export function buildSceneProof() {
  const files = filesOf(Number(process.env.VOTEX_VERTICAL_SCENE_ROWS || 60));
  let best = null;
  for (const file of files) {
    const result = chainOf(file);
    if (!result) continue;
    const dets = result.analysis.detections || [];
    const vertical = dets.filter((det) => det.type === "shaft" || det.shape === "column");
    if (!vertical.length) continue;
    if (!best || vertical.length > best.vertical.length) best = { file, ...result, vertical };
    if (best.vertical.length >= 6) break;
  }
  if (!best) throw new Error("dikey gövdeli gerçek kayıt bulunamadı");
  const dets = best.analysis.detections || [];
  const bodies = dets.map((det) => {
    const built = bodyOf(det);
    return {
      det,
      vertical: built.vertical,
      box: built.box,
      topM: fmt(built.box.max.y),
      bottomM: fmt(built.box.min.y),
      depthM: fmt(det.depth),
    };
  });
  const vertical = bodies.filter((b) => b.vertical);
  vertical[0].first = true;
  const { rows } = objectRows(dets);
  const counts = formatObjectCounts(rows);
  const record = path.basename(best.file);
  const dump = {
    record,
    sizeBytes: fs.statSync(best.file).size,
    frame: best.grid.frame,
    gridRes: best.grid.gridRes,
    cells: best.grid.cells.length,
    detections: dets.length,
    verticalBodies: vertical.length,
    columns: vertical.filter((b) => b.det.shape === "column").length,
    shafts: vertical.filter((b) => b.det.type === "shaft").length,
    counts,
    rows: rows
      .filter((row) => row.vertical || row.type === "shaft")
      .slice(0, 12)
      .map((row) => ({ text: formatObjectRow(row), vertical: row.vertical === true, shape: row.shape })),
    bodies: vertical.map((b) => ({
      type: b.det.type,
      shape: b.det.shape,
      x: fmt(b.det.x),
      z: fmt(b.det.z),
      widthM: b.det.widthM,
      lengthM: b.det.lengthM,
      depthM: b.depthM,
      depthKnown: b.det.depthKnown === true,
      topY: b.topM,
      bottomY: b.bottomM,
      heightM: fmt(Math.abs(b.bottomM - b.topM)),
      heightMeasured: true,
    })),
  };
  const svg = svgOf({ frame: best.grid.frame, bodies, counts, record });
  return { dump, svg, record, counts };
}
