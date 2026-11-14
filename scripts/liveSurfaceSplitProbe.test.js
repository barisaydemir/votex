import { describe, expect, it } from "vitest";
import * as THREE from "three";

import { LIVE_SURFACE_NAME, liveSceneGroup, updateLiveScene } from "../ui/live/liveScene.js";
import {
  SPLIT,
  columnBlocks,
  columnProfile,
  drawnObjects,
  measureSplit,
  recordings,
  runSplitAudit,
  splitSignature,
  surfaceExtent,
} from "./liveSurfaceSplitProbe.mjs";

/** Sütun başına 1 hücre koyan yardımcı (satır profili de dolu). */
function cellsFor(columns, res = 12) {
  const cells = [];
  for (const gx of columns) {
    for (let gy = 0; gy < res; gy += 1) {
      cells.push({ gx, gy, x: (gx + 0.5) / res, y: (gy + 0.5) / res, magnetic: 10 + gy });
    }
  }
  return cells;
}

describe("sütun profili / bloklar", () => {
  it("ızgara çözünürlüğü yoksa profil YOK (uydurma bölme yok)", () => {
    expect(columnProfile([], 0)).toBeNull();
    expect(columnProfile([{ gx: 1, gy: 1 }], 0)).toBeNull();
  });

  it("tek blok: soldan sağa dolu sütunlar arasında boşluk yok", () => {
    const profile = columnProfile(cellsFor([2, 3, 4]), 12);
    const model = columnBlocks(profile.cols);
    expect(model.blocks).toHaveLength(1);
    expect(model.gaps).toHaveLength(0);
    expect(model.span).toBe(3);
  });

  it("iki blok: ortada 3 sütunluk boşluk bant olarak okunur", () => {
    const profile = columnProfile(cellsFor([1, 2, 6, 7]), 12);
    const model = columnBlocks(profile.cols);
    expect(model.blocks).toHaveLength(2);
    expect(model.gaps).toEqual([{ from: 3, to: 5, cols: 3 }]);
  });

  it("baştaki/sondaki boş sütunlar BANT sayılmaz (harita kenarı kesik değil)", () => {
    const profile = columnProfile(cellsFor([4, 5]), 12);
    const model = columnBlocks(profile.cols);
    expect(model.first).toBe(4);
    expect(model.last).toBe(5);
    expect(model.gaps).toHaveLength(0);
  });
});

describe("iki-yarım imzası", () => {
  it("gerçekten ikiye ayrılmış harita imzayı TUTAR", () => {
    const cells = cellsFor([1, 2, 7, 8]);
    const out = splitSignature({ cells, gridRes: 12 });
    expect(out.blocks).toBe(2);
    expect(out.gapCols).toBe(4);
    expect(out.blockShares).toEqual([0.5, 0.5]);
    expect(out.twoHalves).toBe(true);
  });

  it("boşluk bandı eşiğin altındaysa iki yarım DENMEZ", () => {
    const cells = cellsFor([1, 2, 3, 5, 6, 7]); // tek sütunluk boşluk
    const out = splitSignature({ cells, gridRes: 12 });
    expect(out.blocks).toBe(2);
    expect(out.gapCols).toBe(1);
    expect(out.twoHalves).toBe(false);
    expect(out.reason).toContain("boşluk bandı yok");
  });

  it("bloklardan biri çok küçükse iki yarım DENMEZ (kenar seyrekliği)", () => {
    const cells = cellsFor([0, 4, 5, 6, 7, 8, 9, 10, 11]);
    const out = splitSignature({ cells, gridRes: 12 });
    expect(out.blocks).toBe(2);
    expect(out.twoHalves).toBe(false);
    expect(out.reason).toContain("blok payı küçük");
  });

  it("bandın ortasına hücre girerse bant KÜÇÜLÜR, imza tutmaz", () => {
    const cells = cellsFor([1, 2, 7, 8]);
    // Bant sütununa tek hücre: bant ikiye bölünür (iki blok değil ÜÇ blok).
    cells.push({ gx: 4, gy: 3, x: 4.5 / 12, y: 3.5 / 12, magnetic: 9 });
    const out = splitSignature({ cells, gridRes: 12 });
    expect(out.blocks).toBeGreaterThan(2);
    expect(out.twoHalves).toBe(false);
  });

  it("dolu sütun yoksa hüküm verilmez (uydurma 'iki yarım' yok)", () => {
    const out = splitSignature({ cells: [], gridRes: 12 });
    expect(out.blocks).toBe(0);
    expect(out.twoHalves).toBe(false);
    expect(out.reason).toBe("dolu sütun yok");
  });
});

describe("çizilen yüzeyin sınırları", () => {
  it("yüzey yoksa ölçüm YOK (uydurma kutu yazılmaz)", () => {
    expect(surfaceExtent(new THREE.Scene())).toBeNull();
  });

  it("tazeleme İDEMPOTENT: sahneye ikinci kez çizilince yüzey çoğalmaz", () => {
    const scene = new THREE.Scene();
    const frame = { widthM: 10, lengthM: 8 };
    // İki farklı değer şart: tek değerde gösterim aralığı 0 olur ve yüzey
    // hiç kurulmaz (o durumda "çoğaldı mı" sorusu da yoktur).
    const cells = [
      { gx: 0, gy: 0, x: 0.05, y: 0.05, magnetic: 10 },
      { gx: 9, gy: 9, x: 0.95, y: 0.95, magnetic: 30 },
    ];
    updateLiveScene(scene, { cells, frame, gridRes: 10 });
    updateLiveScene(scene, { cells, frame, gridRes: 10 });
    const drawn = drawnObjects(scene);
    expect(drawn.surfaces).toBe(1);
    expect(drawn.grounds).toBe(1);
    expect(drawn.marks).toBe(1);
  });

  it("çizilen mesh çerçeve kadar açılıyor (tek eşleme: hücre merkezi)", () => {
    const scene = new THREE.Scene();
    const frame = { widthM: 10, lengthM: 8 };
    const res = 10;
    const cells = [
      { gx: 0, gy: 0, x: 0.5 / res, y: 0.5 / res, magnetic: 10 },
      { gx: 9, gy: 9, x: 9.5 / res, y: 9.5 / res, magnetic: 30 },
    ];
    updateLiveScene(scene, { cells, frame, gridRes: res });
    const mesh = liveSceneGroup(scene)?.getObjectByName?.(LIVE_SURFACE_NAME);
    expect(mesh).toBeTruthy();
    const extent = surfaceExtent(scene);
    expect(extent.vertices).toBeGreaterThan(0);
    // Hücre boyu kadar içeride: sınır çerçeveyi AŞMAZ, oturur.
    expect(extent.widthM).toBeLessThanOrEqual(frame.widthM);
    expect(extent.lengthM).toBeLessThanOrEqual(frame.lengthM);
    expect(extent.widthM).toBeGreaterThan(frame.widthM * 0.7);
    expect(extent.lengthM).toBeGreaterThan(frame.lengthM * 0.7);
  });
});

describe("gerçek kayıtlarda ölçüm (opt-in)", () => {
  const enabled = process.env.VOTEX_SURFACE_SPLIT_AUDIT === "1";
  const limit = Number(process.env.VOTEX_CHURN_LIMIT || 3);
  const turns = Number(process.env.VOTEX_CHURN_TURNS || 30);

  it.runIf(enabled)("koşum + rapor", () => {
    const out = runSplitAudit({ limit, turns });
    expect(out.records.length).toBeGreaterThan(0);
    for (const record of out.records) {
      expect(record.error, record.name).toBeFalsy();
      expect(record.runs.length).toBeGreaterThan(0);
    }
    expect(out.report.text).toContain("iki yarım mı");
    // eslint-disable-next-line no-console
    console.log(out.report.text);
  });

  it("kayıt listesi yeni → eski ve sınırlı", () => {
    const picked = recordings(null, 2);
    expect(Array.isArray(picked.files)).toBe(true);
    expect(picked.files.length).toBeLessThanOrEqual(2);
  });
});
