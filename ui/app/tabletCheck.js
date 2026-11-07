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

export const TABLET_CHECK_BUTTON_ID = "btn-tablet-check";
export const TABLET_CHECK_NOTE_ID = "tablet-check-note";
export const TABLET_CHECK_FOLD_ID = "tablet-fold";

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
