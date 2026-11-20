/**
 * dtaChatPanel.js — 3D sahnenin altında yarı saydam DTA sohbet paneli.
 *
 * İKİ VERİ KAYNAĞI (biri diğerini dışlamaz):
 *  - DTA bağlıysa Rust köprüsündeki sohbet halkası: turlar
 *    get_dta_chat_since(cursor) ile 2 sn'de bir çekilir (DTA'nın POST /dta/chat
 *    ile ittiği turlar); panel mesajı send_dta_panel_message → outbox.
 *  - DTA bağlı DEĞİLSE yerel asistan (ui/ai/localAssistant.js) yanıtlar:
 *    soru + ÖLÇÜLMÜŞ vaka modeli → yanıt, aynı günlüğe yazılır. VotexArtemis
 *    DTA paketlemediği için bu mod orada normal durumdur; DTA sonradan
 *    bağlanırsa yoklama döngüsü onu kendiliğinden devralır.
 *
 * Saf modül: DOM'a doğrudan erişir ama Three.js/analiz durumuna dokunmaz;
 * index.html'deki #dta-chat-panel hostuna bağlanır.
 * Hedef kısayolları paneldeki BİRLEŞİK HEDEFLER sıralamasını (rankLegacyTargetsForReview)
 * birebir kullanır; paralel numaralandırma üretilmez.
 */

import { state } from "../app/state.js";
import { appLabelFor, isArtemisMode } from "../app/appMode.js";
import { rankLegacyTargetsForReview } from "../viewer/legacyMergedTargetModel.js";
import {
  LOCAL_ASSISTANT_PROVIDER,
  assistantProviderFor,
  localAssistantReady,
  localAssistantStatus,
  planLocalAnswer,
} from "../ai/localAssistant.js";

const POLL_INTERVAL_MS = 2000;
const TARGET_SHORTCUT_LIMIT = 4;
const DEVICE_PROFILE_STORAGE_KEY = "votex-dta-device-profile-v1";
export const DTA_DEVICE_PROFILES = Object.freeze({
  PROTON_ELIC: "proton_elic",
  ARTEMIS_LEGACY3DMAG: "artemis_legacy3dmag",
});

/**
 * Moda göre varsayılan cihaz profili (saf): DTA yalnız LEGACY3DMAG (Artemis)
 * profilini çalıştırır — Proton ELIC ürün çalışma zamanından kaldırıldı ve
 * Python tarafı onu reddeder. Kullanıcı elle seçtiyse kayıtlı tercih kazanır.
 */
export function defaultDeviceProfileFor() {
  return DTA_DEVICE_PROFILES.ARTEMIS_LEGACY3DMAG;
}

let selectedDeviceProfile = (() => {
  const fallback = defaultDeviceProfileFor();
  try {
    const stored = localStorage.getItem(DEVICE_PROFILE_STORAGE_KEY);
    // Eski kayıtlı ELIC tercihi çalışma zamanında yok; kalırsa uyarı tekrarlanır.
    if (stored === "proton_elic") localStorage.removeItem(DEVICE_PROFILE_STORAGE_KEY);
    return Object.values(DTA_DEVICE_PROFILES).includes(stored) ? stored : fallback;
  } catch {
    return fallback;
  }
})();

let chatCursor = 0;
let pollTimer = null;
let sending = false;
let onlineState = false;
let lastTurnCount = -1;
let autoScroll = true;
let chipSignature = "";
/**
 * Kanonik sohbet günlüğü: [{role, text, ts}] — vaka oturumuna yazılır ve
 * arşiv/vaka açılışında geri yüklenir. Rust halkası tur id'leri kullanır;
 * bu günlük salt görüntü + kalıcılık sorumludur.
 */
let chatLog = [];
/** Aktif vaka anahtarı; değişince sohbet günlüğü sıfırlanır (yeni vaka). */
let chatCaseKey = "";
let fieldSessionControllerRef = null;
let persistTimer = null;
/** Otomatik katlama zamanlayıcısı (panel açıkken asistan yanıtı sonrası çalışır) */
let autoCollapseTimer = null;
/** Ayarlı süre (saniye). 0 = hiç katlama. loadAutoCollapseSetting ile dolar. */
let autoCollapseSecs = 0;
/** DTA penceresi tray'de gizli mi (Rust dta_window_hidden ile senkron) */
let dtaWindowHidden = false;
/** Yerel asistanın konuşacak verisi var mı (durum satırı tazeleme için) */
let localReadyState = false;

/** DOM referansları (bind sonrası dolar) */
let els = null;

function $(id) {
  return document.getElementById(id);
}

function esc(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Hedef kartı kısayollarını üretir (DOM'suz, test edilebilir).
 * Sıralama paneldeki birleşik hedef kartlarıyla aynıdır:
 * 1. = ÖNCE İNCELE, sonra ADAY 2, ADAY 3…
 * @returns {Array<{targetId: string, rank: number, label: string, question: string}>}
 */
export function planTargetShortcuts(targets = [], limit = TARGET_SHORTCUT_LIMIT) {
  const ranked = rankLegacyTargetsForReview(Array.isArray(targets) ? targets : []);
  const chips = ranked.slice(0, Math.max(0, limit)).map((target, index) => {
    const rank = index + 1;
    return {
      targetId: String(target?.targetId || ""),
      rank,
      label: rank === 1 ? "★ Önce incele" : `Aday ${rank}`,
      question: `3D'deki ${rank}. hedefi açıkla`,
    };
  });
  if (ranked.length) {
    chips.push({ targetId: "", rank: 0, label: "Özet", question: "3D'deki tüm hedefleri özetle" });
    chips.push({ targetId: "", rank: 0, label: "📄 Rapor taslağı", question: "saha raporu taslağı hazırla" });
  }
  return chips;
}

/**
 * Tur listesini role ayrıştırıp render planına çevirir (DOM'suz, test edilebilir).
 * @returns {Array<{role: string, who: string, text: string, cls: string, meta: string}>}
 */
export function planChatTurns(turns) {
  if (!Array.isArray(turns)) return [];
  return turns.map((turn) => {
    const role = String(turn?.role || "assistant").toLowerCase();
    const isUser = role === "user";
    const isSystem = role === "system";
    const who = isUser ? "Siz" : isSystem ? "Sistem" : assistantWho(turn?.meta);
    return {
      role,
      who,
      text: String(turn?.text || ""),
      cls: isUser ? "is-user" : isSystem ? "is-system" : "is-assistant",
      meta: hhmm(turn?.ts) ? `${who} · ${hhmm(turn?.ts)}` : who,
    };
  });
}

/**
 * Asistan turunun etiketi (saf). DTA turu "DTA", yerel asistan turu "Yerel
 * asistan"; oturumdan geri yüklenen turda sağlayıcı bilgisi saklanmadığı için
 * (bkz. legacyFieldSession normalizeDtaChatTurn) nötr "Asistan" yazılır —
 * yerel yanıtı DTA'ymış gibi göstermek yanlış olurdu.
 */
function assistantWho(meta) {
  const provider = String(meta || "").toLowerCase();
  if (provider === "local") return "Yerel asistan";
  if (provider === "dta") return "DTA";
  return "Asistan";
}

/**
 * 'D gizli' rozet görünürlük planı (DOM'suz, test edilebilir).
 * DTA penceresi panel isteğiyle tray'e küçültüldüğünde ve panel açıkken
 * başlıkta küçük bir rozet gösterilir; katlı panelde 'D'yi göster'
 * buton etiketi durumu zaten taşır.
 */
export function planHiddenBadge(input = {}) {
  const { windowHidden = false, panelOpen = false } = input || {};
  return { visible: !!(windowHidden && panelOpen) };
}

function hhmm(ts) {
  if (!ts) return "";
  try {
    const d = new Date(Number(ts));
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function renderTurns(turns) {
  if (!els?.body || !Array.isArray(turns)) return;
  for (const plan of planChatTurns(turns)) {
    const row = document.createElement("div");
    row.className = `dta-chat-msg ${plan.cls}`;
    const meta = document.createElement("span");
    meta.className = "dta-chat-meta";
    meta.textContent = plan.meta;
    const text = document.createElement("span");
    text.className = "dta-chat-text";
    text.textContent = plan.text;
    row.append(meta, text);
    els.body.appendChild(row);
  }
  lastTurnCount = els.body.children.length;
  if (autoScroll) {
    els.body.scrollTop = els.body.scrollHeight;
  }
}

async function pollOnce() {
  if (!els || document.hidden) return;
  try {
    const { getDtaChatSince } = await import("../api/tauri.js");
    const resp = await getDtaChatSince(chatCursor);
    if (!resp) return;
    const wasOnline = onlineState;
    onlineState = !!resp.dtaOnline;
    if (onlineState !== wasOnline) updateStatus();
    // Yerel asistan hazırlığı değiştiyse (vaka analiz edildi/temizlendi)
    // durum satırı da tazelenir; aksi hâlde "vaka verisi yok" bayat kalır.
    const ready = localReady();
    if (ready !== localReadyState) {
      localReadyState = ready;
      updateStatus();
    }
    // Panel-gizli durumu Rust AppState ile senkron tut (rozet + buton etiketi)
    const hidden = !!resp.windowHidden;
    if (hidden !== dtaWindowHidden) {
      dtaWindowHidden = hidden;
      updateHideDtaUi();
    }
    syncHiddenBadge();
    refreshTargetChips();
    if (Array.isArray(resp.turns) && resp.turns.length) {
      chatCursor = Number(resp.cursor) || chatCursor;
      const canonical = resp.turns.map((t) => ({
        role: String(t.role || "assistant"),
        text: String(t.text || ""),
        ts: Number(t.ts) || 0,
        meta: "dta",
      }));
      recordTurnsToSession(canonical);
      renderTurns(resp.turns);
      if (els.host.dataset.open !== "1") {
        // DTA konuşmaya devam ederken yanıtlar panelde görünür olsun:
        // asistan yanıtı gelince panel kendiliğinden açılır.
        const hasAssistant = resp.turns.some((t) => String(t.role) === "assistant");
        if (hasAssistant) {
          els.host.dataset.open = "1";
          els.badge.hidden = true;
          syncHiddenBadge();
          scheduleAutoCollapse();
        } else {
          els.badge.hidden = false;
        }
      }
    }
  } catch {
    /* Tauri olmayan ortamda sessizce yok say */
  }
}

/**
 * Durum satırı: DTA bağlıysa DTA, değilse YEREL ASİSTAN (ölçüm verisinden).
 * VotexArtemis DTA paketlemez; bu yüzden DTA yokluğu bir hata değil, yerel
 * yanıt modudur. Vaka verisi de yoksa dürüstçe söylenir.
 */
/**
 * Panel durum satırı planı (DOM'suz, test edilebilir).
 * DTA bağlıysa DTA; değilse yeri asistan (ölçüm verisinden). Vaka verisi de
 * yoksa Artemis'te ne yapılacağı söylenir, Votex'te DTA beklenir.
 */
export function planPanelStatus({ dtaOnline = false, ready = false, artemis = isArtemisMode() } = {}) {
  if (dtaOnline) return { state: "online", text: "DTA bağlı" };
  const local = localAssistantStatus({ ready });
  if (ready || artemis) return local;
  return { state: "off", text: "DTA bekleniyor" };
}

function updateStatus() {
  if (!els?.status) return;
  const status = planPanelStatus({ dtaOnline: onlineState, ready: localReady() });
  els.status.dataset.state = status.state;
  els.status.textContent = status.text;
}

/** Vaka modeli yüklü mü — yerel asistan bu veriden yanıtlar. */
function localReady() {
  return localAssistantReady(localContextSync());
}

/** Ağ gerektirmeyen bağlam parçaları (motor durumu ayrıca çekilir). */
function localContextSync() {
  return {
    fieldModel: state.legacyFieldModel || null,
    casePackage: state.legacyCasePackage || null,
    // Rapor taslağı operatörün raporda işaretlediği hedefleri önceler.
    reportTargetIds: Array.isArray(state.legacyReportTargetIds) ? state.legacyReportTargetIds : [],
    fileName: state.legacyDikFileName || "",
    mergeProfile: state.legacyMergeProfile || "normal",
    programLabel: appLabelFor(),
  };
}

/** 'D gizli' rozetini panel-gizli durumuna göre senkronlar. */
function syncHiddenBadge() {
  if (!els?.hiddenBadge) return;
  const open = els.host?.dataset.open === "1";
  els.hiddenBadge.hidden = !planHiddenBadge({ windowHidden: dtaWindowHidden, panelOpen: open }).visible;
}

/**
 * Otomatik katlama zamanlayıcısını (yeniden) kurar: panel açıkken çağrılır.
 * Süre 0 ise zamanlayıcı kurulmaz (panel açık kalır).
 */
export function scheduleAutoCollapse() {
  if (autoCollapseTimer) {
    clearTimeout(autoCollapseTimer);
    autoCollapseTimer = null;
  }
  if (!els?.host || els.host.dataset.open !== "1") return;
  const secs = Number(autoCollapseSecs) || 0;
  if (secs <= 0) return;
  autoCollapseTimer = setTimeout(() => {
    autoCollapseTimer = null;
    if (!els?.host) return;
    // Kullanıcı bu arada elle yazışmaya başladıysa katlamayalım
    if (document.activeElement === els.input) {
      scheduleAutoCollapse();
      return;
    }
    els.host.dataset.open = "0";
    syncHiddenBadge();
  }, secs * 1000);
}

/** Kullanıcı panelle etkileşime girdiğinde zamanlayıcıyı yeniler. */
function resetAutoCollapseOnActivity() {
  if (els?.host?.dataset.open === "1") scheduleAutoCollapse();
}

/**
 * DTA penceresini tray'e küçültür / geri getirir (istemci tarafı geçici
 * durum, Rust dta_window_hidden ile senkron; DTA poller istekleri çeker).
 */
export async function toggleDtaWindowHidden() {
  const next = !dtaWindowHidden;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("request_dta_window", { action: next ? "hide" : "restore" });
    dtaWindowHidden = next;
    updateHideDtaUi();
  } catch (e) {
    console.warn("dta window toggle:", e);
    if (els?.status) {
      els.status.textContent = "Pencere isteği iletilemedi";
      setTimeout(updateStatus, 2500);
    }
  }
}

function updateHideDtaUi() {
  if (!els?.hideDta) return;
  els.hideDta.textContent = dtaWindowHidden ? "D'yi göster" : "D'yi gizle";
  els.hideDta.title = dtaWindowHidden
    ? "DTA penceresini geri getir"
    : "DTA penceresini tray'e küçült (konuşma sürer)";
  els.hideDta.dataset.hidden = dtaWindowHidden ? "1" : "0";
  syncHiddenBadge();
}

/** Ayarlı süreyi bellek + kalıcı ayarlara yazar. */
export async function setAutoCollapseSecs(secs) {
  const value = Math.max(0, Math.min(3600, Math.floor(Number(secs) || 0)));
  autoCollapseSecs = value;
  syncCollapseSelect();
  scheduleAutoCollapse();
  try {
    const { setDtaPanelAutoCollapse } = await import("../api/tauri.js");
    await setDtaPanelAutoCollapse(value);
  } catch {
    /* Tauri olmayan ortamda yalnız bellek */
  }
}

function syncCollapseSelect() {
  if (!els?.collapse) return;
  const known = [0, 5, 10, 15, 30, 60];
  if (!known.includes(Number(autoCollapseSecs))) {
    // Özel değer: geçici option ekle
    let opt = els.collapse.querySelector("option[data-custom]");
    if (!opt) {
      opt = document.createElement("option");
      opt.dataset.custom = "1";
      els.collapse.appendChild(opt);
    }
    opt.value = String(autoCollapseSecs);
    opt.textContent = `${autoCollapseSecs} sn`;
  }
  els.collapse.value = String(autoCollapseSecs);
}

/** Kalıcı ayardan süreyi yükler (panel bind anında bir kez). */
export async function loadAutoCollapseSetting() {
  try {
    const { getAppSettings } = await import("../api/tauri.js");
    const s = await getAppSettings();
    autoCollapseSecs = Math.max(0, Math.min(3600, Math.floor(Number(s?.dtaPanelAutoCollapseSecs) || 0)));
  } catch {
    autoCollapseSecs = 0;
  }
  syncCollapseSelect();
  return autoCollapseSecs;
}

function updateCollapsedHeight() {
  if (!els?.host || !els?.body) return;
  // CSS ile yönetiliyor; burada yalnız okunur yükseklik sınıfı tutulur
  els.host.classList.toggle("has-content", (lastTurnCount || 0) > 0);
}

async function sendText(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed || sending) return;
  sending = true;
  if (els?.send) els.send.disabled = true;
  try {
    // DTA bağlı değilse yerel asistan yanıtlar (DTA gelince kendiliğinden
    // devralır; yoklama döngüsü durmadığı için geçiş otomatiktir).
    if (assistantProviderFor({ dtaOnline: onlineState }) === LOCAL_ASSISTANT_PROVIDER) {
      await answerLocally(trimmed);
      return;
    }
    const { sendDtaPanelMessage } = await import("../api/tauri.js");
    const expectedProfile = selectedDeviceProfile;
    await sendDtaPanelMessage(trimmed, expectedProfile);
    // Kendi mesajımızı hemen gösterelim + oturuma yazalım; tur yanıtı DTA'dan gelecek
    const turn = { role: "user", text: trimmed, ts: Date.now(), meta: "panel" };
    recordTurnsToSession([turn]);
    renderTurns([turn]);
    if (els?.status) els.status.textContent = "DTA'ya iletildi";
    setTimeout(updateStatus, 2500);
  } catch (e) {
    if (els?.status) {
      els.status.textContent = "Gönderilemedi — VOTEX masaüstü gerekli";
      els.status.dataset.state = "off";
    }
    console.warn("dta chat send:", e);
  } finally {
    sending = false;
    if (els?.send) els.send.disabled = false;
  }
}

/**
 * Yerel asistan yanıtı: soru + ölçüm verisi → yanıt, AYNI sohbet günlüğüne
 * yazılır (oturum kalıcılığı ve vaka arşivi değişmez).
 */
async function answerLocally(question) {
  const context = { ...localContextSync(), engine: await probEngineInfo() };
  const answer = planLocalAnswer(question, context);
  // Rapor taslağı kaydetme isteği: yazdırılabilir HTML'i diske bırak.
  let answerText = answer.text;
  if (answer.attachment?.kind === "report" && answer.intent === "report-save") {
    const saved = await saveReportDraft(answer.attachment);
    answerText = saved
      ? `Saha raporu taslağı kaydedildi:\n${saved}\nDosyayı tarayıcıda açıp Yazdır / PDF alabilirsiniz.`
      : "Rapor taslağı kaydedilemedi — masaüstü uygulaması gerekli (tarayıcı indirmesi engellendi).";
  }
  const ts = Date.now();
  const turns = [
    { role: "user", text: question, ts, meta: "panel" },
    { role: "assistant", text: answerText, ts: ts + 1, meta: answer.provider },
  ];
  recordTurnsToSession(turns);
  renderTurns(turns);
  const status = localAssistantStatus({ ready: localAssistantReady(context) });
  if (els?.status) {
    els.status.dataset.state = status.state;
    els.status.textContent = status.text;
    setTimeout(updateStatus, 2500);
  }
  if (els?.host && els.host.dataset.open !== "1") {
    els.host.dataset.open = "1";
    if (els.badge) els.badge.hidden = true;
    syncHiddenBadge();
    scheduleAutoCollapse();
  }
  updateCollapsedHeight();
}

/**
 * Rapor taslağını diske yazar: masaüstünde kaydetme diyaloğu, tarayıcıda
 * indirme yedeği. Başarılıysa yol/etiket, olmazsa boş dize döner.
 */
async function saveReportDraft(attachment) {
  const { html, fileName } = attachment || {};
  if (!html) return "";
  try {
    const { saveFileDialog } = await import("../api/tauri.js");
    const saved = await saveFileDialog(html, fileName, "HTML Raporu", ["html"]);
    if (saved) return String(saved);
  } catch {
    /* tarayıcı/izinsiz ortam: indirmeye düş */
  }
  try {
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName || "saha-rapor-taslagi.html";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return a.download;
  } catch {
    return "";
  }
}

/** Hesap motoru (VotexProb) durumu; masaüstü yoksa sessizce null. */
async function probEngineInfo() {
  try {
    const { getProbEngineStatus } = await import("../api/tauri.js");
    const st = await getProbEngineStatus();
    return {
      online: !!st?.online,
      label: st?.label || "",
      policy: st?.policyId || st?.policy_id || "",
    };
  } catch {
    return null;
  }
}

async function sendMessage() {
  if (!els?.input) return;
  const text = els.input.value.trim();
  if (!text) return;
  await sendText(text);
  els.input.value = "";
  els.input.focus();
}

/**
 * Turları kanonik günlüğe ekler ve vaka oturumuna yazar (debounce'lu persist).
 * Oturum denetleyicisi yoksa (ör. test ortamı) yalnız bellekte tutulur.
 */
function recordTurnsToSession(turns) {
  if (!Array.isArray(turns) || !turns.length) return;
  const known = new Set(chatLog.map((t) => `${t.role}:${t.text.slice(0, 120)}`));
  const fresh = turns.filter((t) => !known.has(`${t.role}:${t.text.slice(0, 120)}`));
  if (!fresh.length) return;
  chatLog = [...chatLog, ...fresh].slice(-100);
  const controller = fieldSessionControllerRef;
  if (!controller?.session?.key) return;
  controller.appendDtaChat(fresh);
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try { void controller.persist(); } catch { /* kalıcılık başarısızsa bellek devam eder */ }
  }, 800);
}

/**
 * Vaka değiştiğinde çağrılır: sohbet günlüğünü kayıtlı oturumdan yükler ve
 * Rust halkasındaki canlı turlarla birleştirir (dedup'lı).
 * @param {{ caseKey?: string, session?: object|null }} input
 */
export function restoreDtaChatLog({ caseKey = "", session = null } = {}) {
  const key = String(caseKey || session?.key || "");
  const saved = Array.isArray(session?.dtaChat) ? session.dtaChat : [];
  const sameCase = key && key === chatCaseKey;
  if (!sameCase) {
    chatCaseKey = key;
    chatLog = [];
  }
  const canonical = saved.map((t) => ({
    role: String(t.role || "assistant"),
    text: String(t.text || ""),
    ts: Number(t.ts) || 0,
  }));
  recordTurnsToSession(canonical);
  if (els?.body) {
    els.body.innerHTML = "";
    lastTurnCount = 0;
    renderTurns(chatLog);
  }
  return chatLog.length;
}

/** Testler ve dış okuma için kanonik günlüğün kopyası. */
export function dtaChatLogSnapshot() {
  return chatLog.map((t) => ({ ...t }));
}

/** Oturum denetleyicisini enjekte eder (legacyDikPanel bind anında). */
export function setDtaChatSessionController(controller) {
  fieldSessionControllerRef = controller || null;
}

/** Hedef kısayol çiplerini panel verisiyle tazeler; imza değişmeden yeniden çizmez. */
export function refreshTargetChips() {
  if (!els?.chips) return;
  const targets = state?.legacyFieldModel?.mergedTargets;
  const chips = planTargetShortcuts(targets);
  const signature = chips.map((c) => `${c.targetId}:${c.rank}`).join("|");
  if (signature === chipSignature) return;
  chipSignature = signature;
  els.chips.innerHTML = "";
  if (!chips.length) {
    els.chips.hidden = true;
    return;
  }
  els.chips.hidden = false;
  for (const chip of chips) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dta-chat-chip";
    btn.textContent = chip.label;
    btn.title = chip.question;
    btn.dataset.targetId = chip.targetId;
    btn.addEventListener("click", () => {
      void sendText(chip.question);
    });
    els.chips.appendChild(btn);
  }
}

function bindScroll() {
  if (!els?.body) return;
  els.body.addEventListener("scroll", () => {
    const el = els.body;
    autoScroll = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  });
}

export async function setSelectedDtaDeviceProfile(profile, { clearCaseContext = false } = {}) {
  const next = String(profile || "");
  if (!Object.values(DTA_DEVICE_PROFILES).includes(next)) {
    throw new Error("Desteklenmeyen DTA cihaz profili");
  }
  const previous = selectedDeviceProfile;
  selectedDeviceProfile = next;
  if (els?.profile) els.profile.value = next;
  try { localStorage.setItem(DEVICE_PROFILE_STORAGE_KEY, next); } catch { /* ephemeral preference */ }
  let result;
  try {
    const { setDtaDeviceProfile } = await import("../api/tauri.js");
    result = await setDtaDeviceProfile(next, { clearCaseContext });
  } catch (error) {
    selectedDeviceProfile = previous;
    if (els?.profile) els.profile.value = previous;
    try { localStorage.setItem(DEVICE_PROFILE_STORAGE_KEY, previous); } catch { /* ephemeral preference */ }
    throw error;
  }
  if (els?.status) {
    els.status.textContent = next === DTA_DEVICE_PROFILES.ARTEMIS_LEGACY3DMAG
      ? "Artemis / Legacy3DMAG seçildi"
      : "Proton ELIC seçildi";
    setTimeout(updateStatus, 2500);
  }
  return result;
}

export function bindDtaChatPanel() {
  const host = $("dta-chat-panel");
  if (!host || host.dataset.bound === "1") return host;
  host.dataset.bound = "1";
  els = {
    host,
    body: $("dta-chat-body"),
    input: $("dta-chat-input"),
    send: $("dta-chat-send"),
    status: $("dta-chat-status"),
    profile: $("dta-device-profile"),
    badge: $("dta-chat-badge"),
    toggle: $("dta-chat-toggle"),
    chips: $("dta-chat-chips"),
    collapse: $("dta-chat-collapse"),
    hideDta: $("dta-chat-hide-dta"),
    hiddenBadge: $("dta-chat-hidden-badge"),
  };

  if (els.profile) {
    els.profile.value = selectedDeviceProfile;
    els.profile.addEventListener("change", () => {
      void setSelectedDtaDeviceProfile(els.profile.value).catch((error) => {
        console.warn("dta device profile:", error);
        if (els.status) els.status.textContent = "Cihaz profili DTA'ya iletilemedi";
      });
    });
  }
  // Başlangıç seçimini çalışma zamanı ile eşzamanlı tut.
  void setSelectedDtaDeviceProfile(selectedDeviceProfile).catch(() => {
    /* DTA köprüsü henüz hazır değilse sonraki seçim tekrar yollar. */
  });

  const renderCollapsedState = () => {
    if (els.toggle) els.toggle.setAttribute("aria-expanded", host.dataset.open === "1" ? "true" : "false");
  };
  els.toggle?.addEventListener("click", () => {
    const collapsed = host.dataset.open !== "1";
    host.dataset.open = collapsed ? "1" : "0";
    renderCollapsedState();
    if (collapsed) {
      els.badge.hidden = true;
      els.input?.focus();
      scheduleAutoCollapse();
    } else if (autoCollapseTimer) {
      clearTimeout(autoCollapseTimer);
      autoCollapseTimer = null;
    }
    syncHiddenBadge();
  });
  els.collapse?.addEventListener("change", () => {
    void setAutoCollapseSecs(Number(els.collapse.value) || 0);
  });
  els.hideDta?.addEventListener("click", () => void toggleDtaWindowHidden());
  // Panel etkileşimi zamanlayıcıyı tazeler
  ["click", "keydown", "scroll"].forEach((evt) => {
    host.addEventListener(evt, resetAutoCollapseOnActivity, { passive: true });
  });
  els.send?.addEventListener("click", () => sendMessage());
  els.input?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  renderCollapsedState();
  bindScroll();
  localReadyState = localReady();
  updateStatus();

  if (!pollTimer) {
    pollTimer = setInterval(pollOnce, POLL_INTERVAL_MS);
  }
  void loadAutoCollapseSetting();
  pollOnce();
  return host;
}

export function stopDtaChatPanel() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (autoCollapseTimer) {
    clearTimeout(autoCollapseTimer);
    autoCollapseTimer = null;
  }
}

/** Testler için: saf yardımcılar (DOM gerektirmez) */
export const __internals = { esc, hhmm };
