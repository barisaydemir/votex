import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GEO_PERMISSION_COMMAND,
  GEO_PERMISSION_EVENT,
  GEO_PERMISSION_RESOLVED_EVENT,
  GEO_PROMPT_IDS,
  GEO_PROMPT_TEXT,
  createGeoPermissionPrompt,
  permissionReplyArgs,
  permissionRequestText,
} from "../geoPermissionPrompt.js";

/** Küçük sahte DOM: istem yalnız createElement/appendChild/click kullanır. */
function fakeDocument() {
  const make = (tag) => ({
    tagName: String(tag).toUpperCase(),
    id: "",
    className: "",
    textContent: "",
    hidden: false,
    type: "",
    attributes: {},
    children: [],
    listeners: {},
    removed: false,
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
    addEventListener(type, handler) {
      (this.listeners[type] ||= []).push(handler);
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    click() {
      for (const handler of this.listeners.click || []) handler();
    },
    remove() {
      this.removed = true;
    },
  });
  const body = make("body");
  const find = (node, id) => {
    if (node.id === id) return node;
    for (const child of node.children) {
      const hit = find(child, id);
      if (hit) return hit;
    }
    return null;
  };
  return {
    body,
    documentElement: body,
    createElement: (tag) => make(tag),
    getElementById: (id) => find(body, id),
  };
}

/** Enjekte edilebilir sahte Tauri köprüsü: olay yayıncısı + komut kaydı. */
function fakeBridge() {
  const handlers = new Map();
  const calls = [];
  return {
    handlers,
    calls,
    listen: vi.fn(async (event, handler) => {
      handlers.set(event, handler);
      return () => handlers.delete(event);
    }),
    invoke: vi.fn(async (command, args) => {
      calls.push({ command, args });
      return true;
    }),
  };
}

describe("geoPermissionPrompt — sözleşme", () => {
  it("yanıt gövdesi id'yi sayıya, allow'u boolean'a çevirir", () => {
    expect(permissionReplyArgs("7", 1)).toEqual({ id: 7, allow: true });
    expect(permissionReplyArgs(3, 0)).toEqual({ id: 3, allow: false });
  });

  it("istem metni URI varsa ekler, yoksa yalın kalır", () => {
    expect(permissionRequestText({})).toBe(GEO_PROMPT_TEXT);
    expect(permissionRequestText({ uri: "http://localhost:1420/" }))
      .toBe(`${GEO_PROMPT_TEXT} — http://localhost:1420/`);
  });
});

describe("geoPermissionPrompt — istem davranışı", () => {
  let bridge;
  let doc;
  let prompt;

  beforeEach(() => {
    bridge = fakeBridge();
    doc = fakeDocument();
    prompt = createGeoPermissionPrompt({
      root: doc,
      listen: bridge.listen,
      invoke: bridge.invoke,
    });
  });

  afterEach(() => {
    prompt?.destroy();
  });

  it("olay gelmeden istem GÖRÜNMEZ (tembel kurulum)", async () => {
    await prompt.start();
    expect(doc.getElementById(GEO_PROMPT_IDS.root)).toBeNull();
    expect(bridge.listen).toHaveBeenCalledWith(GEO_PERMISSION_EVENT, expect.any(Function));
  });

  it("istek olayı istemi açar ve 'İzin ver' komutu gönderir", async () => {
    await prompt.start();
    bridge.handlers.get(GEO_PERMISSION_EVENT)({ payload: { id: 4, uri: "" } });
    const box = doc.getElementById(GEO_PROMPT_IDS.root);
    expect(box).not.toBeNull();
    expect(box.hidden).toBe(false);
    expect(doc.getElementById(GEO_PROMPT_IDS.text).textContent).toBe(GEO_PROMPT_TEXT);

    doc.getElementById(GEO_PROMPT_IDS.allow).click();
    await vi.waitFor(() => expect(bridge.calls).toHaveLength(1));
    expect(bridge.calls[0]).toEqual({
      command: GEO_PERMISSION_COMMAND,
      args: { id: 4, allow: true },
    });
    await vi.waitFor(() => expect(box.hidden).toBe(true));
    expect(prompt.pending).toBeNull();
  });

  it("'Engelle' ret gönderir (allow=false)", async () => {
    await prompt.start();
    bridge.handlers.get(GEO_PERMISSION_EVENT)({ payload: { id: 9 } });
    doc.getElementById(GEO_PROMPT_IDS.deny).click();
    await vi.waitFor(() => expect(bridge.calls).toHaveLength(1));
    expect(bridge.calls[0].args).toEqual({ id: 9, allow: false });
  });

  it("komut hata verirse istem AÇIK kalır ve durum yazar", async () => {
    prompt.destroy();
    prompt = createGeoPermissionPrompt({
      root: doc,
      listen: bridge.listen,
      invoke: vi.fn(async () => { throw new Error("köprü yok"); }),
    });
    await prompt.start();
    bridge.handlers.get(GEO_PERMISSION_EVENT)({ payload: { id: 2 } });
    doc.getElementById(GEO_PROMPT_IDS.allow).click();
    await vi.waitFor(() => {
      expect(doc.getElementById(GEO_PROMPT_IDS.status).textContent).toContain("köprü yok");
    });
    expect(doc.getElementById(GEO_PROMPT_IDS.root).hidden).toBe(false);
    expect(prompt.pending).toMatchObject({ id: 2 });
  });

  it("başka yüzey yanıtladıysa (resolved) istem kapanır", async () => {
    await prompt.start();
    bridge.handlers.get(GEO_PERMISSION_EVENT)({ payload: { id: 11 } });
    bridge.handlers.get(GEO_PERMISSION_RESOLVED_EVENT)({ payload: { id: 12 } });
    expect(doc.getElementById(GEO_PROMPT_IDS.root).hidden).toBe(false);
    bridge.handlers.get(GEO_PERMISSION_RESOLVED_EVENT)({ payload: { id: 11 } });
    expect(doc.getElementById(GEO_PROMPT_IDS.root).hidden).toBe(true);
  });

  it("destroy dinleyicileri söker ve istemi kaldırır", async () => {
    await prompt.start();
    bridge.handlers.get(GEO_PERMISSION_EVENT)({ payload: { id: 5 } });
    prompt.destroy();
    expect(doc.getElementById(GEO_PROMPT_IDS.root).removed).toBe(true);
    expect(bridge.handlers.size).toBe(0);
  });
});
