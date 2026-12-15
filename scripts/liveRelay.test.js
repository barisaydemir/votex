/**
 * liveRelay.test.js — MASAÜSTÜ → TABLET köprüsü (sunucu tarafı).
 *
 * Ölçülen iddialar:
 *  - YAZMA yalnız geri döngüden; ağdan gelen POST 403 alır (sahte ölçüm kapısı).
 *  - Okunamayan nokta atılır; hiç geçerli nokta yoksa yayın REDDEDİLİR.
 *  - Nokta sayısı sınırı EN YENİ lerden tutar (`RELAY_MAX_POINTS`).
 *  - Okuma (`GET /snapshot`) salt-okunurdur ve boş durumda da geçerli JSON döner.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import zlib from "node:zlib";
import {
  RELAY_ASSET_PATH,
  RELAY_GZIP_MIN_BYTES,
  RELAY_MAX_POINTS,
  RELAY_TOKEN_HEADER,
  createPairing,
  encodeRelayBody,
  handleRelayRequest,
  isCompressibleType,
  isLoopback,
  relayAssetType,
  relayCacheControl,
  RELAY_PAIRING_REFRESH_PATH,
  RELAY_PAIRING_REVOKE_PATH,
  pairWithPin,
  relayDistReader,
  sanitiseSnapshot,
  shouldGzip,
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

/**
 * TABLET SAYFASI — lite bırakıldı; tablet yalnız AETHON + tarayıcı ile çalışır.
 * Tarayıcının sayfayı alması için köprü `dist`ten sayfa/varlık sunar; izinli yol
 * listesi SABİTTİR (yol geçişi hiç eşleşmez) ve yazma yüzeyi değişmez.
 */
describe("tablet sayfası", () => {
  const page = () => ({ body: "<html>tablet</html>", type: "text/html; charset=utf-8" });

  it("sayfa kökten ve /index.html'den gelir, tipi html", () => {
    for (const url of ["/", "/index.html"]) {
      const out = handleRelayRequest({ method: "GET", url, store: { snapshot: null, commands: [] }, readPage: page });
      expect(out.status).toBe(200);
      expect(out.headers["Content-Type"]).toContain("text/html");
      expect(out.body).toContain("tablet");
    }
  });

  it("varlık yolu yalnız /assets/<ad> kalıbında okunur", () => {
    expect(RELAY_ASSET_PATH.test("/assets/tablet-abc.js")).toBe(true);
    expect(RELAY_ASSET_PATH.test("/assets/../secret.js")).toBe(false);
    expect(RELAY_ASSET_PATH.test("/assets/a/b.js")).toBe(false);
    const seen = [];
    const read = (p) => {
      seen.push(p);
      return p === "/assets/x.js" ? { body: "x", type: "text/javascript" } : null;
    };
    const out = handleRelayRequest({ method: "GET", url: "/assets/x.js", store: {}, readPage: read });
    expect(out.status).toBe(200);
    expect(out.body).toBe("x");
    // Geçiş denemesi readPage'e HİÇ gitmez (kalıp reddediyor).
    const bad = handleRelayRequest({ method: "GET", url: "/assets/../../gizli.txt", store: {}, readPage: read });
    expect(bad.status).toBe(404);
    expect(seen).not.toContain("/assets/../../gizli.txt");
  });

  it("sayfa yoksa kök JSON bilgi verir; /info her zaman JSON", () => {
    const plain = handleRelayRequest({ method: "GET", url: "/", store: { snapshot: null, commands: [] } });
    expect(JSON.parse(plain.body).role).toContain("köprüsü");
    const info = handleRelayRequest({ method: "GET", url: "/info", store: { snapshot: null, commands: [] }, readPage: page });
    expect(JSON.parse(info.body).ok).toBe(true);
    expect(info.body).not.toContain("<html>");
  });

  it("okuma dosyası yolu çözer, olmayan dosyada null", () => {
    const read = relayDistReader("D:\\votex_Artemis\\dist");
    expect(typeof read).toBe("function");
    expect(read("/favicon.ico")).toBe(null);
    expect(read("/../package.json")).toBe(null);
    expect(relayAssetType("index.html")).toContain("text/html");
    expect(relayAssetType("a.js")).toContain("javascript");
    expect(relayDistReader("")).toBe(null);
  });

  it("GERÇEK klasörden sayfayı okur (yol gölgeleme tuzağı kilitli)", () => {
    // 0.4.554'te ölçülen hata: `relayDistReader` içinde `const path` yazılınca
    // `node:path` gölgilendi, `path.resolve` patladı ve `/` JSON döndü.
    const dir = mkdtempSync(join(tmpdir(), "votex-relay-"));
    try {
      writeFileSync(join(dir, "index.html"), "<html>tam-arayuz</html>", "utf8");
      const read = relayDistReader(dir);
      // `/` artık TAM VOTEX arayüzünü verir (tablet sayfası değil).
      expect(read("/").body.toString()).toContain("tam-arayuz");
      const page = read("/");
      expect(page).not.toBe(null);
      expect(String(page.body)).toContain("tam-arayuz");
      expect(page.type).toContain("text/html");
      // Kaldırılan hafif sayfa artık sunulmaz.
      expect(read("/tablet.html")).toBe(null);
      expect(read("/assets/../index.html")).toBe(null);
      expect(read("/yok.html")).toBe(null);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

/**
 * TABLET İNDİRME AĞIRLIĞI — köprü metin/JSON'u sıkıştırır.
 *
 * Ölçülen gerekçe: arayüz açılışında inen metin ~2,6 MB'tı ve tablet Wi-Fi'sinde
 * ham gidiyordu; gzip ile aynı içerik ~0,7 MB. PNG/WebP gibi sıkıştırılmış
 * ikililer yeniden sıkıştırılmaz (kazanç yok, CPU harcanır).
 */
describe("sıkıştırma ve önbellek", () => {
  it("metin gövdeyi gzip'ler, açılabilir kalır", () => {
    const text = "<html>" + "a".repeat(5000) + "</html>";
    const out = encodeRelayBody({
      acceptEncoding: "gzip, deflate, br",
      type: "text/html; charset=utf-8",
      body: Buffer.from(text, "utf8"),
    });
    expect(out.headers["Content-Encoding"]).toBe("gzip");
    expect(out.headers.Vary).toContain("Accept-Encoding");
    expect(out.body.length).toBeLessThan(text.length / 2);
    expect(zlib.gunzipSync(out.body).toString("utf8")).toBe(text);
  });

  it("sıkıştırılmış ikili (PNG) yeniden sıkıştırılmaz", () => {
    const out = encodeRelayBody({ acceptEncoding: "gzip", type: "image/png", body: Buffer.alloc(20000) });
    expect(out.headers["Content-Encoding"]).toBeUndefined();
    expect(out.body.length).toBe(20000);
  });

  it("istemci gzip istemiyorsa ya da gövde eşiğin altındaysa dokunmaz", () => {
    const big = Buffer.from("b".repeat(RELAY_GZIP_MIN_BYTES + 10), "utf8");
    const plain = encodeRelayBody({ acceptEncoding: "", type: "text/html", body: big });
    expect(plain.headers["Content-Encoding"]).toBeUndefined();
    const small = encodeRelayBody({ acceptEncoding: "gzip", type: "text/html", body: Buffer.from("kısa") });
    expect(small.headers["Content-Encoding"]).toBeUndefined();
    expect(shouldGzip({ type: "text/html", bytes: RELAY_GZIP_MIN_BYTES - 1, acceptEncoding: "gzip" })).toBe(false);
    expect(shouldGzip({ type: "text/html", bytes: RELAY_GZIP_MIN_BYTES, acceptEncoding: "gzip" })).toBe(true);
    expect(isCompressibleType("application/json; charset=utf-8")).toBe(true);
    expect(isCompressibleType("image/webp")).toBe(false);
  });

  it("JSON anlık görüntü de sıkışır (en sık inen yük)", () => {
    const body = JSON.stringify({ points: Array.from({ length: 2000 }, (_, i) => ({ x: i, y: -i, magnetic: 12.5 })) });
    const out = encodeRelayBody({ acceptEncoding: "gzip", type: "application/json; charset=utf-8", body });
    expect(out.headers["Content-Encoding"]).toBe("gzip");
    expect(out.body.length).toBeLessThan(body.length / 4);
  });

  it("önbellek: sayfa no-store, içerik karmalı varlık immutable, kök dosya kısa süre", () => {
    expect(relayCacheControl("/")).toBe("no-store");
    expect(relayCacheControl("/index.html")).toBe("no-store");
    expect(relayCacheControl("/assets/main-DWjEoTzB.js")).toContain("immutable");
    expect(relayCacheControl("/votex-logo.webp")).toContain("max-age");
    // ÖLÇÜM HATTI ÖNBELLEKLENMEZ (gerçek tarayıcıda ölçüldü: snapshot bir gün
    // önbellekte kalıyordu — tablet yeni noktaları hiç görmüyordu).
    expect(relayCacheControl("/snapshot")).toBe("no-store");
    expect(relayCacheControl("/publish")).toBe("no-store");
    expect(relayCacheControl("/command")).toBe("no-store");
    expect(relayCacheControl("/commands")).toBe("no-store");
    expect(relayCacheControl("/pair")).toBe("no-store");
    expect(relayCacheControl("/pairing")).toBe("no-store");
    expect(relayCacheControl("/pairing/refresh")).toBe("no-store");
    const asset = handleRelayRequest({
      method: "GET",
      url: "/assets/x.js",
      store: {},
      readPage: () => ({ body: "x", type: "text/javascript" }),
    });
    expect(asset.headers["Cache-Control"]).toContain("immutable");
    const pageOut = handleRelayRequest({
      method: "GET",
      url: "/",
      store: {},
      readPage: () => ({ body: "<html></html>", type: "text/html" }),
    });
    expect(pageOut.headers["Cache-Control"]).toBe("no-store");
  });
});

describe("handleRelayRequest", () => {
  const store = () => {
    const pairing = createPairing();
    const token = pairWithPin(pairing, pairing.pin).token;
    return { snapshot: null, pairing, token };
  };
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

  it("eşleşmiş cihaz okuma ucundan boş/dolu geçerli JSON alır", () => {
    const s = store();
    const headers = { [RELAY_TOKEN_HEADER]: s.token };
    const denied = handleRelayRequest({ method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s });
    expect(denied.status).toBe(401);
    expect(JSON.parse(denied.body).pairingRequired).toBe(true);
    const empty = handleRelayRequest({ method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s, headers });
    expect(empty.status).toBe(200);
    expect(JSON.parse(empty.body).empty).toBe(true);
    handleRelayRequest({ method: "POST", url: "/publish", remoteAddress: "127.0.0.1", body, store: s });
    const filled = handleRelayRequest({ method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s, headers });
    expect(JSON.parse(filled.body).points).toHaveLength(1);
  });

  it("okuma GERÇEK YAŞ ve artan revizyon taşır (eski snapshot tazelenmez)", () => {
    const s = store();
    let now = 1000;
    const body = JSON.stringify(payload([{ x: 2, y: 3, magnetic: 77 }]));
    handleRelayRequest({
      method: "POST", url: "/publish", remoteAddress: "127.0.0.1", body, store: s, now: () => now,
    });
    const headers = { [RELAY_TOKEN_HEADER]: s.token };
    const first = JSON.parse(handleRelayRequest({
      method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s, now: () => now + 7000, headers,
    }).body);
    expect(first.revision).toBe(1);
    expect(first.ageMs).toBe(7000);
    now += 1000;
    handleRelayRequest({
      method: "POST", url: "/publish", remoteAddress: "127.0.0.1", body, store: s, now: () => now,
    });
    const second = JSON.parse(handleRelayRequest({
      method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s, now: () => now + 1000, headers,
    }).body);
    expect(second.revision).toBe(2);
    expect(second.ageMs).toBe(1000);
  });

  it("CORS başlıkları ve OPTIONS vardır (tarayıcı okuması için)", () => {
    const out = handleRelayRequest({ method: "OPTIONS", url: "/snapshot", store: store() });
    expect(out.status).toBe(204);
    expect(out.headers["Access-Control-Allow-Origin"]).toBe("*");
  });

  it("PIN yenileme cihazları korur; iptal yalnız hedef token'ı düşürür", () => {
    const s = store();
    const second = pairWithPin(s.pairing, s.pairing.pin);
    expect(second.ok).toBe(true);
    const before = JSON.parse(handleRelayRequest({
      method: "GET", url: "/pairing", remoteAddress: "127.0.0.1", store: s,
    }).body);
    expect(before.devices).toHaveLength(2);
    expect(before.devices[0].label).toBe("Tablet 1");
    expect(JSON.stringify(before)).not.toContain(s.token);
    const oldPin = before.pin;

    const refreshed = handleRelayRequest({
      method: "POST", url: RELAY_PAIRING_REFRESH_PATH, remoteAddress: "127.0.0.1", store: s,
    });
    expect(refreshed.status).toBe(200);
    const after = JSON.parse(refreshed.body);
    expect(after.pin).not.toBe(oldPin);
    expect(after.devices.map((d) => d.id)).toEqual(before.devices.map((d) => d.id));
    // Eski cihazlar PIN yenilemesinden sonra da okumaya devam eder.
    expect(handleRelayRequest({
      method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s,
      headers: { [RELAY_TOKEN_HEADER]: s.token },
    }).status).toBe(200);
    expect(handleRelayRequest({
      method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s,
      headers: { [RELAY_TOKEN_HEADER]: second.token },
    }).status).toBe(200);

    const revoked = handleRelayRequest({
      method: "POST", url: RELAY_PAIRING_REVOKE_PATH, remoteAddress: "127.0.0.1",
      body: JSON.stringify({ id: before.devices[0].id }), store: s,
    });
    expect(revoked.status).toBe(200);
    expect(JSON.parse(revoked.body).devices.map((d) => d.id)).toEqual([before.devices[1].id]);
    // İptal edilen cihaz yeniden PIN ister; diğeri çalışmaya devam eder.
    expect(handleRelayRequest({
      method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s,
      headers: { [RELAY_TOKEN_HEADER]: s.token },
    }).status).toBe(401);
    expect(handleRelayRequest({
      method: "GET", url: "/snapshot", remoteAddress: "192.168.1.40", store: s,
      headers: { [RELAY_TOKEN_HEADER]: second.token },
    }).status).toBe(200);
    // Yönetim uçları LAN'a kapalıdır.
    expect(handleRelayRequest({
      method: "POST", url: RELAY_PAIRING_REFRESH_PATH, remoteAddress: "192.168.1.40", store: s,
    }).status).toBe(403);
    expect(handleRelayRequest({
      method: "POST", url: RELAY_PAIRING_REVOKE_PATH, remoteAddress: "192.168.1.40",
      body: JSON.stringify({ id: before.devices[1].id }), store: s,
    }).status).toBe(403);
  });
});
