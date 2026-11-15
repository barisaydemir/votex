import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  openRadar: vi.fn(),
  closeRadar: vi.fn(),
  bindLive: vi.fn(),
}));

vi.mock("../../ui/voxelRadarController.js", () => ({
  openVoxelRadarPanel: mocks.openRadar,
  closeVoxelRadarPanel: mocks.closeRadar,
}));
vi.mock("../../live/livePanel.js", () => ({
  bindLivePanel: mocks.bindLive,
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

describe("rail — sekme geçişi yarım kalan modül işini sahneye taşımaz", () => {
  it("normal geçişte radar açılır, sekmeden çıkınca kapanır", async () => {
    const rail = await import("../../modules/rail.js");
    await rail.setModule("image");

    await rail.setModule("radar");
    expect(mocks.openRadar).toHaveBeenCalledTimes(1);

    await rail.setModule("image");
    expect(mocks.closeRadar).toHaveBeenCalledTimes(1);
  });

  it("radar chunk'ı yüklenirken başka sekmeye geçilirse radar katmanı KURULMAZ", async () => {
    const rail = await import("../../modules/rail.js");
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
