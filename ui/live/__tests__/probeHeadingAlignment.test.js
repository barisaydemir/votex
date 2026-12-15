import { describe, it, expect } from "vitest";
import * as THREE from "three";

import {
  createVirtualProbeGroup,
  updateVirtualProbe,
  createRadarDiskGroup,
  updateRadarSweep,
  gravitySceneVector,
  advanceDirectionOnSphere,
  probeMotionAlpha,
} from "../probeRadarView.js";
import { buildDirectionArrow } from "../../viewer/directionArrow.js";

/**
 * SENTETİK AMA ÖLÇÜLMÜŞ CİHAZ VERİSİ: eğik duruş + ba.
 *
 * Yerçekimi cihaz çerçevesinde `[400, 0, 960]` — yani sonda ekseni (cihaz z)
 * düşeyden 22,62° sapmış, sapma cihazın +x'ine doğru. Ba (pusula) her senaryoda
 * ayrı: 0° · 90° · 200° · 233°.
 *
 * SORU (operatör): 3B gövde animasyonu ile cihaz yönü oku aynı yere mi bakıyor?
 * Bu test bunu SAYIYLA ölçer: gövdenin dünya uzayındaki uç yönü ile okun
 * (ve radar diliminin) azimutu aynı olmalı; eğim miktarı ba'dan BAĞIMSIZ kalmalı.
 */
const GRAVITY = [400, 0, 960];
const HEADINGS = [0, 90, 200, 233];
const AZIMUTH_TOL_DEG = 0.25;
const TILT_TOL_DEG = 0.05;

const toDeg = (rad) => (rad * 180) / Math.PI;
const wrapDeg = (deg) => ((deg % 360) + 360) % 360;
const azimuthOf = (vec) => wrapDeg(toDeg(Math.atan2(vec.z, vec.x)));
const angleBetween = (a, b) => toDeg(a.clone().normalize().angleTo(b.clone().normalize()));

/** Sahnedeki probun uç yönü (dünya uzayı, birim vektör). */
function probeHeadDirection(probe) {
  probe.updateMatrixWorld(true);
  const head = probe.getObjectByName("probeHead").getWorldPosition(new THREE.Vector3());
  const base = probe.getWorldPosition(new THREE.Vector3());
  return head.sub(base).normalize();
}

/** Okun kendi geometrisi: grup +Y'den yöne döner — dünya yönünü quaternion'a sorarız. */
function arrowDirection(arrow) {
  arrow.updateMatrixWorld(true);
  return new THREE.Vector3(0, 1, 0).applyQuaternion(arrow.quaternion).normalize();
}

describe("prob gövdesi ↔ cihaz yönü oku hizası (sentetik ölçülmüş veri)", () => {
  it("her ba açısında gövde uç yönü, ok ve radar dilimi AYNI azimutta", () => {
    const rows = [];
    for (const deg of HEADINGS) {
      const rad = (deg * Math.PI) / 180;
      const probe = createVirtualProbeGroup();
      updateVirtualProbe(probe, { gravity: GRAVITY, headingDeg: deg, magneticNorm: 300 });

      const arrow = buildDirectionArrow({
        kind: "facing",
        direction: [Math.cos(rad), 0, Math.sin(rad)],
        lengthM: 3,
      });
      const radar = createRadarDiskGroup({ radiusM: 4 });
      updateRadarSweep(radar, { headingDeg: deg, magneticNorm: 300 });

      const body = probeHeadDirection(probe);
      const bodyAz = azimuthOf(body);
      const arrowAz = azimuthOf(arrowDirection(arrow));
      const sweepDeg = Number(radar.userData.lastHeadingDeg);
      const tiltDeg = toDeg(body.angleTo(new THREE.Vector3(0, -1, 0)));

      rows.push({
        deg,
        bodyAz,
        arrowAz,
        sweepDeg,
        tiltDeg,
        bodyVsArrow: Math.abs(((bodyAz - arrowAz + 540) % 360) - 180),
        bodyVsSweep: Math.abs(((bodyAz - sweepDeg + 540) % 360) - 180),
      });

      // 1) Gövde azimutu = ölçülen ba (harita dili: 0° = +x, 90° = +z).
      expect(Math.abs(((bodyAz - deg + 540) % 360) - 180)).toBeLessThanOrEqual(AZIMUTH_TOL_DEG);
      // 2) Ok azimutu = aynı ba; gövde ile ok arasında ölçülebilir sapma yok.
      expect(rows.at(-1).bodyVsArrow).toBeLessThanOrEqual(AZIMUTH_TOL_DEG);
      // 3) Radar dilimi aynı `facing` açısını taşır.
      expect(sweepDeg).toBe(deg);
      expect(rows.at(-1).bodyVsSweep).toBeLessThanOrEqual(AZIMUTH_TOL_DEG);
      // 4) Eğim MİKTARI ba'dan bağımsız: düşeyden sapma hep aynı.
      const expectedTilt = toDeg(new THREE.Vector3(...GRAVITY).angleTo(new THREE.Vector3(0, 0, 1)));
      expect(Math.abs(tiltDeg - expectedTilt)).toBeLessThanOrEqual(TILT_TOL_DEG);
      // 5) Duruş ölçümü tek kaynaktan: yön = döndürülmüş birim yerçekimi.
      expect(probe.userData.stance.measured).toBe(true);
    }

    // Ba'dan bağımsızlık: dört senaryonun eğimi birbirinden de ayrışmıyor.
    const tilts = rows.map((row) => row.tiltDeg);
    expect(Math.max(...tilts) - Math.min(...tilts)).toBeLessThanOrEqual(TILT_TOL_DEG);
    // Eğim gerçekten SIFIR DEĞİL: sahne düz bir probla değil eğik gövdeyle sürüldü.
    expect(tilts[0]).toBeGreaterThan(20);
  });

  it("ba ölçülmezse gövde cihaz çerçevesinde kalır (uydurma yaw yok)", () => {
    const probe = createVirtualProbeGroup();
    updateVirtualProbe(probe, { gravity: GRAVITY, headingDeg: null });
    const bodyAz = azimuthOf(probeHeadDirection(probe));
    expect(Math.abs(((bodyAz - 0 + 540) % 360) - 180)).toBeLessThanOrEqual(AZIMUTH_TOL_DEG);
    // Cihaz +x eğimi sahne +x'ine düşer; sonda ekseni (cihaz z) sahne −y'sidir.
    const expected = new THREE.Vector3(400, -960, 0).normalize();
    expect(angleBetween(probeHeadDirection(probe), expected)).toBeLessThanOrEqual(TILT_TOL_DEG);
  });
});

/**
 * GERÇEK KAYIT YERÇEKİMİ — cihaz çerçevesinde sapma #2'de (cihaz y) baskın.
 *
 * `cihaz-ble-20261021-145804-380.bin` satırları: `#1≈0 · #2≈900 · #3≈300…500`.
 * Bu durumda cihaz çerçevesindeki sapma azimutu ≈90°'dir; gövdeyi "yerçekimi
 * azimutu + ba" ile çizen eski yol, yön oku ve radar dilimine göre TAM BU KADAR
 * kayık görünüyordu. Ölçülen ba ne olursa olsun gövde oka oturmalı.
 */
const FIELD_GRAVITY = [-17, 921, 485];

describe("gerçek kayıt yerçekimiyle gövde ↔ ok hizası", () => {
  it("cihaz y sapması baskınken her ba'da gövde azimutu = ok azimutu", () => {
    const deviceAz = azimuthOf(new THREE.Vector3(...gravitySceneVector(FIELD_GRAVITY)));
    // Sapma cihaz çerçevesinde +x'ten ~90° sapa: eski kural bu kadar kayıktı.
    expect(Math.abs(((deviceAz - 0 + 540) % 360) - 180)).toBeGreaterThan(45);

    for (const deg of [0, 53, 200, 233, 317]) {
      const rad = (deg * Math.PI) / 180;
      const probe = createVirtualProbeGroup();
      updateVirtualProbe(probe, { gravity: FIELD_GRAVITY, headingDeg: deg });

      const body = probeHeadDirection(probe);
      const bodyAz = azimuthOf(body);

      // 1) Gövde azimutu ÖLÇÜLEN ba'dır (cihaz çerçevesi azimutu değil).
      expect(Math.abs(((bodyAz - deg + 540) % 360) - 180)).toBeLessThanOrEqual(0.25);
      // 2) Ok (aynı ba) ile sapma yok.
      const arrow = buildDirectionArrow({
        kind: "facing",
        direction: [Math.cos(rad), 0, Math.sin(rad)],
        lengthM: 3,
      });
      const arrowAz = azimuthOf(arrowDirection(arrow));
      expect(Math.abs(((bodyAz - arrowAz + 540) % 360) - 180)).toBeLessThanOrEqual(0.25);
      // 3) Eğim MİKTARI yerçekiminden: ba'dan bağımsız.
      const tiltDeg = toDeg(body.angleTo(new THREE.Vector3(0, -1, 0)));
      const expectedTilt = toDeg(new THREE.Vector3(...FIELD_GRAVITY).angleTo(new THREE.Vector3(0, 0, 1)));
      expect(Math.abs(tiltDeg - expectedTilt)).toBeLessThanOrEqual(0.05);
      // 4) Radar dilimi aynı açıyı taşır.
      const radar = createRadarDiskGroup({ radiusM: 4 });
      updateRadarSweep(radar, { headingDeg: deg, magneticNorm: 300 });
      expect(Number(radar.userData.lastHeadingDeg)).toBe(deg);
    }
  });

  it("ba ölçülmezse gerçek kayıt cihaz çerçevesinde kalır (uydurma yaw yok)", () => {
    const probe = createVirtualProbeGroup();
    updateVirtualProbe(probe, { gravity: FIELD_GRAVITY });
    const expected = new THREE.Vector3(...gravitySceneVector(FIELD_GRAVITY));
    expect(angleBetween(probeHeadDirection(probe), expected)).toBeLessThanOrEqual(0.05);
  });
});

/**
 * AKIŞ ZAMANI ↔ ANİMASYON: duruş hedefe sıçramaz, örnekler arasındaki GERÇEK
 * süre kadar ilerler. Aynı hedefe 40 ms'de varan gövde ile 400 ms'de varan
 * gövde aynı yerde olamaz; zaman damgası yoksa hedef aynen yazılır.
 */
describe("duruşun akış zamanıyla ilerlemesi", () => {
  const START = [0, 0, 1040]; // dümdüz aşağı
  const TARGET = [1040, 0, 0]; // yatay +x (90° dönüş)

  it("geçen süre arttıkça hedefe yaklaşır; damga yoksa hemen hedefte", () => {
    const make = (dtMs) => {
      const probe = createVirtualProbeGroup();
      updateVirtualProbe(probe, { gravity: START, atMs: 1000 });
      if (dtMs === null) updateVirtualProbe(probe, { gravity: TARGET });
      else updateVirtualProbe(probe, { gravity: TARGET, atMs: 1000 + dtMs });
      return toDeg(probeHeadDirection(probe).angleTo(new THREE.Vector3(0, -1, 0)));
    };
    const held = make(0);
    const quick = make(40);
    const slow = make(400);
    const snap = make(null);

    expect(held).toBeCloseTo(0, 6); // aynı damga → durur
    expect(quick).toBeGreaterThan(0);
    expect(slow).toBeGreaterThan(quick);
    expect(slow).toBeLessThan(90);
    expect(snap).toBeCloseTo(90, 4); // damga yok → hedef aynen
    // Zaman sabiti 140 ms: 40 ms'de açının ~%25'i.
    expect(quick).toBeCloseTo(90 * (1 - Math.exp(-40 / 140)), 3);
  });

  it("örnek sıklığı sonucu değiştirmez (4 Hz ile 10 Hz aynı eğri)", () => {
    // Hedef HER İKİ ızgarada da örneklenen bir anda değişir (t=70): yalnız o
    // andan SONRAKİ toplam süre karşılaştırılabilir.
    const run = (stepMs, totalMs = 280) => {
      const probe = createVirtualProbeGroup();
      updateVirtualProbe(probe, { gravity: START, atMs: 0 });
      for (let t = stepMs; t <= totalMs; t += stepMs) {
        updateVirtualProbe(probe, {
          gravity: t > 70 ? TARGET : START,
          atMs: t,
        });
      }
      return probeHeadDirection(probe);
    };
    const coarse = run(70);
    const fine = run(35);
    expect(angleBetween(coarse, fine)).toBeLessThanOrEqual(0.5);
  });

  it("zaman yardımcıları: alfa 0..1, süre yok → 1, ters yönde en kısa yay", () => {
    expect(probeMotionAlpha(null, 0)).toBe(1);
    expect(probeMotionAlpha(1000, null)).toBe(1);
    expect(probeMotionAlpha(1000, 1000)).toBe(0);
    expect(probeMotionAlpha(900, 1000)).toBe(0);
    expect(probeMotionAlpha(1000 + 140, 1000)).toBeCloseTo(1 - Math.exp(-1), 6);
    const mid = advanceDirectionOnSphere([0, -1, 0], [1, 0, 0], 0.5);
    expect(angleBetween(new THREE.Vector3(...mid), new THREE.Vector3(0, -1, 0))).toBeCloseTo(45, 4);
    const flip = advanceDirectionOnSphere([0, -1, 0], [0, 1, 0], 0.5);
    expect(new THREE.Vector3(...flip).length()).toBeCloseTo(1, 6);
    expect(Number.isFinite(flip[0]) && Number.isFinite(flip[2])).toBe(true);
  });
});
