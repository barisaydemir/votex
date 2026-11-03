/**
 * rawFrame.js — HAM BLE BİLDİRİMİNİ TEŞHİS SATIRINA çevirir (saf + testli).
 *
 * Neden: operatör "12 sütun cihazdan mı geliyor, yoksa biz mi virgül koyuyoruz"
 * sorusunu ekranda görmek istiyor. Kanıt ancak ham baytla verilir: bildirimin
 * kendi metni, kendi virgülleri, kendi satır sonu ve ayrıştırıcının çıkardığı
 * alan sayısı YAN YANA yazılır. Karar TEK yerde (burada) verilir — panel kendi
 * cümlesini kurmaz.
 *
 * Ölçülen sözleşmeler:
 *  - Ham bayt ASCII değilse "ikili" denir (metin olduğu İDDİA EDİLMEZ).
 *  - Satır sonu yoksa "yarım çerçeve" denir: tamponda bekleyen parça tam satır
 *    gibi gösterilmez.
 *  - Alan sayıları uyuşmuyorsa sebep BİZE yazılır ("düşüren biziz") — cihaza
 *    suç atılmaz; uyuşuyorsa "çerçeve cihazdan" yazılır ve virgül sayısı
 *    ham metinden gelir (uydurma yok).
 *  - Hiç bildirim gelmediyse satır "bildirim yok" der: 0 bayt "temiz çerçeve"
 *    diye okunmaz.
 *  - İkili bildirimde metin (mojibake) yerine HEX yazılır: `«R`tù@õ@»` gibi bir
 *    gösterim baytı söylemiyordu, operatör onu kendi aracıyla karşılaştıramıyor
 *    ve "çözücü ASCII bekliyor" diye okuyordu (0.4.463 ölçümü). HEX kırpılırsa
 *    bayt sayısı yine TAM yazılır — kırpma ölçüyü değiştirmez.
 *
 * Akış: `bt_link.rs` bildirimi base64 + ham bayt olarak yayınlar → `deviceLink`
 * aynı baytları buraya verir → CANLI 3D paneli (`livePanel`) basar. Ayrıştırma
 * `btStream`te; burada İKİNCİ bir ayrıştırıcı YOK, yalnız ham metnin kendi alan
 * sayımı var (karşılaştırma için).
 */

/** Ekranda gösterilen ham metnin en fazla karakteri (satır dar: kart içi). */
export const RAW_FRAME_TEXT_LIMIT = 96;

/**
 * HEX önizlemesinde gösterilen en fazla bayt (satır dar: kart içi).
 * Ölçülen çerçeve 14 bayttır — tamamı sığar; daha uzun bildirim kırpılır ve
 * bayt sayısı satırda ayrıca yazılır.
 */
export const RAW_FRAME_HEX_LIMIT = 16;

/**
 * Baytları tek satır hex'e çevirir (`b5 46 00 …`).
 *
 * Girdi baytların BİREBİR metnidir (`noteRawFrame` her baytı tek karaktere
 * yazar); `charCodeAt` bu yüzden baytın kendisidir. Limitten uzun metin
 * kırpılır ve `…` ile işaretlenir — uydurma bayt eklenmez.
 *
 * @param {string} text
 * @param {number} [limit]
 * @returns {string}
 */
export function hexPreview(text, limit = RAW_FRAME_HEX_LIMIT) {
  const s = String(text ?? "");
  const max = Math.max(1, Math.floor(Number(limit) || RAW_FRAME_HEX_LIMIT));
  const n = Math.min(s.length, max);
  const parts = [];
  for (let i = 0; i < n; i += 1) parts.push(s.charCodeAt(i).toString(16).padStart(2, "0"));
  const hex = parts.join(" ");
  return s.length > n ? `${hex} …` : hex;
}

/** Hiç bildirim gelmediğinde yazılan cümle. */
export const RAW_FRAME_NONE =
  "ham bayt yok — cihazdan bildirim gelmedi (çerçeve iddiası yok)";

/** Ham bayt metin sayılıyor mu? (yazdırılabilir ASCII + CR/LF/TAB) */
export function isAsciiText(text) {
  const s = String(text ?? "");
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c === 9 || c === 10 || c === 13) continue;
    if (c < 32 || c > 126) return false;
  }
  return s.length > 0;
}

/**
 * Ham bildirimin ÖLÇÜLEN yapısı.
 *
 * @param {string} text baytların birebir metni (UTF-8 çözümü)
 * @returns {{text:string, chars:number, isText:boolean, lines:number,
 *   complete:boolean, commas:number, fields:number[], fieldCount:number,
 *   truncated:boolean, shown:string}}
 */
export function inspectRawFrame(text) {
  const raw = String(text ?? "");
  const trimmedEnd = raw.replace(/[\r\n]+$/, "");
  const lastLine = trimmedEnd.includes("\n")
    ? trimmedEnd.slice(trimmedEnd.lastIndexOf("\n") + 1).replace(/\r$/, "")
    : trimmedEnd.replace(/\r$/, "");
  const fields = lastLine
    .split(",")
    .map((cell) => cell.trim())
    .filter((cell) => cell !== "")
    .map((cell) => Number(cell))
    .filter((value) => Number.isFinite(value));
  const commas = (lastLine.match(/,/g) || []).length;
  const lines = raw === "" ? 0 : raw.split(/\r?\n/).filter((l) => l !== "").length;
  const shown = raw.length > RAW_FRAME_TEXT_LIMIT
    ? `${raw.slice(0, RAW_FRAME_TEXT_LIMIT)}…`
    : raw;
  return {
    text: raw,
    chars: raw.length,
    isText: isAsciiText(raw),
    lines,
    // Bildirim satır sonuyla bitiyorsa TAM satır: tamponda bekleyen parça değil.
    complete: /[\r\n]$/.test(raw),
    commas,
    fields,
    fieldCount: fields.length,
    truncated: raw.length > RAW_FRAME_TEXT_LIMIT,
    shown,
  };
}

/** Ham metni tırnak içinde, satır sonları görünür biçimde yazar. */
function quoteRaw(shown) {
  return `«${String(shown).replace(/\r/g, "\\r").replace(/\n/g, "\\n")}»`;
}

/**
 * TEŞHİS SATIRI — ham bayt ile ayrıştırılmış alanı yan yana yazar.
 *
 * @param {{raw?:string, parsed?:number[]|null, byteLength?:number|null}} input
 *   `raw`: bildirimin ham metni · `parsed`: ayrıştırıcının ürettiği satır
 * @returns {string}
 */
export function rawFrameLine({ raw = "", parsed = null, byteLength = null } = {}) {
  if (!raw) return RAW_FRAME_NONE;
  const info = inspectRawFrame(raw);
  const bytes = Number.isFinite(Number(byteLength)) && byteLength !== null
    ? `${Math.round(Number(byteLength))} bayt`
    : `${info.chars} karakter`;
  const bits = [quoteRaw(info.shown), bytes];
  if (!info.isText) {
    // Metin gösterimi burada YANLIŞ olurdu: mojibake baytı söylemiyor. HEX
    // basılır, böylece operatör bildirimi kendi aracıyla karşılaştırabilir.
    return `ham hex ${hexPreview(info.text)} · ${bytes} · ikili çerçeve (ASCII değil) — metin olarak okunmaz, ikili çerçeve çözücüsü okur`;
  }
  bits.push("ASCII metin");
  bits.push(`${info.commas} virgül`);
  if (!info.complete) bits.push("satır sonu YOK (yarım çerçeve, tamponda)");
  if (!info.fieldCount) {
    bits.push("sayı alanı yok");
    return `ham ${bits.join(" · ")} — ayrıştırılacak alan görünmüyor`;
  }
  const list = Array.isArray(parsed) ? parsed.filter((v) => v !== null && v !== undefined) : [];
  const head = `ham ${bits.join(" · ")}`;
  if (!list.length) {
    return `${head} · ham ${info.fieldCount} alan — ayrıştırma henüz satır üretmedi`;
  }
  if (list.length !== info.fieldCount) {
    return `${head} · ham ${info.fieldCount} alan ≠ ayrıştırılan ${list.length} alan — DÜŞÜREN BİZİZ`;
  }
  const same = list.every((value, i) => Number(value) === info.fields[i]);
  return `${head} · ${info.fieldCount} alan · ${
    same ? "çerçeve CİHAZDAN (aynı satır)" : "çerçeve CİHAZDAN (ayrıştırma sonraki satırı okudu)"
  }`;
}

// ── son bildirimin saklandığı yer (bt-data → panel) ──
let _latest = null;
const _listeners = new Set();

/**
 * Son gelen bildirimi kaydeder ve dinleyicileri uyarır.
 *
 * @param {{b64?:string, text?:string, len?:number|null}} input
 *   `b64` çözülür (baytlar birebir metne); `text` doğrudan verilebilir (testler).
 */
export function noteRawFrame({ b64 = "", text = "", len = null } = {}) {
  let decoded = String(text ?? "");
  if (!decoded && b64) {
    try {
      const bin = atob(String(b64).replace(/\s+/g, ""));
      // Baytlar metne BİREBİR çevrilir: UTF-8 çözücü yarım çok baytlı karakteri
      // yutup metni kısaltabilirdi; teşhiste bayt sayısı gerçeği korunmalı.
      let out = "";
      for (let i = 0; i < bin.length; i += 1) out += String.fromCharCode(bin.charCodeAt(i));
      decoded = out;
    } catch (_) {
      decoded = "";
    }
  }
  const bytes = Number.isFinite(Number(len)) && len !== null ? Number(len) : decoded.length;
  _latest = decoded ? { raw: decoded, byteLength: bytes } : null;
  for (const fn of _listeners) {
    try {
      fn(_latest);
    } catch (_) {
      /* dinleyici hatası akışı durdurmaz */
    }
  }
  return _latest;
}

/** Son bildirim (yoksa null). */
export function latestRawFrame() {
  return _latest;
}

/** Bildirim geldikçe çağrılır; geri dönüş: aboneliği kaldıran fonksiyon. */
export function subscribeRawFrame(fn) {
  if (typeof fn !== "function") return () => {};
  _listeners.add(fn);
  return () => {
    _listeners.delete(fn);
  };
}

/** Durumu sıfırlar (panel kapanışı/testler). */
export function resetRawFrame() {
  _latest = null;
}
