import { describe, expect, it } from "vitest";

import { dbmOf, packetRateOf, recoverySummary } from "./linkRecoveryProbe.mjs";

describe("linkRecoveryProbe — metin çözümü", () => {
  it("paket hızını metinden okur, ölçülmüyorsa null (sayı uydurmaz)", () => {
    expect(packetRateOf("Bağlı · 19 paket/sn · son veri 0 ms önce")).toBe(19);
    expect(packetRateOf("Bağlı · 19,5 paket/sn · son veri 0 ms önce")).toBe(19.5);
    expect(packetRateOf("Bağlı · hız ölçülüyor · son veri 0 ms önce")).toBeNull();
    expect(packetRateOf("")).toBeNull();
    expect(packetRateOf(null)).toBeNull();
  });

  it("dBm değerini listeden okur, yoksa null", () => {
    expect(dbmOf("PROTON · -58 dBm")).toBe(-58);
    expect(dbmOf("PROTON · -58,5 dBm")).toBe(-58.5);
    expect(dbmOf("PROTON")).toBeNull();
    expect(dbmOf(undefined)).toBeNull();
  });
});

describe("linkRecoveryProbe — kesinti/toparlanma çevrimi", () => {
  it("kesinti + toparlanmayı zaman damgalarıyla çözer", () => {
    const result = recoverySummary([
      { t: 1_000, level: "ok", text: "Bağlı · 19 paket/sn · son veri 0 ms önce" },
      { t: 1_300, level: "waiting", text: "Yeniden bağlanıyor · deneme 1" },
      { t: 2_600, level: "offline", text: "Bağlı değil" },
      { t: 3_900, level: "ok", text: "Bağlı · 21 paket/sn · son veri 0 ms önce" },
    ]);
    expect(result.ok).toBe(true);
    expect(result.cutAt).toBe(1_300);
    expect(result.offlineAt).toBe(2_600);
    expect(result.resumedAt).toBe(3_900);
    expect(result.outageMs).toBe(2_600);
    expect(result.rateBefore).toBe(19);
    expect(result.rateAfter).toBe(21);
  });

  it("toparlanma görülmezse hüküm 'toparlanma görülmedi', koptu anı yazılır", () => {
    const result = recoverySummary([
      { t: 1_000, level: "ok", text: "Bağlı · 19 paket/sn · son veri 0 ms önce" },
      { t: 1_500, level: "offline", text: "Bağlı değil" },
    ]);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("toparlanma görülmedi");
    expect(result.cutAt).toBe(1_500);
    expect(result.offlineAt).toBe(1_500);
    expect(result.rateBefore).toBe(19);
  });

  it("kesinti görülmezse hüküm kurulmaz (kesinti uydurulmaz)", () => {
    const result = recoverySummary([
      { t: 1_000, level: "ok", text: "Bağlı · 19 paket/sn · son veri 0 ms önce" },
    ]);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("kesinti görülmedi");
  });

  it("paket hızı olmayan 'ok' taban sayılmaz", () => {
    const result = recoverySummary([
      { t: 1_000, level: "ok", text: "Bağlı · hız ölçülüyor · son veri 0 ms önce" },
      { t: 1_500, level: "offline", text: "Bağlı değil" },
    ]);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("veri akışı (ok) görülmedi");
  });

  it("damgasız örnek '0 ms' sayılmaz (Number(null) === 0 tuzağı)", () => {
    const result = recoverySummary([
      { t: null, level: "ok", text: "Bağlı · 19 paket/sn · son veri 0 ms önce" },
      { t: 1_000, level: "ok", text: "Bağlı · 19 paket/sn · son veri 0 ms önce" },
      { t: 1_500, level: "offline", text: "Bağlı değil" },
    ]);
    expect(result.ok).toBe(false);
    expect(result.cutAt).toBe(1_500);
  });

  it("boş ve bozuk kayıt çökertmez", () => {
    expect(recoverySummary([]).ok).toBe(false);
    expect(recoverySummary(null).ok).toBe(false);
    expect(recoverySummary([{}]).ok).toBe(false);
  });
});
