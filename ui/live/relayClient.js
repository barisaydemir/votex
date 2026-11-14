/**
 * relayClient.js — TABLET (tarayıcı) tarafı: köprüden son ölçüm noktalarını okur.
 *
 * Tarayıcıda BLE/`invoke` yok; masaüstü cihazdan çözdüğü noktaları köprüye
 * basar (`ui/live/relayPublish.js` → `scripts/liveRelay.mjs`). Burada yalnız
 * OKUMA vardır: tablet aynı noktaları aynı motora verir, yani harita/analiz
 * masaüstüyle aynı girdiden doğar (ikinci çözücü yok).
 *
 * Dürüstlük kapıları:
 *  - TAZELİK ÖLÇÜLÜR: son yayın `RELAY_STALE_MS`'den eskiyse nokta DÖNMEZ ve
 *    sebep yazılır — "veri akıyor" sanılan donmuş bir harita bırakılmaz.
 *  - Köprü yoksa/hatalıysa nokta uydurulmaz; durum metni sebebi söyler.
 *  - Adres sayfanın kendi ana makinesinden türetilir (tablet `http://<PC-IP>:1421`
 *    ile açtığı için köprü de aynı IP'de, 1422'de aranır).
 */
import { RELAY_PORT, sanitiseRecord, sanitiseRow } from "../../scripts/liveRelay.mjs";

/** Nokta listesi bu kadar sessizlikten sonra BAYAT sayılır. */
export const RELAY_STALE_MS = 6000;

/** Yoklama aralığı: panel turu 300 ms, harita 800 ms'de bir tazelenir. */
export const RELAY_POLL_MS = 800;

/** Köprü tabanı: sayfanın ana makinesi + köprü portu (yol yok). */
export function relayBaseUrl(locationLike = globalThis.location) {
  const host = String(locationLike?.hostname || "").trim();
  if (!host) return "";
  return `http://${host}:${RELAY_PORT}`;
}

/**
 * Sayfa bir AD ile mi açılmış? İnternetsiz sahada ad çözümü (DNS/mDNS) YOKTUR;
 * `http://pc-votex:1421` internet varken açılır, sahada açılmaz. Tanı satırı bu
 * yüzden doğrudan "IP ile aç" der — sessiz boş harita bırakmaz.
 *
 * @param {string} host `location.hostname`
 * @returns {string} ipucu ya da boş dize (IP ile açılmışsa)
 */
export function relayAddressHint(host) {
  const text = String(host || "").trim();
  if (!text) return "";
  const ipv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(text);
  const ipv6 = text.includes(":") && /^[0-9a-f:.]+$/i.test(text.replace(/^\[|\]$/g, ""));
  if (ipv4 || ipv6) return "";
  return `sayfa adresle açıldı (${text}) — internetsiz ağda ad çözülmez, IP ile aç: http://<PC-IP>:1421`;
}

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Köprü JSON'unu okuyucu biçimine çevirir.
 *
 * @param {unknown} payload
 * @returns {{ok:boolean, reason:string|null, points:Array, unit:string|null,
 *   positionNote:string, at:number|null, row:number[]|null,
 *   record:{active:boolean, text:string}|null}}
 */
export function relaySnapshotFromJson(payload) {
  const empty = {
    ok: false, reason: "yayın boş", points: [], unit: null, positionNote: "", at: null, row: null, record: null,
  };
  if (!payload || typeof payload !== "object") return empty;
  const points = [];
  for (const item of Array.isArray(payload.points) ? payload.points : []) {
    const x = finite(item?.x);
    const y = finite(item?.y);
    const magnetic = finite(item?.magnetic);
    if (x === null || y === null || magnetic === null) continue;
    points.push({ x, y, magnetic });
  }
  if (points.length === 0) {
    return { ...empty, reason: "yayında ölçüm noktası yok", at: finite(payload.at) };
  }
  return {
    ok: true,
    reason: null,
    points,
    unit: payload.unit === "m" ? "m" : null,
    positionNote: String(payload.positionNote || "").slice(0, 300),
    at: finite(payload.at),
    // TEŞHİS SATIRI + KAYIT KÜNYESİ: masaüstünün çözdüğü satır ve kendi kayıt
    // durumu. Tablet bunları kendi hesabına çevirmez, aynen uygular.
    row: sanitiseRow(payload.row),
    record: sanitiseRecord(payload.record),
  };
}

/**
 * Durum cümlesi — canlı durum satırının konum notu olarak yazılır.
 *
 * Nokta tazeyse BOŞ dize döner (satır nokta sayısını kendisi yazar); sorun
 * varsa sebebi yazar, böylece boş harita sessiz kalmaz.
 */
export function relayNoteText(state, { now = Date.now(), staleMs = RELAY_STALE_MS } = {}) {
  const snapshot = state?.snapshot || null;
  if (!snapshot?.ok) {
    const error = String(state?.error || "").trim();
    const base = String(state?.baseUrl || "").trim();
    const where = base ? `köprü ${base}` : "köprü";
    const main = state?.answered === true && error
      ? `tablet yayını yok — ${where} yanıt veriyor ama ${error}`
      : error
        ? `tablet yayını yok — ${where} yanıt vermedi (${error})`
        : `tablet yayını yok — ${where} kapalı ya da masaüstü uygulaması kapalı (port ${RELAY_PORT}; uygulama köprüyü açılışta kendisi açar)`;
    const hint = relayAddressHint(state?.host || "");
    return hint ? `${main} · ${hint}` : main;
  }
  const age = Number(now) - Number(state?.at ?? now);
  if (!(age <= staleMs)) {
    return `tablet yayını durdu — son ölçüm ${Math.round(age / 1000)} sn önce`;
  }
  return "";
}

/**
 * Okuma aracı: kendi kendine yoklar, `readPoints()` önbelleği döndürür.
 *
 * @param {{baseUrl?:string, fetchImpl?:Function, pollMs?:number,
 *   now?:() => number, staleMs?:number}} [options]
 */
export function createRelayReader({
  baseUrl = relayBaseUrl(),
  fetchImpl = globalThis.fetch,
  pollMs = RELAY_POLL_MS,
  now = () => Date.now(),
  staleMs = RELAY_STALE_MS,
  host = String(globalThis.location?.hostname || ""),
} = {}) {
  // `baseUrl`/`host` DURUMDA taşınır: tanı satırı "hangi adresi denedim" diyebilsin.
  // `answered`: köprü HTTP olarak YANIT VERDİ mi? Boş yayın (200 + nokta yok) ile
  // ağ hatası AYNI cümleye düşmemeli — "yanıt vermedi" demek yanlış olurdu.
  const state = { snapshot: null, error: "", answered: false, at: null, polls: 0, baseUrl, host };
  let timer = null;

  async function poll() {
    if (!baseUrl) {
      state.error = "köprü adresi yok";
      return false;
    }
    if (typeof fetchImpl !== "function") {
      state.error = "fetch yok";
      return false;
    }
    try {
      const res = await fetchImpl(`${baseUrl}/snapshot`, { cache: "no-store" });
      if (!res || res.ok !== true) throw new Error(`HTTP ${res?.status ?? "?"}`);
      const json = await res.json();
      const snapshot = relaySnapshotFromJson(json);
      state.polls += 1;
      state.answered = true;
      if (!snapshot.ok) {
        state.error = snapshot.reason;
        return false;
      }
      state.snapshot = snapshot;
      state.at = now();
      state.error = "";
      return true;
    } catch (error) {
      state.answered = false;
      state.error = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  /**
   * Yoklamayı başlatır ve **ilk okumanın** sözünü döndürür.
   *
   * İlk okuma ARALIĞI BEKLEMEZ; çağıran (`livePanel`) bu söze bağlanıp cevap
   * gelir gelmez bir tur koşar — sabit aralık yüzünden boş 3B alan kalmaz.
   * Zaten çalışıyorsa `null` (ikinci bir sayaç açılmaz).
   */
  function start() {
    if (timer || typeof setInterval !== "function") return null;
    const first = poll();
    timer = setInterval(poll, Math.max(100, Number(pollMs) || RELAY_POLL_MS));
    timer?.unref?.();
    return first;
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  /** Taze noktalar; bayatsa BOŞ dizi (donmuş harita "canlı" sanılmasın). */
  function readPoints() {
    if (!state.snapshot?.ok) return [];
    const age = now() - Number(state.at ?? 0);
    if (!(age <= staleMs)) return [];
    return state.snapshot.points;
  }

  /** Menzil birimi: yayın `m` diyorsa metre, değilse `null` (adım ızgarası). */
  function unit() {
    if (!state.snapshot?.ok) return null;
    const age = now() - Number(state.at ?? 0);
    return age <= staleMs ? state.snapshot.unit : null;
  }

  /**
   * Teşhis satırı (kanal ölçümleri) — bayatsa `null`.
   *
   * Tablet bu satırı 12 kanal monitörüne ve prob yönelimine verir; bayat satır
   * donmuş bir probu "canlı" göstereceği için döndürülmez.
   */
  function row() {
    if (!state.snapshot?.ok) return null;
    const age = now() - Number(state.at ?? 0);
    return age <= staleMs ? state.snapshot.row : null;
  }

  /** Masaüstünün kayıt künyesi — bayatsa `null` (tablet "kayıt açık" uydurmaz). */
  function record() {
    if (!state.snapshot?.ok) return null;
    const age = now() - Number(state.at ?? 0);
    return age <= staleMs ? state.snapshot.record : null;
  }

  return {
    poll,
    start,
    stop,
    readPoints,
    unit,
    row,
    record,
    note: () => relayNoteText(state, { now: now(), staleMs }),
    state,
  };
}
