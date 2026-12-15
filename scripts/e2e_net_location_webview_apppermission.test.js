import { describe, expect, it } from "vitest";
import {
  APP_PERMISSION_MODES,
  appPermissionVerdict,
  parseAppPermissionArgs,
} from "./e2e_net_location_webview_apppermission.mjs";

describe("uygulama izni e2e — argümanlar", () => {
  it("mod varsayılan 'pending'; geçersiz mod yok sayılır", () => {
    expect(parseAppPermissionArgs([]).mode).toBe("pending");
    expect(parseAppPermissionArgs(["--mode=allow"]).mode).toBe("allow");
    expect(parseAppPermissionArgs(["--mode=deny"]).mode).toBe("deny");
    expect(parseAppPermissionArgs(["--mode=izinsiz"]).mode).toBe("pending");
    expect(APP_PERMISSION_MODES).toEqual(["pending", "allow", "deny"]);
  });
});

describe("uygulama izni e2e — hüküm", () => {
  const base = { permissionBefore: "prompt", permissionAfter: "prompt" };

  it("pending: istem görünür + istek askıda + izin prompt → ÖLÇÜLDÜ", () => {
    const result = appPermissionVerdict({
      mode: "pending",
      settled: null,
      promptVisible: true,
      pendingMs: 12_000,
      ...base,
    });
    expect(result.measured).toBe(true);
    expect(result.verdict).toContain("12 s");
    expect(result.verdict).toContain("sessiz izin YOK");
  });

  it("pending: sessiz izin (konum döndü) → ÖLÇÜLEMEDİ", () => {
    const result = appPermissionVerdict({
      mode: "pending",
      settled: { kind: "position", ms: 900 },
      promptVisible: true,
      ...base,
      permissionAfter: "granted",
    });
    expect(result.measured).toBe(false);
    expect(result.verdict).toContain("sessiz");
  });

  it("pending: istem görünmezse kanıt yok", () => {
    const result = appPermissionVerdict({
      mode: "pending",
      settled: null,
      promptVisible: false,
      ...base,
    });
    expect(result.measured).toBe(false);
    expect(result.verdict).toContain("görünmedi");
  });

  it("allow: konum + granted → ÖLÇÜLDÜ", () => {
    const result = appPermissionVerdict({
      mode: "allow",
      settled: { kind: "position", ms: 1200 },
      promptVisible: true,
      permissionBefore: "prompt",
      permissionAfter: "granted",
    });
    expect(result.measured).toBe(true);
    expect(result.verdict).toContain("granted");
  });

  it("allow: konum gelmezse ya da izin granted değilse ÖLÇÜLEMEDİ", () => {
    expect(appPermissionVerdict({
      mode: "allow",
      settled: { kind: "error", code: 1 },
      promptVisible: true,
      permissionBefore: "prompt",
      permissionAfter: "denied",
    }).measured).toBe(false);
    expect(appPermissionVerdict({
      mode: "allow",
      settled: { kind: "position" },
      promptVisible: true,
      permissionBefore: "prompt",
      permissionAfter: "prompt",
    }).measured).toBe(false);
  });

  it("deny: kod 1 + denied → ÖLÇÜLDÜ", () => {
    const result = appPermissionVerdict({
      mode: "deny",
      settled: { kind: "error", code: 1 },
      promptVisible: true,
      permissionBefore: "prompt",
      permissionAfter: "denied",
    });
    expect(result.measured).toBe(true);
    expect(result.verdict).toContain("kod 1");
  });

  it("deny: kod 1 yerine zaman aşımı gelirse ÖLÇÜLEMEDİ", () => {
    const result = appPermissionVerdict({
      mode: "deny",
      settled: { kind: "error", code: 3 },
      promptVisible: true,
      permissionBefore: "prompt",
      permissionAfter: "prompt",
    });
    expect(result.measured).toBe(false);
    expect(result.verdict).toContain("kod 3");
  });

  it("başlangıç izni 'prompt' değilse koşum geçersizdir", () => {
    const result = appPermissionVerdict({
      mode: "pending",
      settled: null,
      promptVisible: true,
      permissionBefore: "granted",
      permissionAfter: "granted",
    });
    expect(result.measured).toBe(false);
    expect(result.verdict).toContain("geçersiz");
  });
});
