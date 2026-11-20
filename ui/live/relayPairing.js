/**
 * relayPairing.js — TABLET eşleştirme kapısı.
 *
 * Köprü artık `/snapshot` ve `/command` uçlarını eşleşmiş cihazlara açar.
 * Tablet ilk açılışta masaüstünde gösterilen 6 haneli PIN'i buraya girer;
 * `reader.pair(pin)` token'ı alır ve sonraki tüm okuma/komutlar yetkili olur.
 * QR ile açılan sayfa (`?pair=123456`) aynı yolu otomatik koşar — ikinci bir
 * eşleştirme protokolü yoktur.
 */

import {
  relayPairingCodeFromUrl,
  relayToken,
} from "./relayClient.js";

export const RELAY_PAIR_GATE_ID = "relay-pair-gate";
export const RELAY_PAIR_FORM_ID = "relay-pair-form";
export const RELAY_PAIR_PIN_ID = "relay-pair-pin";
export const RELAY_PAIR_BUTTON_ID = "btn-relay-pair";
export const RELAY_PAIR_NOTE_ID = "relay-pair-note";
export const RELAY_PAIR_TITLE_ID = "relay-pair-title";

/** QR'ın açacağı adres: aynı tablet sayfası + tek kullanımlık PIN. */
export function relayPairingUrl(tabletUrl, pin) {
  const base = String(tabletUrl || "").trim();
  const code = String(pin || "").trim();
  if (!base || !/^\d{6}$/.test(code)) return "";
  try {
    const url = new URL(base);
    url.searchParams.set("pair", code);
    return url.toString();
  } catch {
    return "";
  }
}

/** Eşleştirme kapısı açık mı? (token yok + köprü 401 dedi) */
export function relayPairingGateOpen(reader) {
  return Boolean(reader?.state?.needsPairing);
}

/**
 * Formu bağla. `sync()` her panel turunda çağrılır; 401 geldiğinde kapıyı
 * açar, eşleşme tamamlanınca kapatır.
 *
 * @param {{root?:Document, reader:object, locationLike?:Location,
 *   onPaired?:Function}} [options]
 * @returns {{sync:Function, submit:Function, hide:Function}|null}
 */
export function bindRelayPairing({
  root = globalThis.document,
  reader = null,
  locationLike = globalThis.location,
  onPaired = null,
} = {}) {
  if (!root || !reader) return null;
  const gate = root.getElementById?.(RELAY_PAIR_GATE_ID);
  const form = root.getElementById?.(RELAY_PAIR_FORM_ID);
  const input = root.getElementById?.(RELAY_PAIR_PIN_ID);
  const button = root.getElementById?.(RELAY_PAIR_BUTTON_ID);
  const note = root.getElementById?.(RELAY_PAIR_NOTE_ID);
  if (!gate || !form || !input) return null;

  let visible = false;

  const setNote = (text) => {
    if (note) note.textContent = String(text || "");
  };

  const setOpen = (open) => {
    visible = Boolean(open);
    gate.hidden = !visible;
    if (visible) {
      try {
        input.focus?.();
      } catch {
        // Odak tarayıcı tarafından reddedilebilir; kapı yine görünür.
      }
    }
  };

  const sync = () => {
    if (relayPairingGateOpen(reader)) setOpen(true);
    else if (visible) setOpen(false);
  };

  const applyResult = (result) => {
    if (result?.ok) {
      setNote("eşleşti — canlı yayın açılıyor…");
      setOpen(false);
      if (typeof onPaired === "function") onPaired(result);
      return true;
    }
    setNote(result?.reason || "eşleştirme başarısız");
    setOpen(true);
    return false;
  };

  const submit = async () => {
    const pin = String(input.value || "").trim();
    if (!/^\d{6}$/.test(pin)) {
      setNote("6 haneli PIN girin");
      setOpen(true);
      return false;
    }
    if (button) button.disabled = true;
    setNote("eşleştiriliyor…");
    try {
      return applyResult(await reader.pair(pin));
    } finally {
      if (button) button.disabled = false;
    }
  };

  form.addEventListener?.("submit", (event) => {
    event?.preventDefault?.();
    void submit();
  });
  input.addEventListener?.("input", () => {
    input.value = String(input.value || "").replace(/\D/g, "").slice(0, 6);
  });

  // QR ile açıldıysa PIN'i elle yazdırmadan aynı yolu koş.
  const qrCode = relayPairingCodeFromUrl(locationLike);
  if (qrCode) {
    setOpen(true);
    setNote("QR eşleştiriliyor…");
    if (button) button.disabled = true;
    void reader.pair(qrCode).then((result) => {
      if (button) button.disabled = false;
      applyResult(result);
      try {
        const url = new URL(locationLike.href);
        url.searchParams.delete("pair");
        globalThis.history?.replaceState?.({}, "", url.toString());
      } catch {
        // URL düzenlenemezse arama parametresi kalır; eşleşme yine tamamlandı.
      }
    });
  } else if (!relayToken()) {
    // İlk yoklama gelene kadar sessiz kal; 401 gelince `sync` açar.
    setNote("");
  }

  sync();
  return { sync, submit, hide: () => setOpen(false) };
}
