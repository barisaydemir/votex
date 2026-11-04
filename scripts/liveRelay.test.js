/**
 * liveRelay.test.js — MASAÜSTÜ → TABLET köprüsü (sunucu tarafı).
 *
 * Ölçülen iddialar:
 *  - YAZMA yalnız geri döngüden; ağdan gelen POST 403 alır (sahte ölçüm kapısı).
 *  - Okunamayan nokta atılır; hiç geçerli nokta yoksa yayın REDDEDİLİR.
 *  - Nokta sayısı sınırı EN YENİ lerden tutar (`RELAY_MAX_POINTS`).
 *  - Okuma (`GET /snapshot`) salt-okunurdur ve boş durumda da geçerli JSON döner.
 */
import { describe, expect, it } from "vitest";
import {
  RELAY_MAX_POINTS,
  handleRelayRequest,
  isLoopback,
  sanitiseSnapshot,
} from "./liveRelay.mjs";

const payload = (points, extra = {}) => ({
  at: 1_700_000_000_000,
  unit: "m",
  positionNote: "konum: ölçüldü",
  points,
  ...extra,
});

describe("isLoopback", () => {
  it("yalnız yerel adresleri kabul eder", () => {
    expect(isLoopback("127.0.0.1")).toBe(true);
    expect(isLoopback("::1")).toBe(true);
    expect(isLoopback("::ffff:127.0.0.1")).toBe(true);
    expect(isLoopback("192.168.1.40")).toBe(false);
    expect(isLoopback("")).toBe(false);
  });
});

describe("sanitiseSnapshot", () => {
  it("okunabilir noktaları sadeleştirir, birim ve notu taşır", () => {
    const out = sanitiseSnapshot(payload([{ x: 1, y: 2, magnetic: 50 }]));
    expect(out.ok).toBe(true);
    expect(out.snapshot.points).toEqual([{ x: 1, y: 2, magnetic: 50 }]);
    expect(out.snapshot.unit).toBe("m");
    expect(out.snapshot.positionNote).toBe("konum: ölçüldü");
  });

  it("okunamayan noktayı atar (uydurma değer yok)", () => {
    const out = sanitiseSnapshot(payload([
      { x: 1, y: 2, magnetic: 50 },
      { x: null, y: 2, magnetic: 50 },
      { x: 3, y: 4, magnetic: "yok" },
    ]));
    expect(out.snapshot.points).toHaveLength(1);
  });

  it("hiç geçerli nokta yoksa yayını reddeder", () => {
    expect(sanitiseSnapshot(payload([])).ok).toBe(false);
    expect(sanitiseSnapshot(payload([{ x: 1 }])).reason).toContain("ölçüm noktası yok");
    expect(sanitiseSnapshot(null).ok).toBe(false);
  });

  it("birim yalnız 'm' ise metre; adım ızgarası birimi null kalır", () => {
    expect(sanitiseSnapshot(payload([{ x: 1, y: 1, magnetic: 1 }], { unit: null })).snapshot.unit).toBe(null);
    expect(sanitiseSnapshot(payload([{ x: 1, y: 1, magnetic: 1 }], { unit: "cm" })).snapshot.unit).toBe(null);
  });

  it("nokta sınırını aşınca EN YENİ leri tutar ve düşen sayısını yazar", () => {
    const many = Array.from({ length: RELAY_MAX_POINTS + 5 }, (_, i) => ({ x: i, y: 0, magnetic: 1 }));
    const out = sanitiseSnapshot(payload(many));
    expect(out.snapshot.points).toHaveLength(RELAY_MAX_POINTS);
    expect(out.snapshot.points[0].x).toBe(5);
    expect(out.snapshot.dropped).toBe(5);
  });
});

describe("handleRelayRequest", () => {
  const store = () => ({ snapshot: null });
  const body = JSON.stringify(payload([{ x: 2, y: 3, magnetic: 77 }]));

  it("geri döngüden gelen yayını kabul eder ve anlık görüntüyü saklar", () => {
    const s = store();
    const out = handleRelayRequest({
      method: "POST", url: "/publish", remoteAddress: "127.0.0.1", body, store: s,
    });
    expect(out.status).toBe(200);
    expect(JSON.parse(out.body).points).toBe(1);
    expect(s.snapshot.points).toHaveLength(1);
  });

  it("ağdan gelen yayını 403 ile reddeder (sahte ölçüm kapısı)", () => {
    const s = store();
    const out = handleRelayRequest({
      method: "POST", url: "/publish", remoteAddress: "192.168.1.40", body, store: s,
    });
    expect(out.status).toBe(403);
    expect(s.snapshot).toBe(null);
  });

  it("bozuk JSON ve boş ölçüm ayrı kodlarla döner", () => {
    const s = store();
    expect(handleRelayRequest({
      method: "POST", url: "/publish", remoteAddress: "127.0.0.1", body: "{bozuk", store: s,
    }).status).toBe(400);
    expect(handleRelayRequest({
      method: "POST", url: "/publish", remoteAddress: "127.0.0.1",
      body: JSON.stringify(payload([])), store: s,
    }).status).toBe(422);
  });

  it("okuma ucu ağa açıktır ve yayın yokken de geçerli JSON döner", () => {
    const s = store();
    const empty = handleRelayRequest({ method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s });
    expect(empty.status).toBe(200);
    expect(JSON.parse(empty.body).empty).toBe(true);
    handleRelayRequest({ method: "POST", url: "/publish", remoteAddress: "127.0.0.1", body, store: s });
    const filled = handleRelayRequest({ method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s });
    expect(JSON.parse(filled.body).points).toHaveLength(1);
  });

  it("CORS başlıkları ve OPTIONS vardır (tarayıcı okuması için)", () => {
    const out = handleRelayRequest({ method: "OPTIONS", url: "/snapshot", store: store() });
    expect(out.status).toBe(204);
    expect(out.headers["Access-Control-Allow-Origin"]).toBe("*");
  });
});
