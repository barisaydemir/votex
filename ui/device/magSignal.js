/**
 * magSignal.js — Rust canlı sinyal hattının arayüz ucu (saf + testli).
 *
 * Rust (`mag_signal.rs`) akış üstü ölçümü yapar: eğim, taban (baseline), sağlam
 * ölçek ve 0–100 görece anomali skoru. Bu modül o hattın **arayüz tarafındaki
 * tek kapısıdır**: gelen çerçevelerden 12 sütunluk satırları süzer, gönderimi
 * eşikler (her baytta IPC olmaz), sonucu saklar ve panelin basacağı TEK satırı
 * üretir. Panel cümle KURMAZ, sayı TÜRETMEZ — buradan okur.
 *
 * Neden eşik: cihaz saniyede onlarca bildirim yollar; her bildirimde bir IPC
 * çağrısı hem gereksiz hem de akışı yavaşlatır. Satırlar biriktirilir ve
 * `MAG_SIGNAL_PUSH_MS` aralığında bir gönderilir.
 *
 * Sütun sözleşmesi (operatör + ölçülen envanter): 1-3 yerçekimi, 4-6 manyetik
 * anomali, 7-9 sabit büyüklüklü yön üçlüsü, 10 sayaç, 11 boş, 12 paket. Bu
 * yüzden yalnız **tam 12 sütunlu sayısal** satırlar gönderilir; daracak/geniş
 * satırlar sözleşme dışı sayılır ve SAYILIR (`offContract`) — sessizce
 * düşürülmez, uydurma sütun da eklenmez. Satırın kendi değerlerinin geçerli
 * olup olmadığına Rust karar verir (`clipped`), böylece "12 sütun ama bozuk"
 * durumunun sahibi tek yerde kalır.
 *
 * Dürüstlük: köprü yoksa (tarayıcı derlemesi) ölçüm yapılmaz ve satır bunu
 * söyler; oynatmada canlı akış kullanılmadığı için ölçüm de yapılmaz — eski
 * sayıyı yeni sahne için göstermek yanlış olurdu.
 */

/** Gönderim aralığı — `ui/live/livePanel.js` turuyla (250 ms) aynı ritim. */
export const MAG_SIGNAL_PUSH_MS = 250;

/** Cihazın sözleşmesi: 12 sütun. */
export const MAG_SIGNAL_COLUMNS = 12;

/**
 * Biriktirilebilecek en çok satır. Aşılırsa EN ESKİ satır düşürülür ve sayılır:
 * sınırsız birikim, IPC yavaşladığında belleği şişirirdi.
 */
export const MAG_SIGNAL_MAX_PENDING = 512;

/**
 * Çerçevelerden 12 sütunlu sayısal satırları seçer.
 *
 * Başlık/karışık sıralı çerçeveler (sütun adları) ve JSON belgeler atlanır —
 * bunlar satır değildir, "sözleşme dışı" diye de sayılmaz.
 *
 * @param {Array} frames — `btStream` birleştiricisinin döndürdüğü çerçeveler
 * @returns {{rows:string[], offContract:number, lastWidth:number|null}}
 */
export function signalRowsFromFrames(frames) {
  const rows = [];
  let offContract = 0;
  let lastWidth = null;
  for (const frame of Array.isArray(frames) ? frames : []) {
    if (!Array.isArray(frame)) continue; // JSON belge/mesaj: satır değil
    // Sütun adı satırı (dizgi dizisi) satır sayılmaz.
    if (!frame.every((value) => typeof value === "number" || value == null)) continue;
    if (frame.length !== MAG_SIGNAL_COLUMNS) {
      offContract += 1;
      lastWidth = frame.length;
      continue;
    }
    // Okunamayan (null) hücre BOŞ bırakılır: Rust onu geçersiz sayar ve
    // "kırpılmış satır" diye sayar — sıfır yazmak sahte bir ölçüm olurdu.
    rows.push(frame.map((value) => (typeof value === "number" ? String(value) : "")).join(","));
  }
  return { rows, offContract, lastWidth };
}

/**
 * Canlı sinyal besleyicisi — satırları biriktirir, eşikle gönderir, sonucu tutar.
 *
 * @param {{push?:(rows:string[])=>Promise<object>, now?:()=>number,
 *          schedule?:(fn:Function, ms:number)=>any, cancel?:(handle:any)=>void,
 *          throttleMs?:number}} [options]
 *   `push` yoksa (köprü kurulmamış) satır biriktirilmez ve satır bunu söyler.
 */
export function createMagSignalFeed(options = {}) {
  const push = typeof options.push === "function" ? options.push : null;
  const resetRemote = typeof options.resetRemote === "function" ? options.resetRemote : null;
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  const schedule = typeof options.schedule === "function" ? options.schedule : (fn, ms) => setTimeout(fn, ms);
  const cancel = typeof options.cancel === "function" ? options.cancel : (handle) => clearTimeout(handle);
  const throttleMs =
    Number.isFinite(Number(options.throttleMs)) && Number(options.throttleMs) >= 0
      ? Number(options.throttleMs)
      : MAG_SIGNAL_PUSH_MS;

  let pending = [];
  let sent = 0;
  let offContract = 0;
  let lastWidth = null;
  let dropped = 0;
  let outcome = null;
  let error = null;
  let sending = false;
  let timer = null;
  let lastSentAt = 0;

  const feed = {
    /**
     * Birleştiriciden gelen çerçeveleri besle (bayt başına DEĞİL, olay başına).
     * @returns {number} süzülen satır sayısı
     */
    accept(frames) {
      if (!push) return 0;
      const picked = signalRowsFromFrames(frames);
      if (picked.offContract > 0) {
        offContract += picked.offContract;
        lastWidth = picked.lastWidth;
      }
      if (picked.rows.length === 0) return 0;
      pending.push(...picked.rows);
      if (pending.length > MAG_SIGNAL_MAX_PENDING) {
        const excess = pending.length - MAG_SIGNAL_MAX_PENDING;
        pending.splice(0, excess);
        dropped += excess;
      }
      feed.schedule();
      return picked.rows.length;
    },

    /** Eşiğe göre şimdi mi, birazdan mı gönderilecek? */
    schedule() {
      if (!push || sending || timer !== null || pending.length === 0) return;
      const wait = throttleMs - (now() - lastSentAt);
      if (wait <= 0) {
        void feed.flush();
        return;
      }
      timer = schedule(() => {
        timer = null;
        void feed.flush();
      }, wait);
    },

    /** Bekleyen satırları gönder; sonucu `state().outcome`a yaz. */
    async flush() {
      if (!push || sending || pending.length === 0) return null;
      const rows = pending;
      pending = [];
      sending = true;
      lastSentAt = now();
      try {
        const result = await push(rows);
        outcome = result && typeof result === "object" ? result : null;
        error = null;
        sent += rows.length;
        return outcome;
      } catch (e) {
        // Hata SAKLANIR ve satırda yazılır: sessizce yutulursa panel eski
        // sayıyı taze sanır.
        error = e && e.message ? String(e.message) : String(e);
        return null;
      } finally {
        sending = false;
        if (pending.length) feed.schedule();
      }
    },

    /**
     * Yeni oturum/akış sıfırlama: biriken satır ve sonuç temizlenir, Rust
     * tarafındaki TABAN da sıfırlanır.
     *
     * Tabanın doğru yeri burasıdır: pas geçişleri arasında aynı nokta yüzlerce
     * birim kayıyor ve yeni oturumda eski seviyeyle karşılaştırmak anlamsızdır.
     */
    reset() {
      if (timer !== null) {
        cancel(timer);
        timer = null;
      }
      pending = [];
      sent = 0;
      offContract = 0;
      lastWidth = null;
      dropped = 0;
      outcome = null;
      error = null;
      sending = false;
      lastSentAt = 0;
      if (resetRemote) {
        Promise.resolve()
          .then(() => resetRemote())
          .catch((e) => {
            // Sıfırlama başarısızsa sessiz kalınmaz: eski tabanla ölçüm
            // yapıldığını panel söylesin.
            error = e && e.message ? String(e.message) : String(e);
          });
      }
    },

    /** Panelin okuduğu TEK anlık görüntü. */
    state() {
      return {
        bridge: Boolean(push),
        sent,
        pending: pending.length,
        offContract,
        lastWidth,
        dropped,
        outcome,
        error,
        sending,
      };
    },
  };

  return feed;
}

/** Modül düzeyinde tek örnek: iki yüzey (cihaz paneli · CANLI 3D) aynı durumu okur. */
let _feed = null;

/** Panellerin okuduğu ortak besleyici. */
export function magSignalFeed() {
  if (!_feed) _feed = createMagSignalFeed({ push: defaultPush(), resetRemote: defaultReset() });
  return _feed;
}

/** Köprü varsa `mag_signal_push`a bağlanır; yoksa `null` (tarayıcı derlemesi). */
function defaultPush() {
  if (typeof window === "undefined") return null;
  if (!window.__TAURI_INTERNALS__ && !window.__TAURI__?.core) return null;
  return async (rows) => {
    const { magSignalPush } = await import("../api/tauri.js");
    return magSignalPush(rows);
  };
}

/** Köprü varsa `mag_signal_reset`e bağlanır; yoksa `null`. */
function defaultReset() {
  if (typeof window === "undefined") return null;
  if (!window.__TAURI_INTERNALS__ && !window.__TAURI__?.core) return null;
  return async () => {
    const { magSignalReset } = await import("../api/tauri.js");
    return magSignalReset();
  };
}

/** Testler için: bir sonraki `magSignalFeed()` çağrısı yeni örnek kursun. */
export function resetMagSignalFeedForTests() {
  _feed = null;
}

// `Number(null) === 0` TUZAĞI: ölçülmemiş alan "0.0" diye yazılırsa "sıfır
// ölçüldü" iddiası doğar (ör. taban 0.0, eğim 0.0°). Önce YOKLUK, sonra sayı.
function finiteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function fixed(value, digits = 1) {
  const n = finiteNumber(value);
  return n === null ? null : n.toFixed(digits);
}

function degrees(radians) {
  const n = finiteNumber(radians);
  return n === null ? null : (n * 180) / Math.PI;
}

/** Kırpılmış satır sayısı (Rust'ın saydığı) — 0 ise eklenmez. */
function clippedSuffix(outcome) {
  const clipped = Math.max(0, Math.floor(Number(outcome?.clipped) || 0));
  return clipped > 0 ? `${clipped} kırpılmış satır` : "";
}

function joinParts(parts) {
  return parts.filter((part) => part && part.length > 0).join(" · ");
}

/**
 * Panelin basacağı TEK satır.
 *
 * Sayı UYDURULMAZ: ölçülmemiş alan (eğim yok, ölçek yok, pencere dolmadı) için
 * sıfır yazılmaz, sebebi yazılır.
 *
 * @param {object} state — `magSignalFeed().state()`
 * @param {{replaying?:boolean}} [options]
 * @returns {string}
 */
export function magSignalText(state, options = {}) {
  const s = state && typeof state === "object" ? state : {};
  if (options.replaying === true) {
    return "Canlı sinyal ölçülmedi — oynatmada kayıt canlı akıştan geçmez";
  }
  if (s.bridge !== true) return "Canlı sinyal yalnız masaüstü uygulamasında ölçülür";
  if (s.error) return `Canlı sinyal hatası: ${s.error}`;

  const outcome = s.outcome && typeof s.outcome === "object" ? s.outcome : null;
  const reading = outcome?.reading && typeof outcome.reading === "object" ? outcome.reading : null;
  const offContractText = Number(s.offContract) > 0 ? `${s.offContract} satır sözleşme dışı` : "";
  const widthText = Number.isFinite(Number(s.lastWidth))
    ? ` (akan satır ${Number(s.lastWidth)} sütun)`
    : "";

  if (!reading) {
    if (!outcome) {
      return joinParts(["Canlı sinyal: 12 sütunlu satır bekleniyor" + widthText, offContractText]);
    }
    // Satırlar gitti ama ölçüm dönmedi: sebebi Rust söyler.
    const why = outcome.lastError ? String(outcome.lastError) : "sebep bildirilmedi";
    return joinParts(["Canlı sinyal: satır işlenmedi", why, clippedSuffix(outcome), offContractText]);
  }

  const magnitude = fixed(reading.magnitude);
  const score = fixed(reading.score, 0);
  const z = fixed(reading.z, 1);
  const baseline = reading.baseline === null || reading.baseline === undefined ? null : fixed(reading.baseline);
  const sigma = reading.sigma === null || reading.sigma === undefined ? null : fixed(reading.sigma, 1);
  const method = reading.scaleMethod ? String(reading.scaleMethod) : null;
  const samples = Math.max(0, Math.floor(Number(reading.samples) || 0));
  const minSamples = Math.max(0, Math.floor(Number(reading.minSamples) || 0));
  // Ölçüm yokken (pencere dolmadı) taban/ölçek YAZILMAZ: Rust o an `null`
  // döndürür ve "taban 0.0" yazmak ölçülmüş bir taban uydururdu.

  const scorePart =
    reading.scaleMeasured === true && score !== null
      ? `skor ${score}${z !== null ? ` (${z}σ)` : ""}`
      : reading.ready === true
        ? "skor ölçülemedi — ölçek yok (σ=0)"
        : `skor bekleniyor — pencere dolmadı (${samples}${minSamples > 0 ? `/${minSamples}` : ""} örnek)`;

  const tilt = reading.tilt && typeof reading.tilt === "object" ? reading.tilt : null;
  const tiltDegrees = tilt ? degrees(tilt.tiltRad) : null;
  const pitchDegrees = tilt ? degrees(tilt.pitchRad) : null;
  const rollDegrees = tilt ? degrees(tilt.rollRad) : null;
  const tiltPart =
    tiltDegrees !== null
      ? `eğim ${tiltDegrees.toFixed(1)}°` +
        (pitchDegrees !== null && rollDegrees !== null
          ? ` (pitch ${pitchDegrees.toFixed(1)}° · roll ${rollDegrees.toFixed(1)}°)`
          : "")
      : "eğim ölçülmedi";

  const scalePart =
    baseline !== null
      ? `taban ${baseline}${sigma !== null ? ` · σ ${sigma}${method ? ` (${method})` : ""}` : ""}`
      : "";

  return `Canlı sinyal: ${joinParts([
    scorePart,
    magnitude !== null ? `|B| ${magnitude}` : "",
    tiltPart,
    scalePart,
    samples > 0 ? `${samples} örnek` : "",
    clippedSuffix(outcome),
    offContractText,
  ])}`;
}
