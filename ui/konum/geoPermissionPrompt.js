/**
 * geoPermissionPrompt.js — #1: tarayıcı konumu izin istemi UYGULAMANIN.
 *
 * WebView2'nin kendi istemi bastırılır (Rust `SetHandled(true)` + deferral);
 * karar bu panelin gösterdiği istemden gelir:
 *
 *   Rust `geo-permission-request`  →  bu istem açılır
 *   "İzin ver"/"Engelle"           →  `respond_geo_permission` { id, allow }
 *   Rust `geo-permission-resolved` →  istem kapanır (başka yüzey yanıtladıysa)
 *
 * Modül DOM kurar ama karar VERMEZ: karar Rust tarafında uygulanır
 * (`src-tauri/src/geo_permission.rs`); burada ikinci bir izin kuralı yok.
 * `listen`/`invoke` enjekte edilebilir — birim testleri Tauri çalıştırmaz.
 */

/** Rust ile aynı olay/komut adları (tek kaynak: geo_permission.rs). */
export const GEO_PERMISSION_EVENT = "geo-permission-request";
export const GEO_PERMISSION_RESOLVED_EVENT = "geo-permission-resolved";
export const GEO_PERMISSION_COMMAND = "respond_geo_permission";

/** İstem düğüm kimlikleri — e2e ve testler bu sözlüğü okur. */
export const GEO_PROMPT_IDS = Object.freeze({
  root: "netkonum-perm-ask",
  text: "netkonum-perm-text",
  status: "netkonum-perm-status",
  allow: "netkonum-perm-allow",
  deny: "netkonum-perm-deny",
});

/** İstem başlığı (tek metin kaynağı). */
export const GEO_PROMPT_TEXT = "VOTEX konum izni istiyor";

/**
 * İstem metni: istek kimliği metne YAZILMAZ (gürültü), URI varsa eklenir.
 * @param {{id?:number, uri?:string}|null} [request]
 */
export function permissionRequestText(request = {}) {
  const uri = typeof request?.uri === "string" ? request.uri.trim() : "";
  return uri ? `${GEO_PROMPT_TEXT} — ${uri}` : GEO_PROMPT_TEXT;
}

/**
 * Komut gövdesi — `id` sayıya, `allow` boolean'a çevrilir (Tauri sözleşmesi).
 * @param {number|string} id
 * @param {boolean} allow
 * @returns {{id:number, allow:boolean}}
 */
export function permissionReplyArgs(id, allow) {
  return { id: Number(id), allow: Boolean(allow) };
}

const BOX_STYLE = [
  "position:fixed",
  "right:18px",
  "bottom:18px",
  "z-index:9999",
  "max-width:340px",
  "padding:12px 14px",
  "border:1px solid #7fd4ff",
  "border-radius:10px",
  "background:#101820",
  "color:#e8f4ff",
  "box-shadow:0 8px 28px rgba(0,0,0,0.45)",
  "font-size:0.78rem",
  "line-height:1.35",
].join(";");

/**
 * Uygulama istemini kur.
 *
 * @param {{
 *   root?: Document,
 *   listen?: (event:string, handler:Function)=>Promise<Function>,
 *   invoke?: (command:string, args:object)=>Promise<any>,
 *   onStatus?: (message:string)=>void,
 * }} [options]
 * @returns {{start:()=>Promise<boolean>, ask:(request:object)=>boolean,
 *   answer:(allow:boolean)=>Promise<boolean>, hide:()=>void,
 *   destroy:()=>void, readonly pending:object|null}}
 */
export function createGeoPermissionPrompt({
  root = globalThis.document,
  listen = null,
  invoke = null,
  onStatus = null,
} = {}) {
  const doc = root?.createElement ? root : globalThis.document;
  let box = null;
  let textEl = null;
  let statusEl = null;
  let current = null;
  let disposed = false;
  let unlisten = [];
  const notified = (message) => {
    if (typeof onStatus === "function") onStatus(message);
  };
  const callInvoke = invoke
    || (async (command, args) => (await import("@tauri-apps/api/core")).invoke(command, args));
  const callListen = listen
    || (async (event, handler) => (await import("@tauri-apps/api/event")).listen(event, handler));

  function ensure() {
    if (box || !doc?.createElement) return box;
    box = doc.createElement("div");
    box.id = GEO_PROMPT_IDS.root;
    box.className = "netkonum-perm-ask";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "false");
    box.setAttribute("aria-labelledby", GEO_PROMPT_IDS.text);
    box.setAttribute("style", BOX_STYLE);
    box.hidden = true;

    textEl = doc.createElement("div");
    textEl.id = GEO_PROMPT_IDS.text;
    textEl.textContent = GEO_PROMPT_TEXT;

    statusEl = doc.createElement("div");
    statusEl.id = GEO_PROMPT_IDS.status;
    statusEl.setAttribute("aria-live", "polite");
    statusEl.textContent = "karar bekleniyor…";

    const row = doc.createElement("div");
    row.setAttribute("style", "display:flex;gap:8px;margin-top:10px;");
    const allow = doc.createElement("button");
    allow.type = "button";
    allow.id = GEO_PROMPT_IDS.allow;
    allow.className = "mil accent";
    allow.textContent = "İzin ver";
    allow.addEventListener("click", () => { void answer(true); });
    const deny = doc.createElement("button");
    deny.type = "button";
    deny.id = GEO_PROMPT_IDS.deny;
    deny.className = "mil compact";
    deny.textContent = "Engelle";
    deny.addEventListener("click", () => { void answer(false); });
    row.appendChild(allow);
    row.appendChild(deny);

    box.appendChild(textEl);
    box.appendChild(statusEl);
    box.appendChild(row);
    (doc.body || doc.documentElement)?.appendChild(box);
    return box;
  }

  /** İsteği göster; ikinci istek gelirse metin tazelenir (tek istem). */
  function ask(request) {
    if (disposed) return false;
    const el = ensure();
    if (!el) return false;
    current = request && typeof request === "object" ? { ...request } : null;
    if (textEl) textEl.textContent = permissionRequestText(current || {});
    if (statusEl) statusEl.textContent = "karar bekleniyor…";
    el.hidden = false;
    notified(permissionRequestText(current || {}));
    return true;
  }

  function hide() {
    current = null;
    if (box) box.hidden = true;
  }

  async function answer(allow) {
    if (!current) return false;
    const args = permissionReplyArgs(current.id, allow);
    if (statusEl) statusEl.textContent = allow ? "izin veriliyor…" : "engelleniyor…";
    try {
      await callInvoke(GEO_PERMISSION_COMMAND, args);
      hide();
      notified(allow ? "konum izni verildi" : "konum izni engellendi");
      return true;
    } catch (error) {
      // Yanıt iletilemediyse istem AÇIK kalır: operatör yeniden deneyebilir.
      if (statusEl) statusEl.textContent = `yanıt iletilemedi — ${error?.message || error}`;
      notified(`izin yanıtı iletilemedi — ${error?.message || error}`);
      return false;
    }
  }

  async function start() {
    if (disposed) return false;
    try {
      unlisten.push(await callListen(GEO_PERMISSION_EVENT, (event) => {
        ask(event?.payload ?? null);
      }));
      unlisten.push(await callListen(GEO_PERMISSION_RESOLVED_EVENT, (event) => {
        const id = Number(event?.payload?.id);
        if (current && Number(current.id) === id) hide();
      }));
      return true;
    } catch (error) {
      notified(`izin istemi dinlenemedi — ${error?.message || error}`);
      return false;
    }
  }

  function destroy() {
    disposed = true;
    for (const off of unlisten.splice(0)) {
      try {
        off?.();
      } catch {
        /* dinleyici zaten sökülmüş */
      }
    }
    hide();
    box?.remove?.();
    box = null;
    textEl = null;
    statusEl = null;
  }

  return {
    start,
    ask,
    answer,
    hide,
    destroy,
    get pending() {
      return current;
    },
  };
}
