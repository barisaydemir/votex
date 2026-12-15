import { describe, expect, it } from "vitest";

import { OPERATOR_FRAME_11x63, replayBuildingPath } from "./liveBuildingReplayProbe.mjs";

const RUN = process.env.VOTEX_BUILDING_REPLAY === "1";

describe("replayBuildingPath — sözleşme", () => {
  it("kayıt yoksa ölçüm yapmaz", () => {
    const result = replayBuildingPath("C:/yok/boyle-bir-kayit.bin", { turns: 4 });
    expect(result.error).toBe("kayıt yok");
    expect(result.turns).toEqual([]);
  });

  it("varsayılan çerçeve operatör metrajıdır (11 × 6,3 m)", () => {
    expect(OPERATOR_FRAME_11x63).toEqual({ widthM: 11, lengthM: 6.3 });
  });
});

describe.skipIf(!RUN)("metraj yolu — tur tur replay", () => {
  it("satır kaybı / biçim / derinlik sayar", () => {
    const result = replayBuildingPath(undefined, {
      turns: Number(process.env.VOTEX_BUILDING_TURNS || 20),
      maxRows: Number(process.env.VOTEX_BUILDING_ROWS || 1600),
      retractPasses: process.env.VOTEX_BUILDING_RETRACT ? Number(process.env.VOTEX_BUILDING_RETRACT) : null,
    });
    console.log(JSON.stringify({
      file: result.file,
      freshTotal: result.freshTotal,
      vanishRate: result.vanishRate,
      droppedRows: result.droppedRows,
      maxDetections: result.maxDetections,
      shapeCounts: result.shapeCounts,
      typeCounts: result.typeCounts,
      medianDepthM: result.medianDepthM,
      nearSurfaceHorizontal: result.nearSurfaceHorizontal,
      counts: (result.turns || []).map((turn) => turn.detections),
    }, null, 1));
    expect(result.turns.length).toBeGreaterThan(0);
  }, 900_000);
});
