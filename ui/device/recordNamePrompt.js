/**
 * recordNamePrompt.js — CANLI BAĞLANTI BAŞLAYINCA açılan "kayda isim ver" penceresi.
 *
 * Neden: kayıt cihaza bağlanınca OTOMATİK başlıyor (baytlar anında diske yazılır)
 * ve dosya adı yalnız cihaz damgasıdır (`cihaz-ble-20260812-…`). Aynı sahada
 * birden çok çekim ayırt edilemiyordu. Operatör kayıt başlarken ad verir; ad
 * VERMEZSE ("Hayır") kayıt TARİH VE SAATE göre adlandırılır.
 *
 * Kurallar (projenin genel kuralı):
 *  - Ad ÖLÇÜM DEĞİLDİR; tek depo kaydın yanındaki analiz notudur
 *    (`RecordingAnalysisNote.name`) — yazma yolu `recordingDeck.saveDeckRecordingName`.
 *  - Ad temizleme/kırpma TEK yerden: `sessionPlayback.normaliseRecordingName`
 *    (Rust `normalise_note_name` ile aynı sınır: 80 karakter).
 *  - Tarih/saat biçimi TEK yerden: `sessionRecord.formatRecordStamp`
 *    (`gg.aa.yyyy ss:dd`) — ikinci bir tarih biçimi yazılmaz.
 *  - Pencere DOM'u `index.html`te durur (panel kendi modalını KURMAZ); bu modül
 *    yalnız gösterir/toplar ve sonucu döndürür.
 *
 * Bölütler: ad OTURUMUN adıdır — Rust `session_record::rotate` adı yeni bölüte
 * taşır, liste her bölütü `bölüt k/n` etiketiyle ayrı gösterir.
 */

import { deckNameText } from "../recording/recordingDeck.js";
import { normaliseRecordingName } from "../recording/sessionPlayback.js";
import { formatRecordStamp, recordFileName } from "./sessionRecord.js";

/** Pencerenin düğüm kimlikleri — `index.html` ve testler aynı sözlüğü okur. */
export const RECORD_NAME_IDS = Object.freeze({
  modal: "record-name-modal",
  input: "record-name-input",
  save: "btn-record-name-save",
  skip: "btn-record-name-skip",
  message: "record-name-msg",
  // HIZLI AD SEÇİMİ: son kullanılan adlar (düğmeler) — ad OTOMATİK yazılmaz,
  // yalnız girdi alanına kopyalanır; kaydetmek operatörün kararıdır.
  choices: "record-name-choices",
  // Gizleme ipucu: "×" düğmesinin ne yaptığını yazar (yalnız düğme varken).
  hint: "record-name-hint",
});

/**
 * Hızlı seçimde gösterilecek en çok ad (pencereyi şişirmesin).
 *
 * 8 seçildi (ölçüm 9 Aralık 2026): gerçek klasörde ad taşıyan **7** benzersiz ad
 * var (deneme · kaya2 · kaya · tunel · ev · dükkan 1 · su sarnıcı) — 6'lik sınırda
 * en eski saha adı ("su sarnıcı") listeye girmiyordu. Adlar kısa, düğmeler
 * iki satıra sığar.
 */
export const RECORD_NAME_CHOICE_LIMIT = 8;

/** Bir adın gizleme/tekrar anahtarı (tr küçük harf — "ADA" ve "ada" aynı addır). */
export function recordNameHiddenKey(name) {
  return normaliseRecordingName(name).toLocaleLowerCase("tr");
}

/**
 * Son kullanılan adları hızlı seçim listesine çevirir — KAYNAK TEK: kayıtların
 * yanındaki analiz notları (`RecordingAnalysisNote.name`, kitaplık taraması).
 *
 * Kurallar: boş atlanır · aynı ad bir kez (büyük/küçük harf farkı yeni ad
 * değildir) · TARİH-SAAT adı ("Hayır"ın sonucu) önerilmez — sahada ad değildir
 * ve her kayıtta tekrarlanır · GİZLENEN ad (operatörün ×'i) hiç önerilmez · en
 * fazla `RECORD_NAME_CHOICE_LIMIT`. Sıra verilen sırada (kitaplık yeniden
 * eskiye) — ikinci bir sıralama yazılmaz. Gizlenen ad süzüldükten SONRA sınır
 * uygulanır: boşalan yeri bir sonraki (daha eski) ad alır.
 *
 * @param {Array<{name?:string}|string>|null} rows `sessionRecordingLibrary().recent`
 * @param {{limit?:number, hidden?:string[]}} [opts]
 * @returns {string[]} temizlenmiş adlar
 */
export function recentRecordNameChoices(
  rows,
  { limit = RECORD_NAME_CHOICE_LIMIT, hidden = [] } = {},
) {
  const out = [];
  const seen = new Set();
  const hiddenKeys = new Set(
    (Array.isArray(hidden) ? hidden : []).map(recordNameHiddenKey).filter(Boolean),
  );
  const max = Math.round(Number(limit));
  if (!Number.isFinite(max) || max <= 0) return [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const name = normaliseRecordingName(typeof row === "string" ? row : row?.name);
    if (!name) continue;
    // Tarih-saat adı önerilmez (ad vermeyen kaydın kendi izi).
    if (/^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/.test(name)) continue;
    const key = name.toLocaleLowerCase("tr");
    if (seen.has(key) || hiddenKeys.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

/** Pencere açılamadığında (DOM yok) sonuca yazılan sebep. */
export const RECORD_NAME_NO_DIALOG = "isim penceresi yok — tarih ve saatle kaydedildi";

/**
 * Ad verilmediğinde kullanılan ad: kaydın TARİH VE SAATİ (`gg.aa.yyyy ss:dd`).
 *
 * Geçersiz/ölçülmemiş zamanda uydurma tarih basılmaz: "kayıt" döner.
 *
 * @param {number} [nowMs]
 * @returns {string}
 */
export function recordNameFallback(nowMs = Date.now()) {
  return formatRecordStamp(nowMs) || "kayıt";
}

/**
 * Pencere açılmalı mı — kapı TEK yerde.
 *
 * Kayıt yolu bilinmiyorsa (kayıt başlamadı / tarayıcı) pencere AÇILMAZ: ad
 * yazılacak dosya yoktur, sahte ad üretilmez.
 *
 * @param {{path?:string|null, active?:boolean}|null} record
 * @param {number} [nowMs]
 * @returns {{show:boolean, path:string, fileName:string, fallback:string, reason:string}}
 */
export function recordNamePromptState(record, nowMs = Date.now()) {
  const path = String(record?.path ?? "").trim();
  if (!path) {
    return { show: false, path: "", fileName: "", fallback: "", reason: "açık kayıt yok — ad sorulmaz" };
  }
  return {
    show: true,
    path,
    fileName: recordFileName(path),
    fallback: recordNameFallback(nowMs),
    reason: "",
  };
}

/**
 * Pencerenin açıklama satırı — neyin adlandırıldığı + "Hayır" sonucu yazılır
 * (operatör ne olacağını bilmeden karar vermesin).
 *
 * @param {{show:boolean, fileName?:string, fallback?:string, reason?:string}} state
 */
export function recordNamePromptText(state) {
  const s = state || {};
  if (!s.show) return String(s.reason ?? "").trim();
  const file = String(s.fileName ?? "").trim();
  const fallback = String(s.fallback ?? "").trim();
  return [
    `Kayıt başladı${file ? `: ${file}` : ""}.`,
    "Bu kayda ad vermek ister misiniz?",
    fallback ? `Hayır derseniz tarih ve saatle kaydedilir (${fallback}).` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Girdiyi ada çevir — boş/bozuk girdi YERİNE tarih-saat adı geçer.
 *
 * @param {unknown} value
 * @param {unknown} fallback
 * @returns {{name:string, typed:boolean}}
 */
export function recordNameChoice(value, fallback) {
  const typed = normaliseRecordingName(value);
  const base = normaliseRecordingName(fallback) || "kayıt";
  return { name: typed || base, typed: !!typed };
}

/**
 * Pencerenin sonucunu operatöre yazan TEK cümle.
 *
 * Yazma başarısızsa sebebi `recordingDeck.deckNameText` söyler (uydurma
 * "kaydedildi" yok); başarıdaysa ad verildi mi / tarih-saat mi kullanıldığı.
 *
 * @param {{name?:string, typed?:boolean}} answer
 * @param {{ok?:boolean, name?:string, fileName?:string, browser?:boolean, reason?:string}} saved
 */
export function recordNameResultText(answer, saved) {
  const a = answer || {};
  if (saved?.ok !== true) return deckNameText(saved || {});
  if (a.typed) return deckNameText(saved);
  return `ad verilmedi — tarih ve saatle kaydedildi: ${a.name || saved.name || ""}`.trim();
}

/**
 * "Kayda isim ver" penceresini açar ve kararı döndürür.
 *
 * Sonuç HER ZAMAN bir ad taşır: "Kaydet"te yazılan (boşsa tarih-saat), "Hayır"da
 * tarih-saat. `typed` yalnız operatörün ad YAZDIĞINI söyler (satır cümlesi
 * buna bakar); ikinci bir bayrak taşınmaz.
 *
 * @param {{doc?:Document, state:object}} [options]
 * @returns {Promise<{name:string, typed:boolean, fallback:string, reason:string}>}
 */
/**
 * Hızlı seçim düğmelerini basar: düğme YALNIZ girdiyi doldurur (Kaydet
 * basılmaz, ad yazılmaz) — operatör seçer, Enter/Kaydet onaylar.
 *
 * Her adın yanında küçük bir "×" durur: o ad LİSTEDEN GİZLENİR (`onHide`)
 * ve süzgeç yeniden koşar — boşalan yeri bir sonraki ad alır. Gizleme adı
 * SİLMEZ (kayıt ve notu yerinde kalır), yalnız öneriyi kaldırır.
 *
 * DOM kurucu yoksa (test/eksik belge) sessiz atlanır.
 *
 * @returns {Array<object>} basılan ad düğmeleri (temizlikte dinleyici bırakılır)
 */
function renderChoiceButtons(doc, rows, input, { hidden = [], onHide = null } = {}) {
  const box = doc?.getElementById?.(RECORD_NAME_IDS.choices);
  if (!box) return [];
  if (typeof box.replaceChildren === "function") box.replaceChildren();
  else box.textContent = "";
  const names = recentRecordNameChoices(rows, { hidden });
  const buttons = [];
  for (const name of names) {
    const button = doc?.createElement?.("button");
    if (!button) break;
    button.type = "button";
    button.className = "record-name-choice";
    button.textContent = name;
    button.title = `Adı doldur: ${name}`;
    button._onChoice = () => {
      if (!input) return;
      input.value = name;
      input.focus?.();
    };
    button.addEventListener?.("click", button._onChoice);
    buttons.push(button);

    const hide = doc?.createElement?.("button");
    const item = hide ? doc?.createElement?.("span") : null;
    if (!hide || !item || typeof item.appendChild !== "function") {
      // Sarmalayıcı kurulamazsa düğme yine basılır (gizleme olmadan).
      box.appendChild?.(button);
      continue;
    }
    hide.type = "button";
    hide.className = "record-name-choice-hide";
    hide.textContent = "×";
    hide.title = `"${name}" adını listeden gizle`;
    hide.ariaLabel = `"${name}" adını listeden gizle`;
    hide._onHide = () => {
      const nextHidden = [...hidden, name];
      onHide?.(name, nextHidden);
      renderChoiceButtons(doc, rows, input, { hidden: nextHidden, onHide });
    };
    hide.addEventListener?.("click", hide._onHide);

    item.className = "record-name-choice-item";
    item.appendChild(button);
    item.appendChild(hide);
    box.appendChild?.(item);
  }
  const hint = doc?.getElementById?.(RECORD_NAME_IDS.hint);
  if (hint) hint.hidden = buttons.length === 0;
  box.hidden = buttons.length === 0;
  return buttons;
}

/**
 * Pencere AÇIKKEN hızlı seçim listesini doldurur (kitaplık taraması pencereyi
 * bekletmez: çağıran tarama bitince buradan yazar).
 *
 * @param {Array<{name?:string}|string>} rows kitaplık satırları veya adlar
 * @param {{doc?:Document, hidden?:string[], onHide?:(name:string, hidden:string[])=>void}} [opts]
 * @returns {number} basılan düğme sayısı
 */
export function fillRecordNameChoices(
  rows,
  { doc = globalThis.document, hidden = [], onHide = null } = {},
) {
  const modal = doc?.getElementById?.(RECORD_NAME_IDS.modal);
  // Pencere kapandıysa geç yazım düğme bırakmaz (bir sonraki açılış temiz başlar).
  if (!modal || modal.hidden !== false || modal.dataset?.open !== "1") return 0;
  return renderChoiceButtons(doc, rows, doc?.getElementById?.(RECORD_NAME_IDS.input), {
    hidden,
    onHide,
  }).length;
}

export function openRecordNameDialog({ doc = globalThis.document, state } = {}) {
  const s = state || {};
  const fallback =
    normaliseRecordingName(s.fallback) || recordNameFallback(Date.now());
  const modal = doc?.getElementById?.(RECORD_NAME_IDS.modal);
  const input = doc?.getElementById?.(RECORD_NAME_IDS.input);
  const saveBtn = doc?.getElementById?.(RECORD_NAME_IDS.save);
  const skipBtn = doc?.getElementById?.(RECORD_NAME_IDS.skip);
  const message = doc?.getElementById?.(RECORD_NAME_IDS.message);
  // Pencere açılmadı: tarih-saat adı kullanılır — akış durmaz.
  const closed = (reason) =>
    Promise.resolve({ name: fallback, typed: false, fallback, reason });
  // Pencere yoksa (test/eksik DOM) ad sorulamaz.
  if (!modal || !saveBtn || !skipBtn) return closed(RECORD_NAME_NO_DIALOG);
  // İkinci pencere açılmaz: açık pencere kendi kararını bekler.
  if (modal.dataset?.open === "1") return closed("isim penceresi zaten açık");

  return new Promise((resolve) => {
    if (modal.dataset) modal.dataset.open = "1";
    if (message) message.textContent = recordNamePromptText(s);
    const choiceButtons = renderChoiceButtons(doc, s.rows ?? s.choices, input, {
      hidden: s.hidden,
      onHide: s.onHide,
    });
    if (input) {
      input.value = "";
      input.placeholder = `kayıt adı (boşsa ${fallback})`;
    }
    modal.hidden = false;

    const finish = (save) => {
      const choice = save
        ? recordNameChoice(input?.value, fallback)
        : { name: fallback, typed: false };
      cleanup();
      resolve({ name: choice.name, typed: choice.typed, fallback, reason: "" });
    };

    /**
     * Tab sırası — pencere DIŞINA çıkmaz (odak tuzağı).
     *
     * Sıra: isim girdisi → hızlı ad düğmeleri (her ad + ×) → Kaydet → Hayır →
     * başa döner. Pencere modal olduğu için arkadaki panel klavyeyle
     * gezilemez; sıra her Tab'da yeniden kurulur (liste × ile değişebilir).
     */
    const tabTargets = () => {
      const list = [];
      if (input) list.push(input);
      const box = doc?.getElementById?.(RECORD_NAME_IDS.choices);
      // `children` gerçek DOM'da HTMLCollection'dır (dizi DEĞİL); Array.from
      // olmadan hızlı ad düğmeleri Tab sırasına hiç girmez (ölçüldü).
      for (const item of Array.from(box?.children ?? [])) {
        const kids = item?.children && item.children.length ? Array.from(item.children) : [item];
        for (const node of kids) {
          if (node && node !== item && typeof node.focus === "function") list.push(node);
        }
      }
      if (saveBtn) list.push(saveBtn);
      if (skipBtn) list.push(skipBtn);
      return list.filter((node) => node.disabled !== true);
    };

    const onKey = (event) => {
      const key = String(event?.key ?? "");
      if (key === "Escape") {
        event?.preventDefault?.();
        finish(false);
      } else if (key === "Enter" && event?.target === input) {
        event?.preventDefault?.();
        finish(true);
      } else if (key === "Tab") {
        const list = tabTargets();
        if (!list.length) return;
        const step = event?.shiftKey === true ? -1 : 1;
        const at = list.indexOf(doc?.activeElement ?? null);
        const next = at < 0 ? (step > 0 ? 0 : list.length - 1) : (at + step + list.length) % list.length;
        event?.preventDefault?.();
        list[next]?.focus?.();
      }
    };
    const onSave = () => finish(true);
    const onSkip = () => finish(false);

    function cleanup() {
      modal.hidden = true;
      if (modal.dataset) delete modal.dataset.open;
      if (input) input.value = "";
      for (const button of choiceButtons) button.removeEventListener?.("click", button._onChoice);
      const box = doc?.getElementById?.(RECORD_NAME_IDS.choices);
      if (box) {
        if (typeof box.replaceChildren === "function") box.replaceChildren();
        else box.textContent = "";
        box.hidden = true;
      }
      const hint = doc?.getElementById?.(RECORD_NAME_IDS.hint);
      if (hint) hint.hidden = true;
      doc?.removeEventListener?.("keydown", onKey);
      saveBtn.removeEventListener?.("click", onSave);
      skipBtn.removeEventListener?.("click", onSkip);
    }

    doc?.addEventListener?.("keydown", onKey);
    saveBtn.addEventListener?.("click", onSave);
    skipBtn.addEventListener?.("click", onSkip);
    // Odak giriş alanında: operatör doğrudan yazar, Enter kaydeder.
    input?.focus?.();
  });
}
