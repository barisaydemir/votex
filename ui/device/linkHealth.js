/**
 * linkHealth.js — cihaz bağlantısının SAĞLIK bekçisi (saf + testli).
 *
 * Neden ayrı modül: "bağlı" tek başına bir şey söylemez. Sahada iki sessiz arıza
 * var: (1) bağlantı canlı ama cihaz veri göndermiyor (BLE bildirimi durdu),
 * (2) veri geliyor ama beklenenden çok seyrek (paket hızı düştü). Operatör
 * bunları ancak haritanın boş kaldığını fark ederek anlıyordu.
 *
 * Kural: metin ÖLÇÜLENDEN yazılır — paket hızı gerçek sayaç farkından, sessizlik
 * son veri zamanından. Ölçüm için yeterli süre geçmediyse sayı UYDURULMAZ:
 * "hız ölçülüyor" denir. Bağlı değilken sessizlik iddiası yazılmaz.
 */

/**
 * Bu süre boyunca veri gelmezse "cihaz sessiz" uyarısı (ms).
 *
 * ÖLÇÜMDEN seçildi (0.4.762): `scripts/arrivalGapProbe.mjs` gerçek arşivde 91 alım
 * dosyasında **483 606** boşluk ölçtü — p50 60 ms · p99,9 241 ms · en kötü
 * **1 399** ms, ≥2 s boşluk **0**. Kapı = en kötünün 1,5 katı, 500 ms katına
 * yukarı yuvarlanır = 2 500 ms (en kötü gerçek boşluğun 1,79 katı, 4 sn'den
 * 1,5 sn erken uyarır). Rapor: `reports/kayit-analizi/alim-boslugu.md`.
 * Ölçüm daraltma vermiyorsa bu sayıya dokunma; eşiği UYDURMA.
 */
export const LINK_SILENT_MS = 2500;

/** Hızın ölçülebilmesi için gereken en az zaman aralığı (ms). */
export const LINK_RATE_MIN_SPAN_MS = 1000;

/** Hız penceresi: son bu kadar süre içindeki örnekler (ms). */
export const LINK_RATE_WINDOW_MS = 6000;

/** Aynı anda gelen örnekler tek noktaya indirilir (ms). */
const SAMPLE_COALESCE_MS = 200;

/** Sağlık düzeyleri — panel sözcük yazmaz, bunları okur. */
export const LINK_HEALTH_LEVELS = Object.freeze({
  OFFLINE: 'offline',
  WAITING: 'waiting',
  OK: 'ok',
  SILENT: 'silent',
});

function finiteOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function formatSeconds(ms) {
  const value = Math.max(0, Number(ms) || 0);
  if (value < 1000) return `${Math.round(value)} ms`;
  return `${(value / 1000).toFixed(1)} sn`;
}

function formatRate(rate) {
  if (rate === null || rate === undefined) return null;
  const n = Number(rate);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.abs(n) >= 10 ? Math.round(n) : Number(n.toFixed(1));
  return `${rounded} paket/sn`;
}

/**
 * Paket hızı ölçer: `sample(now, messageCount)` çağrıları arasındaki gerçek
 * sayaç farkını pencereler. Örnek gelmezse pencere kendiliğinden boşalır —
 * yani "hız 0" iddiası ancak süre geçtikten sonra doğar.
 *
 * @param {{windowMs?:number}} [options]
 */
export function createLinkMeter({ windowMs = LINK_RATE_WINDOW_MS } = {}) {
  const window = Math.max(LINK_RATE_MIN_SPAN_MS, Number(windowMs) || LINK_RATE_WINDOW_MS);
  /** @type {{t:number, count:number}[]} */
  let points = [];

  function trim(now) {
    while (points.length > 2 && now - points[0].t > window) points.shift();
  }

  return {
    /**
     * Ölçüm noktası ekle (sayaç aynıysa günceller, yeni nokta açmaz).
     * @returns {{rate:number|null, spanMs:number, packets:number}}
     */
    sample(now, messageCount) {
      const t = finiteOrNull(now);
      const count = Math.max(0, Math.floor(finiteOrNull(messageCount) ?? 0));
      if (t === null) return this.snapshot();
      const last = points[points.length - 1];
      if (last && t - last.t < SAMPLE_COALESCE_MS) {
        last.count = Math.max(last.count, count);
      } else {
        points.push({ t, count });
      }
      trim(t);
      return this.snapshot();
    },
    snapshot() {
      const first = points[0];
      const last = points[points.length - 1];
      if (!first || !last || points.length < 2) {
        return { rate: null, spanMs: 0, packets: 0 };
      }
      const spanMs = Math.max(0, last.t - first.t);
      const packets = Math.max(0, last.count - first.count);
      const rate = spanMs >= LINK_RATE_MIN_SPAN_MS ? packets / (spanMs / 1000) : null;
      return { rate, spanMs, packets };
    },
    reset() {
      points = [];
    },
  };
}

/**
 * Bağlantı sağlığını tek nesnede topla.
 *
 * @param {{connected?:boolean, now?:number, lastDataAt?:number|null,
 *   connectedAt?:number|null, meter?:{snapshot:Function}}} [input]
 * @returns {{level:string, text:string, clause:string, silentMs:number|0,
 *   rate:number|null, sinceDataMs:number|null}}
 */
export function linkHealthStatus({
  connected = false,
  now = Date.now(),
  lastDataAt = null,
  connectedAt = null,
  meter = null,
  // OTURUMDAN TÜRETİLEN KAPI (0.4.765): çağıran `cadence.sessionSilenceGateMs`
  // verir; verilmezse kanıtlı taban `LINK_SILENT_MS` geçerlidir. Kapı burada
  // ARİTMETİK YAPMAZ — ikinci eşik kuralı yazılmaz.
  gateMs = LINK_SILENT_MS,
} = {}) {
  const at = finiteOrNull(now) ?? 0;
  const gate = finiteOrNull(gateMs) > 0 ? finiteOrNull(gateMs) : LINK_SILENT_MS;
  const rateSample = meter && typeof meter.snapshot === 'function' ? meter.snapshot() : null;
  const rate = rateSample && Number.isFinite(rateSample.rate) ? rateSample.rate : null;
  const rateText = formatRate(rate);

  if (!connected) {
    return {
      level: LINK_HEALTH_LEVELS.OFFLINE,
      text: 'Bağlı değil',
      clause: '',
      silentMs: 0,
      gateMs: gate,
      rate: null,
      sinceDataMs: null,
    };
  }

  const last = finiteOrNull(lastDataAt);
  if (last === null) {
    const waitMs = Math.max(0, at - (finiteOrNull(connectedAt) ?? at));
    const clause = `henüz veri yok (${formatSeconds(waitMs)})`;
    return {
      level: LINK_HEALTH_LEVELS.WAITING,
      text: `Bağlı · ${clause}`,
      clause,
      silentMs: 0,
      gateMs: gate,
      rate: null,
      sinceDataMs: waitMs,
    };
  }

  const silentMs = Math.max(0, at - last);
  if (silentMs >= gate) {
    const clause = `⚠ ${formatSeconds(silentMs)} veri yok — cihaz sessiz`;
    return {
      level: LINK_HEALTH_LEVELS.SILENT,
      text: `Bağlı ama ${clause.replace('⚠ ', '')}`,
      clause,
      silentMs,
      gateMs: gate,
      rate,
      sinceDataMs: silentMs,
    };
  }

  const bits = [];
  bits.push(rateText ? rateText : 'hız ölçülüyor');
  bits.push(`son veri ${formatSeconds(silentMs)} önce`);
  const clause = bits.join(' · ');
  return {
    level: LINK_HEALTH_LEVELS.OK,
    text: `Bağlı · ${clause}`,
    clause,
    silentMs,
    gateMs: gate,
    rate,
    sinceDataMs: silentMs,
  };
}

/** Sağlık düzeyi \"bağlı mı\" sayılır (düğme/durum sınıfı için). */
export function isLinkHealthy(level) {
  return level === LINK_HEALTH_LEVELS.OK || level === LINK_HEALTH_LEVELS.WAITING;
}
