import { describe, expect, it } from "vitest";
import { MONITOR_ROLE_PRESET } from "../../device/channelRoles.js";
import {
  CHANNEL_POSITION_LOSS_ROWS,
  CHANNEL_POSITION_SOURCE,
  channelPositionMeta,
  channelPositionNote,
  channelPositionReadout,
  channelPositionSignalsText,
  createChannelPosition,
  resolveChannelPositionInputs,
} from "../channelPosition.js";

const FIELDS = Array.from({ length: 12 }, (_, i) => `#${i + 1}`);
const ROLES = { ...MONITOR_ROLE_PRESET };

/** 12 kanallı ham satır: #1–#3 ivme, #4–#6 anomali, #7–#9 yön, #12 sayaç. */
function row({
  ax = 0,
  tiltX = 0,
  tiltY = 1050,
  bx = 10,
  by = 10,
  bz = 10,
  hx = 250,
  // Baş 90° = gövde +X doğuya bakar. 0.4.803: pusula başı cihaz +x'in
  // azimutudur (ψ = 0 → 90° gösterim) ve kuzey bileşeni (cosψ, −sinψ) —
  // bu yüzden satırda manyetik üçlü (+x, 0) okunur; eski fixture +y yazıyordu.
  hy = 0,
  hz = 0,
  value = 0,
} = {}) {
  return [ax, tiltX, tiltY, bx, by, bz, hx, hy, hz, 0, 0, value];
}

/** Düz cihaz: baş 90° → gövde +X doğuya bakar. */
function walkingRows({ steps = 4, jitter = 0 } = {}) {
  const rows = [];
  let value = 1;
  for (let i = 0; i < 40; i += 1) {
    rows.push(row({ value: value += 1, hy: jitter ? (i % 2 ? jitter : -jitter) : 0 }));
  }
  for (let s = 0; s < steps; s += 1) {
    for (let k = 0; k < 3; k += 1) {
      rows.push(row({
        tiltY: 1050 + 90 - k * 20,
        value: value += 1,
        hy: jitter ? (s % 2 ? jitter : -jitter) : 0,
      }));
    }
    for (let k = 0; k < 10; k += 1) {
      rows.push(row({ value: value += 1, hy: jitter ? (k % 2 ? jitter : -jitter) : 0 }));
    }
  }
  return rows;
}

function feed(rows, engine) {
  for (const r of rows) engine.pushRow(r);
  return engine.snapshot();
}

describe("channelPosition — kanal sözlüğüne bağlı ayrı konum modülü", () => {
  it("sözlük eşlemesiyle ivme + yön + B kanallarını çözer (#12 sayaç değil, bağlanmaz)", () => {
    const input = resolveChannelPositionInputs({ fields: FIELDS, roles: ROLES });
    expect(input.ok).toBe(true);
    expect(input.channels).toMatchObject({
      ax: 0, tilt_x: 1, tilt_y: 2,
      bx: 3, by: 4, bz: 5,
      heading_x: 6, heading_y: 7, heading_z: 8,
      bxField: "#4", byField: "#5", bzField: "#6",
    });
    expect(input.channels.value).toBeUndefined();
  });

  it("besleme: adım + baştan göreli konum, belirsizlik ve güven üretir", () => {
    const engine = createChannelPosition({ fields: FIELDS, roles: ROLES });
    const out = feed(walkingRows({ steps: 4 }), engine);
    expect(out.ok).toBe(true);
    expect(out.mode).toBe(CHANNEL_POSITION_SOURCE);
    expect(out.steps).toBeGreaterThanOrEqual(4);
    expect(out.position.x).toBeGreaterThan(2);
    expect(Math.abs(out.position.y)).toBeLessThan(0.2);
    expect(out.uncertaintyM).toBeGreaterThan(0);
    expect(out.confidence.score).toBeGreaterThan(0);
    expect(out.signals).toMatchObject({ dictionary: true, heading: true, anomaly: true, value: true });
    expect(out.anomalyB).toBeCloseTo(Math.hypot(10, 10, 10), 3);
    // Her adım, adım boyunu aşan sıçrama yapmaz.
    for (let i = 1; i < out.points.length; i += 1) {
      const a = out.points[i - 1];
      const b = out.points[i];
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(out.stepLengthM + 1e-9);
    }
    expect(channelPositionNote(out)).toContain("konum:");
    expect(channelPositionNote(out)).toContain("belirsizlik ±");
    expect(channelPositionReadout(out)).toContain("x ");
    expect(channelPositionMeta(out)).toContain("B #4/#5/#6");
    expect(channelPositionSignalsText(out)).toContain("baş #7–#9 ✓");
  });

  it("eşleme yoksa konum uydurmaz; eksik B girdisini yazar", () => {
    const engine = createChannelPosition({ fields: FIELDS, roles: {} });
    const out = feed(walkingRows({ steps: 4 }), engine);
    expect(out.ok).toBe(false);
    expect(out.position).toBeNull();
    expect(out.reason).toContain("konum hesaplanamıyor");
    expect(out.missing.join(" ")).toContain("B üçlüsü X");
    expect(channelPositionNote(out)).toContain("konum hesaplanamıyor");
    expect(channelPositionSignalsText(out)).toContain("eksik girdi");
  });

  it("çelişkili eşleme (Bx #7 · Yön X) konumu kapatır, sebebi yazar", () => {
    const engine = createChannelPosition({
      fields: FIELDS,
      roles: { ...ROLES, bx: "#7", by: "#8", bz: "#9" },
    });
    const out = feed(walkingRows({ steps: 4 }), engine);
    expect(out.ok).toBe(false);
    expect(out.conflicts.join(" ")).toContain("Yön X");
    expect(out.reason).toContain("konum hesaplanamıyor");
    expect(channelPositionSignalsText(out)).toContain("çelişkili eşleme");
  });

  it("eksik yön kanalı varsa konum hesaplanamıyor der", () => {
    const engine = createChannelPosition({ fields: FIELDS.slice(0, 8), roles: ROLES });
    const out = engine.snapshot();
    expect(out.ok).toBe(false);
    expect(out.missing.join(" ")).toContain("yön #9");
    expect(out.reason).toContain("konum hesaplanamıyor");
  });

  it("sıçrama: ivme fırlaması adım sayılmaz, iz sıçramaz", () => {
    const engine = createChannelPosition({ fields: FIELDS, roles: ROLES });
    const rows = walkingRows({ steps: 3 });
    rows.splice(45, 0, row({ tiltY: 1050 + 900, value: 999 }));
    const out = feed(rows, engine);
    expect(out.ok).toBe(true);
    expect(out.spikes).toBeGreaterThanOrEqual(1);
    const last = out.points.at(-1);
    expect(Math.abs(last.x)).toBeLessThan(out.stepLengthM * (out.steps + 1) + 1e-9);
    expect(Math.abs(last.y)).toBeLessThan(out.stepLengthM * (out.steps + 1) + 1e-9);
  });

  it("kayıp: satırlar değişmezse son konum korunur, belirsizlik büyür", () => {
    const engine = createChannelPosition({ fields: FIELDS, roles: ROLES });
    const walked = feed(walkingRows({ steps: 4 }), engine);
    const before = { x: walked.x, y: walked.y, uncertaintyM: walked.uncertaintyM };
    const frozen = row({ value: 0 });
    for (let i = 0; i < CHANNEL_POSITION_LOSS_ROWS + 5; i += 1) engine.pushRow(frozen);
    const lost = engine.snapshot();
    expect(lost.lost).toBe(true);
    expect(lost.stale).toBe(true);
    expect(lost.reason).toContain("sinyal kaybı");
    expect(lost.x).toBeCloseTo(before.x, 6);
    expect(lost.y).toBeCloseTo(before.y, 6);
    expect(lost.uncertaintyM).toBeGreaterThan(before.uncertaintyM);
    expect(channelPositionNote(lost)).toContain("son konum korunuyor");
    // Yeni bir satır gelince kayıp durumu kalkar.
    engine.pushRow(row({ value: 1, hx: 1 }));
    expect(engine.snapshot().lost).toBe(false);
  });

  it("gürültü: yön jitter'ı belirsizliği artırır, konumu bozmaz", () => {
    const clean = feed(walkingRows({ steps: 4, jitter: 0 }), createChannelPosition({ fields: FIELDS, roles: ROLES }));
    const noisy = feed(walkingRows({ steps: 4, jitter: 3 }), createChannelPosition({ fields: FIELDS, roles: ROLES }));
    expect(noisy.ok).toBe(true);
    expect(noisy.uncertaintyM).toBeGreaterThan(clean.uncertaintyM);
    expect(noisy.confidence.score).toBeLessThanOrEqual(clean.confidence.score);
    expect(Math.hypot(noisy.x - clean.x, noisy.y - clean.y)).toBeLessThan(2);
  });

  it("aynı girdi aynı çıktıyı verir (deterministik)", () => {
    const rows = walkingRows({ steps: 4 });
    const a = feed(rows, createChannelPosition({ fields: FIELDS, roles: ROLES }));
    const b = feed(rows, createChannelPosition({ fields: FIELDS, roles: ROLES }));
    expect({ x: a.x, y: a.y, steps: a.steps, uncertaintyM: a.uncertaintyM })
      .toEqual({ x: b.x, y: b.y, steps: b.steps, uncertaintyM: b.uncertaintyM });
  });
});
