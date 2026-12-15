import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  openRadar: vi.fn(),
  closeRadar: vi.fn(),
  bindLive: vi.fn(),
  hideHud: vi.fn(),
  syncHud: vi.fn(),
  releaseHover: vi.fn(),
  stopRecording: vi.fn(),
  redrawRecording: vi.fn(),
  stopLiveSurfaces: vi.fn(),
  bindDeck: vi.fn(),
  clearRecordingScene: vi.fn(() => true),
}));

vi.mock("../../ui/stageDepthFocus.js", () => ({
  hideStageDepthFocus: mocks.hideHud,
  showStageDepthFocus: vi.fn(),
}));
vi.mock("../../ui/stageHud.js", () => ({
  syncStageHudFromSurface: mocks.syncHud,
}));
vi.mock("../../live/liveBodyPick.js", () => ({
  releaseLiveBodyPickHover: mocks.releaseHover,
}));

vi.mock("../../ui/voxelRadarController.js", () => ({
  openVoxelRadarPanel: mocks.openRadar,
  closeVoxelRadarPanel: mocks.closeRadar,
}));
vi.mock("../../live/livePanel.js", () => ({
  bindLivePanel: mocks.bindLive,
  // Sekmeden çıkış CANLI 3D panelinin HUD yüzey temizliğini çağırır.
  stopLivePanelSurfaces: mocks.stopLiveSurfaces,
}));
// KAYIT ANALİZİ paneli ağırdır (native köprü/3B): rail'ın hangi kapanış
// fonksiyonunu çağırdığı ölçülür; panelin kendi davranışı
// `recordingFootTargets.test.js`te GERÇEK modülle koşar.
vi.mock("../../recording/recordingPanel.js", () => ({
  bindRecordingPanel: vi.fn(),
  redrawRecordingScene: mocks.redrawRecording,
  stopRecordingPanel: mocks.stopRecording,
}));
vi.mock("../../recording/recordingScene.js", () => ({
  clearRecordingStructures: mocks.clearRecordingScene,
}));
// KAYIT DESTESİ kendi bağını kurar: rail YALNIZ bu tek yolu çağırmalı.
vi.mock("../../recording/recordingDeck.js", () => ({
  bindRecordingDeck: mocks.bindDeck,
}));
vi.mock("../ui/heartbeat.js", () => ({
  heartbeatSet: vi.fn(),
  heartbeatBusy: vi.fn(),
}));
vi.mock("../app/uiMemory.js", () => ({
  rememberModule: vi.fn(),
  readUiMemory: () => ({}),
  resolveStartModule: (_value, { fallback }) => fallback,
}));
vi.mock("../app/analytics.js", () => ({
  ANALYTICS_EVENTS: { tabOpened: "tab_opened" },
  trackEvent: vi.fn(),
}));
vi.mock("../app/intelPanels.js", () => ({
  applyIntelGroups: vi.fn(),
}));

// Rail/state COLLECT'te çözülür: test gövdelerinde `await import` kalmaz
// (yük altında 5 s'lik test sınırına vuruyordu — rapor §18). Modüller import
// anında DOM'a bakabildiği için taklit ÖNCE kurulur; her test `beforeEach`te
// kendi taze taklidini kurar.
installDocumentStub();
const { state } = await import("../../app/state.js");
const rail = await import("../../modules/rail.js");

function installDocumentStub() {
  globalThis.document = {
    body: {
      dataset: {},
      classList: {
        add: vi.fn(),
        remove: vi.fn(),
        toggle: vi.fn(),
        contains: () => false,
      },
    },
    documentElement: { dataset: {} },
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
}

beforeEach(() => {
  installDocumentStub();
  vi.clearAllMocks();
});

afterEach(() => {
  delete globalThis.document;
});

describe("rail — sekme geçişinde HUD tek kapanış yolundan kapatılır", () => {
  it("her sekme değişimi HUD'u kapatır, aynı sekme kapatmaz", async () => {
    await rail.setModule("image");
    mocks.hideHud.mockClear();

    await rail.setModule("live");
    await rail.setModule("radar");
    await rail.setModule("image");
    await rail.setModule("sys");
    expect(mocks.hideHud).toHaveBeenCalledTimes(4);
    // Aynı sekmeye yeniden basmak HUD'u kapatmaz (yeniden çizim kendi kararı).
    await rail.setModule("sys");
    expect(mocks.hideHud).toHaveBeenCalledTimes(4);
  });

  it("her sekme değişimi hover'ı bırakır (çip eski gövdede kalmaz)", async () => {
    await rail.setModule("image");
    mocks.releaseHover.mockClear();

    await rail.setModule("live");
    await rail.setModule("image");
    expect(mocks.releaseHover).toHaveBeenCalledTimes(2);
    // Aynı sekmeye yeniden basmak hover'ı bırakmaz (yeniden çizim kendi kararı).
    await rail.setModule("image");
    expect(mocks.releaseHover).toHaveBeenCalledTimes(2);
  });

  it("GÖRÜNTÜ'ye dönüş HUD'u son uygulanan yüzeyden geri kurar", async () => {
    await rail.setModule("sys");
    mocks.syncHud.mockClear();
    const surface = { mapWidthM: 10, mapDepthM: 10 };
    state.surfaceState = surface;
    try {
      await rail.setModule("image");
      expect(mocks.syncHud).toHaveBeenCalledWith(surface);
    } finally {
      state.surfaceState = null;
    }
  });

  it("yüzey yokken GÖRÜNTÜ'ye dönüş HUD'u uydurmaz", async () => {
    await rail.setModule("sys");
    mocks.syncHud.mockClear();
    state.surfaceState = null;
    await rail.setModule("image");
    expect(mocks.syncHud).not.toHaveBeenCalled();
  });
});

describe("rail — CANLI 3D / 3D RADAR HUD yüzeyleri", () => {
  it("iki sekmenin çıkışı da panelin HUD temizliğini çağırır", async () => {
    await rail.setModule("image");
    mocks.stopLiveSurfaces.mockClear();

    await rail.setModule("live");
    await rail.setModule("image");
    expect(mocks.stopLiveSurfaces).toHaveBeenCalledTimes(1);

    await rail.setModule("radar");
    await rail.setModule("image");
    expect(mocks.stopLiveSurfaces).toHaveBeenCalledTimes(2);
  });

  it("3D RADAR sekmesi CANLI 3D panelini BAĞLAR — 'Analiz et' köprüsünün önkoşulu", async () => {
    // Köprü `live.analyzeLiveScreenFromRadar()` ekrandaki hücreleri okur
    // (`panel.scene.cells`); hücreler canlı turun çizimiyle doğar. Panel
    // bağlanmazsa tur hiç koşmaz ve radar "Analiz için ölçüm yok" der — ölçüm
    // akarken bile. Bu yüzden radar girişi paneli kendisi bağlar (idempotent).
    await rail.setModule("image");
    mocks.bindLive.mockClear();

    await rail.setModule("radar");
    expect(mocks.bindLive).toHaveBeenCalledTimes(1);
  });
});

describe("rail — kayıt destesi tek bağlama yolu", () => {
  it("üç ölçüm sekmesi de desteyi aynı fonksiyonla bağlar; diğer sekmeler bağlamaz", async () => {
    await rail.setModule("image");
    mocks.bindDeck.mockClear();

    await rail.setModule("live");
    await rail.setModule("radar");
    await rail.setModule("recording");
    expect(mocks.bindDeck).toHaveBeenCalledTimes(3);

    // Destenin görünmediği sekme yeni bağ kurmaz.
    await rail.setModule("image");
    expect(mocks.bindDeck).toHaveBeenCalledTimes(3);
    // Aynı ölçüm sekmesine dönüş de aynı tek yoldan geçer (idempotent bind).
    await rail.setModule("live");
    expect(mocks.bindDeck).toHaveBeenCalledTimes(4);
  });
});

describe("rail — KAYIT ANALİZİ oturum kapanışı", () => {
  it("sekmeden çıkışta alt künye temizlenir, dönüşte sonuçtan yeniden basılır", async () => {
    await rail.setModule("recording");
    await rail.setModule("image");
    expect(mocks.stopRecording).toHaveBeenCalledTimes(1);
    expect(mocks.clearRecordingScene).toHaveBeenCalled();

    mocks.redrawRecording.mockClear();
    await rail.setModule("recording");
    expect(mocks.redrawRecording).toHaveBeenCalledTimes(1);
  });
});

describe("rail — sekme geçişi yarım kalan modül işini sahneye taşımaz", () => {
  it("normal geçişte radar açılır, sekmeden çıkınca kapanır", async () => {
    await rail.setModule("image");

    await rail.setModule("radar");
    expect(mocks.openRadar).toHaveBeenCalledTimes(1);

    await rail.setModule("image");
    expect(mocks.closeRadar).toHaveBeenCalledTimes(1);
  });

  it("radar chunk'ı yüklenirken başka sekmeye geçilirse radar katmanı KURULMAZ", async () => {
    await rail.setModule("image");
    mocks.openRadar.mockClear();
    mocks.closeRadar.mockClear();

    // İki çağrı da aynı anda başlar: radar'ın chunk'ı henüz çözülmeden
    // operatör GÖRÜNTÜ'ye döner. Eski çağrı tamamlanınca sahneye radar
    // eklememeli; aksi hâlde görüntü sekmesinin üstünde radar kalıyordu.
    const radar = rail.setModule("radar");
    const image = rail.setModule("image");
    await Promise.all([radar, image]);

    expect(mocks.openRadar).not.toHaveBeenCalled();
    expect(mocks.closeRadar).toHaveBeenCalledTimes(1);
  });
});
