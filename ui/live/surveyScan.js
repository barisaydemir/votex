/**
 * surveyScan.js — TARAMA KÖŞELERİ: saf mantık (DOM yok, BLE yok, DTA yok).
 *
 * DTA'daki (`Derin_Tarama_Asistan/actions/survey_nav.py`) kuralların Votex
 * kopyası; DTA'ya hiçbir şey yazılmaz ve onun `memory/survey_session.json`
 * dosyası okunmaz/yazılmaz. Oturum yalnız bellekte tutulan düz bir nesnedir.
 *
 * Kurallar (DTA ile aynı):
 *  - Köşeler SIRAYLA işaretlenir: 1, 2, 3. Sıra dışı işaret reddedilir.
 *  - Köşe 4 işaretlenmez, hesaplanır: 4 = A + C − B (A=1, B=2, C=3).
 *  - Poz (konum+yön) en fazla `POSE_MAX_AGE_MS` (60 s) eskiyse reddedilir.
 *
 * Köşe sayısı üst sınırı (`maxCorners`, DTA `max_corners_allowed` karşılığı)
 * çağıran tarafından verilir; varsayılan sınırsız. Bilinçli olarak YOK
 * (ölçülmemiş/karar bekliyor): yüzey referansı, derinlik.
 */

/** Pozun en fazla yaşı (ms). DTA `SNAPSHOT_MAX_AGE_S = 60.0` ile aynı. */
export const POSE_MAX_AGE_MS = 60000;

/** İşaretlenebilir köşe indeksleri (sırayla). Köşe 4 hesaplanır. */
export const MARKED_CORNERS = [1, 2, 3];

/** Yeni, boş tarama oturumu. */
export function createSurvey() {
  return { corners: [] };
}

/**
 * Bir köşeyi işaretler. Döndürür: { ok, survey, error }.
 * - `index` 1..3 ve SIRADA olmalı (sonraki beklenen indeks).
 * - `pose` = { x, y, headingDeg, tsMs } — `nowMs` ile yaşı ölçülür.
 * Hata durumunda `survey` değişmez (aynı nesne döner).
 */
export function markCorner(survey, index, pose, nowMs, maxCorners = 0) {
  const current = survey && Array.isArray(survey.corners) ? survey : createSurvey();
  const expected = current.corners.length + 1;
  if (!MARKED_CORNERS.includes(index)) {
    return fail(current, "Yalnız 1, 2 veya 3 numaralı köşe işaretlenir; 4. köşe hesaplanır.");
  }
  if (index !== expected) {
    return fail(current, `Sıra ${expected}. köşede; önce ${expected}. köşeyi işaretleyin.`);
  }
  // DTA `max_corners_allowed` ile aynı: 0 veya negatif = sınırsız. Votex'te
  // lisans modülü yok; sınır çağıran tarafından verilir (varsayılan sınırsız).
  if (Number(maxCorners) > 0 && index > Number(maxCorners)) {
    return fail(current, `Bu lisansta en fazla ${maxCorners} köşe işaretlenebilir.`);
  }
  const ageMs = poseAgeMs(pose, nowMs);
  if (ageMs === null) {
    return fail(current, "Konum okunamadı; köşe işaretlenmedi.");
  }
  if (ageMs > POSE_MAX_AGE_MS) {
    return fail(current, "Konum bayat (60 saniyeden eski); yeniden okuyup tekrar deneyin.");
  }
  const corner = { index, x: Number(pose.x), y: Number(pose.y) };
  return { ok: true, survey: { corners: [...current.corners, corner] }, error: null };
}

/**
 * Ölçülmüş 4. köşeyi AYRI bir alanda saklar (`survey.measuredFourth`).
 * `corners` ve hesaplanan `fourthCorner` değişmez; bu alan yalnız kapanma
 * hatasını (`closureErrorM`) besler. Üç köşe (1–3) yoksa reddedilir.
 * Döndürür: { ok, survey, error }. Hata durumunda `survey` aynı nesnedir.
 */
export function markMeasuredFourth(survey, pose, nowMs) {
  const current = survey && Array.isArray(survey.corners) ? survey : createSurvey();
  if (!fourthCorner(current)) {
    return fail(current, "Ölçülmüş 4. köşe için önce 1, 2 ve 3. köşeler işaretlenmeli.");
  }
  const ageMs = poseAgeMs(pose, nowMs);
  if (ageMs === null) {
    return fail(current, "Konum okunamadı; 4. köşe ölçülmedi.");
  }
  if (ageMs > POSE_MAX_AGE_MS) {
    return fail(current, "Konum bayat (60 saniyeden eski); yeniden okuyup tekrar deneyin.");
  }
  const measuredFourth = { x: Number(pose.x), y: Number(pose.y) };
  return { ok: true, survey: { ...current, measuredFourth }, error: null };
}

/**
 * Ölçülmüş 4. köşe ile hesaplanan 4. köşe arasındaki kapanma hatası (m).
 * Biri yoksa `null`. Arayüze bağlı değildir; yalnız saf ölçüm.
 */
export function closureErrorM(survey) {
  const computed = fourthCorner(survey);
  const measured = survey?.measuredFourth;
  if (!computed || !measured) return null;
  return Math.hypot(measured.x - computed.x, measured.y - computed.y);
}

/**
 * Köşe 4 = A + C − B. Üç köşe yoksa `null`.
 * Döndürür: { index: 4, x, y } veya null.
 */
export function fourthCorner(survey) {
  const byIndex = new Map((survey?.corners || []).map((c) => [c.index, c]));
  const a = byIndex.get(1);
  const b = byIndex.get(2);
  const c = byIndex.get(3);
  if (!a || !b || !c) return null;
  return {
    index: 4,
    x: a.x + c.x - b.x,
    y: a.y + c.y - b.y,
  };
}

/**
 * 4 köşenin (1–4) eksen hizalı sınır kutusu. Dört köşe de yoksa `null`.
 * Döndürür: { minX, minY, maxX, maxY } veya null.
 */
export function surveyBox(survey) {
  const byIndex = new Map((survey?.corners || []).map((c) => [c.index, c]));
  const fourth = fourthCorner(survey);
  if (!fourth || !byIndex.get(1) || !byIndex.get(2) || !byIndex.get(3)) return null;
  const pts = [byIndex.get(1), byIndex.get(2), byIndex.get(3), fourth];
  return {
    minX: Math.min(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxX: Math.max(...pts.map((p) => p.x)),
    maxY: Math.max(...pts.map((p) => p.y)),
  };
}

/**
 * Kenar uzunluklarından en/boy ve dönüş açısı (saf). Kısmi ölçüm desteklenir:
 *  - en   = |köşe 1 → köşe 2| (1 ve 2 gerekir)
 *  - açı  = köşe 1 → köşe 2 kenarının x eksenine göre açısı (derece, −180..180]
 *  - boy  = |köşe 2 → köşe 3| (3 gerekir; yoksa `null`)
 *  - dikSapma = köşe 2'deki iç açı − 90° (derece). Eşik yok; yalnız sayı.
 *    Üç köşe ve sıfır olmayan kenarlar gerekir; yoksa `null`.
 * Köşe 1 veya 2 yoksa tüm sonuç `null`.
 */
export function surveyEdges(survey) {
  const byIndex = new Map((survey?.corners || []).map((c) => [c.index, c]));
  const p1 = byIndex.get(1);
  const p2 = byIndex.get(2);
  if (!p1 || !p2) return null;
  const p3 = byIndex.get(3);
  const ab = { x: p2.x - p1.x, y: p2.y - p1.y };
  const en = Math.hypot(ab.x, ab.y);
  const angleDeg = (Math.atan2(ab.y, ab.x) * 180) / Math.PI;
  if (!p3) return { en, boy: null, angleDeg, dikSapmaDeg: null };
  const bc = { x: p3.x - p2.x, y: p3.y - p2.y };
  const boy = Math.hypot(bc.x, bc.y);
  let dikSapmaDeg = null;
  if (en > 0 && boy > 0) {
    const ba = { x: -ab.x, y: -ab.y };
    const cos = (ba.x * bc.x + ba.y * bc.y) / (en * boy);
    const interiorDeg = (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
    dikSapmaDeg = interiorDeg - 90;
  }
  return { en, boy, angleDeg, dikSapmaDeg };
}

/**
 * Kapanma metrikleri (saf, eşik yok). Döndürür:
 *  - dikSapmaDeg: `surveyEdges` ile aynı (köşe 2 dik sapması), yoksa null.
 *  - kapanmaM: ÖLÇÜLMÜŞ 4. köşe (`measuredFourth`) ile hesaplanan 4. köşe
 *    (A + C − B) arasındaki mesafe (m). Ölçülmüş 4. köşe yoksa null.
 * Hesaplanan 4. köşe kenar eşitliğini zaten sağladığından kapanma yalnız
 * ölçülmüş bir 4. köşe varsa anlamlıdır.
 */
export function surveyClosure(survey, measuredFourth = null) {
  const edges = surveyEdges(survey);
  const computed = fourthCorner(survey);
  let kapanmaM = null;
  if (computed && measuredFourth && Number.isFinite(measuredFourth.x) && Number.isFinite(measuredFourth.y)) {
    kapanmaM = Math.hypot(measuredFourth.x - computed.x, measuredFourth.y - computed.y);
  }
  return { dikSapmaDeg: edges ? edges.dikSapmaDeg : null, kapanmaM };
}

/**
 * Sahnede etiketlenecek gerçek köşe noktaları (1–4). Dört köşe de yoksa
 * eksik olanlar listeye girmez. Döndürür: [{ index, x, y }].
 */
export function surveyCornerPoints(survey) {
  const points = (survey?.corners || []).map((c) => ({ index: c.index, x: c.x, y: c.y }));
  const fourth = fourthCorner(survey);
  if (fourth) points.push(fourth);
  return points.sort((a, b) => a.index - b.index);
}

/**
 * Üst çubuk metni (saf). Her köşenin değeri, sonra alanın en ve boyu.
 * Derinlik köşelerde tutulmaz (yalnız x/y ölçülür), bu yüzden "ölçülmedi" yazılır.
 * Eksik köşe "—" ile gösterilir; kutu yoksa en/boy yerine açıklama yazılır.
 */
export function surveyBarText(survey) {
  const byIndex = new Map((survey?.corners || []).map((c) => [c.index, c]));
  const fourth = fourthCorner(survey);
  const coord = (p) => (p ? `${p.x.toFixed(2)}, ${p.y.toFixed(2)}` : "—");
  const parts = [1, 2, 3].map((i) => `${i}. köşe: ${coord(byIndex.get(i))}`);
  parts.push(`4. köşe: ${coord(fourth)}${fourth ? " (hesaplanan)" : ""}`);
  const edges = surveyEdges(survey);
  if (edges) {
    parts.push(`en: ${edges.en.toFixed(2)} m`);
    parts.push(edges.boy === null ? "boy: 3. köşe gerekli" : `boy: ${edges.boy.toFixed(2)} m`);
    parts.push(`açı: ${edges.angleDeg.toFixed(1)}°`);
    if (edges.dikSapmaDeg !== null) {
      parts.push(`2. köşe dik sapması: ${edges.dikSapmaDeg.toFixed(1)}°`);
    }
    parts.push("kapanma: ölçülmedi");
  } else {
    parts.push("en/boy: 2 köşe gerekli");
  }
  parts.push("derinlik: ölçülmedi");
  return parts.join(" · ");
}

/**
 * Kart metni (saf). Döndürür: { statusText, nextText, fourthText }.
 * - `nextText`: sıradaki köşe için kısa talimat (poz yoksa/bayatsa uyarı).
 * - `fourthText`: üç köşe tamamsa 4. köşenin koordinatı, değilse boş.
 */
export function surveyCardView(survey, pose, nowMs, maxCorners = 0) {
  const corners = survey?.corners || [];
  const done = corners.length;
  const cap = Number(maxCorners) > 0 ? Number(maxCorners) : MARKED_CORNERS.length;
  const statusText = `${done}/${MARKED_CORNERS.length} köşe işaretlendi`
    + (Number(maxCorners) > 0 ? ` (lisans sınırı ${cap})` : "");
  const fourth = fourthCorner(survey);
  const fourthText = fourth
    ? `4. köşe (hesaplanan): ${fourth.x.toFixed(2)}, ${fourth.y.toFixed(2)}`
    : "";
  if (done >= MARKED_CORNERS.length) {
    return { statusText, nextText: "Tüm köşeler işaretlendi.", fourthText };
  }
  const ageMs = poseAgeMs(pose, nowMs);
  if (ageMs === null) {
    return { statusText, nextText: "Konum okunamıyor; köşe işaretlenemez.", fourthText };
  }
  if (ageMs > POSE_MAX_AGE_MS) {
    return { statusText, nextText: "Konum bayat; yönlendirme için yeniden okuma bekleniyor.", fourthText };
  }
  // Sıradaki köşenin yeri önceden bilinmez; operatörün bulunduğu yer kaydedilir.
  const nextText = `${done + 1}. köşeyi işaretleyin: bulunduğunuz konum kaydedilir.`;
  return { statusText, nextText, fourthText };
}

/** Poz yaşı (ms). Geçersiz poz veya zaman için `null`. */
export function poseAgeMs(pose, nowMs) {
  if (!pose || !Number.isFinite(pose.x) || !Number.isFinite(pose.y)) return null;
  if (!Number.isFinite(pose.tsMs) || !Number.isFinite(nowMs)) return null;
  return nowMs - pose.tsMs;
}

function fail(survey, error) {
  return { ok: false, survey, error };
}
