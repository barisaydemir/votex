/**
 * magCalibration.js — MANYETİK KALİBRASYON: sapma (hard-iron) + eksen ölçeği
 * (soft-iron) kestirimi ve KANIT KAPISI (saf + testli).
 *
 * Neden gerekli: cihaz fabrika kalibrasyonu taşımıyor; aynı alan farklı
 * oturumlarda farklı sapmayla okunuyor (ölçüldü: #7–#9 |B| CV %2–8, sapma
 * eksenden eksene onlarca sayaç). Kalibrasyon, operatörün cihazı çevirdiği bir
 * taramanın ÖLÇÜMÜNDEN sapmayı/ölçeği çıkarır; düzeltmeden sonra |B| sabitlenir
 * ve yön (baş) anlam kazanır.
 *
 * HANGİ ÜÇLÜ: **pusula/yön üçlüsü** (`#7–#9` — ölçüldü: |B| CV %0,5–8,
 * |ort|/SD 1,1–37, çevirince dönüyor). `#4–#6` anomali kanalıdır (|B| CV
 * %57–161, DC oranı 0,03–0,14) ve KALİBRE EDİLMEZ: sabit büyüklüklü bir alan
 * taşımadığı için sapma/ölçek kestirimi ona anlam katmaz (o kanalda kapı
 * reddeder ve sayıları yazar). İkisini karıştırma.
 *
 * DÜRÜSTLÜK KAPILARI (hepsi ölçülen sayıyla konuşur — uydurma kalibrasyon yok):
 *  1. `samples` — en az `CAL_MIN_SAMPLES` örnek.
 *  2. `rotation` — cihaz GERÇEKTEN çevrilmiş olmalı: taramanın KENDİ düzleminde
 *     (en büyük iki özvektör) en az `CAL_MIN_SWEEP_COVERAGE_DEG` açı kapsanmalı
 *     ve en büyük boşluk `CAL_MAX_SWEEP_GAP_DEG`i aşmamalı. DÜZLEM ÖLÇÜLDÜ:
 *     yerçekimi düzleminde ölçmek YANLIŞ (cihaz eğik tutulunca izdüşüm çöker;
 *     gerçek kayıtlarda 60–180° çıkıyordu, oysa tarama düzleminde 270–360°).
 *  3. `residual` — düzeltmeden SONRA |B| değişimi `CAL_MAX_RESIDUAL_CV`i
 *     aşmamalı. Fit kötü koşulluysa düzeltme |B|'yi düzleştiremez; bu kapı onu
 *     ölçer (ayrı bir koşul sayısı kapısı uydurulmaz).
 *  4. `gain` — düzeltme ölçülen değişimi en az `CAL_MIN_CV_GAIN` kadar
 *     azaltmalı. Sapma yoksa (veri zaten düz) kimlik dönüşümü daha iyidir:
 *     ÖLÇÜLDÜ (gerçek kayıt): kazanç +68 … −536% arasında değişiyor.
 *
 * SOFT-IRON: eksen başına RMS yarıçapı ortalama yarıçapa çekmek YALNIZ 3B
 * taramada anlamlıdır. Düzlemsel taramada eksen ölçeği ölçülmüş sayılmaz —
 * ölçek `1/1/1` kalır ve metin bunu söyler (`softIron:false`). Ölçüldü: gerçek
 * kayıtların düzlemdışı payı (λ₃/λ₁) 0,012–0,150.
 *
 * Çıktı sözleşmesi: `ok:false` ise `offset`/`scale` YOKTUR (yarım kalibrasyon
 * uygulanmaz) ve `reason` ölçülen sayıları taşır. `ok:true` ise çağıran
 * `applyMagCalibration` ile düzeltir — matematik burada TEK yerde.
 */

/** Kanıt için asgari örnek (tek tur tarama tipik 40+ örnek verir). */
export const CAL_MIN_SAMPLES = 40;

/** Taramanın kendi düzleminde asgari kapsanan açı (derece). */
export const CAL_MIN_SWEEP_COVERAGE_DEG = 240;

/** Kapsanan açıda en büyük boşluk (derece): bir çeyreği atlamak olmaz. */
export const CAL_MAX_SWEEP_GAP_DEG = 90;

/**
 * Düzlemdışı pay (λ₃/λ₁): bunun altında tarama düzlemsel sayılır ve eksen
 * ölçeği (soft-iron) ÖLÇÜLMEZ. ÖLÇÜLDÜ: gerçek kayıtların payı 0,012–0,150 —
 * 0,05 eşiğiyle ölçek 4 kayıtta uygulanıyordu ve |B| CV'sini KÖTÜLEŞTİRİYORDU
 * (%6,9 → %14,3): bant taramada eksen RMS'i küre yarıçapı değildir. Ölçek
 * yalnız gerçek 3B taramada (birden çok eksende tam tur) uygulanır.
 */
export const CAL_MIN_3D_SPREAD = 0.3;

/** Düzeltmeden sonra |B| değişimi (CV) bu sınırı aşmamalı. */
export const CAL_MAX_RESIDUAL_CV = 0.12;

/** Düzeltme, ölçülen CV'yi en az bu oranda azaltmalı. */
export const CAL_MIN_CV_GAIN = 0.3;

/** `Number(null) = 0` tuzağı kapalı: yokluk ölçüm sayılmaz. */
function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function vec3(value) {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const out = value.map(num);
  return out.every((v) => v !== null) ? out : null;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

function meanOf(list) {
  return list.length ? list.reduce((s, v) => s + v, 0) / list.length : null;
}

function sdOf(list) {
  const m = meanOf(list);
  if (m === null) return null;
  const v = list.reduce((s, x) => s + (x - m) ** 2, 0) / list.length;
  return Math.sqrt(Math.max(0, v));
}

/**
 * Gauss eliminasyonu (kısmi pivot). Tekil matriste `null` — uydurma çözüm yok.
 * @param {number[][]} A
 * @param {number[]} b
 * @returns {number[]|null}
 */
function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i += 1) {
    let pivot = i;
    for (let r = i + 1; r < n; r += 1) {
      if (Math.abs(M[r][i]) > Math.abs(M[pivot][i])) pivot = r;
    }
    if (Math.abs(M[pivot][i]) < 1e-12) return null;
    [M[i], M[pivot]] = [M[pivot], M[i]];
    for (let r = i + 1; r < n; r += 1) {
      const f = M[r][i] / M[i][i];
      for (let c = i; c <= n; c += 1) M[r][c] -= f * M[i][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let acc = M[i][n];
    for (let c = i + 1; c < n; c += 1) acc -= M[i][c] * x[c];
    x[i] = acc / M[i][i];
  }
  return x.every((v) => Number.isFinite(v)) ? x : null;
}

/**
 * Küre fiti (Kasa, cebirsel en küçük kareler): `|p|² = 2c·p + d`.
 * Dönen merkez HARD-IRON sapmasıdır; yarıçap alanın ortalama büyüklüğüdür.
 *
 * @param {number[][]} points
 * @returns {{center:number[], radius:number}|null}
 */
export function sphereFit(points) {
  const list = Array.isArray(points) ? points.filter((p) => Array.isArray(p) && p.length === 3) : [];
  if (list.length < 4) return null;
  const A = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  const rhs = [0, 0, 0, 0];
  for (const [x, y, z] of list) {
    const row = [x, y, z, 1];
    const s = x * x + y * y + z * z;
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < 4; j += 1) A[i][j] += row[i] * row[j];
      rhs[i] += row[i] * s;
    }
  }
  const solved = solveLinear(A, rhs);
  if (!solved) return null;
  const center = [solved[0] / 2, solved[1] / 2, solved[2] / 2];
  const radiusSq = solved[3] + dot(center, center);
  if (!(radiusSq > 0)) return null;
  return { center, radius: Math.sqrt(radiusSq) };
}

/**
 * Simetrik 3×3 matrisin özayrışımı (Jacobi). Özvektörler büyükten küçüğe
 * sıralı döner — düzlem kapsaması ilk ikisinden, düzlemdışı pay üçüncüden
 * okunur.
 *
 * @param {number[][]} matrix
 * @returns {{values:number[], vectors:number[][]}|null}
 */
export function principalAxes(matrix) {
  const A = matrix.map((row) => row.slice());
  const V = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let sweep = 0; sweep < 30; sweep += 1) {
    let off = 0;
    for (let i = 0; i < 3; i += 1) for (let j = i + 1; j < 3; j += 1) off += A[i][j] ** 2;
    if (off < 1e-20) break;
    for (let p = 0; p < 2; p += 1) {
      for (let q = p + 1; q < 3; q += 1) {
        if (Math.abs(A[p][q]) < 1e-18) continue;
        const theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < 3; k += 1) {
          const akp = A[k][p];
          const akq = A[k][q];
          A[k][p] = c * akp - s * akq;
          A[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k += 1) {
          const apk = A[p][k];
          const aqk = A[q][k];
          A[p][k] = c * apk - s * aqk;
          A[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 3; k += 1) {
          const vkp = V[k][p];
          const vkq = V[k][q];
          V[k][p] = c * vkp - s * vkq;
          V[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const order = [0, 1, 2].sort((a, b) => A[b][b] - A[a][a]);
  const values = order.map((i) => A[i][i]);
  if (!values.every((v) => Number.isFinite(v))) return null;
  const vectors = order.map((i) => [V[0][i], V[1][i], V[2][i]]);
  return { values, vectors };
}

/**
 * Düzlemde daire fiti (Kasa): `x² + y² + Dx + Ey + F = 0`.
 * Yayın kendi merkezini verir — ortalama noktası yayda merkez DEĞİLDİR.
 *
 * @param {number[][]} points2
 * @returns {{cx:number, cy:number, radius:number}|null}
 */
function circleFit2d(points2) {
  const list = Array.isArray(points2) ? points2.filter((p) => Array.isArray(p) && p.length === 2) : [];
  if (list.length < 3) return null;
  let Sxx = 0;
  let Sxy = 0;
  let Syy = 0;
  let Sx = 0;
  let Sy = 0;
  let Sxz = 0;
  let Syz = 0;
  let Sz = 0;
  for (const [x, y] of list) {
    const z = x * x + y * y;
    Sxx += x * x;
    Sxy += x * y;
    Syy += y * y;
    Sx += x;
    Sy += y;
    Sxz += x * z;
    Syz += y * z;
    Sz += z;
  }
  const solved = solveLinear(
    [
      [Sxx, Sxy, Sx],
      [Sxy, Syy, Sy],
      [Sx, Sy, list.length],
    ],
    [-Sxz, -Syz, -Sz],
  );
  if (!solved) return null;
  const [D, E, F] = solved;
  const cx = -D / 2;
  const cy = -E / 2;
  const radiusSq = cx * cx + cy * cy - F;
  if (!(radiusSq > 0)) return null;
  return { cx, cy, radius: Math.sqrt(radiusSq) };
}

/**
 * Çevirme kanıtı — taramanın KENDİ düzleminde kapsanan açı ve en büyük boşluk.
 *
 * Üç adım ve her biri ölçümle zorunlu:
 *  1. Kovaryansın en büyük iki özvektörü DÜZLEMİ kurar (yerçekimi varsayılmaz —
 *     cihaz eğik tutulabilir; yerçekimi düzleminde ölçüm gerçek kayıtlarda
 *     60–180° veriyordu, doğrusu 270–360°).
 *  2. Açılar noktaların ORTALAMASINA göre değil, düzlemdeki **daire merkezine**
 *     göre ölçülür: bir yayda ortalama kirişe kayar ve 120°'lik yay 240° gibi
 *     görünür (test yakaladı).
 *  3. 12 sektör → kapsama ve en büyük boşluk; düzlemdışı pay λ₃/λ₁.
 *
 * @param {number[][]} centered — ortalaması çıkarılmış 3B noktalar
 * @returns {{coveredDeg:number, maxGapDeg:number, flatness:number,
 *   normal:number[]}|null}
 */
export function sweepCoverage(centered) {
  const pts = Array.isArray(centered) ? centered.filter((p) => Array.isArray(p) && p.length === 3) : [];
  if (pts.length < 4) return null;
  const C = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const p of pts) {
    for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) C[i][j] += (p[i] * p[j]) / pts.length;
  }
  const eigen = principalAxes(C);
  if (!eigen || !(eigen.values[0] > 0)) return null;
  const e1 = eigen.vectors[0];
  const e2 = eigen.vectors[1];
  const normal = eigen.vectors[2];
  const flat = pts.map((p) => [dot(p, e1), dot(p, e2)]);
  const circle = circleFit2d(flat);
  const cx = circle ? circle.cx : 0;
  const cy = circle ? circle.cy : 0;
  const BINS = 12;
  const seen = new Array(BINS).fill(false);
  for (const [x, y] of flat) {
    const dx = x - cx;
    const dy = y - cy;
    if (!(Math.hypot(dx, dy) > 1e-9)) continue;
    const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    seen[Math.min(BINS - 1, Math.floor(deg / (360 / BINS)))] = true;
  }
  const coveredDeg = Math.round((seen.filter(Boolean).length * 360) / BINS);
  // En büyük boşluk: iki tur tarayarak sarmayı da yakalar (son → ilk).
  let run = 0;
  let maxGap = 0;
  for (let i = 0; i < BINS * 2; i += 1) {
    if (seen[i % BINS]) {
      run = 0;
    } else {
      run += 1;
      maxGap = Math.max(maxGap, run);
    }
  }
  const flatness = eigen.values[0] > 0 ? eigen.values[2] / eigen.values[0] : 0;
  return {
    coveredDeg,
    maxGapDeg: Math.round((Math.min(maxGap, BINS) * 360) / BINS),
    flatness: Math.max(0, Math.min(1, flatness)),
    normal,
  };
}

const round3 = (n) => Math.round(n * 1000) / 1000;
/** Türkçe ondalık: 0.035 → "0,035". */
const numText = (n) => String(round3(n)).replace(".", ",");

/**
 * KALİBRASYON FİTİ — sapma + eksen ölçeği, kapılarla.
 *
 * @param {Array<{mag:number[]|null}>|null} samples
 *   `mag` = pusula/yön üçlüsü (ham sayaç).
 * @returns {{ok:boolean, reason:string|null, offset:number[]|null,
 *   scale:number[]|null, softIron:boolean, samples:number,
 *   coverage:{coveredDeg:number|null, maxGapDeg:number|null},
 *   flatness:number|null, residual:{cvBefore:number|null, cvAfter:number|null},
 *   radius:number|null,
 *   gates:{samples:boolean, rotation:boolean, residual:boolean, gain:boolean}}}
 */
export function fitMagCalibration(samples) {
  const list = Array.isArray(samples) ? samples : [];
  const mags = [];
  for (const s of list) {
    const m = vec3(s && s.mag);
    if (m) mags.push(m);
  }
  const base = {
    offset: null,
    scale: null,
    softIron: false,
    offsetBasis: null,
    samples: mags.length,
    coverage: { coveredDeg: null, maxGapDeg: null },
    flatness: null,
    residual: { cvBefore: null, cvAfter: null },
    radius: null,
    gates: { samples: false, rotation: false, residual: false, gain: false },
  };

  if (mags.length < CAL_MIN_SAMPLES) {
    return {
      ok: false,
      reason: `kalibrasyon için örnek yetmiyor (${mags.length} < ${CAL_MIN_SAMPLES}) — cihazı çevirerek yeniden tarayın`,
      ...base,
    };
  }

  const fit = sphereFit(mags);
  if (!fit) {
    return { ok: false, reason: "küre fiti kurulamadı (veri tekil) — kalibrasyon yazılmadı", ...base };
  }
  // Kapsama SALINIMDAN ölçülür: fit merkezi değil, noktaların ortalaması.
  const meanVec = [0, 1, 2].map((i) => meanOf(mags.map((m) => m[i])));
  const variation = mags.map((m) => sub(m, meanVec));
  const coverage = sweepCoverage(variation);
  if (!coverage) {
    return { ok: false, reason: "tarama düzlemi kurulamadı (dağılım tekil) — kalibrasyon yazılmadı", ...base };
  }

  // Düzlemsel taramada NORMAL yönündeki sapma ÖLÇÜLEMEZ: veri o eksende hiç
  // değişmediği için küre merkezi oraya oturmaz (ölçüldü: sentetik yayda
  // z-sapması 5 yerine 58 çıkıyordu). O bileşen sıfıra çekilir ve söylenir.
  const threeD = coverage.flatness >= CAL_MIN_3D_SPREAD;
  const normal = coverage.normal || [0, 0, 0];
  const along = dot(fit.center, normal);
  const offset = threeD ? fit.center : sub(fit.center, [normal[0] * along, normal[1] * along, normal[2] * along]);
  // Kalan ölçüm UYGULANACAK sapmayla yapılır (iddia = teslim edilen düzeltme).
  const centered = mags.map((m) => sub(m, offset));

  // Soft-iron YALNIZ 3B taramada ölçülür; düzlemselde ölçek 1/1/1 kalır.
  const rms = [0, 1, 2].map((i) => {
    const sum = centered.reduce((s, v) => s + v[i] * v[i], 0) / centered.length;
    return Math.sqrt(Math.max(sum, 0));
  });
  const target = meanOf(rms);
  const softIron = threeD && target > 0;
  const scale = softIron ? rms.map((r) => (r > 1e-9 ? round3(target / r) : 1)) : [1, 1, 1];
  const corrected = centered.map((v) => [v[0] * scale[0], v[1] * scale[1], v[2] * scale[2]]);

  const rawNorms = mags.map(norm);
  const corrNorms = corrected.map(norm);
  const meanRaw = meanOf(rawNorms);
  const meanCorr = meanOf(corrNorms);
  const cvBefore = meanRaw > 0 ? sdOf(rawNorms) / meanRaw : null;
  const cvAfter = meanCorr > 0 ? sdOf(corrNorms) / meanCorr : null;

  const rotationOk =
    coverage.coveredDeg >= CAL_MIN_SWEEP_COVERAGE_DEG && coverage.maxGapDeg <= CAL_MAX_SWEEP_GAP_DEG;
  const residualOk = cvAfter !== null && cvAfter <= CAL_MAX_RESIDUAL_CV;
  const gainOk = cvBefore !== null && cvAfter !== null && cvBefore > 0 && cvAfter <= cvBefore * (1 - CAL_MIN_CV_GAIN);

  const measured = {
    ...base,
    samples: mags.length,
    coverage: { coveredDeg: coverage.coveredDeg, maxGapDeg: coverage.maxGapDeg },
    flatness: round3(coverage.flatness),
    residual: {
      cvBefore: cvBefore === null ? null : round3(cvBefore),
      cvAfter: cvAfter === null ? null : round3(cvAfter),
    },
    radius: round3(fit.radius),
    softIron,
    offsetBasis: threeD ? "3d" : "plane",
    gates: { samples: true, rotation: rotationOk, residual: residualOk, gain: gainOk },
  };

  if (!rotationOk) {
    // Hangi kapının düştüğü ÖLÇÜLENDEN yazılır: kapsama yeterli ama boşluk
    // büyükse "240° < 240°" gibi anlamsız bir cümle çıkardı.
    const why = [];
    if (coverage.coveredDeg < CAL_MIN_SWEEP_COVERAGE_DEG) {
      why.push(`kapsama ${coverage.coveredDeg}° < ${CAL_MIN_SWEEP_COVERAGE_DEG}°`);
    }
    if (coverage.maxGapDeg > CAL_MAX_SWEEP_GAP_DEG) {
      why.push(`en büyük boşluk ${coverage.maxGapDeg}° > ${CAL_MAX_SWEEP_GAP_DEG}°`);
    }
    return {
      ok: false,
      reason: `çevirme kanıtı yetersiz — ${why.join(" · ")}; tam tur çevirip yeniden tarayın`,
      ...measured,
    };
  }
  if (!residualOk || !gainOk) {
    // "GerekmİYOR" ile "kalİbre edİLEMEZ" ayrı hükümler: alan zaten düzgünse
    // düzeltme eklemek veriyi bozar; bu bir arıza değildir.
    if (cvBefore !== null && cvBefore <= CAL_MAX_RESIDUAL_CV) {
      return {
        ok: false,
        reason: `kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %${numText(cvBefore * 100)} ≤ eşik %${numText(CAL_MAX_RESIDUAL_CV * 100)}); kimlik dönüşümü kullanılır`,
        ...measured,
      };
    }
    const bits = [];
    if (cvAfter !== null) bits.push(`|B| CV %${numText(cvAfter * 100)} (eşik %${numText(CAL_MAX_RESIDUAL_CV * 100)})`);
    if (cvBefore !== null) bits.push(`öncesi %${numText(cvBefore * 100)}`);
    if (!gainOk && cvBefore !== null && cvAfter !== null) {
      const gain = cvBefore > 0 ? 1 - cvAfter / cvBefore : 0;
      bits.push(`kazanç %${Math.round(gain * 100)} < %${Math.round(CAL_MIN_CV_GAIN * 100)}`);
    }
    return {
      ok: false,
      reason: `kanal kalibre edilebilir bir alan taşımıyor — ${bits.join(" · ")}`,
      ...measured,
    };
  }

  // `...measured` ÖNCE: `base`daki `offset/scale: null` alanları sonucu ezmesin.
  return {
    ...measured,
    ok: true,
    reason: null,
    offset: offset.map(round3),
    scale,
  };
}

/**
 * Uygulama — kalibrasyonun TEK uygulama noktası (`p' = (p - sapma) × ölçek`).
 * Kalibrasyon geçerli değilse `null` döner: yarım düzeltme yapılmaz.
 *
 * @param {number[]|null} vector — ham pusula üçlüsü
 * @param {{ok?:boolean, offset:number[]|null, scale:number[]|null}|null} calibration
 * @returns {number[]|null}
 */
export function applyMagCalibration(vector, calibration) {
  const v = vec3(vector);
  if (!v) return null;
  const cal = calibration && typeof calibration === "object" ? calibration : null;
  if (!cal || cal.ok !== true) return null;
  const offset = vec3(cal.offset);
  const scale = vec3(cal.scale);
  if (!offset || !scale) return null;
  return [0, 1, 2].map((i) => (v[i] - offset[i]) * scale[i]);
}

/**
 * Kalibrasyon özeti — TEK metin kaynağı (panel kendi cümlesini kurmaz).
 *
 * @param {ReturnType<typeof fitMagCalibration>|null} result
 * @returns {string}
 */
export function magCalibrationText(result) {
  if (!result || typeof result !== "object") return "kalibrasyon yok — cihaz çevrilerek tarama yapılmadı";
  if (!result.ok) return `kalibrasyon yok — ${result.reason || "sebep yazılmadı"}`;
  const offset = (result.offset || []).map((n) => (Number.isFinite(n) ? Math.round(n) : "-")).join(", ");
  const scale = result.softIron
    ? `ölçek ${(result.scale || []).map((n) => numText(round3(n))).join(" / ")}`
    : "ölçek 1/1/1 · düzlem dışı sapma ölçülmedi (tarama 3B değil)";
  const cv = result.residual || {};
  const cov = result.coverage || {};
  const bits = [
    `sapma (${offset})`,
    scale,
    cv.cvBefore !== null && cv.cvAfter !== null
      ? `|B| CV %${numText(cv.cvBefore * 100)} → %${numText(cv.cvAfter * 100)}`
      : "",
    cov.coveredDeg !== null ? `tarama ${cov.coveredDeg}°` : "",
    `${result.samples} örnek`,
  ].filter(Boolean);
  return `kalibrasyon: ${bits.join(" · ")}`;
}
