/**
 * ARAYÜZ DENETİMİ (tarayıcı içi, üretim DOM'u üzerinde)
 *
 * Ölçtüğü kusurlar — hepsi `getBoundingClientRect`/`scrollWidth`/`getComputedStyle`:
 *  - sayfa yatay taşması (doc scrollWidth > innerWidth)
 *  - KIRPILAN içerik: overflow hidden/auto iken scrollWidth/Height > client
 *  - EKRAN DIŞI: kutu görünüm alanının dışına çıkıyor
 *  - HARF ORTASI KIRILMA: en uzun sözcüğün ölçülen genişliği içerik kutusundan
 *    büyük ve metin `nowrap` değil → tarayıcı sözcüğü bölmek zorunda
 *  - MİNİK PUNTO: görünür metin < 9 px
 *  - ÜST ÜSTE BİNME: iki ayrı metin kutusunun alanı %40'tan fazla kesişiyor
 *    (ata–torun çiftleri hariç, `position: fixed` kaplamalar hariç)
 *
 * Saf okuma: DOM'a yazmaz, sınıf/stil değiştirmez. Aynı pencere içinde
 * düzeltme öncesi/sonrası sayıları karşılaştırmak için yeniden çağrılır.
 */

const TEXT_TAGS = new Set([
  "SPAN", "STRONG", "EM", "B", "I", "SMALL", "LABEL", "P", "H1", "H2", "H3", "H4",
  "TD", "TH", "LI", "BUTTON", "A", "OPTION", "SUMMARY", "DIV", "FIGCAPTION", "LEGEND",
]);

function isVisible(el) {
  const rect = el.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return false;
  const cs = getComputedStyle(el);
  if (cs.visibility === "hidden" || cs.display === "none" || cs.opacity === "0") return false;
  if (rect.bottom < -2000 || rect.top > innerHeight + 4000) return false;
  return true;
}

function ownText(el) {
  let text = "";
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent;
  }
  return text.replace(/\s+/g, " ").trim();
}

/** Kırpan bir ata var mı? Varsa "ekran dışı" gerçek kusur değildir (pusula şeridi
 * gibi bilinçli taşan içerik kırpılır ve görünmez). */
function hasClippingAncestor(el) {
  let node = el.parentElement;
  while (node && node !== document.body) {
    const cs = getComputedStyle(node);
    if (cs.overflow !== "visible" || cs.overflowX !== "visible" || cs.overflowY !== "visible") return true;
    node = node.parentElement;
  }
  return false;
}

function selectorOf(el) {
  if (el.id) return `#${el.id}`;
  const cls = [...el.classList].slice(0, 2).map((c) => `.${c}`).join("");
  return `${el.tagName.toLowerCase()}${cls}`;
}

function describe(el) {
  return { sel: selectorOf(el), text: ownText(el).slice(0, 40) };
}

let _measureCtx = null;
function wordWidth(text, font) {
  if (!_measureCtx) _measureCtx = document.createElement("canvas").getContext("2d");
  _measureCtx.font = font;
  return _measureCtx.measureText(text).width;
}

/** Görünür arayüzü ölç; kusur listeleri + sayılar döndürür. */
export function auditUi({ maxSamples = 8 } = {}) {
  const inner = { width: innerWidth, height: innerHeight };
  const issues = {
    docOverflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    pageOverflowY: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    clipped: [],
    offscreen: [],
    midWordBreak: [],
    tinyText: [],
    tinyButtons: [],
    overlap: [],
    squeezed: [],
  };
  const textEls = [];

  for (const el of document.querySelectorAll("body *")) {
    const tag = el.tagName;
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "CANVAS" || tag === "SVG") continue;
    if (!isVisible(el)) continue;
    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);

    // EKRAN DIŞI / SAYFA TAŞMASI
    if ((rect.right > inner.width + 1 || rect.left < -1) && !hasClippingAncestor(el)) {
      if (issues.offscreen.length < maxSamples) {
        issues.offscreen.push({ ...describe(el), right: Math.round(rect.right), left: Math.round(rect.left) });
      }
    }

    const text = ownText(el);
    if (!text) continue;
    textEls.push({ el, rect, cs, text });

    // KIRPILAN İÇERİK (metin taşıyor ama gizlenmiş)
    const hides = cs.overflowX !== "visible" || cs.overflowY !== "visible" || cs.overflow !== "visible";
    if (hides && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
      // `text-overflow: ellipsis` bilinçli kesimdir (tam metin `title`ta):
      // kusur sayılmaz, ayrı raporlanır.
      const ellipsis = cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1;
      if (!ellipsis && issues.clipped.length < maxSamples) {
        issues.clipped.push({
          ...describe(el),
          scroll: `${el.scrollWidth}x${el.scrollHeight}`,
          client: `${el.clientWidth}x${el.clientHeight}`,
        });
      }
    }

    // SIKIŞMIŞ METİN: kutu 12 px'ten dar VE içerik kesiliyor (gösterge
    // çiplerinde `ind-value` 3 px'e çöküp "dosya" görünmüyordu). Kutu tam
    // sığıyorsa (`scroll === client`) kusur değil — "KB" 11 px'te okunur.
    if (el.clientWidth > 0 && el.clientWidth < 12 && el.scrollWidth > el.clientWidth + 1
      && text.length > 1 && issues.squeezed.length < maxSamples) {
      issues.squeezed.push({ ...describe(el), client: el.clientWidth, scroll: el.scrollWidth });
    }

    // MİNİK PUNTO
    const fontSize = parseFloat(cs.fontSize);
    if (fontSize < 9 && issues.tinyText.length < maxSamples) {
      issues.tinyText.push({ ...describe(el), fontSize: Math.round(fontSize * 10) / 10 });
    }

    // HARF ORTASI KIRILMA: içerik kutusundan uzun sözcük varsa tarayıcı böler.
    const nowrap = cs.whiteSpace === "nowrap" || cs.whiteSpace === "pre";
    const breaksAnywhere = /anywhere|break-word|break-all/.test(`${cs.overflowWrap} ${cs.wordBreak}`);
    if (!nowrap && breaksAnywhere && TEXT_TAGS.has(tag)) {
      const style = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const available = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      let longest = "";
      for (const word of text.split(/[\s·]+/)) {
        if (word.length > longest.length) longest = word;
      }
      if (longest.length > 2 && available > 0) {
        const need = wordWidth(longest, style);
        if (need > available + 1 && issues.midWordBreak.length < maxSamples * 2) {
          issues.midWordBreak.push({
            ...describe(el),
            word: longest,
            need: Math.round(need),
            have: Math.round(available),
          });
        }
      }
    }
  }

  // MİNİK DÜĞMELER (dokunma/okuma alanı)
  for (const btn of document.querySelectorAll("button")) {
    if (!isVisible(btn)) continue;
    const rect = btn.getBoundingClientRect();
    // 3 px'lik geçiş çentikleri gerçek kusurdu (düzeltildi → 14×32). Eşik:
    // 16 px altı herhangi bir kenar (imleçle tutulamayan kutu). Tablo satır
    // düğmeleri 17×17 — 340 px panelde 8 sütunun sınırı, kusur değil.
    if ((rect.height < 16 || rect.width < 16) && issues.tinyButtons.length < maxSamples) {
      issues.tinyButtons.push({ ...describe(btn), w: Math.round(rect.width), h: Math.round(rect.height) });
    }
  }

  // ÜST ÜSTE BİNME (aynı ebeveynin metin kutuları)
  const grouped = new Map();
  for (const item of textEls) {
    const parent = item.el.parentElement;
    if (!parent) continue;
    if (!grouped.has(parent)) grouped.set(parent, []);
    grouped.get(parent).push(item);
  }
  for (const [, items] of grouped) {
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i];
        const b = items[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const cs = getComputedStyle(a.el);
        if (cs.position === "fixed" || cs.position === "absolute") continue;
        const left = Math.max(a.rect.left, b.rect.left);
        const right = Math.min(a.rect.right, b.rect.right);
        const top = Math.max(a.rect.top, b.rect.top);
        const bottom = Math.min(a.rect.bottom, b.rect.bottom);
        if (right - left <= 1 || bottom - top <= 1) continue;
        const overlapArea = (right - left) * (bottom - top);
        const smaller = Math.min(a.rect.width * a.rect.height, b.rect.width * b.rect.height);
        if (smaller > 0 && overlapArea / smaller > 0.4 && issues.overlap.length < maxSamples) {
          issues.overlap.push({ a: describe(a.el), b: describe(b.el), ratio: Math.round((overlapArea / smaller) * 100) });
        }
      }
    }
  }

  return {
    viewport: inner,
    counts: {
      docOverflowX: issues.docOverflowX,
      clipped: issues.clipped.length,
      offscreen: issues.offscreen.length,
      midWordBreak: issues.midWordBreak.length,
      tinyText: issues.tinyText.length,
      tinyButtons: issues.tinyButtons.length,
      overlap: issues.overlap.length,
      squeezed: issues.squeezed.length,
    },
    issues,
  };
}

/** Panel görünürlüğüne göre kısa metin özeti (konsol/rapor için). */
export function auditSummary(result) {
  const c = result.counts;
  return `${result.viewport.width}px · taşma ${c.docOverflowX} · kırpık ${c.clipped} · ekran dışı ${c.offscreen}`
    + ` · harf kırılması ${c.midWordBreak} · minik punto ${c.tinyText}`
    + ` · minik düğme ${c.tinyButtons} · üst üste ${c.overlap} · sıkışmış ${c.squeezed}`;
}
