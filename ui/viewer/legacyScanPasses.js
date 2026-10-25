/**
 * legacyScanPasses.js — CSV/DAT nokta sırasından SERPANTİN tarama geçişlerini
 * çıkaran saf, testli karar.
 *
 * Neden: LEGACY3DMAG'da adım listesi `segment_ranges`ten (yoksa matris/adım
 * aralığından) kurulur (src-tauri/src/legacy_mag_json/analyze.rs). Ölçüm
 * dosyasında geçiş sınırları yok; operatör matrisi elle girmek zorundaydı.
 *
 * Kural TEK: geçiş sınırı bir YÖN DÖNÜŞÜDÜR (hat sonu). Kural eksene bağlı
 * DEĞİLDİR — yön, yürüyüş boyunca takip edilir (`u`), bu yüzden 45° çapraz
 * hatlar ve yay biçiminde kıvrılan hatlar da aynı kuralla bölünür. Eksen
 * varsayımı (eski `PASS_AXIS_DOMINANCE`) çapraz taramada "baskın eksen yok"
 * diyerek geçiş üretmiyordu; kavisli taramada ise hat içindeki kıvrım yön
 * değişimi sanılabiliyordu.
 *
 * Uydurma bölme yok: her geçiş KENDİ yönünde ilerlemek zorundadır (kord/yol
 * verimi). Dağınık sıçramada geçişler kıvrımlı çıkar, verim eşiğin altına
 * düşer ve segment ÜRETİLMEZ; sebep ÖLÇÜLEN sayıyla söylenir (`diagnostics`) —
 * önizleme bu satırları gösterir, motor tek geçişe/matrise düşer.
 *
 * Kural, çizim/tespit üretmez; yalnız aralık listesi verir. Eşikler burada
 * adlandırılmıştır; panele kopyalanmaz.
 */

/** Geçiş çıkarımı için gereken en az nokta (kısa dosyada yön kestirilemez). */
export const PASS_MIN_POINTS = 12;

/** Bir geçişin en az nokta sayısı — daha kısa parça gürültüdür, bölünmez. */
export const PASS_MIN_POINTS_PER_PASS = 3;

/**
 * Geçiş aralığının (segment_ranges) en az nokta sayısı — motor/adım sözleşmesi.
 * Otomatik çıkarımın 3 noktalık kapısından AYRIDIR: elle düzeltmede operatör
 * kısa bir hattı bilerek ayırabilir, ama bir adım için en az 2 nokta gerekir.
 * Tek kaynak: `legacyPassEdit` bu sabiti okur.
 */
export const PASS_MIN_SEGMENT_POINTS = 2;

/**
 * "Hareket" sayılan adım eşiği: tipik hat adımının bu oranından küçük
 * adımlar/projeksiyonlar (tekrar örnek, jitter, yanal kayma) yön hesabına
 * girmez. Yanal adım (hat sonundan yeni hatta kayma) bu yüzden dönüş sayılmaz.
 */
export const PASS_STEP_GATE = 0.35;

/**
 * Yön takibi: her ileri adımda `u` bu oranla adım yönüne kayar. Kavisli
 * taramada hat boyunca teğet döner; küçük katsayı sayesinde `u` kıvrımı
 * izler ama tek sıçramayla savrulmaz.
 */
export const PASS_DIRECTION_SMOOTHING = 0.3;

/**
 * Bir adımın yön takibine girmesi için tipik adıma oranı: bundan uzun adım
 * SIÇRAMADIR (hat sonundan geri dönüş), yönü yeni geçişi başlatır ama `u`yu
 * kendine çekmez.
 */
export const PASS_JUMP_RATIO = 2;

/** Başlangıç yönü için okunan en fazla adım (aynı yönde giden koşu). */
export const PASS_SEED_STEPS = 5;

/** Başlangıç koşusunda adımın yön uyumu (cos 60°) — uymayan adım koşuyu bitirir. */
export const PASS_SEED_ALIGNMENT = 0.5;

/**
 * Geçiş doğruluk kapısı: kord / yol uzunluğu. Bir hat bir YOLCULUKTUR; dağınık
 * sıçramada "geçiş" kıvrımlı çıkar ve bu oran düşer. 0.5 → tipik 120° yay
 * (0.48) alt sınırda; yarım daireden geniş tek yay güvenilmez sayılır.
 */
export const PASS_MIN_EFFICIENCY = 0.5;

/** Yol/kord oranı bunun üstündeyse geçiş EĞRİSEL sayılır (düz hat 1.0). */
export const PASS_CURVED_RATIO = 1.05;

/** Kordun küçük eksen payı bunun üstündeyse tarama ÇAPRAZ sayılır. */
export const PASS_DIAGONAL_SHARE = 0.35;

/** Matris girdisinin sınırları — panel/motor sözleşmesiyle aynı (500 × 500, 10 000 hücre). */
export const MATRIX_MAX_ROWS = 500;
export const MATRIX_MAX_COLS = 500;
export const MATRIX_MAX_CELLS = 10000;

function median(values = []) {
  const nums = values.map(Number).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!nums.length) return 0;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

function percent(ratio) {
  return Math.round(Number(ratio) * 100);
}

function fail(reason, diagnostics = []) {
  return {
    axis: null,
    shape: "",
    segments: [],
    counts: [],
    reliable: false,
    reason,
    note: "",
    manual: false,
    diagnostics,
  };
}

function matrixFail(reason) {
  return {
    rows: 0,
    cols: 0,
    cells: 0,
    filledCells: 0,
    emptyCells: 0,
    reliable: false,
    reason,
    note: "",
  };
}

function finitePoints(points) {
  return (Array.isArray(points) ? points : []).filter(
    (p) => Number.isFinite(Number(p?.x)) && Number.isFinite(Number(p?.y))
  );
}

function boundedInt(value, fallback) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Geçiş başına yol uzunluğu, kord ve verim (kord / yol). */
function measurePasses(pts, segments) {
  return segments.map(([from, to]) => {
    let path = 0;
    for (let i = from + 1; i < to; i += 1) {
      path += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }
    const first = pts[from];
    const last = pts[to - 1];
    const dx = last.x - first.x;
    const dy = last.y - first.y;
    const chord = Math.hypot(dx, dy);
    const ratio = path > 0 ? Math.min(1, chord / path) : 0;
    return { from, to, path, chord, dx, dy, ratio };
  });
}

/**
 * Geçiş biçimi: `duz` | `capraz` | `egrisel` (ölçülen kord/yol ve eksen payı).
 * @param {Array} measured — `measurePasses` çıktısı
 */
function describeShape(measured = []) {
  const valid = measured.filter((entry) => entry.chord > 0 && entry.path > 0);
  if (!valid.length) return { shape: "", axis: null };
  const bend = median(valid.map((entry) => entry.path / entry.chord));
  const smallShare = median(valid.map((entry) => {
    const low = Math.min(Math.abs(entry.dx), Math.abs(entry.dy));
    return low / entry.chord;
  }));
  const first = valid[0];
  const axis = Math.abs(first.dx) >= Math.abs(first.dy) ? "x" : "y";
  if (bend > PASS_CURVED_RATIO) return { shape: "egrisel", axis };
  if (smallShare > PASS_DIAGONAL_SHARE) return { shape: "capraz", axis };
  return { shape: "duz", axis };
}

/**
 * Geçiş biçiminin okunur adı — panel/önizleme bu metni kopyalamaz.
 * @param {{shape?:string, axis?:string|null}} passes
 * @returns {string} "y ekseni" | "çapraz tarama" | "eğrisel tarama" | ""
 */
export function passShapeText(passes) {
  const shape = String(passes?.shape || "");
  if (shape === "capraz") return "çapraz tarama";
  if (shape === "egrisel") return "eğrisel tarama";
  const axis = passes?.axis === "x" || passes?.axis === "y" ? passes.axis : "";
  return axis ? `${axis} ekseni` : "";
}

/**
 * ELLE düzeltilmiş aralıklardan geçiş nesnesi kurar (önizleme + matris + motor
 * aynı biçimi okur). Biçim/eksen ÖLÇÜLÜR (`describeShape`), uydurulmaz; aralık
 * nokta sayısına kırpılır ve `PASS_MIN_SEGMENT_POINTS`ten kısa parça atılır.
 *
 * @param {Array<{x:number,y:number}>} points
 * @param {number[][]} segments
 * @param {{manual?:boolean}} [options]
 * @returns {ReturnType<typeof fail>}
 */
export function passesFromSegments(points = [], segments = [], options = {}) {
  const pts = finitePoints(points);
  const total = pts.length;
  const clean = [];
  for (const range of Array.isArray(segments) ? segments : []) {
    if (!Array.isArray(range) || range.length < 2) continue;
    const from = Math.max(0, Math.trunc(Number(range[0])));
    const to = Math.min(total, Math.trunc(Number(range[1])));
    if (!Number.isFinite(from) || !Number.isFinite(to)) continue;
    if (to - from < PASS_MIN_SEGMENT_POINTS) continue;
    clean.push([from, to]);
  }
  if (total < PASS_MIN_SEGMENT_POINTS || !clean.length) {
    return fail("geçiş aralığı geçersiz — nokta/aralık yok", [
      `${total} nokta · ${clean.length} geçerli aralık`,
    ]);
  }
  const measured = measurePasses(pts, clean);
  const { shape, axis } = describeShape(measured);
  const counts = clean.map(([from, to]) => to - from);
  const manual = Boolean(options.manual);
  return {
    axis,
    shape,
    segments: clean,
    counts,
    reliable: true,
    reason: "",
    manual,
    note: `${clean.length} geçiş${manual ? " (elle düzeltildi)" : ""}`
      + ` (${passShapeText({ shape, axis }) || "biçim okunamadı"}) · ${counts.join("/")} nokta`,
    diagnostics: [],
  };
}

/**
 * Nokta sırasından geçiş aralıkları.
 *
 * @param {Array<{x:number,y:number}>} points — dosya sırasında, aynı birimde
 * @param {Object} [options]
 * @param {number} [options.minPoints=PASS_MIN_POINTS]
 * @returns {{axis:"x"|"y"|null, shape:"duz"|"capraz"|"egrisel"|"",
 *            segments:number[][], counts:number[], reliable:boolean,
 *            reason:string, note:string, diagnostics:string[]}}
 *   `segments` = [[start, endExclusive], …] — motorun `segment_ranges` biçimi.
 *   `diagnostics` yalnız güvenilmez sonuçta doludur: ölçülen sayılarla neden.
 */
export function detectScanPasses(points = [], options = {}) {
  const minPoints = Math.max(4, Number(options.minPoints) || PASS_MIN_POINTS);
  const pts = finitePoints(points);
  if (pts.length < minPoints) {
    return fail(`geçiş çıkarımı için en az ${minPoints} nokta gerekli`, [
      `ölçülen nokta: ${pts.length} (eşik ${minPoints})`,
      "nokta sırasından yön kestirilemedi",
    ]);
  }

  const steps = [];
  let pathLength = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const dx = Number(pts[i].x) - Number(pts[i - 1].x);
    const dy = Number(pts[i].y) - Number(pts[i - 1].y);
    const len = Math.hypot(dx, dy);
    steps.push({ dx, dy, len });
    pathLength += len;
  }

  const lengths = steps.map((step) => step.len).filter((len) => len > 1e-9);
  const medLen = median(lengths);
  if (!(medLen > 0)) {
    return fail("noktalar arasında hareket yok", [`${pts.length} nokta aynı konumda`]);
  }
  const gate = medLen * PASS_STEP_GATE;
  const jumpLen = medLen * PASS_JUMP_RATIO;
  const span = Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].y - pts[0].y);
  const totalBend = span > 0 ? pathLength / span : Infinity;

  // Başlangıç yönü: ilk hareketli adımların, aynı yönde giden KESİNTİSİZ
  // koşusu. Eksen seçimi YOK (45° çaprazda da, kaviste de yön çıkar); sabit
  // sayıda adım ortalanmaz, yoksa kısa bir hattın sonundaki yanal adım
  // referansı yana çevirir (3 noktalı kısa hatlarda ölçüldü).
  let seedX = 0;
  let seedY = 0;
  let seeded = 0;
  let seedUx = 0;
  let seedUy = 0;
  for (const step of steps) {
    if (step.len < gate) continue;
    if (seeded >= PASS_SEED_STEPS) break;
    const nx = step.dx / step.len;
    const ny = step.dy / step.len;
    if (seeded > 0 && seedUx * nx + seedUy * ny < PASS_SEED_ALIGNMENT) break;
    seedX += nx;
    seedY += ny;
    seeded += 1;
    const norm = Math.hypot(seedX, seedY);
    if (norm > 1e-9) {
      seedUx = seedX / norm;
      seedUy = seedY / norm;
    }
  }
  const seedNorm = Math.hypot(seedX, seedY);
  if (seeded < 1 || seedNorm <= 1e-9) {
    return fail("tarama yönü kestirilemedi — ilk adımlar dağınık", [
      `${seeded} adım okundu · yön uyumu %${percent(seeded ? seedNorm / seeded : 0)}`,
      "nokta sırası tarama yürüyüşü gibi ilerlemiyor",
    ]);
  }
  let ux = seedX / seedNorm;
  let uy = seedY / seedNorm;

  // Yön dönüşleri: yürüyüş yönü `u` boyunca TAKİP edilir; her dönüş yeni bir
  // geçiş başlatır. Yanal adım (|izdüşüm| < eşik) dönüş değildir.
  const candidates = [];
  let lastSign = 0;
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    if (step.len < gate) continue;
    const s = step.dx * ux + step.dy * uy;
    const magnitude = Math.abs(s);
    if (magnitude < gate) continue;
    const sign = s > 0 ? 1 : -1;
    if (lastSign && sign !== lastSign) {
      // Sınır yeni hattın İLK noktasıdır: hemen önceki yanal adımlar (hat
      // sonundan yeni hatta kayma) yeni geçişe aittir.
      let at = i + 1;
      while (at - 2 >= 0) {
        const prev = steps[at - 2];
        if (prev.len < gate) break;
        if (Math.abs(prev.dx * ux + prev.dy * uy) >= gate) break;
        at -= 1;
      }
      candidates.push(at);
      // Yeni geçiş kendi yönünde yürür (kavisli taramada geçiş başına yön
      // farklı olabilir): referans ters çevrilir ve sonraki adımlarla incelir.
      ux = -ux;
      uy = -uy;
      lastSign = -sign;
      continue;
    }
    if (sign > 0 && step.len < jumpLen) {
      const nx = ux * (1 - PASS_DIRECTION_SMOOTHING) + (step.dx / step.len) * PASS_DIRECTION_SMOOTHING;
      const ny = uy * (1 - PASS_DIRECTION_SMOOTHING) + (step.dy / step.len) * PASS_DIRECTION_SMOOTHING;
      const norm = Math.hypot(nx, ny);
      if (norm > 1e-9) {
        ux = nx / norm;
        uy = ny / norm;
      }
    }
    lastSign = sign;
  }

  if (!candidates.length) {
    const curved = totalBend > PASS_CURVED_RATIO;
    return fail(
      curved
        ? `tek hat — dönüş yok (eğrisel tek tarama, yol/kord ${totalBend.toFixed(2)})`
        : "tek hat — bölme gerekmiyor",
      [
        `${pts.length} nokta · yol/kord ${Number.isFinite(totalBend) ? totalBend.toFixed(2) : "-"}`,
        "geçiş sınırı (yön dönüşü) bulunamadı",
      ]
    );
  }

  // Kısa parçaları birleştir: iki yanlış jitter dönüşü geçiş üretmesin.
  const breaks = [];
  let start = 0;
  for (const at of candidates) {
    if (at <= start) continue;
    if (at - start < PASS_MIN_POINTS_PER_PASS) continue;
    if (pts.length - at < PASS_MIN_POINTS_PER_PASS) continue;
    breaks.push(at);
    start = at;
  }

  const bounds = [0, ...breaks, pts.length];
  const segments = [];
  const counts = [];
  for (let i = 0; i < bounds.length - 1; i += 1) {
    const from = bounds[i];
    const to = bounds[i + 1];
    if (to > from) {
      segments.push([from, to]);
      counts.push(to - from);
    }
  }

  const measured = measurePasses(pts, segments);

  if (segments.length < 2) {
    return fail("tek hat — bölme gerekmiyor", [
      `${pts.length} nokta · ${candidates.length} dönüş adayı · kullanılabilir sınır yok`,
      "geçiş başına en az 3 nokta gerekli",
    ]);
  }
  // Aşırı parçalanma gerçek tarama değil, düzensiz sıçramadır.
  const maxPasses = Math.max(2, Math.floor(pts.length / PASS_MIN_POINTS_PER_PASS));
  if (segments.length > maxPasses) {
    return fail("çok parçalı sıçrama — geçiş sınırları güvenilir değil", [
      `${segments.length} geçiş (üst sınır ${maxPasses}) · ${pts.length} nokta`,
      "dönüşler hat sonu değil, nokta sırasındaki sıçramalar",
    ]);
  }

  // Güvenilirlik kapısı: her geçiş kendi yönünde ilerlemeli. Dağınık veride
  // "geçiş" kıvrımlı çıkar (kord/yol düşer) — o zaman bölme UYDURULMAZ.
  let worst = -1;
  for (let i = 0; i < measured.length; i += 1) {
    if (worst < 0 || measured[i].ratio < measured[worst].ratio) worst = i;
  }
  const worstRatio = measured[worst]?.ratio ?? 0;
  if (worstRatio < PASS_MIN_EFFICIENCY) {
    return fail(
      `geçiş ${worst + 1} kendi yönünde ilerlemiyor (verim %${percent(worstRatio)})`,
      [
        `${segments.length} geçiş · ${counts.join("/")} nokta`,
        `${worst + 1}. geçiş verimi %${percent(worstRatio)} < eşik %${percent(PASS_MIN_EFFICIENCY)}`,
        "geçişler hat değil dağınık sıçrama — bölme yapılmadı",
      ]
    );
  }

  const built = passesFromSegments(pts, segments);
  return {
    ...built,
    note: `${segments.length} geçiş otomatik (${passShapeText(built)}) · ${counts.join("/")} nokta`,
  };
}

/**
 * Geçişlerden tarama matrisini (satır × sütun) türetir.
 *
 * Eksen sözleşmesi `legacyGridTemplate` ile aynıdır: bir GEÇİŞ bir SÜTUN,
 * geçiş içindeki ADIM bir SATIRdır (6×3 = 3 hat × 6 adım). Bu yüzden sütun =
 * geçiş sayısı, satır = EN UZUN geçişin adım sayısıdır.
 *
 * Dikdörtgen olmayan tarama (ör. 10/10/9) da matris kurar: kısa geçişin eksik
 * hücresi BOŞ bırakılır (`emptyCells`), numara uydurulmaz. Satır/sütun en uzun
 * geçişe göre kurulur çünkü hücre geometrisi ızgaranın kendisidir; tam sayı
 * matris olmadan 2D hücre numaralandırması hiç kurulamıyordu. Boş hücre bir
 * ölçüm değildir: `legacyGridTemplate` onu `hole` işaretler, 2D harita numara
 * yazmaz, motor `segment_steps` ile geçiş başına GERÇEK adım sayısını okur.
 *
 * @param {{segments?:number[][], counts?:number[], reliable?:boolean,
 *          reason?:string}} passes — `detectScanPasses` çıktısı
 * @param {{maxRows?:number, maxCols?:number, maxCells?:number}} [options]
 * @returns {{rows:number, cols:number, cells:number, filledCells:number,
 *            emptyCells:number, reliable:boolean, reason:string, note:string}}
 */
export function deriveScanMatrix(passes, options = {}) {
  const maxRows = boundedInt(options.maxRows, MATRIX_MAX_ROWS);
  const maxCols = boundedInt(options.maxCols, MATRIX_MAX_COLS);
  const maxCells = boundedInt(options.maxCells, MATRIX_MAX_CELLS);
  if (!passes?.reliable) {
    return matrixFail(`geçiş çıkarılamadı (${String(passes?.reason || "sebep okunamadı")})`);
  }
  const segments = [];
  for (const range of Array.isArray(passes.segments) ? passes.segments : []) {
    if (!Array.isArray(range) || range.length < 2) continue;
    const from = Math.trunc(Number(range[0]));
    const to = Math.trunc(Number(range[1]));
    if (!Number.isFinite(from) || !Number.isFinite(to) || to - from <= 0) continue;
    segments.push([from, to]);
  }
  if (segments.length < 2) return matrixFail("tek geçiş — matris türetilemedi");

  const counts = segments.map(([from, to]) => to - from);
  if (counts.some((count) => count < 2)) {
    return matrixFail(`geçiş çok kısa (${counts.join("/")} nokta)`);
  }
  const rows = Math.max(...counts);
  const cols = segments.length;
  if (rows > maxRows || cols > maxCols) {
    return matrixFail(`matris ${rows}×${cols} sınırı (${maxRows}×${maxCols}) aşıyor`);
  }
  const cells = rows * cols;
  if (cells > maxCells) {
    return matrixFail(`matris ${rows}×${cols} = ${cells} hücre sınırı (${maxCells}) aşıyor`);
  }
  const filledCells = counts.reduce((sum, count) => sum + count, 0);
  // Eksik hücre SAYILIR, doldurulmaz: fark yalnız kısa geçişlerin ölçülmemiş
  // uçlarıdır (numaralandırmada o hücreler boş kalır).
  const emptyCells = Math.max(0, cells - filledCells);
  return {
    rows,
    cols,
    cells,
    filledCells,
    emptyCells,
    reliable: true,
    reason: "",
    note: `${rows}×${cols} matris otomatik (${cells} hücre`
      + `${emptyCells > 0 ? ` · ${filledCells} dolu, ${emptyCells} boş` : ""})`,
  };
}
