/**
 * radarReplay.js — KAYITTAN radar derinlik bulutu (üretim zinciri, kopyasız).
 *
 * Amaç: prob bağlı değilken de gerçek ölçümle radarı görebilmek. Zincir canlı
 * yolun TA KENDİSİDİR — burada ikinci bir derinlik/ızgara kuralı YOK:
 *
 *   kayıt (base64) → `pointsFromRecordingBase64` (cihaz çözücüsü)
 *                  → `createRecording`/`planRecording` (çerçeve + ızgara + adımlar)
 *                  → `buildDataGrid` (hücreler)
 *                  → `analyzeLiveCells` → `depth.depthGrid` (hücre başına derinlik)
 *                  → `depthCellsFromAnalysis` + `buildDepthCloudData` (3B noktalar)
 *
 * DEĞİŞMEZ: bulut nokta sayısı = `depthGrid` hücre sayısıdır (her hücre bir
 * nokta). Test bunu kilitler (`radarReplay.test.js`); ara değer/yoğunlaştırma
 * ekleyen bir değişiklik bu sözleşmeyi kırar.
 */

import { createRecording } from "../live/liveRecording.js";
import { pointsFromRecordingBase64 } from "../live/liveStream.js";
import { recordingDeviceMapping } from "../device/deviceProfile.js";
import { buildDataGrid } from "../hybrid/dataGrid.js";
import { AUTO_ANALYZE_MIN_INTERVAL_MS, analyzeLiveCells } from "../live/liveAnalysis.js";
import { buildDepthCloudData, depthCellsFromAnalysis } from "../viewer/voxelDepthCloud.js";
import { createDetectionLedger } from "../live/liveDetectionLedger.js";
import { visibleCount } from "../recording/recordingVerdict.js";
import { recordingTimes } from "../recording/recordingClock.js";

/**
 * KAYIT ANALİZİ ilerlemeli tur sayısı.
 *
 * Neden: canlı oturumda analiz veri BÜYÜRKEN koşar ve defter yakalananı korur;
 * kayıt analizi tek geçişte TÜM veriyi analiz ediyordu. Ölçüldü
 * (`scripts/recordingLiveGapProbe.test.js`, 10 gerçek kayıt): ara anlarda
 * görünen 88 yapının yalnız 70'i tam geçişte oluşuyor — 18'i (%20) veri
 * büyürken tohumlar birleştiği için kayboluyor.
 *
 * TUR SAYISI ÖLÇÜMLE (0.4.674): dört tur, panelin gösterdiği HÜKÜM düzeyinde
 * (`scripts/recordingProgressiveVerdictProbe.test.js`) canlı vekilini (önek
 * tepesi) 10 kaydın 9'unda karşılıyordu — en yeni kayıtta 4 tur 3 yapı, tepe 4:
 * ekranda HİÇBİR ŞEY değişmiyordu. Sekiz tur 10/10 karşılıyor (en yavaş koşu
 * 75 ms); on iki tur da 10/10 ama 113 ms. En küçük KAPSAYAN tur seçildi;
 * eşik DEĞİŞMEZ.
 *
 * TUR SAYISI ARTIK VERİDEN (0.4.676): bu sabit TAVAN ve yedektir. Kayıt
 * analizi `autoPasses` ile `recordingPassCount`u koşar: canlı vekilini
 * (önek tepesi, 10 dilim) karşılayan en küçük turu seçer (2–8). Ölçüm:
 * 10 kayıtta seçilen tur 5·2·2·4·3·3·2·2·2·2, hepsi tepeyi karşılıyor;
 * sabit 8 toplam 287 yapı üretiyorken seçilen tur toplam 204 üretiyor.
 * Seçim sondayla aynı dilim oranlarını kullanır (ikinci liste yok).
 *
 * DEFTER ÇAPASI (0.4.675): 0.4.674'ün sınırı — en uzun kayıtta (1761 nokta)
 * tur arttıkça görünür yapı 76 → 42 — `scripts/recordingPassMergeProbe.test.js`
 * ile ölçüldü: defter satırı her turda SON ölçüyle taşınıyor (12 turda medyan 0
 * hücre, 48 turda 3 hücre · p90 10) ve komşu tespitleri yutuyor; 12 turun
 * satırlarından yalnız 43/76'sı 48 turda konumca var. Eşleştirme satırın İLK
 * ölçü kutusuna sabitlendi (`matchAnchor`; ölçü yine tazelenir): aynı süpürme
 * 48 · 76 · 77 · 86 · 94 · 99 · 100 (4→48 tur) — düşüş yok. "Merkez kutunun
 * içinde" adayı 186'ya şişirdiği için seçilmedi; kural/eşik DEĞİŞMEDİ.
 */
export const RECORDING_ANALYSIS_PASSES = 8;

/**
 * Ölçüm noktalarından radar derinlik verisi (çizim YOK, saf).
 *
 * @param {{points?:Array, frame?:object|null, gridRes?:number, sensitivity?:number,
 *   ledger?:object|null, ledgerRetractPasses?:number|null}} options
 * @returns {{built:object, analysis:object, depthCells:Array, cloud:object}}
 */
export function radarDepthFromPoints({
  points = [],
  frame = null,
  gridRes = 0,
  sensitivity,
  // Tespit defteri (oynatma kare kare): verilirse aynı nesne turlar arasında
  // korunur — kare başına kaybolma olmaz.
  ledger = null,
  origin = null,
  // Geri çekme penceresi (tur): ilerlemeli kayıt analizinde tur sayısı kadar
  // verilir ki erken dilimde yakalanan yapı koşu boyunca geri çekilmesin.
  ledgerRetractPasses = null,
  // KİMLİK ÇAPASI: defter satırı ilk ölçüsünün kutusuyla eşleşir (kayıt
  // analizi açar — gerekçe `RECORDING_ANALYSIS_PASSES` doc'unda, ölçülü).
  matchAnchor = false,
} = {}) {
  const list = Array.isArray(points) ? points : [];
  const built = buildDataGrid({ points: list, frame, gridRes, origin });
  const analysis = analyzeLiveCells({
    cells: built.cells,
    frame: built.frame,
    gridRes: built.gridRes,
    ledger,
    origin,
    ...(Number.isFinite(Number(sensitivity)) ? { sensitivity: Number(sensitivity) } : {}),
    ...(Number.isFinite(Number(ledgerRetractPasses)) ? { ledgerRetractPasses: Number(ledgerRetractPasses) } : {}),
    ...(matchAnchor === true ? { matchAnchor: true } : {}),
  });
  const depthCells = depthCellsFromAnalysis(analysis);
  const cloud = buildDepthCloudData({ depthCells, frame: built.frame });
  // Sözleşme: radar çıktısındaki depthGrid = ÇİZİLEN ölçülmüş hücreler.
  // `analyzeLiveCells` tespit için tüm hücreleri taşır; radar yalnız
  // `depthMeasured` olanları yayınlar.
  const measuredAnalysis = {
    ...analysis,
    depth: analysis?.depth
      ? { ...analysis.depth, depthGrid: depthCells, stats: { ...analysis.depth.stats, totalCells: depthCells.length } }
      : analysis?.depth,
  };
  return { built, analysis: measuredAnalysis, depthCells, cloud };
}

/**
 * Tur SAYISINI VERİDEN TESPİT ET (0.4.676–0.4.679) — HEDEFİ karşılayan en
 * küçük tur.
 *
 * HEDEF = canlı benzetiminin SON listesi (`liveSessionSimulation`). 0.4.676
 * önek tepesini vekil almıştı; 0.4.677 canlı benzetimini ekleyip max kullandı.
 * 0.4.679'da 10 kayıtta ölçüldü: önek tepesi hedefi 4/10 kayıtta YUKARI
 * çekiyor ve canlı listesinden sapmayı 17 → 39 yapıya çıkarıyor (247: 11 vs
 * canlı 3 · 1264: 8 vs 2 · 1867: 19 vs 1 · 1316: 9 vs 3) — son listenin
 * kendisi varken önek ikinci bir vekildir, kaldırıldı. Sabit 5 tüm hedefleri
 * kapsıyor (10/10) ama sapmayı 77'ye çıkarıyor ve kayda uyum sağlamıyor;
 * sabit 8 daha kötü (160). Karşılaştırma: `reports/kayit-analizi/tur-kurallari.md`.
 * Tur seçenekleri ölçülen kümedir; tavan `RECORDING_ANALYSIS_PASSES` (8).
 */
export const RECORDING_PASS_CHOICES = Object.freeze([2, 3, 4, 5, 6, RECORDING_ANALYSIS_PASSES]);

/**
 * SÜRE YOKKEN yedek tur (canlı benzetimi koşamaz).
 *
 * ÖLÇÜM (10 kayıt, `reports/kayit-analizi/tur-kurallari.md`): sabit 5 canlı
 * son listesini 10/10 kapsıyor (sabit 2: 8/10; sabit 8: 10/10 ama sapma
 * 160 vs 77). Süre okunamadığında hedef uydurmak yerine bu ölçülmüş yedek koşar.
 */
export const RECORDING_FALLBACK_PASSES = 5;

/**
 * Canlı benzetiminin VERİ ADIMI (nokta): kayıt süresi boyunca eşit örnekleme.
 *
 * Canlı motor analizi `intervalMs`de bir koşar; kayıtta bu, "her aralıkta
 * eklenen nokta sayısı"na karşılık gelir. Süre yoksa `null` — uydurulmaz.
 */
export function liveTickPoints({ points = [], seconds = null, intervalMs = AUTO_ANALYZE_MIN_INTERVAL_MS } = {}) {
  const list = Array.isArray(points) ? points : [];
  const sec = Number(seconds);
  const ms = Number(intervalMs);
  if (!(sec > 0) || !(ms > 0) || list.length <= 4) return null;
  return Math.max(4, Math.round((list.length * ms) / (sec * 1000)));
}

/**
 * CANLI BENZETİMİ: kaydı canlı oturumun kadansıyla besler.
 *
 * Canlıda her analiz o ana kadarki veriyi görür ve ÜRETİM defteri birikir
 * (canlı varsayılanı: çapa YOK, geri çekme 6). Dönen `visible`, canlı
 * oturumun SONUNDA gördüğü yapı sayısıdır — tur hedefinin bir bileşeni
 * (`recordingPassTarget`). Süre okunamıyorsa `null` (benzetim yapılmaz).
 */
export function liveSessionSimulation({
  points = [],
  frame = null,
  gridRes = 0,
  sensitivity,
  seconds = null,
  intervalMs = AUTO_ANALYZE_MIN_INTERVAL_MS,
} = {}) {
  const list = Array.isArray(points) ? points : [];
  const tick = liveTickPoints({ points: list, seconds, intervalMs });
  if (tick === null) return null;
  const ledger = createDetectionLedger();
  // Tek örnekleyici: son dilim TAM veridir (canlı oturumun son turu).
  let visible = 0;
  const sample = (end) => {
    const replay = radarDepthFromPoints({ points: list.slice(0, end), frame, gridRes, sensitivity, ledger });
    visible = visibleCount(replay?.analysis?.detections);
  };
  for (let end = tick; end < list.length; end += tick) sample(end);
  sample(list.length);
  return {
    tick,
    passes: Math.max(2, Math.ceil(list.length / tick)),
    visible,
  };
}

/**
 * SAF seçim: hedefi karşılayan EN KÜÇÜK turu ölçerek seç.
 *
 * Ölçüm DIŞARIDAN verilir (`measure`) — kural tek yerde kalır, sonda taklit
 * edebilir. Eşitlik hedefe yeter (>=); ilk kapsayandan SONRASI ÖLÇÜLMEZ
 * (maliyet kuralı). Hiçbiri kapsamazsa tavan döner — hedefi tutmak için tur
 * uydurulmaz.
 */
export function selectCoveringPass({ target = 0, choices = RECORDING_PASS_CHOICES, measure } = {}) {
  const list = Array.isArray(choices) && choices.length ? choices : RECORDING_PASS_CHOICES;
  const goal = Math.max(0, Math.floor(Number(target) || 0));
  const visible = {};
  for (const passes of list) {
    const measured = Number(typeof measure === "function" ? measure(passes) : NaN);
    visible[passes] = Number.isFinite(measured) ? measured : 0;
    if (visible[passes] >= goal) return { passes, visible, covered: true };
  }
  return { passes: list[list.length - 1], visible, covered: false };
}

/**
 * Tur sayısını ÖLÇEREK seç: hedef canlı benzetiminin SON listesi + adaylar.
 *
 * Seçilen koşunun çıktısı da döner (`replay`) — ikinci kez koşulmaz.
 * `seconds` (künye süresi) yoksa benzetim de yoktur: hedef uydurulmaz ve
 * ölçülmüş yedek (`RECORDING_FALLBACK_PASSES`) koşulur.
 */
export function recordingPassCount({
  points = [],
  frame = null,
  gridRes = 0,
  sensitivity,
  // Kayıt süresi (s) — canlı benzetiminin veri adımı bundan çıkar.
  seconds = null,
  choices = RECORDING_PASS_CHOICES,
} = {}) {
  const list = Array.isArray(points) ? points : [];
  const options = Array.isArray(choices) && choices.length ? choices : RECORDING_PASS_CHOICES;
  const floor = options[0];
  if (list.length === 0) return { passes: floor, target: null, measured: false, visible: {}, replay: null };
  // CANLI BENZETİMİ: oturumun SON listesi — HEDEFİN KENDİSİ (0.4.679).
  const live = liveSessionSimulation({ points: list, frame, gridRes, sensitivity, seconds });
  // Süre okunamadı → benzetim yok → hedef UYDURULMAZ; ölçülmüş yedek koşulur.
  if (!live) {
    return {
      passes: RECORDING_FALLBACK_PASSES,
      target: null,
      measured: false,
      visible: {},
      replay: runProgressivePasses({ points: list, frame, gridRes, sensitivity, passCount: RECORDING_FALLBACK_PASSES }),
    };
  }
  const replays = new Map();
  const pick = selectCoveringPass({
    target: live.visible,
    choices: options,
    measure: (passCount) => {
      const replay = runProgressivePasses({ points: list, frame, gridRes, sensitivity, passCount });
      replays.set(passCount, replay);
      return visibleCount(replay.analysis?.detections);
    },
  });
  return {
    passes: pick.passes,
    target: live.visible,
    measured: true,
    visible: pick.visible,
    replay: replays.get(pick.passes) || null,
  };
}

/** Sabit tur sayısıyla ilerlemeli koşu (tek uygulama — seçim de bunu kullanır). */
function runProgressivePasses({ points = [], frame = null, gridRes = 0, sensitivity, passCount = RECORDING_ANALYSIS_PASSES } = {}) {
  const list = Array.isArray(points) ? points : [];
  const count = Math.max(2, Math.floor(Number(passCount) || RECORDING_ANALYSIS_PASSES));
  const ledger = createDetectionLedger();
  let last = null;
  for (let pass = 1; pass <= count; pass += 1) {
    // Son tur TAM veridir: "kayıt analizi" dediğimiz koşunun kendisi.
    const end = pass === count
      ? list.length
      : Math.max(4, Math.ceil((list.length * pass) / count));
    last = radarDepthFromPoints({
      points: list.slice(0, Math.min(end, list.length)),
      frame,
      gridRes,
      sensitivity,
      ledger,
      ledgerRetractPasses: count,
      // ÇAPA: defter satırı her turda son ölçüyle taşınırsa komşu yapıları
      // yutuyor ve tur sayısı arttıkça GÖRÜNÜR YAPI DÜŞÜYOR (ölçüm: aşağıdaki
      // sabit doc'u). Eşleştirme ilk ölçü kutusuna sabitlenir; ölçü tazelenir.
      matchAnchor: true,
    });
  }
  return last;
}

/**
 * İLERLEMELİ analiz — canlı oturumun veri büyürken yaptığı koşunun aynısı.
 *
 * Aynı noktalar, aynı `frame`/`gridRes`, aynı hassasiyet; yalnız veri
 * dilimlenir ve tespit defteri TÜM turlar boyunca paylaşılır (üretim defteri:
 * `updateDetectionLedger` — ikinci bir eşleştirme kuralı yazılmadı). Erken
 * dilimde yakalanan yapı, sonraki dilimde tohumların birleşmesiyle yeniden
 * oluşmasa da defterde KALIR; geri çekme penceresi tur sayısına eşit verilir.
 *
 * `autoPasses: true` (kayıt analizi) tur sayısını VERİDEN seçer
 * (`recordingPassCount`); sabit verilirse davranış aynen eskisidir.
 *
 * Derinlik ve bulut SON (tam veri) turundan gelir — harita/derinlik iddiası
 * değişmez; yalnız tespit kümesi birleşik hâldir.
 *
 * @param {{points?:Array, frame?:object|null, gridRes?:number, sensitivity?:number,
 *   passes?:number, autoPasses?:boolean}} [input]
 * @returns {ReturnType<typeof radarDepthFromPoints>} son (tam) turun çıktısı
 */
export function radarDepthFromPointsProgressive({
  points = [],
  frame = null,
  gridRes = 0,
  sensitivity,
  passes = RECORDING_ANALYSIS_PASSES,
  autoPasses = false,
  // Kayıt süresi (s): canlı benzetiminin hedefi bununla ölçülür.
  liveSeconds = null,
} = {}) {
  const list = Array.isArray(points) ? points : [];
  if (list.length === 0) return radarDepthFromPoints({ points: list, frame, gridRes, sensitivity });
  if (autoPasses === true) {
    const chosen = recordingPassCount({ points: list, frame, gridRes, sensitivity, seconds: liveSeconds });
    // Boş olmayan liste + en az bir aday → seçilen koşu HER ZAMAN vardır.
    return {
      ...chosen.replay,
      analysis: {
        ...chosen.replay.analysis,
        passes: chosen.passes,
        passesMeasured: chosen.measured,
        // HEDEF/ÖLÇÜM şeffaf: panel ve sonda aynı sayıları okur.
        passTarget: chosen.target,
      },
    };
  }
  const passCount = Math.max(2, Math.floor(Number(passes) || RECORDING_ANALYSIS_PASSES));
  const last = runProgressivePasses({ points: list, frame, gridRes, sensitivity, passCount });
  return { ...last, analysis: { ...last.analysis, passes: passCount, passesMeasured: false } };
}

/**
 * Kayıt dosyasından radar derinlik verisi.
 *
 * @param {{readRecording:Function, path:string, savedRoles?:object,
 *   savedProfiles?:object}} input — `readRecording` üretim okuyucusudur (Rust
 *   `load_session_recording`); test kendi okuyucusunu verir. `savedRoles`/
 *   `savedProfiles` ortamın kayıtlı eşlemeleridir (çözüm `loadLiveRecording`
 *   ile AYNI `recordingDeviceMapping` kararından geçer).
 * @returns {Promise<{ok:boolean, reason?:string, fileName:string, points:number,
 *   depthGridCount:number, cloudCount:number, built?:object, analysis?:object,
 *   recording?:object, cloud?:object, depthCells?:Array}>}
 */
export async function radarDepthFromRecording({
  readRecording,
  path,
  savedRoles = {},
  savedProfiles = {},
  // KAYIT ANALİZİ sekmesi aynı hattı kullanır: dosya zaten okunmuşsa okuyucu
  // gerekmez; hassasiyet verilmezse `analyzeLiveCells` varsayılanı geçerlidir.
  file: suppliedFile = null,
  sensitivity,
  // KAYIT ANALİZİ: ilerlemeli koşu (canlı oturumun veri büyürken yaptığı
  // analizlerin birleşiği). Varsayılan KAPALI — radar derinlik bulutu ve
  // diğer çağıranlar tek geçişli davranışını korur.
  progressive = false,
} = {}) {
  const target = String(path || "").trim();
  const empty = (reason, extra = {}) => ({
    ok: false,
    reason,
    fileName: extra.fileName || target,
    points: 0,
    depthGridCount: 0,
    cloudCount: 0,
    ...extra,
  });
  if (!target && !suppliedFile?.base64) return empty("kayıt yolu boş");
  if (typeof readRecording !== "function" && !suppliedFile?.base64) return empty("kayıt okuyucu yok");

  let file = suppliedFile;
  if (!file) {
    try {
      file = await readRecording(target);
    } catch (err) {
      return empty(err instanceof Error ? err.message : String(err));
    }
  }
  if (!file?.base64) return empty("kayıt okunamadı (boş dosya)");

  const fileName = file.fileName || target;
  // Çözüm `loadLiveRecording` ile AYNI kapıdan geçer: ilk çözüm sütun adlarını
  // öğrenmek için eşlemesiz koşar, sonra `recordingDeviceMapping` (kayıt
  // künyesi → cihaz profili → kayıtlı roller → hazır 12 kanal profili) seçer.
  const positionCues = {
    anchors: file.anchors || null,
    measurements: file.measurements || null,
    frame: file.frame || null,
  };
  const probe = pointsFromRecordingBase64(file.base64, positionCues);
  const mapping = recordingDeviceMapping({
    transport: file.transport || "",
    port: file.port || "",
    columns: probe.columns,
    savedRoles,
    savedProfiles,
    recordedRoles: file.fieldRoles || null,
    recordedUnit: file.unit || "",
    recordedKey: file.mappingKey || "",
  });
  const mapped = Object.keys(mapping.roles || {}).length > 0;
  const decoded = mapped
    ? pointsFromRecordingBase64(file.base64, {
      ...positionCues,
      fieldRoles: mapping.roles,
      unit: mapping.unit,
    })
    : probe;
  const points = Array.isArray(decoded?.points) ? decoded.points : [];
  // KONUM YOKSA RADAR YOK DEĞİLDİR: gerçek kayıtların tamamı konum kapısından
  // reddediliyor. Tarama sırası ızgarası (`decoded.radarPoints`) derinlik
  // motoruna girer; `points` alanı BOŞ kalır (konum iddiası doğmaz).
  const radarPoints = Array.isArray(decoded?.radarPoints) ? decoded.radarPoints : [];
  if (points.length === 0 && radarPoints.length === 0) {
    return empty(decoded?.positionNote || "kayıtta konum noktası yok", { fileName });
  }

  const recording = createRecording({
    file,
    path: target,
    points,
    radarPoints,
    magneticTrack: decoded.magneticTrack || null,
    series: decoded.series || null,
    shot: decoded.shot || null,
    roles: { ...mapping, applied: !!decoded.rolesApplied, columnCount: decoded.columns.length },
  });
  const geometry = recording.points.length > 0 ? recording.points : recording.radarPoints;
  const replayOptions = {
    points: geometry,
    frame: recording.plan?.frame ?? file.frame ?? null,
    gridRes: recording.plan?.gridRes ?? 0,
    ...(Number.isFinite(Number(sensitivity)) ? { sensitivity: Number(sensitivity) } : {}),
  };
  // ÇEKİM SÜRESİ: canlı benzetiminin hedefi bundan çıkar (künye; yoksa
  // dosya adı — `recordingTimes` tek kaynak, ikinci ayrıştırıcı yok).
  const times = recordingTimes({
    startedAt: file.startedAt ?? null,
    stoppedAt: file.stoppedAt ?? null,
    fileName,
  });
  const liveSeconds = times.startMs !== null && times.stopMs !== null
    ? (times.stopMs - times.startMs) / 1000
    : null;
  const replay = progressive === true
    // KAYIT ANALİZİ: tur sayısı VERİDEN tespit edilir (hedef = canlı vekili ile
    // canlı benzetiminin büyüğü) — sabit 8 yalnız tavan/yedek.
    ? radarDepthFromPointsProgressive({ ...replayOptions, autoPasses: true, liveSeconds })
    : radarDepthFromPoints(replayOptions);
  const depthGridCount = replay.analysis?.depth?.depthGrid?.length ?? 0;
  // FARK KENARI BOŞLUKLARI (`diffVoid`): tespit listesine KARIŞMAZ (satır
  // tablosu tespit sırasını okur) — ayrı alan, tespitlerle AYNI merkezli
  // çerçevede: x = nokta x − taban x − W/2, z = nokta y − taban y − L/2.
  const diffVoids = recordingDiffVoids(decoded?.diffVoid, replay.built);
  const diffRidges = recordingDiffVoids(decoded?.diffVoid, replay.built, "ridges");
  recording.diffVoid = decoded?.diffVoid ?? null;
  return {
    ok: true,
    reason: "",
    fileName,
    points: recording.points.length,
    radarPoints: recording.radarPoints.length,
    positionPoints: recording.points.length,
    depthGridCount,
    cloudCount: replay.cloud.count,
    built: replay.built,
    analysis: { ...replay.analysis, diffVoids, diffRidges },
    diffVoid: decoded?.diffVoid ?? null,
    recording,
    cloud: replay.cloud,
    depthCells: replay.depthCells,
  };
}

/**
 * Fark kenarı boşluklarını analizin merkezli çerçevesine çevir (tespitlerle
 * aynı x/z). Yalnız iddia edilen (≥ 2 hat) boşluklar; aday dışarıda.
 *
 * @param {{voids?:Array}|null} result — `diffVoid.diffVoids` (radarPoints uzayı)
 * @param {"voids"|"ridges"} [list] — boşluklar ya da artı yapılar (`analysis.diffRidges`)
 * @param {{frame?:{widthM:number,lengthM:number}, stats?:{origin?:{x:number,y:number}}}|null} built
 */
export function recordingDiffVoids(result, built, list = "voids") {
  const origin = built?.stats?.origin;
  const W = Number(built?.frame?.widthM);
  const L = Number(built?.frame?.lengthM);
  if (!Array.isArray(result?.[list]) || !origin || !(W > 0) || !(L > 0)) return [];
  return result[list]
    .filter((v) => v.claimed)
    .map((v) => ({
      // artı yapı (örgü/duvar izi) tespit türü "wall": boşluk türleriyle karışmaz
      type: list === "ridges" ? "wall" : "void",
      source: "diffVoid",
      x: v.x - origin.x - W / 2,
      z: v.y - origin.y - L / 2,
      widthM: v.widthM,
      lengthM: v.lengthM,
      legs: v.legs,
      depthKnown: false,
    }));
}
