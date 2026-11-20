/**
 * liveDtaBrief.js — CANLI 3D vaka özeti (VOTEX → DTA bağlamı).
 *
 * Amaç: DTA (Derin Tarama Asistan) cihazdan VOTEX'e gelen CANLI 3D veriyi
 * yorumlayabilsin diye kanonik, kompakt bir bağlam üretmek. Bu bir MODEL
 * EĞİTİMİ değil; bağlam (context) ihracıdır — aynı yol Legacy3DMAG vaka
 * köprüsünde kullanılıyor (`viewer/legacyDtaBridge.js`).
 *
 * Sözleşme:
 * - SAF modül: DOM/Three.js/global state okumaz; tüm girdiler parametre.
 * - ÖLÇÜM dilini korur: hücre = TARAMA SIRASI (metre iddiası yok), tespit =
 *   ölçüm adayı (nesne kanıtı değil), konum kapısı reddettiyse konum yok.
 * - Boyut sınırlı: tespit/geçiş listeleri kırpılır (token bütçesi).
 */

// Satır metni PANELLE AYNI üreticiden gelir (`formatObjectRow`): DTA'nın okuduğu
// cümle, operatörün listede gördüğü cümledir — ikinci bir biçim yazılmaz.
import { formatObjectRow, normaliseDepthUnit } from "../hybrid/objectSummary.js";

export const LIVE_DTA_BRIEF_SCHEMA = "votex_live3d";
export const LIVE_DTA_BRIEF_VERSION = 1;

const DETECTION_LIMIT = 20;
const PASS_LIMIT = 8;

const numberOf = (value, fallback = null) => {
  // `Number(null) = 0`: yokluk "0 m" diye yazılmasın (ölçülmedi ≠ sıfır).
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const round = (value, digits = 2) => {
  // `Number(null)` 0'dır: "ölçülmedi" alanı 0 m diye yazılmasın.
  if (value === null || value === undefined || value === "") return null;
  const n = numberOf(value, null);
  if (n === null) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

/**
 * METNİN TAMAMI tek biçim: ondalıklar Türkçe virgülle (`58.2` → `58,2`).
 *
 * Neden: prompt örnekleri virgüllü ("taban 41,3 nT") ama özet metni JS
 * sayısını noktalı basıyordu (çerçeve, poz, tespit satırı dâhil); model iki
 * biçim arasında kalıyordu. Kural TEK yerde uygulanır — alan alan biçimleyici
 * yazılmaz. Yalnız GÖSTERİM biçimidir: JSON alanları sayı kalır (`58.2`).
 */
const trDecimals = (value) => String(value).replace(/(\d)\.(\d)/g, "$1,$2");

/** Ölçüm yoksa `—` (metin "null" yazmasın). */
const orDash = (value) => (value === null || value === undefined ? "—" : value);

const text = (value, limit = 120) => {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  return s.length > limit ? `${s.slice(0, limit - 1)}…` : s;
};

/**
 * CANLI 3D bağlam özetini üretir.
 *
 * @param {object} [input]
 * @param {object|null} [input.frame] çizilen metraj çerçevesi (`widthM`/`lengthM`)
 * @param {string} [input.source] çerçevenin kaynağı (`measured` · `recording` · `operator` …)
 * @param {Array} [input.cells] yüzey hücreleri (`magnetic`/`nT`)
 * @param {number} [input.sensitivity] analiz hassasiyeti (%)
 * @param {number|null} [input.ntRange] gösterim aralığı (nT)
 * @param {object|null} [input.lowField] düşük alan özeti (`lowFieldSummary`: taban/sigma/eşik)
 * @param {object|null} [input.noiseFloor] durgunluk gürültü tabanı (`noiseFloor`)
 * @param {string} [input.positionNote] konum kapısı satırı (ölçüldü/reddedildi)
 * @param {object|null} [input.pose] operatör pozu (çerçeve metre + baş açısı)
 * @param {object|null} [input.analysis] `analyzeLiveCells` çıktısı
 * @param {Array} [input.passes] operatör geçiş beyanları
 * @param {{auto?:boolean, intervalMs?:number}|null} [input.cadence] eş zamanlı analiz
 * @param {string} [input.viewMode] `probe-radar` · `grid`
 * @param {object|null} [input.roles] eşlenen alan rolleri (kanal → rol)
 * @param {string} [input.deviceProfile] DTA cihaz profili
 * @returns {object|null} özet (içerik yoksa `null`)
 */
export function buildLiveDtaBrief({
  frame = null,
  source = "operator",
  cells = [],
  sensitivity = null,
  ntRange = null,
  lowField = null,
  noiseFloor = null,
  positionNote = "",
  pose = null,
  analysis = null,
  passes = [],
  cadence = null,
  viewMode = "",
  roles = null,
  deviceProfile = "artemis_legacy3dmag",
} = {}) {
  const cellList = Array.isArray(cells) ? cells : [];
  const rows = Array.isArray(analysis?.rows) ? analysis.rows : [];
  const detections = Array.isArray(analysis?.detections) ? analysis.detections : [];
  const widthM = round(frame?.widthM, 2);
  const lengthM = round(frame?.lengthM, 2);
  const hasFrame = Number(widthM) > 0 && Number(lengthM) > 0;
  const hasContent = cellList.length > 0 || rows.length > 0;
  if (!hasFrame && !hasContent) return null;

  // SAYISAL ALAN (nT): kanıt sayıdır, renk değil. Taban/sigma DÜŞÜK ALAN
  // özetinden gelir (`robustGridStats` tek kaynak) — burada ikinci bir medyan
  // hesabı yazılmaz. Uç değerler ham hücrelerden okunur.
  const cellValues = [];
  for (const cell of cellList) {
    const value = numberOf(cell?.magnetic ?? cell?.nT, null);
    if (value !== null) cellValues.push(value);
  }
  cellValues.sort((a, b) => a - b);
  const fieldMedian = round(lowField?.median, 1);
  const fieldMax = cellValues.length ? round(cellValues[cellValues.length - 1], 1) : null;
  const field = {
    unit: "nT",
    cells: cellValues.length,
    median: fieldMedian,
    sigma: round(lowField?.sigma, 2),
    min: cellValues.length ? round(cellValues[0], 1) : null,
    max: fieldMax,
    peakAnomaly: fieldMedian !== null && fieldMax !== null ? round(fieldMax - fieldMedian, 1) : null,
    lowThreshold: round(lowField?.threshold, 1),
    lowCells: numberOf(lowField?.cells, null),
    lowShare: round(lowField?.share, 3),
    noiseFloor: round(noiseFloor?.floor, 2),
    // Gürültü tabanı ölçülemediyse SEBEP taşınır: DTA "yok" demez, "ölçülemedi"
    // der (konum kapısı reddinde durgun durak oluşmaz — ölçüm değil, sınır).
    noiseFloorWhy: noiseFloor?.measured === true ? "" : text(noiseFloor?.why || "", 90),
  };

  const detectionLines = rows.slice(0, DETECTION_LIMIT).map((row, index) => {
    const depth = numberOf(row?.depthM, null);
    const magnetic = round(row?.magnetic, 1);
    const zScore = round(row?.zScore, 2);
    return {
      index: index + 1,
      label: text(row?.label || "OBJE", 48),
      // Kademe: KOD (`tier`) karar, SÖZCÜK (`tierWord`) operatör dili.
      tier: text(row?.tier || "", 16),
      tierWord: text(row?.strengthWord || "", 24),
      // Operatörün listede gördüğü satır: ölçü/derinlik/konum/kademe/"önceki
      // turdan" ibaresi bu metinde; ölçülmeyen değer "belirsiz" der.
      text: text(formatObjectRow(row, index + 1), 200),
      stale: row?.stale === true,
      // Metre TEK kaynaktan: satırın `scanX/scanY`si (`withScanPosition` yazar,
      // operatör pozuyla AYNI uzay). Yoksa `null` — koordinat uydurulmaz.
      xM: round(row?.scanX, 2),
      yM: round(row?.scanY, 2),
      widthM: round(row?.widthM ?? row?.width_m, 2),
      lengthM: round(row?.lengthM ?? row?.length_m, 2),
      depthM: depth,
      // BİRİM: adım ızgarasında sayı "m" değildir; DTA satır metnini zaten
      // "birim" diye okur, yapısal alan da birimi taşır.
      depthUnit: normaliseDepthUnit(row?.depthUnit),
      depthKnown: row?.depthKnown === true || depth !== null,
      // KADEME KANITI: uygulamanın kendi eşiğinden gelen kod + skor + güven.
      // DTA sabit z bandı uydurmaz; "onaylı/aday/gürültü" bu alanlardan okunur.
      score: round(row?.score, 2),
      confidencePct: numberOf(row?.confidencePct, null),
      measuredRegion: row?.measuredRegion === true,
      // Ham manyetik ölçüm (nT): taban farkı "sapma", sigma katı "z".
      magnetic,
      zScore,
      anomaly: magnetic !== null && fieldMedian !== null ? round(magnetic - fieldMedian, 1) : null,
    };
  });

  const poseLine = {
    xM: round(pose?.xM, 2),
    yM: round(pose?.yM, 2),
    headingDeg: round(pose?.headingDeg, 1),
    headingOk: pose?.headingOk === true,
    // Koordinat çerçevesi: yalnız ölçülen tarama uzayı ("scan-m").
    frame: text(pose?.frame || "", 12),
    note: text(pose?.note || "", 120),
  };

  const passLines = passes.slice(-PASS_LIMIT).map((pass) => ({
    direction: text(pass?.direction || "", 8),
    level: numberOf(pass?.level, null),
    fromCount: numberOf(pass?.fromCount ?? pass?.from, null),
    toCount: numberOf(pass?.toCount ?? pass?.to, null),
  }));

  return {
    schema: LIVE_DTA_BRIEF_SCHEMA,
    schemaVersion: LIVE_DTA_BRIEF_VERSION,
    caseType: "live3d",
    deviceProfile: String(deviceProfile || "artemis_legacy3dmag"),
    generatedAt: new Date().toISOString().slice(0, 19),
    frame: {
      widthM,
      lengthM,
      source: text(source, 24),
      // Ölçülen çerçeve YALNIZ ölçümden gelirse işaretlenir (kayıt/operatör
      // çerçevesi "ölçüldü" sayılmaz).
      measured: source === "measured" || frame?.measured === true || frame?.source === "measured",
      hasFrame,
    },
    surface: {
      cells: cellList.length,
      gridRes: numberOf(analysis?.gridRes, 0),
      ntRange: round(ntRange, 1),
      sensitivityPct: numberOf(sensitivity, null),
      signal: "|B|",
    },
    field,
    position: { note: text(positionNote, 160) },
    pose: poseLine,
    analysis: {
      rows: rows.length,
      detections: detections.length,
      // Kademe eşikleri UYGULAMADAN (`calculateSensitivityParameters`): DTA
      // "hangi z onaylı?" sorusunu bu sayılarla yanıtlar, kendi bandını yazmaz.
      sensitivity: {
        seedZ: round(analysis?.sensitivityParams?.seedZ, 3),
        confirmedZ: round(analysis?.sensitivityParams?.confirmedZ, 3),
        confirmedConf: round(analysis?.sensitivityParams?.confirmedConf, 2),
        minConfidence: round(analysis?.sensitivityParams?.minConfidence, 2),
        minArea: numberOf(analysis?.sensitivityParams?.minArea, null),
        lowSeedZ: round(analysis?.sensitivityParams?.lowSeedZ, 3),
      },
      depthUnit: normaliseDepthUnit(analysis?.depthUnit),
      keptCount: numberOf(analysis?.keptCount, 0),
      claimedArea: numberOf(analysis?.claimedArea, 0),
      text: text(analysis?.text || "", 160),
    },
    detections: detectionLines,
    passes: passLines,
    cadence: cadence
      ? { auto: cadence.auto !== false, intervalMs: numberOf(cadence.intervalMs, null) }
      : null,
    view: { mode: text(viewMode, 24) },
    roles: roles && typeof roles === "object" ? { ...roles } : null,
    truncated: rows.length > DETECTION_LIMIT || passes.length > PASS_LIMIT,
    disclaimer:
      "Hücre = TARAMA SIRASI (metre iddiası yok). Tespitler ölçüm adayıdır; nesne kimliği/kesin teşhis değildir. "
      + "Konum yalnız konum kapısı kabul ettiyse vardır; |B| manyetik büyüklüktür, malzeme adı değil. "
      + "Kanıt SAYIDIR (bx/by/bz → |B|, sapma, z); renk/görünüm yalnız gösterimdir, renkten teşhis çıkarılmaz.",
  };
}

/**
 * Özeti DTA'ya gönderilecek kompakt Türkçe metne çevirir.
 * @param {object|null} brief
 * @returns {string} metin (özet yoksa boş)
 */
export function formatLiveDtaBriefText(brief) {
  if (!brief) return "";
  const frameText = brief.frame.hasFrame
    ? `${brief.frame.widthM} × ${brief.frame.lengthM} m (${brief.frame.source})`
    : "çerçeve yok";
  const lines = [
    "CANLI 3D VAKA ÖZETİ (VOTEX → DTA bağlamı)",
    brief.disclaimer,
    "",
    `Çerçeve: ${frameText}${brief.frame.measured ? " · ölçülen çerçeve" : " · operatör çerçevesi"}`,
    `Yüzey: ${brief.surface.cells} hücre${brief.surface.gridRes ? ` · ızgara ${brief.surface.gridRes}` : ""}`
      + `${brief.surface.ntRange !== null ? ` · nT aralığı ${brief.surface.ntRange}` : ""}`
      + `${brief.surface.sensitivityPct !== null ? ` · hassasiyet %${brief.surface.sensitivityPct}` : ""}`
      + ` · sinyal ${brief.surface.signal}`,
  ];
  const field = brief.field;
  if (field && field.cells) {
    lines.push(
      `Manyetik alan: taban ${orDash(field.median)} nT · σ ${orDash(field.sigma)} nT`
      + ` · ölçülen ${orDash(field.min)}–${orDash(field.max)} nT`
      + `${field.peakAnomaly !== null ? ` · tepe sapma ${field.peakAnomaly > 0 ? "+" : ""}${field.peakAnomaly} nT` : ""}`
      + `${field.lowThreshold !== null ? ` · düşük alan eşiği ${field.lowThreshold} nT (${field.lowCells ?? "—"}/${field.cells} hücre)` : ""}`
      + `${field.noiseFloor !== null
        ? ` · gürültü tabanı ${field.noiseFloor} nT`
        : `${field.noiseFloorWhy ? ` · gürültü tabanı ölçülemedi: ${field.noiseFloorWhy}` : ""}`}`,
    );
  }
  const sens = brief.analysis.sensitivity;
  if (sens && (sens.confirmedZ !== null || sens.minConfidence !== null)) {
    lines.push(
      "Kademe eşikleri (uygulama ölçümü): "
      + `onaylı z ≥ ${orDash(sens.confirmedZ)}`
      + `${sens.confirmedConf !== null ? ` veya güven ≥ ${sens.confirmedConf}` : ""}`
      + `${sens.minConfidence !== null ? ` · aday güven ≥ ${sens.minConfidence}` : ""}`
      + `${sens.minArea !== null ? ` ve alan ≥ ${sens.minArea} hücre` : ""}`
      + `${sens.seedZ !== null ? ` · tarama tohumu z ≥ ${sens.seedZ}` : ""}`,
    );
  }
  lines.push(
    `Konum: ${brief.position.note || "ölçülmedi"}`
      + (brief.pose?.frame === "scan-m" && brief.pose?.xM !== null && brief.pose?.yM !== null
        ? ` · operatör pozu ${brief.pose.xM}, ${brief.pose.yM} m (tarama uzayı)`
          + `${brief.pose.headingOk ? ` · baş ${brief.pose.headingDeg}°` : " · baş ölçülmedi: sağ/sol/arka söylenemez"}`
        : " · operatör pozu ölçülmedi (yön verilemez)"),
    `Analiz: ${brief.analysis.rows} satır · ${brief.analysis.detections} tespit`
      + `${brief.analysis.keptCount ? ` · ${brief.analysis.keptCount} önceki turdan korundu` : ""}`
      + ` · kaplanan ${brief.analysis.claimedArea} hücre${brief.analysis.text ? ` · ${brief.analysis.text}` : ""}`,
  );
  if (brief.cadence) {
    lines.push(
      `Eş zamanlı analiz: ${brief.cadence.auto ? "açık" : "kapalı"}`
      + `${brief.cadence.intervalMs ? ` · aralık ${brief.cadence.intervalMs} ms` : ""}`,
    );
  }
  if (brief.passes.length) {
    lines.push("", "OPERATÖR GEÇİŞ BEYANLARI (yön/seviye BEYAN, ölçüm değil):");
    for (const pass of brief.passes) {
      lines.push(
        `  ${pass.direction || "yön yok"} · seviye ${pass.level ?? "—"} · nokta ${pass.fromCount ?? "—"}–${pass.toCount ?? "—"}`,
      );
    }
  }
  lines.push("", "TESPİTLER (listede göründüğü sıra):");
  if (!brief.detections.length) lines.push("  (tespit yok)");
  brief.detections.forEach((row, index) => {
    // Sayısal kanıt satırın yanında: |B|, tabana göre sapma, z (metin biçimi).
    const signal = row.magnetic === null
      ? ""
      : ` [|B| ${row.magnetic} nT`
        + `${row.anomaly !== null ? ` · sapma ${row.anomaly > 0 ? "+" : ""}${row.anomaly} nT` : ""}`
        + `${row.zScore !== null ? ` · z ${row.zScore}` : ""}]`;
    const tier = row.tier ? ` {kademe: ${row.tier}}` : "";
    lines.push(`  ${row.text || `#${index + 1} ${row.label || "tespit"}`}${signal}${tier}`);
  });
  if (brief.truncated) lines.push(`  … liste kırpıldı (ilk ${brief.detections.length} satır)`);
  lines.push(
    "",
    "BU ÖZET NASIL OKUNUR: kanıt SAYIDIR. Hücre değeri ölçülen manyetik büyüklüktür (|B| = hipot(bx,by,bz), nT); "
    + "renk yalnız gösterimdir, renkten teşhis çıkarılmaz. Anomali = |B| − taban; pozitif tepe metal yönelimli, "
    + "taban − k·σ altındaki hücreler boşluk (düşük alan) adayıdır. KADEME sabit z bandından DEĞİL, uygulamanın kendi "
    + "eşiğinden gelir (`analysis.sensitivity` + tespitin `tier` kodu, `tierWord` sözcüğü, `score`, `confidencePct`, "
    + "`measuredRegion`): onaylı/aday ayrımını `tier`den aktar, `zScore`u tek başına eşik sayma. Gürültü tabanından "
    + "küçük sapma bulgu değildir. "
    + "Haritada hücre boyu metre değil TARAMA ADIMIDIR. "
    + "Tespitler eşik üstü hücre kümeleridir — 'oda var', 'metal var' deme; 'aday', 'şu derinlikte şu büyüklükte küme' de. "
    + "Cümlede sayıyı söyle (taban 41,3 nT · tepe 58,2 nT · sapma +16,9 nT · z 4,2); sayı yoksa uydurma. "
    + "Derinlik yalnız ölçüldüyse yazılır; konum yoksa 'neredeyim/kaç metre' sorusuna saha konumu uydurma.",
  );
  // TEK biçim: birleşik metnin bütün ondalıkları virgüle çevrilir.
  return trDecimals(lines.join("\n"));
}
