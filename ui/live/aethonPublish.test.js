/**
 * aethonPublish.test.js — PC → AETHON yayıncısı.
 *
 * AETHON sözleşmesi bu makinede ÖLÇÜLDÜ (0.4.554): yetki başlığı `x-api-key`,
 * `payload` DİZGE, yayın yolu `/api/v1/broadcast`, geçmiş `/api/v1/ledger`.
 * Bu testler o sözleşmeyi ve dürüstlük kapılarını kilitler:
 *  - ölçüm yoksa istek HİÇ gitmez (boş yayın yok),
 *  - gövde `payload`ı dizge taşır (nesne 422 verir),
 *  - hata durumu yutulmaz (401/422 ayrı cümle), canlı okuma durmaz,
 *  - gelen kayıt yalnız bizim konudan ve geçerli noktalarla çözülür.
 */
import { describe, expect, it, vi } from "vitest";

import {
  AETHON_DEV_KEY,
  AETHON_TOPIC,
  aethonBroadcastBody,
  aethonBroadcastUrl,
  aethonStatusText,
  createAethonPublisher,
  snapshotFromAethonRecord,
} from "./aethonPublish.js";

const snapshot = {
  at: 1_800_000_000_000,
  unit: "m",
  positionNote: "konum ölçüldü",
  row: [1, 2],
  record: { active: false, text: "kayıt yok" },
  points: [{ x: 0, y: 0, magnetic: 12.5 }],
};

describe("aethonBroadcastBody", () => {
  it("payload DİZGE (AETHON nesne kabul etmiyor: 422)", () => {
    const body = aethonBroadcastBody(snapshot);
    expect(body.topic).toBe(AETHON_TOPIC);
    expect(typeof body.payload).toBe("string");
    const parsed = JSON.parse(body.payload);
    expect(parsed.points).toEqual(snapshot.points);
    expect(parsed.unit).toBe("m");
    expect(parsed.device_id).toBe("votex-pc");
  });

  it("boş/noktasız anlık görüntü yayınlanmaz", () => {
    expect(aethonBroadcastBody(null)).toBe(null);
    expect(aethonBroadcastBody({ ...snapshot, points: [] })).toBe(null);
  });

  it("adres tek yerden ve sondaki eğik çizgi temizlenir", () => {
    expect(aethonBroadcastUrl()).toBe("http://127.0.0.1:9090/api/v1/broadcast");
    expect(aethonBroadcastUrl("http://127.0.0.1:9390/")).toBe("http://127.0.0.1:9390/api/v1/broadcast");
  });
});

describe("snapshotFromAethonRecord", () => {
  const record = {
    topic: AETHON_TOPIC,
    timestamp: 1_800_000_000_000,
    payload: JSON.stringify({ at: 1_800_000_000_000, unit: "m", points: [{ x: 1, y: 2, magnetic: 9 }] }),
  };

  it("bizim konudan gelen kaydı anlık görüntüye çevirir", () => {
    const out = snapshotFromAethonRecord(record);
    expect(out.points).toEqual([{ x: 1, y: 2, magnetic: 9 }]);
    expect(out.unit).toBe("m");
  });

  it("başka konu / bozuk gövde / noktasız kayıt ölçüm sayılmaz", () => {
    expect(snapshotFromAethonRecord({ ...record, topic: "iot.telemetry" })).toBe(null);
    expect(snapshotFromAethonRecord({ ...record, payload: "{bozuk" })).toBe(null);
    expect(snapshotFromAethonRecord({ ...record, payload: JSON.stringify({ points: [] }) })).toBe(null);
    expect(snapshotFromAethonRecord({ ...record, payload: JSON.stringify({ points: [{ x: "a", y: 1, magnetic: 1 }] }) })).toBe(null);
    expect(snapshotFromAethonRecord(null)).toBe(null);
  });
});

describe("createAethonPublisher", () => {
  const read = () => ({ points: snapshot.points, positionNote: "konum ölçüldü", unit: "m" });

  it("başarılı yayın durum satırını doldurur (index + eş düğüm)", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, index: 7, peers_notified: 2 }) }));
    const pub = createAethonPublisher({ fetchImpl, read, now: () => snapshot.at });
    expect(await pub.publish()).toBe(true);
    expect(pub.state).toMatchObject({ ok: true, points: 1, index: 7, peers: 2, sent: 1 });
    expect(aethonStatusText(pub.state)).toContain("yayında");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toContain("/api/v1/broadcast");
    expect(init.headers["x-api-key"]).toBe(AETHON_DEV_KEY);
    expect(typeof JSON.parse(init.body).payload).toBe("string");
  });

  it("ölçüm yoksa istek GİTMEZ (boş yayın yok)", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    const pub = createAethonPublisher({ fetchImpl, read: () => ({ points: [] }) });
    expect(await pub.publish()).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(pub.state.error).toContain("ölçüm yok");
  });

  it("401/422 ayrı sebep yazar, durum 'yayında' demez", async () => {
    const f401 = vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) }));
    const p1 = createAethonPublisher({ fetchImpl: f401, read });
    expect(await p1.publish()).toBe(false);
    expect(p1.state.error).toContain("anahtar");
    expect(aethonStatusText(p1.state)).toContain("yayın yok");

    const f422 = vi.fn(async () => ({ ok: false, status: 422, json: async () => ({}) }));
    const p2 = createAethonPublisher({ fetchImpl: f422, read });
    expect(await p2.publish()).toBe(false);
    expect(p2.state.error).toContain("422");
  });

  it("fetch atarsa (daemon kapalı) hata yutulmaz, yayıncı çökmez", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });
    const pub = createAethonPublisher({ fetchImpl, read });
    expect(await pub.publish()).toBe(false);
    expect(pub.state.error).toContain("ECONNREFUSED");
  });
});
