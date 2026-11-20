/**
 * liveStream.js — CANLI 3D akışının saf mantığı (DOM'suz, testli).
 *
 * Neden ayrı modül: CANLI 3D sekmesi üç şeyi birleştirir — cihaz akışı, ham
 * kayıt ve oynatma. Eşik/plan/metin kararları burada durur; panel yalnız basar
 * ve sahneyi tazeler. Böylece "kaç karede akacak", "kaç nokta çizildi" ve
 * "çerçeve nereden geldi" soruları başsız ölçülebilir.
 *
 * Kayıt/oynatma ham baytları AYNI çözümleyiciye verir (`createBtJsonAssembler`
 * + `collectLegacyRows` + alan eşlemesi): canlı akışın okuduğu yolu ikinci kez
 * yazmak, kaydı canlıdan farklı noktalara dönüştürürdü.
 *
 * Sözleşmeler:
 *  - Ölçüm noktası METRE uzayındadır (`btStream.legacyRowsToMeterPoints`).
 *  - Okunamayan kayıt nokta uydurmaz: 0 nokta döner ve sebep söylenir.
 *  - Oynatma planı SON karede tamamlanır (`steps.at(-1) === pointCount`).
 *  - Metinler ÖLÇÜLEN değerleri yazar; bilinmeyen alan "bilinmiyor" der.
 */

import {
  collectLegacyRows,
  legacyPositionEvidence,
  legacyRowMagnitude,
  legacyRowsToDeviceAxes,
  legacyRowsToMagSeries,
  legacyRowsToMeterPoints,
  resolveLegacyFieldColumns,
} from "../device/btStream.js";
import { positionSourceShortText, positionSourceText } from "../device/positionSource.js";
import { localizeRows } from "../konum/localizer.js";
import { findStepColumn, stepGridPoints } from "./stepGrid.js";
import { trackGridPoints } from "./trackGrid.js";
import { resolveAreaFrame } from "./positionFrame.js";
import { magSeries } from "./liveSeries.js";
import { shotSummary } from "./shotCard.js";
import { applyFieldRoles } from "../device/fieldRoles.js";
import { legacyRowVector } from "../device/btStream.js";
import { createDeviceRowAssembler } from "../device/deviceRowAssembler.js";
import { formatRecordBytes } from "../device/sessionRecord.js";

/** Akış modu kimlikleri (panel ve metinler aynı sözcükleri okur). */
export const LIVE_MODE_LIVE = "live";
export const LIVE_MODE_REPLAY = "replay";

/** Mod sözcükleri — panel kendi sözcüğünü yazmaz. */
export const LIVE_MODE_WORDS = Object.freeze({
  [LIVE_MODE_LIVE]: "canlı",
  [LIVE_MODE_REPLAY]: "oynatma",
});

/** Oynatmanın varsayılan kare sayısı (akış hissi; 120 ms'de ~5,8 sn). */
export const PLAYBACK_TICKS_DEFAULT = 48;
/** Kare aralığı (ms) — sahne her karede bir kez tazelenir. */
export const PLAYBACK_TICK_MS = 120;
/**
 * Oynatma hızı ARALIĞI (çarpan) — arayüzdeki ayarlanabilir çubuk bu uçları
 * kullanır: 0,1× yavaş çekim (1200 ms/kare) … 4× hızlı akış. Varsayılan 1×.
 * Adım 0,1: çubuk ondalık hızları da seçebilir (0,3× · 1,7×).
 */
export const PLAYBACK_SPEED_MIN = 0.1;
export const PLAYBACK_SPEED_MAX = 4;
export const PLAYBACK_SPEED_STEP = 0.1;
/**
 * Kare aralığının üst sınırı (ms). En yavaş çubuk değeri KENDİ çarpanıyla
 * koşar (0,1× = 1200 ms) — "0,25× yazıyor ama 0,3× gibi akıyor" olmaz. Sınır
 * yalnız çubuk dışı absürt girdileri (0,01×) donuk ekrana çevirmemek için durur.
 */
export const PLAYBACK_MAX_INTERVAL_MS = 1200;
/** Kare sayısı sınırları: 1 kare = tek seferde bas, çok kare = gereksiz yük. */
export const PLAYBACK_TICKS_MIN = 2;
export const PLAYBACK_TICKS_MAX = 600;

/**
 * Hız çarpanını kare aralığına çevir (sahne tazeleme sıklığı).
 *
 * TEK kural: hız = 1/aralık. Bilinmeyen/geçersiz çarpan 1× sayılır (uydurma
 * hız yok) ve alt sınır 1 ms'dir (setInterval(0) sonsuz döngü olurdu).
 *
 * @param {number} speed — hız çarpanı (`normalisePlaybackSpeed`ten geçmiş)
 * @param {number} [baseMs=PLAYBACK_TICK_MS] — 1× aralığı
 * @returns {number} ms
 */
export function playbackIntervalMs(speed = 1, baseMs = PLAYBACK_TICK_MS) {
  const base = Number(baseMs) > 0 ? Number(baseMs) : PLAYBACK_TICK_MS;
  const raw = Number(speed);
  const factor = Number.isFinite(raw) && raw > 0 ? raw : 1;
  return Math.max(1, Math.min(PLAYBACK_MAX_INTERVAL_MS, Math.round(base / factor)));
}

/**
 * Çubuk değerini geçerli hıza indirge (TEK normalizasyon).
 *
 * Okunamayan/0 çarpan varsayılana düşer (uydurma hız yok) ve değer çubuk
 * aralığına kırpılır. Kayan nokta artığı (1.7000000000000002) hız diye
 * yazılmaz: 0,1 adımına yuvarlanır.
 *
 * @param {number|string} value — çubuk değeri
 * @param {number} [fallback=1] — okunamayan değerde kullanılacak hız
 * @returns {number} 0,1 … 4 arası çarpan
 */
export function normalisePlaybackSpeed(value, fallback = 1) {
  const raw = Number(value);
  const base = Number(fallback) > 0 ? Number(fallback) : 1;
  if (!Number.isFinite(raw) || raw <= 0) return base;
  const clamped = Math.min(PLAYBACK_SPEED_MAX, Math.max(PLAYBACK_SPEED_MIN, raw));
  return Math.round(clamped * 10) / 10;
}

/**
 * Hız çarpanının satır sözcüğü: "1×" · "0,5×" · "0,1×" (panel kendi biçimini
 * yazmaz; ondalık Türkçe yazımla basılır).
 */
export function playbackSpeedText(speed = 1) {
  const raw = Number(speed);
  const factor = Number.isFinite(raw) && raw > 0 ? raw : 1;
  const rounded = Math.round(factor * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(".", ",");
  return `${text}×`;
}

/**
 * Kademeli oynatma planı: her karede çizilecek TOPLAM nokta sayısı.
 *
 * Eşit aralıklıdır ve SON değer nokta sayısıdır — oynatma yarıda kalmaz.
 * Nokta yoksa boş dizi (oynatılacak bir şey yok).
 *
 * @param {number} pointCount
 * @param {{ticks?:number}} [options]
 * @returns {number[]}
 */
export function playbackSteps(pointCount, { ticks = PLAYBACK_TICKS_DEFAULT } = {}) {
  const total = Math.floor(Number(pointCount));
  if (!Number.isFinite(total) || total <= 0) return [];
  const wanted = Math.floor(Number(ticks));
  const frames = Number.isFinite(wanted) && wanted > 0
    ? Math.max(PLAYBACK_TICKS_MIN, Math.min(PLAYBACK_TICKS_MAX, wanted))
    : PLAYBACK_TICKS_DEFAULT;
  // Nokta sayısı kare sayısından azsa plan nokta sayısına iner: aynı değeri
  // iki kez basmak sahneyi boşuna tazeler (ölçülen: 3 nokta, 48 kare).
  const steps = [];
  const count = Math.min(frames, total);
  for (let i = 1; i <= count; i += 1) {
    steps.push(Math.round((total * i) / count));
  }
  steps[steps.length - 1] = total;
  return steps;
}

/**
 * Ham kayıt baytlarını (base64) ölçüm noktalarına çevirir.
 *
 * Canlı akışla AYNI zincir: JSON birleştirici → satır tabanı → alan eşlemesi
 * (varsa) → METRE noktaları. Çözülemeyen dosya için boş dizi döner; kaç nokta
 * okunduğu `pointCount` ile söylenir.
 *
 * @param {string} base64
 * @param {{fieldRoles?:Object|null, unit?:string, anchors?:Array|null,
 *   measurements?:Array|null, frame?:Object|null}} [options] — cihaz başına
 *   alan eşlemesi + koordinat birimi (`deviceUnits`). `anchors`/`measurements`
 *   kayıt künyesinden gelir; varsa konum önce çıpa üçgenlemesiyle üretilir.
 *   Birim canlı yoluyla AYNI dönüşümden geçer: verilmezse "m" (mevcut davranış).
 * `positionNote`: konum çifti KONUM değilse (sabit büyüklüklü dönen vektör =
 * eğim) nokta üretilmez ve sebep buraya yazılır — oynatma künyesi bunu basar
 * (`positionSource` tek kaynak), "kayıtta nokta yok" demek veriyi yok saymak olurdu.
 *
 * @returns {{points:Array<{x:number,y:number,magnetic:number}>, messageCount:number,
 *   droppedCount:number, columns:string[], rolesApplied:boolean,
 *   positionNote:string, positionShort:string,
 *   series:object|null, shot:object|null, deviceAxes:{lidar:number[],scan:number[]}}
 */
export function pointsFromRecordingBase64(base64, {
  fieldRoles = null,
  unit = "",
  anchors = null,
  measurements = null,
  frame = null,
  // Operatörün şeritle ölçtüğü hat boyu (m): iz ızgarası bu boya ölçeklenir.
  lineLengthM = null,
} = {}) {
  const text = String(base64 ?? "").trim();
  if (!text) {
    return {
      points: [], messageCount: 0, droppedCount: 0, columns: [], rolesApplied: false,
      positionNote: "", positionShort: "", series: null, shot: null,
      deviceAxes: { lidar: [], scan: [] },
    };
  }
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(text);
  const values = assembler.values();
  const stats = assembler.stats();
  const { columns, rows } = collectLegacyRows(values);
  const roles = fieldRoles && typeof fieldRoles === "object" ? fieldRoles : null;
  const mapped = roles ? applyFieldRoles(columns, roles) : null;
  const shown = mapped?.ok ? mapped.columns : columns;
  // Dönüşüm TEK yerde (`btStream.legacyRowsToMeterPoints` — nokta `mag`/`acc`
  // taşır, baş ölçümü ona bağlıdır); burada ikinci bir satır dönüşümü YAZMA.
  const points = legacyRowsToMeterPoints(shown, rows, { unit });
  // Nokta çıkmadıysa SEBEP ölçülür: kapı da aynı dönüşümden geçer
  // (`legacyPositionEvidence`), ama yalnız bu dalda çağrılır — boş liste
  // "konum reddedildi" ile "satır okunamadı"yı ayırt etmek zorundadır.
  const probe = points.length ? null : legacyPositionEvidence(shown, rows, { unit });
  const evidence = probe?.evidence || null;
  // Yalnız REDDEDİLEN kaynak notu yazılır; "konum: ölçüldü" gibi durum satırı
  // buraya düşmez (nokta yoksa sebep başkadır, onu `replayRolesNote` söyler).
  const positionNote = evidence?.ok === false ? positionSourceText(evidence) : "";
  // Kısa biçim DURUM SATIRI için (dosya adı · boyut · sebep): künyedeki uzun
  // cümle altta zaten duruyor, durum satırı onu tekrar etmez ama "okunamadı"
  // da demez — sebep aynı ölçümden (`positionSource`) gelir.
  const positionShort = evidence?.ok === false ? positionSourceShortText(evidence) : "";
  // Konum reddedildiyse veri YOK SAYILMAZ: ölçülen |B| ölçüm sırasıyla seri
  // olarak taşınır (`liveSeries`) — harita yerine tek hat, konum uydurmadan.
  // Aynı dalda TEK ÇEKİM özeti de kurulur (`shotCard`): |B| istatistiği +
  // tutuş (eğim yayılımı). Kapı açıkken açılar konum yönüdür, tutuş değil —
  // o dalda özet kurulmaz (ikinci ölçüm yok).
  const magValues = evidence?.ok === false
    ? legacyRowsToMagSeries(shown, rows, { unit }).values
    : [];
  const series = evidence?.ok === false
    ? magSeries(magValues, { positionNote })
    : null;
  let radarPoints = [];
  // KONUM (ayrı modül): kayıt künyesinde çıpa + menzil varsa MUTLAK 2B konum;
  // yoksa #1–#3 ivme + #7–#9 pusula ile göreli iz. Çıpa çözümü başarısız olursa
  // `findPositionFromRows` manyetik ize düşer ve sebebi taşır.
  const hasAnchorData = (Array.isArray(anchors) && anchors.length > 0)
    || (Array.isArray(measurements) && measurements.length > 0);
  const magneticTrack = hasAnchorData || (evidence?.ok === false && rows.length >= 30)
    ? localizeRows({
      rows,
      anchors: Array.isArray(anchors) ? anchors : [],
      measurements: Array.isArray(measurements) ? measurements : [],
      frame,
    })
    : null;
  // KAYIT KÜNYESİNDE ÇIPA YOK: yolun manyetik olduğu doğru, ama NEDEN çıpaya
  // geçilmediği de künyede görünmeli. Bu bilgi yalnız kayıt yüklemesinde
  // bilinir (çağıran çıpa istedi mi); `findPositionFromRows`un kendi
  // sözleşmesine "çıpa yok" yazmak canlı izi de yanlış etiketlerdi.
  if (magneticTrack && !hasAnchorData && !magneticTrack.anchorFallback) {
    magneticTrack.anchorFallback = {
      reason: "kayıt künyesinde çıpa/menzil yok",
      missingAnchors: 3,
      rejectedAnchors: [],
    };
  }
  // RADAR İÇİN TARAMA IZGARASI: konum yoksa 3B radar hiç nokta görmüyordu
  // (gerçek kayıtların tamamı kapıdan reddediliyor). Bu liste KONUM DEĞİLDİR:
  // her hücre bir tarama adımıdır (`stepGrid` kuralı); yalnız derinlik/tespit
  // motoruna girdi olur, `points` alanına YAZILMAZ (konum iddiası doğmaz).
  // ALAN = konum izinin ÖLÇÜLEN yayılımı: örnek sayısı alanı büyütmez. İz yoksa
  // (`null`) ızgara eski karekök kuralına düşer, metinde ölçü iddia edilmez.
  // ALAN: kayıt künyesindeki gerçek beyan → konum izi → sabit görünüm.
  // Karekök/örnek sayısı alanı BÜYÜTMEZ.
  let area = resolveAreaFrame({ track: magneticTrack, declared: frame });
  let radarNote = "";
  let trackGrid = null;
  if (evidence?.ok === false && rows.length >= 4) {
    const cols = resolveLegacyFieldColumns(shown);
    // ÖNCE YÜRÜYÜŞ İZİ (`trackGrid`): adım izi varsa her |B| okuması izin X/Y'sine
    // satır numarasıyla oturur; dönme anları ve pusula sapması (metal) ayıklanır,
    // fark sağlam zemin referansına göredir. İz yoksa (duruş kaydı) eski sıra
    // ızgarasına düşülür.
    const headingIdx = ["heading_x", "heading_y", "heading_z"].map((role, i) => {
      const name = roles?.[role] || `#${7 + i}`;
      return columns.indexOf(name);
    });
    trackGrid = cols && magneticTrack?.ok === true
      ? trackGridPoints({
        rows,
        track: magneticTrack,
        signalOf: (row) => legacyRowMagnitude(row, cols),
        vectorOf: (row) => legacyRowVector(row, cols),
        headingOf: headingIdx.every((i) => i >= 0) ? (row) => headingIdx.map((i) => row[i]) : null,
        lineLengthM,
      })
      : null;
  }
  if (trackGrid?.ok) {
    radarPoints = trackGrid.points;
    radarNote = trackGrid.note;
    if (!frame) area = { frame: trackGrid.frame, source: "position" };
  } else if (evidence?.ok === false && rows.length >= 4) {
    const cols = resolveLegacyFieldColumns(shown);
    const grid = stepGridPoints({
      rows,
      stepIndex: findStepColumn(rows),
      signalOf: cols ? (row) => legacyRowMagnitude(row, cols) : null,
      vectorOf: cols ? (row) => legacyRowVector(row, cols) : null,
      valueIndex: -1,
      frame: area.frame,
      frameSource: area.source,
    });
    if (grid.ok) {
      radarPoints = grid.points;
      radarNote = grid.note;
    }
  }
  let shot = null;
  if (evidence?.ok === false && probe?.cols && Array.isArray(probe?.converted?.rows)) {
    const { cols, converted } = probe;
    const anglesDeg = [];
    for (const row of converted.rows || []) {
      if (!Array.isArray(row)) continue;
      const x = Number(row[cols.xm]);
      const y = Number(row[cols.ym]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        anglesDeg.push((Math.atan2(y, x) * 180) / Math.PI);
      }
    }
    shot = shotSummary({ values: magValues, anglesDeg });
  }
  // Aday havuz eksenleri: ham #10/#12 dizileri (eşlemeden bağımsız adlar).
  const deviceAxes = legacyRowsToDeviceAxes(columns, rows);
  return {
    points,
    positionNote,
    positionShort,
    series,
    radarPoints,
    // Radar listesinin nereden geldiği (iz ızgarası / sıra ızgarası) — künye.
    radarNote,
    // İz ızgarasında metal etkisindeki hücreler (boşluk adayı DEĞİL).
    metalPoints: trackGrid?.ok ? trackGrid.metalPoints : [],
    trackGridStats: trackGrid?.ok ? trackGrid.stats : null,
    magneticTrack,
    // Yetkili alan: panel/oynatma aynı sayıyı kullanır (ikinci hesap yok).
    areaFrame: area.frame,
    areaSource: area.source,
    shot,
    deviceAxes,
    messageCount: Number(stats?.messageCount) || 0,
    droppedCount: Number(stats?.droppedCount) || 0,
    columns: Array.isArray(columns) ? columns : [],
    // Eşleme UYGULANDI mı? Sütun adları kaydınkiyle tutmazsa `false` — panel
    // "eşleme var ama tutmadı" ile "eşleme yok"u ayırt eder (ikisi aynı cümleyi
    // yazsaydı sebep kaybolurdu).
    rolesApplied: !!mapped?.ok,
  };
}

/**
 * Oynatma notu: hangi alan eşlemesiyle çözüldü ya da kayıt neden boş kaldı.
 *
 * Panel cümle kurmaz; eşleme kararı `fieldRoles.recordingFieldRoles`te, metin
 * burada durur (tek yer). Nokta varsa hangi eşlemenin uygulandığı ÖLÇÜLEN
 * gerekçeyle yazılır (`transport` = kayıtta cihaz adı yok, tek aday).
 *
 * @param {{pointCount?:number,
 *   resolution?:{source?:string,key?:string,reason?:string}|null,
 *   rolesApplied?:boolean, columnCount?:number}} [input]
 */
export function replayRolesNote({
  pointCount = 0,
  resolution = null,
  rolesApplied = false,
  columnCount = 0,
  positionNote = "",
  magneticNote = "",
} = {}) {
  // Konum kaynağı reddedildiyse "nokta yok" yanlış olur: kayıt ÇÖZÜLDÜ, çift
  // konum değil (eğim). Sebep ölçülen sayılarıyla yazılır.
  const blocked = String(positionNote || "").trim();
  const magnetic = String(magneticNote || "").trim();
  if (blocked && pointCount <= 0 && !magnetic) return blocked;
  const base = "kayıt yüklendi — ▶ Oynat: noktalar kare kare sahneye akar (kamera kıpırdamaz)";
  const count = Math.max(0, Math.floor(Number(pointCount) || 0));
  const key = String(resolution?.key || "").trim();
  const reason = String(resolution?.reason || "").trim();
  const unit = String(resolution?.unit || "").trim();
  if (count > 0) {
    const notes = [reason, unit ? `birim ${unit}` : ""].filter(Boolean);
    return notes.length ? `${base} · ${notes.join(" · ")}` : base;
  }
  if (magnetic) return `${base} · ${magnetic}`;
  if (key && !rolesApplied) {
    const cols = Math.max(0, Math.floor(Number(columnCount) || 0));
    const columns = cols > 0 ? ` — kayıt ${cols} sütun (#1…#${cols})` : "";
    return `eşleme (${key}) kaydın sütunlarıyla eşleşmedi${columns} · ölçüm noktası yok`;
  }
  if (reason) return `${reason} · ölçüm noktası yok`;
  return "kayıtta çözülebilen ölçüm noktası yok — oynatma boş kalır";
}

/** Son ölçüm noktası (yoksa null) — sahnedeki "güncel konum" işareti. */
export function lastMeasurementPoint(points) {
  const list = Array.isArray(points) ? points : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const p = list[i];
    if (Number.isFinite(Number(p?.x)) && Number.isFinite(Number(p?.y))) return p;
  }
  return null;
}

function metre(value, digits = 2) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(digits) : null;
}

/**
 * Tek satır canlı/oynatma durumu — sayaçlar ÖLÇÜLENDEN gelir.
 *
 * @param {{mode?:string, points?:number, cells?:number, gridRes?:number,
 *   fillRatio?:number, last?:{x:number,y:number}|null}} [input]
 * @returns {string}
 */
export function liveStatsText({
  mode = LIVE_MODE_LIVE,
  points = 0,
  cells = 0,
  gridRes = 0,
  fillRatio = 0,
  positionNote = "", last = null,
} = {}) {
  const word = LIVE_MODE_WORDS[mode] || LIVE_MODE_WORDS[LIVE_MODE_LIVE];
  const count = Math.max(0, Math.floor(Number(points) || 0));
  // Konum kaynağı reddedildiyse SEBEP yazılır (0 nokta tek başına "veri yok" derdi).
  if (count <= 0) { const note = String(positionNote || "").trim(); return note ? `${word}: ${note}` : `${word}: ölçüm noktası yok`; }
  const filled = Math.max(0, Math.floor(Number(cells) || 0));
  const res = Math.max(0, Math.floor(Number(gridRes) || 0));
  const total = res > 0 ? res * res : 0;
  const ratio = Number(fillRatio);
  const percent = total > 0 && Number.isFinite(ratio)
    ? ` (%${Math.round(ratio * 100)})`
    : "";
  const cellText = total > 0 ? `${filled}/${total} hücre${percent}` : `${filled} hücre`;
  const x = metre(last?.x);
  const y = metre(last?.y);
  const lastText = x !== null && y !== null ? ` · son ${x} · ${y} m` : "";
  return `${word}: ${count} nokta · ${cellText}${lastText}`;
}

/**
 * Oynatmanın gösterdiği ilerleme: "oynatma: 60/412 nokta (%15)".
 *
 * Konumsuz seride birim "ölçüm"dür (harita noktası yok, |B| ölçümleri akar) —
 * panel hangi yolun oynadığını buradan yazar, ikinci bir metin yok.
 * @param {{played?:number, total?:number, unit?:string}} [input]
 */
export function playbackProgressText({ played = 0, total = 0, unit = "nokta" } = {}) {
  const done = Math.max(0, Math.floor(Number(played) || 0));
  const all = Math.max(0, Math.floor(Number(total) || 0));
  if (all <= 0) return "oynatma: kayıtta ölçüm noktası yok";
  const word = String(unit || "nokta").trim() || "nokta";
  const percent = Math.round((done / all) * 100);
  return `oynatma: ${done}/${all} ${word} (%${percent})`;
}

/**
 * Yüklenen kaydın künyesi — dosya · boyut · okunan nokta sayısı.
 *
 * Kırpma varsa AÇIKÇA söylenir (dosya diskte daha büyük): sessiz kırpma
 * "kayıt bu kadarmış" yanılgısı üretirdi.
 *
 * @param {{fileName?:string, bytes?:number, totalBytes?:number, truncated?:boolean,
 *   pointCount?:number, positionNote?:string}} [input]
 *   `positionNote`: konum kapısının KISA sebebi (`positionSourceShortText`).
 *   Doluysa satır "ölçüm noktası okunamadı" DEMEZ — dosya okundu, noktalar
 *   konum olmadığı için düşürüldü; aksi hâlde altındaki künye ile çelişiyordu.
 */
export function replayFileText({
  fileName = "",
  bytes = 0,
  totalBytes = 0,
  truncated = false,
  pointCount = 0,
  positionNote = "",
  // Manyetik iz oluştuysa künye "konum bulunamadı" DEMEZ: iz göreli de olsa
  // çiziliyor ve adım/baş ölçülmüş (ayrı konum modülü).
  magneticNote = "",
} = {}) {
  const name = String(fileName ?? "").trim() || "bilinmiyor";
  const points = Math.max(0, Math.floor(Number(pointCount) || 0));
  if (points <= 0) {
    const magnetic = String(magneticNote || "").trim();
    if (magnetic) {
      const size = Number(bytes) > 0 ? ` · ${formatRecordBytes(bytes)}` : "";
      return `${name}${size} · ${magnetic}`;
    }
    const reason = String(positionNote || "").trim();
    if (reason) {
      const size = Number(bytes) > 0 ? ` · ${formatRecordBytes(bytes)}` : "";
      return `${name}${size} · ${reason}`;
    }
    return `${name} · ölçüm noktası okunamadı`;
  }
  const parts = [name, formatRecordBytes(bytes)];
  if (truncated) {
    parts.push(`⚠ yalnız ilk ${formatRecordBytes(bytes)} okundu (dosya ${formatRecordBytes(totalBytes)})`);
  }
  parts.push(`${points} ölçüm noktası`);
  return parts.join(" · ");
}

/**
 * Metraj çerçevesinin nereden geldiğini yazan not (panel cümle kurmaz).
 *
 * @param {{widthM?:number, lengthM?:number, source?:string,
 *   liveWidthM?:number, liveLengthM?:number,
 *   measuredWidthM?:number, measuredLengthM?:number}} [input]
 *   `source`: "hybrid" (HİBRİT ayarı/arayüz belleği) · "fallback" (varsayılan) ·
 *   "recording" (oynatma: çerçeve kaydın ÖLÇÜLEN sınırlarına büyütüldü) ·
 *   "measured" (CANLI akış: pencere cihaz noktalarının ölçülen sınırından;
 *   `measured*` ölçülen açıklığı yazar — pencere = açıklık + kenar payı)
 *   `pinSkipped`: sabitlenmiş yön hedef doluluğu tutturamadığı için serbest
 *   kaldıysa `viewFit.planDirectionFor`nun ölçtüğü sebep.
 *   `fillShort`: hiçbir aday hedef doluluğa ulaşamadıysa ölçülen en dolu + hedef
 *   (dar tuvalde bant kalır).
 *   `viewFill`: kadrajın ÖLÇÜLEN doluluğu (`liveSurface` → `surface.fill`).
 *   Sabit yükselişte (açılış yan görünüm) hedef doluluk bir ölçüt değildir:
 *   `viewFit.contentFraming` bu kipte `planFillShort` YAZMAZ (karar tek yerde),
 *   satır yalnız ÖLÇÜLEN sayıyı yazar (" · dikey %42") — kalıcı "hedef altı"
 *   alarmı kurulmaz. Teşhis eki varsa sayı orada zaten geçtiği için tekrar
 *   edilmez.
 *
 *   İki sebep AYNI satırda tek kısa ekte toplanır (`framingClause`): satır en
 *   fazla iki satır kalsın diye ayrı ayrı cümle kurulmaz. Ölçü TEK sözcükle
 *   nitelenir ("dikey %45") ve değişen şeyin HARİTA YÖNÜ olduğu açıkça yazılır;
 *   "dikey doluluk / en dolu bakış seçildi" gibi uzun açıklamalar yazılmaz.
 *
 *   SATIR BÜTÇESİ (0.4.405'te ölçüldü, 0.4.406'da tarayıcıda kilitlendi):
 *   `#live-frame-note` 0.58rem yazıyla dar pencerede ~218 px'e iniyor ve iki
 *   satıra sığan en uzun cümle ~129 karakter. SINIR GENİŞLİKTİR, pencere değil:
 *   not ≥219 px'te her cümle 2 satır (320 px viewport → 235 px), 215 px'te
 *   (temiz oturumda belge kaydırma çubuğu 15 px alır) 129'luk cümle 3 satır —
 *   `npm run test:e2e:live-note` bunu gerçek tarayıcıda ölçer. Bu yüzden hedef her yüzdenin
 *   yanına değil BİR kez yazılır ("hedef %75 altı"), çerçevenin kaynağı kısa
 *   sözcüklerle anılır ("kayıttan" · "cihazdan") ve "sabit kalmadı + yeni yön
 *   seçildi" tek sözcüğe iner ("harita yönü değişti") — yoksa satır üçe
 *   bölünüyordu (ölçüldü: 171 karakter, 3 satır). Yeni sözcük eklerken
 *   `liveStream.test.js`teki bütçe testine bak.
 */

/**
 * Yüzde (ölçülemeyen değer `null` — 0 yazılmaz).
 *
 * TEK kural: kadraj doluluğunu yüzdeye çeviren başka bir yer yazma;
 * otomatik kadraj satırı (`live/autoRefit.autoRefitText`) da bunu kullanır.
 */
export function fillPercent(fill) {
  const height = Number(fill?.height);
  return Number.isFinite(height) ? Math.round(height * 100) : null;
}

/**
 * Kadraj teşhisi — TEK kısa ek (iki sebep varsa birlikte, ~80 karakteri geçmez;
 * hedef %75 her yüzdenin yanında değil BİR kez yazılır).
 *
 * @param {{pinSkipped?:object|null, fillShort?:object|null}} [input]
 * @returns {string} satır eki (sebep yoksa boş)
 */
function framingClause({ pinSkipped = null, fillShort = null } = {}) {
  const pin = pinSkipped && typeof pinSkipped === "object" ? pinSkipped : null;
  const short = fillShort && typeof fillShort === "object" ? fillShort : null;
  if (!pin && !short) return "";
  const targetRaw = Number(pin?.targetFill ?? short?.targetFill);
  const target = Number.isFinite(targetRaw) ? Math.round(targetRaw * 100) : null;
  const pinFill = pin ? fillPercent(pin.fill) : null;
  const best = short ? fillPercent(short.fill) : null;
  const below = (value) => (value === null || target === null ? "" : ` < hedef %${target}`);
  // Hedef BİR kez yazılır: her yüzdenin yanına "< hedef %75" eklemek dar
  // panelde satırı üçe bölüyordu (ölçüldü: 171 karakter → 3 satır).
  const missText = target === null ? "hedef doluluk altı" : `hedef %${target} altı`;
  if (pin && short) {
    // İki yüzde YAN YANA geldiğinde etiket zorunlu: hangisi sabit denemesi,
    // hangisi seçilen yön — "dikey" ikisini birden niteler (tek sözcük, tek kez).
    // İkisi de ölçülemediyse iki "ölçülemedi" yazılmaz (aynı olgu tek kez).
    if (pinFill === null && best === null) {
      return ` · harita yönü değişti, ${missText} (dikey ölçülemedi)`;
    }
    const pinText = pinFill === null ? "sabit ölçülemedi" : `sabit %${pinFill}`;
    const bestText = best === null ? "seçilen ölçülemedi" : `seçilen %${best}`;
    // "değişti": sabit denemesi tutmadı ve plan yeni yön seçti — "sabit"
    // sözcüğü parantezde kalır (hangi sayının sabit denemesi olduğu okunur)
    // ve satır dar panelde iki satıra sığar.
    return ` · harita yönü değişti, ${missText} (dikey ${pinText} · ${bestText})`;
  }
  if (pin) {
    // "değişti" hem "sabit kalmadı" hem "yeni yön seçildi" demek: iki cümleyi
    // ayrı yazmak dar panelde satırı üçe bölüyordu (262 px panel ölçümü).
    return pinFill === null
      ? " · harita yönü değişti (doluluk ölçülemedi)"
      : ` · harita yönü değişti (dikey %${pinFill}${below(pinFill)})`;
  }
  return best === null
    ? ` · ${missText} (dikey ölçülemedi)`
    : ` · ${missText} (dikey %${best})`;
}

export function liveFrameNoteText({
  widthM = 0,
  lengthM = 0,
  source = "hybrid",
  liveWidthM = 0,
  liveLengthM = 0,
  measuredWidthM = 0,
  measuredLengthM = 0,
  pinSkipped = null,
  fillShort = null,
  viewFill = null,
  positionNote = "",
} = {}) {
  // KONUM KAYNAĞI reddedildiyse satır ÇERÇEVE iddiası yazmaz: haritaya hiç
  // nokta girmediği hâlde "Çerçeve 4 × 3 m" demek çizilmiş bir harita varmış
  // gibi okunurdu. Sebep ÖLÇÜLENDEN gelir (`positionSource`), panel kurmaz.
  const noPosition = String(positionNote || "").trim();
  if (noPosition) return noPosition;
  const pin = framingClause({ pinSkipped, fillShort });
  // ÖLÇÜLEN doluluk: teşhis eki yokken satıra sayı olarak yazılır (sabit
  // yükselişte "hedef tutmadı" denmez, dikey doluluk yine okunur).
  const viewPercent = fillPercent(viewFill);
  const fillClause = !pin && viewPercent !== null ? ` · dikey %${viewPercent}` : "";
  // Çerçeve kenarı POZİTİF olmalı: 0 ya da negatif değer "ölçüldü" sayılmaz
  // (aksi hâlde "0.0 × 0.0 m" gibi okunamaz bir çerçeve iddiası çıkardı).
  const positive = (value) => (Number(value) > 0 ? metre(value, 1) : null);
  const w = positive(widthM);
  const l = positive(lengthM);
  if (w === null || l === null) return "Çerçeve okunamadı — canlı yüzey kurulamaz";
  if (source === "measured") {
    // Pencere = ölçülen açıklık + kenar payı: açıklık ayrı yazılır, yoksa
    // "5,1 × 5,1 m" penceresi ölçümün kendisi gibi okunurdu.
    const mw = positive(measuredWidthM);
    const ml = positive(measuredLengthM);
    const measured = mw !== null && ml !== null ? ` (ölçülen ${mw} × ${ml} m)` : "";
    // "cihazdan": kaynak cihaz verisidir; parantez ölçülen açıklığı zaten yazar.
    return `Çerçeve ${w} × ${l} m · cihazdan${measured}${pin}${fillClause}`;
  }
  if (source === "recording") {
    // Hangi çerçevenin çizildiği ve operatörün canlı tercihinin DEĞİŞMEDİĞİ
    // aynı satırda yazılır: yoksa "6 × 8 m" diyen bir satırın altında 12 m'lik
    // bir harita görünürdü.
    const lw = positive(liveWidthM);
    const ll = positive(liveLengthM);
    const live = lw !== null && ll !== null ? ` (canlı tercih ${lw} × ${ll} m)` : "";
    // "kayıttan": çerçevenin kaydın ÖLÇÜLEN sınırından kurulduğu sayılarla
    // zaten görünüyor; uzun sözcük dar panelde satırı üçe bölüyordu.
    return `Çerçeve ${w} × ${l} m · kayıttan${live}${pin}${fillClause}`;
  }
  // "HİBRİT en × boy": ölçünün girileceği yer kalır, buyruk cümlesi ("girin")
  // satırı 262 px panelde üçe böldüğü için düşüldü.
  const sourceText = source === "fallback"
    ? "varsayılan (HİBRİT en × boy)"
    : "HİBRİT metraj çerçevesi";
  return `Çerçeve ${w} × ${l} m · ${sourceText}${pin}${fillClause}`;
}

/**
 * Bağlantı satırı: canlı akış için gereken taşıma/port bilgisi.
 *
 * `health` verilirse (`ui/device/deviceSession.js` → `health()`), aynı satıra
 * ÖLÇÜLEN paket hızı / sessizlik / yeniden bağlanma durumu eklenir. Tek
 * kaynak: ölçer cihaz oturumundadır, burada ikinci bir hız hesabı yoktur.
 *
 * @param {{connected?:boolean, transport?:string, port?:string, baud?:number,
 *   deviceName?:string, messageCount?:number}} [status]
 * @param {{clause?:string}|null} [health]
 */
export function liveLinkText(status = {}, health = null) {
  const s = status || {};
  if (!s.connected) {
    // Kopmadan sonra oturum yeniden bağlanmayı deniyorsa satır bunu SÖYLER:
    // "Bağlı değil" yazıp sessizce beklemek operatörü yanıltırdı.
    const clause = String(health?.clause || "").trim();
    return clause
      ? `${clause} — CİHAZ BAĞLANTISI (ARAÇLAR) sekmesinden izleyin`
      : "Bağlı değil — CİHAZ BAĞLANTISI (ARAÇLAR) sekmesinden bağlanın";
  }
  const transport = String(s.transport || "").trim();
  const port = String(s.port || "").trim();
  const name = String(s.deviceName || "").trim();
  const packets = Number(s.messageCount) || 0;
  const where = transport === "serial"
    ? `seri ${port || "port"}${Number(s.baud) > 0 ? ` · ${Number(s.baud)}` : ""}`
    : `BLE ${name || "cihaz"}`;
  const clause = String(health?.clause || "").trim();
  const base = `Bağlı: ${where}${packets > 0 ? ` · ${packets} paket` : ""}`;
  return clause ? `${base} · ${clause}` : base;
}

/**
 * Kayıt noktaları metraj çerçevesine SĞMIYORSA tek satır uyarı (yoksa "").
 *
 * Sayı `buildDataGrid`in KENDİ çıktısından (`stats.outside`) okunur — panel
 * ikinci bir "çerçeve dışında mı" hesabı yapmaz. Ölçüldü (gerçek 12 kanallı
 * kayıt, 3 280 nokta, 6 × 8 m çerçeve): veri çerçeveye ORTALANDIĞI için yalnız
 * 483 nokta dışarıda kalıyor; çerçeveyi mutlak (0…6 / 0…8) sanan bir kontrol
 * 3 267 noktayı "dışarıda" diye yazıp operatörü boşuna çerçeve değiştirmeye
 * iter. Panel çerçeveyi DEĞİŞTİRMEZ (karar HİBRİT'te); yalnız ölçüyü ve ne
 * yapılacağını yazar.
 *
 * @param {{stats?:{points?:number,outside?:number,bounds?:Object,
 *   cellWidthM?:number,cellLengthM?:number}|null,
 *   frame?:{widthM?:number,lengthM?:number}|null,
 *   fit?:{fitted?:boolean,reason?:string,
 *     liveFrame?:{widthM?:number,lengthM?:number}}|null}} [input]
 */
export function replayFrameNote({ stats = null, frame = null, fit = null } = {}) {
  const total = Math.max(0, Math.floor(Number(stats?.points) || 0));
  const outside = Math.max(0, Math.floor(Number(stats?.outside) || 0));
  const width = Number(frame?.widthM);
  const length = Number(frame?.lengthM);
  if (!total || !(width > 0) || !(length > 0)) return "";
  const m = (v) => Number(v).toFixed(2);
  const parts = [];
  if (fit?.basis === "recording") {
    // Kayıtlı canlı tercih YOK: çerçeve kaydın kendi ölçüsünden kuruldu (30 m
    // varsayılanı haritayı küçültüyordu). Tercih varmış gibi yazılmaz.
    parts.push(
      `çerçeve kaydın ölçüsünden kuruldu (${m(width)} × ${m(length)} m) — kayıtlı canlı tercih yok`,
    );
  } else if (fit?.fitted) {
    // Çerçeve kaydın ölçüsüne BÜYÜTÜLDÜ: hangi ölçü ve canlı tercihin
    // değişmediği yazılır (kaydın tamamı artık 2B ve 3B'de).
    const live = fit.liveFrame;
    const lw = Number(live?.widthM);
    const ll = Number(live?.lengthM);
    parts.push(
      `çerçeve kaydın ölçüsünden kuruldu (${m(width)} × ${m(length)} m)` +
      (lw > 0 && ll > 0 ? ` — canlı tercih ${m(lw)} × ${m(ll)} m değişmedi` : ""),
    );
  }
  if (fit?.reason) parts.push(`⚠ ${fit.reason}`);
  if (outside > 0) {
    const b = stats?.bounds || {};
    const spanX = Number(b.xMax) - Number(b.xMin);
    const spanY = Number(b.yMax) - Number(b.yMin);
    const spanOk = Number.isFinite(spanX) && Number.isFinite(spanY);
    parts.push(
      `${outside}/${total} nokta metraj çerçevesinin dışında kaldı (veri çerçeveye ortalanır)` +
      (spanOk
        ? ` — kayıt x ${m(b.xMin)}…${m(b.xMax)} m / y ${m(b.yMin)}…${m(b.yMax)} m (${m(spanX)} × ${m(spanY)} m)`
        : "") +
      ` · çerçeve ${m(width)} × ${m(length)} m; HİBRİT'te metraj çerçevesini kaydın alanına göre girin`,
    );
  }
  if (!parts.length) return "";
  const cellW = Number(stats?.cellWidthM);
  const cellL = Number(stats?.cellLengthM);
  const cellText = cellW > 0 && cellL > 0 ? ` · hücre ${m(cellW)} × ${m(cellL)} m` : "";
  return parts.join(" · ") + cellText;
}

/**
 * Oynatma sırasında canlı akışın yok sayıldığını söyleyen tek satır
 * (iki kaynağın aynı sahneyi itmesi karışık bir yüzey üretirdi).
 */
export function replayModeNoteText(mode = LIVE_MODE_LIVE) {
  if (mode === LIVE_MODE_REPLAY) {
    return "mod: oynatma — canlı akış sahneye yazılmaz (⏸ sonra canlıya döner)";
  }
  // Analiz artık bu sekmede de koşar (🔎 · eş zamanlı, aynı motor): cümle
  // "yalnız gösterim" demez.
  return "mod: canlı — cihaz akışı sahneye yazılır; analiz aynı HİBRİT motorunu çağırır";
}
