/**
 * livePairProbe.test.js — dört ayırt edicinin CANLI AKIŞ yoluna bağlandığının
 * sözleşmesi.
 *
 * Ölçülen iddialar:
 *  - Canlı yol ÜRETİM fonksiyonlarından koşar: eşleme (`applyFieldRoles`) +
 *    `legacyPositionEvidence` (sütun çözümü, birim dönüşümü, kapı). Birim
 *    çarpanı kapının içinden gelir — betikte ikinci bir çarpan yok.
 *  - Eşleme yoksa (`#1…#12`) canlı yol kapıya varmaz: "kanıt yok" — uydurma
 *    çift üretilmez.
 *  - Sıra karıştırma ve gürültü-eş üretimi deterministiktir; gürültü X'e dokunmaz.
 *  - Karar TEK yerden gelir (`decideMappingCandidate`), betik kendi eşiğini yazmaz.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { walkControl } from "./measuredPairProbe.mjs";
import {
  livePairValues,
  livePath,
  measureFile,
  noisePartnerRows,
  readLiveMapping,
  shuffleRows,
} from "./livePairProbe.mjs";

const ROLES = { x_pos: "#1", y_pos: "#2", bx: "#4", by: "#5", bz: "#8", value: "#10" };

/** 12 sütunlu metin akışı (kayıttaki gibi adlandırılmamış alanlar). */
function columnsOf(width = 12) {
  return Array.from({ length: width }, (_, i) => `#${i + 1}`);
}

/** Bilinen düz yürüyüş — SANTİMETRE satırlara yazılır (canlı yol cm→m çevirir). */
function walkRowsCm(n = 400) {
  const walk = walkControl(n);
  return walk.xs.map((x, i) => {
    const row = new Array(12).fill(0);
    row[0] = Math.round(x * 1000) / 10; // #1 konum X (cm)
    row[1] = Math.round(walk.ys[i] * 1000) / 10; // #2 konum Y (cm)
    row[3] = 12; // #4 |B| benzeri sabit kanallar
    row[4] = 11;
    row[7] = 252;
    row[9] = i; // #10 değer
    return row;
  });
}

describe("canlı yol — üretim fonksiyonları", () => {
  it("eşlemeli canlı yol: sütun çözülür, birim dönüşümü KAPININ içinden gelir", () => {
    const probe = livePath(columnsOf(), walkRowsCm(), { roles: ROLES, unit: "cm" });
    expect(probe.mapped).toBe(true);
    expect(probe.cols).not.toBeNull();
    // Yürüyüş santimetre yazıldı; kapı metre okuduğu için salınım metre cinsinden.
    expect(probe.evidence.kind).toBe("measured");
    expect(probe.evidence.span).toBeGreaterThan(5);
    expect(probe.evidence.span).toBeLessThan(500); // cm kalsaydı yüzlerce olurdu
  });

  it("eşlemesiz canlı yol hüküm VERMEZ (uydurma çift yok)", () => {
    const probe = livePath(columnsOf(), walkRowsCm(), { roles: null, unit: "cm" });
    expect(probe.mapped).toBe(false);
    expect(probe.cols).toBeNull();
    expect(probe.kind).toBe("kanıt yok");
    expect(livePairValues(probe)).toEqual({ xs: [], ys: [] });
  });

  it("eşleşen çiftin METRE değerleri kapının dönüşümünden okunur", () => {
    const probe = livePath(columnsOf(), walkRowsCm(), { roles: ROLES, unit: "cm" });
    const { xs, ys } = livePairValues(probe);
    expect(xs.length).toBeGreaterThan(300);
    expect(Math.max(...xs)).toBeLessThan(50); // 400 cm = 4 m
    expect(Math.max(...ys)).toBeLessThan(50);
  });
});

describe("karıştırma ve gürültü-eş deterministik", () => {
  it("satır sırası karıştırma: aynı tohum aynı sıra, değerler korunur", () => {
    const rows = walkRowsCm(40);
    const a = shuffleRows(rows, 7);
    const b = shuffleRows(rows, 7);
    const c = shuffleRows(rows, 8);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(a).toHaveLength(rows.length);
    expect([...a].map((r) => r[0]).sort((x, y) => x - y)).toEqual(
      rows.map((r) => r[0]).sort((x, y) => x - y),
    );
    expect(a).not.toBe(rows); // giriş dizisi yerinde değişmez
  });

  it("gürültü-eş: X hücresi DEĞİŞMEZ, Y kaydın biriminde gürültülenir", () => {
    const rows = walkRowsCm(60);
    const out = noisePartnerRows(rows, { ym: 1, spanM: 2, unit: "cm", seed: 3 });
    expect(out).toHaveLength(rows.length);
    for (let i = 0; i < rows.length; i += 1) {
      expect(out[i][0]).toBe(rows[i][0]); // X dokunulmadı
      expect(out[i][9]).toBe(rows[i][9]);
    }
    const ys = out.map((r) => r[1]);
    // span 2 m = 200 cm → değerler ±100 cm içinde kalır (birim geri yazıldı).
    expect(Math.max(...ys)).toBeLessThanOrEqual(100);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(-100);
    expect(noisePartnerRows(rows, { ym: 1, spanM: 2, unit: "cm", seed: 3 })).toEqual(out);
  });
});

describe("kayıt → canlı yol (uçtan uca, geçici dosya)", () => {
  it("12 sütunlu metin kaydı canlı yoldan geçer: eşlemesiz 'kanıt yok', eşlemeli çift sayılır", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-live-probe-"));
    const file = path.join(dir, "kayit.bin");
    const rows = walkRowsCm(120);
    const text = rows.map((r) => r.join(",")).join("\r\n") + "\r\n";
    fs.writeFileSync(file, Buffer.from(text, "utf8"));
    const out = measureFile(file, { key: "ble:TEST", roles: ROLES, unit: "cm" });
    expect(out.rows).toBeGreaterThan(100);
    expect(out.bareResolved).toBe(false);
    expect(out.bareKind).toBe("kanıt yok");
    expect(out.mapped).toBe(true);
    expect(out.pairLabel).toBe("#1/#2");
    expect(out.kind).toBe("measured");
    expect(out.structure).not.toBeNull();
    // AYIRT EDİCİ 3: satır sırası bozulunca canlı yol `measured` DEMEMELİ.
    expect(out.shuffledKind).not.toBe("measured");
    expect(out.noiseKind).not.toBeUndefined();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("ayarlar okunamazsa eşleme yok sayılır (uydurma eşleme)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-live-map-"));
    const settings = path.join(dir, "settings.json");
    fs.writeFileSync(settings, "{ bozuk json");
    expect(readLiveMapping(settings)).toEqual({ key: null, roles: null, unit: "" });
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("bağlantı — ikinci kural yazılmadı", () => {
  const src = fs.readFileSync(path.join(import.meta.dirname, "livePairProbe.mjs"), "utf8");

  it("canlı yolun üretim fonksiyonlarını çağırır", () => {
    expect(src).toContain('from "../ui/device/btStream.js"');
    expect(src).toContain("legacyPositionEvidence");
    expect(src).toContain('from "../ui/device/fieldRoles.js"');
    expect(src).toContain("applyFieldRoles");
    expect(src).toContain("coordUnitFactor");
  });

  it("kararı ve eşikleri measuredPairProbe'tan alır (kendi eşiğini yazmaz)", () => {
    expect(src).toContain('from "./measuredPairProbe.mjs"');
    expect(src).toContain("decideMappingCandidate");
    expect(src).not.toMatch(/export const (MIN_SESSIONS|MAX_STEP_CV|MIN_STRAIGHTNESS)/);
    expect(src).not.toMatch(/function decideMappingCandidate/);
  });

  it("raporu konum-kaynagi-ag altına yazar", () => {
    expect(src).toContain("canli-cift-sinamasi.md");
    expect(src).toContain(`path.join(root, "reports", "konum-kaynagi-ag")`);
  });
});
