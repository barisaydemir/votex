/**
 * treeAnimate.js — Sol menü tree section animasyonlu açılış/kapanış.
 *
 * YALNIZCA sol paneldeki (.panel-ops) tree-section'lara animasyon ekler.
 * Sağ panel (.panel-intel) bölümlerine animasyon UYGULANMAZ; orada yalnız
 * basit toggle + oturumlar arası açık/kapalı belleği vardır (ui/app/uiMemory.js).
 *
 * USAGE:
 *   import { initTreeAnimations } from "./treeAnimate.js";
 *   initTreeAnimations();
 */

import {
  panelFoldKey,
  readUiMemory,
  rememberedFoldOpen,
  rememberIntelFold,
} from "../app/uiMemory.js";

const DURATION = 280; // ms
const EASING = "cubic-bezier(0.4, 0, 0.2, 1)";

let _initialized = false;

export function initTreeAnimations() {
  if (_initialized) return;
  _initialized = true;

  const opsPanel = document.querySelector(".panel-ops");
  if (!opsPanel) return;

  // Sol paneldeki tüm açılır menüler varsayılan olarak kapalı başlasın:
  // tree-section'lara ek olarak DTA/CSV/Sistem ve iç içe GPS-hizalama
  // bölümleri de ilk açılışta açık kalmamalı.
  for (const detail of opsPanel.querySelectorAll("details")) {
    detail.removeAttribute("open");
  }

  const sections = opsPanel.querySelectorAll(".tree-section");

  for (const section of sections) {
    // Başlangıç: açıksa kapat
    if (section.hasAttribute("open")) {
      section.removeAttribute("open");
    }

    // Tree-body'yi gizle
    const body = section.querySelector(":scope > .tree-body");
    if (body) {
      body.style.maxHeight = "0";
      body.style.overflow = "hidden";
      body.style.opacity = "0";
    }

    // Tıklama yakala
    const summary = section.querySelector(":scope > summary");
    if (summary) {
      summary.addEventListener("click", (e) => {
        e.preventDefault();
        if (section.dataset.animating === "1") return;

        if (section.hasAttribute("open")) {
          closeSection(section);
        } else {
          openSection(section);
        }
      });
    }
  }

  initRightPanelTrees();
}

/**
 * Animasyonlu açılış:
 * 1. Transition OFF → open aç → scrollHeight ölç
 * 2. Transition ON → maxHeight: hedef → opacity: 1
 * 3. Bitince transition OFF → maxHeight:serbest (auto)
 */
function openSection(section) {
  const body = section.querySelector(":scope > .tree-body");
  if (!body) { section.setAttribute("open", ""); return; }

  section.dataset.animating = "1";

  // 1. Hazırlık: transition OFF, gizli durumda.open aç
  body.style.transition = "none";
  body.style.maxHeight = "0px";
  body.style.overflow = "hidden";
  body.style.opacity = "0";
  section.setAttribute("open", "");

  // Force reflow — DOM'un güncel boyutunu ölç
  void body.offsetHeight;
  const targetH = body.scrollHeight;

  // 2. Animasyon: transition ON, hedefe geç
  body.style.transition = `max-height ${DURATION}ms ${EASING}, opacity ${DURATION}ms ease`;
  body.style.maxHeight = `${targetH}px`;
  body.style.opacity = "1";

  // 3. Tamamlandı: transition OFF, maxHeight serbest
  const cleanup = () => {
    body.removeEventListener("transitionend", onEnd);
    body.style.transition = "";
    body.style.maxHeight = "";
    body.style.overflow = "";
    delete section.dataset.animating;
  };

  function onEnd(ev) {
    if (ev.propertyName === "max-height") cleanup();
  }
  body.addEventListener("transitionend", onEnd);
  setTimeout(cleanup, DURATION + 100);
}

/**
 * Animasyonlu kapanış:
 * 1. Transition OFF → scrollHeight'ı sabitle
 * 2. Transition ON → maxHeight:0 → opacity:0
 * 3. Tamamlandı → open kaldır
 */
function closeSection(section) {
  const body = section.querySelector(":scope > .tree-body");
  if (!body) { section.removeAttribute("open"); return; }

  section.dataset.animating = "1";

  // 1. Mevcut yüksekliği sabitle, transition OFF
  body.style.transition = "none";
  const currentH = body.scrollHeight;
  body.style.maxHeight = `${currentH}px`;
  body.style.overflow = "hidden";

  // Force reflow
  void body.offsetHeight;

  // 2. Animasyon: transition ON,0'a küçült
  body.style.transition = `max-height ${DURATION}ms ${EASING}, opacity ${DURATION}ms ease`;
  body.style.maxHeight = "0px";
  body.style.opacity = "0";

  // 3. Tamamlandı → open kaldır
  const cleanup = () => {
    body.removeEventListener("transitionend", onEnd);
    section.removeAttribute("open");
    body.style.transition = "";
    body.style.maxHeight = "";
    body.style.overflow = "";
    body.style.opacity = "";
    delete section.dataset.animating;
  };

  function onEnd(ev) {
    if (ev.propertyName === "max-height") cleanup();
  }
  body.addEventListener("transitionend", onEnd);
  setTimeout(cleanup, DURATION + 100);
}

/**
 * Sağ panel bölümlerine KAYITLI açık/kapalı durumu uygula (yeniden kullanılır:
 * açılışta `initRightPanelTrees`, sıfırlama düğmesinde `uiMemoryControl`).
 *
 * Kayıt yoksa bölüm kapalı kalır (bugünkü varsayılan) — bu yüzden sıfırlama
 * sonrası boş bellek doğrudan "hepsi kapalı" demektir; ikinci bir kural yok.
 */
export function applyRightPanelFoldMemory(
  memory = readUiMemory(),
  root = globalThis.document
) {
  const rightPanel = root?.querySelector?.(".panel-intel");
  if (!rightPanel) return 0;
  let applied = 0;
  for (const section of rightPanel.querySelectorAll(".tree-section")) {
    const key = panelFoldKey(section);
    const remembered = key ? rememberedFoldOpen(memory, key) : null;
    if (remembered === true) section.setAttribute("open", "");
    else section.removeAttribute("open");
    applied += 1;
  }
  return applied;
}

/**
 * Sağ panel tree-section'ları: basit toggle (animasyonsuz) + OTURUMLAR ARASI
 * BELLEK.
 *
 * Kullanıcının açtığı bölüm sonraki açılışta açık başlar (kayıt TEK kaynaktan:
 * `ui/app/uiMemory.js`, anahtar markuptaki `data-panel-fold`). Kayıt yoksa
 * bugünkü davranış korunur: bölüm kapalı başlar.
 */
function initRightPanelTrees() {
  const rightPanel = document.querySelector(".panel-intel");
  if (!rightPanel) return;

  const memory = readUiMemory();
  applyRightPanelFoldMemory(memory);
  const sections = rightPanel.querySelectorAll(".tree-section");
  for (const section of sections) {
    const key = panelFoldKey(section);
    const summary = section.querySelector(":scope > summary");
    if (summary) {
      summary.addEventListener("click", (e) => {
        e.preventDefault();
        const wasOpen = section.hasAttribute("open");
        if (wasOpen) {
          section.removeAttribute("open");
        } else {
          section.setAttribute("open", "");
        }
        if (key) rememberIntelFold(key, !wasOpen);
      });
    }
  }
}
