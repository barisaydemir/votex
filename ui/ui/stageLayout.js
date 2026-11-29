import { MODULE_NAMES } from "../app/appMode.js";

export const STAGE_PANE_STORAGE_KEY = "votex-stage-pane-state-v1";
export const STAGE_PANE_KEYS = Object.freeze(["ops", "intel", "dta"]);

export function normalizeStagePaneState(value) {
  const source = value && typeof value === "object" ? value : {};
  return Object.fromEntries(STAGE_PANE_KEYS.map((key) => [key, source[key] !== false]));
}

// Sekme başına ayrı düzen: { [sekme]: { ops, intel, dta } }. Aynı depolama
// anahtarı kullanılır; her sekmenin sahnesi kendi düzenini korur.
export function normalizeStagePaneStore(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return Object.fromEntries(
    Object.entries(source)
      .filter(([, pane]) => pane && typeof pane === "object")
      .map(([tab, pane]) => [tab, normalizeStagePaneState(pane)]),
  );
}

export function toggleStagePane(state, pane) {
  const current = normalizeStagePaneState(state);
  if (!STAGE_PANE_KEYS.includes(pane)) return current;
  return { ...current, [pane]: !current[pane] };
}

// Artık var olmayan sekmelerin kayıtlarını at (depolama anahtarı küçük kalsın).
// `keep` ek olarak korunacak sekme adıdır (ör. "default" geri dönüşü).
export function pruneStagePaneStore(store, keep = null) {
  const valid = new Set(MODULE_NAMES);
  return Object.fromEntries(
    Object.entries(store).filter(([tab]) => valid.has(tab) || tab === keep),
  );
}

function readSavedPaneStore(keep) {
  try {
    return pruneStagePaneStore(
      normalizeStagePaneStore(JSON.parse(localStorage.getItem(STAGE_PANE_STORAGE_KEY) || "{}")),
      keep,
    );
  } catch {
    return {};
  }
}

let activeBinding = null;

export function bindStagePaneControls({ onLayoutChange = () => {}, getTab = () => "default" } = {}) {
  const layout = document.querySelector(".layout");
  if (!layout || layout.dataset.stagePanesBound === "1") return;
  layout.dataset.stagePanesBound = "1";

  const currentTab = () => String(getTab() || "default");
  let store = readSavedPaneStore(currentTab());
  const panesFor = (tab) => normalizeStagePaneState(store[tab]);
  let panes = panesFor(currentTab());
  const buttons = {
    ops: document.getElementById("stage-toggle-ops"),
    intel: document.getElementById("stage-toggle-intel"),
    dta: document.getElementById("stage-toggle-dta"),
  };

  const render = () => {
    layout.classList.toggle("stage-ops-collapsed", !panes.ops);
    layout.classList.toggle("stage-intel-collapsed", !panes.intel);
    layout.classList.toggle("stage-dta-collapsed", !panes.dta);
    for (const [key, button] of Object.entries(buttons)) {
      if (!button) continue;
      const label = key === "ops" ? "Sol panel" : key === "intel" ? "Sağ panel" : "DTA paneli";
      button.setAttribute("aria-expanded", panes[key] ? "true" : "false");
      button.removeAttribute("aria-pressed");
      button.setAttribute("aria-label", `${label} ${panes[key] ? "kapat" : "aç"}`);
      button.textContent = `${key === "ops" ? "SOL" : key === "intel" ? "SAĞ" : "DTA"} ${panes[key] ? "−" : "+"}`;
      button.title = `${label} ${panes[key] ? "kapat" : "aç"}`;
    }
  };

  const viewer = document.getElementById("viewer");
  const ResizeObserverCtor = globalThis.ResizeObserver;
  let resizeObserver = null;
  if (viewer && typeof ResizeObserverCtor === "function") {
    resizeObserver = new ResizeObserverCtor(() => onLayoutChange());
    resizeObserver.observe(viewer);
  }

  const resizeAfterLayout = () => {
    requestAnimationFrame(() => requestAnimationFrame(onLayoutChange));
  };

  activeBinding = {
    syncTab() {
      panes = panesFor(currentTab());
      render();
      resizeAfterLayout();
    },
  };

  for (const [key, button] of Object.entries(buttons)) {
    button?.addEventListener("click", () => {
      panes = toggleStagePane(panes, key);
      const tab = currentTab();
      store = pruneStagePaneStore({ ...store, [tab]: panes }, tab);
      render();
      try { localStorage.setItem(STAGE_PANE_STORAGE_KEY, JSON.stringify(store)); } catch { /* ephemeral preference */ }
      resizeAfterLayout();
    });
  }
  render();
  resizeAfterLayout();
  return () => {
    activeBinding = null;
    resizeObserver?.disconnect();
  };
}

// Sekme değişince o sekmenin kayıtlı düzenini uygular (bağlı değilse no-op).
export function syncStagePaneTab() {
  activeBinding?.syncTab();
}
