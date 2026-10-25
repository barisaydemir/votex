import { describe, expect, it } from "vitest";
import {
  LEGACY_PASS_PREVIEW_IDS,
  bindLegacyPassPreview,
  clearLegacyPassPreview,
  renderLegacyPassPreview,
} from "../legacyPassPreviewPanel.js";
import { nearestPointIndex } from "../../viewer/legacyPassEdit.js";
import { buildPassPreview } from "../../viewer/legacyPassPreview.js";
import { detectScanPasses } from "../../viewer/legacyScanPasses.js";

/**
 * Geçiş önizlemesinin DOM yuvası: panel yalnız basar/bağlar, karar
 * `decide(boolean)` ile panelin bekleyen Promise'ine gider.
 */

function fakeNode() {
  return {
    hidden: false,
    innerHTML: "",
    textContent: "",
    attrs: {},
    listeners: {},
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    getAttribute(name) {
      return this.attrs[name] ?? null;
    },
    addEventListener(type, fn) {
      this.listeners[type] = fn;
    },
    setPointerCapture() {},
  };
}

/** `closest` taklidi: delegasyon gövdesinin gördüğü düğüm. */
function targetWith(attrs = {}) {
  const node = {
    disabled: false,
    getAttribute(name) {
      return attrs[name] ?? null;
    },
  };
  node.closest = () => node;
  return node;
}

function fakeHost() {
  const nodes = new Map();
  for (const id of Object.values(LEGACY_PASS_PREVIEW_IDS)) nodes.set(id, fakeNode());
  return { nodes, get: (id) => nodes.get(id) || null };
}

function serpentine() {
  const points = [];
  for (let p = 0; p < 3; p += 1) {
    for (let i = 0; i < 10; i += 1) {
      const row = p % 2 === 0 ? i : 9 - i;
      points.push({ x: p, y: row * 0.5 });
    }
  }
  return points;
}

function model() {
  const points = serpentine();
  return buildPassPreview({ points, passes: detectScanPasses(points) });
}

function unreliableModel() {
  const points = Array.from({ length: 20 }, (_, i) => ({ x: 0, y: i * 0.5 }));
  return buildPassPreview({ points, passes: detectScanPasses(points) });
}

describe("legacyPassPreviewPanel — basım", () => {
  it("önizlemeyi görünür yapar, çizimi/ölçüyü yuvalara yazar", () => {
    const host = fakeHost();
    const preview = model();
    expect(renderLegacyPassPreview(preview, host)).toBe(true);

    const box = host.get(LEGACY_PASS_PREVIEW_IDS.box);
    const svg = host.get(LEGACY_PASS_PREVIEW_IDS.svg);
    expect(box.hidden).toBe(false);
    expect(svg.attrs.viewBox).toBe(`0 0 ${preview.width} ${preview.height}`);
    expect((svg.innerHTML.match(/<polyline /g) || [])).toHaveLength(3);
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.detail).textContent).toBe(preview.detail);
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.hint).textContent).toBe("Tarama alanı 2 × 4.5 m · 30 nokta");
    // Güvenilir taramada uyarı bloğu görünmez.
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.warning).hidden).toBe(true);
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.warning).textContent).toBe("");
  });

  it("dikdörtgen olmayan taramada boş hücre ölçüyle yazılır, uyarı üretilmez", () => {
    const host = fakeHost();
    const preview = buildPassPreview({
      points: serpentine(),
      passes: { reliable: true, segments: [[0, 10], [10, 20], [20, 29]], axis: "y" },
    });
    expect(renderLegacyPassPreview(preview, host)).toBe(true);
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.detail).textContent)
      .toBe("3 geçiş · 10/10/9 nokta · y ekseni · 10×3 matris · 1 boş hücre");
    // Matris kuruldu: uyarı yuvası boş kalır (boş hücre bir hata değil).
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.warning).hidden).toBe(true);
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.warning).textContent).toBe("");
  });

  it("güvenilmez taramada NEDEN satırlarını uyarı yuvasına yazar", () => {
    const host = fakeHost();
    const preview = unreliableModel();
    expect(preview.warning.lines.length).toBeGreaterThan(0);
    renderLegacyPassPreview(preview, host);
    const warning = host.get(LEGACY_PASS_PREVIEW_IDS.warning);
    expect(warning.hidden).toBe(false);
    expect(warning.textContent).toContain("⚠");
    expect(warning.textContent).toContain(preview.warning.title);
    for (const line of preview.warning.lines) expect(warning.textContent).toContain(line);
  });

  it("matris uyarısı geçişleri suçlamaz (başlık ayrı)", () => {
    const host = fakeHost();
    const points = serpentine();
    renderLegacyPassPreview(
      buildPassPreview({
        points,
        passes: { reliable: true, segments: [[0, 10], [10, 20], [20, 29]], axis: "y" },
        matrix: { rows: 0, cols: 0, cells: 0, reliable: false, reason: "geçiş adım sayıları eşit değil (10/10/9)" },
      }),
      host
    );
    const warning = host.get(LEGACY_PASS_PREVIEW_IDS.warning);
    expect(warning.hidden).toBe(false);
    expect(warning.textContent).toContain("Matris türetilemedi");
    expect(warning.textContent).toContain("10/10/9");
  });

  it("boş modelde çizim yok, ölçü satırı uydurulmaz", () => {
    const host = fakeHost();
    renderLegacyPassPreview(buildPassPreview({ points: [] }), host);
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.svg).innerHTML).toBe("");
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.hint).textContent).toBe("");
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.detail).textContent).toBe("önizleme için nokta yok");
  });

  it("temizleme yuvayı gizler ve içeriği boşaltır", () => {
    const host = fakeHost();
    renderLegacyPassPreview(model(), host);
    expect(clearLegacyPassPreview(host)).toBe(true);
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.box).hidden).toBe(true);
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.svg).innerHTML).toBe("");
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.detail).textContent).toBe("");
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.warning).hidden).toBe(true);
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.warning).textContent).toBe("");
  });

  it("temizleme önceki uyarıyı bırakmaz", () => {
    const host = fakeHost();
    renderLegacyPassPreview(unreliableModel(), host);
    clearLegacyPassPreview(host);
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.warning).hidden).toBe(true);
    expect(host.get(LEGACY_PASS_PREVIEW_IDS.warning).textContent).toBe("");
  });

  it("yuva yoksa çökmez (DOM'suz koşum)", () => {
    expect(renderLegacyPassPreview(model(), { get: () => null })).toBe(false);
    expect(clearLegacyPassPreview({ get: () => null })).toBe(false);
  });
});

describe("legacyPassPreviewPanel — onay akışı", () => {
  it("onay düğmesi true, iptal false kararı verir", () => {
    const host = fakeHost();
    const decisions = [];
    expect(bindLegacyPassPreview({ ...host, decide: (value) => decisions.push(value) })).toBe(true);
    host.get(LEGACY_PASS_PREVIEW_IDS.confirm).listeners.click();
    host.get(LEGACY_PASS_PREVIEW_IDS.cancel).listeners.click();
    expect(decisions).toEqual([true, false]);
  });

  it("düğümler yoksa bağlanmaz", () => {
    expect(bindLegacyPassPreview({ get: () => null, decide: () => {} })).toBe(false);
  });
});

describe("legacyPassPreviewPanel — sınır düzenleme", () => {
  function setup() {
    const host = fakeHost();
    const preview = model();
    host.get(LEGACY_PASS_PREVIEW_IDS.svg).getBoundingClientRect = () => ({
      left: 0, top: 0, width: preview.width, height: preview.height,
    });
    renderLegacyPassPreview(preview, host);
    const calls = [];
    const edit = {
      model: () => preview,
      onMove: (ordinal, index) => calls.push(["move", ordinal, index]),
      onMerge: (ordinal) => calls.push(["merge", ordinal]),
      onSplit: (index) => calls.push(["split", index]),
      onReset: () => calls.push(["reset"]),
    };
    bindLegacyPassPreview({ ...host, decide: () => {}, edit });
    return { host, preview, calls, svg: host.get(LEGACY_PASS_PREVIEW_IDS.svg) };
  }

  it("tutamağı sürüklemek en yakın nokta indeksini bildirir", () => {
    const { preview, calls, svg } = setup();
    const boundary = preview.boundaries[0];
    svg.listeners.pointerdown({
      target: targetWith({ "data-boundary": String(boundary.ordinal) }),
      pointerId: 1,
      preventDefault() {},
    });
    const point = preview.points[13];
    svg.listeners.pointermove({ clientX: point.x, clientY: point.y });
    expect(calls).toEqual([["move", 1, 13]]);
    expect(nearestPointIndex(preview.points, point.x, point.y)).toBe(13);
  });

  it("sürükleme komşu sınırı geçemez (panel aralığı uygular)", () => {
    const { preview, calls, svg } = setup();
    svg.listeners.pointerdown({
      target: targetWith({ "data-boundary": "1" }),
      pointerId: 1,
      preventDefault() {},
    });
    // 2. sınır 20. noktada: 19. noktaya sürüklemek bile 18'e kırpılır.
    const far = preview.points[19];
    svg.listeners.pointermove({ clientX: far.x, clientY: far.y });
    expect(calls).toEqual([["move", 1, 18]]);
  });

  it("tutamak dışında basmak/sürüklemek düzenleme başlatmaz", () => {
    const { preview, calls, svg } = setup();
    svg.listeners.pointerdown({ target: { closest: () => null }, pointerId: 1 });
    const point = preview.points[5];
    svg.listeners.pointermove({ clientX: point.x, clientY: point.y });
    svg.listeners.pointerup({});
    expect(calls).toEqual([]);
  });

  it("⇄ / ✂ / ↺ düğmeleri ilgili eylemi çağırır", () => {
    const { calls, host } = setup();
    const controls = host.get(LEGACY_PASS_PREVIEW_IDS.controls);
    controls.listeners.click({ target: targetWith({ "data-pass-merge": "1" }) });
    controls.listeners.click({ target: targetWith({ "data-pass-split": "2" }) });
    controls.listeners.click({ target: targetWith({ "data-pass-reset": "1" }) });
    expect(calls).toEqual([["merge", 1], ["split", 2], ["reset"]]);
  });

  it("pasif düğme ve yabancı tıklama eylem üretmez", () => {
    const { calls, host } = setup();
    const controls = host.get(LEGACY_PASS_PREVIEW_IDS.controls);
    const disabled = targetWith({ "data-pass-reset": "1" });
    disabled.disabled = true;
    controls.listeners.click({ target: disabled });
    controls.listeners.click({ target: { closest: () => null } });
    expect(calls).toEqual([]);
  });

  it("düzenleme denetimleri yuvaya basılır, temizlemede boşalır", () => {
    const { host } = setup();
    const controls = host.get(LEGACY_PASS_PREVIEW_IDS.controls);
    expect(controls.hidden).toBe(false);
    expect(controls.innerHTML).toContain('data-pass-split="0"');
    clearLegacyPassPreview(host);
    expect(controls.hidden).toBe(true);
    expect(controls.innerHTML).toBe("");
  });
});
