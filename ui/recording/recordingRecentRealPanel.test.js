import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { els, flushDom, installRecordingDom } from "./helpers/recordingDom.js";

/**
 * GERÇEK KAYIT KLASÖRÜYLE OTURUM BAŞLIĞI — PANELİN KENDİSİ.
 *
 * Plan/ölçüm (`reports/kayit/bolut-gorunumu-ve-ad-penceresi.md` bölüm 11) 372
 * `.bin` · 7 oturum · 50 gruplu dosya · 322 künyesiz → KATLI **329** satır
 * diyordu; o sayı yalnız bir betikle ölçülmüştü. Bu test **gerçek klasörün
 * taramasını** (`__fixtures__/gercek-kayit-taramasi.json`, Rust `scan_library`
 * biçiminde) GERÇEK panele verir ve ekranda kaç satır/başlık doğduğunu ölçer.
 *
 * Fikstür gerçek dosyalardan üretildi (`tmp/verify/make_real_library_fixture.mjs`);
 * klasör büyürse ikinci test canlı klasörle tazeler (sayı değişirse sebebiyle
 * atlar — kırmızı yalnız KOD hatasında yanar).
 */

const h = vi.hoisted(() => ({
  calls: { load: [], chain: [], note: [], analyze: [] },
  library: null,
  note: null,
}));

vi.mock("../app/state.js", () => ({
  $: (id) => globalThis.document.getElementById(id),
  state: {},
}));

vi.mock("../app/analysisContract.js", () => ({
  clearAnalysisSurface: () => true,
  registerAnalysisSurface: () => {},
}));

vi.mock("../app/uiMemory.js", () => ({
  readUiMemory: () => ({}),
  rememberRecordingApprovals: () => {},
  rememberRecordingAutoFrame: () => {},
  rememberRecordingFrame: () => {},
  rememberRecordingSurface: () => {},
}));

vi.mock("../viewer/scene.js", () => ({
  ensureViewer: () => {},
}));

vi.mock("../viewer/labels.js", async (importOriginal) => ({
  ...(await importOriginal()),
  flyCameraPose: () => null,
  flyCameraTo: () => {},
  flyCameraToPose: () => {},
}));

vi.mock("../hybrid/objectShape.js", async (importOriginal) => ({
  ...(await importOriginal()),
  classifyObjectShape: () => ({ shape: "box", label: "kutu" }),
}));

vi.mock("../hybrid/structureMeshes.js", async (importOriginal) => ({
  ...(await importOriginal()),
  nominalHeightFor: () => ({ heightM: 0 }),
}));

vi.mock("../hybrid/objectSummary.js", async (importOriginal) => ({
  ...(await importOriginal()),
  depthUnitNote: () => "bilinmiyor",
}));

vi.mock("../ui/stageClock.js", () => ({
  resetStageClock: () => {},
  setStageClockProgress: () => {},
  setStageClockRecording: () => {},
}));

vi.mock("../ui/reportExport.js", () => ({
  captureSceneImage: () => null,
}));

vi.mock("./recordingFrame.js", () => ({
  composeFrameImage: async () => null,
  frameCaptionLines: () => [],
}));

vi.mock("./recordingAnalysis.js", () => ({
  analyzeRecording: async (input) => {
    h.calls.analyze.push({ ...input });
    return { ok: false, reason: "test" };
  },
  noteWithRecordingName: (note, name) => ({ ...(note || {}), name }),
  recordingAnalysisNote: () => null,
  recordingPassNote: () => "",
}));

vi.mock("./recordingScene.js", () => ({
  clearRecordingHighlight: () => false,
  clearRecordingStructures: () => {},
  drawRecordingDepthScale: () => ({ drawn: false }),
  drawRecordingDevice: () => ({ drawn: false, points: 0 }),
  drawRecordingStructures: () => ({ drawn: 0, reason: "" }),
  drawRecordingSurface: () => ({ drawn: false, cells: 0 }),
  highlightRecordingStructure: () => ({ marked: false }),
  revealSpec: () => [],
  setRecordingSurfaceVisible: () => {},
  recordingDepthRangeText: () => "",
  paintRecordingPlan: () => {},
  pauseRecordingDevice: () => {},
  planBoundsOf: () => null,
  recordingFramePlan: () => null,
  planPointAt: () => null,
  playRecordingDevice: () => {},
  recordingDeviceState: () => ({ ready: false }),
  recordingDrawText: () => "",
  resetRecordingDevice: () => {},
  seekRecordingDevice: () => {},
  setRecordingDeviceSpeed: () => {},
  stepRecordingDevice: () => {},
}));

vi.mock("../api/tauri.js", () => ({
  isTauriRuntime: () => true,
  pickSessionRecording: async () => "",
  loadSessionRecordingChain: async (path) => {
    h.calls.chain.push(path);
    const all = h.library?.recent || [];
    const start = all.find((row) => row.path === path);
    const rows = all
      .filter((row) => row.sessionId && row.sessionId === start?.sessionId)
      .sort((a, b) => a.segmentIndex - b.segmentIndex);
    const first = rows[0] || start;
    const total = rows.reduce((sum, row) => sum + row.bytes, 0);
    return {
      path: first.path,
      fileName: first.fileName,
      base64: "",
      bytes: total,
      totalBytes: total,
      truncated: false,
      startedAt: null,
      stoppedAt: null,
      stopSource: null,
      segments: rows.map((row) => ({
        path: row.path,
        fileName: row.fileName,
        bytes: row.bytes,
        segmentIndex: row.segmentIndex,
      })),
    };
  },
  loadSessionRecording: async (path) => {
    h.calls.load.push(path);
    return {
      fileName: String(path).split(/[\\/]/).pop(),
      base64: "",
      bytes: 100,
      totalBytes: 100,
      truncated: false,
      path,
      startedAt: null,
      stoppedAt: null,
      stopSource: null,
    };
  },
  loadRecordingAnalysis: async (path) => {
    h.calls.note.push(path);
    return h.note;
  },
  saveRecordingAnalysis: async () => {},
  saveFileDialog: async () => "",
  sessionRecordingLibrary: async () => h.library,
}));

/* ------------------------------------------------------------ fixtures ---- */

const FIXTURE = JSON.parse(
  readFileSync(new URL("./__fixtures__/gercek-kayit-taramasi.json", import.meta.url), "utf8"),
);

/**
 * Rust `scan_library` biçiminde tarama (canlı klasör testi için — aynı alanlar,
 * aynı sıra kuralı). Not: gerçek taramadan kopya değil, dosyalardan okunur.
 */
function scanFolder(dir) {
  const library = { dir, exists: existsSync(dir), count: 0, recent: [] };
  if (!library.exists) return library;
  const readJson = (file) => {
    try {
      return JSON.parse(readFileSync(file, "utf8"));
    } catch {
      return null;
    }
  };
  const found = [];
  for (const name of readdirSync(dir)) {
    if (!/\.bin$/i.test(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    const meta = readJson(full.replace(/\.bin$/i, ".meta.json"));
    const note = readJson(full.replace(/\.bin$/i, ".analysis.json"));
    const sessionId = typeof meta?.sessionId === "string" ? meta.sessionId.trim() : "";
    found.push({
      path: full,
      fileName: name,
      bytes: st.size,
      modifiedMs: Math.round(st.mtimeMs),
      complete: typeof meta?.complete === "boolean" ? meta.complete : null,
      name: typeof note?.name === "string" && note.name.trim() ? note.name.trim() : null,
      sessionId: sessionId || null,
      segmentIndex: Number(meta?.segmentIndex) || 0,
    });
  }
  found.sort((a, b) => b.modifiedMs - a.modifiedMs || (b.fileName < a.fileName ? -1 : 1));
  library.count = found.length;
  library.recent = found;
  return library;
}

/* ----------------------------------------------------------------- DOM ---- */

installRecordingDom();
const panelModule = await import("./recordingPanel.js");

beforeAll(async () => {
  panelModule.bindRecordingPanel();
  await flushDom();
});

beforeEach(async () => {
  h.calls.load.length = 0;
  h.calls.chain.length = 0;
  h.calls.note.length = 0;
  h.calls.analyze.length = 0;
  h.library = FIXTURE;
  h.note = null;
  els["recording-recent-refresh"].click();
  await flushDom();
  // Başlangıç durumu TEK: tüm oturumlar katlı (açık/kapalı belleği testler
  // arasında taşınıyor; bir önceki testin açtıklarını burada kapatıyoruz).
  for (const group of headers()) {
    const head = group.children[0].children[0];
    if (head.getAttribute("aria-expanded") === "true") head.click();
  }
});

/** Ekrandaki liste: düz satırlar + oturum grupları. */
function list() {
  return els["recording-recent-rows"].children;
}

function headers() {
  return list().filter((node) => node.className === "rec-recent-group");
}

function plainRows() {
  return list().filter((node) => node.className === "rec-recent-row");
}

function segmentRows() {
  return headers().flatMap((group) => group.children[1].children);
}

/** Fikstürden beklenen oturumlar (grup kuralı: aynı kimlik, ≥2 dosya). */
function expectedSessions() {
  const counts = new Map();
  for (const row of FIXTURE.recent) {
    const id = row.sessionId || "";
    if (id) counts.set(id, (counts.get(id) || 0) + 1);
  }
  return new Map(
    [...counts.entries()].filter(([, n]) => n >= 2),
  );
}

/* --------------------------------------------------------------- tests --- */

describe("son kayıtlar — GERÇEK klasör, gerçek panel", () => {
  it("fikstür gerçek taramanın sayılarını taşır (372 · 7 · 50 · 322)", () => {
    expect(FIXTURE.count).toBe(372);
    expect(FIXTURE.recent).toHaveLength(372);
    expect(expectedSessions().size).toBe(7);
    expect([...expectedSessions().values()].reduce((a, b) => a + b, 0)).toBe(50);
    expect(FIXTURE.recent.filter((row) => !row.sessionId)).toHaveLength(322);
  });

  it("KATLI liste: her oturum için TEK başlık, toplam 329 satır", () => {
    // 7 başlık + 322 künyesiz satır.
    expect(headers()).toHaveLength(7);
    expect(plainRows()).toHaveLength(322);
    expect(list()).toHaveLength(329);
    // Başlık kimlikleri tekil: aynı oturum iki başlık açmaz.
    expect(new Set(headers().map((group) => group.dataset.sessionId)).size).toBe(7);
    // Katlıyken bölüt satırı ÇİZİLİR ama gizlidir (veri kaybolmaz).
    expect(segmentRows()).toHaveLength(50);
    expect(headers().every((group) => group.children[1].hidden === true)).toBe(true);
  });

  it("AÇIK liste: 372 KAYIT satırı (322 düz + 50 bölüt; 7 başlık ayrı denetim)", () => {
    for (const group of headers()) group.children[0].children[0].click();
    expect(plainRows()).toHaveLength(322);
    expect(segmentRows()).toHaveLength(50);
    expect(headers()).toHaveLength(7);
    // Açık listenin KAYIT satırı sayısı = klasördeki dosya sayısı.
    expect(plainRows().length + segmentRows().length).toBe(372);
    // Hepsi görünür: gizli bölüt kutusu yok.
    expect(headers().every((group) => group.children[1].hidden === false)).toBe(true);
  });

  it("başlık metni: ad · N bölüt · toplam boyut · ilk→son zaman", () => {
    for (const group of headers()) {
      const head = group.children[0].children[0];
      const [title, detail] = head.children;
      expect(head.getAttribute("aria-expanded")).toBe("false");
      // Biçim: "3 bölüt · 67 KB · 08.12.2026 19:55 → 20:30"
      expect(detail.textContent).toMatch(
        /^\d+ bölüt · \d+(?:\.\d+)? (?:B|KB|MB|GB) · \d{2}\.\d{2}\.\d{4} \d{2}:\d{2} → (?:\d{2}\.\d{2}\.\d{4} )?\d{2}:\d{2}$/,
      );
      // Bölüt sayısı başlıkta YAZAN sayı ile satır sayısı AYNI.
      const count = Number(detail.textContent.split(" ")[0]);
      expect(group.children[1].children).toHaveLength(count);
      expect(title.textContent.trim().length).toBeGreaterThan(0);
    }
  });

  it("başlık adı gerçek adlardan: ilk ADLI bölüt, ad yoksa dosya adı — uydurma YOK", () => {
    const bySession = new Map();
    for (const row of FIXTURE.recent) {
      if (!row.sessionId) continue;
      const list = bySession.get(row.sessionId) || [];
      list.push(row);
      bySession.set(row.sessionId, list);
    }
    let named = 0;
    for (const group of headers()) {
      const rows = bySession.get(group.dataset.sessionId);
      const title = group.children[0].children[0].children[0].textContent;
      const firstNamed = rows.find((row) => row.name);
      if (firstNamed) {
        named += 1;
        expect(title).toBe(firstNamed.name);
      } else {
        // Adsız oturum: dosya adı basılır; ad UYDURULMAZ.
        expect(title).toBe(rows[0].fileName);
      }
      // Her durumda başlık oturumun KENDİ verisinden gelir.
      expect(rows.some((row) => row.name === title || row.fileName === title)).toBe(true);
    }
    // Ölçülen klasörde 1 oturum adlı ("deneme"), 6 oturum adsız.
    expect(named).toBe(1);
  });

  it("322 künyesiz kayıt düz TEK satır — hiçbir başlığa katlanmaz", () => {
    const plainPaths = new Set(plainRows().map((row) => row.dataset.path));
    const legacy = FIXTURE.recent.filter((row) => !row.sessionId);
    expect(legacy).toHaveLength(322);
    expect(plainPaths.size).toBe(322);
    for (const row of legacy) expect(plainPaths.has(row.path)).toBe(true);
    // Hiçbir künyesiz dosya bir oturum grubunun içinde DEĞİL.
    const grouped = new Set(segmentRows().map((row) => row.dataset.path));
    for (const row of legacy) expect(grouped.has(row.path)).toBe(false);
    // Düz satır: başlık = kendi adı, ad yoksa dosya adı (uydurma yok).
    const byPath = new Map(FIXTURE.recent.map((row) => [row.path, row]));
    for (const btn of plainRows()) {
      const row = byPath.get(btn.dataset.path);
      expect(btn.children[0].textContent).toBe(row.name || row.fileName);
      // Alt satırda tarih var, dosya adı ad varken alt satırda durur.
      expect(btn.children[1].textContent.length).toBeGreaterThan(0);
    }
  });

  it("başlık YALNIZ kendi bölütlerini açar/kapar, kayıt AÇMAZ", () => {
    const id = headers()[0].dataset.sessionId;
    const group = () => headers().find((node) => node.dataset.sessionId === id);
    // Düğümler her basışta yeniden kurulur: durum her seferinde listeden okunur.
    const head = () => group().children[0].children[0];
    head().click();
    expect(h.calls.load).toEqual([]);
    expect(group().children[1].hidden).toBe(false);
    expect(head().getAttribute("aria-expanded")).toBe("true");
    // Diğer oturumlar dokunulmadı.
    expect(headers().filter((node) => node.children[1].hidden === false)).toHaveLength(1);
    // İkinci basış kapatır.
    head().click();
    expect(group().children[1].hidden).toBe(true);
    expect(head().getAttribute("aria-expanded")).toBe("false");
    expect(h.calls.load).toEqual([]);
  });

  it("bölüt satırı AYNI açma zincirinden geçer; açık oturum kendiliğinden AÇIK", async () => {
    // Katlıyken görünmeyen bölüt de aynı yola girer (düğüm gerçek).
    const group = headers()[0];
    const target = group.children[1].children[0];
    const path = target.dataset.path;
    target.click();
    await flushDom();
    expect(h.calls.load).toEqual([path]);
    // Açma sonrası liste tazelenir: kaydı taşıyan oturum açık görünür.
    const refreshed = list().filter((node) => node.className === "rec-recent-group");
    expect(refreshed).toHaveLength(7);
    const holder = refreshed.find((node) =>
      node.children[1].children.some((row) => row.dataset.path === path),
    );
    expect(holder.children[0].children[0].getAttribute("aria-expanded")).toBe("true");
    expect(holder.children[1].hidden).toBe(false);
    expect(holder.children[0].children[0].getAttribute("aria-current")).toBe("true");
    // Diğer oturumlar kapalı kalır.
    expect(refreshed.filter((node) => node.children[1].hidden === false)).toHaveLength(1);
  });

  it("OTURUM ▶: bütün bölütler TEK akış (1. bölütten), tek dosya yolu KALIR", async () => {
    const group = headers()[0];
    const sessionId = group.dataset.sessionId;
    const rows = FIXTURE.recent
      .filter((row) => row.sessionId === sessionId)
      .sort((a, b) => a.segmentIndex - b.segmentIndex);
    // ▶ düğmesi başlık satırında, katlama düğmesinin YANINDA.
    expect(group.children[0].children[1].textContent).toBe("▶");
    group.children[0].children[1].click();
    await flushDom();
    // Zincir YALNIZ 1. bölütten istenr — tıklanan bölüt olabilirdi.
    expect(h.calls.chain).toEqual([rows[0].path]);
    expect(h.calls.load).toEqual([]);
    // Durum satırı ölçülen zinciri yazar.
    expect(els["recording-status"].textContent).toContain(
      `oturum zinciri: ${rows.length} bölüt`,
    );
    // Açık oturum kendiliğinden açık, seçim 1. bölütte.
    const holder = list()
      .filter((node) => node.className === "rec-recent-group")
      .find((node) => node.dataset.sessionId === sessionId);
    expect(holder.children[0].children[0].getAttribute("aria-current")).toBe("true");
    expect(holder.children[0].children[0].getAttribute("aria-expanded")).toBe("true");
    // TEK DOSYA YOLU DURUYOR: bölüt satırı hâlâ load_session_recording.
    h.calls.load.length = 0;
    const segment = holder.children[1].children[1];
    segment.click();
    await flushDom();
    expect(h.calls.load).toEqual([segment.dataset.path]);
    expect(h.calls.chain).toHaveLength(1);
  });

  it("▶ yalnız oturum başlığında: 322 düz satırda oynat düğmesi yok", () => {
    expect(headers()).toHaveLength(7);
    expect(headers().every((group) => group.children[0].children[1].className === "rec-recent-play")).toBe(true);
    // Düz satır iki çocuk taşır (başlık + alt satır); oynat düğmesi yok.
    expect(plainRows().every((row) => row.children.length === 2)).toBe(true);
  });

  it("CANLI klasör: aynı sayılar (yeni kayıt varsa sebebiyle atlanır)", (ctx) => {
    if (!existsSync(FIXTURE.dir)) {
      ctx.skip(`kayıt klasörü yok: ${FIXTURE.dir}`);
      return;
    }
    const live = scanFolder(FIXTURE.dir);
    if (live.count !== 372) {
      ctx.skip(`klasör değişti: ${live.count} kayıt (fikstür 372) — fikstür tazelenmeli`);
      return;
    }
    h.library = live;
    return Promise.resolve().then(async () => {
      els["recording-recent-refresh"].click();
      await flushDom();
      expect(headers()).toHaveLength(7);
      expect(plainRows()).toHaveLength(322);
      expect(list()).toHaveLength(329);
      expect(segmentRows()).toHaveLength(50);
    });
  });
});
