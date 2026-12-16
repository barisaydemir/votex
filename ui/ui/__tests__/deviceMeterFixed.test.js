/**
 * deviceMeterFixed.test.js — SABİT CİHAZ kipi: iz yolu ATLANIR.
 *
 * Üretim `deviceMeterPoints` yolu (gerçek çözücü + kapı; yalnız ağır iz/ızgara
 * yardımcıları sayılır):
 *  - `fixedDevice: true` (Sabit çekim): `liveTrackPoints` / `localizeRows`
 *    ÇAĞRILMAZ; noktalar sıra ızgarasından (`stepGridPoints`) gelir.
 *  - `fixedDevice: false` (varsayılan, Hareketli çekim): eski yol AYNEN —
 *    adım izi kurulur ve iz noktaları döner.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../konum/localizer.js", () => ({ localizeRows: vi.fn() }));
vi.mock("../../live/trackGrid.js", async (orig) => ({ ...(await orig()), trackGridPoints: vi.fn() }));
vi.mock("../../live/stepGrid.js", async (orig) => ({ ...(await orig()), stepGridPoints: vi.fn() }));

// Sınama kapısı modül yüklenmeden önce açılır (statik import sırası için).
vi.hoisted(() => {
  globalThis.__VOTEX_TEST_FEED__ = true;
});

import { localizeRows } from "../../konum/localizer.js";
import { trackGridPoints } from "../../live/trackGrid.js";
import { stepGridPoints } from "../../live/stepGrid.js";
import { deviceMeterPoints, devicePositionShortNote } from "../deviceLink.js";

const stepTag = () => ({
  ok: true,
  points: [
    { x: 0.5, y: 0.5, magnetic: 101, step: 1 },
    { x: 0.5, y: 1.5, magnetic: 102, step: 2 },
  ],
  colCount: 2,
  rowCount: 1,
  note: "sıra ızgarası — OPERATÖR METRAJINDAN 4 × 3 m · ölçülmüş konum değil",
  shortNote: "sıra ızgarası",
});
const trackTag = () => ({
  ok: true,
  points: [{ x: 1, y: 2, magnetic: 205, row: 1 }, { x: 2, y: 3, magnetic: 206, row: 2 }],
  note: "iz ızgarası — sensör izinden (2 adım)",
  shortNote: "sensör izi: son adım 2",
});

/**
 * 12 kanallı satır: x,y,z (sabit 0,0,0 → konum kapısı `static`), bx/by/bz (#4–#6).
 * Sütun adları SON satırda gelir (metin çözücü sıra tablosunu böyle eşler).
 */
function walkRows(steps = 10) {
  const row = "0,0,0,1,2,3,0,0,0,0,0,0";
  const lines = [];
  for (let i = 0; i < 40; i += 1) lines.push(row);
  for (let s = 0; s < steps; s += 1) {
    for (let i = 0; i < 8; i += 1) lines.push(row);
    lines.push(row);
    lines.push(row);
  }
  lines.push(JSON.stringify(["x", "y", "z", "bx", "by", "bz", "c1", "c2", "c3", "d1", "d2", "d3"]));
  return `${lines.join("\n")}\n`;
}

describe("deviceMeterPoints — sabit cihaz kipi iz yolunu atlar", () => {
  let feed;

  beforeEach(() => {
    vi.useFakeTimers();
    globalThis.document = {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
      removeEventListener() {},
      body: { dataset: {} },
    };
    localizeRows.mockReset().mockReturnValue({ ok: true, points: [{ x: 0, y: 0 }, { x: 6, y: 2 }] });
    trackGridPoints.mockReset().mockReturnValue(trackTag());
    stepGridPoints.mockReset().mockReturnValue(stepTag());
    globalThis.window = globalThis;
    feed = globalThis.__votexFeedDeviceRow;
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    delete globalThis.document;
  });

  it("SABİT kipte localizeRows/liveTrackPoints çağrılmaz; noktalar sıra ızgarasından gelir", () => {
    feed(walkRows(10));
    const points = deviceMeterPoints({ frame: { widthM: 4, lengthM: 3 }, frameSource: "declared", fixedDevice: true });
    expect(localizeRows).not.toHaveBeenCalled();
    expect(trackGridPoints).not.toHaveBeenCalled();
    expect(stepGridPoints).toHaveBeenCalled();
    const call = stepGridPoints.mock.calls.at(-1)[0];
    expect(call.frame).toMatchObject({ widthM: 4, lengthM: 3 });
    expect(call.stable).toBe(true);
    expect(points).toEqual(stepTag().points);
    expect(devicePositionShortNote()).toContain("sıra ızgarası");
  });

  it("HAREKETLİ kipte (varsayılan) eski yol korunur: iz kurulur ve çağrılır", () => {
    feed(walkRows(10));
    const points = deviceMeterPoints({ frame: { widthM: 4, lengthM: 3 }, frameSource: "declared" });
    expect(localizeRows).toHaveBeenCalled();
    expect(trackGridPoints).toHaveBeenCalled();
    expect(stepGridPoints).not.toHaveBeenCalled();
    expect(points).toEqual(trackTag().points);
    expect(devicePositionShortNote()).toContain("sensör izi");
  });
});
