import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  SHORTCUT_ACTIONS,
  applyDeckShortcut,
  bindRecordingShortcuts,
  isEditableTarget,
  resetRecordingShortcutsForTests,
  shortcutActionFor,
} from "../recordingShortcuts.js";
import { bindRecordingDeck, resetRecordingDeckForTests } from "../recordingDeck.js";

const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

/**
 * TEK KLAVYE SETİ — R · Space · F · Ctrl/Cmd+S.
 *
 * Kilitlenen iddialar: aynı tuş üç ölçüm ekranında aynı düğmeye basar, odak
 * metin alanındayken hiçbir eylem koşmaz, belge başına TEK keydown dinleyicisi
 * vardır (sekme değişimi dinleyici biriktirmez), pasif düğme sessizce yutulmaz.
 */

const BUTTON_IDS = [
  "btn-live-record-start",
  "btn-live-record-stop",
  "btn-live-replay-start",
  "btn-live-replay-stop",
  "btn-screen-frame-save",
  "btn-recording-name-save",
];

function makeDoc(module = "live") {
  const clicks = [];
  const listeners = new Map();
  const buttons = {};
  for (const id of BUTTON_IDS) {
    buttons[id] = {
      id,
      disabled: id.endsWith("-stop"),
      click: () => clicks.push(id),
    };
  }
  const input = { id: "recording-name", tagName: "INPUT", disabled: false };
  const doc = {
    body: { dataset: { module } },
    getElementById: (id) => buttons[id] || (id === "recording-name" ? input : null),
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent: vi.fn(),
  };
  return { doc, clicks, listeners, buttons, input };
}

function keyEvent(key, overrides = {}) {
  return {
    key,
    code: key === " " ? "Space" : `Key${key.toUpperCase()}`,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    target: { tagName: "BODY" },
    preventDefault: vi.fn(),
    ...overrides,
  };
}

const fire = (doc, event, type = "keydown") => {
  const handlers = doc.__listeners?.get(type) || [];
  for (const handler of handlers) handler(event);
};

let originalDocument;
beforeEach(() => {
  originalDocument = globalThis.document;
  resetRecordingShortcutsForTests();
});
afterEach(() => {
  globalThis.document = originalDocument;
});

describe("kısayol kararı — saf", () => {
  it("R · Space · F · Ctrl/Cmd+S eşlenir; başka tuş eşlenmez", () => {
    expect(shortcutActionFor(keyEvent("r"))).toBe(SHORTCUT_ACTIONS.record);
    expect(shortcutActionFor(keyEvent("R"))).toBe(SHORTCUT_ACTIONS.record);
    expect(shortcutActionFor(keyEvent(" "))).toBe(SHORTCUT_ACTIONS.replay);
    expect(shortcutActionFor(keyEvent("f"))).toBe(SHORTCUT_ACTIONS.frame);
    expect(shortcutActionFor(keyEvent("s", { ctrlKey: true }))).toBe(SHORTCUT_ACTIONS.name);
    expect(shortcutActionFor(keyEvent("s", { metaKey: true }))).toBe(SHORTCUT_ACTIONS.name);
    expect(shortcutActionFor(keyEvent("x"))).toBeNull();
    expect(shortcutActionFor(keyEvent("r", { altKey: true }))).toBeNull();
    expect(shortcutActionFor(keyEvent("s"))).toBeNull();
  });

  it("odak input/textarea/select/contentEditable ise hiçbir eylem yok", () => {
    for (const target of [
      { tagName: "INPUT" },
      { tagName: "TEXTAREA" },
      { tagName: "SELECT" },
      { tagName: "DIV", isContentEditable: true },
    ]) {
      expect(isEditableTarget(target)).toBe(true);
      expect(shortcutActionFor(keyEvent("r", { target }))).toBeNull();
      expect(shortcutActionFor(keyEvent("s", { ctrlKey: true, target }))).toBeNull();
    }
    expect(isEditableTarget({ tagName: "BODY" })).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });

  it("tuş tekrarı (repeat) ve Ctrl/Cmd olmayan başka komutlar yutulmaz", () => {
    expect(shortcutActionFor(keyEvent("r", { repeat: true }))).toBeNull();
    expect(shortcutActionFor(keyEvent("z", { ctrlKey: true }))).toBeNull();
  });
});

describe("bağlama — tek dinleyici, üç ekran aynı iş", () => {
  it("üç ölçüm ekranında R aynı kayıt düğmesine basar", () => {
    for (const module of ["live", "radar", "recording"]) {
      resetRecordingShortcutsForTests();
      const { doc, clicks, listeners } = makeDoc(module);
      doc.__listeners = listeners;
      bindRecordingShortcuts({ doc });
      fire(doc, keyEvent("r"));
      expect(clicks).toEqual(["btn-live-record-start"]);
    }
  });

  it("kayıt/oynatma sürerken aynı tuş DURDUR düğmesine basar", () => {
    const { doc, clicks, listeners, buttons } = makeDoc("radar");
    doc.__listeners = listeners;
    buttons["btn-live-record-start"].disabled = true;
    buttons["btn-live-record-stop"].disabled = false;
    buttons["btn-live-replay-start"].disabled = true;
    buttons["btn-live-replay-stop"].disabled = false;
    bindRecordingShortcuts({ doc });
    fire(doc, keyEvent("r"));
    fire(doc, keyEvent(" "));
    expect(clicks).toEqual(["btn-live-record-stop", "btn-live-replay-stop"]);
  });

  it("F kare, Ctrl+S ve Cmd+S ad düğmesine basar", () => {
    const { doc, clicks, listeners } = makeDoc("recording");
    doc.__listeners = listeners;
    bindRecordingShortcuts({ doc });
    fire(doc, keyEvent("f"));
    fire(doc, keyEvent("s", { ctrlKey: true }));
    fire(doc, keyEvent("s", { metaKey: true }));
    expect(clicks).toEqual([
      "btn-screen-frame-save",
      "btn-recording-name-save",
      "btn-recording-name-save",
    ]);
  });

  it("aynı belgeye üç kez bağlanmak TEK dinleyici kurar; tuş bir kez işler", () => {
    const { doc, clicks, listeners } = makeDoc("live");
    doc.__listeners = listeners;
    expect(bindRecordingShortcuts({ doc })).toBe(true);
    expect(bindRecordingShortcuts({ doc })).toBe(false);
    expect(bindRecordingShortcuts({ doc })).toBe(false);
    expect(listeners.get("keydown")).toHaveLength(1);
    fire(doc, keyEvent("r"));
    expect(clicks).toEqual(["btn-live-record-start"]);
  });

  it("input odağında dinleyici çalışsa da eylem yok, preventDefault yok", () => {
    const { doc, clicks, listeners } = makeDoc("live");
    doc.__listeners = listeners;
    bindRecordingShortcuts({ doc });
    const event = keyEvent("r", { target: { tagName: "INPUT" } });
    fire(doc, event);
    expect(clicks).toEqual([]);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("deste görünmeyen modülde ve pasif düğmede tuş yutulmaz", () => {
    const { doc, clicks, listeners, buttons } = makeDoc("csv");
    doc.__listeners = listeners;
    bindRecordingShortcuts({ doc });
    const wrong = keyEvent("r");
    fire(doc, wrong);
    expect(clicks).toEqual([]);
    expect(wrong.preventDefault).not.toHaveBeenCalled();

    const { doc: liveDoc, clicks: liveClicks, listeners: liveListeners, buttons: liveButtons } = makeDoc("live");
    liveDoc.__listeners = liveListeners;
    bindRecordingShortcuts({ doc: liveDoc });
    liveButtons["btn-live-record-start"].disabled = true;
    const idle = keyEvent("r");
    fire(liveDoc, idle);
    expect(liveClicks).toEqual([]);
    expect(idle.preventDefault).not.toHaveBeenCalled();
    expect(buttons["btn-live-record-start"].disabled).toBe(false);
  });
});

describe("deste kendi bağını kurar — livePanel'e bağımlı değil", () => {
  it("tek çağrı yeri rail; paneller ve deste livePanel bağlayıcısını taşımaz", () => {
    const deckSource = source("../recordingDeck.js");
    expect(deckSource).not.toContain("live/livePanel.js");
    expect(source("../../live/livePanel.js")).not.toContain("bindRecordingDeck");
    expect(source("../recordingPanel.js")).not.toContain("bindRecordingDeck");
    const railSource = source("../../modules/rail.js");
    expect(railSource).toContain("recordingDeck.js");
    expect((railSource.match(/bindRecordingDeck\(/g) || []).length).toBe(1);
  });

  it("bindRecordingDeck üç kez çağrılsa da tek klavye dinleyicisi kurar", async () => {
    const { doc, clicks, listeners } = makeDoc("recording");
    doc.__listeners = listeners;
    globalThis.document = doc;
    resetRecordingDeckForTests();
    bindRecordingDeck();
    bindRecordingDeck();
    bindRecordingDeck();
    expect(listeners.get("keydown")).toHaveLength(1);
    fire(doc, keyEvent(" "));
    expect(clicks).toEqual(["btn-live-replay-start"]);
  });
});

describe("eylem uygulaması — doğrudan", () => {
  it("ad alanı pasifken Ctrl+S yazmaz", () => {
    const { doc, clicks, input } = makeDoc("live");
    input.disabled = true;
    expect(applyDeckShortcut(SHORTCUT_ACTIONS.name, { doc })).toBe(false);
    expect(clicks).toEqual([]);
  });
});
