/**
 * aethonFeed.test.js — TABLET: yerel AETHON defterinden yayın okuma.
 *
 * Ölçülen sözleşme (gerçek daemon, 0.4.554): `GET /api/v1/ledger` + `x-api-key`,
 * kayıt `{topic, payload(dizge), timestamp}`. Kapılar: tazelik, konu filtresi,
 * uydurma nokta yok, hata sebebi saklanır.
 */
import { describe, expect, it, vi } from "vitest";

import {
  AETHON_STALE_MS,
  aethonFeedText,
  aethonLedgerUrl,
  createAethonReader,
  latestTopicRecord,
  readAethonRecord,
} from "./aethonFeed.js";
import { AETHON_TOPIC } from "./aethonPublish.js";

const NOW = 1_800_000_000_000;
const recordAt = (at, extra = {}) => ({
  topic: AETHON_TOPIC,
  timestamp: at,
  payload: JSON.stringify({ at, unit: "m", points: [{ x: 0, y: 0, magnetic: 12.5 }], ...extra }),
});
const respond = (records) => async () => ({ ok: true, status: 200, json: async () => ({ ok: true, count: records.length, records }) });

describe("latestTopicRecord", () => {
  it("son bizim konudaki kaydı seçer, başka konuyu atlar", () => {
    const list = [{ topic: "iot.telemetry", payload: "{}" }, recordAt(NOW), { topic: "audit.x", payload: "{}" }];
    expect(latestTopicRecord(list).timestamp).toBe(NOW);
    expect(latestTopicRecord([{ topic: "iot.telemetry", payload: "{}" }])).toBe(null);
    expect(latestTopicRecord(null)).toBe(null);
  });
});

describe("readAethonRecord — tazelik kapısı", () => {
  it("taze kayıt anlık görüntü verir", () => {
    const out = readAethonRecord(recordAt(NOW), { now: NOW + 500 });
    expect(out.snapshot.points).toHaveLength(1);
    expect(out.reason).toBe(null);
  });

  it("bayat kayıt nokta DÖNDÜRMEZ ve sebep yazar", () => {
    const out = readAethonRecord(recordAt(NOW), { now: NOW + AETHON_STALE_MS + 1000 });
    expect(out.snapshot).toBe(null);
    expect(out.reason).toContain("bayat");
  });

  it("bozuk/boş kayıt çözülmez", () => {
    expect(readAethonRecord(null).reason).toContain("kaydı yok");
    expect(readAethonRecord({ topic: AETHON_TOPIC, payload: "{bozuk" }).reason).toContain("çözülemedi");
    expect(readAethonRecord({ topic: AETHON_TOPIC, payload: JSON.stringify({ points: [] }) }).reason).toContain("çözülemedi");
  });
});

describe("createAethonReader", () => {
  it("defteri x-api-key ile okur ve son yayını döndürür", async () => {
    const fetchImpl = vi.fn(respond([{ topic: "bootstrap", payload: "seed" }, recordAt(NOW)]));
    const reader = createAethonReader({ fetchImpl, apiKey: "k", now: () => NOW + 200 });
    const snap = await reader.readSnapshot();
    expect(snap.points).toEqual([{ x: 0, y: 0, magnetic: 12.5 }]);
    expect(reader.state).toMatchObject({ ok: true, points: 1 });
    expect(aethonFeedText(reader.state)).toContain("yayın alınıyor");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(aethonLedgerUrl());
    expect(init.headers["x-api-key"]).toBe("k");
  });

  it("kayıt yoksa/bayatsa null döner, durum 'yayın yok' der", async () => {
    const empty = createAethonReader({ fetchImpl: respond([]), now: () => NOW });
    expect(await empty.readSnapshot()).toBe(null);
    expect(empty.state.reason).toContain("kaydı yok");
    expect(aethonFeedText(empty.state)).toContain("yayın yok");

    const stale = createAethonReader({ fetchImpl: respond([recordAt(NOW)]), now: () => NOW + AETHON_STALE_MS + 1 });
    expect(await stale.readSnapshot()).toBe(null);
    expect(stale.state.reason).toContain("bayat");
  });

  it("AETHON yoksa hata sebebi saklanır (uydurma nokta yok)", async () => {
    const down = createAethonReader({
      fetchImpl: async () => {
        throw new Error("ECONNREFUSED");
      },
    });
    expect(await down.readSnapshot()).toBe(null);
    expect(down.state.reason).toContain("ECONNREFUSED");
    expect(aethonFeedText(down.state)).toContain("yayın yok");

    const unauthorized = createAethonReader({ fetchImpl: async () => ({ ok: false, status: 401 }) });
    expect(await unauthorized.readSnapshot()).toBe(null);
    expect(unauthorized.state.reason).toContain("401");
  });

  it("onSnapshot taze yayında bir kez çağrılır", async () => {
    const seen = [];
    const reader = createAethonReader({ fetchImpl: respond([recordAt(NOW)]), now: () => NOW, onSnapshot: (s) => seen.push(s) });
    await reader.readSnapshot();
    expect(seen).toHaveLength(1);
  });
});
