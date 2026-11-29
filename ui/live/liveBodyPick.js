/**
 * liveBodyPick.js — CANLI 3D'de GÖVDEYE TIKLAYARAK HEDEF SEÇME.
 *
 * Neden ayrı modül: seçimin tek yolu sağ panelin listesiydi; operatör sahnede
 * gövdeyi görüp tıklıyor ve hiçbir şey olmuyordu. Bu modül tıklamayı LİSTE
 * SATIRINA çevirir — seçim kuralı burada YAZILMAZ: panel aynı girişten
 * (`activateRowAt` → `applySelection`) geçirir, yani liste ve tuval tek kuralı
 * paylaşır.
 *
 * KANITSIZ EŞLEME YOK:
 *  - Eşleşme gövdenin KENDİ KİMLİĞİYLE kurulur: `liveScene` her analiz gövdesine
 *    `userData.structure` olarak tespit NESNESİNİ yazar; satır indeksi bu
 *    nesnenin analiz listesindeki yeridir (`indexOf`). Geometri tahmini, "en
 *    yakın gövde" araması ya da koordinat eşleştirmesi YOK.
 *  - Birleşik gövde tek bir tespite ait değildir: kimliği kendi üye listesinden
 *    gelir (`body.members[0]`, `structureMerge` sözleşmesi) ve listede AYNI
 *    indeksi taşıyan BİRLEŞİK satıra gider — yeni bir kimlik uydurulmaz.
 *  - Gövdenin satırı listede yoksa (odak penceresi süzgeci) seçim YAPILMAZ;
 *    sessizce başka satır seçilmez.
 *
 * ÇAKIŞMA KAPILARI (panel `isEnabled` ile verir):
 *  - Boşluk çizim modu açıkken tıklama kalemindir (`liveVoidDraw` capture
 *    dinleyicisi olayı zaten durdurur; buradaki kapı ikinci emniyettir).
 *  - Ölçüm aracı açıkken tıklama ölçüm noktasıdır (`isMeasuring`).
 *  - Yörünge sürüklemesi seçim DEĞİLDİR: pointerdown→pointerup arası
 *    `BODY_PICK_DRAG_PX`den fazla kaydıysa tıklama sayılmaz. Bu sayı bir ölçüm
 *    eşiği değil, farenin kendi sürükleme payıdır (uygulamada aynı pay
 *    `previewZoom.DRAG_PX`te kullanılır).
 *  - Boş alana tıklama seçimi DÜŞÜRMEZ (yanlışlıkla odak kaybı olmasın); odağı
 *    bırakmanın yolu eskisi gibi kalır: satıra ikinci basış / Escape.
 *
 * AYNI BASIŞ İKİ İŞ YAPMAZ:
 *  - Tuvalde kesit/profil tıklaması da vardır (`main.js`, derinlik profili).
 *    Gövdeye denk gelen basış SEÇİM sayılır; o basışın `click`i kesit
 *    çizmez (`consumeBodyPickClick` bir kez `true` der). Tersi de doğru:
 *    boş alana/ölçüm moduna giden tıklama bu işareti üretmez.
 *
 * İMLEC GERİ BİLDİRİMİ (tıklanabilirlik):
 *  - Hareket oldukça KARE BAŞINA EN FAZLA BİR ışın atılır (`requestAnimationFrame`)
 *    ve yalnız analiz gövde grubu taranır — her karede/bileşende tarama YOK.
 *  - İşaretçi yalnız SEÇİLEBİLİR gövde üstünde `pointer` olur; panel
 *    `isSelectable` ile listede görünmeyen gövdeyi eler (tıklama zaten onu
 *    seçmez, imleç de vaat etmez).
 *  - Modül YALNIZ kendi yazdığı imleç değerini geri alır; ölçüm aracının/çizim
 *    modunun imleci ezilmez. Sürükleme sırasında imleç değişmez.
 */
import * as THREE from "three";

/** Sürükleme payı (px): bu kadar kayan basış tıklama sayılmaz. */
export const BODY_PICK_DRAG_PX = 5;

/**
 * Kimlik çipinin imleçten uzaklığı (px) — çip gövdeyi/kesiti kapatmasın.
 * Yerleşim payıdır, ölçüm eşiği değil.
 */
export const HOVER_CHIP_GAP_PX = 14;

/** Çipin viewport kenarına bıraktığı en küçük pay (px). */
export const HOVER_CHIP_EDGE_PX = 2;

/**
 * Çipin sol-üst köşesi — imlecin sağ-altında, sığmıyorsa SOL-ÜSTÜnde.
 *
 * Neden: tuval viewport'un altına kadar uzanıyor (ölçüldü: tuval altı 797 px,
 * viewport 804 px); sabit `y + 14` kuralı alt bölgedeki bir gövdede çipi
 * ekranın dışına taşırıyordu. Boyut bilinmiyorsa (başsız DOM) eski davranış
 * korunur; çip hiçbir zaman kenar payının dışına çıkmaz.
 *
 * @param {{x:number, y:number, width?:number, height?:number,
 *   viewportWidth?:number, viewportHeight?:number}} input
 * @returns {{left:number, top:number}}
 */
export function hoverChipPosition({
  x, y, width = 0, height = 0, viewportWidth = 0, viewportHeight = 0,
} = {}) {
  const px = Number(x);
  const py = Number(y);
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const maxX = (Number(viewportWidth) || 0) - HOVER_CHIP_EDGE_PX;
  const maxY = (Number(viewportHeight) || 0) - HOVER_CHIP_EDGE_PX;
  let left = px + HOVER_CHIP_GAP_PX;
  let top = py + HOVER_CHIP_GAP_PX;
  if (w > 0 && maxX > 0 && left + w > maxX) left = px - HOVER_CHIP_GAP_PX - w;
  if (h > 0 && maxY > 0 && top + h > maxY) top = py - HOVER_CHIP_GAP_PX - h;
  return {
    left: Math.max(HOVER_CHIP_EDGE_PX, left),
    top: Math.max(HOVER_CHIP_EDGE_PX, top),
  };
}

/**
 * ÇİFT TIKLAMA KİLİDİ (ms): iki hızlı basış iki seçim değildir.
 *
 * Tuvalde ikinci basış listeye "aynı satıra ikinci basış" gibi geçerse seçim
 * hemen bırakılırdı (seç → anında bırak). Aynı sayı genel yapı seçimi hattında
 * da kullanılıyor (`viewer/pick.js`, `lastPickHandledAt`) — canlı hat için yeni
 * bir eşik uydurulmadı, var olan kilit buraya da uygulandı.
 */
export const BODY_PICK_REPEAT_MS = 280;

/**
 * Basış → bırakış SÜRÜKLEME mı? (tıklama sayılmaz)
 *
 * Pay `BODY_PICK_DRAG_PX`dir ve TEK yerde yaşar: CANLI 3B bağlayıcısı ve
 * KAYIT ANALİZİ tıklama hattı (`recordingBodyPick`) bu fonksiyonu çağırır —
 * ikinci bir `Math.hypot` kopyası yazma. Ölçülemeyen (NaN) fark sürükleme
 * sayılır: şüpheli jest seçim üretmez.
 *
 * @param {{x:number,y:number}} start basış noktası
 * @param {{x:number,y:number}} end bırakış noktası
 * @param {number} [limit=BODY_PICK_DRAG_PX]
 * @returns {boolean}
 */
export function isBodyPickDrag(start, end, limit = BODY_PICK_DRAG_PX) {
  if (!start || !end) return false;
  const moved = Math.hypot(Number(end.x) - Number(start.x), Number(end.y) - Number(start.y));
  return !Number.isFinite(moved) || moved > limit;
}

/**
 * Işın isabetlerinden ANALİZ GÖVDESİNİ seç.
 *
 * Gövde bir GRUP olabilir (bilinmeyen tür): yüzey çocuğundan yukarı yürünür ve
 * yalnız `userData.structure` taşıyan ata kabul edilir. `group` verilirse gövde
 * o grubun ALT AĞACINDA olmalıdır — başka katmanın nesnesi (yüzey, işaret,
 * etiket) seçim sayılmaz.
 *
 * "DOĞRUDAN çocuk" DEĞİL "alt ağaç": KAYIT ANALİZİ gövdeleri hüküm kovalarına
 * (çiz/aday/en güçlü) yuvalanır (`recordingStructures:draw`), CANLI 3D'de ise
 * doğrudan çocuktur. Üyelik kuralı tek olsun diye ikisi de kabul edilir;
 * kimlik yine `userData.structure`tır (ikinci bir eşleştirme yok).
 *
 * @param {Array} hits — `THREE.Raycaster.intersectObjects` çıktısı
 * @param {THREE.Group|null} [group] — analiz gövde grubu (`liveStructures`)
 * @returns {THREE.Object3D|null}
 */
export function pickedBody(hits = [], group = null) {
  for (const hit of Array.isArray(hits) ? hits : []) {
    let object = hit?.object || null;
    while (object && !(object.userData && object.userData.structure)) object = object.parent;
    if (!object?.userData?.structure) continue;
    if (group && !isWithinGroup(object, group)) continue;
    return object;
  }
  return null;
}

/** Nesne verilen grubun ALT AĞACINDA mı? (kendisi dahil) */
function isWithinGroup(object, group) {
  for (let node = object; node; node = node.parent) {
    if (node === group) return true;
  }
  return false;
}

/**
 * Gövdenin TESPİT İNDEKSİ (analiz listesindeki yeri).
 *
 * Düz gövde: `structure` nesnesinin kimliği. Birleşik gövde: üye listesinin ilk
 * indeksi. Kimlik listede yoksa `null` — tahmin edilmez.
 *
 * @param {THREE.Object3D|null} body
 * @param {Array} detections — `panel.analysis.detections`
 * @returns {number|null}
 */
export function bodyDetectionIndex(body, detections = []) {
  const list = Array.isArray(detections) ? detections : [];
  const data = body?.userData || {};
  if (data.merged === true) {
    const members = Array.isArray(data.body?.members) ? data.body.members : [];
    const first = Number(members[0]);
    if (Number.isInteger(first) && first >= 0 && first < list.length) return first;
  }
  if (!data.structure) return null;
  const index = list.indexOf(data.structure);
  return index >= 0 ? index : null;
}

/**
 * Gövde → listede GÖRÜNEN satırın SIRASI (DOM sırası; `activateRowAt` bunu alır).
 *
 * Birleşik gövde yalnız birleşik satıra gider; düz gövde üye/tekil satıra.
 * Satır görünmüyorsa (odak süzgeci) `null`. Satır NESNESİ döndürülmez: tek
 * tüketici sırayı kullanır, kullanılmayan alan taşınmaz.
 *
 * @returns {number|null}
 */
export function bodyRowPosition({ body, detections = [], rows = [] } = {}) {
  const index = bodyDetectionIndex(body, detections);
  if (index === null) return null;
  const merged = body?.userData?.merged === true;
  const list = Array.isArray(rows) ? rows : [];
  const position = list.findIndex((row) => row
    && row.index === index
    && (merged ? row.merged === true : row.merged !== true));
  return position < 0 ? null : position;
}

/**
 * TIKLAMA → GÖVDE: kameradan ışın atılır, YALNIZ analiz gövde grubu taranır.
 *
 * Yüzey hücreleri, boşluk işaretleri ve yardımcı katmanlar ışınlanmaz; isabet
 * eden gövde kimliği (`userData.structure`) taşımıyorsa seçim yoktur.
 *
 * @returns {THREE.Object3D|null}
 */
export function pickBodyAt({ viewer, camera, group, clientX, clientY } = {}) {
  if (!viewer || !camera || !group?.children?.length) return null;
  const rect = typeof viewer.getBoundingClientRect === "function"
    ? viewer.getBoundingClientRect()
    : null;
  const width = Number(rect?.width) || Number(viewer.clientWidth) || 0;
  const height = Number(rect?.height) || Number(viewer.clientHeight) || 0;
  if (!(width > 0) || !(height > 0)) return null;
  const left = Number(rect?.left) || 0;
  const top = Number(rect?.top) || 0;
  const ndcX = ((Number(clientX) - left) / width) * 2 - 1;
  const ndcY = -((Number(clientY) - top) / height) * 2 + 1;
  if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) return null;
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  return pickedBody(raycaster.intersectObjects(group.children, true), group);
}

// ── Giriş bağlama ──

/**
 * Aynı tuvale bağlanan paneller (`owner` → bağ).
 *
 * CANLI 3D ve KAYIT ANALİZİ AYNI `#viewer`ı kullanır; ikisi de kendi ışın
 * kuralını yazmak yerine bu bağlayıcıyı çağırır. Aynı anda yalnız BİR bağ
 * etkindir (`isEnabled` kapısı: sekme), bu yüzden imleç/çip/vurgu durumu tek
 * kalır — ikinci bir hover makinesi yok. Sekme kapısı kapalıyken bağ tıklama
 * üretmez ve imleci sahiplenmez.
 */
const _bindings = new Map();
/** Dinleyicisi kurulmuş tuvaller — aynı tuvalde ikinci kez kurulmaz. */
const _listeningViewers = new Set();

/** Şu an etkin bağ: kapısı açık İLK bağ (kapı yoksa bağ etkindir). */
function activeBinding() {
  for (const binding of _bindings.values()) {
    if (!binding) continue;
    if (typeof binding.isEnabled !== "function" || binding.isEnabled()) return binding;
  }
  return null;
}
/** Son sol-basış (sürükleme payını ölçmek için); tıklama değilse yutulmaz. */
let _press = null;
/** Bu basışın `click`ini gövde seçimi mi aldı? (kesit/profil yolu okur) */
let _handledClick = false;
/** İmlecin son konumu — kare başına tek ışın bununla koşar. */
let _hoverPoint = null;
/** Bu kare için tarama SIRADA mı? (ardışık hareketler tek karede birleşir) */
let _hoverPending = false;
/** İmleci biz mi yazdık? Yalnız kendi yazdığımız değeri geri alırız. */
let _cursorOwned = false;
/** Bizden önceki imleç değeri (ölçüm/çizim imleci ezilmez). */
let _cursorBefore = "";
/** Son GÖVDE seçiminin anı (çift tıklama kilidi). */
let _lastPickAt = 0;

/** İmlecin üstünde durduğu gövde — `onHover` yalnız DEĞİŞİMDE çağrılır. */
let _hoverBody = null;
/** Kimlik çipi (tembel kurulur; `hoverLabel` verilmezse hiç kurulmaz). */
let _chipElement = null;

/**
 * Aynı basışın `click`ini gövde seçimi mi aldı? — TEK seferlik cevap.
 *
 * Sıra: `pointerup` (gövde bulundu) → `click` (aynı tuvalde kesit/profil).
 * Kesit yolu bunu okur ve aynı tıklamayı İKİNCİ iş olarak çalıştırmaz. Cevap
 * okununca işaret silinir; `click` hiç gelmezse sonraki basış temizler.
 *
 * @returns {boolean}
 */
export function consumeBodyPickClick() {
  const handled = _handledClick;
  _handledClick = false;
  return handled;
}

function onPointerDown(ev) {
  // Yeni basış: önceki gövde tıklamasının işareti bu basışa taşınmaz.
  _handledClick = false;
  _press = null;
  const binding = activeBinding();
  if (!binding?.viewer) return;
  if (ev?.button != null && ev.button !== 0) return;
  const x = Number(ev?.clientX);
  const y = Number(ev?.clientY);
  _press = {
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0,
    id: ev?.pointerId ?? null,
    // Tuşlar BASIŞTA okunur: bırakma anında değişmiş olabilir.
    ctrlKey: ev?.ctrlKey === true,
    metaKey: ev?.metaKey === true,
    shiftKey: ev?.shiftKey === true,
  };
}

function onPointerUp(ev) {
  const press = _press;
  _press = null;
  if (!press) return;
  if (ev?.button != null && ev.button !== 0) return;
  const pointerId = ev?.pointerId ?? null;
  if (press.id !== null && pointerId !== null && press.id !== pointerId) return;
  const binding = activeBinding();
  if (!binding?.viewer) return;
  const x = Number(ev?.clientX);
  const y = Number(ev?.clientY);
  const px = Number.isFinite(x) ? x : press.x;
  const py = Number.isFinite(y) ? y : press.y;
  // Yörünge sürüklemesi seçim değildir (pay tek yerde: `isBodyPickDrag`).
  if (isBodyPickDrag(press, { x: px, y: py })) return;
  const body = pickBodyAt({
    viewer: binding.viewer,
    camera: binding.stage?.()?.camera || null,
    group: binding.group?.() || null,
    clientX: px,
    clientY: py,
  });
  if (!body) return;
  // Gövde bulundu: bu basışın `click`i kesit/profil değildir. İşaret,
  // `onPick` çağrılmadan ÖNCE kurulur — seçim yolu hata verse de kesit çizilmez.
  _handledClick = true;
  // ÇİFT TIKLAMA: kilit YALNIZ modifiersız basışa uygulanır. Ctrl/Cmd (seçime
  // ekle/çıkar) ve Shift (aralık) bilinçli bir jesttir: bir gövdeyi seçtikten
  // hemen sonra ikinci gövdeyi eklemek "aynı satıra ikinci basış" değildir,
  // kilit onu yutamaz. Kilitli basışta da aynı basışın kesit tıklaması
  // TÜKETİLİR (gövdenin altına kesit çizilmesin). Modifier'lı basış kilidi
  // KURMAZ/tazelemez: ardından gelen düz basış önceki DÜZ basışın penceresiyle
  // ölçülür (modifier'lı tıklama çift tıklama sayılmaz).
  // Tuşlar BASIŞTA okunmuştu (`press`): bırakırken Ctrl'ü bırakmış olmak
  // basışın anlamını değiştirmez.
  const { ctrlKey, metaKey, shiftKey } = press;
  const modified = ctrlKey || metaKey || shiftKey;
  const at = nowMs();
  if (!modified && at - _lastPickAt < BODY_PICK_REPEAT_MS) return;
  if (!modified) _lastPickAt = at;
  binding.onPick?.({
    body,
    clientX: px,
    clientY: py,
    // Ctrl/Cmd seçime ekler/çıkarır, Shift aralık seçer — liste tıklamasıyla
    // AYNI giriş (`activateRowAt`) bu bayrakları okur.
    ctrlKey,
    metaKey,
    shiftKey,
  });
}

/** Şu anki zaman (ms): test saati `performance.now` üzerinden sürülür. */
function nowMs() {
  const perf = globalThis.performance;
  return perf && typeof perf.now === "function" ? perf.now() : Date.now();
}

/**
 * Kare zamanlayıcısı: varsa `requestAnimationFrame`, yoksa 0 gecikmeli
 * zamanlayıcı — ikisi de "bir sonraki karede koş" demektir.
 */
function scheduleFrame(cb) {
  return typeof requestAnimationFrame === "function"
    ? requestAnimationFrame(cb)
    : setTimeout(cb, 0);
}

/**
 * İmleci işaretçi yap / bırak — BAŞKA imleç değerlerine dokunmaz.
 *
 * Yalnız kendi yazdığımız değeri geri alırız: ölçüm aracının `crosshair`i
 * veya panelin bir imleci bizim yüzümüzden kaybolmaz.
 */
function setHoverCursor(on) {
  const viewer = activeBinding()?.viewer || _bindings.values().next().value?.viewer;
  if (!viewer?.style) return;
  if (on) {
    if (_cursorOwned) return;
    _cursorBefore = viewer.style.cursor || "";
    viewer.style.cursor = "pointer";
    _cursorOwned = true;
    return;
  }
  if (!_cursorOwned) return;
  viewer.style.cursor = _cursorBefore;
  _cursorOwned = false;
}

/** Gövde seçilebilir mi? Panel `isSelectable` vermezse her gövde seçilebilir. */
function selectableBody(binding, body) {
  return typeof binding?.isSelectable === "function" ? binding.isSelectable(body) === true : true;
}

/**
 * Kimlik çipi: hover edilen gövdenin listedeki adı imlecin yanında.
 *
 * `hoverLabel` verilmezse çip HİÇ kurulmaz; `chip` verilirse kendi düğümü
 * yerine o kullanılır (test/başka yüzey). Metin panelden gelir — modül kendi
 * etiket/kimlik şemasını yazmaz.
 */
function hoverChip(create = false) {
  const binding = activeBinding();
  if (binding?.chip) return binding.chip;
  if (_chipElement) return _chipElement;
  if (!create || typeof binding?.hoverLabel !== "function") return null;
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  const el = document.createElement("div");
  el.className = "live-body-chip";
  el.hidden = true;
  document.body?.appendChild?.(el);
  _chipElement = el;
  return el;
}

function positionHoverChip(point) {
  const chip = hoverChip();
  if (!chip || chip.hidden) return;
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  // İmlecin SAĞ-ALT yanında; sığmıyorsa sol-üste geçer (kenarda kırpılmaz).
  const spot = hoverChipPosition({
    x,
    y,
    width: Number(chip.offsetWidth) || 0,
    height: Number(chip.offsetHeight) || 0,
    viewportWidth: Number(globalThis.innerWidth) || 0,
    viewportHeight: Number(globalThis.innerHeight) || 0,
  });
  chip.style.left = `${spot.left}px`;
  chip.style.top = `${spot.top}px`;
}

/** Çipi gövdeye göre yaz/gizle (metin `hoverLabel`dan; yoksa düğüm KURULMAZ). */
function setHoverChip(body, point) {
  const binding = activeBinding();
  const text = body && typeof binding?.hoverLabel === "function"
    ? String(binding.hoverLabel(body) || "")
    : "";
  const chip = hoverChip(text !== "");
  if (!chip) return;
  chip.hidden = text === "";
  chip.textContent = text;
  if (text) positionHoverChip(point);
}

/**
 * Hover hedefini değiştir — `onHover` YALNIZ değişimde çağrılır.
 *
 * Sahne vurgusu panelin işidir (`onHover`); modül kendi ikinci vurgu kuralını
 * yazmaz.
 */
function setHoverBody(body, point) {
  const next = body || null;
  if (next === _hoverBody) {
    positionHoverChip(point);
    return;
  }
  _hoverBody = next;
  activeBinding()?.onHover?.(next);
  setHoverChip(next, point);
}

/** Hover durumunu bırak: nokta/çip/imleç ve panelin vurgusu temizlenir. */
function clearHoverState() {
  _hoverPoint = null;
  _hoverPending = false;
  const hadBody = _hoverBody !== null;
  _hoverBody = null;
  if (hadBody) activeBinding()?.onHover?.(null);
  setHoverCursor(false);
  setHoverChip(null, null);
}

/**
 * Hover'ı BIRAK — analiz tazelenince bayat işaret kalmasın.
 *
 * Gövde nesneleri yeniden kurulduğunda "imlecin üstündeki gövde" iddiası
 * geçersizdir: imleç geri verilir, çip gizlenir, panelin vurgusu kaldırılır.
 * Yeni hareket ilk karede durumu yeniden ölçer.
 */
export function releaseLiveBodyPickHover() {
  clearHoverState();
}

/**
 * KARE BAŞINA TEK IŞIN: yalnız son hareket noktası ve yalnız analiz gövde
 * grubu (`pickBodyAt`) taranır. Aynı gövde üstünde imleç yeniden yazılmaz.
 */
function hoverTick() {
  _hoverPending = false;
  const binding = activeBinding();
  const point = _hoverPoint;
  if (!binding?.viewer || !point) return;
  if (typeof binding.isEnabled === "function" && !binding.isEnabled()) {
    clearHoverState();
    return;
  }
  const body = pickBodyAt({
    viewer: binding.viewer,
    camera: binding.stage?.()?.camera || null,
    group: binding.group?.() || null,
    clientX: point.x,
    clientY: point.y,
  });
  const selectable = body !== null && selectableBody(binding, body);
  setHoverCursor(selectable);
  // Seçilemeyen gövde vurgu da almaz: imleç neyi vaat ediyorsa vurgu odur.
  setHoverBody(selectable ? body : null, point);
}

function onPointerMove(ev) {
  const binding = activeBinding();
  // Etkin bağ yoksa (sekme kapısı kapalı) tarama AÇILMAZ ve imleç hemen geri
  // verilir: kapalı panelin vaadi ekranda kalmaz.
  if (!binding?.viewer) {
    clearHoverState();
    return;
  }
  // Sürükleme sırasında imleç geri bildirimi anlamsız (yörünge dönüyor).
  if (_press) return;
  const x = Number(ev?.clientX);
  const y = Number(ev?.clientY);
  _hoverPoint = {
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0,
  };
  // Çip imleci izler (metin değişmez; yalnız konum yazılır).
  positionHoverChip(_hoverPoint);
  // Bu karede tarama zaten sırada: ikinci hareket yeni ışın açmaz.
  if (_hoverPending) return;
  _hoverPending = true;
  scheduleFrame(hoverTick);
}

function onPointerLeave() {
  clearHoverState();
}

/**
 * CANLI 3D tuvaline gövde seçimini bağla (panel bir kez çağırır).
 *
 * @param {{owner?:string, viewer:HTMLElement, stage?:Function, group?:Function,
 *          isEnabled?:Function, isSelectable?:Function, onPick?:Function,
 *          onHover?:Function, hoverLabel?:Function, chip?:Function}} options
 *   `owner` aynı tuvale bağlanan panelin kimliğidir (varsayılan `live`);
 *   ikinci panel kendi bağını kurar, dinleyiciler tuvalde BİR kez durur.
 *   `group` analiz gövde grubunu döndürür (`liveStructures`); `isEnabled`
 *   çakışma kapısıdır (çizim modu / ölçüm aracı); `isSelectable` gövdenin
 *   listede seçilebilir olup olmadığıdır (imleç vaadi bununla sınırlanır);
 *   `onHover` sahne vurgusu, `hoverLabel` kimlik çipinin metni, `chip` çip
 *   DÜĞÜMÜdür (verilmezse modül kendi düğümünü kurar).
 */
export function bindLiveBodyPick({
  owner = "live", viewer, stage, group, isEnabled, isSelectable, onPick, onHover, hoverLabel, chip,
} = {}) {
  if (!viewer) return null;
  const binding = { owner, viewer, stage, group, isEnabled, isSelectable, onPick, onHover, hoverLabel, chip };
  // BAŞKA tuvale bağlı kalıntı varsa önce bırakılır: dinleyici tek tuvalde durur.
  for (const [key, existing] of [..._bindings]) {
    if (existing?.viewer !== viewer) _bindings.delete(key);
  }
  _bindings.set(owner, binding);
  if (typeof viewer.addEventListener !== "function") return binding;
  if (!_listeningViewers.has(viewer)) {
    viewer.addEventListener("pointerdown", onPointerDown);
    viewer.addEventListener("pointerup", onPointerUp);
    viewer.addEventListener("pointercancel", onPointerCancel);
    viewer.addEventListener("pointermove", onPointerMove);
    viewer.addEventListener("pointerleave", onPointerLeave);
    _listeningViewers.add(viewer);
  }
  return binding;
}

function onPointerCancel() {
  _press = null;
}

/**
 * Bağı bırak. `owner` verilirse yalnız o panelin bağı düşer; verilmezse
 * tuvaldeki TÜM bağlar (panel kapanışı) bırakılır.
 */
export function unbindLiveBodyPick(owner = null) {
  if (owner !== null && _bindings.has(owner)) {
    const binding = _bindings.get(owner);
    _bindings.delete(owner);
    // Kalan bağ yoksa imleç/çip sahipliği de bırakılır.
    if (_bindings.size === 0) removeViewerListeners(binding?.viewer || null);
    clearHoverState();
    _press = null;
    return;
  }
  const viewers = new Set([..._bindings.values()].map((binding) => binding?.viewer).filter(Boolean));
  // İmleç/çip/vurgu geri verilirken bağ hâlâ dolu olmalı (değerler oradan yazılır).
  clearHoverState();
  _bindings.clear();
  for (const viewer of viewers) removeViewerListeners(viewer);
  _press = null;
  _handledClick = false;
  _lastPickAt = 0;
}

/** Tuval dinleyicileri — yalnız o tuvalde bağ kalmadıysa kaldırılır. */
function removeViewerListeners(viewer) {
  if (!viewer || typeof viewer.removeEventListener !== "function") return;
  if ([..._bindings.values()].some((binding) => binding?.viewer === viewer)) return;
  viewer.removeEventListener("pointerdown", onPointerDown);
  viewer.removeEventListener("pointerup", onPointerUp);
  viewer.removeEventListener("pointercancel", onPointerCancel);
  viewer.removeEventListener("pointermove", onPointerMove);
  viewer.removeEventListener("pointerleave", onPointerLeave);
  _listeningViewers.delete(viewer);
}
