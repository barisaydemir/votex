import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  COLUMNS,
  channelAudit,
  nearestIndexAtTime,
  parseRows,
  readHeadingCues,
  rowStamps,
} from "./headingReferenceProbe.mjs";
import { tiltCompensatedHeadingModel } from "../ui/live/heading.js";

const AUDIT = process.env.VOTEX_HEADING_REF_AUDIT === "1";

describe("bilinen yön sondası — sözleşme", () => {
  it("12 sütunlu satırları çözer; eksik/bozuk satırı atar", () => {
    const text = [
      "0,0,1050,10,10,10,250,0,0,0,0,0",
      "",
      "1,2,3",
      "x,0,0,0,0,0,0,0,0,0,0,0",
      "0,0,1050,10,10,10,250,0,0,0,0,1",
    ].join("\n");
    const rows = parseRows(text);
    expect(rows).toHaveLength(2);
    expect(rows[1][11]).toBe(1);
    expect(COLUMNS).toHaveLength(12);
  });

  it("satır → zaman eşlemesi paket aralığından gelir", () => {
    const text = `${"0,0,1050,10,10,10,250,0,0,0,0,0"}\n${"0,0,1050,10,10,10,250,0,0,0,0,0"}\n`;
    const stamps = rowStamps(text, [{ at: 1000, offset: 0, bytes: 80 }, { at: 1040, offset: 80, bytes: 80 }]);
    // İki satır 42 baytlık değil (satır 35 + 2 = 37); ikisi de ilk pakete sığar,
    // boş satır damga üretmez → satır sayısıyla BİREBİR hizalı.
    expect(stamps).toHaveLength(2);
    expect(stamps).toEqual([1000, 1000]);
  });

  it("işaret zamanına en yakın satırı bulur (damga sınırlarında)", () => {
    const stamps = [100, 140, 180, 220];
    expect(nearestIndexAtTime(stamps, 100)).toBe(0);
    expect(nearestIndexAtTime(stamps, 138)).toBe(1);
    expect(nearestIndexAtTime(stamps, 195)).toBe(2);
    expect(nearestIndexAtTime(stamps, 5000)).toBe(3);
    expect(nearestIndexAtTime([], 10)).toBe(-1);
    expect(nearestIndexAtTime(stamps, Number.NaN)).toBe(-1);
  });

  it("kanal denetimi: pusula korelasyonu yüksek, metal kanalları düşük", () => {
    // SENTETİK TEŞHİS GİRDİSİ (kayıt değil): pusula satırı dönerken metal sabit.
    const rows = [];
    // Kademeli dönüş: her yönde 20 örnek (kanıt halkası sabit açı ister), 20° adım.
    for (let block = 0; block < 6; block += 1) {
      const deg = block * 20;
      const psi = ((deg - 90) * Math.PI) / 180;
      for (let k = 0; k < 20; k += 1) {
        rows.push([0, 0, 1050, 10, -5, 3, 250 * Math.cos(psi), -250 * Math.sin(psi), 0, 0, 0, 0]);
      }
    }
    const audit = channelAudit(rows);
    expect(audit.samples).toBeGreaterThan(40);
    expect(Math.abs(audit.corr.bx)).toBeGreaterThan(0.8);
    expect(Math.abs(audit.corr.m1)).toBeLessThan(0.2);
    expect(Math.abs(audit.corr.acc_y)).toBeLessThan(0.2);
  });

  it("künyede işaret yoksa boş liste döner (uydurma yok)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-headingref-"));
    const bin = path.join(dir, "kayit.bin");
    fs.writeFileSync(bin, "");
    expect(readHeadingCues(bin)).toEqual([]);
    fs.writeFileSync(
      path.join(dir, "kayit.meta.json"),
      JSON.stringify({ cues: { headings: [{ atMs: 5, headingDeg: 90 }, { atMs: "x", headingDeg: 10 }] } }),
    );
    expect(readHeadingCues(bin)).toEqual([{ atMs: 5, headingDeg: 90 }]);
    fs.writeFileSync(path.join(dir, "kayit.meta.json"), "{bozuk");
    expect(readHeadingCues(bin)).toEqual([]);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("GERÇEK kayıtlarda bağımsız yön kanalı yok (opt-in: VOTEX_HEADING_REF_AUDIT=1)", () => {
    if (!AUDIT) return;
    const dir = path.join(process.env.APPDATA || "", "Votex", "recordings");
    if (!fs.existsSync(dir)) return;
    const files = fs.readdirSync(dir).filter((name) => name.endsWith(".bin")).slice(0, 12);
    let rotating = 0;
    for (const name of files) {
      const rows = parseRows(fs.readFileSync(path.join(dir, name), "utf8"));
      const audit = channelAudit(rows);
      if (audit.spread <= 60) continue;
      rotating += 1;
      for (const key of ["m1", "m2", "m3"]) {
        expect(Math.abs(audit.corr[key] ?? 0)).toBeLessThan(0.8);
      }
    }
    expect(rotating).toBeGreaterThan(0);
  });

  it("ivmeölçer YAW TAŞIMAZ: dikey eksen dönüşü acc'yi değiştirmez, pusula 45° döner", () => {
    // KANIT: `acc` yerçekimidir → dikey eksen etrafında dönüş onu DEĞİŞTİRMEZ.
    // Bu yüzden kayıtlardaki `#1–#3` bağımsız yön referansı OLAMAZ; ölçülen
    // yüksek korelasyon dönüş sırasında eğimin de değişmesinden gelir.
    const acc = [0, 0, 1050];
    const base = tiltCompensatedHeadingModel({ acc, mag: [250, 0, 0] });
    expect(base.deg).not.toBeNull();
    for (const turn of [45, 90, 180, 270]) {
      const psi = (turn * Math.PI) / 180;
      const mag = [250 * Math.cos(psi), -250 * Math.sin(psi), 0];
      const out = tiltCompensatedHeadingModel({ acc, mag });
      const delta = ((out.deg - base.deg + 540) % 360) - 180;
      // 180° tam sarmada ±180 döner; büyüklük karşılaştırılır.
      expect(Math.abs(delta)).toBeCloseTo(turn > 180 ? 360 - turn : turn, 6);
    }
  });
});
