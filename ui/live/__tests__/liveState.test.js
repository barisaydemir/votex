import { describe, expect, it } from "vitest";

import { LIVE_STATE_SCHEMA, buildLiveState } from "../liveState.js";

describe("buildLiveState", () => {
  it("keeps the panel state in one schema without inventing numbers", () => {
    const state = buildLiveState({
      revision: 4,
      generatedAt: "2026-11-13T12:00:00.000Z",
      link: { text: "Bağlı", stream: "12 nokta", signal: "|B| 58,2 nT", mode: "canlı" },
      scene: {
        mode: "probe-radar",
        angle: "oblique",
        autoRefit: true,
        pointCount: 12,
        cells: 4,
        gridRes: 32,
        source: "measured",
        hasContent: true,
        frame: { widthM: 10.5, lengthM: 8, measured: true },
      },
      channels: { roles: { K1: "position_x" }, followText: "hazır", followAuto: false },
      acquisition: { record: "kayıt açık", frame: "3 kare", replay: "yok", replaySpeed: 2 },
      analysis: {
        ran: true,
        rows: 2,
        detections: 1,
        keptCount: 1,
        auto: true,
        intervalMs: 2500,
        rangeNote: "bana 4,2 m",
      },
      passes: [{ direction: "+x", level: 2, fromCount: 0, toCount: 18 }],
      voids: { count: 1, summary: "1 işaret", evidence: "4 hücre" },
      labels: { summary: "1 doğrulandı" },
      identity: { status: "hazır", summary: "eksen" },
      pose: { xM: 3.2, yM: 4.1, headingDeg: 87, headingOk: true, frame: "scan-m" },
    });

    expect(state.schema).toBe(LIVE_STATE_SCHEMA);
    expect(state.revision).toBe(4);
    expect(state.scene.frame).toEqual({ widthM: 10.5, lengthM: 8, measured: true });
    expect(state.channels.roles).toEqual({ K1: "position_x" });
    expect(state.analysis.intervalMs).toBe(2500);
    expect(state.passes[0]).toEqual({
      direction: "+x",
      level: 2,
      fromCount: 0,
      toCount: 18,
    });
    expect(state.pose.headingOk).toBe(true);
  });

  it("keeps empty state explicit instead of filling zeros", () => {
    const state = buildLiveState();
    expect(state.scene.frame).toBeNull();
    expect(state.scene.gridRes).toBeNull();
    expect(state.scene.hasContent).toBe(false);
    expect(state.analysis.rows).toBe(0);
    expect(state.analysis.rangeNote).toBe("");
    expect(state.voids.count).toBe(0);
    expect(state.pose).toBeNull();
    expect(state.acquisition.replaySpeed).toBeNull();
  });

  it("drops malformed roles and caps the pass list", () => {
    const state = buildLiveState({
      channels: { roles: { K1: "", K2: "position_y", K3: null } },
      passes: Array.from({ length: 12 }, (_, i) => ({
        direction: "+x",
        level: 1,
        fromCount: i,
        toCount: i + 1,
      })),
    });
    expect(state.channels.roles).toEqual({ K2: "position_y" });
    expect(state.passes).toHaveLength(8);
  });
});
