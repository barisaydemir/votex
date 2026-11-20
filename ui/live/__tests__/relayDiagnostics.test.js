/**
 * relayDiagnostics.test.js — köprüde TEŞHİS SATIRI · KAYIT KÜNYESİ · KOMUT KUYRUĞU.
 *
 * Ölçülen iddialar:
 *  - Tablet, masaüstünün çözdüğü satırı alır (12 kanal monitörü/prob dönmesi
 *    buna bağlı); okunamayan alan uydurulmaz.
 *  - Kayıt künyesi masaüstünden taşınır (tablet \"kayıt açık\" uydurmaz).
 *  - Ölçüm YAZMASI hâlâ yalnız geri döngüden; komut ağdan gelir ama sabit
 *    eylem listesiyle sınırlıdır ve masaüstü onu geri döngüden TÜKETİR.
 */
import { describe, expect, it } from "vitest";
import {
  RELAY_MAX_ROW_VALUES,
  RELAY_COMMAND_ACTIONS,
  RELAY_TOKEN_HEADER,
  createPairing,
  handleRelayRequest,
  pairWithPin,
  sanitiseMag,
  sanitiseRecord,
  sanitiseRow,
  sanitiseSnapshot,
} from "../../../scripts/liveRelay.mjs";
import { relayPayload } from "../relayPublish.js";
import { createRelayReader, relaySnapshotFromJson } from "../relayClient.js";
import { buildDataGrid } from "../../hybrid/dataGrid.js";
import { vectorEdgeSegments } from "../../hybrid/vectorEdges.js";

const points = [{ x: 1, y: 2, magnetic: 40 }];

describe("sanitiseRow / sanitiseRecord", () => {
  it("yalnız sonlu sayıları tutar, uydurma 0 yazmaz", () => {
    expect(sanitiseRow([1, "2", null, "a", 3])).toEqual([1, 2, 3]);
    expect(sanitiseRow([])).toBe(null);
    expect(sanitiseRow("1,2,3")).toBe(null);
  });

  it("satır uzunluğu sınırlıdır", () => {
    const long = Array.from({ length: RELAY_MAX_ROW_VALUES + 20 }, (_, i) => i);
    expect(sanitiseRow(long)).toHaveLength(RELAY_MAX_ROW_VALUES);
  });

  it("kayıt künyesini sadeleştirir", () => {
    expect(sanitiseRecord({ active: true, text: "kayıt: 1 024 bayt" }))
      .toEqual({ active: true, text: "kayıt: 1 024 bayt" });
    expect(sanitiseRecord({ active: false, text: "" })).toBe(null);
    expect(sanitiseRecord(null)).toBe(null);
  });
});

describe("bx/by/bz köprüde", () => {
  it("üç ekseni taşır; eksik/bozuk üçlüyü atar (sıfır uydurmaz)", () => {
    expect(sanitiseMag([1, 2, 3])).toEqual([1, 2, 3]);
    expect(sanitiseMag([1, null, 3])).toBe(null);
    expect(sanitiseMag([1, 2])).toBe(null);
  });

  it("yayın → sunucu → tablet aynı vektörü korur", () => {
    const withVector = { x: 1, y: 2, magnetic: 40, mag: [3, 4, 5] };
    const payload = relayPayload({ points: [withVector], now: 7 });
    expect(payload.points[0].mag).toEqual([3, 4, 5]);

    const stored = sanitiseSnapshot(payload, { now: () => 8 }).snapshot;
    expect(stored.points[0].mag).toEqual([3, 4, 5]);

    const snap = relaySnapshotFromJson(stored);
    expect(snap.points[0].mag).toEqual([3, 4, 5]);
  });

  it("eski yayında vektör yoksa alan eklenmez", () => {
    const payload = relayPayload({ points: [{ x: 1, y: 2, magnetic: 40 }], now: 7 });
    expect(payload.points[0]).not.toHaveProperty("mag");
    expect(relaySnapshotFromJson(payload).points[0]).not.toHaveProperty("mag");
  });

  it("tablet köprüden aldığı vektörle AYNI kenarı çıkarır", () => {
    const points = [];
    for (let gy = 0; gy < 9; gy += 1) {
      for (let gx = 0; gx < 9; gx += 1) {
        points.push({
          x: (gx + 0.5) / 9,
          y: (gy + 0.5) / 9,
          magnetic: 20,
          mag: [gx < 4 ? 0 : 100, 20, 5],
        });
      }
    }
    const published = relayPayload({ points, unit: "m", now: 7 });
    const tablet = relaySnapshotFromJson(sanitiseSnapshot(published, { now: () => 8 }).snapshot);
    const grid = buildDataGrid({ points: tablet.points, frame: { widthM: 1, lengthM: 1 }, gridRes: 9 });
    const edges = vectorEdgeSegments(grid.cells, { gridRes: 9 });
    expect(edges.vectorCells).toBe(81);
    expect(edges.edgeCells).toBeGreaterThan(0);
    expect(edges.segments.length).toBeGreaterThan(0);
  });
});

describe("yayın gövdesi ve okuyucu", () => {
  it("masaüstü yayını satırı ve kayıt künyesini taşır", () => {
    const payload = relayPayload({
      points,
      unit: "m",
      row: [1, 1002, 998, 1200, 30, 40],
      record: { active: true, text: "kayıt: 4 096 bayt" },
      now: 7,
    });
    expect(payload.row).toEqual([1, 1002, 998, 1200, 30, 40]);
    expect(payload.record).toEqual({ active: true, text: "kayıt: 4 096 bayt" });
  });

  it("tablet satırı ve kayıt künyesini okur", () => {
    const snap = relaySnapshotFromJson({
      at: 1000,
      unit: "m",
      points,
      row: [5, 6, 7],
      record: { active: false, text: "kayıt yok" },
    });
    expect(snap.row).toEqual([5, 6, 7]);
    expect(snap.record).toEqual({ active: false, text: "kayıt yok" });
  });

  it("okuyucu satırı/künyeyi taze yayında verir, bayatta vermez", async () => {
    let now = 1500;
    const reader = createRelayReader({
      baseUrl: "http://pc:1422",
      now: () => now,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          at: 1000, unit: "m", points, row: [9, 10], record: { active: true, text: "kayıt açık" },
        }),
      }),
    });
    await reader.poll();
    expect(reader.row()).toEqual([9, 10]);
    expect(reader.record()).toEqual({ active: true, text: "kayıt açık" });
    now = 1000 + 10_000;
    expect(reader.row()).toBe(null);
    expect(reader.record()).toBe(null);
  });
});

describe("komut kuyruğu", () => {
  const store = () => {
    const pairing = createPairing();
    const token = pairWithPin(pairing, pairing.pin).token;
    return { snapshot: null, commands: [], pairing, token };
  };

  it("kayıt komutunu kuyruğa alır (eşleşmiş cihaz)", () => {
    const s = store();
    const out = handleRelayRequest({
      method: "POST", url: "/command", remoteAddress: "192.168.1.40",
      body: JSON.stringify({ action: "record.start" }), store: s, now: () => 1000,
      headers: { [RELAY_TOKEN_HEADER]: s.token },
    });
    expect(out.status).toBe(200);
    expect(s.commands).toHaveLength(1);
    expect(s.commands[0].action).toBe("record.start");
  });

  it("sabit liste dışındaki eylemi reddeder (kuyruğa girmez)", () => {
    const s = store();
    const out = handleRelayRequest({
      method: "POST", url: "/command", remoteAddress: "192.168.1.40",
      body: JSON.stringify({ action: "dosya.sil" }), store: s,
      headers: { [RELAY_TOKEN_HEADER]: s.token },
    });
    expect(out.status).toBe(422);
    expect(JSON.parse(out.body).allowed).toEqual(RELAY_COMMAND_ACTIONS);
    expect(s.commands).toHaveLength(0);
  });

  it("komut yalnız masaüstünden (geri döngü) tüketilir ve kuyruk boşalır", () => {
    const s = store();
    handleRelayRequest({
      method: "POST", url: "/command", remoteAddress: "192.168.1.40",
      body: JSON.stringify({ action: "record.stop" }), store: s,
      headers: { [RELAY_TOKEN_HEADER]: s.token },
    });
    const remote = handleRelayRequest({ method: "GET", url: "/commands", remoteAddress: "192.168.1.40", store: s });
    expect(remote.status).toBe(403);
    expect(s.commands).toHaveLength(1);
    const local = handleRelayRequest({ method: "GET", url: "/commands", remoteAddress: "127.0.0.1", store: s });
    expect(JSON.parse(local.body).commands).toHaveLength(1);
    expect(s.commands).toHaveLength(0);
  });

  it("ölçüm yazması HÂLÂ yalnız geri döngüden (ağ 403)", () => {
    const s = store();
    const out = handleRelayRequest({
      method: "POST", url: "/publish", remoteAddress: "192.168.1.40",
      body: JSON.stringify({ points }), store: s,
    });
    expect(out.status).toBe(403);
    expect(s.snapshot).toBe(null);
  });

  it("eşleşmemiş LAN cihazı ölçüm okuyamaz; PIN token'ı okumayı açar", () => {
    const s = store();
    const denied = handleRelayRequest({
      method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s,
    });
    expect(denied.status).toBe(401);
    expect(JSON.parse(denied.body).pairingRequired).toBe(true);
    const opened = handleRelayRequest({
      method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s,
      headers: { [RELAY_TOKEN_HEADER]: s.token },
    });
    expect(opened.status).toBe(200);
  });

  it("eşleştirme bilgisi LAN'a sızmaz; PIN ile token alınır", () => {
    const s = store();
    const remote = handleRelayRequest({
      method: "GET", url: "/pairing", remoteAddress: "192.168.1.40", store: s,
    });
    expect(remote.status).toBe(403);
    const local = handleRelayRequest({
      method: "GET", url: "/pairing", remoteAddress: "127.0.0.1", store: s,
    });
    expect(local.status).toBe(200);
    const pin = JSON.parse(local.body).pin;
    const wrong = handleRelayRequest({
      method: "POST", url: "/pair", remoteAddress: "192.168.1.40", store: s,
      body: JSON.stringify({ pin: pin === "000000" ? "111111" : "000000" }),
    });
    expect(wrong.status).toBe(401);
    const paired = handleRelayRequest({
      method: "POST", url: "/pair", remoteAddress: "192.168.1.40", store: s,
      body: JSON.stringify({ pin }),
    });
    expect(paired.status).toBe(200);
    expect(JSON.parse(paired.body).token).toMatch(/^[0-9a-f]{64}$/);
  });
});
