/**
 * positionSource.js — KONUM KAYNAĞI KAPISI: eşlenen çift GERÇEKTEN konum mu?
 * (saf + testli)
 *
 * Neden gerekli: hazır profil (`votex-ble-12`) `x_pos:#2 / y_pos:#3` eşliyor ve
 * canlı 2B/3B harita bu çifti KONUM sanıyordu. ÖLÇÜLDÜ (arşivdeki 10 dolu
 * kayıt): `#1–#3` üçlüsü yerçekimidir ve `#2/#3` çifti onun iki bileşenidir —
 * yani haritadaki "yay" bir yürüyüş izi değil, yerçekimi vektörünün dönmesidir:
 *
 *   - |çift| **sabittir**: 10 kayıtta **1 002–1 046** (yerçekimi büyüklüğü),
 *     CV **%1,5–7,0**; çapa ölçeği ne olursa olsun çift **uzamıyor, dönüyor**;
 *   - çizdiği "yol" ile net yer değiştirme oranı **0,0006–0,038** (208 485 ·
 *     130 en uçta): yürüyüş izi değil, salınım.
 *
 * Sabit uzunluklu bir çiftin açısı **eğim/yönelim**tir; konum değildir. Haritaya
 * konum diye girerse çerçeve, ızgara, derinlik ve yapı tespiti bu salınımdan
 * "yapı" üretir — yanlış iddia.
 *
 * KAPI (kanıt yoksa eleme YOK):
 *  1. Örnek < `POS_MIN_SAMPLES` → `unverified`: karar verilmez, veri kullanılır
 *     (ölçülemeyen şeyi yasaklamak da bir iddiadır).
 *  2. Bir eksen `POS_MIN_COMPONENT_SPAN`'dan az değişiyor → `static` (cihaz
 *     duruyor) ya da `stuck` (yalnız bir eksen ölü): koordinat İKİ eksende de
 *     değişmek zorundadır; tek eksenli çift konum kanıtı taşımaz.
 *  3. |çift| CV ≤ `POS_MAX_PAIR_CV` **ve** bileşen salınımı ≥
 *     `POS_MIN_PAIR_SPAN` → `rotating`: çift **konum değil**; sayılar sebebe
 *     yazılır, harita çizilmez.
 *  4. Uzun yolu olmasına karşın net yer değiştirmesi `POS_MIN_WALK_PROGRESS`
 *     altında → `no-walk`: çift yerinde sayıyor, yürüyüş izi değil.
 *  5. Aksi hâlde `measured`: çift konum gibi davranıyor (yürüyüş imzası
 *     `evidence.walk` içinde sayılarıyla durur).
 *
 * "Sabit büyüklüklü olmamak" tek başına YETMEZ (0.4.487 ölçümü): bu cihazın
 * kayıtlarında 66 çiftin 42–52'si CV eşiğini geçiyordu ama hiçbiri ilerlemiyor
 * (en yüksek net/yol oranı 0,013); ölü `#11` ya da gürültülü (anlamı kanıtlanmamış) `#10` CV'yi
 * şişirip "sabit değil" hükmü doğuruyordu. Kapı artık yürüyüş izini de ister.
 *
 * "Sabit büyüklük" tek başına yetmez: cihaz hareketsizken çift de sabittir, ama
 * salınımı da küçüktür — o durum `measured` kalır (yanlış suçlama yok).
 *
 * BİRİM SÖZLEŞMESİ: kapıya verilen çift ÇAĞIRANIN birimindedir; üretim yolunda
 * `btStream.legacyPositionEvidence` birim dönüşümünden (cm → m) SONRA çağırır,
 * yani sayılar **metredir**. Eşikleri ham sayaç birimine göre yazma: 0.4.424'te
 * `POS_MIN_PAIR_SPAN` 100 (santimetre varsayımı) iken metre uzayında salınım
 * 3,97–18,05 çıktığı için kapı **hiç ateşlenmiyordu** ve 10 kaydın 10'u
 * "ölçüldü" sayılıyordu (canlı harita yerçekimini konum diye çiziyordu).
 */

/** Karar için asgari örnek (altında hüküm verilmez). */
export const POS_MIN_SAMPLES = 30;

/**
 * Çiftin büyüklüğü bu orandan az değişiyorsa "sabit uzunluklu vektör".
 *
 * ÖLÇÜLEN AYRIŞMA: dönen yerçekimi çifti %1,5–7,0 · dolaşan tarama %37–58
 * (serpantin 0,395 · düz yürüyüş 0,578 · düzgün disk ≈ 0,33). Eşik ikisinin
 * arasında, gürültülü kayıtları da kapsayacak şekilde 0,20 — %5 eşiği üç kaydı
 * (CV %5,4–7,0) "konum" sayıp eğimi haritaya sokuyordu.
 */
export const POS_MAX_PAIR_CV = 0.2;

/**
 * Ama "sabit" demek için bileşenlerin gerçekten salınması gerekir.
 * Birim: çiftin verildiği birim (üretim yolunda **metre**) — hareketsiz cihazın
 * birkaç milimetrelik titremesi "dönen vektör" diye suçlanmaz.
 * Ölçülen: gerçek kayıtlarda salınım 3,97–18,05 m, hareketsiz cihaz < 0,1 m.
 */
export const POS_MIN_PAIR_SPAN = 0.5;

/**
 * Bir KOORDİNATIN her iki ekseni de bu kadar (metre) değişmek zorundadır.
 *
 * ÖLÇÜLDÜ (5 gerçek kayıt, 66 çift): `#11` her kayıtta tek değer (açıklık 0) ve
 * 11 çift tek eksende ölü kalıyor; bu çiftler CV eşiğini geçip "konum"
 * sayılıyordu. Birim sözleşmesi aynı: üretim yolunda **metre**.
 */
export const POS_MIN_COMPONENT_SPAN = 0.5;

/**
 * YÜRÜYÜŞ İZİ: net yer değiştirme / yol (0 = yerinde sayıyor, 1 = düz hat).
 *
 * ÖLÇÜLDÜ (5 gerçek kayıt, 6 237–54 480 satır, 66 çift): en yüksek oran
 * **0,013** — dönen çift, gürültü ve ölü kanal çiftlerinin hepsi yerinde
 * sayıyor. Eşik ölçülen en yüksek değerin ~4 katı. SINIR: pozitif taraf (gerçek
 * yürüyüş) bu makinenin kayıtlarında ÖLÇÜLMEDİ; geri dönen (serpantin) tarama
 * oranı küçük bırakır, bu yüzden eşik düşük tutuldu ve yalnız `measured`
 * etiketini kapatır (harita modunda nokta yine çizilir, ölçek iddia edilmez).
 */
export const POS_MIN_WALK_PROGRESS = 0.05;

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const meanOf = (list) => (list.length ? list.reduce((s, v) => s + v, 0) / list.length : null);

const round3 = (n) => Math.round(n * 1000) / 1000;
const numText = (n) => String(round3(n)).replace(".", ",");
/** Yüzde tek ondalık: "%4,1" (üç ondalık sebep satırını okunmaz yapıyordu). */
const percentText = (ratio) => String(Math.round(ratio * 1000) / 10).replace(".", ",");

const medianOf = (list) => {
  const s = [...list].sort((a, b) => a - b);
  if (!s.length) return 0;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/**
 * YÜRÜYÜŞ İMZASI — çift yer değiştiriyor mu, yerinde mi sayıyor?
 *
 * `net` ilk %10 ile son %10 pencerenin medyanları arasındaki mesafedir (tek
 * örneğe duyarlı değil); `progress = net / yol`. Sayılar çağıranın biriminde.
 *
 * @returns {{path:number, net:number, progress:number, samples:number}|null}
 */
export function walkSignature(pair) {
  const rawX = Array.isArray(pair?.xs) ? pair.xs.map(num) : [];
  const rawY = Array.isArray(pair?.ys) ? pair.ys.map(num) : [];
  const xs = [];
  const ys = [];
  const length = Math.min(rawX.length, rawY.length);
  for (let i = 0; i < length; i += 1) {
    if (rawX[i] === null || rawY[i] === null) continue;
    xs.push(rawX[i]);
    ys.push(rawY[i]);
  }
  if (xs.length < 2) return null;
  let path = 0;
  for (let i = 1; i < xs.length; i += 1) path += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
  const head = Math.max(1, Math.floor(xs.length * 0.1));
  const net = Math.hypot(
    medianOf(xs.slice(xs.length - head)) - medianOf(xs.slice(0, head)),
    medianOf(ys.slice(ys.length - head)) - medianOf(ys.slice(0, head)),
  );
  return {
    path: round3(path),
    net: round3(net),
    progress: path > 0 ? round3(net / path) : 0,
    samples: xs.length,
  };
}

/**
 * Konum çiftini ölçer.
 *
 * @param {{xs?:Array<number|null>, ys?:Array<number|null>}|null} pair
 * @returns {{ok:boolean, kind:'measured'|'rotating'|'unverified',
 *   samples:number, cv:number|null, span:number|null, reason:string|null}}
 */
export function positionPairEvidence(pair) {
  const xs = Array.isArray(pair?.xs) ? pair.xs.map(num) : [];
  const ys = Array.isArray(pair?.ys) ? pair.ys.map(num) : [];
  const length = Math.max(0, Math.min(xs.length, ys.length));
  const xv = [];
  const yv = [];
  for (let i = 0; i < length; i += 1) {
    if (xs[i] === null || ys[i] === null) continue;
    xv.push(xs[i]);
    yv.push(ys[i]);
  }
  const samples = xv.length;
  const base = { samples, cv: null, span: null, reason: null };
  if (samples < POS_MIN_SAMPLES) {
    return {
      ok: true,
      kind: "unverified",
      ...base,
      reason: `konum çifti doğrulanamadı (${samples} < ${POS_MIN_SAMPLES} örnek)`,
    };
  }
  const mags = xv.map((x, i) => Math.hypot(x, yv[i]));
  const meanMag = meanOf(mags);
  const magSd = meanOf(mags.map((m) => (m - meanMag) ** 2)) ** 0.5;
  const cv = meanMag > 0 ? magSd / meanMag : null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < xv.length; i += 1) {
    if (xv[i] < minX) minX = xv[i];
    if (xv[i] > maxX) maxX = xv[i];
    if (yv[i] < minY) minY = yv[i];
    if (yv[i] > maxY) maxY = yv[i];
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const span = Math.max(spanX, spanY);
  const walk = walkSignature({ xs: xv, ys: yv });
  const measured = {
    ...base,
    cv: cv === null ? null : round3(cv),
    span: round3(span),
    spanX: round3(spanX),
    spanY: round3(spanY),
    walk,
  };
  // 2) TEK EKSENLİ ÇİFT: cihaz duruyorsa kanıt yok, bir eksen ölüyse koordinat
  // değil. İkisi de `measured` ETİKETİNİ kapatır (eskiden sabit çift "ölçüldü"
  // sayılıyordu — kanıtsız konum iddiası).
  if (spanX < POS_MIN_COMPONENT_SPAN || spanY < POS_MIN_COMPONENT_SPAN) {
    const stationary = span < POS_MIN_PAIR_SPAN;
    return {
      ok: false,
      kind: stationary ? "static" : "stuck",
      ...measured,
      reason: stationary
        ? `konum çifti hareket etmiyor (X ${numText(spanX)} m · Y ${numText(
            spanY,
          )} m · eşik ${numText(POS_MIN_COMPONENT_SPAN)} m) — konum kanıtı yok`
        : `konum çiftinin bir ekseni ölü (X ${numText(spanX)} m · Y ${numText(
            spanY,
          )} m) — koordinat iki eksende de değişmek zorunda`,
    };
  }
  // 3) DÖNEN ÇİFT: büyüklük sabit, bileşenler salınıyor → eğim/yönelim.
  if (cv !== null && cv <= POS_MAX_PAIR_CV && span >= POS_MIN_PAIR_SPAN) {
    return {
      ok: false,
      kind: "rotating",
      ...measured,
      reason: `konum çifti sabit büyüklüklü vektör (|çift| CV %${percentText(cv)} ≤ %${
        percentText(POS_MAX_PAIR_CV)
      } · salınım ${numText(span)} m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil`,
    };
  }
  // 4) YÜRÜYÜŞ İZİ: iki eksen de değişiyor ama çift yerinde sayıyor.
  if (walk && walk.progress < POS_MIN_WALK_PROGRESS) {
    return {
      ok: false,
      kind: "no-walk",
      ...measured,
      reason: `yürüyüş izi yok: net yer değiştirme ${numText(walk.net)} m / yol ${numText(
        walk.path,
      )} m = %${percentText(walk.progress)} < %${percentText(
        POS_MIN_WALK_PROGRESS,
      )} — çift yerinde sayıyor, konum değil`,
    };
  }
  return { ok: true, kind: "measured", ...measured };
}

/**
 * KISA künye — kart içindeki dar satırlar için (`#live-frame-note`,
 * `#live-plan-note`). Ayrıntılı cümle 2–3 satıra taşip üç boyutlu görünümü
 * sıkıştırıyordu (kadraj satırı ölçümü: ≤2 satır kuralı). SAYILAR aynıdır,
 * anlatım kısalır — ikinci bir eşik/ölçüm YOK.
 *
 * @param {ReturnType<typeof positionPairEvidence>|null} evidence
 */
export function positionSourceShortText(evidence) {
  if (!evidence || typeof evidence !== "object") return "konum kaynağı ölçülmedi";
  if (evidence.ok) return evidence.kind === "unverified" ? "konum doğrulanamadı" : "konum çifti: ölçüldü";
  if (evidence.kind === "static" || evidence.kind === "stuck") {
    return `konum yok — çift hareket etmiyor (X ${numText(evidence.spanX)} m · Y ${numText(
      evidence.spanY,
    )} m)`;
  }
  if (evidence.kind === "no-walk") {
    return `konum yok — yürüyüş izi yok (ilerleme %${percentText(evidence.walk?.progress ?? 0)})`;
  }
  const bits = [];
  if (Number.isFinite(evidence.cv)) bits.push(`CV %${percentText(evidence.cv)}`);
  if (Number.isFinite(evidence.span)) bits.push(`salınım ${numText(evidence.span)} m`);
  const numbers = bits.length ? ` (${bits.join(" · ")})` : "";
  return `konum yok — çift eğim/yönelim${numbers}`;
}

/**
 * ÇİZİM KARARI — "harita modu" (operatör kararı, 2026-10-29).
 *
 * Kapı reddedince önceden nokta ÜRETİLMİYORDU; canlı ekranda yalnız |B| tek
 * hattı kalıyor, operatör ne 2B haritayı ne 3B boşlukları görebiliyordu. Artık
 * noktalar üretilir — ama YANLIŞ İDDİA metinde kapatılır:
 *
 *   - künye sebebi yazar (`positionNote` = `positionSourceText`),
 *   - 2B cetvel ölçek metresini GÖSTERİR (operatör kararı, 2026-11-17: "metre
 *     olarak gösterilemez" engeli kaldırıldı; `scaleClaim` her zaman `true`).
 *
 * Karar TEK yerde: `drawPoints` ve `scaleClaim` her zaman `true`; reddedilen
 * konumda yalnız künye sebebi yazılır.
 *
 * @param {ReturnType<typeof positionPairEvidence>|null} evidence
 * @returns {{drawPoints:boolean, note:string, shortNote:string, scaleClaim:boolean}}
 */
export function positionDrawPolicy(evidence) {
  const rejected = evidence?.ok === false;
  return {
    drawPoints: true,
    note: rejected ? positionSourceText(evidence) : "",
    shortNote: rejected ? positionSourceShortText(evidence) : "",
    scaleClaim: true,
  };
}

/**
 * Tek satır metin (panel kendi cümlesini kurmaz).
 * @param {ReturnType<typeof positionPairEvidence>|null} evidence
 */
export function positionSourceText(evidence) {
  if (!evidence || typeof evidence !== "object") return "konum kaynağı ölçülmedi";
  if (!evidence.ok) return `konum yok — ${evidence.reason}`;
  if (evidence.kind === "unverified") return evidence.reason;
  return "konum çifti: ölçüldü";
}

/**
 * Kısa ama SEBEBE DUYARLI künye (`positionSourceShortText` gövdesi).
 *
 * Kart satırı dardır: cümle kısalır, sayılar korunur. Sözcük yalnız ölçülen
 * `kind`tan türer — panel kendi cümlesini kurmaz.
 */
