/**
 * tabletCheck.js — SİSTEM → "Tablet bağlantısı": sahada üç kontrol, tek düğme.
 *
 * Neden: sahada komut satırı yok. `npm run lan` ile AYNI üç şey uygulama içinden
 * ölçülür — sayfa servisi (1421), köprü (1422), Windows güvenlik duvarı kuralı —
 * ve tablete yazılacak adres basılır. Ölçüm Tauri komutundan gelir
 * (`tablet_link::tablet_lan_report`): portlar TCP bağlantısıyla DENENİR, kural
 * `netsh` ile SORULUR; netsh okunamazsa hüküm "ölçülemedi" kalır.
 *
 * Hazırlık kuralı `scripts/lanPublish.mjs` ile aynıdır: LAN IP yok → hazır değil,
 * sayfa/köprü kapalı → hazır değil, kural YOK → hazır değil, kural ÖLÇÜLEMEDİ →
 * uyarı yazılır ama "hazır" hükmünü düşürmez (ölçülemedi ≠ engel). Burada ikinci
 * bir hazırlık kuralı yazma; metinler tek kaynak (`tabletCheckLines`/`tabletCheckText`).
 *
 * Uygulama duvar kuralını KENDİSİ YAZMAZ: kural eklemek yönetici ister ve operatör
 * kararıdır; düğme yalnız ölçer ve komutu söyler.
 *
 * Bağlama TEK yerde (ui/main.js); düğüm yoksa sessizce geçer (ikinci bağlama false).
 */

import { setStatus } from "./status.js";
import { getTabletLanReport, isTauriRuntime } from "../api/tauri.js";
import { relayPairingUrl } from "../live/relayPairing.js";

export const TABLET_CHECK_BUTTON_ID = "btn-tablet-check";
export const TABLET_CHECK_NOTE_ID = "tablet-check-note";
export const TABLET_CHECK_FOLD_ID = "tablet-fold";
export const TABLET_PAIRING_BUTTON_ID = "btn-tablet-pairing";
export const TABLET_PAIRING_REFRESH_BUTTON_ID = "btn-tablet-pair-refresh";
export const TABLET_PAIRING_PIN_ID = "tablet-pairing-pin";
export const TABLET_PAIRING_QR_ID = "tablet-pairing-qr";
export const TABLET_PAIRING_NOTE_ID = "tablet-pairing-note";
export const TABLET_PAIRING_DEVICES_ID = "tablet-pairing-devices";
export const TABLET_PAIRING_URL = "http://127.0.0.1:1422/pairing";
export const TABLET_PAIRING_REFRESH_URL = "http://127.0.0.1:1422/pairing/refresh";
export const TABLET_PAIRING_REVOKE_URL = "http://127.0.0.1:1422/pairing/revoke";

/** Kural yokken gösterilen tek cümle — kuralı ekleyen yol burada söylenir. */
export const TABLET_FIREWALL_HINT =
  "kural YOK — bir kez yönetici kabuğunda `npm run lan -- --fix-firewall`";

export const TABLET_CHECK_BROWSER_NOTE =
  "Tablet bağlantısı denetimi masaüstü uygulamasında yapılır — bu sayfa tarayıcı görünümü (BLE/`netsh` yok).";

const FIREWALL_STATES = ["present", "missing", "unknown"];

function normalise(report) {
  const r = report && typeof report === "object" ? report : {};
  const ip = typeof r.lanIp === "string" && r.lanIp.trim() ? r.lanIp.trim() : null;
  const pagePort = Number(r.pagePort) > 0 ? Number(r.pagePort) : 1421;
  const relayPort = Number(r.relayPort) > 0 ? Number(r.relayPort) : 1422;
  const url =
    typeof r.tabletUrl === "string" && r.tabletUrl.trim()
      ? r.tabletUrl.trim()
      : ip
        ? `http://${ip}:${pagePort}/`
        : "";
  return {
    ip,
    pagePort,
    relayPort,
    page: r.pageListening === true,
    relay: r.relayListening === true,
    firewall: FIREWALL_STATES.includes(r.firewall) ? r.firewall : "unknown",
    url,
  };
}

/**
 * Denetim satırları — hükmün TEK üreticisi.
 *
 * @param {object|null} report `tablet_lan_report` çıktısı
 * @returns {{ready:boolean, lines:string[], url:string, firewall:string}}
 */
export function tabletCheckLines(report) {
  const s = normalise(report);
  const lines = [];
  lines.push(
    s.ip
      ? `✅ LAN IP: ${s.ip}`
      : "✗ LAN IP okunamadı — tablete yazılacak adres yok (ağ bağlı mı?)",
  );
  lines.push(
    s.page
      ? `✅ Sayfa servisi ${s.pagePort} dinliyor`
      : `✗ Sayfa servisi ${s.pagePort} DİNLENMİYOR — masaüstü uygulaması bu servisi açılışta kurar`,
  );
  lines.push(
    s.relay
      ? `✅ Köprü ${s.relayPort} dinliyor`
      : `✗ Köprü ${s.relayPort} DİNLENMİYOR — tablet canlı veri ALAMAZ (harita boş kalır)`,
  );
  if (s.firewall === "present") lines.push("✅ Güvenlik duvarı kuralı var");
  else if (s.firewall === "missing") lines.push(`⚠️ Güvenlik duvarı: ${TABLET_FIREWALL_HINT}`);
  else lines.push("⚠️ Güvenlik duvarı kuralı ÖLÇÜLEMEDİ (netsh okunamadı) — \"yok\" denmez");
  if (s.url) lines.push(`📱 Tabletin adres çubuğuna: ${s.url}`);
  const ready = Boolean(s.ip) && s.page && s.relay && s.firewall !== "missing";
  return { ready, lines, url: s.url, firewall: s.firewall };
}

/** Panelde basılan tam metin (satırlar + dürüst hüküm). */
export function tabletCheckText(report) {
  const { ready, lines } = tabletCheckLines(report);
  const verdict = ready
    ? "✅ HAZIR — tablet aynı ağda adresi açabilir."
    : "✗ HAZIR DEĞİL — yukarıdaki eksikleri kapatın.";
  return `${lines.join("\n")}\n\n${verdict}`;
}

/** Durum çubuğu için tek satır — eksik OLANLAR adıyla yazılır. */
export function tabletCheckShortNote(report) {
  const s = normalise(report);
  const missing = [];
  if (!s.ip) missing.push("LAN IP yok");
  if (!s.page) missing.push(`sayfa ${s.pagePort} kapalı`);
  if (!s.relay) missing.push(`köprü ${s.relayPort} kapalı`);
  if (s.firewall === "missing") missing.push("duvar kuralı yok");
  if (missing.length) return `📶 Tablet hazır değil — ${missing.join(" · ")}`;
  return s.firewall === "unknown"
    ? `📶 Tablet hazır · ${s.url} · duvar kuralı ölçülemedi`
    : `📶 Tablet hazır · ${s.url}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Eşleşme saatini kısa, yerel biçimde yazar; geçersizse boş bırakır. */
export function tabletPairingDeviceTime(createdAt) {
  const value = Number(createdAt);
  if (!Number.isFinite(value) || value <= 0) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
}

/**
 * Eşleşmiş cihazları listeler. Token yoktur; her satırda yalnız iptal kimliği
 * ve etiket bulunur. Düğme tıklaması `bindTabletCheck` içinde devredilir.
 */
export function renderTabletPairingDevices(root = globalThis.document, devices = []) {
  const el = root?.getElementById?.(TABLET_PAIRING_DEVICES_ID);
  if (!el) return "";
  const list = Array.isArray(devices) ? devices : [];
  if (!list.length) {
    el.innerHTML = '<div class="tablet-pairing-empty">Eşleşmiş cihaz yok.</div>';
    return el.innerHTML;
  }
  const rows = list
    .map((device) => {
      const id = String(device?.id || "");
      const label = escapeHtml(device?.label || "Tablet");
      const time = escapeHtml(tabletPairingDeviceTime(device?.createdAt));
      return (
        `<div class="tablet-pairing-device">` +
        `<span class="tablet-pairing-device-name">${label}` +
        `${time ? `<span class="tablet-pairing-device-time">${time}</span>` : ""}</span>` +
        `<button type="button" class="mil compact tablet-pairing-revoke" ` +
        `data-pairing-revoke="${escapeHtml(id)}"${id ? "" : " disabled"}>İptal</button>` +
        `</div>`
      );
    })
    .join("");
  el.innerHTML = rows;
  return rows;
}

/**
 * `/pairing` yanıtını panele basar. Token ASLA burada gösterilmez; cihaz
 * listesinde yalnız etiket/zaman/iptal kimliği vardır.
 */
export async function renderTabletPairingInfo(root, info, tabletUrl = "") {
  if (!/^\d{6}$/.test(String(info?.pin || ""))) {
    throw new Error(info?.reason || "PIN okunamadı");
  }
  const pinEl = root?.getElementById?.(TABLET_PAIRING_PIN_ID);
  const qrEl = root?.getElementById?.(TABLET_PAIRING_QR_ID);
  const noteEl = root?.getElementById?.(TABLET_PAIRING_NOTE_ID);
  const pin = String(info.pin);
  const devices = Array.isArray(info.devices) ? info.devices : [];
  if (pinEl) pinEl.textContent = `PIN: ${pin}`;
  renderTabletPairingDevices(root, devices);
  const qrUrl = relayPairingUrl(tabletUrl, pin);
  if (qrEl) {
    if (qrUrl) {
      const { default: qrcode } = await import("qrcode-generator");
      const qr = qrcode(0, "M");
      qr.addData(qrUrl);
      qr.make();
      qrEl.innerHTML = qr.createSvgTag({ scalable: true, margin: 4 });
    } else {
      qrEl.innerHTML = "";
    }
  }
  const paired = devices.length || Number(info.paired) || 0;
  const summary = qrUrl
    ? `Tablet: ${qrUrl}\n${paired} cihaz eşleşmiş · QR'ı okutun veya PIN'i girin`
    : `LAN adresi okunamadı — yalnız PIN: ${pin}`;
  if (noteEl) noteEl.textContent = summary;
  return { pin, qrUrl, paired, devices, tabletUrl };
}

/**
 * Masaüstünde PIN/QR göster: `/pairing` yalnız geri döngüye açıktır; QR aynı
 * tablet sayfasını `?pair=PIN` ile açar. `refresh: true` yalnız PIN'i yeniler,
 * eşleşmiş cihazların token'ları korunur.
 */
export async function loadTabletPairing({
  root = globalThis.document,
  getReport = getTabletLanReport,
  fetchImpl = globalThis.fetch,
  pairingUrl = TABLET_PAIRING_URL,
  refreshUrl = TABLET_PAIRING_REFRESH_URL,
  refresh = false,
} = {}) {
  const report = await getReport();
  const tabletUrl = tabletCheckLines(report).url;
  const res = await fetchImpl(refresh ? refreshUrl : pairingUrl, {
    cache: "no-store",
    ...(refresh ? { method: "POST" } : {}),
  });
  const info = await res?.json?.();
  if (!res || res.ok !== true || !/^\d{6}$/.test(String(info?.pin || ""))) {
    throw new Error(info?.reason || `PIN okunamadı (HTTP ${res?.status ?? "?"})`);
  }
  return renderTabletPairingInfo(root, info, tabletUrl);
}

/**
 * Düğmeyi bağla: tek tık → ölçüm → satırlar + durum çubuğu.
 *
 * @param {{
 *   root?: Document,
 *   getReport?: () => Promise<object>,
 *   isDesktop?: () => boolean,
 *   notify?: (msg:string)=>void
 * }} [options]
 * @returns {boolean} bağlandı mı
 */
export function bindTabletCheck({
  root = globalThis.document,
  getReport = getTabletLanReport,
  isDesktop = isTauriRuntime,
  notify = setStatus,
  fetchImpl = globalThis.fetch,
} = {}) {
  const button = root?.getElementById?.(TABLET_CHECK_BUTTON_ID);
  const noteEl = root?.getElementById?.(TABLET_CHECK_NOTE_ID);
  if (!button && !noteEl) return false;
  if (button?.dataset) {
    if (button.dataset.tabletCheckBound === "1") return false;
    button.dataset.tabletCheckBound = "1";
  }

  const render = (text) => {
    if (noteEl) noteEl.textContent = text;
    return text;
  };

  const desktop = () => {
    try {
      return Boolean(isDesktop?.());
    } catch {
      return false;
    }
  };

  if (!desktop()) render(TABLET_CHECK_BROWSER_NOTE);

  const pairingButton = root?.getElementById?.(TABLET_PAIRING_BUTTON_ID);
  const refreshButton = root?.getElementById?.(TABLET_PAIRING_REFRESH_BUTTON_ID);
  const pairingNote = root?.getElementById?.(TABLET_PAIRING_NOTE_ID);
  const devicesEl = root?.getElementById?.(TABLET_PAIRING_DEVICES_ID);
  let lastTabletUrl = "";
  // Ekran açılır açılmaz PIN/QR ve cihaz listesi dolsun; operatörün ayrıca
  // "göster" düğmesine basması gerekmesin. Hata olursa düğme yolu açık kalır.
  if (desktop() && devicesEl) {
    loadTabletPairing({ root, getReport, fetchImpl })
      .then((pairing) => {
        lastTabletUrl = pairing.tabletUrl;
      })
      .catch((error) => {
        if (devicesEl && !devicesEl.innerHTML) {
          devicesEl.textContent = "Liste alınamadı — PIN / QR göster ile yenileyin.";
        }
        if (pairingNote && !pairingNote.textContent) {
          pairingNote.textContent = `PIN alınamadı: ${error?.message || error}`;
        }
      });
  }
  const renderPairing = (text) => {
    if (pairingNote) pairingNote.textContent = text;
    return text;
  };
  const summary = (pairing) =>
    pairing.qrUrl
      ? `Tablet: ${pairing.qrUrl}\n${pairing.paired} cihaz eşleşmiş · QR'ı okutun veya PIN'i girin`
      : `LAN adresi okunamadı — yalnız PIN: ${pairing.pin}`;
  const readPairing = async (refresh = false) => {
    const pairing = await loadTabletPairing({ root, getReport, fetchImpl, refresh });
    lastTabletUrl = pairing.tabletUrl;
    return pairing;
  };
  // Kat her açıldığında tazele: uygulama açılışında köprü henüz hazır değilse
  // ilk otomatik okuma düşebilir; operatör ekranı açtığında PIN yine gelir.
  const foldEl = root?.getElementById?.(TABLET_CHECK_FOLD_ID);
  foldEl?.addEventListener?.("toggle", async () => {
    if (!foldEl.open || !desktop()) return;
    try {
      const pairing = await readPairing(false);
      renderPairing(summary(pairing));
    } catch (error) {
      renderPairing(`Eşleştirme bilgisi alınamadı: ${error?.message || error}`);
    }
  });
  pairingButton?.addEventListener?.("click", async () => {
    const previous = pairingButton.disabled;
    pairingButton.disabled = true;
    renderPairing("PIN/QR hazırlanıyor…");
    try {
      const pairing = await readPairing(false);
      renderPairing(summary(pairing));
      notify?.(`🔐 Tablet eşleştirme PIN: ${pairing.pin}`);
    } catch (error) {
      renderPairing(`Eşleştirme bilgisi alınamadı: ${error?.message || error}`);
    } finally {
      pairingButton.disabled = previous;
    }
  });
  refreshButton?.addEventListener?.("click", async () => {
    const previous = refreshButton.disabled;
    refreshButton.disabled = true;
    renderPairing("PIN yenileniyor…");
    try {
      const pairing = await readPairing(true);
      renderPairing(`PIN yenilendi — eşleşmiş cihazlar çalışmaya devam ediyor.\n${summary(pairing)}`);
      notify?.(`🔐 Yeni tablet eşleştirme PIN: ${pairing.pin}`);
    } catch (error) {
      renderPairing(`PIN yenilenemedi: ${error?.message || error}`);
    } finally {
      refreshButton.disabled = previous;
    }
  });
  devicesEl?.addEventListener?.("click", async (event) => {
    const button = event?.target?.closest?.("[data-pairing-revoke]");
    if (!button || button.disabled) return;
    const id = String(button.dataset?.pairingRevoke || "").trim();
    if (!id) return;
    button.disabled = true;
    renderPairing("Cihaz iptal ediliyor…");
    try {
      const res = await fetchImpl(TABLET_PAIRING_REVOKE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const info = await res?.json?.();
      if (!res || res.ok !== true || info?.ok !== true) {
        throw new Error(info?.reason || `cihaz iptal edilemedi (HTTP ${res?.status ?? "?"})`);
      }
      const pairing = await renderTabletPairingInfo(root, info, lastTabletUrl);
      renderPairing(`Cihaz iptal edildi — yeniden bağlanmak için PIN gerekir.\n${summary(pairing)}`);
      notify?.("🔐 Tablet iptal edildi — yeniden bağlanmak için PIN gerekir");
    } catch (error) {
      button.disabled = false;
      renderPairing(`Cihaz iptal edilemedi: ${error?.message || error}`);
    }
  });

  button?.addEventListener?.("click", async () => {
    if (!desktop()) {
      notify?.(render(TABLET_CHECK_BROWSER_NOTE));
      return;
    }
    const previous = button.disabled;
    button.disabled = true;
    render("📶 Denetleniyor…");
    try {
      const report = await getReport();
      render(tabletCheckText(report));
      if (noteEl?.dataset) noteEl.dataset.ready = tabletCheckLines(report).ready ? "1" : "0";
      notify?.(tabletCheckShortNote(report));
    } catch (error) {
      const text = `✗ Denetim yapılamadı: ${error?.message || error}`;
      render(text);
      if (noteEl?.dataset) noteEl.dataset.ready = "0";
      notify?.(text);
    } finally {
      button.disabled = previous;
    }
  });
  return true;
}
