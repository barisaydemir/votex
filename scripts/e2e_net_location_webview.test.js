import { describe, expect, it } from "vitest";
import {
  fourContractsPermissionGate,
  parseWebviewProbeArgs,
  promptChecks,
  promptVerdict,
  webviewEnv,
} from "./e2e_net_location_webview.mjs";

describe("e2e_net_location_webview — koşum argümanları", () => {
  it("varsayılanlar: WebView2 portu 9333, masaüstü ikilisi, ayrı JSON", () => {
    const opts = parseWebviewProbeArgs([]);
    expect(opts.url).toBe("http://localhost:1420/");
    expect(opts.port).toBe(9333);
    expect(opts.launch).toBe(true);
    expect(opts.server).toBe(true);
    expect(opts.binary.replace(/\\/g, "/")).toBe("target/debug/votex.exe");
    expect(opts.freshLat).not.toBe(opts.lat);
    expect(opts.json).toContain("internet-konum-webview2.json");
    // Chromium koşumunun dosyasını EZMEZ (ayrı kanıt).
    expect(opts.json).not.toContain("internet-konum-olcum.json");
  });

  it("geçerli bayrakları uygular, geçersiz sayıyı yok sayar", () => {
    const opts = parseWebviewProbeArgs([
      "--port=0",
      "--port=9444",
      "--lat=39.9334",
      "--lon=32.8597",
      "--fresh-lat=41.02",
      "--binary=target/release/votex.exe",
      "--json=/tmp/wv2.json",
      "--no-launch",
      "--no-server",
    ]);
    expect(opts.port).toBe(9444);
    expect(opts.lat).toBeCloseTo(39.9334, 6);
    expect(opts.lon).toBeCloseTo(32.8597, 6);
    expect(opts.freshLat).toBeCloseTo(41.02, 6);
    expect(opts.binary).toBe("target/release/votex.exe");
    expect(opts.json).toBe("/tmp/wv2.json");
    expect(opts.launch).toBe(false);
    expect(opts.server).toBe(false);
  });

  it("bilinmeyen bayrağı yok sayar", () => {
    const opts = parseWebviewProbeArgs(["--bilinmeyen", "--headed"]);
    expect(opts.port).toBe(9333);
    expect(opts.launch).toBe(true);
  });

  it("gerçek ağ modu ayrı WebView2 kanıt dosyasına yazar", () => {
    const real = parseWebviewProbeArgs(["--real-ip"]);
    expect(real.realIp).toBe(true);
    expect(real.json).toContain("internet-konum-webview2-gercek-ag.json");
    // Chromium koşumunun gerçek ağ dosyasını EZMEZ (ayrı runtime kanıtı).
    expect(real.json).not.toContain("internet-konum-gercek-ag.json");
    const explicit = parseWebviewProbeArgs(["--real-ip", "--json=/tmp/wv2-ag.json"]);
    expect(explicit.json).toBe("/tmp/wv2-ag.json");
    expect(parseWebviewProbeArgs([]).realIp).toBe(false);
  });
});

describe("e2e_net_location_webview — WebView2 ortamı", () => {
  it("uzaktan hata ayıklamayı açar, taban ortamı korur, tabanı DEĞİŞTİRMEZ", () => {
    const base = { PATH: "/bin", EV: "1" };
    const env = webviewEnv(base, 9555);
    expect(env.PATH).toBe("/bin");
    expect(env.EV).toBe("1");
    expect(env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS).toBe("--remote-debugging-port=9555");
    expect(base.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS).toBeUndefined();
  });
});

describe("e2e_net_location_webview — izin istemi hükmü", () => {
  it("prompt + sessiz düşüş (kod 3) → istem GÖSTERİLMEDİ", () => {
    const verdict = promptVerdict({
      stateBefore: "prompt",
      stateAfter: "prompt",
      call: { settled: "error", ms: 4004, code: 3, message: "Timeout expired" },
    });
    expect(verdict).toMatchObject({ ok: true, shown: false, decision: "yok" });
    expect(verdict.note).toContain("kod 3");
    expect(verdict.note).toContain("4004 ms");
  });

  it("kod 1 (izin reddi) de istem göstermeden düşer", () => {
    const verdict = promptVerdict({
      stateBefore: "prompt",
      stateAfter: "prompt",
      call: { settled: "error", ms: 2, code: 1 },
    });
    expect(verdict).toMatchObject({ ok: true, shown: false });
  });

  it("izin durumu DEĞİŞTİYSE karar yazılmıştır → shown true", () => {
    const verdict = promptVerdict({
      stateBefore: "prompt",
      stateAfter: "granted",
      call: { settled: "ok", ms: 5 },
    });
    expect(verdict).toMatchObject({ ok: true, shown: true, decision: "granted" });
    expect(verdict.note).toContain("karar yazıldı");
  });

  it("sınırda kesilen çağrı hüküm VERMEZ (istem olasılığı dışlanamaz)", () => {
    const verdict = promptVerdict({
      stateBefore: "prompt",
      stateAfter: "prompt",
      call: { settled: "guard", ms: 12000 },
    });
    expect(verdict).toMatchObject({ ok: false, shown: null, decision: "yok" });
  });

  it("başlangıç 'prompt' değilse ölçüm geçersiz (izin önceden verilmiş)", () => {
    const verdict = promptVerdict({
      stateBefore: "granted",
      stateAfter: "granted",
      call: { settled: "ok", ms: 1 },
    });
    expect(verdict.ok).toBe(false);
    expect(verdict.shown).toBe(null);
    expect(verdict.note).toContain("ölçüm geçersiz");
  });

  it("ölçüm yoksa 'bilinmiyor' der, uydurmaz", () => {
    const verdict = promptVerdict();
    expect(verdict.ok).toBe(false);
    expect(verdict.note).toContain("bilinmiyor");
  });

  it("grant çağrı OTURDUKTAN SONRA ise istem gösterilmedi sayılır (46/48 yarışı kapanır)", () => {
    const verdict = promptVerdict({
      stateBefore: "prompt",
      stateAfter: "granted",
      call: { settled: "error", ms: 4004, code: 3 },
      changeOffsetMs: 4018,
      settledOffsetMs: 4004,
    });
    expect(verdict).toMatchObject({ ok: true, shown: false, decision: "granted" });
    expect(verdict.note).toContain("OTURDUKTAN SONRA");
    expect(verdict.note).toContain("değişim 4018 ms > oturma 4004 ms");
    const checks = promptChecks(verdict, {
      stateBefore: "prompt",
      stateAfter: "granted",
      changeOffsetMs: 4018,
      settledOffsetMs: 4004,
    });
    expect(checks).toHaveLength(3);
    expect(checks.every((c) => c.ok)).toBe(true);
    expect(checks[2].name).toContain("OTURDUKTAN SONRA");
  });

  it("grant çağrıyla eşzamanlı/önce ise hüküm kırmızı (istem dışlanamaz)", () => {
    const measurement = {
      stateBefore: "prompt",
      stateAfter: "granted",
      call: { settled: "error", ms: 4004, code: 3 },
      changeOffsetMs: 3900,
      settledOffsetMs: 4004,
    };
    const verdict = promptVerdict(measurement);
    expect(verdict).toMatchObject({ ok: true, shown: true });
    const checks = promptChecks(verdict, measurement);
    expect(checks[2].ok).toBe(false);
    expect(checks[2].name).toContain("OTURDUKTAN SONRA");
  });

  it("geçiş anı ölçülmediyse eski (kararsız) hüküm korunur — uydurma 'sonra' yok", () => {
    const verdict = promptVerdict({
      stateBefore: "prompt",
      stateAfter: "granted",
      call: { settled: "error", ms: 4004, code: 3 },
    });
    expect(verdict.shown).toBe(true);
    expect(verdict.note).toContain("geçiş anı ölçülmedi");
  });
});

describe("e2e_net_location_webview — dört sözleşme izin kapısı", () => {
  it("dört adım da 'granted' başlarsa dört kontrol geçer", () => {
    const gate = fourContractsPermissionGate({
      manual: "granted",
      auto: "granted",
      manualFresh: "granted",
      ip: "granted",
    });
    expect(gate.checks).toHaveLength(4);
    expect(gate.checks.every((c) => c.ok)).toBe(true);
    expect(gate.info.fourContractsPermission).toMatchObject({ ip: "granted" });
  });

  it("bir adım 'prompt' başlarsa o kontrol kırmızı (sıra sızamaz)", () => {
    const gate = fourContractsPermissionGate({
      manual: "granted",
      auto: "prompt",
      manualFresh: "granted",
      ip: "granted",
    });
    expect(gate.checks.filter((c) => !c.ok)).toHaveLength(1);
    expect(gate.checks[1]).toMatchObject({ ok: false, detail: "prompt" });
  });

  it("ölçüm yoksa dört kontrol de kırmızı (uydurma 'granted' yok)", () => {
    expect(fourContractsPermissionGate({}).checks.every((c) => !c.ok)).toBe(true);
  });
});

describe("e2e_net_location_webview — izin kontrolleri", () => {
  it("sessiz düşüşte üç kontrol de geçer", () => {
    const measurement = {
      stateBefore: "prompt",
      stateAfter: "prompt",
      call: { settled: "error", ms: 4004, code: 3 },
    };
    const checks = promptChecks(promptVerdict(measurement), measurement);
    expect(checks).toHaveLength(3);
    expect(checks.every((c) => c.ok)).toBe(true);
  });

  it("izin önceden verilmişse başlangıç kontrolü kırmızı", () => {
    const measurement = { stateBefore: "granted", stateAfter: "granted", call: { settled: "ok", ms: 1 } };
    const checks = promptChecks(promptVerdict(measurement), measurement);
    expect(checks[0].ok).toBe(false);
    expect(checks[1].ok).toBe(false);
    expect(checks[2].ok).toBe(false);
  });
});
