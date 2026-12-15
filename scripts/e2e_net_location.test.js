import { describe, expect, it } from "vitest";
import {
  ipPairPayloads,
  mergePhases,
  parseNetProbeArgs,
  preflightRealIp,
  realIpPairEvidence,
} from "./e2e_net_location.mjs";
import { runRealIpFlow } from "./e2e_net_location_real_ip.mjs";

describe("e2e_net_location — koşum argümanları", () => {
  it("varsayılanlar: yerel dev sunucusu, iki konum, JSON ölçüm dosyası", () => {
    const opts = parseNetProbeArgs([]);
    expect(opts.url).toBe("http://localhost:1420/");
    expect(opts.port).toBe(9334);
    expect(opts.launch).toBe(true);
    expect(opts.server).toBe(true);
    expect(opts.headed).toBe(false);
    expect(opts.freshLat).not.toBe(opts.lat);
    expect(opts.json).toContain("internet-konum-olcum.json");
  });

  it("geçersiz sayıyı yok sayar, geçerli bayrakları uygular", () => {
    const opts = parseNetProbeArgs([
      "--lat=39.9334",
      "--lon=32.8597",
      "--port=0",
      "--port=9444",
      "--fresh-lat=41.02",
      "--json=/tmp/olcum.json",
      "--headed",
      "--no-launch",
      "--no-server",
    ]);
    expect(opts.lat).toBeCloseTo(39.9334, 6);
    expect(opts.lon).toBeCloseTo(32.8597, 6);
    expect(opts.port).toBe(9444);
    expect(opts.freshLat).toBeCloseTo(41.02, 6);
    expect(opts.json).toBe("/tmp/olcum.json");
    expect(opts.headed).toBe(true);
    expect(opts.launch).toBe(false);
    expect(opts.server).toBe(false);
  });

  it("bilinmeyen bayrağı yok sayar (varsayılanlar korunur)", () => {
    const opts = parseNetProbeArgs(["--bilinmeyen", "--headed=false"]);
    expect(opts.url).toBe("http://localhost:1420/");
    expect(opts.port).toBe(9334);
    expect(opts.headed).toBe(false);
  });

  it("gerçek ağ modu ayrı kanıt dosyasına yazar, açık --json onu ezmez", () => {
    const real = parseNetProbeArgs(["--real-ip"]);
    expect(real.realIp).toBe(true);
    expect(real.json).toContain("internet-konum-gercek-ag.json");
    const explicit = parseNetProbeArgs(["--real-ip", "--json=/tmp/ag.json"]);
    expect(explicit.json).toBe("/tmp/ag.json");
    expect(parseNetProbeArgs([]).realIp).toBe(false);
  });
});

describe("e2e_net_location — gerçek ağ ön kontrolü", () => {
  it("panelin kendi ayrıştırıcısıyla gerçek yanıtı konuma çevirir", async () => {
    const pre = await preflightRealIp({
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          latitude: 40.2140089,
          longitude: 28.91567,
          city: "Nilufer",
          region: "Bursa",
          country: "Turkey",
        }),
      }),
    });
    expect(pre).toMatchObject({ ok: true, provider: "ipwho.is", lat: 40.2140089, lon: 28.91567 });
    expect(pre.place).toContain("Nilufer");
  });

  it("ağ yoksa uydurmaz: ok=false + servis denemeleri", async () => {
    const pre = await preflightRealIp({
      fetchImpl: async () => {
        throw new Error("ağ yok");
      },
    });
    expect(pre.ok).toBe(false);
    expect(pre.reason).toContain("konum alınamadı");
    expect(pre.attempts).toHaveLength(3);
    expect(pre.lat).toBeUndefined();
  });
});

describe("e2e_net_location — gerçek IP çifti kanıtı", () => {
  const preflight = { ok: true, lat: 40.2140089, lon: 28.91567, provider: "ipwho.is", place: "Nilufer" };

  it("aynı gerçek konum: yer değişimi 0 m → 15 m kapısı da reddeder", () => {
    const ip = {
      first: { lat: 40.2140089, lon: 28.91567, at: 1 },
      second: { lat: 40.2140089, lon: 28.91567, at: 2 },
    };
    const phase = realIpPairEvidence({ preflight, ip });
    expect(phase.checks.every((c) => c.ok)).toBe(true);
    expect(phase.info.ipReal.distanceM).toBe(0);
    expect(phase.info.ipReal.minMoveM).toBe(15);
  });

  it("sabitlenmiş çift (~1,1 km) 15 m kapısını GEÇER — koşumda reddi kaynak kapısı verir", () => {
    const ip = {
      first: { lat: 41.0082, lon: 28.9784, at: 1 },
      second: { lat: 41.0182, lon: 28.9784, at: 2 },
    };
    const phase = realIpPairEvidence({ preflight, ip });
    const distance = phase.checks.find((c) => c.name.includes("15 m"));
    expect(distance.ok).toBe(false);
    expect(phase.info.ipReal.distanceM).toBeGreaterThan(1000);
  });

  it("konum yoksa mesafe uydurmaz (null + kırmızı)", () => {
    const phase = realIpPairEvidence({ preflight, ip: { first: null, second: null } });
    expect(phase.info.ipReal.distanceM).toBeNull();
    expect(phase.checks.find((c) => c.name.includes("15 m")).ok).toBe(false);
  });

  it("gerçek ağ yanıtı yoksa ön kontrol kırmızı (hüküm yine Node'da)", () => {
    const phase = realIpPairEvidence({ preflight: { ok: false }, ip: null });
    expect(phase.checks[0].ok).toBe(false);
    expect(phase.info.ipReal.provider).toBeNull();
  });
});

describe("e2e_net_location — gerçek ağ akışı (tek yardımcı)", () => {
  it("sıra korunur: yanıt → sayfa → hazırlık → iki düzeltme; kanıt birleşime eklenir", async () => {
    const calls = [];
    const phases = [];
    const result = await runRealIpFlow({
      log: () => {},
      pageEval: async (expression) => { calls.push(expression); },
      step: async (name) => {
        calls.push(`step:${name}`);
        return {
          info: {
            ip: {
              first: { lat: 40.2140089, lon: 28.91567, at: 1 },
              second: { lat: 40.2140089, lon: 28.91567, at: 2 },
            },
          },
        };
      },
      phases,
      preflight: async () => ({ ok: true, lat: 40.2140089, lon: 28.91567, provider: "ipwho.is" }),
    });
    expect(calls[0]).toContain("window.__netProbe.realIp");
    expect(calls[0]).toContain("ipwho.is");
    expect(calls[1]).toContain("panel hazırlığı");
    expect(calls[2]).toContain("iki IP düzeltmesi");
    expect(result.ipPreflight.provider).toBe("ipwho.is");
    expect(phases).toHaveLength(1);
    expect(phases[0].info.ipReal.distanceM).toBe(0);
  });

  it("gerçek yanıt yoksa patlar ve sayfaya hiçbir şey yazmaz", async () => {
    const calls = [];
    await expect(runRealIpFlow({
      log: () => {},
      pageEval: async (expression) => { calls.push(expression); },
      step: async () => { throw new Error("adım koşmamalı"); },
      phases: [],
      preflight: async () => ({ ok: false, reason: "konum alınamadı (3 servis)" }),
    })).rejects.toThrow(/konum alınamadı/);
    expect(calls).toHaveLength(0);
  });
});

describe("e2e_net_location — IP çifti", () => {
  it("iki farklı konum verir (yön oku üretilmemeli), aynı boylamda", () => {
    const [a, b] = ipPairPayloads();
    expect(a.success).toBe(true);
    expect(b.success).toBe(true);
    expect(a.latitude).not.toBe(b.latitude);
    expect(a.longitude).toBe(b.longitude);
  });
});

describe("e2e_net_location — adım raporu birleştirme", () => {
  it("kontrolleri sırayla toplar, info'yu birleştirir, bozuk girdiyi atlar", () => {
    const merged = mergePhases([
      { checks: [{ name: "a", ok: true }], info: { manual: { at: 1 } }, errors: ["e1"] },
      null,
      { checks: [{ name: "b", ok: false, detail: "x" }, { bad: true }], info: { auto: { cached: true } } },
      { checks: "yok", info: null, errors: [null, "e2"] },
    ]);
    expect(merged.checks.map((c) => c.name)).toEqual(["a", "b"]);
    expect(merged.checks[1]).toMatchObject({ name: "b", ok: false, detail: "x" });
    expect(merged.info).toEqual({ manual: { at: 1 }, auto: { cached: true } });
    expect(merged.errors).toEqual(["e1", "e2"]);
  });

  it("boş girdide boş rapor döner (uydurma kontrol yok)", () => {
    expect(mergePhases()).toEqual({ checks: [], info: {}, errors: [] });
  });
});
