/**
 * liveAssembly.js — CANLI ANALİZ İÇİN MONTAJ KÖPRÜSÜ.
 *
 * Tek yer: ekrandaki hücreler + tespitler → parçalar → geçme → tarifler.
 * `analyzeLiveCells` bunu bir kez çağırır; panel ve sahne AYNI sonucu okur
 * (ikinci montaj yolu yazma).
 *
 * Eşikler: tohum analizden (`seedZ`), geçme eşikleri `structureAssembly`
 * sabitlerinden (fikstürle ölçüldü). Burada yeni sayı yok.
 */

import { computeGridStats } from "../hybrid/structureTiers.js";
import { buildStructureParts } from "../hybrid/structureParts.js";
import { assembleWalls, assemblyNoteText } from "../hybrid/structureAssembly.js";
import { assemblyBodySpecs } from "../hybrid/structureGrammar.js";
import { buildOccupancyVoxels, occupancySummary } from "../hybrid/occupancyGrid.js";

/**
 * @param {{cells?:Array, gridRes?:number, frame?:object|null,
 *   depthGrid?:Array|null, detections?:Array, seedZ?:number}} input
 * @returns {object} montaj + gösterim tarifleri + kısa not
 */
export function assembleStructures({
  cells = [],
  gridRes = 0,
  frame = null,
  depthGrid = null,
  detections = [],
  seedZ = 1.75,
} = {}) {
  const list = Array.isArray(cells) ? cells : [];
  const stats = computeGridStats(list);
  const parts = buildStructureParts({
    cells: list,
    gridRes,
    stats,
    seedZ,
    frame,
    depthGrid,
    detections,
  });
  const assembly = assembleWalls({ walls: parts.walls, gridRes, frame, cells: list, stats });
  // DOLULUK VOKSELİ: aynı hücrelerden oy sayar (serbest biçim yedeği).
  // Kapalı bileşen iddiası buradan GELMEZ; yalnız ölçülen doluluk sayılır.
  const voxelGrid = buildOccupancyVoxels({
    cells: list,
    frame,
    gridRes,
    stats,
    seedZ,
    depthGrid,
  });
  const { specs, counts } = assemblyBodySpecs(assembly, { frame });
  return {
    ...assembly,
    // Ölçüm sondası eşik süpürmesi için HAM parçaları okur (ikinci parça
    // üretimi yok; aynı ölçümden gelir).
    parts,
    stats,
    specs,
    bodyCounts: counts,
    partCounts: {
      walls: parts.walls.length,
      surfaces: parts.surfaces.length,
      voids: parts.voids.length,
    },
    // Serbest biçim yedeği: oy sayan doluluk vokseli (aynı ölçümden).
    occupancy: {
      ...occupancySummary(voxelGrid),
      grid: voxelGrid,
    },
    note: assemblyNoteText(assembly.counts),
  };
}
