import { describe, expect, it } from "vitest";
import { groupRecordingRows, isCandidateRow } from "../recordingGroups.js";

const r = (type, verdict, tier = "confirmed") => ({ type, verdict, tier, index: 0 });

describe("groupRecordingRows", () => {
  it("türe göre gruplar; aday grupları EN ÜSTTE", () => {
    const groups = groupRecordingRows([
      r("metal", "draw"),
      r("boşluk", "draw"),
      r("metal", "candidate"),
      r("tünel", "candidate"),
      r("boşluk", "drop", "noise"),
    ]);
    expect(groups.map((g) => g.key)).toEqual([
      "aday:metal", "aday:tünel", "tur:boşluk", "tur:metal",
    ]);
    expect(groups[0].candidate).toBe(true);
    expect(groups[0].label).toBe("ADAY · metal");
  });

  it("aday satır ayrı grupta en üstte; normal grupta özgün sıra korunur", () => {
    const groups = groupRecordingRows([
      r("metal", "draw"),
      r("metal", "candidate", "confirmed"),
      r("metal", "drop", "noise"),
    ]);
    expect(groups.map((g) => g.key)).toEqual(["aday:metal", "tur:metal"]);
    expect(groups[0].rows.map((row) => row.verdict)).toEqual(["candidate"]);
    expect(groups[1].rows.map((row) => row.verdict)).toEqual(["draw", "drop"]);
  });

  it("aday hüküm ya da kademe ile işaretlenir (tek kural)", () => {
    expect(isCandidateRow({ verdict: "candidate" })).toBe(true);
    expect(isCandidateRow({ tier: "candidate" })).toBe(true);
    expect(isCandidateRow({ verdict: "draw", tier: "confirmed" })).toBe(false);
  });
});
