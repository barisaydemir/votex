import { describe, expect, it } from "vitest";
import {
  CHANNEL_SEMANTICS,
  MONITOR_POSITION_NOTE,
  MONITOR_ROLE_PRESET,
  channelOptionText,
  monitorRolesFor,
  repairRolesToMonitor,
  roleChannelConflict,
  roleChannelWarnings,
} from "./channelRoles.js";

const HEADERLESS_12 = Array.from({ length: 12 }, (_, i) => `#${i + 1}`);

describe("kanal sözlüğü — monitör ve eşleme aynı kaynak", () => {
  it("12 kanalın adları tek listede ve sırayla tanımlı", () => {
    expect(CHANNEL_SEMANTICS).toHaveLength(12);
    expect(CHANNEL_SEMANTICS.map((c) => c.id)).toEqual(HEADERLESS_12.map((_, i) => i + 1));
    expect(CHANNEL_SEMANTICS[3].shortHint).toBe("Manyetik Bx");
    expect(CHANNEL_SEMANTICS[6].shortHint).toBe("Yön X");
    expect(CHANNEL_SEMANTICS[0].shortHint).toBe("Ham/Genel");
  });

  it("seçenek yazısı kanalın ne olduğunu söyler", () => {
    expect(channelOptionText("#4")).toBe("#4 · Manyetik Bx");
    expect(channelOptionText("#10")).toBe("#10 · Manyetik |B|");
    expect(channelOptionText("#1")).toBe("#1 · Ham/Genel");
    expect(channelOptionText("#12")).toBe("#12 · Ham #12");
    expect(channelOptionText("px")).toBe("px");
  });

  it("monitör eşlemesi B üçlüsünü #4–#6'ya, |B|'yi #10'a bağlar; #12 veri hattına girmez", () => {
    expect(MONITOR_ROLE_PRESET).toMatchObject({
      raw: "#1",
      x_pos: "#2",
      y_pos: "#3",
      bx: "#4",
      by: "#5",
      bz: "#6",
      b_mag: "#10",
      tilt_x: "#2",
      tilt_y: "#3",
      heading_x: "#7",
      heading_y: "#8",
      heading_z: "#9",
      constant: "#11",
    });
    expect(Object.keys(MONITOR_ROLE_PRESET)).not.toContain("value");
    expect(Object.values(MONITOR_ROLE_PRESET)).not.toContain("#12");
    expect(monitorRolesFor(HEADERLESS_12)).toEqual(MONITOR_ROLE_PRESET);
    expect(monitorRolesFor(HEADERLESS_12.slice(0, 6))).toBeNull();
    expect(monitorRolesFor(["x", "y", ...HEADERLESS_12.slice(2)])).toBeNull();
  });
});

describe("rol ↔ kanal çelişkisi", () => {
  it("B üçlüsünde yön vektörü seçimi çelişki olarak yazılır", () => {
    expect(roleChannelConflict("bx", "#7")).toContain("Yön X");
    expect(roleChannelConflict("bx", "#7")).toContain("#4");
    expect(roleChannelConflict("by", "#8")).toContain("Yön Y");
    expect(roleChannelConflict("bz", "#9")).toContain("Yön Z");
    expect(roleChannelConflict("bx", "#4")).toBeNull();
  });

  it("konum X'e sayaç, konum Z'ye eğim bağlanması uyarılır", () => {
    expect(roleChannelConflict("x_pos", "#12")).toContain("Ham #12");
    expect(roleChannelConflict("b_mag", "#10")).toBeNull();
    expect(roleChannelConflict("b_mag", "#12")).toContain("#10 Manyetik |B|");
    expect(roleChannelConflict("z_pos", "#3")).toContain("Eğim Y");
    expect(roleChannelConflict("z_pos", "#3")).toContain("ölçülmedi");
    const warnings = roleChannelWarnings({ x_pos: "#12", y_pos: "#1", bx: "#7", by: "#8", bz: "#9", value: "#10", z_pos: "#3" });
    expect(warnings.length).toBeGreaterThanOrEqual(4);
  });

  it("adlı sütunlar hakkında hüküm vermez", () => {
    expect(roleChannelConflict("bx", "hx")).toBeNull();
    expect(roleChannelWarnings({ bx: "hx", value: "data" })).toEqual([]);
  });
});

describe("monitör eşlemesine onarım", () => {
  it("operatörün b_mag:#10 eşlemesini KORUR (eski onarım siliyordu)", () => {
    const out = repairRolesToMonitor(HEADERLESS_12, { ...MONITOR_ROLE_PRESET, b_mag: "#10" });
    expect(out.roles.b_mag).toBe("#10");
    expect(out.removed).toEqual([]);
  });

  it("eski kayıtlı eşlemeyi (x=#1, y=#2, bz=#8, value=#10) düzeltir", () => {
    const out = repairRolesToMonitor(HEADERLESS_12, {
      x_pos: "#1", y_pos: "#2", bx: "#4", by: "#5", bz: "#8", value: "#10",
    });
    expect(out.roles).toEqual(MONITOR_ROLE_PRESET);
    expect(out.roles.bz).toBe("#6");
    expect(out.roles.b_mag).toBe("#10");
    expect(out.removed.map((r) => r.role)).toEqual(["value"]);
  });

  it("yanlış seçilmiş rolleri düzeltir, ölçülmeyen z'yi kaldırır", () => {
    const out = repairRolesToMonitor(HEADERLESS_12, {
      x_pos: "#12",
      y_pos: "#1",
      bx: "#7",
      by: "#8",
      bz: "#9",
      value: "#10",
      z_pos: "#3",
      b_mag: "#10",
    });
    expect(out.roles).toEqual(MONITOR_ROLE_PRESET);
    expect(out.changed.map((c) => c.role)).toEqual([
      "raw", "x_pos", "y_pos", "bx", "by", "bz",
      "tilt_x", "tilt_y", "heading_x", "heading_y", "heading_z", "constant",
    ]);
    expect(out.removed.map((r) => r.role)).toEqual(["z_pos", "value"]);
  });

  it("uyumlu eşlemede değişiklik üretmez; başka akışa dokunmaz", () => {
    expect(repairRolesToMonitor(HEADERLESS_12, MONITOR_ROLE_PRESET)).toEqual({
      roles: { ...MONITOR_ROLE_PRESET },
      changed: [],
      removed: [],
    });
    expect(repairRolesToMonitor(["px", "py", "x", "y", "z"], {})).toBeNull();
  });

  it("konum notu eğimi konum diye adlandırmaz", () => {
    expect(MONITOR_POSITION_NOTE).toContain("Eğim");
    expect(MONITOR_POSITION_NOTE).toContain("konum çifti değil");
  });
});
