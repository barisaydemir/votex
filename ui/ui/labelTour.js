/**
 * labelTour.js — sahada doğrulama TURU: yapıları klavyeyle tek tek işaretle.
 *
 * Neden: 0.4.381 kararı pakete yazıyor, ama 328 yapıyı kart kart tıklamak
 * yavaş. Tur, EKRANDAKİ kartları sırayla gezer (kaynak tek: ekranda basılan
 * liste — GÖRÜNTÜ yapı kartları ya da HİBRİT obje satırları; ikinci bir yapı
 * listesi türetmez), her kararı aynı yola (`onVerdict` → `applyStructureVerdict`)
 * verir ve işaretlenmişleri atlar.
 *
 * Sözleşme:
 * - Karar sözcükleri `structureLabels` ile aynı: `confirmed` | `rejected`.
 * - İşaretli kart (`data-label-status` dolu) turda SORULMAZ — tekrar işaret
 *   istemek operatörü yorar ve yanlışlıkla karar değiştirmeye iter.
 * - Tur DOM'u yeniden çizilse de (her karar liste yeniden basılır) çalışmaya
 *   devam eder: kuyruk `focusId` taşır, düğüm taşımaz.
 * - Atlama karar DEĞİLDİR: `skipped` sayılır, pakete hiçbir şey yazılmaz.
 * - `ESC` turu bitirir; yazılan kararlar geri alınmaz (onlar operatörün kararı).
 *
 * Saf yardımcılar (`tourCandidates`, `formatTourProgress`) dışa açıktır;
 * DOM'a dokunan tek yer denetleyicidir.
 */

/** Turda kabul edilen tuşlar (tek kaynak; ipucu metni de buradan türetilir). */
export const TOUR_KEYS = Object.freeze({
  confirm: ["Enter"],
  reject: ["x", "X"],
  skip: [" "],
  stop: ["Escape"],
});

/** Kullanıcıya gösterilen tuş ipucu — tuş listesiyle aynı dilden. */
export const TOUR_HINT = "Enter ✓ · X ✗ · Boşluk atla · Esc bitir";

/** Turda işaretlenecek kartlar: kimliği olan ve HENÜZ karar taşımayanlar. */
export function tourCandidates(cards) {
  const list = [...(cards || [])];
  const out = [];
  const seen = new Set();
  for (const card of list) {
    const focusId = card?.dataset?.focusId;
    if (!focusId || seen.has(focusId)) continue;
    const status = String(card?.dataset?.labelStatus || "");
    if (status === "confirmed" || status === "rejected") continue;
    seen.add(focusId);
    out.push(focusId);
  }
  return out;
}

/**
 * İlerleme metni TEK yerde: "3/8 · 2 ✓ · 1 ✗ · 1 atlandı".
 * `index` = şu an sorulan yapının sırası (1 tabanlı, toplamı aşmaz).
 */
export function formatTourProgress({ index = 1, total = 0, confirmed = 0, rejected = 0, skipped = 0 } = {}) {
  if (!total) return "Tur: işaretlenecek yapı yok";
  const parts = [`${Math.min(Math.max(1, index), total)}/${total}`, `${confirmed} ✓`, `${rejected} ✗`];
  if (skipped) parts.push(`${skipped} atlandı`);
  return parts.join(" · ");
}

/**
 * Turun bitiş cümlesi TEK yerde — "tamamlandı" ile "durduruldu" ayrı söylenir
 * (durdurulan turda kalan yapılar işaretsizdir; bunu gizleyen metin yazma).
 */
export function formatTourSummary({ reason = "", total = 0, confirmed = 0, rejected = 0, skipped = 0 } = {}) {
  if (!total) return "Tur: işaretlenecek yapı yok";
  const decided = confirmed + rejected;
  const head = reason === "complete"
    ? `Tur tamamlandı: ${decided}/${total} yapı işaretlendi`
    : `Tur durduruldu: ${decided}/${total} yapı işaretlendi`;
  const parts = [head, `${confirmed} ✓`, `${rejected} ✗`];
  if (skipped) parts.push(`${skipped} atlandı`);
  const open = total - decided - skipped;
  if (open > 0) parts.push(`${open} işaretsiz`);
  return parts.join(" · ");
}

/**
 * Karar tuşları bir FORMA yazılırken yutulmaz (KOT girdisi, not kutusu…):
 * yoksa "12" yazmak yerine yapı reddedilir ve yanlış karar pakete yazılırdı.
 * Tur açık kalır — alandan çıkınca kaldığı yapıdan devam eder.
 */
export function isTextEntryTarget(target) {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = String(target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  try {
    return !!target.closest?.("input, textarea, select, [contenteditable='true'], [contenteditable='']");
  } catch {
    return false;
  }
}

function dataSetOf(card) {
  return card?.dataset || {};
}

/**
 * Tur denetleyicisi.
 *
 * @param {object} input
 * @param {() => Element|null} input.root — kart listesinin kabı (`#structure-list` · `#unified-objects`)
 * @param {string} [input.cardSelector=".structure-card[data-focus-id]"] — gezinilecek kart
 *   seçicisi. GÖRÜNTÜ yapı kartları varsayılandır; HİBRİT obje satırları
 *   (`.obj-row[data-focus-id]`) aynı turu kullanır — ikinci bir tur denetleyicisi
 *   yazma, kural burada kalır.
 * @param {(focusId: string, status: "confirmed"|"rejected") => void} [input.onVerdict]
 * @param {(focusId: string) => void} [input.onFocus] — 3B'de odakla
 * @param {(progress: object) => void} [input.onProgress]
 * @param {(summary: object) => void} [input.onEnd]
 */
export function createLabelTour({
  root,
  cardSelector = ".structure-card[data-focus-id]",
  onVerdict,
  onFocus,
  onProgress,
  onEnd,
} = {}) {
  const selector = String(cardSelector || ".structure-card[data-focus-id]");
  let active = false;
  let queue = [];
  let total = 0;
  let confirmed = 0;
  let rejected = 0;
  let skipped = 0;

  const hostEl = () => {
    try {
      return typeof root === "function" ? root() : root;
    } catch {
      return null;
    }
  };

  const cardList = () => {
    try {
      return hostEl()?.querySelectorAll?.(selector) || [];
    } catch {
      return [];
    }
  };

  const setHostActive = (on) => {
    try {
      const host = hostEl();
      if (!host?.classList) return;
      if (on) host.classList.add("sc-tour-active");
      else host.classList.remove("sc-tour-active");
    } catch {
      /* süsleme hatası turu durdurmaz */
    }
  };

  const findCard = (focusId) =>
    [...cardList()].find((card) => dataSetOf(card).focusId === focusId) || null;

  function progress() {
    const index = total ? total - queue.length + 1 : 0;
    return {
      active,
      total,
      remaining: queue.length,
      done: total - queue.length,
      index,
      confirmed,
      rejected,
      skipped,
      current: active ? queue[0] || null : null,
      text: active ? formatTourProgress({ index, total, confirmed, rejected, skipped }) : "",
    };
  }

  function emit() {
    onProgress?.(progress());
  }

  function clearHighlight() {
    for (const card of cardList()) {
      try {
        card.classList?.remove("sc-tour-current");
      } catch {
        /* süsleme hatası turu durdurmaz */
      }
    }
  }

  /** Geçerli kartı YALNIZ işaretle (kamera/odak çağrılmaz). */
  function markCurrent() {
    clearHighlight();
    const focusId = queue[0];
    if (!focusId) return false;
    const card = findCard(focusId);
    if (card) {
      try {
        card.classList?.add("sc-tour-current");
        card.scrollIntoView?.({ block: "nearest" });
      } catch {
        /* süsleme hatası turu durdurmaz */
      }
    }
    return true;
  }

  function focusCurrent() {
    const focusId = queue[0];
    if (!focusId) return false;
    markCurrent();
    try {
      onFocus?.(focusId);
    } catch {
      /* odak hatası karar akışını durdurmaz */
    }
    return true;
  }

  function finish(reason) {
    clearHighlight();
    setHostActive(false);
    active = false;
    queue = [];
    const summary = {
      active: false,
      reason,
      total,
      confirmed,
      rejected,
      skipped,
      text: "",
    };
    emit();
    onEnd?.(summary);
    return summary;
  }

  return {
    get active() {
      return active;
    },
    /** Turu başlatır; işaretlenecek yapı yoksa `false` döner (durum yazılmaz). */
    start() {
      queue = tourCandidates(cardList());
      total = queue.length;
      confirmed = 0;
      rejected = 0;
      skipped = 0;
      if (!queue.length) {
        active = false;
        emit();
        return false;
      }
      active = true;
      setHostActive(true);
      focusCurrent();
      emit();
      return true;
    },
    /** Kararı verir ve sıradaki yapıya geçer (kuyruk boşsa turu bitirir). */
    decide(status) {
      if (!active) return null;
      const focusId = queue.shift();
      if (!focusId) return finish("empty");
      if (status === "confirmed") confirmed += 1;
      else if (status === "rejected") rejected += 1;
      try {
        onVerdict?.(focusId, status);
      } catch {
        /* yazım hatası karar akışını durdurmaz — durum satırı çağıranda */
      }
      if (!queue.length) return finish("complete");
      focusCurrent();
      emit();
      return progress();
    },
    /** Atlama karar değildir: sayılır ama pakete yazılmaz. */
    skip() {
      if (!active) return null;
      const focusId = queue.shift();
      if (!focusId) return finish("empty");
      skipped += 1;
      if (!queue.length) return finish("complete");
      focusCurrent();
      emit();
      return progress();
    },
    /** `reason` yalnız metin içindir (`newImage` gibi); karar yazımını değiştirmez. */
    stop(reason = "stopped") {
      if (!active) return progress();
      return finish(reason);
    },
    progress,
    /**
     * Liste yeniden çizildiğinde geçerli kartı işaretle (yalnız süsleme):
     * karar sonrası liste yeniden basılır ve vurgu düğümle birlikte kaybolur;
     * kamerayı YENİDEN uçurmadan (`onFocus` yok) vurgu geri konur.
     */
    highlight() {
      return active ? markCurrent() : false;
    },
    /** Tuşu tüketir mi? `true` dönerse çağıran `preventDefault` etmeli. */
    handleKey(event) {
      if (!active) return false;
      if (isTextEntryTarget(event?.target)) return false;
      const key = String(event?.key ?? "");
      if (TOUR_KEYS.stop.includes(key)) {
        this.stop("stopped");
        return true;
      }
      if (TOUR_KEYS.confirm.includes(key)) {
        this.decide("confirmed");
        return true;
      }
      if (TOUR_KEYS.reject.includes(key)) {
        this.decide("rejected");
        return true;
      }
      if (TOUR_KEYS.skip.includes(key)) {
        this.skip();
        return true;
      }
      return false;
    },
  };
}
