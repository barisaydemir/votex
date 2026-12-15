/**
 * recordingDom.js — ölçüm ekranı testlerinin TEK DOM taklidi.
 *
 * `recordingPanel` (ve ortak eylem çubuğunun CANLI 3D/RADAR davranış
 * testleri) import anında `document.getElementById` ile düğüm toplar; Node'da
 * DOM yok. Bu dosya yalnız panellerin dokunduğu yuvaları (metin/HTML,
 * dinleyici, sınıf) karşılar — yerleşim/çizim kararı VERMEZ.
 *
 * Ön yükleme deseni: taklit kurulur, panel import'u üst düzey `await` ile
 * COLLECT'te biter (dosya düzeyinde `installRecordingDom(); const panel = await
 * import(...)`). Import hook içinde await edilirse süresi `hookTimeout`a
 * sayılır (ölçüldü: 20 yakıcıda 1 s eşiğini aşıyordu).
 */

/** Testlerin okuduğu düğüm kaydı: `els["recording-rows"]`. */
export const els = {};

/** Sahte DOM düğümü — panel yalnız metin/HTML yazar ve dinleyici bağlar. */
export function makeEl(id) {
  const classes = new Set();
  const el = {
    id,
    tagName: "DIV",
    className: "",
    textContent: "",
    title: "",
    value: "",
    checked: false,
    disabled: false,
    hidden: false,
    type: "",
    style: {},
    dataset: {},
    attrs: {},
    children: [],
    _handlers: {},
    width: 320,
    height: 200,
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name);
          else classes.add(name);
        } else if (force) classes.add(name);
        else classes.delete(name);
      },
      contains: (name) => classes.has(name),
    },
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
    getAttribute(name) {
      return this.attrs[name] ?? null;
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
    focus() {
      globalThis.document.activeElement = this;
    },
    hasAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs, name);
    },
    append(...nodes) {
      this.children.push(...nodes);
    },
    appendChild(node) {
      this.children.push(node);
      return node;
    },
    replaceChildren(...nodes) {
      this.children = [...nodes];
    },
    addEventListener(type, fn) {
      (this._handlers[type] = this._handlers[type] || []).push(fn);
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 240 }),
    getContext: () => null,
    click() {
      for (const fn of this._handlers.click || []) fn({ target: this });
    },
    dispatch(type, event = {}) {
      for (const fn of this._handlers[type] || []) fn({ target: this, ...event });
    },
  };
  let inner = "";
  Object.defineProperty(el, "innerHTML", {
    get: () => inner,
    set: (value) => {
      inner = String(value ?? "");
      if (!inner) el.children = [];
    },
  });
  return el;
}

/**
 * `document` taklidini kur. `bodyDataset` modül damgası isteyen dosya içindir
 * (`recordingFrameStep` → `{ module: "recording" }`).
 */
export function installRecordingDom({ bodyDataset = {} } = {}) {
  const bodyClasses = new Set();
  globalThis.document = {
    body: {
      dataset: bodyDataset,
      classList: {
        add: (...names) => names.forEach((name) => bodyClasses.add(name)),
        remove: (...names) => names.forEach((name) => bodyClasses.delete(name)),
        toggle: (name, force) => {
          if (force === undefined) {
            if (bodyClasses.has(name)) bodyClasses.delete(name);
            else bodyClasses.add(name);
          } else if (force) bodyClasses.add(name);
          else bodyClasses.delete(name);
        },
        contains: (name) => bodyClasses.has(name),
      },
    },
    // Belge dinleyicileri SAKLANIR: paneller kendi olaylarını buraya bağlar
    // (ör. CANLI 3D `votex:live-scene-cleared`); yutan taklit bağlanmayı gizler.
    _listeners: {},
    addEventListener(type, fn) {
      (this._listeners[type] = this._listeners[type] || []).push(fn);
    },
    removeEventListener(type, fn) {
      const list = this._listeners[type] || [];
      this._listeners[type] = list.filter((item) => item !== fn);
    },
    getElementById: (id) => {
      if (!els[id]) els[id] = makeEl(id);
      return els[id];
    },
    querySelectorAll: () => [],
    createElement: (tag) => {
      const node = makeEl(String(tag));
      node.tagName = String(tag).toUpperCase();
      return node;
    },
  };
}

/** Bekleyen mikro görevleri boşalt (panel zincirleri asenkron). */
export async function flushDom(rounds = 8) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
}
