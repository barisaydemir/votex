/**
 * aethonCheck.test.js — tek komutluk yayın kontrolünün saf kararları.
 *
 * Ölçülen iddialar:
 *  - AETHON defteri: bizim konu + tazelik + çözülebilen nokta (yoksa "geldi" DEMEZ),
 *  - köprü: iki okuma arasında DEĞİŞMEZSE "akıyor" demez (donmuş yayın canlı sayılmaz),
 *  - çıkış kodu üç kademeli: 0 taze · 1 ulaşıldı ama yayın yok · 2 hiçbir yol yok,
 *  - rapor metni sebebi ve sonraki adımı yazar (sessiz başarısızlık yok).
 */
import { describe, expect, it } from "vitest";

import {
  aethonReading,
  checkVerdict,
  relayFlow,
  relayReading,
  reportLines,
} from "./aethonCheck.mjs";
import { AETHON_TOPIC } from "../ui/live/aethonPublish.js";
import { AETHON_STALE_MS } from "../ui/live/aethonFeed.js";

const payload = (points, at) => JSON.stringify({ at, unit: null, positionNote: "", row: null, record: null, points });

const record = (at, points = [{ x: 1, y: 2, magnetic: 30 }, { x: 3, y: 4, magnetic: 31 }]) => ({
  index: 1,
  topic: AETHON_TOPIC,
  timestamp: at,
  payload: payload(points, at),
  payload_encoding: "utf8",
});

describe("aethonReading", () => {
  it("taze kayıt → noktalar çözülür", () => {
    const now = 10_000;
    const out = aethonReading({ records: [record(now - 1000)], now });
    expect(out.fresh).toBe(true);
    expect(out.points).toBe(2);
    expect(out.ageMs).toBe(1000);
    expect(out.topicRecords).toBe(1);
  });

  it("bayat kayıt → taze DEĞİL, sebep yazılır", () => {
    const now = 100_000;
    const out = aethonReading({ records: [record(now - AETHON_STALE_MS - 5000)], now });
    expect(out.fresh).toBe(false);
    expect(out.reason).toContain("bayat");
    expect(out.points).toBe(0);
  });

  it("başka konu / bozuk yayın 'geldi' sayılmaz", () => {
    const now = 10_000;
    expect(aethonReading({ records: [{ ...record(now), topic: "baska.konu" }], now }).fresh).toBe(false);
    expect(aethonReading({ records: [{ ...record(now), payload: "{}" }], now }).fresh).toBe(false);
    expect(aethonReading({ records: [], now }).reason).toContain("kaydı yok");
  });

  it("bozuk `records` dizgesi çökertmez (Number(null) tuzağı yok)", () => {
    const out = aethonReading({ records: null, now: 5 });
    expect(out.records).toBe(0);
    expect(out.ageMs).toBe(null);
  });
});

describe("relayReading / relayFlow", () => {
  const snap = (points, at) => ({ at, points, unit: null, positionNote: "", row: null, record: null });

  it("taze yayın → nokta sayısı", () => {
    const out = relayReading({ payload: snap([{ x: 1, y: 2, magnetic: 3 }], 900), receivedAt: 1000, now: 1000 });
    expect(out.fresh).toBe(true);
    expect(out.points).toBe(1);
  });

  it("boş/bozuk yayın ve bayat alma taze sayılmaz", () => {
    expect(relayReading({ payload: snap([], 900), receivedAt: 1000, now: 1000 }).fresh).toBe(false);
    const stale = relayReading({ payload: snap([{ x: 1, y: 2, magnetic: 3 }], 900), receivedAt: 1000, now: 1000 + AETHON_STALE_MS + 1 });
    expect(stale.fresh).toBe(false);
    expect(stale.reason).toContain("bayat");
  });

  it("iki okuma aynıysa 'akıyor' DEMEZ", () => {
    expect(relayFlow({ first: { at: 5, points: 2 }, second: { at: 5, points: 2 } }).flowing).toBe(false);
    expect(relayFlow({ first: { at: 5, points: 2 }, second: { at: 6, points: 2 } }).flowing).toBe(true);
    expect(relayFlow({ first: null, second: null }).flowing).toBe(false);
  });
});

describe("checkVerdict", () => {
  it("taze AETHON ya da köprü → çıkış 0", () => {
    expect(checkVerdict({ aethon: { reachable: true, fresh: true }, relay: { skipped: true } })).toMatchObject({ ok: true, exitCode: 0, source: "aethon" });
    expect(checkVerdict({ aethon: { reachable: true, fresh: true }, relay: { reachable: true, fresh: true } }).source).toBe("ikisi");
  });

  it("erişildi ama yayın yok → 1 · hiçbir yol yok → 2", () => {
    expect(checkVerdict({ aethon: { reachable: true, fresh: false }, relay: { reachable: true, fresh: false } }).exitCode).toBe(1);
    expect(checkVerdict({ aethon: { reachable: false }, relay: { reachable: false } }).exitCode).toBe(2);
    expect(checkVerdict({ aethon: { reachable: false }, relay: { skipped: true } }).exitCode).toBe(2);
  });
});

describe("reportLines", () => {
  it("başarıda kaynağı, hatada sebebi + sonraki adımı yazar", () => {
    const ok = reportLines({ aethon: { reachable: true, fresh: true, version: "0.2.8", records: 4, points: 2, ageMs: 800 }, relay: { skipped: true } });
    expect(ok.join("\n")).toContain("ULAŞIYOR");
    expect(ok.join("\n")).toContain("2 nokta");

    const down = reportLines({ aethon: { reachable: false, baseUrl: "http://127.0.0.1:9090", reason: "fetch failed" }, relay: { skipped: true } });
    expect(down.join("\n")).toContain("BASLAT.cmd");
    expect(down.join("\n")).toContain("erişilemedi");

    const stale = reportLines({ aethon: { reachable: true, fresh: false, version: "0.2.8", records: 3, topicRecords: 2, reason: "yayın bayat (12 sn)" }, relay: { skipped: true } });
    expect(stale.join("\n")).toContain("TAZE VOTEX yayını YOK");
  });

  it("köprü donmuşsa sebebi yazar", () => {
    const lines = reportLines({ aethon: { skipped: true }, relay: { reachable: true, baseUrl: "http://x:1422", pageStatus: 200, contentType: "text/html", fresh: false, points: 2, reason: "iki okuma arasında yayın DEĞİŞMEDİ (donmuş)" } });
    expect(lines.join("\n")).toContain("donmuş");
    expect(lines.join("\n")).toContain("ölçüm geliyor olmalı");
  });
});
