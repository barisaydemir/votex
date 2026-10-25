/**
 * metalIndependent.test.js — DTA 3B'sinde bağımsız kırmızı anomali.
 *
 * Kilitlenen kurallar:
 *   • Host'u geri çekilen metal (`red_orphan_measured`) HİBRİT sahnesiyle AYNI
 *     dili kullanır: açık tel kabuk + 6 yaylı KESİKLİ taban halkası.
 *   • Kapalı gövde ve sürekli halka çizilmez — onlar "bir yapının içinde" dilidir.
 *   • Ölçü esnetilmez: kabuk/halka ölçülen ayak izine (w × l) oturur.
 *   • Host'lu metal (oda/tünel/şaft) eski gövdesini korur; ayrı dil ALMAZ.
 *   • Host kimliği okunamayan eski kayıt bağımsız SAYILMAZ (kanıt yok).
 */
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { state } from "../../app/state.js";
import { buildIndependentAnomalyShell, makeMetal } from "./metal.js";
import { installDomStubs, restoreDomStubs } from "../../hybrid/__tests__/helpers/headlessScene.js";

const bboxOf = (object) => new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());

/** `structures/validate.rs` → `red_orphan_measured`: host yok, ölçü korunmuş. */
const orphanMetal = (over = {}) => ({
  cx: 0.5,
  cy: 0.5,
  widthM: 1.2,
  lengthM: 0.9,
  depthFromSurfaceM: 2,
  fieldStrength: 0.7,
  plumeHeightM: 0.6,
  insideChamber: false,
  hostKind: "",
  evidence: { reasons: ["red_metal", "morphology:diffuse"] },
  geometry: { method: "red_orphan_measured", label: "Demir ve Oksitlenme · bağımsız (host yok)" },
  ...over,
});

let savedTargets = null;

beforeEach(() => {
  installDomStubs();
  savedTargets = state.structureTargets;
  state.structureTargets = {};
});

afterEach(() => {
  state.structureTargets = savedTargets;
  restoreDomStubs();
});

const independentBody = (group) => group.children.find((c) => c.userData?.independent === true);

describe("DTA 3B — bağımsız kırmızı anomali gövdesi", () => {
  it("açık tel kabuk + 6 kesikli yay çizer, ölçülen ayak izine oturur", () => {
    const shell = buildIndependentAnomalyShell({ widthM: 1.2, lengthM: 0.9, heightM: 0.6 });
    expect(shell.userData.independent).toBe(true);
    expect(shell.children[0].material.wireframe).toBe(true);
    expect(shell.children.filter((c) => c.geometry.type === "RingGeometry")).toHaveLength(6);
    const size = bboxOf(shell);
    expect(size.x).toBeCloseTo(1.2, 2);
    expect(size.z).toBeCloseTo(0.9, 2);
    expect(size.y).toBeCloseTo(0.6, 2);
  });

  it("host'u geri çekilen metal 3B'de bu gövdeyi alır (kapalı küre değil)", () => {
    const group = makeMetal(orphanMetal(), 20, 20, 1, false, "m-orphan", 1, false, true, true);
    const body = independentBody(group);
    expect(body).toBeTruthy();
    expect(body.children[0].material.wireframe).toBe(true);
    // Sürekli (dolu) halka/küre YOK: her çocuk ya tel kabuk ya kesikli yay.
    const closed = group.children.filter(
      (c) => c.isMesh && c.material && c.material.wireframe !== true,
    );
    expect(closed).toHaveLength(0);
    expect(body.children.filter((c) => c.geometry.type === "RingGeometry")).toHaveLength(6);
  });

  it("host'lu metal eski gövdesini korur ve ayrı dil ALMAZ", () => {
    const hosted = makeMetal(
      orphanMetal({ insideChamber: true, hostKind: "room", geometry: { method: "red_metal" } }),
      20,
      20,
      1,
      false,
      "m-hosted",
      2,
      false,
      true,
      true,
    );
    expect(independentBody(hosted)).toBeUndefined();
    expect(hosted.children.some((c) => c.geometry?.type === "RingGeometry")).toBe(false);
  });

  it("host kimliği okunamayan eski kayıt bağımsız sayılmaz (kanıt yok)", () => {
    const legacy = makeMetal(
      orphanMetal({ insideChamber: undefined, hostKind: undefined, geometry: undefined }),
      20,
      20,
      1,
      false,
      "m-legacy",
      3,
      false,
      true,
      true,
    );
    expect(independentBody(legacy)).toBeUndefined();
  });
});
