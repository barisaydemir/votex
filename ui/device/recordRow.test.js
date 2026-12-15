import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { RECORD_ROW_IDS, applyRecordRow, bindUnboundRecordClicks } from "./recordRow.js";
import { HEADING_INACTIVE_TEXT, HEADING_MARK_IDS, markRecordedHeading } from "./recordMark.js";

/**
 * REGRESYON: otomatik kayıt, CANLI paneli hiç açılmadan da görünür,
 * durdurulabilir ve ⚑ damgalanabilir olmalı.
 *
 * Ölçülen hatalar (06.12.2026):
 *  1. cihaz bağlanınca Rust'ta kayıt açıldı, ama panel bağlanmadığı için
 *     `#live-record-status` "kayıt yok" gösteriyor ve `#btn-live-record-stop`
 *     tıklaması hiçbir şey yapmıyordu (dinleyici yok).
 *  2. `#btn-live-ref-mark` dinleyicisi de yalnız panel bağlanınca kuruluyordu:
 *     panel hiç açılmadıysa damga sessizce ölüydü.
 */
function fakeDoc({ bound = false } = {}) {
  const nodes = new Map();
  const ids = [
    RECORD_ROW_IDS.status,
    RECORD_ROW_IDS.fold,
    RECORD_ROW_IDS.fieldStatus,
    RECORD_ROW_IDS.start,
    RECORD_ROW_IDS.stop,
    RECORD_ROW_IDS.mark,
    HEADING_MARK_IDS.input,
    HEADING_MARK_IDS.note,
  ];
  for (const id of ids) nodes.set(id, { id, textContent: "", disabled: false, title: "", value: "" });
  const listeners = new Map();
  const doc = {
    body: { dataset: bound ? { liveBound: "1" } : {} },
    getElementById: (id) => nodes.get(id) || null,
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
    fireClick: (id) => {
      const fn = listeners.get("click");
      const node = nodes.get(id);
      fn?.({ target: { closest: () => node }, preventDefault() {} });
    },
  };
  return { doc, node: (id) => nodes.get(id), listeners };
}

/** Delegasyon damgayı mikro görevde başlatır: sonucu beklemek için bir tur. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const ACTIVE = Object.freeze({
  active: true,
  path: "C:\\r\\cihaz-serial-20261206-140000-001.bin",
  bytes: 0,
  startedMs: 1_000_000,
  stoppedMs: null,
});

describe("kayıt satırı — panel kapalıyken de gerçek durum", () => {
  it("Rust'ta açık kayıt 'kayıt yok' diye gösterilmez; durdurma açılır", () => {
    const { doc, node } = fakeDoc();
    const view = applyRecordRow(ACTIVE, { doc, connected: true, nowMs: 1_012_000 });
    expect(view.active).toBe(true);
    expect(view.text).toContain("● kayıt");
    expect(view.text).toContain("cihaz-serial-20261206-140000-001.bin");
    expect(node(RECORD_ROW_IDS.status).textContent).toBe(view.text);
    expect(node(RECORD_ROW_IDS.fieldStatus).textContent).toBe(view.text);
    expect(node(RECORD_ROW_IDS.status).textContent).not.toBe("kayıt yok");
    expect(node(RECORD_ROW_IDS.stop).disabled).toBe(false);
    expect(node(RECORD_ROW_IDS.start).disabled).toBe(true);
    expect(node(RECORD_ROW_IDS.mark).disabled).toBe(false);
  });

  it("duran kayıtta durdurma kapalı, başlatma bağlantıya bağlı", () => {
    const { doc, node } = fakeDoc();
    applyRecordRow({ ...ACTIVE, active: false, stoppedMs: 1_005_000 }, { doc, connected: true });
    expect(node(RECORD_ROW_IDS.status).textContent).toBe("kayıt durdu · cihaz-serial-20261206-140000-001.bin · 0 bayt (veri gelmedi)");
    expect(node(RECORD_ROW_IDS.stop).disabled).toBe(true);
    expect(node(RECORD_ROW_IDS.start).disabled).toBe(false);
    expect(node(RECORD_ROW_IDS.mark).disabled).toBe(true);
  });

  it("panel bağlıyken kart özetine dokunmaz (tek biçim sahibi panel)", () => {
    const { doc, node } = fakeDoc({ bound: true });
    applyRecordRow(ACTIVE, { doc, connected: true });
    expect(node(RECORD_ROW_IDS.fold).textContent).toBe("");
  });

  it("panel açılmadan durdurma düğmesi kaydı DURDURUR (delegasyon)", () => {
    const { doc, node } = fakeDoc();
    let stops = 0;
    let starts = 0;
    bindUnboundRecordClicks({ doc, start: () => starts++, stop: () => stops++ });
    applyRecordRow(ACTIVE, { doc, connected: true });
    doc.fireClick(RECORD_ROW_IDS.stop);
    expect(stops).toBe(1);
    doc.fireClick(RECORD_ROW_IDS.start);
    expect(starts).toBe(0, "aktif kayıtta başlatma çağrılmaz (düğme kapalı)");
    expect(node(RECORD_ROW_IDS.stop).id).toBe("btn-live-record-stop");
  });

  it("panel bağlıyken delegasyon SUSAR (çift durdurma yok)", () => {
    const { doc } = fakeDoc({ bound: true });
    let stops = 0;
    bindUnboundRecordClicks({ doc, start: () => {}, stop: () => stops++ });
    doc.fireClick(RECORD_ROW_IDS.stop);
    expect(stops).toBe(0);
  });
});

describe("kayıt satırı — panel açılmadan ⚑ damgası", () => {
  it("girdideki bilinen yön açık kayda damgalanır (aynı delegasyon)", async () => {
    const { doc, node } = fakeDoc();
    const calls = [];
    bindUnboundRecordClicks({
      doc,
      start: () => {},
      stop: () => {},
      // Gerçek köprü gibi: delegasyon argüman taşımaz, DOM'u damga modülü okur.
      mark: () =>
        markRecordedHeading({
          doc,
          active: true,
          mark: async (...args) => {
            calls.push(args);
            return { ok: true, count: 1, text: "1 bilinen yön işareti kayıtta (künye: cues.headings)" };
          },
        }),
    });
    applyRecordRow(ACTIVE, { doc, connected: true });
    node(HEADING_MARK_IDS.input).value = "270";
    doc.fireClick(RECORD_ROW_IDS.mark);
    await flush();
    expect(calls).toEqual([[270, "Batı", null]]);
    expect(node(HEADING_MARK_IDS.note).textContent).toBe("1 bilinen yön işareti kayıtta (künye: cues.headings)");
  });

  it("uçuştaki damga bitmeden ikinci tıklama YENİ damga yazmaz", async () => {
    const { doc, node } = fakeDoc();
    let calls = 0;
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    bindUnboundRecordClicks({
      doc,
      start: () => {},
      stop: () => {},
      mark: async () => {
        calls++;
        await gate;
        return { ok: true, count: calls, text: "damga yazıldı" };
      },
    });
    applyRecordRow(ACTIVE, { doc, connected: true });
    node(HEADING_MARK_IDS.input).value = "0";
    doc.fireClick(RECORD_ROW_IDS.mark);
    doc.fireClick(RECORD_ROW_IDS.mark);
    await flush();
    expect(calls).toBe(1, "uçuş sırasında ikinci tıklama yok sayılır");
    release();
    await flush();
    // Kilit çözüldükten sonra yeni tıklama yine damgalar.
    doc.fireClick(RECORD_ROW_IDS.mark);
    await flush();
    expect(calls).toBe(2);
  });

  it("kayıt yokken damga YAZILMAZ: düğme kapalı, not 'önce kaydı başlat' der", async () => {
    const { doc, node } = fakeDoc();
    let calls = 0;
    bindUnboundRecordClicks({ doc, start: () => {}, stop: () => {}, mark: async () => calls++ });
    applyRecordRow({ ...ACTIVE, active: false, stoppedMs: 1_005_000 }, { doc, connected: true });
    node(HEADING_MARK_IDS.input).value = "90";
    doc.fireClick(RECORD_ROW_IDS.mark);
    await flush();
    expect(calls).toBe(0, "kapalı düğme delegasyonda da iş yapmaz");
    // Doğrudan çağrı yolu aynı kapıyı aynı metinle kapatır (tek kaynak).
    const result = await markRecordedHeading({ doc, active: false, mark: async () => calls++ });
    expect(result.ok).toBe(false);
    expect(node(HEADING_MARK_IDS.note).textContent).toBe(HEADING_INACTIVE_TEXT);
    expect(HEADING_INACTIVE_TEXT).toContain("önce kaydı başlat");
    expect(calls).toBe(0);
  });

  it("360° kuzey olarak künyeye gider; not ana yön listesinden gelir", async () => {
    const { doc, node } = fakeDoc();
    const calls = [];
    node(HEADING_MARK_IDS.input).value = "360";
    const result = await markRecordedHeading({
      doc,
      active: true,
      mark: async (...args) => {
        calls.push(args);
        return { ok: true, count: 1, text: "1 bilinen yön işareti kayıtta (künye: cues.headings)" };
      },
    });
    // 360 → 0 ve not `HEADING_CARDINALS`ten (ikinci ad tablosu yok).
    expect(calls).toEqual([[0, "Kuzey", null]]);
    expect(result.ok).toBe(true);
    expect(node(HEADING_MARK_IDS.note).textContent).toContain("cues.headings");
  });

  it("boş girdi köprüye ULAŞMAZ (künyeye yazılmaz)", async () => {
    const { doc, node } = fakeDoc();
    let calls = 0;
    node(HEADING_MARK_IDS.input).value = "   ";
    const result = await markRecordedHeading({ doc, active: true, mark: async () => calls++ });
    expect(result).toMatchObject({ ok: false, reason: "parse", count: 0 });
    expect(node(HEADING_MARK_IDS.note).textContent).toContain("sayı değil");
    expect(calls).toBe(0);
  });

  it("geçersiz yön damgalanmaz (0–360 dışı reddedilir)", async () => {
    const { doc, node } = fakeDoc();
    let calls = 0;
    node(HEADING_MARK_IDS.input).value = "400";
    const result = await markRecordedHeading({ doc, active: true, mark: async () => calls++ });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("parse");
    expect(node(HEADING_MARK_IDS.note).textContent).toContain("0–360");
    expect(calls).toBe(0);
  });

  it("panel bağlıyken damga delegasyonu susar (çift damga yok)", async () => {
    const { doc, node } = fakeDoc({ bound: true });
    let calls = 0;
    bindUnboundRecordClicks({ doc, start: () => {}, stop: () => {}, mark: async () => calls++ });
    applyRecordRow(ACTIVE, { doc, connected: true });
    node(HEADING_MARK_IDS.input).value = "180";
    doc.fireClick(RECORD_ROW_IDS.mark);
    await flush();
    expect(calls).toBe(0);
  });
});

describe("kayıt satırı — tel bağlantısı (kaynak kilidi)", () => {
  const root = process.cwd();
  const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

  it("deviceLink oturum durumunu satıra yazar ve globâl düğmeleri bağlar", () => {
    const dev = read("ui/ui/deviceLink.js");
    expect(dev).toContain('import { applyRecordRow, bindUnboundRecordClicks }');
    expect(dev).toContain('import { markRecordedHeading }');
    // Durum her tazelendiğinde (bağlan/başlat/durdur/1 s poll) satır da yazılır.
    expect(dev).toMatch(/SESSION\.setRecord\(mergeRecordStatus\([\s\S]{0,900}applyRecordRow\(/);
    // Aynı belge delegasyonu: başlat/durdur + ⚑ damga tek yerde.
    expect(dev).toMatch(/bindUnboundRecordClicks\(\{[\s\S]{0,200}start: startSessionRecording,[\s\S]{0,120}stop: stopSessionRecording,[\s\S]{0,120}mark: markSessionHeadingReference,/);
    expect(dev).toContain("export async function markSessionHeadingReference()");
    expect(dev).toContain("active: SESSION.record()?.active === true");
    // Açılışta Rust durumu okunur (panel beklemeden).
    expect(dev).toContain("void refreshRecordStatus();");
  });

  it("CANLI paneli kendi dinleyicisini korur, damga aynı doğrulama kaynağını kullanır", () => {
    const panel = read("ui/live/livePanel.js");
    expect(panel).toContain('$("btn-live-record-stop")?.addEventListener("click"');
    expect(panel).toContain('$("btn-live-ref-mark")?.addEventListener("click"');
    expect(panel).toContain("recordStatusText(record)");
    expect(panel).toContain("parseHeadingReference");
    const row = read("ui/device/recordRow.js");
    expect(row).toContain("recordStatusText(record");
    // Damga modülü ayrıştırma/ana yön listesini TEKRAR yazmaz; kaynaktan alır.
    const mark = read("ui/device/recordMark.js");
    expect(mark).toContain('from "../live/headingReference.js"');
    expect(mark).not.toContain("0, 90, 180, 270");
    // Panel sahipliği kapısı iki yerde aynı işaret: body[data-live-bound].
    expect(panel).toContain('document.body.dataset.liveBound = "1"');
    expect(row).toContain('doc?.body?.dataset?.liveBound === "1"');
  });
});
