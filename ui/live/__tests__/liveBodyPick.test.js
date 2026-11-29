/**
 * liveBodyPick.test.js — CANLI 3D gövde tıklaması → liste satırı.
 *
 * Kilitlenen kurallar:
 *  - Eşleşme GÖVDENİN KENDİ KİMLİĞİYLE: tespit nesnesinin listedeki yeri;
 *    geometri/koordinat tahmini YOK (kopya nesne eşleşmez).
 *  - Birleşik gövde üye listesinden okunur ve yalnız BİRLEŞİK satıra gider.
 *  - Işın yalnız analiz gövde grubunu tarar; yüzey/işaret/etiket seçim sayılmaz.
 *  - Liste süzgeci gövdeyi gizliyorsa seçim yoktur (başka satıra kaymaz).
 *  - Yörünge sürüklemesi, ölçüm/çizim modu ve sağ tuş seçim üretmez.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import {
  BODY_PICK_DRAG_PX,
  BODY_PICK_REPEAT_MS,
  bindLiveBodyPick,
  bodyDetectionIndex,
  bodyRowPosition,
  consumeBodyPickClick,
  pickBodyAt,
  pickedBody,
  releaseLiveBodyPickHover,
  unbindLiveBodyPick,
} from "../liveBodyPick.js";

function bodyMesh(det, { size = 2 } = {}) {
  const body = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial());
  body.userData = { structure: det, live: true, highlighted: false };
  return body;
}

function sceneWithBodies(...bodies) {
  const group = new THREE.Group();
  group.name = "liveStructures";
  group.add(...bodies);
  return group;
}

function camera() {
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
  cam.position.set(0, 12, 12);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  return cam;
}

function fakeViewer() {
  const handlers = {};
  return {
    style: {},
    clientWidth: 400,
    clientHeight: 400,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    addEventListener(type, fn) {
      (handlers[type] ||= []).push(fn);
    },
    removeEventListener(type, fn) {
      handlers[type] = (handlers[type] || []).filter((fn2) => fn2 !== fn);
    },
    fire(type, ev = {}) {
      for (const fn of handlers[type] || []) fn(ev);
    },
  };
}

function click(x, y, extra = {}) {
  return { button: 0, pointerId: 1, clientX: x, clientY: y, ...extra };
}

/**
 * Bağlama kurulumu: sahte tuval + merkezde tek gövde. Bütün describe'lar bunu
 * kullanır — ikinci bir kurulum yazma. `enabled` sabit ya da canlı kapı olabilir.
 */
function setup({ enabled = true, isSelectable, hoverLabel, chip } = {}) {
  const gate = typeof enabled === "function" ? enabled : () => enabled;
  const body = bodyMesh({ type: "metal" });
  const group = sceneWithBodies(body);
  const viewer = fakeViewer();
  const onPick = vi.fn();
  const onHover = vi.fn();
  bindLiveBodyPick({
    viewer,
    stage: () => ({ camera: camera() }),
    group: () => group,
    isEnabled: gate,
    isSelectable,
    onPick,
    onHover,
    hoverLabel,
    chip,
  });
  return { viewer, body, onPick, onHover };
}

// Kare zamanlayıcısı testte elle sürülür: kaç ışın planlandığı sayılabilsin.
const frames = [];
const nativeRaf = globalThis.requestAnimationFrame;
function flushFrames() {
  while (frames.length) frames.shift()();
}

beforeEach(() => {
  frames.length = 0;
  globalThis.requestAnimationFrame = (cb) => {
    frames.push(cb);
    return frames.length;
  };
});

afterEach(() => {
  unbindLiveBodyPick();
  vi.restoreAllMocks();
  if (nativeRaf) globalThis.requestAnimationFrame = nativeRaf;
  else delete globalThis.requestAnimationFrame;
});

describe("gövde kimliği → tespit indeksi", () => {
  it("düz gövde KENDİ tespit nesnesinden eşleşir", () => {
    const det = { type: "metal" };
    const other = { type: "void" };
    const body = bodyMesh(det);
    expect(bodyDetectionIndex(body, [other, det])).toBe(1);
    // Kopya nesne (aynı sayılar, başka kimlik) EŞLEŞMEZ: geometri tahmini yok.
    expect(bodyDetectionIndex(bodyMesh({ type: "metal" }), [other, det])).toBeNull();
  });

  it("birleşik gövde İLK üyeden okunur, üye yoksa kimliğe düşer", () => {
    const first = { type: "void" };
    const second = { type: "void" };
    const merged = bodyMesh(first);
    merged.userData = { structure: first, body: { merged: true, members: [0, 1] }, merged: true };
    expect(bodyDetectionIndex(merged, [first, second])).toBe(0);

    const orphan = bodyMesh(first);
    orphan.userData = { structure: first, body: { merged: true }, merged: true };
    expect(bodyDetectionIndex(orphan, [first, second])).toBe(0);
  });

  it("tanınmayan gövde null döner (satır uydurulmaz)", () => {
    expect(bodyDetectionIndex({ userData: {} }, [{ type: "metal" }])).toBeNull();
    expect(bodyDetectionIndex(null, [])).toBeNull();
  });
});

describe("gövde → listedeki satır", () => {
  const member = { type: "void" };
  const plain = { type: "metal" };

  it("düz gövde tekil satıra, birleşik gövde birleşik satıra gider", () => {
    const rows = [
      { index: 0, merged: true },
      { index: 0, merged: false, parentBody: true },
      { index: 1, merged: false },
    ];
    const plainBody = bodyMesh(plain);
    expect(bodyRowPosition({ body: plainBody, detections: [member, plain], rows })).toBe(2);

    const mergedBody = bodyMesh(member, { size: 1 });
    mergedBody.userData = { structure: member, body: { merged: true, members: [0, 1] }, merged: true };
    expect(bodyRowPosition({ body: mergedBody, detections: [member, plain], rows })).toBe(0);
  });

  it("satır listede yoksa (odak süzgeci) seçim yok", () => {
    const rows = [{ index: 1, merged: false }];
    expect(bodyRowPosition({ body: bodyMesh(plain), detections: [plain], rows })).toBeNull();
  });

  it("kimliksiz isabet seçim sayılmaz", () => {
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(4, 4));
    const group = sceneWithBodies(bodyMesh(plain));
    expect(pickedBody([{ object: surface }], group)).toBeNull();
    // Grup DIŞINDAKİ gövde (başka katman) da seçilmez.
    expect(pickedBody([{ object: bodyMesh(plain) }], group)).toBeNull();
  });
});

describe("ışın → gövde", () => {
  it("ekran merkezindeki gövde bulunur, kenarda isabet yok", () => {
    const det = { type: "metal" };
    const body = bodyMesh(det);
    const group = sceneWithBodies(body);
    const viewer = fakeViewer();
    const cam = camera();
    expect(pickBodyAt({ viewer, camera: cam, group, clientX: 200, clientY: 200 })).toBe(body);
    expect(pickBodyAt({ viewer, camera: cam, group, clientX: 5, clientY: 5 })).toBeNull();
  });

  it("grup çocuğu (bilinmeyen tür) içindeki gövdeye de kimlikten ulaşılır", () => {
    const det = { type: "unknown" };
    const body = new THREE.Group();
    body.userData = { structure: det, live: true };
    body.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial()));
    const group = sceneWithBodies(body);
    const hit = pickBodyAt({ viewer: fakeViewer(), camera: camera(), group, clientX: 200, clientY: 200 });
    expect(hit).toBe(body);
  });
});

describe("giriş — tıklama mı sürükleme mi", () => {
  it("tıklama gövdeyi seçime verir", () => {
    const { viewer, body, onPick } = setup();
    viewer.fire("pointerdown", click(200, 200));
    viewer.fire("pointerup", click(200, 200));
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick.mock.calls[0][0].body).toBe(body);
  });

  it("sürükleme (yörünge) seçim değildir", () => {
    const { viewer, onPick } = setup();
    viewer.fire("pointerdown", click(200, 200));
    viewer.fire("pointerup", click(200 + BODY_PICK_DRAG_PX + 1, 200));
    expect(onPick).not.toHaveBeenCalled();
  });

  it("çizim/ölçüm kapısı kapalıyken ve sağ tuşta seçim yok", () => {
    const { viewer, onPick } = setup({ enabled: false });
    viewer.fire("pointerdown", click(200, 200));
    viewer.fire("pointerup", click(200, 200));
    expect(onPick).not.toHaveBeenCalled();
    unbindLiveBodyPick();

    const second = setup();
    second.viewer.fire("pointerdown", click(200, 200, { button: 2 }));
    second.viewer.fire("pointerup", click(200, 200));
    expect(second.onPick).not.toHaveBeenCalled();
  });

  it("boş alana tıklama seçim bırakmaz çağırmaz", () => {
    const { viewer, onPick } = setup();
    viewer.fire("pointerdown", click(5, 5));
    viewer.fire("pointerup", click(5, 5));
    expect(onPick).not.toHaveBeenCalled();
  });
});

// Aynı basış iki iş yapmaz: gövde seçimi kesit/profil tıklamasını tüketir.
describe("aynı basış — kesit/profil tıklaması", () => {
  it("gövdeye basış kesit tıklamasını TÜKETİR (tek seferlik cevap)", () => {
    const { viewer } = setup();
    viewer.fire("pointerdown", click(200, 200));
    viewer.fire("pointerup", click(200, 200));
    expect(consumeBodyPickClick()).toBe(true);
    // Cevap okundu: sonraki `click` normal işine döner.
    expect(consumeBodyPickClick()).toBe(false);
  });

  it("boş alana / kapalı kapıya / sağ tuşa basış kesit tıklamasını tüketmez", () => {
    const empty = setup();
    empty.viewer.fire("pointerdown", click(5, 5));
    empty.viewer.fire("pointerup", click(5, 5));
    expect(consumeBodyPickClick()).toBe(false);

    unbindLiveBodyPick();
    const gated = setup({ enabled: false });
    gated.viewer.fire("pointerdown", click(200, 200));
    gated.viewer.fire("pointerup", click(200, 200));
    expect(consumeBodyPickClick()).toBe(false);

    unbindLiveBodyPick();
    const right = setup();
    right.viewer.fire("pointerdown", click(200, 200, { button: 2 }));
    right.viewer.fire("pointerup", click(200, 200));
    expect(consumeBodyPickClick()).toBe(false);
  });

  it("işaret sonraki basışa TAŞINMAZ (önceki basış kalıntı bırakmaz)", () => {
    const { viewer } = setup();
    viewer.fire("pointerdown", click(200, 200));
    viewer.fire("pointerup", click(200, 200));
    // `click` hiç gelmedi: yeni basış işareti temizler.
    viewer.fire("pointerdown", click(5, 5));
    viewer.fire("pointerup", click(5, 5));
    expect(consumeBodyPickClick()).toBe(false);
  });
});

// İmleç geri bildirimi: kare başına tek ışın, yalnız seçilebilir gövde.
describe("imleç — seçilebilir gövde üstünde işaretçi", () => {
  it("gövde üstünde pointer, boş alanda normal", () => {
    const { viewer } = setup();
    viewer.fire("pointermove", click(200, 200));
    flushFrames();
    expect(viewer.style.cursor).toBe("pointer");
    viewer.fire("pointermove", click(5, 5));
    flushFrames();
    expect(viewer.style.cursor).toBe("");
  });

  it("aynı karedeki hareketler TEK tarama açar", () => {
    const { viewer } = setup();
    viewer.fire("pointermove", click(200, 200));
    viewer.fire("pointermove", click(201, 200));
    viewer.fire("pointermove", click(202, 200));
    expect(frames.length).toBe(1);
    flushFrames();
    expect(viewer.style.cursor).toBe("pointer");
  });

  it("başka aracın imleci ezilmez — yalnız kendi yazdığı geri alınır", () => {
    const { viewer } = setup();
    viewer.style.cursor = "crosshair";
    viewer.fire("pointermove", click(200, 200));
    flushFrames();
    expect(viewer.style.cursor).toBe("pointer");
    viewer.fire("pointermove", click(5, 5));
    flushFrames();
    expect(viewer.style.cursor).toBe("crosshair");
  });

  it("kapı kapanınca imleç geri verilir, kapalıyken tarama açılmaz", () => {
    let open = true;
    const { viewer } = setup({ enabled: () => open });
    viewer.fire("pointermove", click(200, 200));
    flushFrames();
    expect(viewer.style.cursor).toBe("pointer");
    open = false;
    viewer.fire("pointermove", click(200, 200));
    expect(frames.length).toBe(0);
    expect(viewer.style.cursor).toBe("");
  });

  it("seçilemeyen (listede görünmeyen) gövde işaretçi yapmaz", () => {
    const { viewer } = setup({ isSelectable: () => false });
    viewer.style.cursor = "";
    viewer.fire("pointermove", click(200, 200));
    flushFrames();
    expect(viewer.style.cursor).toBe("");
  });

  it("tuvalden çıkınca imleç normale döner", () => {
    const { viewer } = setup();
    viewer.fire("pointermove", click(200, 200));
    flushFrames();
    expect(viewer.style.cursor).toBe("pointer");
    viewer.fire("pointerleave", {});
    expect(viewer.style.cursor).toBe("");
  });
});

// ÇİFT TIKLAMA: iki hızlı basış iki seçim değildir (aynı kilit genel hatta da var).
describe("çift tıklama kilidi", () => {
  it("kilit içindeki ikinci basış yeni seçim üretmez, kesiti yine tüketir", () => {
    const clock = vi.spyOn(performance, "now");
    clock.mockReturnValue(1000);
    const { viewer, onPick } = setup();
    viewer.fire("pointerdown", click(200, 200));
    viewer.fire("pointerup", click(200, 200));
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(consumeBodyPickClick()).toBe(true);

    clock.mockReturnValue(1000 + BODY_PICK_REPEAT_MS - 1);
    viewer.fire("pointerdown", click(200, 200));
    viewer.fire("pointerup", click(200, 200));
    expect(onPick).toHaveBeenCalledTimes(1);
    // Aynı basışın `click`i yine gövdeye aittir: altına kesit çizilmez.
    expect(consumeBodyPickClick()).toBe(true);

    clock.mockReturnValue(1000 + BODY_PICK_REPEAT_MS + 1);
    viewer.fire("pointerdown", click(200, 200));
    viewer.fire("pointerup", click(200, 200));
    expect(onPick).toHaveBeenCalledTimes(2);
  });

  it("Ctrl/Cmd/Shift basışını YUTMAZ: hızlı çoklu seçim geçer", () => {
    const clock = vi.spyOn(performance, "now");
    clock.mockReturnValue(1000);
    const { viewer, onPick } = setup();
    viewer.fire("pointerdown", click(200, 200));
    viewer.fire("pointerup", click(200, 200));
    expect(onPick).toHaveBeenCalledTimes(1);

    // 50 ms sonra Ctrl: kilit içinde olmasına rağmen seçime EKLENİR.
    clock.mockReturnValue(1000 + 50);
    viewer.fire("pointerdown", click(200, 200, { ctrlKey: true }));
    viewer.fire("pointerup", click(200, 200, { ctrlKey: true }));
    expect(onPick).toHaveBeenCalledTimes(2);
    expect(onPick.mock.calls[1][0].ctrlKey).toBe(true);

    // Shift de aynı: aralık seçimi kilitten etkilenmez.
    clock.mockReturnValue(1000 + 90);
    viewer.fire("pointerdown", click(200, 200, { shiftKey: true }));
    viewer.fire("pointerup", click(200, 200, { shiftKey: true }));
    expect(onPick).toHaveBeenCalledTimes(3);
    expect(onPick.mock.calls[2][0].shiftKey).toBe(true);
  });

  it("modifier'lı basış kilidi KURMAZ: sonraki düz basış serbest", () => {
    const clock = vi.spyOn(performance, "now");
    clock.mockReturnValue(5000);
    const { viewer, onPick } = setup();
    viewer.fire("pointerdown", click(200, 200, { ctrlKey: true }));
    viewer.fire("pointerup", click(200, 200, { ctrlKey: true }));
    expect(onPick).toHaveBeenCalledTimes(1);

    // 50 ms sonra DÜZ basış: modifier'lı tıklama çift tıklama sayılmaz.
    clock.mockReturnValue(5000 + 50);
    viewer.fire("pointerdown", click(200, 200));
    viewer.fire("pointerup", click(200, 200));
    expect(onPick).toHaveBeenCalledTimes(2);
  });
});

// Ctrl/Cmd seçime ekler, Shift aralık seçer — tuval de aynı girişe taşır.
describe("modifier tuşları", () => {
  it("Ctrl/Cmd/Shift basıştan `onPick`e taşınır", () => {
    const { viewer, onPick } = setup();
    viewer.fire("pointerdown", click(200, 200, { ctrlKey: true }));
    viewer.fire("pointerup", click(200, 200, { ctrlKey: true, shiftKey: false }));
    const payload = onPick.mock.calls[0][0];
    expect(payload.ctrlKey).toBe(true);
    expect(payload.metaKey).toBe(false);
    expect(payload.shiftKey).toBe(false);

    unbindLiveBodyPick();
    const second = setup();
    second.viewer.fire("pointerdown", click(200, 200, { shiftKey: true }));
    second.viewer.fire("pointerup", click(200, 200, { shiftKey: true }));
    expect(second.onPick.mock.calls[0][0].shiftKey).toBe(true);
  });
});

// HOVER: bildirim yalnız değişimde, çip satırın adını yazar, analizde bırakılır.
describe("hover — bildirim ve kimlik çipi", () => {
  function hoverSetup() {
    const chip = { hidden: true, textContent: "", style: {} };
    const ctx = setup({ hoverLabel: () => "3. METAL", chip });
    return { ...ctx, chip };
  }

  it("gövdeye girince bir kez bildirir, çip adı yazar; çıkınca gizler", () => {
    const { viewer, body, onHover, chip } = hoverSetup();
    viewer.fire("pointermove", click(200, 200));
    flushFrames();
    expect(onHover).toHaveBeenCalledTimes(1);
    expect(onHover).toHaveBeenLastCalledWith(body);
    expect(chip.hidden).toBe(false);
    expect(chip.textContent).toBe("3. METAL");
    expect(chip.style.left).toBe("214px");

    viewer.fire("pointermove", click(201, 200));
    flushFrames();
    expect(onHover).toHaveBeenCalledTimes(1);

    viewer.fire("pointermove", click(5, 5));
    flushFrames();
    expect(onHover).toHaveBeenLastCalledWith(null);
    expect(chip.hidden).toBe(true);
  });

  it("analiz tazelenince hover BIRAKILIR (bayat gövde vurgusu kalmaz)", () => {
    const { viewer, onHover, chip } = hoverSetup();
    viewer.fire("pointermove", click(200, 200));
    flushFrames();
    expect(viewer.style.cursor).toBe("pointer");

    releaseLiveBodyPickHover();
    expect(viewer.style.cursor).toBe("");
    expect(onHover).toHaveBeenLastCalledWith(null);
    expect(chip.hidden).toBe(true);
    // Bırakma yeni tarama PLANLAMAZ; ilk hareket yeniden ölçer.
    expect(frames.length).toBe(0);
    viewer.fire("pointermove", click(200, 200));
    flushFrames();
    expect(viewer.style.cursor).toBe("pointer");
  });
});
