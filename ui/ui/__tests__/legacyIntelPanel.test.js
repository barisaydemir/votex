import { describe, expect, it } from "vitest";
import { buildLegacyFieldModel } from "../../viewer/legacyDikModel.js";
import {
  LEGACY_INTEL_ACTIONS,
  LEGACY_INTEL_COMMAND_SLOTS,
  LEGACY_INTEL_HOSTS,
  clearLegacyIntelReport,
  legacyIntelObjectActionItems,
  legacyIntelObjectsHtml,
  legacyIntelRatiosHtml,
  legacyIntelStructuresHtml,
  legacyIntelStructureActionItems,
  legacyIntelSummaryHtml,
  legacyIntelUnboundActions,
  bindLegacyIntelReport,
  renderLegacyIntelReport,
  resolveLegacyIntelAction,
} from "../legacyIntelPanel.js";

const result = {
  scanSteps: Array.from({ length: 4 }, (_, index) => ({
    index: index + 1,
    xStartM: 0, xEndM: 0, xCenterM: 0,
    yStartM: index, yEndM: index + 1, yCenterM: index + 0.5,
    widthM: 1, lengthM: 1,
  })),
  anomalies: [
    { kind: "anomaly", cx: 0, cy: 0.5, confidence: 0.96, peakSigma: 3.4, depthTopM: 1.2, depthBottomM: 1.8, shapeType: "ellipse", shapeSource: "grid-contour", widthM: 1.2, lengthM: 0.8 },
    { kind: "anomaly", cx: 0, cy: 2.5, confidence: 0.4, peakSigma: 1.4, depthTopM: 3.2, depthBottomM: 3.8, shapeType: "irregular" },
  ],
  metals: [],
};

const model = buildLegacyFieldModel(result, { mergeProfile: "research" });

/** Satır biçimi testleri için sabit obje satırı (veri kaynağı değil). */
function staticObject() {
  return {
    key: "legacy-dik-shape-1",
    num: 1,
    kind: "anomaly",
    kindLabel: "Anomali",
    shapeLabel: "elips",
    sourceLabel: "tahmini şekil",
    status: "strong",
    statusLabel: "GÜÇLÜ",
    stepIndex: 1,
    stationM: 0,
    depthText: "1.20–1.80 m",
    confidencePct: 90,
    sigmaText: "3.4σ",
    sizeText: "1.20 × 0.80 m",
    volumeText: "1.50 m³",
  };
}

function fakeHosts(names) {
  const hosts = new Map();
  for (const name of names) {
    hosts.set(name, { innerHTML: "", textContent: "", dataset: {}, classList: { toggle() {} }, querySelectorAll: () => [] });
  }
  return {
    hosts,
    get: (id) => hosts.get(id) || null,
  };
}

describe("legacyIntelPanel satır biçimi", () => {
  it("obje satırı tip · şekil · kaynak · adım · derinlik · güven · ölçü taşır ve veri anahtarını taşır", () => {
    const summary = { objects: model.detections.map((detection, index) => ({
      key: detection.detectionId,
      num: index + 1,
      kind: "anomaly",
      kindLabel: "Anomali",
      shapeLabel: "elips",
      sourceLabel: "ölçüm konturu",
      status: "strong",
      statusLabel: "GÜÇLÜ",
      stepIndex: 2,
      stationM: 1.25,
      depthText: "1.20–1.80 m",
      confidencePct: 96,
      sigmaText: "3.4σ",
      sizeText: "1.20 × 0.80 m",
      volumeText: "1.50 m³",
    })) };
    const html = legacyIntelObjectsHtml(summary.objects, { selectedKey: model.detections[0].detectionId });
    expect(html).toContain(`data-legacy-intel-object="${model.detections[0].detectionId}"`);
    expect(html).toContain("Anomali");
    expect(html).toContain("Adım 2");
    expect(html).toContain("hat 1.25 m");
    expect(html).toContain("1.20–1.80 m");
    expect(html).toContain("güven %96");
    expect(html).toContain("1.20 × 0.80 m");
    expect(html).toContain("1.50 m³");
    // Seçili satır işaretlenir (paralel durum yok: seçim oturumdan gelir)
    expect(html.split("is-selected").length - 1).toBe(1);
  });

  it("eylem şeridi YALNIZ seçili satırda basılır ve üç eylemi taşır", () => {
    const objects = [staticObject()];
    const selected = legacyIntelObjectsHtml(objects, { selectedKey: "legacy-dik-shape-1" });
    const unselected = legacyIntelObjectsHtml(objects, { selectedKey: null });
    expect(selected).toContain('data-legacy-intel-action="section"');
    expect(selected).toContain('data-legacy-intel-action="report"');
    expect(selected).toContain('data-legacy-intel-action="calibrate"');
    expect(selected).toContain('data-legacy-intel-kind="object"');
    expect(selected).toContain('data-legacy-intel-key="legacy-dik-shape-1"');
    expect(selected).toContain("Kesit aç");
    expect(selected).toContain("Rapora ekle");
    expect(selected).toContain("Kalibrasyona al");
    expect(unselected).not.toContain("data-legacy-intel-action");
  });

  it("rapor durumu ölçülen kayıttan gelir: ekliyse 'Raporda' der", () => {
    const row = { key: "legacy-dik-shape-7" };
    const absent = legacyIntelObjectActionItems(row, new Set());
    const present = legacyIntelObjectActionItems(row, new Set(["legacy-dik-shape-7"]));
    expect(absent.find((item) => item.action === "report")).toMatchObject({ label: "📋 Rapora ekle", pressed: false });
    expect(present.find((item) => item.action === "report")).toMatchObject({ label: "📋 Raporda", pressed: true });
    const html = legacyIntelObjectsHtml([{ ...staticObject(), key: "legacy-dik-shape-7" }], { selectedKey: "legacy-dik-shape-7", reportIds: new Set(["legacy-dik-shape-7"]) });
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("📋 Raporda");
  });

  it("yapı satırı: İncelemeyi aç · Rapora ekle · Ayır (Ayır yalnız çok kanıtta)", () => {
    const multi = { key: "legacy-target-1", rank: 1, label: "Hedef 1", typeLabel: "anomali", evidenceCount: 3, evidenceIds: ["a", "b", "c"], stepsText: "Adım 1, Adım 2", consistencyLabel: "tutarlı", depthText: "1.20–1.80 m", confidencePct: 82, connectorCount: 1 };
    const single = { ...multi, key: "legacy-target-2", evidenceCount: 1, evidenceIds: ["a"] };
    const multiItems = legacyIntelStructureActionItems(multi, new Set());
    expect(multiItems.map((item) => item.action)).toEqual(["inspect", "report", "split"]);
    expect(legacyIntelStructureActionItems(single, new Set()).map((item) => item.action)).toEqual(["inspect", "report"]);
    // Kanıtların TAMAMI rapor- daysa "Raporda"
    expect(legacyIntelStructureActionItems(multi, new Set(["a", "b", "c"])).find((item) => item.action === "report").pressed).toBe(true);
    expect(legacyIntelStructureActionItems(multi, new Set(["a", "b"])).find((item) => item.action === "report").pressed).toBe(false);
    const html = legacyIntelStructuresHtml([multi], { selectedKey: "legacy-target-1" });
    expect(html).toContain('data-legacy-intel-kind="structure"');
    expect(html).toContain("İncelemeyi aç");
    expect(html).toContain("✂ Ayır");
  });

  it("eylem çözümü satır türüne bağlı: obje düğmesi yapı komutunu çağıramaz", () => {
    expect(resolveLegacyIntelAction({ dataset: { legacyIntelAction: "section", legacyIntelKind: "object", legacyIntelKey: "legacy-dik-shape-1" } }))
      .toEqual({ action: "section", key: "legacy-dik-shape-1", kind: "object" });
    expect(resolveLegacyIntelAction({ dataset: { legacyIntelAction: "inspect", legacyIntelKind: "structure", legacyIntelKey: "legacy-target-1" } }))
      .toEqual({ action: "inspect", key: "legacy-target-1", kind: "structure" });
    // Yanlış tür / eksik anahtar / bilinmeyen eylem → null (uydurma komut yok)
    expect(resolveLegacyIntelAction({ dataset: { legacyIntelAction: "split", legacyIntelKind: "object", legacyIntelKey: "x" } })).toBeNull();
    expect(resolveLegacyIntelAction({ dataset: { legacyIntelAction: "section", legacyIntelKind: "structure", legacyIntelKey: "x" } })).toBeNull();
    expect(resolveLegacyIntelAction({ dataset: { legacyIntelAction: "section", legacyIntelKind: "object" } })).toBeNull();
    expect(resolveLegacyIntelAction({ dataset: { legacyIntelAction: "yok", legacyIntelKind: "object", legacyIntelKey: "x" } })).toBeNull();
    expect(resolveLegacyIntelAction(null)).toBeNull();
    expect(LEGACY_INTEL_ACTIONS.OBJECT).toEqual(["section", "report", "calibrate"]);
    expect(LEGACY_INTEL_ACTIONS.STRUCTURE).toEqual(["inspect", "report", "split"]);
  });

  it("tespit yoksa uydurma satır basmaz", () => {
    expect(legacyIntelObjectsHtml([])).toContain("Tespit bulunamadı");
    expect(legacyIntelObjectsHtml(null)).toContain("Tespit bulunamadı");
  });

  it("oran bölümü sayı+yüzde basar, matris yoksa sayı uydurmaz", () => {
    const html = legacyIntelRatiosHtml({
      status: [{ id: "strong", label: "Güçlü", count: 3, pct: 75 }],
      kinds: [{ id: "metal", label: "Metal", count: 1, pct: 25 }],
      shapeSource: [{ id: "grid-contour", label: "ölçüm konturu", count: 2, pct: 50 }],
      depthBands: [{ id: "band-1", label: "1–3 m", count: 2, pct: 50 }],
      stepFill: { stepCount: 4, stepsWithDetection: 2, pct: 50 },
      coverage: { matrixCells: null, scannedSteps: 4, pct: null },
      notes: ["Matris girilmedi — kapsama oranı hesaplanamadı"],
    });
    expect(html).toContain("Güçlü");
    expect(html).toContain("%75 (3)");
    expect(html).toContain("Metal");
    expect(html).toContain("1–3 m");
    expect(html).toContain("2/4 adımda tespit · %50");
    expect(html).toContain("matris girilmedi");
    expect(html).toContain("Matris girilmedi — kapsama oranı hesaplanamadı");
  });

  it("yapı satırı kanıt sayısı ve bağlantı bilgisini taşır, boşta gerekçe yazar", () => {
    const html = legacyIntelStructuresHtml([{
      key: "legacy-target-1",
      label: "Hedef 1",
      rank: 1,
      typeLabel: "anomali",
      evidenceCount: 2,
      stepsText: "Adım 1, Adım 3",
      consistencyLabel: "tutarlı",
      depthText: "1.20–1.80 m",
      confidencePct: 82,
      connectorCount: 1,
    }], { selectedKey: "legacy-target-1" });
    expect(html).toContain('data-legacy-intel-structure="legacy-target-1"');
    expect(html).toContain("2 kanıt");
    expect(html).toContain("Adım 1, Adım 3");
    expect(html).toContain("1 yatay bağlantı");
    expect(html).toContain("güven %82");
    expect(html).toContain("is-selected");
    expect(legacyIntelStructuresHtml([])).toContain("Birleşik hedef oluşmadı");
  });

  it("saha özeti sayaçları ve öncelikli tespiti basar, veri yoksa uyarır", () => {
    const html = legacyIntelSummaryHtml({
      stepCount: 4,
      detectionCount: 2,
      strongCount: 1,
      objects: [{ kindLabel: "Anomali", shapeLabel: "elips", sourceLabel: "ölçüm konturu", stepIndex: 2, stationM: 1.25, depthText: "1.20–1.80 m", confidencePct: 96, sigmaText: "3.4σ" }],
    }, { fileName: "saha.json" });
    expect(html).toContain("saha.json");
    expect(html).toContain("<strong>4</strong>");
    expect(html).toContain("<strong>2</strong>");
    expect(html).toContain("güven %96");
    expect(legacyIntelSummaryHtml({}, {})).toContain("Analiz sonucu yok");
  });
});

describe("legacyIntelPanel rapor basımı", () => {
  it("tüm yuvaları doldurur, rozetleri sayıyla yazar", () => {
    const { hosts, get } = fakeHosts(Object.values(LEGACY_INTEL_HOSTS));
    const summary = renderLegacyIntelReport({ fieldModel: model, normalized: model.result, fileName: "saha.json", traceHtml: "<div>akış</div>", get });
    expect(summary.detectionCount).toBe(model.detections.length);
    expect(hosts.get(LEGACY_INTEL_HOSTS.summary).innerHTML).toContain("saha.json");
    expect(hosts.get(LEGACY_INTEL_HOSTS.trace).innerHTML).toBe("<div>akış</div>");
    expect(hosts.get(LEGACY_INTEL_HOSTS.objects).innerHTML).toContain(`data-legacy-intel-object="${model.detections[0].detectionId}"`);
    expect(hosts.get(LEGACY_INTEL_HOSTS.objectsBadge).textContent).toBe(String(model.detections.length));
    expect(hosts.get(LEGACY_INTEL_HOSTS.ratios).innerHTML).toContain("Adım doluluğu");
    expect(hosts.get(LEGACY_INTEL_HOSTS.structuresBadge).textContent).toBe(String(summary.structures.length));
  });

  it("yuva yoksa hata vermez, veriyi yine üretir", () => {
    const summary = renderLegacyIntelReport({ fieldModel: model, normalized: model.result, get: () => null });
    expect(summary.detectionCount).toBe(model.detections.length);
  });

  it("boş rapor eski içeriği bırakmaz", () => {
    const { hosts, get } = fakeHosts(Object.values(LEGACY_INTEL_HOSTS));
    renderLegacyIntelReport({ fieldModel: model, normalized: model.result, get });
    const summary = clearLegacyIntelReport({ get });
    expect(summary.detectionCount).toBe(0);
    expect(hosts.get(LEGACY_INTEL_HOSTS.objects).innerHTML).toContain("Tespit bulunamadı");
    expect(hosts.get(LEGACY_INTEL_HOSTS.objectsBadge).textContent).toBe("0");
    expect(hosts.get(LEGACY_INTEL_HOSTS.structures).innerHTML).toContain("Birleşik hedef oluşmadı");
  });

  it("tıklama köprüsü: eylem ve satır tıklamaları doğru komutu çağırır", () => {
    const calls = [];
    const listeners = {};
    const group = { addEventListener: (type, fn) => { listeners[type] = fn; } };
    const get = (id) => (id === "intel-legacy" ? group : null);
    bindLegacyIntelReport({
      get,
      focusObject: (key) => calls.push(["focusObject", key]),
      selectStructure: (key) => calls.push(["selectStructure", key]),
      openSection: (key) => calls.push(["openSection", key]),
      toggleReport: (key) => calls.push(["toggleReport", key]),
      calibrate: (key) => calls.push(["calibrate", key]),
      inspectStructure: (key) => calls.push(["inspectStructure", key]),
      toggleStructureReport: (key) => calls.push(["toggleStructureReport", key]),
      splitStructure: (key) => calls.push(["splitStructure", key]),
    });
    const click = (node) => listeners.click({ target: { closest: (selector) => (selector === "[data-legacy-intel-action]" ? (node?.kind === "action" ? node.el : null) : null) } });
    const actionEl = (dataset) => ({ kind: "action", el: { dataset } });

    listeners.click({ target: { closest: (selector) => (selector === "[data-legacy-intel-action]" ? null : selector === "[data-legacy-intel-object]" ? { dataset: { legacyIntelObject: "legacy-dik-shape-2" } } : null) } });
    expect(calls.at(-1)).toEqual(["focusObject", "legacy-dik-shape-2"]);

    click(actionEl({ legacyIntelAction: "section", legacyIntelKind: "object", legacyIntelKey: "legacy-dik-shape-2" }));
    expect(calls.at(-1)).toEqual(["openSection", "legacy-dik-shape-2"]);
    click(actionEl({ legacyIntelAction: "calibrate", legacyIntelKind: "object", legacyIntelKey: "legacy-dik-shape-2" }));
    expect(calls.at(-1)).toEqual(["calibrate", "legacy-dik-shape-2"]);
    click(actionEl({ legacyIntelAction: "report", legacyIntelKind: "object", legacyIntelKey: "legacy-dik-shape-2" }));
    expect(calls.at(-1)).toEqual(["toggleReport", "legacy-dik-shape-2"]);

    // Yapı satırında "report" hedefin KANITLARINI ekler (sol panelin merged yolu)
    click(actionEl({ legacyIntelAction: "report", legacyIntelKind: "structure", legacyIntelKey: "legacy-target-1" }));
    expect(calls.at(-1)).toEqual(["toggleStructureReport", "legacy-target-1"]);
    click(actionEl({ legacyIntelAction: "inspect", legacyIntelKind: "structure", legacyIntelKey: "legacy-target-1" }));
    expect(calls.at(-1)).toEqual(["inspectStructure", "legacy-target-1"]);
    click(actionEl({ legacyIntelAction: "split", legacyIntelKind: "structure", legacyIntelKey: "legacy-target-1" }));
    expect(calls.at(-1)).toEqual(["splitStructure", "legacy-target-1"]);

    // Tür uyuşmazlığı ve bilinmeyen eylem sessizce yok sayılır (yanlış komut yok)
    const before = calls.length;
    click(actionEl({ legacyIntelAction: "split", legacyIntelKind: "object", legacyIntelKey: "legacy-dik-shape-2" }));
    click(actionEl({ legacyIntelAction: "yok", legacyIntelKind: "object", legacyIntelKey: "legacy-dik-shape-2" }));
    expect(calls.length).toBe(before);
  });

  it("dosya/etiket metnini HTML olarak kaçırır (satır biçimi kaçışsız basılmaz)", () => {
    const html = legacyIntelSummaryHtml({ stepCount: 1, detectionCount: 1, strongCount: 0, objects: [{ kindLabel: "<img>", shapeLabel: "elips", sourceLabel: "tahmini şekil", stepIndex: 1, stationM: 0, depthText: "derinlik belirsiz", confidencePct: 10, sigmaText: "σ belirsiz" }] }, { fileName: "<script>" });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img>");
    expect(html).toContain("&lt;script&gt;");
  });
});

/**
 * Sözleşme: bildirilen her eylemin bir KOMUT YUVASI vardır ve bağlanmayan
 * eylem sessizce ölmez. Davranış ölçülür (kaynak metni değil): yuva tablosu
 * tek kaynak olduğu için yeniden adlandırma testi kırmaz, ama eylem↔komut
 * uyuşmazlığı kırar.
 */
describe("legacyIntelPanel eylem ↔ komut sözleşmesi", () => {
  /** Bildirilen tüm eylemleri eksiksiz bağlanabilir komut kümesi. */
  function allSlots(calls = []) {
    return Object.fromEntries([...new Set(Object.values(LEGACY_INTEL_COMMAND_SLOTS).flatMap((slots) => Object.values(slots)))].map((slot) => [slot, (key) => calls.push([slot, key])]));
  }

  /** Tıklama köprüsünü kurar; eylem düğmesi tıklamasını taklit eder. */
  function bridge(commands, onUnbound) {
    const listeners = {};
    const group = { addEventListener: (type, fn) => { listeners[type] = fn; } };
    bindLegacyIntelReport({ ...commands, onUnbound, get: (id) => (id === "intel-legacy" ? group : null) });
    return (dataset) => listeners.click({
      target: { closest: (selector) => (selector === "[data-legacy-intel-action]" ? { dataset } : null) },
    });
  }

  it("bildirilen eylem listeleri yuva tablosundan türer (ikinci liste yok)", () => {
    expect(Object.keys(LEGACY_INTEL_COMMAND_SLOTS.object)).toEqual([...LEGACY_INTEL_ACTIONS.OBJECT]);
    expect(Object.keys(LEGACY_INTEL_COMMAND_SLOTS.structure)).toEqual([...LEGACY_INTEL_ACTIONS.STRUCTURE]);
    // Bağlanmamış küme: bildirilen HER eylem ölçülür (eksik komut gizlenmez).
    expect(legacyIntelUnboundActions({})).toHaveLength(LEGACY_INTEL_ACTIONS.OBJECT.length + LEGACY_INTEL_ACTIONS.STRUCTURE.length);
    expect(legacyIntelUnboundActions(allSlots())).toEqual([]);
  });

  it("tamamı bağlanınca hiçbir eylem komutsuz kalmaz; tıklama KENDİ komutuna ulaşır", () => {
    const calls = [];
    const unbound = [];
    const clickAction = bridge(allSlots(calls), (missing) => unbound.push(missing));
    expect(unbound).toEqual([]);
    clickAction({ legacyIntelAction: "section", legacyIntelKind: "object", legacyIntelKey: "legacy-dik-shape-2" });
    expect(calls.at(-1)).toEqual(["openSection", "legacy-dik-shape-2"]);
    clickAction({ legacyIntelAction: "calibrate", legacyIntelKind: "object", legacyIntelKey: "legacy-dik-shape-2" });
    expect(calls.at(-1)).toEqual(["calibrate", "legacy-dik-shape-2"]);
    clickAction({ legacyIntelAction: "report", legacyIntelKind: "structure", legacyIntelKey: "legacy-target-1" });
    expect(calls.at(-1)).toEqual(["toggleStructureReport", "legacy-target-1"]);
    clickAction({ legacyIntelAction: "split", legacyIntelKind: "structure", legacyIntelKey: "legacy-target-1" });
    expect(calls.at(-1)).toEqual(["splitStructure", "legacy-target-1"]);
  });

  it("komutu olmayan eylem sessizce ölmez: hem bağlamada hem tıklamada bildirilir, yanlış komut çağrılmaz", () => {
    const calls = [];
    const unbound = [];
    // Tek komut eksik: bağlama anında duyurulur, tıklamada da key ile bildirilir.
    const clickAction = bridge({ ...allSlots(calls), calibrate: null }, (missing) => unbound.push(missing));
    expect(unbound).toEqual([{ kind: "object", action: "calibrate", slot: "calibrate", key: null, at: "bind" }]);
    clickAction({ legacyIntelAction: "calibrate", legacyIntelKind: "object", legacyIntelKey: "legacy-dik-shape-2" });
    expect(unbound.at(-1)).toEqual({ kind: "object", action: "calibrate", slot: "calibrate", key: "legacy-dik-shape-2", at: "click" });
    expect(calls).toEqual([]);
    // Aynı bağlamada komutu OLAN eylemler çalışmaya devam eder.
    clickAction({ legacyIntelAction: "report", legacyIntelKind: "object", legacyIntelKey: "legacy-dik-shape-2" });
    expect(calls.at(-1)).toEqual(["toggleReport", "legacy-dik-shape-2"]);
  });

  it("aynı yuvaya iki kez bağlanmaz, stage'in yeniden kurduğu yuva düğümü bağlanır", () => {
    let binds = 0;
    const commands = allSlots();
    const makeGroup = () => ({ addEventListener: () => { binds += 1; } });
    const node = makeGroup();
    const get = (id) => (id === "intel-legacy" ? node : null);
    bindLegacyIntelReport({ ...commands, get });
    bindLegacyIntelReport({ ...commands, get });
    expect(binds).toBe(1);
    // Stage düzeni yuvayı yeniden kurarsa YENİ düğüm bağlanmalı (eski global
    // `_bound` bayrağı yüzünden listener'sız kalıyordu).
    const rebuilt = makeGroup();
    bindLegacyIntelReport({ ...commands, get: (id) => (id === "intel-legacy" ? rebuilt : null) });
    expect(binds).toBe(2);
  });
});
