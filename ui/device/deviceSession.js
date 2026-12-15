/**
 * deviceSession.js — cihaz oturumunun TEK kaynağı (saf + testli).
 *
 * Neden: aynı oturum üç yerde yaşıyordu — CİHAZ BAĞLANTISI paneli kendi
 * `_linkState`/`_record`/`_health` kopyalarını, CANLI 3D paneli ayrı bir
 * `panel.link`/`panel.record` kopyasını ve her iki panel de durumu IPC'den
 * ayrı ayrı yokluyordu. Sonuç: bir yüzeyde başlatılan kayıt diğerinde
 * görünmüyor, kopma anında iki satır farklı şey söylüyor, kayıt sürerken
 * "kayıt yok" yazılabiliyordu.
 *
 * Bu modül DURUMU tutar; karar vermez: alan eşlemesi, kayıt kararı, sağlık
 * metni ve yeniden bağlanma politikası kendi modüllerinde kalır. Paneller
 * `on()` ile dinler, yalnız buradan okur.
 *
 * Tek kural: aynı oturumun durumu başka bir yerde KOPYALANMAZ. Yeni bir
 * okuyucu gerekiyorsa `snapshot()`/`link()`/`record()` kullanılır.
 */

import { LINK_SILENT_MS, createLinkMeter, linkHealthStatus } from "./linkHealth.js";
import { createCadenceMeter, sessionSilenceGateMs } from "./cadence.js";
import { reconnectText } from "./reconnectPolicy.js";

/** Oturum olayları — paneller bu adlara abone olur (ikinci bir kanal yok). */
export const SESSION_EVENTS = Object.freeze({
  LINK: "link",
  DATA: "data",
  HEALTH: "health",
  RECORD: "record",
  CASE: "case",
  TARGET: "target",
  RECONNECT: "reconnect",
});

const EMPTY_LINK = Object.freeze({
  connected: false,
  transport: null,
  port: null,
  baud: null,
  deviceName: null,
  messageCount: 0,
  byteCount: 0,
});

const EMPTY_RECONNECT = Object.freeze({
  active: false,
  attempt: 0,
  nextAt: null,
  lastError: null,
});

/**
 * Oturum nesnesi üretir. Testler kendi saatini/ölçerini verebilir; uygulamada
 * tek örnek `deviceSession`tır.
 *
 * @param {{now?:()=>number, meter?:ReturnType<typeof createLinkMeter>}} [options]
 */
export function createDeviceSession({ now = () => Date.now(), meter = createLinkMeter() } = {}) {
  // Bağlantı nesnesi YERİNDE güncellenir: okuyucular `link()` referansını bir
  // kez alıp tutabilir (panel satırı her olayda yeni nesne kurmaz).
  const linkState = { ...EMPTY_LINK };
  let record = null;
  let attached = { caseId: "", path: "" };
  let runCaseId = "";
  let lastDataAt = null;
  let connectedAt = null;
  let target = null;
  let reconnect = { ...EMPTY_RECONNECT };
  // OTURUM KADANSI (0.4.765): demet arası boşluklardan ölçülür; sessizlik
  // kapısı bundan türetilir (`cadence.sessionSilenceGateMs`). Ölçüm yoksa
  // kanıtlı taban `LINK_SILENT_MS` geçerli kalır — kapı daraltılmaz.
  const cadence = createCadenceMeter();
  // İKİ ZAMAN EKSENİ: Rust `rx_at_ms` (monoton) ↔ yerel duvar saati çapası.
  let rxAnchor = null;
  let rxQueueMs = null;
  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map();

  function emit(event, payload) {
    for (const fn of listeners.get(event) || []) {
      try {
        fn(payload);
      } catch (e) {
        console.warn(`[device-session] ${event} dinleyicisi:`, e);
      }
    }
  }

  const api = {
    on(event, fn) {
      if (typeof fn !== "function") return () => {};
      const set = listeners.get(event) || new Set();
      set.add(fn);
      listeners.set(event, set);
      return () => api.off(event, fn);
    },
    off(event, fn) {
      listeners.get(event)?.delete(fn);
    },
    link() {
      return linkState;
    },
    record() {
      return record;
    },
    attached() {
      return { ...attached };
    },
    runCaseId() {
      return runCaseId;
    },
    target() {
      return target ? { ...target } : null;
    },
    reconnect() {
      return { ...reconnect };
    },
    lastDataAt() {
      return lastDataAt;
    },
    connectedAt() {
      return connectedAt;
    },
    meter() {
      return meter;
    },

    /** Bağlantı durumunu yazar; yeni oturum sağlık ölçerini sıfırlar. */
    setLink(next = {}) {
      const wasConnected = linkState.connected;
      const connected = !!next.connected;
      linkState.connected = connected;
      linkState.transport = next.transport ?? (connected ? linkState.transport : null);
      linkState.port = next.port ?? null;
      linkState.baud = next.baud ?? null;
      linkState.deviceName = next.deviceName ?? next.deviceId ?? null;
      linkState.messageCount = Math.max(0, Number(next.messageCount) || 0);
      linkState.byteCount = Math.max(0, Number(next.byteCount) || 0);
      if (connected && !wasConnected) {
        meter.reset();
        cadence.reset();
        rxAnchor = null;
        rxQueueMs = null;
        lastDataAt = null;
        connectedAt = now();
        reconnect = { ...EMPTY_RECONNECT };
      } else if (!connected) {
        // Kopmada sağlık ölçümü taşınmaz; yeniden bağlanma durumu AYRIDIR ve
        // `setReconnect` ile yönetilir (kopma onu silmez).
        meter.reset();
        cadence.reset();
        rxAnchor = null;
        rxQueueMs = null;
        lastDataAt = null;
        connectedAt = null;
      }
      emit(SESSION_EVENTS.LINK, api.snapshot());
      emit(SESSION_EVENTS.HEALTH, api.health());
      return linkState;
    },

    /** Gelen veri: sayaçlar + son veri zamanı + hız örneği tek çağrıda. */
    noteData({ bytes = 0 } = {}) {
      linkState.messageCount += 1;
      linkState.byteCount += Math.max(0, Number(bytes) || 0);
      lastDataAt = now();
      meter.sample(now(), linkState.messageCount);
      emit(SESSION_EVENTS.DATA, api.snapshot());
      emit(SESSION_EVENTS.HEALTH, api.health());
    },

    /**
     * Demet arası boşluğu kadansa ver — `noteData`dan ÖNCE çağrılır:
     * `lastDataAt` o an hâlâ ÖNCEKİ parçanın anıdır. Kadans yalnız OTURUMDAN
     * ölçülür; demet içi (≤3 ms) ve sessizlik (>8 s) boşluklar örnek değildir.
     */
    noteArrivalGap(atMs = now()) {
      const t = Number(atMs);
      if (!Number.isFinite(t) || lastDataAt === null) return cadence.snapshot();
      cadence.sampleGap(t - lastDataAt);
      return cadence.snapshot();
    },

    /**
     * İki zaman eksenini eşler: Rust `rx_at_ms` (bağlantı başından monoton ms)
     * ile yerel duvar saati. Kuyruk gecikmesi = yerel geçen süre − taşıma geçen
     * süresi; ilk örnek çapa olur. Eksen yoksa (COM / eski yayın) `null`.
     */
    noteRxStamp(rxAtMs, localMs = now()) {
      const rx = Number(rxAtMs);
      const local = Number(localMs);
      if (!Number.isFinite(rx) || !Number.isFinite(local)) {
        rxQueueMs = null;
        return null;
      }
      if (!rxAnchor) {
        rxAnchor = { rx, local };
        rxQueueMs = null;
        return null;
      }
      const queue = Math.round((local - rxAnchor.local) - (rx - rxAnchor.rx));
      rxQueueMs = Number.isFinite(queue) ? Math.max(0, queue) : null;
      return rxQueueMs;
    },

    /** Oturum kadansı anlık görüntüsü — `{count, cadenceMs, p90Ms}`. */
    cadence() {
      return cadence.snapshot();
    },

    /** Taşıma → UI kuyruk gecikmesi (ms) — ölçülmediyse null. */
    rxQueueMs() {
      return rxQueueMs;
    },

    /** Oturumdan türetilen sessizlik kapısı (ms); ölçüm yoksa taban. */
    gateMs() {
      const gate = sessionSilenceGateMs({
        baseMs: LINK_SILENT_MS,
        p90Ms: cadence.p90Ms(),
        samples: cadence.count(),
      });
      return gate === null ? LINK_SILENT_MS : gate;
    },

    /** Veri gelmese de sağlık penceresini ilerletir (saniyelik bekçi). */
    tickHealth() {
      meter.sample(now(), linkState.messageCount);
      const health = api.health();
      emit(SESSION_EVENTS.HEALTH, health);
      return health;
    },

    /** Sağlık satırı — kopmuşken yeniden bağlanma metni aynı satırdadır. */
    health() {
      const base = linkHealthStatus({
        connected: linkState.connected,
        now: now(),
        lastDataAt,
        connectedAt,
        meter,
        gateMs: api.gateMs(),
      });
      if (!linkState.connected && reconnect.active) {
        // Deneme SAYI SINIRI YOK (operatör kararı, 2026-10-30): düzey hep
        // "waiting" — "bırakıldı" yazılmaz, yalnız elle kesme durdurur.
        const nextInMs = reconnect.nextAt ? Math.max(0, Number(reconnect.nextAt) - now()) : 0;
        const text = reconnectText({
          attempt: reconnect.attempt,
          nextInMs,
          error: reconnect.lastError,
        });
        return {
          ...base,
          level: "waiting",
          text,
          clause: text,
          reconnect: { ...reconnect, nextInMs },
          cadenceMs: cadence.cadenceMs(),
          rxQueueMs,
        };
      }
      return {
        ...base,
        reconnect: { ...reconnect },
        cadenceMs: cadence.cadenceMs(),
        rxQueueMs,
      };
    },

    /** Kayıt durumu (Rust `session_record` yanıtı ya da birleştirilmiş hâli). */
    setRecord(next) {
      record = next || null;
      emit(SESSION_EVENTS.RECORD, record);
      return record;
    },

    /** BU TURUN vaka kimliği — başka bir açık vaka kimliğiyle karıştırılmaz. */
    setRunCase(id) {
      runCaseId = String(id ?? "").trim();
      emit(SESSION_EVENTS.CASE, runCaseId);
      return runCaseId;
    },
    clearRunCase() {
      return api.setRunCase("");
    },

    markAttached(caseId, path) {
      attached = { caseId: String(caseId ?? "").trim(), path: String(path ?? "").trim() };
      return { ...attached };
    },

    /** Yeniden bağlanma hedefi (son BAŞARILI bağlantının taşıması). */
    setTarget(next) {
      target = next ? { ...next } : null;
      emit(SESSION_EVENTS.TARGET, api.target());
      return target;
    },
    clearTarget() {
      return api.setTarget(null);
    },

    setReconnect(patch = {}) {
      reconnect = { ...reconnect, ...patch };
      emit(SESSION_EVENTS.RECONNECT, { ...reconnect });
      return { ...reconnect };
    },
    resetReconnect() {
      return api.setReconnect({ ...EMPTY_RECONNECT });
    },

    /** Akış sayaçlarını sıfırlar — bağlantı ve hedef KORUNUR. */
    resetStream() {
      linkState.messageCount = 0;
      linkState.byteCount = 0;
      lastDataAt = null;
      connectedAt = linkState.connected ? now() : null;
      meter.reset();
      cadence.reset();
      rxAnchor = null;
      rxQueueMs = null;
      emit(SESSION_EVENTS.DATA, api.snapshot());
      emit(SESSION_EVENTS.HEALTH, api.health());
    },

    /** Her şeyi başlangıca döndürür (test ve tam sıfırlama). */
    reset() {
      Object.assign(linkState, EMPTY_LINK);
      record = null;
      attached = { caseId: "", path: "" };
      runCaseId = "";
      lastDataAt = null;
      connectedAt = null;
      target = null;
      reconnect = { ...EMPTY_RECONNECT };
      meter.reset();
      cadence.reset();
      rxAnchor = null;
      rxQueueMs = null;
      emit(SESSION_EVENTS.LINK, api.snapshot());
      emit(SESSION_EVENTS.RECORD, null);
      emit(SESSION_EVENTS.CASE, "");
      emit(SESSION_EVENTS.TARGET, null);
      emit(SESSION_EVENTS.RECONNECT, { ...reconnect });
      emit(SESSION_EVENTS.HEALTH, api.health());
    },

    snapshot() {
      return {
        link: { ...linkState },
        record,
        runCaseId,
        attached: { ...attached },
        target: api.target(),
        reconnect: { ...reconnect },
        health: api.health(),
      };
    },
  };

  return api;
}

/** Uygulama genelinde tek oturum (paneller bunu paylaşır). */
export const deviceSession = createDeviceSession();
