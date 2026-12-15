import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modulesForMode } from "../appMode.js";
import {
  resetStageClock,
  setStageClockRecording,
  stageClockRecording,
} from "../../ui/stageClock.js";

/**
 * SEKME MATRİSİ — GERÇEK RAY GEÇİŞİNDE HUD MODÜL DURUMU.
 *
 * İddia: HUD modül durumuna yazan her sekmeden çıkışta alt künye (Hedef /
 * Değerli olasılığı), kilit rozeti ve 3B çekim saati BOŞ kalır. Matris her
 * yazan sekmeyi (KAYIT ANALİZİ · CANLI 3D · 3D RADAR) her hedef sekmeye
 * bağlar; geçiş `modules/rail.js`in GERÇEK `setModule` yolundan koşar ve
 * `stageHud`/`stageClock` GERÇEK modüllerdir (taklit edilmez).
 *
 * Paneller taklit edilir (ağır native/3B grafiği): temizlik fonksiyonları
 * ÜRETİMDEKİ sıfırlama çağrılarını (`setStageFootTargets(null)`,
 * `setStageTargetLock(null)`, `resetStageClock()`) çağırır — yani ölçülen
 * şey rayın bağıdır. Panellerin KENDİ gövdeleri `scripts/moduleStateAudit`
 * kapısında (statik) ve `recordingFootTargets.test.js`te (gerçek panel) ölçülür.
 */

const mocks = vi.hoisted(() => ({
  bindLive: vi.fn(),
  bindRecording: vi.fn(),
  redrawRecording: vi.fn(() => true),
  openRadar: vi.fn(),
  closeRadar: vi.fn(),
  hideHud: vi.fn(),
  syncHud: vi.fn(),
  releaseHover: vi.fn(),
}));

vi.mock("../../ui/stageDepthFocus.js", () => ({
  hideStageDepthFocus: mocks.hideHud,
  showStageDepthFocus: vi.fn(),
}));
vi.mock("../../live/liveBodyPick.js", () => ({
  releaseLiveBodyPickHover: mocks.releaseHover,
}));
vi.mock("../../ui/voxelRadarController.js", () => ({
  openVoxelRadarPanel: mocks.openRadar,
  closeVoxelRadarPanel: mocks.closeRadar,
}));
// CANLI 3D / 3D RADAR aynı paneli paylaşır: temizlikte panelin KENDİ sıfırlama
// çağrıları koşar (alt künye + kilit rozeti).
vi.mock("../../live/livePanel.js", async () => {
  const hud = await import("../../ui/stageHud.js");
  return {
    bindLivePanel: mocks.bindLive,
    stopLivePanelSurfaces: () => {
      hud.setStageFootTargets(null);
      hud.setStageTargetLock(null);
    },
  };
});
// KAYIT ANALİZİ: `stopRecordingPanel` ile AYNI sözleşme (alt künye + saat).
vi.mock("../../recording/recordingPanel.js", async () => {
  const hud = await import("../../ui/stageHud.js");
  const clock = await import("../../ui/stageClock.js");
  return {
    bindRecordingPanel: mocks.bindRecording,
    redrawRecordingScene: mocks.redrawRecording,
    stopRecordingPanel: () => {
      hud.setStageFootTargets(null);
      clock.resetStageClock();
    },
  };
});
vi.mock("../../recording/recordingScene.js", () => ({
  clearRecordingStructures: () => true,
}));
vi.mock("../../live/liveScene.js", () => ({
  clearLiveScene: () => true,
}));
vi.mock("../../hybrid/unifiedAnalysis.js", () => ({
  clearUnifiedScene: () => false,
}));
vi.mock("../../hybrid/unifiedPanel.js", () => ({
  bindUnifiedPanel: vi.fn(),
  invalidateAnalysisDisplay: vi.fn(),
}));
vi.mock("../../ui/csvPanel.js", () => ({
  bindCsvPanel: vi.fn(),
}));
vi.mock("../../ui/heartbeat.js", () => ({
  heartbeatSet: vi.fn(),
  heartbeatBusy: vi.fn(),
}));
vi.mock("../uiMemory.js", () => ({
  rememberModule: vi.fn(),
  readUiMemory: () => ({}),
  resolveStartModule: (_value, { fallback }) => fallback,
}));
vi.mock("../analytics.js", () => ({
  ANALYTICS_EVENTS: { tabOpened: "tab_opened" },
  trackEvent: vi.fn(),
}));
vi.mock("../intelPanels.js", () => ({
  applyIntelGroups: vi.fn(),
}));

/* ------------------------------------------------------------------ DOM ---- */

const els = {};

function makeEl(id) {
  return {
    id,
    textContent: "",
    title: "",
    hidden: false,
    className: "",
    style: {},
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {},
    removeAttribute() {},
    hasAttribute: () => false,
    appendChild() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
  };
}

/** HUD/çekim saatinin gerçek modülleri bu yuvalara yazar. */
function installDocumentStub() {
  for (const id of [
    "stage-hud",
    "stage-foot-targets",
    "stage-foot-precious",
    "stage-target-lock",
    "stage-target-lock-text",
    "stage-clock",
    "stage-clock-time",
    "stage-clock-note",
  ]) {
    els[id] = makeEl(id);
  }
  globalThis.document = {
    body: {
      dataset: {},
      classList: { add: vi.fn(), remove: vi.fn(), toggle: vi.fn(), contains: () => false },
    },
    documentElement: { dataset: {} },
    querySelectorAll: () => [],
    getElementById: (id) => els[id] || null,
    createElement: (tag) => makeEl(tag),
    addEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
}

installDocumentStub();
const rail = await import("../../modules/rail.js");
const hud = await import("../../ui/stageHud.js");

const MODULES = modulesForMode("elic");
const WRITERS = ["recording", "live", "radar"];
const FILE = "cihaz-ble-20261207-090522-464.bin";

const EMPTY_CLOCK = {
  fileName: "",
  startMs: null,
  stopMs: null,
  endSource: null,
  progressSource: null,
  progress: 0,
};

/** Panelin sekmede yaptığı yazımı taklit et (gerçek stageHud/stageClock). */
function seedSurfaces(module) {
  if (module === "recording") {
    hud.setStageFootTargets({
      targets: "1 tünel · 0 metal · 0 oda · 0 mezar",
      precious: { text: "belirsiz", why: "test" },
    });
    setStageClockRecording({
      fileName: FILE,
      startMs: Date.UTC(2026, 11, 7, 9, 5, 22),
      stopMs: Date.UTC(2026, 11, 7, 9, 6, 22),
      progressSource: "distance",
    });
    return;
  }
  // CANLI 3D ve 3D RADAR aynı panel hattı: alt künye + kilit rozeti.
  hud.setStageFootTargets({
    targets: "0 tünel · 2 metal · 0 oda · 0 mezar",
    precious: { text: "yüksek", detail: "#2 metal" },
  });
  hud.setStageTargetLock({ visible: true, deg: 45, locked: true, text: "kilitli · hedef önde sağda" });
}

function expectSeeded(module) {
  expect(els["stage-foot-targets"].textContent).not.toBe("—");
  expect(els["stage-foot-precious"].textContent).not.toBe("—");
  if (module === "recording") {
    expect(stageClockRecording()).not.toEqual(EMPTY_CLOCK);
    expect(els["stage-clock-time"].textContent).not.toBe("--:--:--");
  } else {
    expect(els["stage-target-lock-text"].textContent).toBe("kilitli · hedef önde sağda");
  }
}

function expectEmptySurfaces() {
  expect(els["stage-foot-targets"].textContent).toBe("—");
  expect(els["stage-foot-precious"].textContent).toBe("—");
  expect(els["stage-target-lock-text"].textContent).toBe("");
  expect(stageClockRecording()).toEqual(EMPTY_CLOCK);
  expect(els["stage-clock-time"].textContent).toBe("--:--:--");
  expect(els["stage-clock-note"].textContent).toBe("kayıt yok");
}

beforeEach(async () => {
  installDocumentStub();
  vi.clearAllMocks();
  // Matris her koşuda aynı yerden başlar: durum sızıntısı önceki satırdan gelmez.
  hud.setStageFootTargets(null);
  hud.setStageTargetLock(null);
  resetStageClock();
  await rail.setModule("image");
});

afterEach(() => {
  delete globalThis.document;
});

describe("rail — sekme matrisi: çıkışta HUD modül durumu boş", () => {
  it("yazan her sekme her hedefe geçişte alt künyeyi, kilidi ve saati boşaltır", async () => {
    const transitions = [];
    for (const writer of WRITERS) {
      for (const target of MODULES.filter((name) => name !== writer)) {
        await rail.setModule(writer);
        seedSurfaces(writer);
        expectSeeded(writer);

        await rail.setModule(target);
        transitions.push(`${writer}→${target}`);
        try {
          expectEmptySurfaces();
        } catch (err) {
          throw new Error(`geçiş ${writer}→${target}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
    // Matris gerçekten koştu mu? (yazan 3 sekme × kalan sekmeler)
    expect(transitions.length).toBe(WRITERS.length * (MODULES.length - 1));
  });

  it("matris iki yönlü çalışır: hedef sekmeden yazana dönüş de temiz başlar", async () => {
    for (const target of MODULES.filter((name) => name !== "recording" && name !== "live")) {
      await rail.setModule("recording");
      seedSurfaces("recording");
      await rail.setModule(target);
      expectEmptySurfaces();

      // Dönüş: önceki oturumun künyesi/saati YENİ yazımdan önce boştur.
      await rail.setModule("live");
      expectEmptySurfaces();
      seedSurfaces("live");
      expectSeeded("live");
      await rail.setModule(target);
      expectEmptySurfaces();
    }
  });
});
