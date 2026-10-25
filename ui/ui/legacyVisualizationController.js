import { toggleLegacyTomography } from "../viewer/legacyTomography.js";
import { toggleLegacySubsurfaceMap } from "../viewer/legacySubsurfaceMap.js";
import { toggleLegacyUnifiedObjectMap } from "../viewer/legacyUnifiedObjectMap.js";
import { removeLegacyUndergroundMap } from "../viewer/legacyUndergroundMap.js";
import { toggleLegacyGeothermalMap } from "../viewer/legacyGeothermalMap.js";
import { toggleLegacyDepthMap } from "../viewer/legacyDepthMap.js";
import { toggleLegacyInvertProxy } from "../viewer/legacyDikOverlay.js";
import { HEAT_PROXY_NOTE, INVERT_NOTE, INVERT_NOTE_SHORT } from "../viewer/scopeNotes.js";

/**
 * Buton başlıkları, yardım metinleri ve lejant notları tek kaynaktan doldurulur.
 * Aynı cümle index.html'de ve JS'de ayrı ayrı yazılmaz.
 */
function applyScopeNoteTitles(get) {
  get("btn-legacy-invert")?.setAttribute("title", `Kompakt dipol invert proxy ayak izi — ${INVERT_NOTE}`);
  get("btn-legacy-geothermal")?.setAttribute("title", `|σ| tabanlı jeotermal ısı proxy haritası — ${HEAT_PROXY_NOTE} (aç/kapa)`);
  const invertHint = get("legacy-invert-hint");
  if (invertHint) invertHint.textContent = INVERT_NOTE;
  const geoHint = get("legacy-geo-ai-hint");
  if (geoHint) geoHint.textContent = `|σ| proxy · ${HEAT_PROXY_NOTE} · tespitleri değiştirmez`;
}

export function bindLegacyVisualizationToggles({ get, state, sync, setStatus } = {}) {
  applyScopeNoteTitles(get);

  get("btn-legacy-tomography")?.addEventListener("click", () => {
    const enabled = toggleLegacyTomography(state.legacyDikResult);
    const button = get("btn-legacy-tomography");
    if (button) {
      button.textContent = enabled ? "▦ Tomografi: Açık" : "▦ Tomografi";
      button.classList.toggle("accent", enabled);
      button.setAttribute("aria-pressed", String(enabled));
    }
    sync.tomography();
  });

  get("btn-legacy-subsurface")?.addEventListener("click", () => {
    toggleLegacySubsurfaceMap(state.legacyDikResult);
    sync.subsurface();
  });

  const undergroundHandler = () => {
    // Eski dilim/raf katmanı ayrı kalır; birleşik obje düğmesi açılırken
    // yalnızca bu görünümün sahneyi kaplamasını önlemek için kapatılır.
    removeLegacyUndergroundMap();
    const enabled = toggleLegacyUnifiedObjectMap();
    sync.underground?.();
    setStatus(enabled
      ? "Birleşik obje haritası oluşturuldu · ilişkili bulgular tek hacimde birleştirildi"
      : "Birleşik obje haritası kapatıldı");
  };
  get("btn-legacy-underground-top")?.addEventListener("click", undergroundHandler);
  get("btn-legacy-underground")?.addEventListener("click", undergroundHandler);

  get("btn-legacy-geothermal")?.addEventListener("click", () => {
    toggleLegacyGeothermalMap(state.legacyDikResult);
    if (!state.legacyGeothermalMapVisible) state.legacyGeothermalAiText = null;
    sync.geothermal();
  });

  get("btn-legacy-depth")?.addEventListener("click", () => {
    toggleLegacyDepthMap(state.legacyDikResult);
    sync.depth();
  });

  get("btn-legacy-invert")?.addEventListener("click", () => {
    const on = toggleLegacyInvertProxy();
    sync.invert();
    setStatus(on ? `Invert proxy açık — ${INVERT_NOTE_SHORT}` : "Invert proxy kapalı");
  });
}
