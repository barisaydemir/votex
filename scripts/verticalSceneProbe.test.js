import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buildSceneProof } from "./verticalSceneProbe.mjs";

const RUN = process.env.VOTEX_VERTICAL_SCENE === "1";

describe.skipIf(!RUN)("dikey gövde sahne kanıtı (gerçek kayıt)", () => {
  it("gerçek kayıtta en az bir dikey gövde çizer ve sahne dökümü + SVG yazar", () => {
    const { dump, svg } = buildSceneProof();
    const dir = path.join(process.cwd(), "reports", "canli-bina");
    fs.mkdirSync(dir, { recursive: true });
    const jsonPath = path.join(dir, "dikey-govde-sahne.json");
    const svgPath = path.join(dir, "dikey-govde-sahne.svg");
    fs.writeFileSync(jsonPath, JSON.stringify(dump, null, 2), "utf8");
    fs.writeFileSync(svgPath, svg, "utf8");
    console.log(`kayıt: ${dump.record}`);
    console.log(`dikey gövde: ${dump.verticalBodies} (dikey metal ${dump.columns} · kuyu ${dump.shafts})`);
    console.log(`satır: ${dump.counts}`);
    console.log(`sahne: ${jsonPath}`);
    console.log(`görüntü: ${svgPath}`);
    expect(dump.verticalBodies).toBeGreaterThan(0);
    expect(dump.verticalBodies).toBe(dump.bodies.length);
    for (const body of dump.bodies) {
      // Yüzeyden aşağı iner: üst ≈ 0, alt < 0.
      expect(Math.abs(body.topY)).toBeLessThan(0.05);
      expect(body.bottomY).toBeLessThan(-0.4);
    }
    expect(fs.existsSync(svgPath)).toBe(true);
  }, 600_000);
});
