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
 *  - Yön yönlendirmesi ±`HEADING_TOLERANCE_DEG` (8°) içinde "doğru yön" sayılır.
 *
 * Köşe sayısı üst sınırı (`maxCorners`, DTA `max_corners_allowed` karşılığı)
 * çağıran tarafından verilir; varsayılan sınırsız. Bilinçli olarak YOK
 * (ölçülmemiş/karar bekliyor): yüzey referansı, derinlik.
 */

/** Pozun en fazla yaşı (ms). DTA `SNAPSHOT_MAX_AGE_S = 60.0` ile aynı. */
export const POSE_MAX_AGE_MS = 60000;

/** "Doğru yön" toleransı (derece). DTA `navigation_instruction` ile aynı. */
export const HEADING_TOLERANCE_DEG = 8;

/** Hedef köşeye bu mesafeden (m) yakınsa "hedefte" sayılır. DTA ile aynı. */
export const ARRIVED_DISTANCE_M = 0.5;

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
  const box = surveyBox(survey);
  if (box) {
    parts.push(`en: ${(box.maxX - box.minX).toFixed(2)} m`);
    parts.push(`boy: ${(box.maxY - box.minY).toFixed(2)} m`);
  } else {
    parts.push("en/boy: 4 köşe gerekli");
  }
  parts.push("derinlik: ölçülmedi");
  return parts.join(" · ");
}

/**
 * Hedef köşeye yönlendirme cümlesi (Türkçe). `headingDeg` yoksa (pusula
 * okunamadı) yön söylenmez, yalnız mesafe ve kabaca yön verilir.
 */
export function navigationInstruction(headingDeg, target, current) {
  const dx = target.x - current.x;
  const dy = target.y - current.y;
  const dist = Math.hypot(dx, dy);
  if (dist < ARRIVED_DISTANCE_M) {
    return "Hedef köşedesiniz. Köşeyi işaretleyebilirsiniz.";
  }
  const bearing = normalizeAngle((Math.atan2(dx, dy) * 180) / Math.PI);
  const cardinal = bearingToCardinal(bearing);
  if (!Number.isFinite(headingDeg)) {
    return `Hedef köşeye yaklaşık ${dist.toFixed(1)} metre. Hedef yön ${cardinal}. Pusula okunamadı; yönü ekrandan kontrol edin.`;
  }
  const diff = angleDiff(headingDeg, bearing);
  let turn;
  if (Math.abs(diff) <= HEADING_TOLERANCE_DEG) turn = "Yön doğru, ilerleyin.";
  else if (diff > 0) turn = `${Math.abs(diff).toFixed(0)} derece sağa dönün.`;
  else turn = `${Math.abs(diff).toFixed(0)} derece sola dönün.`;
  return `${turn} Hedef köşeye ${dist.toFixed(1)} metre. Hedef yön ${cardinal}.`;
}

/**
 * Kart metni (saf). Döndürür: { statusText, nextText, fourthText }.
 * - `nextText`: sıradaki köşe için yönlendirme (poz yoksa/bayatsa uyarı).
 * - `fourthText`: üç köşe tamamsa 4. köşenin koordinatı, değilse boş.
 */
export function surveyCardView(survey, pose, nowMs, maxCorners = 0, target = null) {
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
  // Yönlendirme yalnız çağıran bir hedef noktası verdiyse üretilir (sıradaki köşenin
  // yeri önceden bilinmez); yoksa operatörün bulunduğu yer işaretlenir.
  const nextIndex = done + 1;
  const nextText = target
    ? navigationInstruction(pose.headingDeg, target, pose)
    : `${nextIndex}. köşeyi işaretleyin: bulunduğunuz konum kaydedilir.`;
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

function normalizeAngle(deg) {
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}

function angleDiff(current, target) {
  let diff = normalizeAngle(target - current);
  if (diff > 180) diff -= 360;
  return diff;
}

const CARDINALS = [
  ["K", 0], ["KD", 45], ["D", 90], ["GD", 135],
  ["G", 180], ["GB", 225], ["B", 270], ["KB", 315],
];

function bearingToCardinal(deg) {
  for (const [name, val] of CARDINALS) {
    if (Math.abs(angleDiff(deg, val)) <= 22.5) return name;
  }
  return `${deg.toFixed(0)} derece`;
}
