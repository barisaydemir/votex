#!/usr/bin/env node
/**
 * liveRelay.mjs — MASAÜSTÜ → TABLET canlı yayın köprüsü (salt-okuma, oda yok).
 *
 * Sorun: masaüstü uygulaması cihaza BLE ile bağlanıyor; tablet aynı ağdaki
 * TARAYICIDA çalışıyor ve tarayıcıda BLE/`invoke` yok. Yani tabletin "aynı şeyi
 * görmesi" için veriyi PC'den tarayıcıya taşıyan bir yol gerekir.
 *
 * Ne TAŞINIR: masaüstünün ZATEN çözdüğü ölçüm noktaları (`x`, `y`, ölçülen
 * manyetik değer) + konum notu + birim. Ham BLE baytı taşınmaz: çözücü, alan
 * eşlemesi ve konum kapısı masaüstünde kalır — tablet aynı noktalardan aynı
 * motoru koşar, ikinci bir çözücü/algoritma doğmaz.
 *
 * Güvenlik (ölçülebilir, varsayım değil):
 *  - YAZMA yalnız geri döngüden (`POST /publish`: 127.0.0.1 · ::1): ağdaki
 *    başka bir cihaz sahte ölçüm basamaz.
 *  - OKUMA ağa açıktır (`GET /snapshot`) ama yalnız son anlık görüntüyü verir;
 *    sunucu dosya okumaz, komut çalıştırmaz.
 *  - Gövde sınırı ve nokta sayısı sınırı vardır (bellek/taşma kapısı).
 *
 * Kullanım: `npm run relay` (port 1422). Tablet sayfası kendi ana makinesinden
 * `http://<PC-LAN-IP>:1422/snapshot` adresini okur (`ui/live/relayClient.js`).
 */
import http from "node:http";

export const RELAY_PORT = 1422;
/** Gövde sınırı: tek yayın 4 MB'ı geçemez (bellek kapısı, ölçüm değil). */
export const RELAY_MAX_BODY_BYTES = 4 * 1024 * 1024;
/** Tek yayında taşınacak en çok nokta; fazlası EN YENİ lerden tutulur. */
export const RELAY_MAX_POINTS = 20000;

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Geri döngü mü? Yazma kapısı buna bakar (IPv4/IPv6 eşlemeli biçimler dâhil). */
export function isLoopback(address) {
  const raw = String(address || "").trim().toLowerCase();
  if (raw === "127.0.0.1" || raw === "::1" || raw === "[::1]") return true;
  if (raw.startsWith("::ffff:")) {
    const v4 = raw.slice("::ffff:".length);
    return v4 === "127.0.0.1" || v4.startsWith("127.");
  }
  return raw.startsWith("127.");
}

/**
 * Yayın gövdesini doğrular ve sadeleştirir.
 *
 * Ölçümü okunamayan nokta ATILIR (uydurma değer yok); hiç geçerli nokta yoksa
 * yayın REDDEDİLİR — "0 noktalı yayın" tablette boş haritayı gerçek sanardı.
 *
 * @param {unknown} payload
 * @param {{now?:() => number}} [options]
 * @returns {{ok:boolean, reason:string|null, snapshot:object|null}}
 */
export function sanitiseSnapshot(payload, { now = () => Date.now() } = {}) {
  if (!payload || typeof payload !== "object") {
    return { ok: false, reason: "yayın gövdesi boş", snapshot: null };
  }
  const raw = Array.isArray(payload.points) ? payload.points : [];
  const points = [];
  for (const item of raw) {
    const x = finite(item?.x);
    const y = finite(item?.y);
    const magnetic = finite(item?.magnetic);
    if (x === null || y === null || magnetic === null) continue;
    points.push({ x, y, magnetic });
  }
  if (points.length === 0) {
    return { ok: false, reason: "yayında okunabilir ölçüm noktası yok", snapshot: null };
  }
  const kept = points.slice(-RELAY_MAX_POINTS);
  const at = finite(payload.at);
  return {
    ok: true,
    reason: null,
    snapshot: {
      at: at === null ? Number(now()) : at,
      receivedAt: Number(now()),
      // Metre iddiası masaüstünün konum kapısından gelir; taşınırken DEĞİŞMEZ.
      unit: payload.unit === "m" ? "m" : null,
      positionNote: String(payload.positionNote || "").slice(0, 300),
      points: kept,
      dropped: points.length - kept.length,
    },
  };
}

/**
 * HTTP isteğini karara çevirir (saf; sunucu yalnız bunu çağırır).
 *
 * @param {{method?:string, url?:string, remoteAddress?:string, body?:string,
 *   store:{snapshot:object|null}}} input
 * @returns {{status:number, headers:object, body:string}}
 */
export function handleRelayRequest({ method = "GET", url = "/", remoteAddress = "", body = "", store } = {}) {
  const path = String(url || "/").split("?")[0];
  if (method === "OPTIONS") return { status: 204, headers: JSON_HEADERS, body: "" };
  if (path === "/snapshot" && method === "GET") {
    const snapshot = store?.snapshot || null;
    return {
      status: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify(snapshot || { at: null, points: [], unit: null, positionNote: "", empty: true }),
    };
  }
  if (path === "/publish" && method === "POST") {
    if (!isLoopback(remoteAddress)) {
      return {
        status: 403,
        headers: JSON_HEADERS,
        body: JSON.stringify({ ok: false, reason: "yayın yalnız masaüstünden (geri döngü) kabul edilir" }),
      };
    }
    let parsed = null;
    try {
      parsed = JSON.parse(String(body || ""));
    } catch {
      return { status: 400, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "gövde JSON değil" }) };
    }
    const result = sanitiseSnapshot(parsed);
    if (!result.ok) {
      return { status: 422, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: result.reason }) };
    }
    if (store) store.snapshot = result.snapshot;
    return {
      status: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify({ ok: true, points: result.snapshot.points.length, dropped: result.snapshot.dropped }),
    };
  }
  if (path === "/" && method === "GET") {
    return {
      status: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify({
        ok: true,
        role: "Votex canlı yayın köprüsü",
        write: "POST /publish (yalnız geri döngü)",
        read: "GET /snapshot (ağ, salt-okuma)",
        points: store?.snapshot?.points?.length || 0,
      }),
    };
  }
  return { status: 404, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, reason: "yol yok" }) };
}

/**
 * Sunucuyu kur (dinlemeye BAŞLAMAZ — çağıran `listen` eder).
 * @param {{port?:number, host?:string, now?:() => number}} [options]
 */
export function createRelayServer({ port = RELAY_PORT, host = "0.0.0.0", now = () => Date.now() } = {}) {
  const store = { snapshot: null };
  const server = http.createServer((req, res) => {
    let body = "";
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > RELAY_MAX_BODY_BYTES) {
        res.writeHead(413, JSON_HEADERS);
        res.end(JSON.stringify({ ok: false, reason: "gövde çok büyük" }));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on("end", () => {
      if (res.writableEnded) return;
      const out = handleRelayRequest({
        method: req.method,
        url: req.url,
        remoteAddress: req.socket?.remoteAddress || "",
        body,
        store,
      });
      res.writeHead(out.status, out.headers);
      res.end(out.body);
    });
  });
  return { server, store, port, host, now };
}

const invokedDirectly = (() => {
  try {
    return process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, "/")}`).href;
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  const { server, store, port } = createRelayServer({ port: Number(process.env.VOTEX_RELAY_PORT) || RELAY_PORT });
  server.listen(port, "0.0.0.0", () => {
    console.log(`Votex canlı yayın köprüsü — port ${port}`);
    console.log("  yazma: POST /publish (yalnız bu bilgisayar)");
    console.log("  okuma: GET /snapshot (aynı ağdaki tablet/tarayıcı)");
    console.log(`  tablet adresi: http://<PC-LAN-IP>:${port}/snapshot`);
  });
  setInterval(() => {
    const count = store.snapshot?.points?.length || 0;
    if (count) console.log(`  yayın: ${count} nokta · ${new Date().toLocaleTimeString("tr-TR")}`);
  }, 5000).unref?.();
}
