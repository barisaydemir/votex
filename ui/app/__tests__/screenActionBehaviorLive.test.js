/**
 * ORTAK EYLEM ÇUBUĞU — CANLI 3D GERÇEK TIKLAMA (üçüncü bacak).
 *
 * `screenActionBehavior.test.js` 3D RADAR ve KAYIT çubuklarını sahte bir
 * CANLI 3D köprüsüyle tıklar. Burada panelin KENDİSİ gerçektir: dört düğme
 * gerçek işleyicilere basar ve kullanıcının gördüğü sonuç ölçülür — durum
 * satırı (`#live-stream-status`), analiz satırı (`#live-analysis-note`),
 * sahne grubu ve CSV sebebi.
 *
 * NEDEN AYRI DOSYA: kardeş dosya `livePanel.js`i köprü çağrılarını saymak
 * için taklit eder. Taklit bir panelde "radar canlının kanonik yolunu koşuyor"
 * iddiası boş olurdu; burada radar çubuğu GERÇEK canlı panele devreder ve
 * ölçüm canlının kendi durum satırında görünür. Canlı çubuktaki bir kırılma
 * hem bu testi hem radar devri testini kırar — istenen kilit budur.
 *
 * DOM: ayrı bir taklit YAZILMAZ — paylaşılan `recordingDom` düğümü kullanılır
 * (üç ölçüm ekranının testleri aynı sahte DOM'u konuşur). Sahne/kamera
 * `headlessScene`ten gelir.
 *
 * SINIR: sahte DOM çizim yapmaz; kamera/ızgara kararları üretim kodundan
 * gelir, piksel değil.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearHybridStage, makeHybridStage } from "../../hybrid/__tests__/helpers/headlessScene.js";
import { els, flushDom, installRecordingDom } from "../../recording/helpers/recordingDom.js";
import { state } from "../../app/state.js";
import { liveSceneGroup } from "../../live/liveScene.js";

// Panel kendi kadrajını kare isteğiyle tazeler; Node'da rAF yok.
vi.stubGlobal("requestAnimationFrame", () => 0);
// Arayüz belleği gerçek localStorage'a yazmasın (test süreci dışına sızmasın).
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

/** Panelin `$` yolu ve test iddiaları aynı düğümü okur (tembel kurulur). */
const el = (id) => globalThis.document.getElementById(id);

/** Taze yuvalar: her test kendi dinleyicileriyle başlar (panel yeniden bağlanır). */
function installPanelDom() {
  for (const id of Object.keys(els)) delete els[id];
  installRecordingDom(); // belge + yuvalar (paylaşılan taklit)
  globalThis.document.body.dataset.module = "live";
}

/* ------------------------------------------------------------- fixture ---- */

let points = [];
const point = (x, y, magnetic = 120) => ({ x, y, magnetic });

/** Yoğun tarama: analiz motoru hücre ve tespit üretir (gerçek kayıt deseni). */
function denseScan() {
  const scan = [];
  for (let y = -3; y <= 3 + 1e-9; y += 0.25) {
    for (let x = -3; x <= 3 + 1e-9; x += 0.25) {
      const d = Math.hypot(x - 1, y - 1);
      scan.push(point(x, y, 100 + 900 * Math.exp(-(d * d) / (2 * 0.5 * 0.5))));
    }
  }
  return scan;
}

/* ------------------------------------------------------------ modüller ---- */

installPanelDom();
const live = await import("../../live/livePanel.js");
const radar = await import("../../ui/voxelRadarController.js");

let radarStatus = [];

beforeEach(() => {
  installPanelDom();
  makeHybridStage();
  points = [];
  radarStatus = [];
  // Radar kadrajı ölçülen hücrelerden kurulur: test başına temiz başlar.
  state.voxelRadarDepthCells = [];
  state.voxelRadarFrame = null;
  state.voxelRadarAnomalies = [];
  state.voxelRadarDepthUnit = "m";
  // TEK seam: nokta okuyucu + dosya yazımı. Panelin kalanı gerçek kod.
  live.bindLivePanel({
    readPoints: () => points,
    writeFile: async (_text, name) => `test/${name}`,
  });
  radar.bindVoxelRadarControls({
    get: el,
    setStatus: (text) => radarStatus.push(text),
  });
});

afterEach(() => {
  live.stopLivePanel();
  clearHybridStage();
});

/** Tarayıcı semantiği: `disabled` düğme tıklama olayı YAYMAZ. */
function press(node) {
  expect(node, "düğme DOM'da olmalı").toBeTruthy();
  if (node.disabled) return false;
  node.click();
  return true;
}

describe("CANLI 3D çubuğu — gerçek tıklama yan etkisi", () => {
  it("Temizle: durum satırındaki nokta sayısı düşer, canlı sahne kalkar", () => {
    points = [point(0, 0), point(1, 1)];
    live.tickLivePanel();
    expect(el("live-stream-status").textContent).toContain("2 nokta");
    expect(liveSceneGroup(state.scene)).not.toBeNull();

    expect(press(el("btn-live-clear"))).toBe(true);

    expect(el("live-stream-status").textContent).toContain("ölçüm noktası yok");
    expect(el("live-stream-status").textContent).not.toContain("2 nokta");
    expect(liveSceneGroup(state.scene)).toBeNull();
  });

  it("Analiz et kapalıyken hiçbir şey yapmaz (hücre yok)", () => {
    live.tickLivePanel();
    expect(el("btn-live-analyze").disabled).toBe(true);
    const before = el("live-analysis-note").textContent;

    expect(press(el("btn-live-analyze"))).toBe(false);
    expect(el("live-analysis-note").textContent).toBe(before);
  });

  it("Analiz et: ekrandaki hücreler motora gider, analiz satırı ölçülen sayıyı yazar", () => {
    points = denseScan();
    live.tickLivePanel();
    expect(el("btn-live-analyze").disabled).toBe(false);

    expect(press(el("btn-live-analyze"))).toBe(true);

    const note = el("live-analysis-note").textContent;
    expect(note).toContain("analiz:");
    expect(note).toContain("hücre");
    expect(el("live-structure-list").children.length).toBeGreaterThan(0);
  });

  it("CSV: yakalanan yokken dosya istemez, sebebi durum satırına yazar", () => {
    points = [point(0, 0), point(1, 1)];
    live.tickLivePanel();

    expect(press(el("btn-live-capture-csv"))).toBe(true);

    const text = `${el("live-capture-note").textContent} ${el("live-stream-status").textContent}`;
    expect(text).toContain("yakalananlar dışa aktarılmadı");
  });

  it("Sığdır: kadraj satırını tazeler, sahneyi bozmaz", () => {
    points = [point(0, 0), point(4, 2)];
    live.tickLivePanel();
    const streamBefore = el("live-stream-status").textContent;

    expect(press(el("btn-live-refit"))).toBe(true);

    // Kullanıcının gördüğü satır korunur; kadraj notu ÖLÇÜLEN doluluğu yazar.
    expect(el("live-stream-status").textContent).toBe(streamBefore);
    expect(el("live-frame-note").textContent).toMatch(/dikey %\d+/);
    // GÖRÜNÜR ONAY: kadraj satırı düğmenin sonucunu söyler (tek dil).
    expect(el("live-refit-note").textContent).toMatch(/^Kadraj kuruldu · [\d.]+ nokta$/);
    expect(liveSceneGroup(state.scene)).not.toBeNull();
  });

  it("Sığdır: içerik yokken sessiz kalmaz — GEREKÇE yazar, kamera kıpırdamaz", () => {
    live.tickLivePanel();
    const before = state.camera.position.toArray();

    expect(press(el("btn-live-refit"))).toBe(true);

    expect(el("live-refit-note").textContent).toBe("Kadraj kurulmadı: ölçüm noktası yok");
    expect(el("live-refit-note").hidden).toBe(false);
    expect(state.camera.position.toArray()).toEqual(before);
  });
});

describe("radar çubuğu — GERÇEK CANLI 3D'ye devir (kırılma ikisini de bozar)", () => {
  it("radar Temizle canlının kanonik temizliğini koşar: durum satırı canlıda değişir", async () => {
    points = [point(0, 0), point(1, 1)];
    live.tickLivePanel();
    expect(el("live-stream-status").textContent).toContain("2 nokta");

    expect(press(el("radar-action-clear"))).toBe(true);
    await flushDom(); // köprü `void import(...)` — sözü çözülsün

    // Köprü taklit DEĞİL: aynı işlev canlının durum satırını ve sahnesini yazar.
    expect(el("live-stream-status").textContent).toContain("ölçüm noktası yok");
    expect(liveSceneGroup(state.scene)).toBeNull();
    expect(radarStatus.at(-1)).toBe("Sahne temizlendi");
  });

  it("radar Sığdır: ölçüm yokken kadraj kurmaz, SEBEBİ yazar", () => {
    const before = state.camera.position.toArray();

    expect(press(el("radar-fit"))).toBe(true);

    // GÖRÜNÜR ONAY: sebep tek kaynaktan (`screenActionText.fitStatusText`) yazılır.
    expect(radarStatus.at(-1)).toBe("Kadraj kurulmadı: ölçülen derinlik hücresi yok");
    expect(state.camera.position.toArray()).toEqual(before);
  });

  it("radar Sığdır: yetkili çerçeve var ama çizilecek ölçüm yoksa yine sebep yazar", () => {
    // Çerçeve metrajı tek başına ölçüm değildir: içine çizilmiş hücre/tespit
    // yokken "kadraj kuruldu" demek ölçüsüz bir iddia olurdu.
    state.voxelRadarFrame = { widthM: 6, lengthM: 4 };
    const before = state.camera.position.toArray();

    expect(press(el("radar-fit"))).toBe(true);

    expect(radarStatus.at(-1)).toBe("Kadraj kurulmadı: ölçülen derinlik hücresi yok");
    expect(state.camera.position.toArray()).toEqual(before);
  });

  it("radar Sığdır: ölçülen hücre varken kamerayı içeriğe oturtur", () => {
    state.voxelRadarDepthCells = [
      { x: 1, y: 1, depth: 1 },
      { x: 4, y: 3, depth: 2 },
    ];
    state.voxelRadarFrame = { widthM: 6, lengthM: 4 };
    const before = state.camera.position.toArray();

    expect(press(el("radar-fit"))).toBe(true);

    // Kullanıcının gördüğü sonuç: kamera ölçülen içeriğe oturur ve durum
    // satırı kadrajın KURULDUĞUNU + ölçülen çerçeveyi söyler (uydurma yok).
    expect(state.camera.position.toArray()).not.toEqual(before);
    expect(radarStatus.at(-1)).toBe("Kadraj kuruldu · ölçülen 6.0×4.0 m · tepe derinlik 2.0 m");
  });

  it("radar CSV: kendi sekmesinde satır + dosya adı yazar (CANLI'nın gizli notu değil)", async () => {
    points = denseScan();
    live.tickLivePanel();
    expect(press(el("btn-live-analyze"))).toBe(true);

    expect(press(el("radar-action-csv"))).toBe(true);
    await flushDom();

    // METİN TEK KAYNAK: radar satırı CANLI'nın cümlesinin AYNISIDIR.
    const text = radarStatus.at(-1);
    expect(text).toContain("yazıldı (CSV)");
    expect(text).toContain("test/");
  });

  it("radar Analiz et ölçüm yokken canlının kapısını okur, uydurma analiz başlatmaz", async () => {
    live.tickLivePanel();
    const before = el("live-analysis-note").textContent;
    expect(press(el("radar-action-analyze"))).toBe(true);
    await flushDom();
    expect(radarStatus.at(-1)).toBe("Analiz için ölçüm yok");
    // Analiz KOŞMADI: satır hâlâ "henüz koşmadı" yer tutucusunu taşır.
    expect(el("live-analysis-note").textContent).toBe(before);
  });
});
