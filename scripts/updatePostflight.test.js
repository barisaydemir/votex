import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readAssetsRecord, recordedAssetsFor, writeAssetsRecord } from "./uiPayloadAssets.mjs";
import {
  UI_PAYLOAD_NEEDLES,
  binaryHasText,
  compareSourceFingerprint,
  defaultVersions,
  pickBaselineVersion,
  pickDefaultVersions,
  readBuildMetaSource,
  reportPathFor,
  setupVersions,
  sourceLine,
  stageDownloadCopy,
  uiPayloadAssets,
  uiPayloadGate,
} from "./updatePostflight.mjs";

const SOURCE = {
  gitSha: "f3768eacd5f57b73891b4dc0fe5e284197d69ed5",
  branch: "cursor/legacy-dik-viewer-fixes",
  dirty: true,
  dirtyCount: 529,
};

const temps = [];
afterEach(() => {
  while (temps.length) rmSync(temps.pop(), { recursive: true, force: true });
});

describe("updatePostflight — kanıt dosyası adı", () => {
  it("hedef sürümü taşır ve koşumlar birbirinin raporunu ezmez", () => {
    const a = reportPathFor("0.4.822").replace(/\\/g, "/");
    const b = reportPathFor("0.4.900").replace(/\\/g, "/");

    expect(a).toMatch(/\/reports\/guncelleme\/0\.4\.822-postflight\.md$/);
    expect(b).toMatch(/\/reports\/guncelleme\/0\.4\.900-postflight\.md$/);
  });
});

describe("updatePostflight — varsayılan sürümler (bayat sabit yok)", () => {
  it("setup adlarından sürüm çıkarır, yabancı dosyaları atlar", () => {
    const names = [
      "Votex_0.4.815_Kurulum.exe",
      "Votex_0.4.822_Kurulum.exe",
      "VotexLite_0.4.553_Kurulum.exe",
      "_kurulum-0417.log",
      "ARSIV",
    ];
    expect(setupVersions(names)).toEqual(["0.4.815", "0.4.822"]);
  });

  it("from = kanaldan eski EN YENİ setup, to = kanal sürümü", () => {
    const picked = pickDefaultVersions(["0.4.509", "0.4.815", "0.4.822"], "0.4.846");
    expect(picked).toEqual({ from: "0.4.822", to: "0.4.846" });
    // Kanal sürümünden yeni ya da eşit setup eski sayılmaz.
    expect(pickDefaultVersions(["0.4.846", "0.4.850", "0.4.815"], "0.4.846").from).toBe("0.4.815");
  });

  it("kalıcı tabandan kanal sürümünden ESKİ en yenisi seçilir", () => {
    const rows = [{ version: "0.4.822" }, { version: "0.4.895" }, { version: "0.4.900" }];
    expect(pickBaselineVersion(rows, "0.4.895")).toBe("0.4.822");
    expect(pickBaselineVersion(rows, "0.4.901")).toBe("0.4.900");
    expect(pickBaselineVersion(rows, "0.4.800")).toBe("");
    expect(pickBaselineVersion([], "0.4.895")).toBe("");
  });

  it("eski setup yoksa from boş kalır, uydurulmaz", () => {
    expect(pickDefaultVersions([], "0.4.846")).toEqual({ from: "", to: "0.4.846" });
    expect(pickDefaultVersions(["0.4.846"], "0.4.846").from).toBe("");
  });

  it("gerçek depoda bayat 0.4.562→0.4.563 yerine kanal sürümü seçilir", () => {
    const manifest = JSON.parse(readFileSync(path.join(process.cwd(), "manifest.json"), "utf8"));
    const picked = defaultVersions();
    expect(picked.to).toBe(manifest.version);
    expect(picked.from).not.toBe("0.4.562");
    expect(picked.from).toMatch(/^\d+\.\d+\.\d+$/);
    expect(
      existsSync(path.join(process.cwd(), "KURULUM_PAKETLERI", `Votex_${picked.from}_Kurulum.exe`)),
    ).toBe(true);
  });
});

describe("updatePostflight — arayüz paketi kapısı (yeni plan kodu)", () => {
  it("izleri taşıyan varlıklar bulunur, taşımayan atlanır", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vxpf-ui-"));
    temps.push(dir);
    writeFileSync(path.join(dir, "liveScene-AAA.js"), `export function ${UI_PAYLOAD_NEEDLES[0]}(){}`);
    writeFileSync(path.join(dir, "liveScene-BBB.js"), "// eski derleme");
    writeFileSync(path.join(dir, "styles.css"), "body{}");
    const found = uiPayloadAssets({ distDir: dir });
    expect(found.map((asset) => asset.name)).toEqual(["liveScene-AAA.js"]);
    expect(found[0].needles).toContain(UI_PAYLOAD_NEEDLES[0]);
    expect(uiPayloadAssets({ distDir: path.join(dir, "yok") })).toEqual([]);
  });

  it("ikilide düz metin adı aranır: eski/yeni ayırt eder", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vxpf-bin-"));
    temps.push(dir);
    const oldBin = path.join(dir, "old.exe");
    const newBin = path.join(dir, "new.exe");
    writeFileSync(oldBin, Buffer.from("varlik:liveScene-AAA.js\0liveScene-BBB.js"));
    writeFileSync(newBin, Buffer.from("varlik:liveScene-BBB.js\0liveScene-CCC.js"));
    expect(binaryHasText(newBin, "liveScene-CCC.js")).toBe(true);
    expect(binaryHasText(oldBin, "liveScene-CCC.js")).toBe(false);
    expect(binaryHasText(path.join(dir, "yok.exe"), "x")).toBe(false);
  });

  it("kapı eski ikilde KIRMIZI: aynı adlar yoksa geçmez", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vxpf-neg-"));
    temps.push(dir);
    const oldBin = path.join(dir, "eski.exe");
    writeFileSync(oldBin, Buffer.from("varlik:liveScene-ESKI.js"));
    const assets = [{ name: "liveScene-YENI.js" }];
    const control = uiPayloadGate({ exe: oldBin, assets });
    expect(control.ok).toBe(false);
    expect(control.missing).toEqual(["liveScene-YENI.js"]);
    expect(control.present).toEqual([]);
    // Boş varlık listesi geçit DEĞİLDİR (boş test yeşil sayılmaz).
    expect(uiPayloadGate({ exe: oldBin, assets: [] }).ok).toBe(false);
  });

  it("derleme kaydı ikilinin hash'iyle eşleşmeli; bayat kayıt ölçülemez", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vxpf-rec-"));
    temps.push(dir);
    const exe = path.join(dir, "votex-elic.exe");
    writeFileSync(exe, Buffer.from("yeni-ikili"));
    const { path: recordPath, record } = writeAssetsRecord({
      exe,
      assets: [{ name: "liveScene-YENI.js", needles: ["showStepGridOutline"] }],
      version: "0.4.895",
    });
    expect(existsSync(recordPath)).toBe(true);
    expect(record.exeSha256).toHaveLength(64);
    expect(recordedAssetsFor(exe).assets.map((a) => a.name)).toEqual(["liveScene-YENI.js"]);
    expect(readAssetsRecord(exe).version).toBe("0.4.895");

    // İkili değişirse kayıt BAYAT sayılır — eski ad listesiyle yeşil basılmaz.
    writeFileSync(exe, Buffer.from("baska-derleme"));
    expect(recordedAssetsFor(exe)).toBeNull();
  });

  it("indirme kopyası yalnız manifestin bildirdiği dosyaları taşır", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vxpf-dl-"));
    temps.push(dir);
    const channel = path.join(dir, "kanal");
    const dest = path.join(dir, "indirme");
    mkdirSync(path.join(channel, "DTA-UI"), { recursive: true });
    writeFileSync(path.join(channel, "manifest.json"), "{}");
    writeFileSync(path.join(channel, "OKU.txt"), "not");
    writeFileSync(path.join(channel, "Votex.exe"), "bin");
    writeFileSync(path.join(channel, "VotexProb.exe"), "vpe");
    writeFileSync(path.join(channel, "DTA-UI", "ui.py"), "print(1)");
    writeFileSync(path.join(channel, "buyuk-dosya.bin"), "x");
    stageDownloadCopy({
      channel,
      dest,
      manifest: { files: { votex: "Votex.exe", vpe: "VotexProb.exe" }, dtaUi: { dir: "DTA-UI" } },
    });
    expect(existsSync(path.join(dest, "Votex.exe"))).toBe(true);
    expect(existsSync(path.join(dest, "VotexProb.exe"))).toBe(true);
    expect(existsSync(path.join(dest, "OKU.txt"))).toBe(true);
    expect(existsSync(path.join(dest, "DTA-UI", "ui.py"))).toBe(true);
    expect(existsSync(path.join(dest, "buyuk-dosya.bin"))).toBe(false);
  });
});

describe("updatePostflight — kurulu kaynak parmak izi kapısı", () => {
  it("dört alan da aynıysa geçer", () => {
    const check = compareSourceFingerprint(SOURCE, { ...SOURCE, dirtyFiles: ["M x"] });
    expect(check.ok).toBe(true);
    expect(check.problems).toEqual([]);
    expect(check.fields.map((f) => f.key)).toEqual(["gitSha", "branch", "dirty", "dirtyCount"]);
    expect(check.fields.every((f) => f.same)).toBe(true);
  });

  it("farklı SHA geçmez ve alan adını söyler", () => {
    const check = compareSourceFingerprint(
      { ...SOURCE, gitSha: "a".repeat(40) },
      SOURCE,
    );
    expect(check.ok).toBe(false);
    expect(check.problems.join(" ")).toMatch(/gitSha: kurulu .* ≠ kanal /);
  });

  it("kirli sayısı ve dal da karşılaştırılır", () => {
    expect(compareSourceFingerprint({ ...SOURCE, dirtyCount: 528 }, SOURCE).ok).toBe(false);
    expect(compareSourceFingerprint({ ...SOURCE, branch: "main" }, SOURCE).ok).toBe(false);
    expect(compareSourceFingerprint({ ...SOURCE, dirty: false }, SOURCE).ok).toBe(false);
  });

  it("parmak izi yoksa aynı DENMEZ", () => {
    expect(compareSourceFingerprint(null, SOURCE).ok).toBe(false);
    expect(compareSourceFingerprint(SOURCE, null).ok).toBe(false);
    expect(compareSourceFingerprint(null, null).ok).toBe(false);
    expect(compareSourceFingerprint({ gitSha: "" }, SOURCE).problems.join(" ")).toMatch(/kurulu/);
    expect(compareSourceFingerprint(SOURCE, { gitSha: "" }).problems.join(" ")).toMatch(/kanal/);
  });

  it("build_meta.json'dan source okunur, yok/bozuk dosya ölçülemez", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vxpf-src-"));
    temps.push(dir);
    const good = path.join(dir, "build_meta.json");
    writeFileSync(good, JSON.stringify({ source: SOURCE }));
    expect(readBuildMetaSource(good).source).toEqual(SOURCE);
    expect(readBuildMetaSource(path.join(dir, "yok.json")).error).toBe("dosya yok");

    const bad = path.join(dir, "bozuk.json");
    writeFileSync(bad, "{bozuk");
    expect(readBuildMetaSource(bad).error).toBe("okunamadı/bozuk");

    const check = compareSourceFingerprint(
      readBuildMetaSource(good).source,
      SOURCE,
    );
    expect(check.ok).toBe(true);
    expect(sourceLine(SOURCE)).toContain(SOURCE.gitSha);
    expect(sourceLine(SOURCE)).toContain("KİRLİ");
    expect(sourceLine(null)).toBe("— (parmak izi yok)");
  });
});
