/**
 * relayPublish.test.js — masaüstü yayıncısı.
 *
 * Ölçülen iddialar:
 *  - Ölçüm yoksa yayın GÖNDERİLMEZ (boş liste tablette "harita boş" gibi okunur).
 *  - Birim yalnız `m` iken metre taşınır (adım ızgarası metre diye yazılmaz).
 *  - Köprü kapalıysa canlı okuma DURMAZ: hata durumda saklanır, fırlatılmaz.
 */
import { describe, expect, it, vi } from "vitest";
import { RELAY_MAX_POINTS, relayPayload } from "./relayPublish.js";
import { createRelayPublisher } from "./relayPublish.js";

const points = [
  { x: 1, y: 2, magnetic: 40 },
  { x: 3, y: 4, magnetic: 55 },
];

describe("relayPayload", () => {
  it("noktaları, birimi ve konum notunu taşır", () => {
    const out = relayPayload({ points, unit: "m", positionNote: "konum: ölçüldü", now: 5 });
    expect(out.at).toBe(5);
    expect(out.unit).toBe("m");
    expect(out.points).toHaveLength(2);
    expect(out.positionNote).toBe("konum: ölçüldü");
  });

  it("ölçüm yoksa null döner", () => {
    expect(relayPayload({ points: [] })).toBe(null);
    expect(relayPayload({ points: [{ x: 1 }] })).toBe(null);
  });

  it("birim kanıtsızsa metre iddiası taşınmaz", () => {
    expect(relayPayload({ points, unit: null }).unit).toBe(null);
    expect(relayPayload({ points, unit: "cm" }).unit).toBe(null);
  });

  it("nokta sınırını aşınca en yenileri tutar", () => {
    const many = Array.from({ length: RELAY_MAX_POINTS + 3 }, (_, i) => ({ x: i, y: 0, magnetic: 1 }));
    const out = relayPayload({ points: many });
    expect(out.points).toHaveLength(RELAY_MAX_POINTS);
    expect(out.points[0].x).toBe(3);
  });
});

describe("createRelayPublisher", () => {
  it("başarılı yayında durumu günceller", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200 }));
    const publisher = createRelayPublisher({
      read: () => ({ points, unit: "m", positionNote: "" }),
      fetchImpl,
      now: () => 42,
    });
    expect(await publisher.publish()).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(publisher.state.ok).toBe(true);
    expect(publisher.state.points).toBe(2);
    expect(publisher.state.at).toBe(42);
  });

  it("köprü kapalıyken fırlatmaz, sebebi durumda tutar", async () => {
    const publisher = createRelayPublisher({
      read: () => ({ points, unit: "m" }),
      fetchImpl: async () => { throw new Error("ECONNREFUSED"); },
    });
    expect(await publisher.publish()).toBe(false);
    expect(publisher.state.ok).toBe(false);
    expect(publisher.state.error).toContain("ECONNREFUSED");
  });

  it("ölçüm yoksa istek atmaz", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200 }));
    const publisher = createRelayPublisher({ read: () => ({ points: [] }), fetchImpl });
    expect(await publisher.publish()).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(publisher.state.error).toContain("ölçüm yok");
  });

  it("start/stop aralığı kurar ve temizler", () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200 }));
    const publisher = createRelayPublisher({ read: () => ({ points }), fetchImpl, intervalMs: 1000 });
    publisher.start();
    vi.advanceTimersByTime(2100);
    publisher.stop();
    expect(fetchImpl.mock.calls.length).toBeGreaterThanOrEqual(2);
    const after = fetchImpl.mock.calls.length;
    vi.advanceTimersByTime(3000);
    expect(fetchImpl.mock.calls.length).toBe(after);
    vi.useRealTimers();
  });
});
