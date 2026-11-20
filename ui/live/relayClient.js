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
import {
  RELAY_PAIR_PATH,
  RELAY_PORT,
  RELAY_TOKEN_HEADER,
  sanitiseRecord,
  sanitiseRow,
  sanitiseMag,
} from "../../scripts/liveRelay.mjs";

/** Nokta listesi bu kadar sessizlikten sonra BAYAT sayılır. */
export const RELAY_STALE_MS = 6000;

/** Yoklama aralığı: panel turu 300 ms, harita 800 ms'de bir tazelenir. */
export const RELAY_POLL_MS = 800;

/** Büyük bağlantı bandının kimlikleri — index.html + CSS aynı adları okur. */
export const RELAY_BAND_ID = "relay-band";
export const RELAY_BAND_MAIN_ID = "relay-band-main";
export const RELAY_BAND_AGE_ID = "relay-band-age";

export const RELAY_TOKEN_KEY = "votex.relay.pair-token";

/** Tablet tarayıcısında eşleşme token'ı — localStorage yoksa boş dize. */
export function relayToken(storage = globalThis.localStorage) {
  try {
    return String(storage?.getItem?.(RELAY_TOKEN_KEY) || "").trim();
  } catch {
    return "";
  }
}

/** Token'ı sakla; depolama kapalıysa sessizce yut (okuma yine 401 verir). */
export function setRelayToken(token, storage = globalThis.localStorage) {
  try {
    if (token) storage?.setItem?.(RELAY_TOKEN_KEY, String(token));
    else storage?.removeItem?.(RELAY_TOKEN_KEY);
  } catch {
    // Gizli mod/engelli depolama: token yalnız bu okuma oturumunda kullanılır.
  }
}

/** URL'deki `?pair=123456` kodunu oku (QR ile açılan sayfa). */
export function relayPairingCodeFromUrl(locationLike = globalThis.location) {
  try {
    const search = String(locationLike?.search || "");
    const params = new URLSearchParams(search);
    const code = String(params.get("pair") || params.get("pin") || "").trim();
    return /^\d{6}$/.test(code) ? code : "";
  } catch {
    return "";
  }
}

/**
 * PIN'i köprüye gönder, dönen token'ı sakla. Kayıt/okuma bundan sonra yetkili.
 */
export async function pairRelay(pin, {
  baseUrl = relayBaseUrl(),
  fetchImpl = globalThis.fetch,
  storage = globalThis.localStorage,
} = {}) {
  const code = String(pin || "").trim();
  if (!/^\d{6}$/.test(code)) return { ok: false, reason: "6 haneli PIN girin" };
  if (!baseUrl) return { ok: false, reason: "köprü adresi yok" };
  if (typeof fetchImpl !== "function") return { ok: false, reason: "fetch yok" };
  try {
    const res = await fetchImpl(`${baseUrl}${RELAY_PAIR_PATH}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: code }),
    });
    let json = null;
    try {
      json = await res?.json?.();
    } catch {
      json = null;
    }
    if (!res || res.ok !== true || !json?.token) {
      return { ok: false, reason: String(json?.reason || `HTTP ${res?.status ?? "?"}`) };
    }
    setRelayToken(json.token, storage);
    return { ok: true, token: String(json.token) };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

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
    ok: false, reason: "yayın boş", points: [], unit: null, positionNote: "", at: null,
    receivedAt: null, ageMs: null, revision: null, row: null, record: null,
  };
  if (!payload || typeof payload !== "object") return empty;
  const points = [];
  for (const item of Array.isArray(payload.points) ? payload.points : []) {
    const x = finite(item?.x);
    const y = finite(item?.y);
    const magnetic = finite(item?.magnetic);
    if (x === null || y === null || magnetic === null) continue;
    const mag = sanitiseMag(item?.mag);
    points.push({ x, y, magnetic, ...(mag ? { mag } : {}) });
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
    // YAŞ: `ageMs` köprünün KENDİ saatinde hesapladığı yaştır (saat kaymasından
    // etkilenmez); `receivedAt`/`revision` aynı yayının tekrar mı yoksa yeni mi
    // olduğunu anlamak için taşınır. Eski köprü bunları göndermezse `at` yedeği
    // kullanılır.
    receivedAt: finite(payload.receivedAt),
    ageMs: finite(payload.ageMs),
    revision: finite(payload.revision),
    // TEŞHİS SATIRI + KAYIT KÜNYESİ: masaüstünün çözdüğü satır ve kendi kayıt
    // durumu. Tablet bunları kendi hesabına çevirmez, aynen uygular.
    row: sanitiseRow(payload.row),
    record: sanitiseRecord(payload.record),
  };
}

/**
 * GERÇEK YAŞ — son yayının ALINDIĞI andan bu ana kadar geçen süre.
 *
 * `ageMs` sunucunun ilk gördüğü andaki yaştır; her başarılı yoklamada sıfırlanmaz.
 * Sunucudan yaş gelmezse yerel ilk görme anı (`at`) kullanılır; eski köprüyle
 * uyumluluk içindir, yeni köprü her zaman `ageMs` gönderir.
 *
 * @param {{snapshot?:object|null, at?:number|null, ageMs?:number|null}} state
 * @param {{now?:number}} [options]
 * @returns {number|null} milisaniye; hiç zaman yoksa `null`
 */
export function relaySnapshotAge(state, { now = Date.now() } = {}) {
  const base = finite(state?.ageMs);
  const at = finite(state?.at);
  if (base !== null) {
    return Math.max(0, base + (at === null ? 0 : Math.max(0, Number(now) - at)));
  }
  return at === null ? null : Math.max(0, Number(now) - at);
}

/** Yaşı okunur biçime çevirir (tam saniye; dakika üstü ayrı yazılır). */
export function relayAgeText(ms) {
  const total = Math.max(0, Math.round(Number(ms) / 1000));
  if (total < 60) return `${total} sn`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return seconds ? `${minutes} dk ${seconds} sn` : `${minutes} dk`;
}

/**
 * BÜYÜK BAĞLANTI BANDI modeli — tabletin tek bakışta okuduğu hüküm.
 *
 * Renkler `tone` ile verilir (`ok|stale|off|wait`); metinler burada tek yerde
 * kurulur, panel yalnız basar. Tazelik eşiği `RELAY_STALE_MS`tir.
 *
 * @param {object|null} state okuyucunun `state`i
 * @returns {{visible:boolean, tone:string, text:string, ageText:string}}
 */
export function relayBandModel(state, { now = Date.now(), staleMs = RELAY_STALE_MS } = {}) {
  if (!state) return { visible: false, tone: "wait", text: "", ageText: "" };
  if (state.needsPairing) {
    return { visible: true, tone: "off", text: "EŞLEŞTİR", ageText: "masaüstündeki PIN / QR ile" };
  }
  if (!state.snapshot && Number(state.polls) === 0) {
    return { visible: true, tone: "wait", text: "KÖPRÜ ARANIYOR", ageText: "" };
  }
  const age = relaySnapshotAge(state, { now });
  const ageText = age === null ? "" : `son ölçüm ${relayAgeText(age)} önce`;
  if (state.answered === false) {
    return {
      visible: true,
      tone: "off",
      text: "KÖPRÜ YOK",
      ageText: ageText || String(state.error || "masaüstü uygulaması kapalı"),
    };
  }
  if (!state.snapshot?.ok) {
    return {
      visible: true,
      tone: "off",
      text: "YAYIN YOK",
      ageText: String(state.error || "masaüstü yayını bekleniyor"),
    };
  }
  if (age === null) {
    return { visible: true, tone: "wait", text: "KÖPRÜ ARANIYOR", ageText: "" };
  }
  if (age <= staleMs) {
    return { visible: true, tone: "ok", text: "CANLI", ageText };
  }
  return { visible: true, tone: "stale", text: "VERİ ESKİ", ageText };
}

/**
 * Durum cümlesi — canlı durum satırının konum notu olarak yazılır.
 *
 * Nokta tazeyse BOŞ dize döner (satır nokta sayısını kendisi yazar); sorun
 * varsa sebebi yazar, böylece boş harita sessiz kalmaz.
 */
export function relayNoteText(state, { now = Date.now(), staleMs = RELAY_STALE_MS } = {}) {
  if (state?.needsPairing) {
    return "tablet yayını kilitli — masaüstünde SİSTEM → Tablet bağlantısı'ndaki 6 haneli PIN ile eşleştirin";
  }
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
  const age = relaySnapshotAge(state, { now });
  if (age === null) return "tablet yayını durdu — ölçüm zamanı okunamadı";
  if (!(age <= staleMs)) {
    return `tablet yayını durdu — son ölçüm ${relayAgeText(age)} önce`;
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
  // `at` yerel İLK GÖRME anı, `ageMs` o anki SUNUCU yaşıdır. Aynı yayın tekrar
  // yoklandığında ikisi de KORUNUR; böylece eski snapshot her istekte
  // "yeni" sayılmaz (0.4.588 tazelik hatasının kökü buydu).
  const state = {
    snapshot: null, error: "", answered: false, at: null, ageMs: null,
    snapshotKey: "", polls: 0, baseUrl, host,
    token: relayToken(), needsPairing: false,
  };
  let timer = null;

  /** Geçerli yayının gerçek yaşı; hiç yayın yoksa `null`. */
  function ageNow() {
    return relaySnapshotAge(state, { now: now() });
  }

  async function poll() {
    if (!baseUrl) {
      state.error = "köprü adresi yok";
      return false;
    }
    if (typeof fetchImpl !== "function") {
      state.error = "fetch yok";
      return false;
    }
    // Deneme sayısı HATA durumunda da artar: ilk başarısız yoklamadan sonra
    // bant "KÖPRÜ ARANIYOR"da kalmaz, "KÖPRÜ YOK" hükmüne geçer.
    state.polls += 1;
    try {
      const headers = state.token ? { [RELAY_TOKEN_HEADER]: state.token } : {};
      const res = await fetchImpl(`${baseUrl}/snapshot`, { cache: "no-store", headers });
      if (res?.status === 401) {
        state.answered = true;
        state.needsPairing = true;
        state.snapshot = null;
        state.snapshotKey = "";
        state.at = null;
        state.ageMs = null;
        state.error = "eşleşme gerekli";
        return false;
      }
      if (!res || res.ok !== true) throw new Error(`HTTP ${res?.status ?? "?"}`);
      const json = await res.json();
      const snapshot = relaySnapshotFromJson(json);
      state.answered = true;
      if (!snapshot.ok) {
        // Köprü AÇIKÇA boş yayın döndürdü: eski haritayı canlıymış gibi tutma.
        state.snapshot = null;
        state.snapshotKey = "";
        state.at = null;
        state.ageMs = null;
        state.error = snapshot.reason;
        return false;
      }
      const key = [snapshot.revision, snapshot.receivedAt, snapshot.at]
        .filter((value) => value !== null && value !== undefined && value !== "")
        .join("|");
      if (key !== state.snapshotKey) {
        state.snapshotKey = key;
        state.at = now();
        state.ageMs = snapshot.ageMs !== null
          ? snapshot.ageMs
          : (snapshot.receivedAt !== null && snapshot.at !== null
            ? Math.max(0, snapshot.receivedAt - snapshot.at)
            : null);
      }
      state.snapshot = snapshot;
      state.error = "";
      state.needsPairing = false;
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
    const age = ageNow();
    if (age === null || !(age <= staleMs)) return [];
    return state.snapshot.points;
  }

  /** Menzil birimi: yayın `m` diyorsa metre, değilse `null` (adım ızgarası). */
  function unit() {
    if (!state.snapshot?.ok) return null;
    const age = ageNow();
    return age !== null && age <= staleMs ? state.snapshot.unit : null;
  }

  /**
   * Teşhis satırı (kanal ölçümleri) — bayatsa `null`.
   *
   * Tablet bu satırı 12 kanal monitörüne ve prob yönelimine verir; bayat satır
   * donmuş bir probu "canlı" göstereceği için döndürülmez.
   */
  function row() {
    if (!state.snapshot?.ok) return null;
    const age = ageNow();
    return age !== null && age <= staleMs ? state.snapshot.row : null;
  }

  /** Masaüstünün kayıt künyesi — bayatsa `null` (tablet "kayıt açık" uydurmaz). */
  function record() {
    if (!state.snapshot?.ok) return null;
    const age = ageNow();
    return age !== null && age <= staleMs ? state.snapshot.record : null;
  }

  return {
    poll,
    start,
    stop,
    setToken(token) {
      state.token = String(token || "").trim();
    },
    async pair(pin) {
      const result = await pairRelay(pin, { baseUrl });
      if (result.ok) {
        state.token = result.token;
        state.needsPairing = false;
        state.error = "";
        state.polls = 0;
        await poll();
      }
      return result;
    },
    readPoints,
    unit,
    row,
    record,
    ageMs: ageNow,
    note: () => relayNoteText(state, { now: now(), staleMs }),
    state,
  };
}
