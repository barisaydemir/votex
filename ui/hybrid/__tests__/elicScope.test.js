/**
 * elicScope.test.js — "ELIC yapıları bu kareye mi ait?" kararının ölçümü.
 *
 * Operatör bulgusu: farklı harita yüklendiği hâlde aynı objelerin çizilmesi.
 * Ölçüldü (arşiv, 14 tekil görüntü): tespit konumları görüntüler arasında
 * tekrarlamıyor → tekrar, GÖRÜNTÜ sekmesinin ÖNCEKİ kare analizinden gelen
 * ELIC yapılarının her haritaya eklenmesiydi.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { elicScope, normaliseImageName, sameImageName } from "../elicScope.js";

const root = join(__dirname, "..", "..", "..");
const read = (...parts) => readFileSync(join(root, ...parts), "utf8");

const surface = (fileName, structures = [{ kind: "room", cx: 0.5, cy: 0.5 }]) => ({
  fileName,
  structures: { chambers: structures, tunnels: [], metals: [] },
});

describe("normaliseImageName", () => {
  it("yolu, büyük/küçük harfi ve arşiv etiketini sadeleştirir", () => {
    expect(normaliseImageName("C:\\Saha\\MAP-1.JPG")).toBe("map-1.jpg");
    expect(normaliseImageName("/home/x/harita.png")).toBe("harita.png");
    expect(normaliseImageName("harita.png (arşiv)")).toBe("harita.png");
    expect(normaliseImageName("harita.png (Archive)")).toBe("harita.png");
    expect(normaliseImageName("   ")).toBe("");
    expect(normaliseImageName(null)).toBe("");
  });
});

describe("sameImageName", () => {
  it("aynı dosyayı farklı yazımlarla eşler", () => {
    expect(sameImageName("MAP-1.JPG", "C:\\Saha\\map-1.jpg")).toBe(true);
    expect(sameImageName("map-1.jpg", "map-1.jpg (arşiv)")).toBe(true);
  });

  it("farklı dosyayı ayırır", () => {
    expect(sameImageName("map-1.jpg", "map-2.jpg")).toBe(false);
  });

  it("ad okunamıyorsa KARAR VERMEZ (uydurma eleme yok)", () => {
    expect(sameImageName("", "map-1.jpg")).toBeNull();
    expect(sameImageName(null, null)).toBeNull();
  });
});

describe("elicScope", () => {
  it("aynı kare: ölçülü yapılar kanıttır", () => {
    const scope = elicScope({ surface: surface("map-1.jpg"), imageName: "map-1.jpg" });
    expect(scope.own).toBe(true);
    expect(scope.reason).toBe("same");
    expect(scope.structures).toBeTruthy();
    expect(scope.note).toBe("");
  });

  it("BAŞKA kare: yapılar listeye EKLENMEZ ve sebep yazılır", () => {
    const scope = elicScope({ surface: surface("map-1.jpg"), imageName: "map-2.jpg" });
    expect(scope.own).toBe(false);
    expect(scope.reason).toBe("other-image");
    expect(scope.structures).toBeNull();
    expect(scope.note).toContain("bu kareye ait değil");
    expect(scope.note).toContain("map-1.jpg");
    expect(scope.note).toContain("map-2.jpg");
    // Sessiz eleme yok: ne yapılacağı da yazılır.
    expect(scope.note).toContain("GÖRÜNTÜ sekmesinde");
  });

  it("ad okunamıyorsa davranış KORUNUR (kanıt yok)", () => {
    const scope = elicScope({ surface: surface("map-1.jpg"), imageName: "" });
    expect(scope.own).toBe(true);
    expect(scope.reason).toBe("unknown");
    expect(scope.structures).toBeTruthy();
    expect(scope.note).toBe("");
  });

  it("ölçülü yapı yoksa ELIC kanıtı da yoktur", () => {
    const scope = elicScope({ surface: null, imageName: "map-1.jpg" });
    expect(scope.own).toBe(false);
    expect(scope.reason).toBe("none");
    expect(scope.structures).toBeNull();
    expect(scope.note).toBe("");
  });

  it("bozuk yapı alanı (dizi değil) kanıt sayılmaz", () => {
    const scope = elicScope({ surface: { fileName: "map-1.jpg", structures: "bozuk" }, imageName: "map-1.jpg" });
    expect(scope.own).toBe(false);
    expect(scope.reason).toBe("none");
  });
});

// ── Panel bağlantısı ──
// Kural saf modülde doğru olsa da panel onu OKUMAZSA hiçbir şey değişmez.
describe("HİBRİT paneli kapsam kararını tek yerden okur", () => {
  const panel = read("ui", "hybrid", "unifiedPanel.js");

  it("sahne (analiz seçenekleri) ve liste AYNI karardan beslenir", () => {
    // Analiz seçenekleri
    expect(panel).toContain("elicStructures: elic.structures");
    expect(panel).toContain("elicExtent: elic.extent");
    // Obje listesi
    expect(panel).toContain("elicStructures: elic.structures");
    // İkinci bir kapsam yolu yok: `surfaceState.structures` doğrudan geçmez.
    expect(panel).not.toContain("elicStructures: state.surfaceState?.structures");
  });

  it("eleme SEBEBİ operatöre yazılır", () => {
    expect(panel).toContain("if (elic.note) setLoadNote(");
  });

  it("görüntünün kimliği yüklemede yazılır (ad türetilmez)", () => {
    const loader = read("ui", "hybrid", "imageProcessor.js");
    expect(loader).toContain("img.votexName =");
    // Panel de kimliği oradan okur.
    expect(panel).toContain("imageName: panelState.image?.votexName");
  });
});
