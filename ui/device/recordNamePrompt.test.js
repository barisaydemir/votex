/**
 * recordNamePrompt.test.js — "kayda isim ver" penceresinin SAF kuralları.
 *
 * Test HÜKÜM VERMEZ: pencere ne zaman açılır, "Hayır" ne yazar, ad nasıl
 * temizlenir ve pencere kapandıktan sonra ikinci kez açılabilir mi — bunlar
 * kilitlenir. Diske yazma Rust'ta (`write_analysis_note`); burada dosya yok.
 */
import { describe, expect, it } from "vitest";

import {
  RECORD_NAME_CHOICE_LIMIT,
  RECORD_NAME_IDS,
  RECORD_NAME_NO_DIALOG,
  fillRecordNameChoices,
  openRecordNameDialog,
  recentRecordNameChoices,
  recordNameChoice,
  recordNameFallback,
  recordNamePromptState,
  recordNamePromptText,
  recordNameResultText,
} from "./recordNamePrompt.js";

/** Pendere düğümlerini taşıyan sahte belge (proje standardı: jsdom yok). */
function fakeDoc({ withModal = true } = {}) {
  const nodes = new Map();
  let doc = null;
  const focusNode = (node) => {
    node.focused = (node.focused || 0) + 1;
    if (doc) doc.activeElement = node;
  };
  const ids = withModal
    ? [
        RECORD_NAME_IDS.modal,
        RECORD_NAME_IDS.input,
        RECORD_NAME_IDS.save,
        RECORD_NAME_IDS.skip,
        RECORD_NAME_IDS.message,
        RECORD_NAME_IDS.choices,
        RECORD_NAME_IDS.hint,
      ]
    : [];
  for (const id of ids) {
    const handlers = new Map();
    nodes.set(id, {
      id,
      hidden: true,
      value: "",
      placeholder: "",
      textContent: "",
      dataset: {},
      focused: 0,
      children: [],
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      replaceChildren(...next) {
        this.children = [...next];
      },
      addEventListener: (type, fn) => handlers.set(type, fn),
      removeEventListener: (type) => handlers.delete(type),
      fire: (type, event = {}) => handlers.get(type)?.(event),
      handlers,
      focus() {
        focusNode(this);
      },
    });
  }
  const docHandlers = new Map();
  doc = {
    getElementById: (id) => nodes.get(id) || null,
    // Hızlı ad düğmeleri bu yolla kurulur (proje standardı: gerçek DOM yok).
    createElement: (tag) => {
      const handlers = new Map();
      return {
        tagName: String(tag).toUpperCase(),
        className: "",
        textContent: "",
        title: "",
        ariaLabel: "",
        type: "",
        focused: 0,
        children: [],
        appendChild(child) {
          this.children.push(child);
          return child;
        },
        addEventListener: (type, fn) => handlers.set(type, fn),
        removeEventListener: (type) => handlers.delete(type),
        fire: (type, event = {}) => handlers.get(type)?.(event),
        focus() {
          focusNode(this);
        },
      };
    },
    addEventListener: (type, fn) => docHandlers.set(type, fn),
    removeEventListener: (type) => docHandlers.delete(type),
    fire: (type, event = {}) => docHandlers.get(type)?.(event),
    handlers: docHandlers,
    activeElement: null,
  };
  return { doc, node: (id) => nodes.get(id) };
}

/** Hızlı ad kutularındaki AD düğmeleri (kutu: sarmalayıcı + ad + ×). */
function chipButtons(box) {
  return box.children.map((item) =>
    Array.isArray(item.children) && item.children.length ? item.children[0] : item,
  );
}

function chipTexts(box) {
  return chipButtons(box).map((button) => button.textContent);
}

const LOCAL_MS = new Date(2026, 11, 8, 14, 32).getTime();

describe("varsayılan ad — tarih ve saat", () => {
  it("kaydın zamanını gg.aa.yyyy ss:dd biçiminde yazar", () => {
    expect(recordNameFallback(LOCAL_MS)).toBe("08.12.2026 14:32");
  });

  it("ölçülmemiş zamanda uydurma tarih basmaz", () => {
    expect(recordNameFallback(0)).toBe("kayıt");
    expect(recordNameFallback(Number.NaN)).toBe("kayıt");
  });
});

describe("pencere kapısı", () => {
  it("kayıt yolu yoksa pencere açılmaz (ad yazılacak dosya yok)", () => {
    const state = recordNamePromptState({ active: false, path: null }, LOCAL_MS);
    expect(state.show).toBe(false);
    expect(state.reason).toContain("açık kayıt yok");
    expect(recordNamePromptText(state)).toBe(state.reason);
  });

  it("açık kayıtta dosya adı ve varsayılan ad taşınır", () => {
    const state = recordNamePromptState(
      { active: true, path: "C:\\r\\cihaz-ble-20261208-143200-001.bin" },
      LOCAL_MS,
    );
    expect(state.show).toBe(true);
    expect(state.fileName).toBe("cihaz-ble-20261208-143200-001.bin");
    expect(state.fallback).toBe("08.12.2026 14:32");
    const text = recordNamePromptText(state);
    expect(text).toContain(state.fileName);
    expect(text).toContain("08.12.2026 14:32");
    expect(text).toContain("Hayır");
  });
});

describe("girdi → ad", () => {
  it("boş girdi tarih-saat adına düşer (ad uydurulmaz)", () => {
    expect(recordNameChoice("   ", "08.12.2026 14:32")).toEqual({
      name: "08.12.2026 14:32",
      typed: false,
    });
  });

  it("yazılan ad temizlenir/kırpılır", () => {
    expect(recordNameChoice("  Kuzey\ntünel  ", "x")).toEqual({ name: "Kuzeytünel", typed: true });
    const long = recordNameChoice("a".repeat(120), "x");
    expect(long.name).toHaveLength(80);
  });
});

describe("sonuç satırı", () => {
  it("ad verildiğinde yazılan ad + dosya, verilmediğinde tarih-saat söylenir", () => {
    const saved = { ok: true, name: "Kuzey tünel", fileName: "a.bin" };
    expect(recordNameResultText({ typed: true, name: "Kuzey tünel" }, saved)).toContain("ad kaydedildi");
    expect(recordNameResultText({ typed: false, name: "08.12.2026 14:32" }, saved)).toBe(
      "ad verilmedi — tarih ve saatle kaydedildi: 08.12.2026 14:32",
    );
  });

  it("yazma başarısızsa uydurma \"kaydedildi\" demez", () => {
    const text = recordNameResultText({ typed: true, name: "Kuzey" }, { ok: false, reason: "disk dolu" });
    expect(text).toContain("ad yazılamadı");
    expect(text).not.toContain("kaydedildi");
  });
});

describe("hızlı ad seçimi — son kullanılan adlar", () => {
  it("adlar kitaplıktan okunur: boş/a/yinelenen atlanır, sıra korunur", () => {
    const rows = [
      { name: "  su sarnıcı " },
      { name: null },
      { name: "SU SARNICI" },
      { name: "tunel" },
      { name: "" },
      { name: "kaya2" },
    ];
    expect(recentRecordNameChoices(rows)).toEqual(["su sarnıcı", "tunel", "kaya2"]);
    expect(recentRecordNameChoices(null)).toEqual([]);
  });

  it("tarih-saat adı (Hayır'ın sonucu) önerilmez — sahada ad değildir", () => {
    const rows = [{ name: "09.12.2026 05:46" }, { name: "ev" }];
    expect(recentRecordNameChoices(rows)).toEqual(["ev"]);
  });

  it("en fazla 6 ad; limit değiştirilebilir, 0/bozuk limit boş liste", () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ name: `ad ${i}` }));
    expect(recentRecordNameChoices(rows)).toHaveLength(RECORD_NAME_CHOICE_LIMIT);
    expect(recentRecordNameChoices(rows, { limit: 2 })).toEqual(["ad 0", "ad 1"]);
    expect(recentRecordNameChoices(rows, { limit: 0 })).toEqual([]);
    expect(recentRecordNameChoices(rows, { limit: "x" })).toEqual([]);
  });

  it("gizlenen ad listeye girmez (harf farkı da gizli sayılır)", () => {
    const rows = [
      { name: "deneme 4" },
      { name: "kaya" },
      { name: "Deneme 4" },
      { name: "ev" },
    ];
    expect(recentRecordNameChoices(rows, { hidden: ["DENEME 4"] })).toEqual(["kaya", "ev"]);
  });

  it("gizli ad süzülür, sınır SONRA uygulanır — boşalan yeri sonraki ad alır", () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ name: `ad ${i}` }));
    expect(recentRecordNameChoices(rows, { limit: 3, hidden: ["ad 0", "ad 1"] })).toEqual([
      "ad 2",
      "ad 3",
      "ad 4",
    ]);
  });
});

describe("pencere davranışı", () => {
  const state = () =>
    recordNamePromptState(
      { active: true, path: "C:\\r\\cihaz-ble-20261208-143200-001.bin" },
      LOCAL_MS,
    );

  it("Kaydet yazılan adı döndürür ve pencereyi kapatır", async () => {
    const { doc, node } = fakeDoc();
    const pending = openRecordNameDialog({ doc, state: state() });
    expect(node(RECORD_NAME_IDS.modal).hidden).toBe(false);
    expect(node(RECORD_NAME_IDS.message).textContent).toContain("Hayır");
    expect(node(RECORD_NAME_IDS.input).focused).toBe(1);
    node(RECORD_NAME_IDS.input).value = "  Kuzey tünel  ";
    node(RECORD_NAME_IDS.save).fire("click");
    const answer = await pending;
    expect(answer).toMatchObject({ name: "Kuzey tünel", typed: true });
    expect(node(RECORD_NAME_IDS.modal).hidden).toBe(true);
    // Dinleyiciler bırakıldı: ikinci tıklama eski sözü çözmez.
    expect(doc.handlers.has("keydown")).toBe(false);
  });

  it("Hayır tarih ve saatle adlandırır", async () => {
    const { doc, node } = fakeDoc();
    const pending = openRecordNameDialog({ doc, state: state() });
    node(RECORD_NAME_IDS.input).value = "yazılan ama vazgeçilen";
    node(RECORD_NAME_IDS.skip).fire("click");
    await expect(pending).resolves.toMatchObject({
      name: "08.12.2026 14:32",
      typed: false,
    });
  });

  it("Enter kaydeder, Escape vazgeçer (tarih-saat)", async () => {
    const { doc, node } = fakeDoc();
    const first = openRecordNameDialog({ doc, state: state() });
    const input = node(RECORD_NAME_IDS.input);
    input.value = "Güney oda";
    doc.fire("keydown", { key: "Enter", target: input, preventDefault() {} });
    await expect(first).resolves.toMatchObject({ name: "Güney oda", typed: true });

    const second = openRecordNameDialog({ doc, state: state() });
    doc.fire("keydown", { key: "Escape", preventDefault() {} });
    await expect(second).resolves.toMatchObject({ name: "08.12.2026 14:32", typed: false });
  });

  it("Tab sırası: girdi → ad düğmeleri (ad + ×) → Kaydet → Hayır → başa döner", async () => {
    const { doc, node } = fakeDoc();
    const pending = openRecordNameDialog({
      doc,
      state: { ...state(), choices: ["su sarnıcı", "tunel"] },
    });
    const input = node(RECORD_NAME_IDS.input);
    const save = node(RECORD_NAME_IDS.save);
    const skip = node(RECORD_NAME_IDS.skip);
    const box = node(RECORD_NAME_IDS.choices);
    const firstChoice = chipButtons(box)[0];
    const firstHide = box.children[0].children[1];
    const tab = (shiftKey = false) => doc.fire("keydown", { key: "Tab", shiftKey, preventDefault() {} });

    expect(doc.activeElement).toBe(input);
    tab();
    expect(doc.activeElement).toBe(firstChoice);
    tab();
    expect(doc.activeElement).toBe(firstHide);
    tab();
    expect(doc.activeElement).toBe(chipButtons(box)[1]);
    tab();
    expect(doc.activeElement).toBe(box.children[1].children[1]);
    tab();
    expect(doc.activeElement).toBe(save);
    tab();
    expect(doc.activeElement).toBe(skip);
    // Pencere DIŞINA çıkmaz: son öğeden sonra girdiye döner.
    tab();
    expect(doc.activeElement).toBe(input);
    // Shift+Tab geri sarar.
    tab(true);
    expect(doc.activeElement).toBe(skip);
    expect(save.focused).toBe(1);
    skip.fire("click");
    await pending;
  });

  it("ad düğmesi yokken Tab yalnız girdi → Kaydet → Hayır arasında döner", async () => {
    const { doc, node } = fakeDoc();
    const pending = openRecordNameDialog({ doc, state: state() });
    const input = node(RECORD_NAME_IDS.input);
    const save = node(RECORD_NAME_IDS.save);
    const skip = node(RECORD_NAME_IDS.skip);
    const tab = () => doc.fire("keydown", { key: "Tab", preventDefault() {} });
    expect(doc.activeElement).toBe(input);
    tab();
    expect(doc.activeElement).toBe(save);
    tab();
    expect(doc.activeElement).toBe(skip);
    tab();
    expect(doc.activeElement).toBe(input);
    save.fire("click");
    await pending;
  });

  it("odak düğmedeyken Escape yine vazgeçer (tarih-saat)", async () => {
    const { doc, node } = fakeDoc();
    const pending = openRecordNameDialog({ doc, state: state() });
    node(RECORD_NAME_IDS.save).focus();
    doc.fire("keydown", { key: "Escape", preventDefault() {} });
    await expect(pending).resolves.toMatchObject({
      name: "08.12.2026 14:32",
      typed: false,
    });
  });

  it("boş Kaydet tarih-saat adına düşer (operatör yazmadı)", async () => {
    const { doc, node } = fakeDoc();
    const pending = openRecordNameDialog({ doc, state: state() });
    node(RECORD_NAME_IDS.save).fire("click");
    await expect(pending).resolves.toMatchObject({
      name: "08.12.2026 14:32",
      typed: false,
    });
  });

  it("hızlı ad düğmesi YALNIZ girdiyi doldurur, Enter seçilen adı kaydeder", async () => {
    const { doc, node } = fakeDoc();
    const pending = openRecordNameDialog({
      doc,
      state: { ...state(), choices: ["su sarnıcı", "tunel"] },
    });
    const box = node(RECORD_NAME_IDS.choices);
    expect(box.hidden).toBe(false);
    expect(chipTexts(box)).toEqual(["su sarnıcı", "tunel"]);
    chipButtons(box)[1].fire("click");
    // Ad YAZILMADI: yalnız girdi doldu, pencere açık kaldı.
    expect(node(RECORD_NAME_IDS.input).value).toBe("tunel");
    expect(node(RECORD_NAME_IDS.modal).hidden).toBe(false);
    doc.fire("keydown", {
      key: "Enter",
      target: node(RECORD_NAME_IDS.input),
      preventDefault() {},
    });
    await expect(pending).resolves.toMatchObject({ name: "tunel", typed: true });
    // Kapanışta liste temizlenir: bir sonraki pencere eski düğmeleri taşımaz.
    expect(box.children).toEqual([]);
    expect(box.hidden).toBe(true);
  });

  it("öneri yoksa kutu gizli kalır (boş düğme basılmaz)", () => {
    const { doc, node } = fakeDoc();
    openRecordNameDialog({ doc, state: state() });
    expect(node(RECORD_NAME_IDS.choices).hidden).toBe(true);
    expect(node(RECORD_NAME_IDS.choices).children).toEqual([]);
  });

  it("sonradan gelen adlar açık pencereye yazılır; kapanmış pencereye yazılmaz", async () => {
    const { doc, node } = fakeDoc();
    const pending = openRecordNameDialog({ doc, state: state() });
    expect(fillRecordNameChoices(["su sarnıcı", "ev"], { doc })).toBe(2);
    expect(chipTexts(node(RECORD_NAME_IDS.choices))).toEqual(["su sarnıcı", "ev"]);
    node(RECORD_NAME_IDS.save).fire("click");
    await pending;
    // Pencere kapalı: geç yazım düğme BIRAKMAZ.
    expect(fillRecordNameChoices(["kaya"], { doc })).toBe(0);
    expect(node(RECORD_NAME_IDS.choices).children).toEqual([]);
  });

  it("adın yanındaki × adı gizler, yerine sonraki adı basar", () => {
    const { doc, node } = fakeDoc();
    openRecordNameDialog({ doc, state: state() });
    const box = node(RECORD_NAME_IDS.choices);
    const hidden = [];
    expect(
      fillRecordNameChoices(["deneme 4", "kaya", "ev"], {
        doc,
        hidden,
        onHide: (name) => hidden.push(name),
      }),
    ).toBe(3);
    expect(chipTexts(box)).toEqual(["deneme 4", "kaya", "ev"]);
    expect(node(RECORD_NAME_IDS.hint).hidden).toBe(false);
    const hideButton = box.children[0].children[1];
    expect(hideButton.className).toBe("record-name-choice-hide");
    expect(hideButton.ariaLabel).toContain("deneme 4");
    hideButton.fire("click");
    // Gizleme depoya yazıldı ve düğme listeden düştü — girdi DOLMADI.
    expect(hidden).toEqual(["deneme 4"]);
    expect(chipTexts(box)).toEqual(["kaya", "ev"]);
    expect(node(RECORD_NAME_IDS.input).value).toBe("");
    // Gizli ad artık yeniden basılmaz (süzgeç aynı listede çalıştı).
    fillRecordNameChoices(["deneme 4", "kaya", "ev"], { doc, hidden: ["deneme 4"] });
    expect(chipTexts(box)).toEqual(["kaya", "ev"]);
  });

  it("gizli ad pencerede HİÇ düğme olmaz (depodan gelen gizli liste)", () => {
    const { doc, node } = fakeDoc();
    openRecordNameDialog({
      doc,
      state: { ...state(), choices: ["deneme 4", "kaya"], hidden: ["DENEME 4"] },
    });
    expect(chipTexts(node(RECORD_NAME_IDS.choices))).toEqual(["kaya"]);
  });

  it("pencere DOM'da yoksa akış DURMAZ: tarih-saat adıyla döner", async () => {
    const { doc } = fakeDoc({ withModal: false });
    const answer = await openRecordNameDialog({ doc, state: state() });
    expect(answer.name).toBe("08.12.2026 14:32");
    expect(answer.reason).toBe(RECORD_NAME_NO_DIALOG);
  });

  it("açık pencere ikinci kez açılmaz", async () => {
    const { doc, node } = fakeDoc();
    const first = openRecordNameDialog({ doc, state: state() });
    const second = await openRecordNameDialog({ doc, state: state() });
    expect(second.reason).toContain("zaten açık");
    node(RECORD_NAME_IDS.save).fire("click");
    await first;
  });
});
