/**
 * relayClient.test.js — tablet (tarayıcı) okuyucusu.
 *
 * Ölçülen iddialar:
 *  - Adres sayfanın ana makinesinden türetilir (köprü aynı IP'de, 1422'de).
 *  - Bayat yayın NOKTA DÖNDÜRMEZ: donmuş harita "canlı" sanılmaz.
 *  - Yayın yoksa/bozuksa nokta uydurulmaz, sebep metinde yazılır.
 *  - Birim yayından okunur; `m` değilse metre iddiası yok.
 */
import { describe, expect, it, vi } from "vitest";
import {
  RELAY_STALE_MS,
  createRelayReader,
  relayAddressHint,
  relayBaseUrl,
  relayNoteText,
  relaySnapshotFromJson,
} from "./relayClient.js";

const json = (points, extra = {}) => ({
  at: 1000,
  unit: "m",
  positionNote: "konum: ölçüldü",
  points,
  ...extra,
});

describe("relayBaseUrl", () => {
  it("sayfanın ana makinesini kullanır (tablet PC'nin IP'siyle açılır)", () => {
    expect(relayBaseUrl({ hostname: "192.168.1.23" })).toBe("http://192.168.1.23:1422");
    expect(relayBaseUrl({})).toBe("");
  });
});

describe("relayAddressHint", () => {
  it("IP ile açılmış sayfada ipucu yazmaz", () => {
    expect(relayAddressHint("192.168.1.23")).toBe("");
    expect(relayAddressHint("[::1]")).toBe("");
    expect(relayAddressHint("")).toBe("");
  });

  it("ad/localhost ile açılmış sayfada IP yolunu söyler (internetsiz ağda ad çözülmez)", () => {
    expect(relayAddressHint("pc-votex")).toContain("IP ile aç");
    expect(relayAddressHint("localhost")).toContain("IP ile aç");
  });
});

describe("relayNoteText · köprü adresi", () => {
  it("denenen köprü adresini ve hatayı yazar, IP sayfasında ipucu eklemez", () => {
    const state = { snapshot: null, error: "Failed to fetch", baseUrl: "http://192.168.1.23:1422", host: "192.168.1.23" };
    const text = relayNoteText(state, { now: 0 });
    expect(text).toContain("http://192.168.1.23:1422");
    expect(text).toContain("Failed to fetch");
    expect(text).not.toContain("IP ile aç");
  });

  it("sayfa adla açıldıysa adres ipucunu ekler", () => {
    const state = { snapshot: null, error: "", baseUrl: "http://pc-votex:1422", host: "pc-votex" };
    expect(relayNoteText(state, { now: 0 })).toContain("IP ile aç");
  });
});

describe("relaySnapshotFromJson", () => {
  it("noktaları, birimi ve notu okur", () => {
    const out = relaySnapshotFromJson(json([{ x: 1, y: 2, magnetic: 30 }]));
    expect(out.ok).toBe(true);
    expect(out.points).toHaveLength(1);
    expect(out.unit).toBe("m");
    expect(out.at).toBe(1000);
  });

  it("okunamayan noktayı atar, hepsi bozuksa ok=false ve sebep verir", () => {
    expect(relaySnapshotFromJson(json([{ x: 1, y: 2, magnetic: 30 }, { x: "a" }])).points).toHaveLength(1);
    const empty = relaySnapshotFromJson(json([]));
    expect(empty.ok).toBe(false);
    expect(empty.reason).toContain("ölçüm noktası yok");
    expect(relaySnapshotFromJson(null).ok).toBe(false);
  });

  it("birim yalnız 'm' ise metre", () => {
    expect(relaySnapshotFromJson(json([{ x: 1, y: 1, magnetic: 1 }], { unit: null })).unit).toBe(null);
  });
});

describe("relayNoteText", () => {
  it("taze yayında boş döner (satır nokta sayısını kendi yazar)", () => {
    const state = { snapshot: { ok: true }, at: 1000, error: "" };
    expect(relayNoteText(state, { now: 1500, staleMs: RELAY_STALE_MS })).toBe("");
  });

  it("bayat yayında sustuğunu ve yaşını yazar", () => {
    const state = { snapshot: { ok: true }, at: 1000, error: "" };
    const text = relayNoteText(state, { now: 1000 + RELAY_STALE_MS + 4000, staleMs: RELAY_STALE_MS });
    expect(text).toContain("yayını durdu");
    expect(text).toContain("10 sn");
  });

  it("yayın yokken hatayı/sebebi yazar", () => {
    expect(relayNoteText({ snapshot: null, error: "" }, { now: 0 })).toContain("köprü kapalı");
    expect(relayNoteText({ snapshot: null, error: "HTTP 502" }, { now: 0 })).toContain("HTTP 502");
  });
});

describe("createRelayReader", () => {
  const fetchOk = () => vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => json([{ x: 1, y: 2, magnetic: 30 }]),
  }));

  it("yoklamadan sonra noktaları döndürür ve birimi taşır", async () => {
    const reader = createRelayReader({ baseUrl: "http://pc:1422", fetchImpl: fetchOk(), now: () => 1500 });
    expect(await reader.poll()).toBe(true);
    expect(reader.readPoints()).toHaveLength(1);
    expect(reader.unit()).toBe("m");
    expect(reader.note()).toBe("");
  });

  it("bayat yayında boş liste ve birim null döner", async () => {
    let now = 1500;
    const reader = createRelayReader({ baseUrl: "http://pc:1422", fetchImpl: fetchOk(), now: () => now });
    await reader.poll();
    now = 1500 + RELAY_STALE_MS + 1;
    expect(reader.readPoints()).toEqual([]);
    expect(reader.unit()).toBe(null);
    expect(reader.note()).toContain("yayını durdu");
  });

  it("köprü yoksa nokta uydurmaz, sebebi durumda tutar", async () => {
    const reader = createRelayReader({
      baseUrl: "http://pc:1422",
      fetchImpl: async () => { throw new Error("ECONNREFUSED"); },
    });
    expect(await reader.poll()).toBe(false);
    expect(reader.readPoints()).toEqual([]);
    expect(reader.state.error).toContain("ECONNREFUSED");
  });

  it("boş yayında nokta döndürmez", async () => {
    const reader = createRelayReader({
      baseUrl: "http://pc:1422",
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ points: [], empty: true }) }),
    });
    expect(await reader.poll()).toBe(false);
    expect(reader.readPoints()).toEqual([]);
  });
});
