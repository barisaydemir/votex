export const STAGE_PANE_STORAGE_KEY = "votex-stage-pane-state-v1";
export const STAGE_PANE_KEYS = Object.freeze(["ops", "intel", "dta"]);

export function normalizeStagePaneState(value) {
  const source = value && typeof value === "object" ? value : {};
  return Object.fromEntries(STAGE_PANE_KEYS.map((key) => [key, source[key] !== false]));
}

export function toggleStagePane(state, pane) {
  const current = normalizeStagePaneState(state);
  if (!STAGE_PANE_KEYS.includes(pane)) return current;
  return { ...current, [pane]: !current[pane] };
}

function readSavedPaneState() {
  try {
    return normalizeStagePaneState(JSON.parse(localStorage.getItem(STAGE_PANE_STORAGE_KEY) || "{}"));
  } catch {
    return normalizeStagePaneState(null);
  }
}

export function bindStagePaneControls({ onLayoutChange = () => {} } = {}) {
  const layout = document.querySelector(".layout");
  if (!layout || layout.dataset.stagePanesBound === "1") return;
  layout.dataset.stagePanesBound = "1";

  let panes = readSavedPaneState();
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

  for (const [key, button] of Object.entries(buttons)) {
    button?.addEventListener("click", () => {
      panes = toggleStagePane(panes, key);
      render();
      try { localStorage.setItem(STAGE_PANE_STORAGE_KEY, JSON.stringify(panes)); } catch { /* ephemeral preference */ }
      resizeAfterLayout();
    });
  }
  render();
  resizeAfterLayout();
  return () => resizeObserver?.disconnect();
}
