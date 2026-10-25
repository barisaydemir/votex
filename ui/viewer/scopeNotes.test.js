import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import {
  HEAT_PROXY_DISCLAIMER,
  HEAT_PROXY_LAYER_NOTE,
  HEAT_PROXY_TITLE,
  INVERT_NOTE,
  INVERT_NOTE_SHORT,
  PLAN_COORDINATE_DISCLAIMER,
  RESIDUAL_NOTE_DEFAULT,
  RESIDUAL_NOTE_RAW,
  RESIDUAL_NOTE_SIGMA,
} from "./scopeNotes.js";

const ROOT = join(process.cwd());
const SKIP_DIRS = new Set(["node_modules", "dist", "target", ".git", "__pycache__"]);

function jsFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) jsFiles(full, out);
    else if (entry.endsWith(".js") && !entry.endsWith(".test.js")) out.push(full);
  }
  return out;
}

/** Not cümlelerinin geçtiği tüm kaynak dosyalar (index.html + ui/**). */
function sourcesWith(needle) {
  const hits = [];
  for (const file of jsFiles(join(ROOT, "ui"))) {
    if (file.endsWith("scopeNotes.js")) continue;
    if (readFileSync(file, "utf8").includes(needle)) hits.push(file);
  }
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  if (html.includes(needle)) hits.push(join(ROOT, "index.html"));
  return hits.map((f) => f.replace(ROOT + "\\", "").replace(ROOT + "/", ""));
}

describe("scopeNotes — tek kaynak", () => {
  const notes = {
    RESIDUAL_NOTE_SIGMA,
    RESIDUAL_NOTE_RAW,
    RESIDUAL_NOTE_DEFAULT,
    INVERT_NOTE,
    INVERT_NOTE_SHORT,
    HEAT_PROXY_LAYER_NOTE,
    HEAT_PROXY_TITLE,
    HEAT_PROXY_DISCLAIMER,
    PLAN_COORDINATE_DISCLAIMER,
  };

  it.each(Object.entries(notes))("%s boş değil", (_name, value) => {
    expect(typeof value).toBe("string");
    expect(value.trim().length).toBeGreaterThan(0);
  });

  it.each(Object.entries(notes))(
    "%s yalnızca scopeNotes.js içinde yazılıdır",
    (name, value) => {
      expect(sourcesWith(value), `${name} metni kopyalanmış`).toEqual([]);
    },
  );

  it("ihracat metinleri birebir korunur (müşteri çıktısı değişmez)", () => {
    expect(RESIDUAL_NOTE_DEFAULT).toBe("residual σ · kalibre nT değil");
    expect(PLAN_COORDINATE_DISCLAIMER).toBe("Plan metre koordinat; CAD / gerçek cisim şekli değil.");
    expect(RESIDUAL_NOTE_SIGMA).toBe("residual / magSigma · kalibre nT değil");
    expect(RESIDUAL_NOTE_RAW).toBe("ham residual · σ’ya bölünmedi · kalibre nT değil");
    expect(INVERT_NOTE).toBe("uydurma ayak izi · CAD değil · ölçülen kontürü değiştirmez");
    expect(HEAT_PROXY_LAYER_NOTE).toBe("Isı anomalisi proxy (|σ|) — gerçek °C değil");
  });

  it("kalibrasyon notları üç tüketicide aynı sabitten gelir", async () => {
    const model = await import("./legacyDikModel.js");
    const sigma = model.residualScaleOf({ gridValues: [0, 2, -2], magSigma: 1 });
    expect(sigma.note).toBe(RESIDUAL_NOTE_SIGMA);
    const raw = model.residualScaleOf({ gridValues: [0, 2, -2] });
    expect(raw.note).toBe(RESIDUAL_NOTE_RAW);
  });
});
