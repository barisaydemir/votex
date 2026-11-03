import { describe, expect, it } from "vitest";
import { analyzeDepthSlices, directionGeometry } from "./csvAnalysis.js";
import { sliceDepths } from "./csvFilter.js";

/**
 * DİLİM ANALİZİ — KONUM mu YÖN mü?
 *
 * Operatör bulgusu: "metal anomalileri dilim bazlı yapı analizinde göstermiyor".
 *
 * ÖLÇÜLEN NEDEN: Proton ELIC ihracı |XYZ| sabit bir **yön küresidir**. Dilim
 * analizi `filterUnderground` (x<0 && y<0 && z<0) kapısını uyguluyordu; gerçek
 * geometride 16 386 noktanın yalnız **2 037'si (%12,4)** o oktanta düştüğü için
 * kürenin diğer yönlerindeki metal bölgeleri rapora HİÇ girmiyordu (3B motoru bu
 * kapıyı kullanmaz — "3B'de var, raporda yok" farkı).
 *
 * Kilitlenen sözleşme:
 *  - Geometri kararı TEK yerde: `directionGeometry` (eşik
 *    `directionFinding.DIRECTION_MAX_RADIUS_SPREAD`, yeni sabit yok).
 *  - Yön küresinde yeraltı kapısı KAPANIR ve band bölme de kapıyı uygulamaz
 *    (`sliceDepths(..., { undergroundOnly:false })`).
 *  - Izgara/konum verisinde davranış DEĞİŞMEZ (kapı açık).
 *  - Yön küresinde metal, kürenin hangi oktantında olursa olsun bulunur.
 */

const SHELL_R = 300;

/** Deterministik yön küresi (|XYZ| = 300). */
function shellPoints(n = 4000, deform = null) {
  let s = 20261103;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const pts = [];
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1;
    const th = rnd() * Math.PI * 2;
    const k = Math.sqrt(Math.max(0, 1 - u * u));
    let x = SHELL_R * k * Math.cos(th);
    let y = SHELL_R * u;
    let z = SHELL_R * k * Math.sin(th);
    let magnetic = (rnd() - 0.5) * 600;
    if (deform) {
      const out = deform({ x, y, z, magnetic });
      x = out.x; y = out.y; z = out.z; magnetic = out.magnetic;
    }
    pts.push({ x, y, z, magnetic });
  }
  return pts;
}

/** Izgara (konum) taraması: x, z negatif yarıda; y derinlik (negatif). */
function gridPoints(n = 12) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < 4; k++) {
        pts.push({
          x: -20 + i * 1.5,
          y: -5 + k * 1.0,
          z: -20 + j * 1.5,
          magnetic: 100 + ((i * 7 + j * 3 + k) % 11),
        });
      }
    }
  }
  return pts;
}

describe("directionGeometry — konum mu yön mü", () => {
  it("eş yarıçaplı kabuğu yön küresi sayar", () => {
    const g = directionGeometry(shellPoints(1200));
    expect(g.shell).toBe(true);
    expect(g.spread).not.toBeNull();
    expect(g.spread).toBeLessThanOrEqual(0.25);
    expect(g.reason).toContain("yön küresi");
  });

  it("dağılmış yarıçaplı ızgara verisini konum sayar", () => {
    const g = directionGeometry(gridPoints());
    expect(g.shell).toBe(false);
    expect(g.reason).toContain("konum verisi");
  });

  it("denetlenemeyen veride yön iddiası yok (kapı açık kalır)", () => {
    expect(directionGeometry([]).shell).toBe(false);
    expect(directionGeometry([{ x: 1, y: 1, z: 1, magnetic: 5 }]).shell).toBe(false);
    expect(directionGeometry(null).shell).toBe(false);
  });
});

describe("analyzeDepthSlices — yön küresinde kapı kapanır", () => {
  it("kürede noktaların TAMAMI okunur (tek oktant değil)", () => {
    const pts = shellPoints(4000);
    const rep = analyzeDepthSlices(pts, { sliceCount: 8, gridRes: 64, poolSizeM: 30 });
    const counted = rep.slices.reduce((a, s) => a + s.count, 0);
    // Band bölme kesişimleri kaçırmaz: sayılan nokta toplam noktaya eşit.
    expect(counted).toBe(pts.length);
    expect(rep.geometry).toBe("shell");
    expect(rep.undergroundOnly).toBe(false);
    // Eski davranış olsaydı yalnız oktant görünürdü (≈ %12,5).
    const octant = pts.filter((p) => p.x < 0 && p.y < 0 && p.z < 0).length;
    expect(octant).toBeLessThan(pts.length / 2);
  });

  it("pozitif oktanttaki metal bölgesi de raporda görünür", () => {
    // Tepe TAMAMEN x>0, y>0, z>0 yönünde: yeraltı kapısı açıkken hiç görünmezdi.
    const pts = shellPoints(6000, (p) => {
      const ux = p.x / SHELL_R, uy = p.y / SHELL_R, uz = p.z / SHELL_R;
      const d = Math.hypot(ux - 0.62, uy - 0.62, uz - 0.48); // (+,+,+) oktant
      const boost = d < 0.35 ? 5200 * (1 - d / 0.35) : 0;
      return { ...p, magnetic: p.magnetic + boost };
    });
    const rep = analyzeDepthSlices(pts, { sliceCount: 8, gridRes: 64, poolSizeM: 30 });
    expect(rep.geometry).toBe("shell");
    expect(rep.sliceTotals.metals).toBeGreaterThan(0);
    // Aynı veride eski kapı yalnız oktantı bırakırdı — kanıt: tepe dışarıda kalır.
    const octant = pts.filter((p) => p.x < 0 && p.y < 0 && p.z < 0);
    expect(octant.length).toBeGreaterThan(0);
    expect(octant.length).toBeLessThan(pts.length / 2);
  });

  it("ızgara verisinde yeraltı kapısı AÇIK kalır (davranış değişmedi)", () => {
    const pts = gridPoints();
    const rep = analyzeDepthSlices(pts, { sliceCount: 4, gridRes: 64, poolSizeM: 30 });
    expect(rep.geometry).toBe("grid");
    expect(rep.undergroundOnly).toBe(true);
  });
});

describe("sliceDepths — kapı seçeneği", () => {
  it("varsayılan kapı AÇIK (eski çağrılar aynı)", () => {
    const pts = [
      { x: -1, y: -1, z: -1, magnetic: 10 },
      { x: 1, y: 1, z: 1, magnetic: 20 },
    ];
    const d = sliceDepths(pts, 1, 1);
    expect(d.points).toHaveLength(1);
    expect(d.points[0].magnetic).toBe(10);
  });

  it("undergroundOnly:false tüm noktaları bandlar", () => {
    const pts = [
      { x: -1, y: -1, z: -1, magnetic: 10 },
      { x: 1, y: 1, z: 1, magnetic: 20 },
    ];
    const d = sliceDepths(pts, 1, 1, { undergroundOnly: false });
    expect(d.points).toHaveLength(2);
  });
});
