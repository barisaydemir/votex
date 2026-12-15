/**
 * liveTrackPoints.test.js — canlı adım izi: aralıklı yeniden kurma, iz
 * düşünce son izi koruma (harita iz ↔ sıra ızgarası arasında gidip gelmez).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../konum/localizer.js", () => ({ localizeRows: vi.fn() }));
vi.mock("../../live/trackGrid.js", async (orig) => ({ ...(await orig()), trackGridPoints: vi.fn() }));

import { localizeRows } from "../../konum/localizer.js";
import { trackGridPoints } from "../../live/trackGrid.js";
import { LIVE_TRACK_EVERY_ROWS, liveTrackPoints } from "../deviceLink.js";

const cols = { bx: 3, by: 4, bz: 5, bMag: 9 };
const rows = (n) => Array.from({ length: n }, () => new Array(12).fill(0));
const grid = (tag) => ({ ok: true, points: [{ x: 0, y: 0, magnetic: 1, row: 0, tag }], note: `iz ${tag}`, shortNote: "iz" });

describe("liveTrackPoints — canlı adım izi", () => {
  it("iz hiç kurulamadıysa null (sıra ızgarasına düşülür)", () => {
    localizeRows.mockReturnValue({ ok: false });
    expect(liveTrackPoints({ rows: rows(200), cols })).toBeNull();
  });

  it("aralık dolmadan yeniden kurmaz; dolunca kurar", () => {
    localizeRows.mockReset().mockReturnValue({ ok: true });
    trackGridPoints.mockReset().mockReturnValue(grid("a"));
    const first = liveTrackPoints({ rows: rows(200), cols });
    expect(first.points[0].tag).toBe("a");
    // Boşluk kayıt yoluyla aynı hesaptan (ham satır + iz düğümü) iz ile birlikte gelir.
    expect(Array.isArray(first.diffVoid?.voids)).toBe(true);
    trackGridPoints.mockReturnValue(grid("b"));
    expect(liveTrackPoints({ rows: rows(200 + LIVE_TRACK_EVERY_ROWS - 1), cols, last: first })).toBe(first);
    expect(localizeRows).toHaveBeenCalledTimes(1);
    const next = liveTrackPoints({ rows: rows(200 + LIVE_TRACK_EVERY_ROWS), cols, last: first });
    expect(next.points[0].tag).toBe("b");
    expect(trackGridPoints.mock.calls.at(-1)[0].live).toBe(true);
  });

  it("iz bir turda kurulamazsa SON iz döner, bayatlığı işaretli", () => {
    localizeRows.mockReset().mockReturnValue({ ok: true });
    trackGridPoints.mockReset().mockReturnValue(grid("a"));
    const first = liveTrackPoints({ rows: rows(200), cols });
    localizeRows.mockReturnValue({ ok: false });
    const stale = liveTrackPoints({ rows: rows(300), cols, last: first });
    expect(stale.points).toBe(first.points);
    expect(stale.stale).toBe(true);
    expect(stale.count).toBe(300);
  });
});
