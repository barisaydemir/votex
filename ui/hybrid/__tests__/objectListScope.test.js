import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import * as THREE from "three";
import { state } from "../../app/state.js";
import { createTierBuckets } from "../unifiedAnalysis.js";
import { tierKeyFor } from "../tierFilter.js";
import { contentBoxForWorld } from "../viewFit.js";
import {
  clearHybridStage,
  flushFrames,
  makeHybridStage,
  pendingFrames,
  preloadUnifiedPanel,
  resetFrames,
  restoreDomStubs,
} from "./helpers/headlessScene.js";

/**
 * objectListScope.test.js — HİBRİT sağ panelindeki OBJE LİSTESİNİN KAPSAMI ve
 * SIRASI panelin GERÇEK çıktısından ölçülür: `unifiedPanel.showResults` koşar,
 * `#unified-objects` / `#unified-stats` host'larının yazdığı HTML okunur.
 *
 * Neden gerekli: kural saf modülde testli (`objectSummary.hybridObjectRows`),
 * ama kullanıcının gördüğü şey panelin bu fonksiyonu DOĞRU kümeyle ve sınırsız
 * çağırmasıydı. Ölçüldü (0.4.292 öncesi): liste en fazla 6 satır yazıyor ve
 * zayıf (gürültü) kademesi hiç yazılmıyordu — operatör "yalnız belli objeler
 * yazıyor" diyordu. Sözleşme:
 *
 *   1. Hiçbir tespit gizlenmez: ELIC + CSV + füzyon satırlarının HEPSİ yazılır
 *      (zayıf kademe dahil) ve "+N obje daha" kırpma satırı ÇIKMAZ.
 *   2. Sıra en güçlüden en zayıfa: güçlü (ONAYLI) → orta (ADAY) → zayıf. ÖLÇÜLÜ
 *      ELIC/CSV satırları da kendi ölçümünden türeyen kademesiyle sıralanır
 *      (`sensitivity.measuredTier`); zayıf kademe, güveni %95 olsa bile SONDA
 *      durur.
 *   3. Başlık/sayaç gösterilen satırları sayar ve zayıf kademenin listede
 *      olduğunu söyler (eski "elendi" dili kalmaz).
 *   4. 3B sahnede çizilen işaretlerin NUMARA BÜTÇESİ (zayıf kademe) panelde
 *      dürüstçe yazılır: hepsi çizilir, bütçeyi aşan zayıf nokta numarasız
 *      ışık olur — liste yine hepsini yazar (son test: 31 satır + 25 numaralı +
 *      6 numarasız; nokta/işaret çiziminin kendisi `weakPointMarkers.test.js`).
 *   5. KADEME SÜZGECİ (güçlü/orta/zayıf) liste ile sahne için TEK karardır: bir
 *      kademe kapatılınca satırlar listeden, nesneler sahne görünümünden düşer
 *      ama SİLİNMEZ (mesh sahnede kalır), sayaç kaç tespitin gizlendiğini ve
 *      "hepsi listede" iddiasının artık geçerli olmadığını yazar. Son blok bunu
 *      panelin GERÇEK fonksiyonuyla (`unifiedPanel.toggleTierFilter`) ölçer.
 *   6. HASSASİYET ÇUBUĞU kademeleri CANLI tazeler
 *      (`unifiedPanel.refreshLiveTiers` — çubuğun `input` bağlayıcısının
 *      çağırdığı fonksiyon): liste + sahne kovası + sahne içi künye + özet
 *      sayaçları ANINDA döner, analiz TEKRAR KOŞMAZ, mesh silinmez, dünya
 *      konumu ve kadraj değişmez. Ölçülü satırlar ölçüm kanalından, füzyon
 *      tespitleri z-skor/alan kanalından yeniden türetilir; ONAYLI tespitler
 *      çubuktan MUAFTIR ve ölçümsüz satır "orta" varsayılanında kalır.
 *
 * Sınır (dürüstçe): odak/derinlik katmanı etkileşimi `depthLayerFocus.test.js`te
 * ölçülür; burada panelin yazdığı liste + sayaçlar ve harita işaret özeti ölçülür.
 */

/**
 * Panelin bu yolda YAZDIĞI host'lar. Bilinçli liste: 2D harita tuvali
 * (`unified-map-canvas`) burada DEĞİLDİR — o yol kendini kapatır (ölçüm
 * konusu obje listesidir, harita çizimi değil).
 */
const WRITABLE_IDS = new Set([
  "unified-results",
  "unified-objects",
  "unified-stats",
  "unified-edge-stats",
  "unified-cv-report",
  "unified-hints-list",
  "unified-hints-note",
  "unified-world-note",
  "unified-world-buttons",
  // Kademe süzgeci: butonlar ve sayaç notu panel tarafından basılır.
  "unified-tier-filter",
  "unified-tier-note",
]);

/** Sahte DOM düğümü — panel yalnız metin/HTML yazar, sorgularız. */
function makeSink(id) {
  return {
    id,
    innerHTML: "",
    textContent: "",
    value: "",
    hidden: false,
    style: {},
    dataset: {},
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    addEventListener() {},
    setAttribute() {},
    remove() {},
    contains: () => false,
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

let previousState = null;

// Panel ön yüklemesi — gerekçe/ölçüm: helpers/headlessScene.js → preloadUnifiedPanel.
const panel = await preloadUnifiedPanel();
// Rail de COLLECT'te çözülür: test gövdesinde `await import` kalmaz (yük
// altında 5 s'lik test sınırına vuruyordu — rapor §18).
const rail = await import("../../modules/rail.js");
// Katman görünürlüğü AKTİF sekmeye bağlıdır (`worldForModule`): sekme "hybrid"
// değilken `unifiedScene` görünmez olur ve harita işaretleri konmaz. Bağlam
// BURADA kurulur (hook değil, COLLECT): testler bu karara sıraya bakmadan
// güvenir ve 50 ms'lik hook bütçesine ilk `setModule` yükü binmez.
// `setModule` sekme damgasını `document.body.dataset`e yazar — stub'da gövde yok.
globalThis.document.body = { dataset: {} };
await rail.setModule("hybrid");

/**
 * DOM kurgusu DOSYA BAŞINDA BİR KEZ kurulur; hook'lar yalnız durumu sıfırlar.
 *
 * Gerekçe (ölçüldü): 25 yakıcı altında `beforeEach` p95 2,0 ms görüyordu ve
 * 50 ms bütçesinde tek bir zamanlama sapması `Hook timed out in 50ms`
 * üretiyordu (kapı aynı ayarda 3 koşumun 2'sinde kırmızıydı). Kurulumun
 * kendisi (installDomStubs + 11 sahte yuva + document sarmalı) HER testte
 * yeniden kuruluyordu; artık bir kez kuruluyor. Eşik (50 ms), faktör
 * (2,3417) ve hedef toplam yük DEĞİŞMEDİ — yalnız hook'un gerçek işi azaldı.
 *
 * Sızma kapıları `afterEach`te kapanır (kurulumun aksine ucuz iş): kalan kare
 * kuyruğu, kademe süzgeci modül kararı ve görünüm (`state.hybridWorld`) her
 * testten sonra geri alınır — testler SIRADAN bağımsız kalır.
 */
const nodes = new Map();
const sink = (id) => {
  if (!nodes.has(id)) nodes.set(id, makeSink(id));
  return nodes.get(id);
};
const baseDocument = globalThis.document;
const SCOPED_DOCUMENT = {
  ...baseDocument,
  getElementById: (id) => (WRITABLE_IDS.has(id) ? sink(id) : baseDocument.getElementById(id)),
  // `rail.setModule` modül değişimini body/documentElement damgasıyla duyurur.
  body: { dataset: {} },
  documentElement: { dataset: {} },
};
globalThis.__objectsHost = () => nodes.get("unified-objects") || null;
globalThis.__statsHost = () => nodes.get("unified-stats") || null;

/** Test başına değişen: yazılan yuvanın içeriği, sahne ve ölçülen `state` alanları. */
beforeEach(() => {
  for (const node of nodes.values()) {
    node.innerHTML = "";
    node.textContent = "";
    node.value = "";
  }
  // Panel modülleri tercihleri okur (`uiMemory`): disk belleği testler arası taşınmaz.
  globalThis.localStorage?.clear?.();
  globalThis.document = SCOPED_DOCUMENT;
  previousState = {
    surfaceState: state.surfaceState,
    csvStructures: state.csvStructures,
    hybridWorld: state.hybridWorld,
  };
  makeHybridStage({ width: 960, height: 540 });
});

afterEach(() => {
  // Bekleyen canlı tazleme varsa SENKRON tüket (kare koşmayı bekleme): sıkı
  // hook kapısında `flushFrames(4, …)` kare koşumu 50 ms bütçesini aştı (ölçüldü
  // 146 ms). `flushLiveTiers` bekleyen kareyi iptal eder ve değeri uygular.
  panel.flushLiveTiers();
  // Kademe süzgeci ve bekleyen canlı tazleme MODÜL durumudur (oturumlar arası
  // saklanır): sahne inmeden önce varsayılana döndürülür ki sonraki test
  // "hepsi görünür" varsayımına sıraya bakmadan güvenebilsin.
  const tiers = panel.tierFilterState();
  if (!tiers.confirmed || !tiers.candidate || !tiers.noise) panel.resetTierFilterToDefault();
  clearHybridStage();
  // Sahnesi indirilmiş bir kare bir sonraki testte koşmaz.
  resetFrames();
  if (previousState) {
    state.surfaceState = previousState.surfaceState;
    state.csvStructures = previousState.csvStructures;
    state.hybridWorld = previousState.hybridWorld;
  }
});

// Taklitler dosya boyunca kurulu kalır (hook maliyeti); dosya bitince geri alınır.
afterAll(() => {
  delete globalThis.__objectsHost;
  delete globalThis.__statsHost;
  restoreDomStubs();
});

// ── Ölçüm verisi ──
// Füzyon tespitleri KARIŞIK sırada verilir: liste kendi güç sırasını kurmalı.
const FUSION = Object.freeze([
  { type: "metal", x: 1, y: -2, z: 1, depth: 2, depthKnown: true, confidence: 0.95, zScore: 1.1, tier: "noise", widthM: 1.5, lengthM: 1.5 },
  { type: "tunnel", x: 2, y: -3, z: 2, depth: 3, depthKnown: true, confidence: 0.6, zScore: 2.0, tier: "candidate", widthM: 1.4, lengthM: 6 },
  { type: "void", x: 3, y: -4, z: 3, depth: 4, depthKnown: true, confidence: 0.7, zScore: 1.3, tier: "noise", widthM: 1, lengthM: 1 },
  { type: "chamber", x: 4, y: -2, z: 4, depth: 2, depthKnown: true, confidence: 0.4, zScore: 3.1, tier: "confirmed", widthM: 2, lengthM: 2 },
  { type: "water", x: 5, y: -3.5, z: 5, depth: 3.5, depthKnown: true, confidence: 0.5, zScore: 1.2, tier: "noise", widthM: 1, lengthM: 1 },
]);

const ELIC_SHAFT = Object.freeze({ kind: "shaft", widthM: 1.7, lengthM: 1.7, topFromSurfaceM: 1, confidence: 0.5 });
const CSV_CHAMBER = Object.freeze({ topFromSurfaceM: 2.5, widthM: 4, lengthM: 3, strength: 0.9 });

const RESULT = Object.freeze({
  imageGrid: [],
  fusionGrid: [],
  gridRes: 32,
  displayRange: 500,
  imageStats: { filledCells: 12, matchRate: 0.5, gridRes: 32 },
  edgeAnalysis: null,
  depthResult: { stats: { depthMin: 1, depthMax: 5, avgDepth: 3 } },
  structures: FUSION.filter((s) => s.tier !== "noise"),
  tieredStructures: FUSION,
  tierCounts: { confirmed: 1, candidate: 1, noise: 3, kept: 2 },
  frameWidthM: 30,
  frameLengthM: 20,
  frameDepthM: 10,
  hints: [],
  surfaceLabel: null,
  elapsed: 12,
});

/** Panelin bastığı `.obj-row` metinleri, listenin sırasıyla. */
function rowTexts(html) {
  // Satır sınıfı bağımsız kırmızıda `obj-row obj-row-independent` olur —
  // "class=obj-row" ile birebir eşleşen desen o satırı SESSİZCE atlardı.
  return [...String(html).matchAll(/class="obj-row[^"]*"[^>]*>(.*?)<\/button>/g)].map((m) => m[1]);
}

/** Satırın güç sözcüğü (kademe etiketi); kanıtı okunamamış satır "ölçülü". */
function strengthOf(text) {
  if (text.includes("· zayıf")) return "zayıf";
  if (text.includes("· güçlü")) return "güçlü";
  if (text.includes("· orta")) return "orta";
  return "ölçülü";
}

function runAnalysis() {
  state.surfaceState = { structures: { chambers: [ELIC_SHAFT] } };
  state.csvStructures = { chambers: [CSV_CHAMBER] };
  // `allStructures`: füzyon sayaçları CANLI yüzdeden bu listeden türetilir.
  panel.showResults({ ...RESULT, allStructures: FUSION });
  return { objects: globalThis.__objectsHost().innerHTML, stats: globalThis.__statsHost().innerHTML };
}

describe("HİBRİT obje listesi — kapsam ve güç sırası", () => {
  it("ELIC + CSV + füzyon satırlarının HEPSİNİ yazar (kırpma satırı yok)", () => {
    const { objects } = runAnalysis();
    const rows = rowTexts(objects);
    expect(rows).toHaveLength(7);
    expect(objects).not.toContain("obje daha");
    // Kaynak dağılımı satırların tamamını kapsar (hiçbiri düşmez); sıra
    // görünen satır sırasını izler (güçlü → orta → zayıf).
    expect(objects).toContain("kaynak: füzyon 5 · ELIC 1 · CSV 1");
  });

  it("en güçlüden en zayıfa sıralar — zayıf kademe %95 güvende bile sonda", () => {
    const { objects } = runAnalysis();
    const rows = rowTexts(objects);
    // BOŞLUK satırı DEĞER taşımaz (structureTiers.valueMeasured): güç sözcüğü ve
    // güven yüzdesi yazılmaz, sıralamada en sonda durur — "ölçülü" bunu söyler.
    expect(rows.map(strengthOf)).toEqual(["güçlü", "orta", "orta", "zayıf", "zayıf", "zayıf", "ölçülü"]);
    // Numaralar listeyi izler (işaret/kart aynı dili konuşur).
    expect(rows[0].startsWith("1 · ODA")).toBe(true);
    expect(rows[0]).toContain("güçlü · füzyon");
    // Ölçülü ELIC satırı kendi ölçümünden türeyen kademeyi taşır (güven 0.5 → orta)
    expect(rows[2]).toContain("%50 güven · orta · ELIC");
    expect(rows[4].startsWith("5 · SU")).toBe(true);
    expect(rows[4]).toContain("%50 güven · zayıf · füzyon");
    // CSV satırı da ölçülen dilim şiddetinden: 0.9 / confirmedZ(2) → %45 → zayıf
    expect(rows[5].startsWith("6 · ODA")).toBe(true);
    expect(rows[5]).toContain("%45 güven · zayıf · CSV");
    // BOŞLUK: ölçü + derinlik yazılır, DEĞER (güven yüzdesi / güç sözcüğü) yazılmaz.
    expect(rows[6].startsWith("7 · BOŞLUK")).toBe(true);
    expect(rows[6]).toContain("1.0 × 1.0 m");
    expect(rows[6]).not.toContain("güven");
    expect(rows[6]).not.toMatch(/· (güçlü|orta|zayıf)/);
    // En zayıf satırlar en yüksek güvenli olandan sonra gelir: sıra kademeye göre.
    expect(rows.findIndex((r) => r.includes("%95 güven"))).toBeGreaterThan(rows.findIndex((r) => r.includes("%40 güven")));
  });

  it("bağımsız kırmızı satırı ayrı sınıf/etiketle yazılır; sayaç 'metal · bağımsız' der", () => {
    // `validate.rs` → `red_orphan_measured`: host'u geri çekilen metal listede
    // KALIR ama host'lu metalle aynı görsel dili kullanmaz.
    state.surfaceState = {
      structures: {
        metals: [
          {
            cx: 0.3,
            cy: 0.5,
            widthM: 1.2,
            lengthM: 0.9,
            depthFromSurfaceM: 2,
            confidence: 0.7,
            insideChamber: false,
            hostKind: "",
            evidence: { reasons: ["red_metal", "morphology:diffuse"] },
            geometry: { method: "red_orphan_measured", label: "Demir ve Oksitlenme · bağımsız (host yok)" },
          },
          {
            cx: 0.6,
            cy: 0.5,
            widthM: 1.2,
            lengthM: 0.9,
            depthFromSurfaceM: 2,
            confidence: 0.7,
            insideChamber: true,
            hostKind: "room",
            evidence: { reasons: ["red_metal", "morphology:diffuse"] },
            geometry: { method: "red_metal", label: "… · room içi" },
          },
        ],
      },
    };
    state.csvStructures = null;
    panel.showResults({ ...RESULT, structures: [], allStructures: [], tieredStructures: [], sensitivityPercent: 50 });
    const objects = globalThis.__objectsHost().innerHTML;
    expect(objects).toContain('class="obj-row obj-row-independent"');
    const rows = rowTexts(objects);
    expect(rows).toHaveLength(2);
    expect(rows.some((r) => r.includes("BAĞIMSIZ KIRMIZI ANOMALİ"))).toBe(true);
    expect(rows.some((r) => r.includes("· METAL ·"))).toBe(true);
    expect(objects).toContain("2 obje · 1 metal · 1 bağımsız");
  });

  it("panel, ANALİZİN çözdüğü hassasiyeti okur — ölçülü satırın kademesi kayar", () => {
    // Analiz yüzdesi sonucun içinde gelir (slider ikinci kez okunmaz): aynı
    // ELIC yapısı %0'da zayıf, %50'de orta olur — liste sahneyle aynı kararı okur.
    state.surfaceState = { structures: { chambers: [ELIC_SHAFT] } };
    state.csvStructures = null;
    panel.showResults({ ...RESULT, tieredStructures: [], structures: [], sensitivityPercent: 0 });
    let rows = rowTexts(globalThis.__objectsHost().innerHTML);
    expect(strengthOf(rows[0])).toBe("zayıf");

    state.surfaceState = { structures: { chambers: [ELIC_SHAFT] } };
    panel.showResults({ ...RESULT, tieredStructures: [], structures: [], sensitivityPercent: 50 });
    rows = rowTexts(globalThis.__objectsHost().innerHTML);
    expect(strengthOf(rows[0])).toBe("orta");
  });

  it("başlık ve sayaç gösterilenin tamamını sayar, 'elendi' dili kalmaz", () => {
    const { objects, stats } = runAnalysis();
    expect(objects).toContain("7 obje · 3 oda · 1 tünel · 1 metal · 1 boşluk · 1 su");
    // Füzyon kırılımı CANLI kuraldan (z-skor + güven/alan, %50): metal (0.95 güven)
    // ve tünel (z 2.0) ile oda (z 3.1) ONAYLI; boşluk (0.7) ve su (0.5) aday.
    expect(stats).toContain("7 tespit (hepsi listede ve sahnede) · füzyon kademeleri: 3 ●güçlü · 2 ◌orta · 0 zayıf");
    expect(stats).not.toContain("elendi");
    expect(objects).not.toContain("elendi");
  });

  it("büyük zayıf alanı KIRPMAZ; numara bütçesini harita özetinde dürüstçe söyler", () => {
    // Sahnede çizilmiş tespitler: harita işaretleri yalnız ÇİZİLEN nesneye konur.
    const weak = Array.from({ length: 30 }, (_, i) => ({
      type: "metal",
      x: i % 5,
      y: -3,
      z: -i % 5,
      depth: 3,
      depthKnown: true,
      confidence: 0.2,
      zScore: 1.2,
      tier: "noise",
      widthM: 1,
      lengthM: 1,
    }));
    const strong = { type: "chamber", x: 0, y: -2, z: 0, depth: 2, depthKnown: true, confidence: 0.4, zScore: 3.1, tier: "confirmed", widthM: 2, lengthM: 2 };
    const fusion = [strong, ...weak];
    const group = new THREE.Group();
    group.name = "unifiedScene";
    group.userData.votexLayer = "hybrid";
    for (const det of fusion) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
      mesh.userData = { structure: det, drawn: det };
      group.add(mesh);
    }
    state.scene.add(group);

    state.surfaceState = null;
    state.csvStructures = null;
    panel.showResults({
      ...RESULT,
      structures: [strong],
      tieredStructures: fusion,
      tierCounts: { confirmed: 1, candidate: 0, noise: 30, kept: 1 },
    });

    const objects = globalThis.__objectsHost().innerHTML;
    const rows = rowTexts(objects);
    // Liste sınırsız: 31 zayıfın hepsi satır (kırpma satırı yok)
    expect(rows).toHaveLength(31);
    expect(objects).not.toContain("obje daha");
    // Harita: hepsi çizildi, numaralar bütçeli (1 güçlü + 24 zayıf numaralı, 6 ışık)
    expect(objects).toContain("3B haritada 31 hedef işaretli · 25 numaralı · 6 zayıf nokta numarasız");
    expect(objects).not.toContain("tanesi 3B'de çizilmiyor");
  });
});

describe("hassasiyet çubuğu — kademeler canlı tazelenir (analiz koşmaz)", () => {
  /**
   * Füzyon tespitleri: kademeleri ÜRETİMDEKİ gibi `tierDetection` ile TUTARLI
   * (sahnedeki `tieredStructures` analiz anında `annotateTiers` ile kademelenir).
   *   · ODA: z 3.1 ≥ confirmedZ → ONAYLI (çubuktan MUAF, asla düşmez)
   *   · TÜNEL: güven 0.5 + alan 200 → %50'de aday, %0'da (min güven 0.8) gürültü
   *   · METAL: güven 0.2 + alan 20 → %50'de gürültü, %100'de (min güven/alan
   *     0.15/15) aday
   */
   // Canlı tazeleme kademeyi NESNENİN üzerine yazar (üretimde de öyle: sahne
   // mesh'i ve satır ref'i aynı nesnedir) — bu yüzden fixture her testte
   // SIFIRDAN üretilir, paylaşılan bir dizi kullanılmaz.
  const liveFusion = () => [
    { type: "chamber", x: 0, y: -2, z: 0, depth: 2, depthKnown: true, confidence: 0.4, zScore: 3.1, area: 900, widthM: 2, lengthM: 2, tier: "confirmed" },
    { type: "tunnel", x: 2, y: -3, z: 1, depth: 3, depthKnown: true, confidence: 0.5, zScore: 1.2, area: 200, widthM: 1.4, lengthM: 6, tier: "candidate" },
    { type: "metal", x: 3, y: -2, z: 2, depth: 1, depthKnown: true, confidence: 0.2, zScore: 0.9, area: 20, widthM: 1, lengthM: 1, tier: "noise" },
  ];

  /**
   * Sahneyi GERÇEK kova yapısıyla kur: her tespit `userData.structure` olarak
   * SATIRIN ref'ini taşır (panel mesh'i referansla bulur).
   */
  function buildScene(refs, fusionList = []) {
    const group = new THREE.Group();
    group.name = "unifiedScene";
    group.userData.votexLayer = "hybrid";
    const buckets = createTierBuckets(group);
    for (const det of fusionList) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
      mesh.userData = { structure: det, drawn: det };
      buckets[tierKeyFor(det)].add(mesh);
    }
    for (const ref of refs) {
      const drawn = { ...ref, source: "ELIC" };
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
      mesh.position.set(1, -2, 3);
      mesh.userData = { structure: ref, drawn };
      buckets[tierKeyFor(drawn)].add(mesh);
    }
    state.scene.add(group);
    return buckets;
  }

  /** Analiz sonucu: yalnız ÖLÇÜLÜ ELIC yapısı (füzyon tespiti yok). */
  function runElicAnalysis(sensitivityPercent = 50) {
    state.surfaceState = { structures: { chambers: [ELIC_SHAFT] } };
    state.csvStructures = null;
    panel.showResults({ ...RESULT, structures: [], allStructures: [], tieredStructures: [], sensitivityPercent });
  }

  const rowOf = (list, needle) => list.find((r) => r.includes(needle));

  it("çubuk %0'a çekilince ölçülü satır ve sahne kovası birlikte kayar", () => {
    const buckets = buildScene([ELIC_SHAFT]);
    runElicAnalysis(50);
    const before = rowTexts(globalThis.__objectsHost().innerHTML);
    // Başlangıç: güven 0.5 → %50 eşiklerinde "orta".
    expect(strengthOf(rowOf(before, "ELIC"))).toBe("orta");
    const mesh = buckets.candidate.children.find((c) => c.userData?.structure === ELIC_SHAFT);
    expect(Boolean(mesh)).toBe(true);
    const world = mesh.getWorldPosition(new THREE.Vector3());
    const cameraBefore = state.camera.position.clone();
    const meshCount = () => state.scene.getObjectByName("unifiedTier:noise").children.length
      + state.scene.getObjectByName("unifiedTier:candidate").children.length
      + state.scene.getObjectByName("unifiedTier:confirmed").children.length;
    const totalBefore = meshCount();

    const info = panel.refreshLiveTiers(0);

    // Liste ANINDA döndü; satır kümesi aynı (yalnız kademe değişti).
    const after = rowTexts(globalThis.__objectsHost().innerHTML);
    expect(after).toHaveLength(before.length);
    expect(strengthOf(rowOf(after, "ELIC"))).toBe("zayıf");
    // Sahne: aynı mesh yeni kovada, konumu ve kadraj sabit, hiçbir şey silinmedi.
    // (Taşıma yalnız bu tespitle sınırlı değil: füzyon tespitleri de kayabilir.)
    expect(info.moved).toBeGreaterThanOrEqual(1);
    expect(info.scanned).toBeGreaterThanOrEqual(1);
    expect(buckets.noise.children.find((c) => c.userData?.structure === ELIC_SHAFT)).toBe(mesh);
    expect(buckets.candidate.children.some((c) => c.userData?.structure === ELIC_SHAFT)).toBe(false);
    expect(mesh.getWorldPosition(new THREE.Vector3()).distanceTo(world)).toBe(0);
    expect(state.camera.position.distanceTo(cameraBefore)).toBe(0);
    expect(meshCount()).toBe(totalBefore);
    // Süzgeç tercihi korunur: kapatılan kademe kapalı kalır.
    panel.toggleTierFilter("noise");
    panel.refreshLiveTiers(0);
    expect(buckets.noise.visible).toBe(false);
  });

  it("sahne içi kademe künyesi ve özet sayaçları çubukla birlikte döner", () => {
    const fusion = liveFusion();
    buildScene([ELIC_SHAFT], fusion);
    state.surfaceState = { structures: { chambers: [ELIC_SHAFT] } };
    state.csvStructures = null;
    panel.showResults({
      ...RESULT,
      structures: fusion,
      allStructures: fusion,
      tieredStructures: fusion,
      sensitivityPercent: 50,
    });
    const badgeLines = () => state.scene.getObjectByName("hybridTierFilterBadge")
      ?.children.find((c) => c.isSprite)?.userData.lines;

    panel.refreshLiveTiers(0);
    // %0: min güven 0.8 / min alan 250 → ölçülü yapı ve aday füzyon tespitleri
    // zayıfa kayar; ONAYLI ODA çubuktan MUAF olduğu için güçlü kalır.
    expect(badgeLines()[1]).toBe("● güçlü 1 · ◌ orta 0 · · zayıf 3");
    // Özet satırındaki füzyon kırılımı da CANLI yüzdeden gelir (analiz anının
    // donmuş sayısı listeyle çelişmez).
    expect(globalThis.__statsHost().innerHTML).toContain("füzyon kademeleri: 1 ●güçlü · 0 ◌orta · 2 zayıf");

    panel.refreshLiveTiers(100);

    expect(badgeLines()[1]).toBe("● güçlü 1 · ◌ orta 3 · · zayıf 0");
    expect(globalThis.__statsHost().innerHTML).toContain("füzyon kademeleri: 1 ●güçlü · 2 ◌orta · 0 zayıf");
  });

  it("füzyon tespitleri z-skor/alan kanalından canlı kayar; ONAYLI çubuktan MUAF", () => {
    const fusion = liveFusion();
    const buckets = buildScene([], fusion);
    state.surfaceState = null;
    state.csvStructures = null;
    panel.showResults({
      ...RESULT,
      structures: fusion,
      allStructures: fusion,
      tieredStructures: fusion,
      sensitivityPercent: 50,
    });
    const tierOf = (label) => strengthOf(rowOf(rowTexts(globalThis.__objectsHost().innerHTML), label));
    const meshOf = (bucket, det) => buckets[bucket].children.find((c) => c.userData?.structure === det);
    const [oda, tunel, metal] = fusion;

    // %50: güven 0.5 + alan 200 aday, güven 0.2 + alan 20 gürültü.
    panel.refreshLiveTiers(50);
    expect([tierOf("ODA"), tierOf("TÜNEL"), tierOf("METAL")]).toEqual(["güçlü", "orta", "zayıf"]);
    const tunnelMesh = meshOf("candidate", tunel);
    const metalMesh = meshOf("noise", metal);
    const odaMesh = meshOf("confirmed", oda);
    expect(Boolean(tunnelMesh) && Boolean(metalMesh) && Boolean(odaMesh)).toBe(true);
    const worlds = [tunnelMesh, metalMesh].map((m) => m.getWorldPosition(new THREE.Vector3()));
    const cameraBefore = state.camera.position.clone();

    panel.refreshLiveTiers(0); // min güven 0.8 / min alan 250

    expect([tierOf("ODA"), tierOf("TÜNEL"), tierOf("METAL")]).toEqual(["güçlü", "zayıf", "zayıf"]);
    // Sahne kovaları listeden ayrı düşmez; ONAYLI mesh yerinde kalır.
    expect(meshOf("noise", tunel)).toBe(tunnelMesh);
    expect(meshOf("confirmed", oda)).toBe(odaMesh);

    panel.refreshLiveTiers(100); // min güven 0.15 / min alan 15

    expect([tierOf("ODA"), tierOf("TÜNEL"), tierOf("METAL")]).toEqual(["güçlü", "orta", "orta"]);
    expect(meshOf("candidate", metal)).toBe(metalMesh);
    expect(meshOf("confirmed", oda)).toBe(odaMesh);
    // Taşıma konumu ve kadrajı bozmaz (iki tespitin dünya konumu sabit).
    expect(tunnelMesh.getWorldPosition(new THREE.Vector3()).distanceTo(worlds[0])).toBe(0);
    expect(metalMesh.getWorldPosition(new THREE.Vector3()).distanceTo(worlds[1])).toBe(0);
    expect(state.camera.position.distanceTo(cameraBefore)).toBe(0);
  });

  it("ölçümsüz satır çubuktan bağımsız \"orta\" kalır (kanıt yok → uydurma kademe yok)", () => {
    const NO_EVIDENCE = { kind: "room", widthM: 2, lengthM: 2 };
    const fusion = liveFusion();
    state.surfaceState = { structures: { chambers: [NO_EVIDENCE] } };
    state.csvStructures = null;
    buildScene([NO_EVIDENCE], fusion);
    panel.showResults({
      ...RESULT,
      structures: fusion,
      allStructures: fusion,
      tieredStructures: fusion,
      sensitivityPercent: 50,
    });

    const buckets = state.scene.getObjectByName("unifiedTiers");
    const meshOf = (key) => buckets.getObjectByName(`unifiedTier:${key}`).children
      .find((c) => c.userData?.structure === NO_EVIDENCE);

    panel.refreshLiveTiers(0);
    const at0 = rowOf(rowTexts(globalThis.__objectsHost().innerHTML), "ELIC");
    panel.refreshLiveTiers(100);
    const at100 = rowOf(rowTexts(globalThis.__objectsHost().innerHTML), "ELIC");

    // Liste kanıtı olmayan satıra kademe sözcüğü YAZMAZ (uydurma kademe yok)...
    expect(strengthOf(at0)).toBe("ölçülü");
    expect(strengthOf(at100)).toBe("ölçülü");
    // ...ama süzgeç/kovа eşlemesi onu "orta" okur ve çubuk bunu değiştirmez.
    expect(meshOf("candidate")).toBeTruthy();
    expect(meshOf("noise")).toBeFalsy();
    expect(meshOf("confirmed")).toBeFalsy();
  });

  it("hızlı sürükleme: kare başına TEK tazeleme koşar, en son değer kaybolmaz", () => {
    const fusion = liveFusion();
    buildScene([], fusion);
    state.surfaceState = null;
    state.csvStructures = null;
    panel.showResults({
      ...RESULT,
      structures: fusion,
      allStructures: fusion,
      tieredStructures: fusion,
      sensitivityPercent: 50,
    });

    // Tazelemeyi SAY: her tazeleme `#unified-objects`i BİR kez yazar (satır basımı).
    const host = globalThis.__objectsHost();
    let writes = 0;
    let html = "";
    Object.defineProperty(host, "innerHTML", {
      get: () => html,
      set: (v) => { writes += 1; html = String(v); },
      configurable: true,
    });
    const tierOf = (label) => {
      const row = rowTexts(html).find((t) => t.includes(label));
      return row ? strengthOf(row) : null;
    };

    // Kare kuyruğu taban çizgisi (sahne kendi karesini de kuyruğa koymuş olabilir).
    const base = pendingFrames();

    // Hızlı sürükleme: DÖRT olay kareye sıkışır → TEK kare kurulur.
    expect(panel.scheduleLiveTiers(10)).toBe(true);
    expect(pendingFrames()).toBe(base + 1);
    expect(panel.scheduleLiveTiers(60)).toBe(false);
    expect(panel.scheduleLiveTiers(100)).toBe(false);
    expect(panel.scheduleLiveTiers(100)).toBe(false);
    expect(pendingFrames()).toBe(base + 1); // dört olay → tek kare

    flushFrames(4);

    // Tek tazeleme koştu ve EN SON değeri (%100) uyguladı: TÜNEL/METAL aday.
    expect(writes).toBe(1);
    expect([tierOf("ODA"), tierOf("TÜNEL"), tierOf("METAL")]).toEqual(["güçlü", "orta", "orta"]);

    // Trailing: sürüklemenin SON değeri bir sonraki karede uygulanır (kaybolmaz).
    panel.scheduleLiveTiers(0);
    flushFrames(4);
    expect(writes).toBe(2);
    expect([tierOf("ODA"), tierOf("TÜNEL"), tierOf("METAL")]).toEqual(["güçlü", "zayıf", "zayıf"]);

    // Boşa iş yok: bekleyen değer yokken fazladan kare koşmaz.
    flushFrames(4);
    expect(writes).toBe(2);
    // Sayan erişimci ortak yuvada kalmasın (sıradaki test yazarken saymasın).
    delete host.innerHTML;
  });

  it("kademe süzgeci bekleyen tazlemeyi ÖNCE uygular — sayaç eski kademeyi okumaz", () => {
    const fusion = liveFusion();
    buildScene([], fusion);
    state.surfaceState = null;
    state.csvStructures = null;
    panel.showResults({ ...RESULT, structures: fusion, allStructures: fusion, tieredStructures: fusion, sensitivityPercent: 50 });
    const noteText = () => globalThis.document.getElementById("unified-tier-note").textContent;

    // %50: bir zayıf var. Çubuk %100'e çekildi ama kare HENÜZ koşmadı.
    panel.scheduleLiveTiers(100);

    panel.toggleTierFilter("noise");

    // Süzgeç kararı, bekleyen tazleme UYGULANDIKTAN sonra verildi: %100'de zayıf
    // kalmadığı için "zayıf 1 gizli" DEĞİL "hiçbir kademe süzülmüyor" yazılır.
    expect(noteText()).toContain("Hiçbir kademe süzülmüyor");
    expect(noteText()).not.toContain("gizli");
    // Bekleyen iş tükendi: ikinci bir tazleme kurulmaz.
    expect(panel.flushLiveTiers()).toBe(false);
  });

  it("görünüm değişimi bekleyen tazlemeyi ÖNCE uygular — mesh'ler eski kovada kalmaz", () => {
    const fusion = liveFusion();
    const buckets = buildScene([], fusion);
    state.surfaceState = null;
    state.csvStructures = null;
    panel.showResults({ ...RESULT, structures: fusion, allStructures: fusion, tieredStructures: fusion, sensitivityPercent: 50 });
    const metal = fusion[2];
    const inBucket = (key) => buckets[key].children.some((c) => c.userData?.structure === metal);
    expect(inBucket("noise")).toBe(true);

    // %100'de METAL aday olur ama kare beklemede; görünüm O SIRADA değiştiriliyor.
    panel.scheduleLiveTiers(100);
    panel.setHybridWorld("csv", { frame: false });

    // Bekleyen tazleme görünümden ÖNCE uygulandı: mesh yeni kovada.
    expect(inBucket("candidate")).toBe(true);
    expect(inBucket("noise")).toBe(false);
    expect(panel.flushLiveTiers()).toBe(false);
  });

  it("obje satırı tıklaması bekleyen tazlemeyi ÖNCE uygular; satır KİMLİKLE bulunur", () => {
    // Sıralama KAYMASI kurgusu (sıra anahtarı: kademe → GÜVEN → z):
    //   %50:  A aday (güven 0.5) index 0 · B gürültü (alanı 50 < min alan 133)
    //   %100: ikisi de aday; B'nin güveni (0.7) yüksek olduğu için index 0'a çıkar.
    const A = { type: "chamber", confidence: 0.5, area: 200, zScore: 0.5, widthM: 2, lengthM: 2, depth: 2, depthKnown: true, tier: "candidate" };
    const B = { type: "tunnel", confidence: 0.7, area: 50, zScore: 0.3, widthM: 1.4, lengthM: 6, depth: 3, depthKnown: true, tier: "noise" };
    const fusion = [A, B];
    const buckets = buildScene([], fusion);
    state.surfaceState = null;
    state.csvStructures = null;
    panel.showResults({ ...RESULT, structures: fusion, allStructures: fusion, tieredStructures: fusion, sensitivityPercent: 50 });
    const rowsNow = () => rowTexts(globalThis.__objectsHost().innerHTML);

    // Operatörün GÖRDÜĞÜ liste: index 1 = B (zayıf).
    expect(rowsNow()).toHaveLength(2);
    expect(strengthOf(rowsNow()[1])).toBe("zayıf");

    // Çubuk %100'e çekildi, kare HENÜZ koşmadı; operatör o sırada satıra tıklıyor.
    panel.scheduleLiveTiers(100);
    const res = panel.activateObjectRow({ dataset: { objIdx: "1" } });

    expect(res.applied).toBe(true);            // tıklamadan ÖNCE tazelendi
    expect(res.row.ref).toBe(B);               // kimlik korundu (indeks kaydı)
    expect(res.index).toBe(0);                 // B taze listede 0. sıraya çıktı
    expect(strengthOf(rowsNow()[res.index])).toBe("orta");
    expect(buckets.candidate.children.some((c) => c.userData?.structure === B)).toBe(true);
    expect(panel.flushLiveTiers()).toBe(false);
  });
});

describe("HİBRİT kademe süzgeci — liste ve sahne TEK karardan süzer", () => {
  /**
   * Sahneyi GERÇEK kademe kovalarıyla kur: tespitler ait oldukları kovaya
   * girer (kural `tierFilter.tierKeyFor`), mesh'ler sahnede kalır.
   */
  function buildScene(detections) {
    const group = new THREE.Group();
    group.name = "unifiedScene";
    group.userData.votexLayer = "hybrid";
    const buckets = createTierBuckets(group);
    for (const det of detections) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
      mesh.userData = { structure: det, drawn: det };
      buckets[tierKeyFor(det)].add(mesh);
    }
    state.scene.add(group);
    return buckets;
  }

  /** Füzyon tespitleri SAHNEDE ÇİZİLEN kümenin kendisidir (kopya yok). */
  function runFusionOnly() {
    state.surfaceState = null;
    state.csvStructures = null;
    const buckets = buildScene(FUSION);
    panel.showResults({ ...RESULT, structures: FUSION.filter((s) => s.tier !== "noise"), tieredStructures: FUSION });
    return buckets;
  }

  /**
   * Kademe kararını istenen duruma getir.
   *
   * Karar modül ömürlü bir durumdur (ayrıca oturumlar arası saklanır:
   * `rememberTierFilter`): testler önceki senaryonun bıraktığı karara bağlı
   * kalmamalı — karar `tierFilterState`ten okunur.
   */
  function setTiers(target) {
    const current = panel.tierFilterState();
    for (const key of Object.keys(target)) {
      if (current[key] !== target[key]) panel.toggleTierFilter(key);
    }
    expect(panel.tierFilterState()).toMatchObject(target);
  }

  it("kapatılan kademe listeden ve sahneden düşer ama SİLİNMEZ; sayaç dürüst kalır", () => {
    const buckets = runFusionOnly();
    setTiers({ confirmed: true, candidate: true, noise: true });
    const cameraBefore = state.camera.position.clone();
    expect(rowTexts(globalThis.__objectsHost().innerHTML)).toHaveLength(5);

    panel.toggleTierFilter("noise");

    const objects = globalThis.__objectsHost().innerHTML;
    const stats = globalThis.__statsHost().innerHTML;
    const rows = rowTexts(objects);
    // Liste yalnız açık kademeleri yazar.
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => !r.includes("zayıf"))).toBe(true);
    expect(objects).toContain("2 obje · 1 oda · 1 tünel");
    // Sayaç NEYİN gizlendiğini ve silinmediğini söyler.
    expect(objects).toContain("zayıf 3 gizli · 2/5 gösteriliyor");
    expect(objects).toContain("hiçbiri silinmedi, veride duruyor");
    expect(objects).not.toContain("hepsi listede");
    expect(stats).toContain("5 tespit · 2 listede ve sahnede · süzülen: zayıf 3");
    // Sahne: yalnız kademe GRUBU görünmez oldu, mesh'ler yerinde (silme yok).
    expect(buckets.noise.visible).toBe(false);
    expect(buckets.confirmed.visible).toBe(true);
    expect(buckets.candidate.visible).toBe(true);
    expect(buckets.noise.children).toHaveLength(3);
    // İşaretler yalnız ÇİZİLEN hedeflere konur (liste ↔ sahne birebir).
    expect(objects).toContain("3B haritada 2 hedef işaretli (#1–#2)");
    // Kadraj kıpırdamaz: kademe kovaları katman kökünün içindedir.
    expect(state.camera.position.distanceTo(cameraBefore)).toBe(0);
    // SAHNE İÇİ kademe künyesi panelin sayacıyla AYNI sayıları yazar: operatör
    // 3B'ye bakarken kaç tespitin gizlendiğini yan paneli okumadan görür.
    const badge = state.scene.getObjectByName("hybridTierFilterBadge");
    expect(badge).toBeTruthy();
    expect(badge.userData.fitExclude).toBe(true);
    const plate = badge.children.find((child) => child.isSprite);
    expect(plate.userData.lines[1]).toBe("● güçlü 1 · ◌ orta 1 · · zayıf 3");
    expect(plate.userData.lines[2]).toBe("zayıf 3 gizli · 2/5 sahnede (silinmedi)");
    expect(plate.userData.tierTotal).toBe(5);
    expect(plate.userData.tierVisible).toBe(2);
    // Kameraya bağlı plaka kadraj GİRDİSİ DEĞİLDİR: kutu, plaka çıkarılınca
    // DEĞİŞMEZ (yoksa kamera→plaka→kutu→kamera döngüsü zoom/çeyrek ayarını ezerdi).
    const withBadge = contentBoxForWorld(state.scene, "hybrid");
    state.scene.remove(badge);
    const withoutBadge = contentBoxForWorld(state.scene, "hybrid");
    state.scene.add(badge);
    expect(withBadge.max.distanceTo(withoutBadge.max)).toBeCloseTo(0, 9);
    expect(withBadge.min.distanceTo(withoutBadge.min)).toBeCloseTo(0, 9);
  });

  it("kademe geri açılınca satırlar ve sahne geri gelir (süzgeç silmedi)", () => {
    const buckets = runFusionOnly();
    setTiers({ confirmed: true, candidate: true, noise: false });
    expect(rowTexts(globalThis.__objectsHost().innerHTML)).toHaveLength(2);
    panel.toggleTierFilter("noise");

    const objects = globalThis.__objectsHost().innerHTML;
    expect(rowTexts(objects)).toHaveLength(5);
    expect(objects).toContain("Hiçbir kademe süzülmüyor — 5 tespitin hepsi listede ve 3B sahnede.");
    expect(buckets.noise.visible).toBe(true);
    expect(buckets.noise.children).toHaveLength(3);
  });

  it("hepsi kapatılırsa 'obje yok' DEMEZ — kaç tespitin gizli olduğunu söyler", () => {
    runFusionOnly();
    setTiers({ confirmed: false, candidate: false, noise: false });

    const objects = globalThis.__objectsHost().innerHTML;
    const stats = globalThis.__statsHost().innerHTML;
    expect(rowTexts(objects)).toHaveLength(0);
    expect(objects).toContain("Hiç obje gösterilmiyor — 5 tespitin hepsi kademe süzgecinde gizli");
    expect(objects).not.toContain("Belirgin obje yok");
    expect(stats).toContain("5 tespit · 0 listede ve sahnede");
    expect(stats).toContain("süzülen: güçlü 1 · orta 1 · zayıf 3");
    // Künye "obje yok" DEMEZ: hepsinin kademe süzgecinde gizli olduğunu söyler.
    const plate = state.scene
      .getObjectByName("hybridTierFilterBadge")
      ?.children.find((child) => child.isSprite);
    expect(plate.userData.lines[2]).toBe("güçlü 1 · orta 1 · zayıf 3 gizli · 0/5 sahnede (silinmedi)");
  });
});
