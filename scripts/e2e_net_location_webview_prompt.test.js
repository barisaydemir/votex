import { describe, expect, it } from "vitest";
import {
  behaviorVerdict,
  newWords,
  normalizeLine,
  parsePromptProbeArgs,
  visibleWindows,
  visualVerdict,
  windowChanged,
} from "./e2e_net_location_webview_prompt.mjs";

describe("e2e_net_location_webview_prompt — koşum argümanları", () => {
  it("varsayılan izin modu 'prompt'; bilinmeyen değer yok sayılır", () => {
    expect(parsePromptProbeArgs([]).permission).toBe("prompt");
    expect(parsePromptProbeArgs(["--permission=denied"]).permission).toBe("denied");
    expect(parsePromptProbeArgs(["--permission=none"]).permission).toBe("none");
    expect(parsePromptProbeArgs(["--permission="]).permission).toBe("prompt");
    expect(parsePromptProbeArgs(["--permission=granted"]).permission).toBe("prompt");
  });
});

describe("e2e_net_location_webview_prompt — DAVRANIŞ hükmü", () => {
  it("prompt + etkileşimsiz konum = istem gösterilmedi (sessiz izin)", () => {
    const verdict = behaviorVerdict({
      permissionBefore: "prompt",
      permissionAfter: "granted",
      settled: { kind: "position", ms: 8861 },
    });
    expect(verdict.measured).toBe(true);
    expect(verdict.verdict).toContain("sessiz izin");
    expect(verdict.ms).toBe(8861);
    expect(verdict.permissionAfter).toBe("granted");
  });

  it("prompt + kod 1 = istem gösterilmedi (sessiz ret)", () => {
    const verdict = behaviorVerdict({
      permissionBefore: "prompt",
      permissionAfter: "denied",
      settled: { kind: "error", code: 1, ms: 12 },
    });
    expect(verdict.measured).toBe(true);
    expect(verdict.verdict).toContain("sessiz ret");
  });

  it("prompt + kod 3 = KARARSIZ (istem görünmüş olabilir)", () => {
    const verdict = behaviorVerdict({
      permissionBefore: "prompt",
      settled: { kind: "error", code: 3, ms: 4006 },
    });
    expect(verdict.measured).toBe(false);
    expect(verdict.verdict).toContain("kararsız");
  });

  it("denied kontrolü: kod 1 = ret gerçekten uygulandı", () => {
    const verdict = behaviorVerdict({
      permissionBefore: "denied",
      permissionAfter: "denied",
      settled: { kind: "error", code: 1, ms: 0 },
    });
    expect(verdict.measured).toBe(true);
    expect(verdict.verdict).toContain("kontrol");
  });

  it("denied kontrolünde konum gelirse beklenmedik sayılır", () => {
    const verdict = behaviorVerdict({
      permissionBefore: "denied",
      settled: { kind: "position", ms: 100 },
    });
    expect(verdict.measured).toBe(false);
    expect(verdict.verdict).toContain("beklenmedik");
  });

  it("başlangıç izni 'prompt' değilse ölçüm geçersizdir", () => {
    const verdict = behaviorVerdict({
      permissionBefore: "granted",
      settled: { kind: "position", ms: 5 },
    });
    expect(verdict.measured).toBe(false);
    expect(verdict.verdict).toContain("geçersiz");
  });

  it("kod yok/null iken Number(null) === 0 tuzağı hükmü bozmaz", () => {
    const verdict = behaviorVerdict({
      permissionBefore: "prompt",
      settled: { kind: "error", code: null, ms: 900 },
    });
    expect(verdict.measured).toBe(false);
    expect(verdict.verdict).toContain("kararsız");
  });
});

describe("e2e_net_location_webview_prompt — GÖRSEL kanıt", () => {
  const baseline = [
    "votex ana ekran",
    "canli 3d",
    "3d radar",
    "kayit analizi",
    "sistem",
  ];

  it("taban içerik görünmediyse görsel hüküm kurulmaz", () => {
    const visual = visualVerdict({ baselineLines: ["tek satır"], duringLines: ["izin ver"] });
    expect(visual.contentSeen).toBe(false);
  });

  it("yeni istem sözcüğü ('izin ver') istemi gösterir", () => {
    const visual = visualVerdict({
      baselineLines: baseline,
      duringLines: [...baseline, "konumunuzu kullanmak icin izin ver engelle"],
    });
    expect(visual.contentSeen).toBe(true);
    expect(visual.shown).toBe(true);
    expect(visual.promptWords.length).toBeGreaterThan(0);
  });

  it("yeni görünür pencere tek başına kanıttır", () => {
    const visual = visualVerdict({ baselineLines: baseline, duringLines: baseline, windowChange: true });
    expect(visual.shown).toBe(true);
  });

  it("taban sözcükleri yeni sayılmaz; tekrarlar tek kez yazılır", () => {
    const words = newWords(["konum izin"], ["konum izin yeni yeni"]);
    expect(words).toEqual(["yeni"]);
  });

  it("normalizeLine Türkçe/bozuk harfleri ve noktalama işaretlerini sadeleştirir", () => {
    const cleaned = normalizeLine("İZİN VER — Konum?");
    expect(cleaned).toContain("izin");
    expect(cleaned).toContain("ver");
    expect(cleaned).toContain("konum");
    expect(cleaned).not.toContain("?");
    expect(normalizeLine("  A   B  ")).toBe("a b");
  });
});

describe("e2e_net_location_webview_prompt — pencere dürümü", () => {
  it("görünmeyen ve 0x0 pencereler elenir", () => {
    const tops = visibleWindows({
      winTops: [
        { visible: true, rect: "10,10,800x600", text: "Votex", cls: "Tauri Window", pid: 1 },
        { visible: false, rect: "0,0,800x600", text: "gizli", cls: "X", pid: 1 },
        { visible: true, rect: "0,0,0x0", text: "bos", cls: "Y", pid: 1 },
      ],
    });
    expect(tops).toHaveLength(1);
    expect(tops[0].text).toBe("Votex");
  });

  it("yeni pencereyi yakalar, aynı dürümü yakalamaz", () => {
    const before = [{ pid: 1, text: "Votex", cls: "Tauri Window", rect: "0,0,800x600" }];
    const same = [...before];
    const added = [...before, { pid: 1, text: "İzin", cls: "Chrome_WidgetWin_0", rect: "300,300,400x200" }];
    expect(windowChanged(before, same)).toBe(false);
    expect(windowChanged(before, added)).toBe(true);
  });
});
