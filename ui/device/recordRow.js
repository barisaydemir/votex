/**
 * KAYIT SATIRI — OTURUM AYNASI (tek doğruluk: Rust oturum durumu).
 *
 * Ölçülen sessiz yol ayrışması (06.12.2026): cihaza bağlanınca kayıt Rust'ta
 * otomatik açılıyor, ama CANLI 3D paneli hiç açılmadıysa `#live-record-status`
 * HTML varsayılanı olan "kayıt yok"u gösteriyor ve düğmelerin tıklama
 * dinleyicileri (panel bağlanınca kuruluyor) ölü kalıyordu — yani ekran
 * yalan söylerken Rust'ta açık bir kayıt vardı ve arayüzden durdurulamıyordu.
 *
 * Kural: durum metni TEK kaynaktan (`sessionRecord.recordStatusText`) gelir;
 * bu modül yalnız onu mevcut DOM satırına taşır ve düğmeleri gerçek duruma
 * göre açar/kapatır. Panel bağlıyken panel kendi dinleyicilerini kullanır
 * (çift tıklama olmasın diye delegasyon `liveBound` kapısına bakar).
 */

import { recordStatusText } from "./sessionRecord.js";

/** CANLI 3D kayıt satırının ortak düğüm kimlikleri (tek liste). */
export const RECORD_ROW_IDS = Object.freeze({
  status: "live-record-status",
  fold: "live-record-fold-state",
  fieldStatus: "saha-record-status",
  start: "btn-live-record-start",
  stop: "btn-live-record-stop",
  mark: "btn-live-ref-mark",
});

/** Panel bir kez bağlandıysa tıklama sahibi odur (`body[data-live-bound]`). */
function panelOwnsClicks(doc) {
  return doc?.body?.dataset?.liveBound === "1";
}

/**
 * Oturum durumunu CANLI kayıt satırına yazar.
 *
 * @param {object|null} record — `deviceSession.record()` (Rust durumundan)
 * @param {{doc?:Document, connected?:boolean, nowMs?:number}} [options]
 * @returns {{active:boolean, text:string}}
 */
export function applyRecordRow(record, { doc = globalThis.document, connected = false, nowMs } = {}) {
  const el = (id) => doc?.getElementById?.(id) || null;
  const active = record?.active === true;
  const text = recordStatusText(record, nowMs ?? Date.now());
  const statusEl = el(RECORD_ROW_IDS.status);
  if (statusEl) statusEl.textContent = text;
  const fieldEl = el(RECORD_ROW_IDS.fieldStatus);
  if (fieldEl) fieldEl.textContent = text;
  // Kart kapalıyken görünen özet: panel bağlı değilken düz durum cümlesi
  // yazılır. Panel bağlanınca kendi biçimi (`cardStateText`) devralır —
  // burada o biçim ikinci kez kurulmaz.
  if (!panelOwnsClicks(doc)) {
    const foldEl = el(RECORD_ROW_IDS.fold);
    if (foldEl) foldEl.textContent = text;
  }
  const startBtn = el(RECORD_ROW_IDS.start);
  if (startBtn) startBtn.disabled = !connected || active;
  const stopBtn = el(RECORD_ROW_IDS.stop);
  if (stopBtn) stopBtn.disabled = !active;
  const markBtn = el(RECORD_ROW_IDS.mark);
  if (markBtn) markBtn.disabled = !active;
  return { active, text };
}

/**
 * Panel BAĞLANMADAN kayıt düğmelerini çalıştırır (masaüstü).
 *
 * Tıklama `document` düzeyinde DELEGASYONLA yakalanır; böylece düğmelerin
 * panel tarafından yeniden kurulması dinleyiciyi kaybettirmez. Panel bağlıysa
 * hiçbir şey yapılmaz (panel kendi yolunu çağırır) — çift durdurma/başlatma yok.
 *
 * `⚑` damgası da aynı delegasyondadır (panel hiç açılmadan yazılabilsin);
 * damga async olduğu için uçuş sırasında ikinci tıklama yeni damga yazmaz.
 *
 * @param {{doc?:Document, start?:Function, stop?:Function, mark?:Function}} [options]
 * @returns {() => void} dinleyiciyi kaldıran işlev
 */
export function bindUnboundRecordClicks({ doc = globalThis.document, start, stop, mark } = {}) {
  if (!doc?.addEventListener) return () => {};
  if (doc.__votexRecordClicks) return () => {};
  let markPending = false;
  const handler = (event) => {
    if (panelOwnsClicks(doc)) return;
    const button = event?.target?.closest?.("button");
    const id = button?.id;
    if (id !== RECORD_ROW_IDS.start && id !== RECORD_ROW_IDS.stop && id !== RECORD_ROW_IDS.mark) return;
    // Kapalı düğme iş yapmaz (tarayıcı da tıklamayı düşürür; bu kapı test ve
    // klavye/erişilebilirlik yolu için aynı kuralı taşır).
    if (button?.disabled === true) return;
    event.preventDefault?.();
    if (id === RECORD_ROW_IDS.start) void start?.();
    else if (id === RECORD_ROW_IDS.stop) void stop?.();
    else {
      // ÇİFT DAMGA YOK: uçuştaki damga bitmeden ikinci tıklama yok sayılır.
      if (markPending) return;
      markPending = true;
      Promise.resolve()
        .then(() => mark?.())
        .finally(() => {
          markPending = false;
        });
    }
  };
  doc.addEventListener("click", handler);
  doc.__votexRecordClicks = true;
  return () => {
    doc.removeEventListener("click", handler);
    doc.__votexRecordClicks = false;
  };
}
