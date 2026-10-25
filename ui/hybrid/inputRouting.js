/**
 * inputRouting.js — HİBRİT birleşik girdi yönlendirmesi (saf, DOM'suz, testli).
 *
 * HİBRİT sekmesinde operatör GÖRÜNTÜYÜ ve VERİ dosyasını (CSV/DAT) TEK
 * seferde seçebilir. Hangi dosyanın hangi yükleyiciye gideceği yalnız
 * uzantıdan belirlenir; tanınmayan uzantı sessizce yutulmaz, `ignored`
 * listesinde operatöre bildirilir (uydurma yok).
 *
 * Görüntü uzantıları uygulamanın geri kalanıyla AYNI kümedir
 * (`ui/io/files.js` isAllowedImage + `pick_image_file` filtresi: jpg/jpeg/png).
 * Veri tarafı `parse_csv_with_options` ile okunur — o çözümleyici içeriğe
 * bakar (virgül/noktalı virgül/tab), bu yüzden `.dat` de aynı yoldan geçer.
 */

/** Görüntü uzantıları (küçük harf, nokta olmadan). */
export const HYBRID_IMAGE_EXTENSIONS = Object.freeze(["png", "jpg", "jpeg"]);

/** Veri uzantıları (CSV/DAT + metin varyantları). */
export const HYBRID_DATA_EXTENSIONS = Object.freeze(["csv", "dat", "tsv", "txt"]);

/** Dosya adından uzantı (küçük harf, noktasız). */
export function fileExtension(name) {
  const m = String(name ?? "").trim().toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : "";
}

/** Girdi adı — düz metin veya `{ name }` nesnesi kabul edilir. */
function nameOf(item) {
  if (typeof item === "string") return item;
  return String(item?.name ?? item?.fileName ?? item?.file_name ?? "");
}

/**
 * Girdiyi sınıflandır.
 * @param {string|{name:string}} item
 * @returns {"image"|"data"|null} — tanınmayan uzantıda `null`
 */
export function hybridFileKind(item) {
  const ext = fileExtension(nameOf(item));
  if (HYBRID_IMAGE_EXTENSIONS.includes(ext)) return "image";
  if (HYBRID_DATA_EXTENSIONS.includes(ext)) return "data";
  return null;
}

/**
 * Girdileri görüntü / veri / tanınmayan olarak ayır (sıra korunur, nesne
 * kimliği korunur — çağıran taraf File nesnelerini geri alır).
 *
 * @param {Array<string|{name:string}>} items
 * @returns {{images:Array, data:Array, ignored:Array}}
 */
export function splitHybridInputs(items = []) {
  const images = [];
  const data = [];
  const ignored = [];
  for (const item of Array.from(items || [])) {
    const kind = hybridFileKind(item);
    if (kind === "image") images.push(item);
    else if (kind === "data") data.push(item);
    else if (nameOf(item)) ignored.push(item);
  }
  return { images, data, ignored };
}

/**
 * Yükleme sonucunun panele yazılan dürüst özeti.
 *
 * Ölçülmeyen sayı yazılmaz: nokta sayısı verilmediyse "n nokta" denmez.
 *
 * `imageLoaded`/`dataLoaded`: panelde zaten duran kaynak. Yeni seçimde o tür
 * yoksa "gerekli" demek yanlış olurdu — "zaten yüklü" denir (ölçülen durum).
 *
 * @param {{imageCount?:number, dataCount?:number, pointCount?:number, ignored?:Array,
 *          imageLoaded?:boolean, dataLoaded?:boolean}} info
 * @returns {string}
 */
export function hybridLoadNote(info = {}) {
  const imageCount = Number(info.imageCount) || 0;
  const dataCount = Number(info.dataCount) || 0;
  const pointCount = Number(info.pointCount) || 0;
  const ignored = Array.from(info.ignored || []);
  const imageLoaded = Boolean(info.imageLoaded) || imageCount > 0;
  const dataLoaded = Boolean(info.dataLoaded) || dataCount > 0;

  const parts = [];
  if (imageCount > 0) parts.push(`${imageCount} görüntü`);
  if (dataCount > 0) {
    parts.push(pointCount > 0 ? `${dataCount} veri dosyası (${pointCount} nokta)` : `${dataCount} veri dosyası`);
  }

  let head;
  if (parts.length === 0) {
    head = ignored.length
      ? "📂 Tanınan dosya yok — görüntü (PNG/JPG) veya veri (.csv/.dat) seçin"
      : "📂 Dosya seçilmedi";
  } else {
    head = `📂 ${parts.join(" + ")} yüklendi`;
    if (imageCount === 0) head += imageLoaded ? " — görüntü zaten yüklü" : " — analiz için görüntü de gerekli";
    else if (dataCount === 0) head += dataLoaded ? " — veri dosyası zaten yüklü" : " — veri dosyası (.csv/.dat) seçilmedi";
  }

  if (ignored.length) {
    const names = ignored.slice(0, 3).map(nameOf).filter(Boolean).join(", ");
    head += ` · ${ignored.length} dosya atlandı (uzantı tanınmadı: ${names}${ignored.length > 3 ? "…" : ""})`;
  }
  return head;
}
