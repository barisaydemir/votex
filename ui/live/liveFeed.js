/**
 * liveFeed.js — CANLI akış turunun sahibi: cihazdan nokta oku, çizilecek dilimi
 * seç, yüzeye devret.
 *
 * Neden ayrı: panel düğme basar, metin yazar ve zamanlayıcıyı çevirir; "bu turda
 * ne çizilecek" kararı (mod kapısı · sahne dışarıdan kaldırıldı mı · kayıt
 * yüzeyi korunmalı mı · nokta sayısı değişti mi · pencere ne kadar) tek yerde
 * durur ve başsız ölçülebilir. DOM'a ve `setInterval`e BURADAN dokunulmaz: tur
 * yalnız çağrılır.
 *
 * Sözleşmeler:
 *  - OYNATMA sürerken canlı tur SUSAR (iki kaynağın aynı sahneye yazması
 *    karışık bir yüzey üretirdi).
 *  - CANLI PENCERE ÖLÇÜLEN VERİDEN kurulur (`frameScale.liveFrameFromBounds`):
 *    cihaz koordinatı gerçek metredir, operatörün tahmini EN/BOY kullanılmaz.
 *    Bu kural YALNIZ canlı yoldadır — görüntü/CSV ve oynatma çerçevesi değişmez;
 *    operatörün kayıtlı çerçevesi de YAZILMAZ. Veri yokken (ya da ölçü birim
 *    şüphesiyle reddedilirse) operatörün çerçevesi çizilir.
 *  - Cihazdan veri YOKKEN yüklü kaydın yüzeyi SİLİNMEZ: kayıt elde durur,
 *    temizleme operatörün 🔄 düğmesindedir. Sahne dışarıdan kaldırılmışsa
 *    (sekmeden çıkış) kayıt yüzeyi KENDİ planıyla yeniden kurulur.
 *  - Aynı nokta sayısıyla gelen tur sahneyi boşuna tazelemez; sahne
 *    kaldırılmışsa nokta sayısı aynı olsa da yüzey yeniden kurulur.
 *  - Okuma hatası nokta uydurmaz: tur atlanır, hata çağırana döner.
 *  - SEVİYELEME ARTIMLIDIR (`levelOffsets.createLiveLeveler`): aynı yerin farklı
 *    geçişteki ölçümü 100–1 100 nT kayıyor; eşik o sapmanın ortasından geçerse
 *    yapı/boşluk iddiası iki ölçümün ortalaması olur. Kapanan blok DONAR, yani
 *    eski nokta sonraki turlarda yer değiştirmez. Kural/bant TEK yerde
 *    (`levelOffsets`); burada yalnız çağrılır.
 *  - GÜRÜLTÜ TABANI HAM listeden ölçülür (`noiseFloor`): seviyeleme haritanın
 *    TABANINI kaydırır, cihazın yayılımını değil. Ölçülen yayılım çizim
 *    portuna geçer — satır o sayıyı yazar (`noiseFloorText`).
 */

import { dataPointBounds } from "../hybrid/dataGrid.js";
import { liveFrameFromBounds, normaliseFrame } from "../hybrid/frameScale.js";
import { createLiveLeveler } from "./levelOffsets.js";
import { noiseFloor } from "./noiseFloor.js";
import { LIVE_MODE_LIVE } from "./liveStream.js";

/**
 * CANLI girdi kutusunun boş hâli.
 *
 * `leveler`: ARTIMLI seviyeleyici (blok sınırları indeksten, kapanan blok donar);
 * kutunun kendisiyle birlikte sıfırlanır — yeni oturum eski ofseti taşımaz.
 * @returns {{points:Array, count:number, leveler:object}}
 *   `count:-1` = henüz tur atılmadı
 */
export function emptyFeed() {
  return { points: [], count: -1, signature: "", drawKey: "", leveler: createLiveLeveler() };
}

/** Kutuyu ve seviyeleyiciyi boşalt (temizle düğmesi / oynatma başlangıcı). */
export function resetFeed(feed) {
  if (!feed) return;
  feed.points = [];
  feed.count = -1;
  feed.signature = "";
  feed.drawKey = "";
  // Önbellek eski geçmişi anlatıyor: ofsetler yeni veriye TAŞINMAZ.
  feed.leveler?.reset?.();
}

/**
 * Bir canlı tur at.
 *
 * @param {{feed:object, readPoints?:() => Array, mode?:string,
 *   sceneMissing?:boolean, held?:{points?:Array, plan?:object}|null,
 *   surface?:{reflow?:() => void, draw?: (points:Array, spec:object|null) => void}|null,
 *   render?:() => void, frame?:{widthM:number,lengthM:number}|null}} [input]
 *   `frame`: noktaların YERLEŞTİRİLDİĞİ yetkili alan (3B/2B/radar aynı sayı).
 *   Verilmezse ölçülen nokta sınırından kurulur (eski davranış).
 *   `held`: canlı veri yokken sahneyi tutan kayıt (yüklü kayıt yoksa null).
 *   `surface`: çizim portu (`liveSurface`); `render`: sayaç satırı.
 * @returns {{drawn:boolean, reason:string, points?:number, frame?:object|null,
 *   error?:*}} — `reason`: `no-feed` · `replay` · `no-reader` · `read-error` ·
 *   `hold` · `unchanged` · `live`; `frame`: canlı pencerede çizilen çerçeve
 *   (ölçüm yokken null = operatörün çerçevesi). Çizilen dilim SEVİYELENMİŞ,
 *   gürültü tabanı HAM listeden ölçülür (`levelOffsets` · `noiseFloor`).
 */
/**
 * Nokta içeriği imzası — SAYI aynı kalsa da DEĞER değişince yüzey tazelenir.
 *
 * Ölçülen sorun: tarama aynı hücrelere yeni değer bastığında nokta sayısı
 * değişmediği için tur "unchanged" sayılıyor, operatör sahneyi ancak düğmeyle
 * tazeleyebiliyordu. İmza ham (seviyelenmemiş) listeden okunur.
 * @param {Array} points
 * @returns {string}
 */
export function pointsSignature(points = []) {
  const list = Array.isArray(points) ? points : [];
  let sum = 0;
  let count = 0;
  for (const point of list) {
    const value = Number(point?.magnetic ?? point?.value ?? point?.nT);
    if (Number.isFinite(value)) {
      sum += value;
      count += 1;
    }
  }
  return `${list.length}:${count}:${sum.toFixed(3)}`;
}

export function runLiveTurn({
  feed,
  readPoints = null,
  mode = LIVE_MODE_LIVE,
  sceneMissing = false,
  held = null,
  surface = null,
  render = null,
  frame = null,
  // Çerçevenin KAYNAĞI: canlı tur bugüne kadar "measured" yazıyordu. Çekim
  // kipinde SABİT alan operatörün girdisidir ("declared") — "cihazdan"
  // denemez. Varsayılan davranış değişmez.
  frameSource = "measured",
  // GECİKME BÜTÇESİ (0.4.777, isteğe bağlı): verilirse "yakalama" aşaması
  // (nokta okuma) süresi ölçülür; verilmezse davranış DEĞİŞMEZ.
  timing = null,
  // ÇİZİM ANAHTARI (cihaz yönü, 0.4.793): noktalar birebir aynı kalsa bile
  // ÖLÇÜLEN BAŞ değişince yüzey/iğne aynı turda tazelenir. Anahtar karşılaştırması
  // nokta imzasıyla AYNI kapıda: ikisi de aynıysa çizim YOK.
  drawKey = "",
  // Çizime taşınacak ölçülmüş baş (panel `drawSurface({facing})`ye aynen geçirir).
  // Anahtarı üreten tur, çizimi de AYNI başla yapar (iki ayrı okuma yok).
  facing = null,
} = {}) {
  if (!feed) return { drawn: false, reason: "no-feed" };
  if (mode !== LIVE_MODE_LIVE) return { drawn: false, reason: "replay" };
  if (typeof readPoints !== "function") return { drawn: false, reason: "no-reader" };
  let value;
  const captureStarted = timing ? performance.now() : 0;
  try {
    value = readPoints();
  } catch (error) {
    return { drawn: false, reason: "read-error", error };
  }
  // YAKALAMA aşaması: cihaz/köprü noktalarını okuma süresi (tek damga).
  if (timing) timing.sample("capture", performance.now() - captureStarted);
  feed.points = Array.isArray(value) ? value : [];
  const points = feed.points;
  const heldPoints = Array.isArray(held?.points) ? held.points : [];

  if (points.length === 0 && heldPoints.length > 0) {
    feed.count = 0;
    feed.signature = "";
    if (sceneMissing) {
      surface?.reflow?.();
      // Yeniden kurulan yüzey KAYDIN çerçevesiyle kurulur; operatörün küçük
      // çerçevesine sıkışsaydı verinin bir kısmı yine görünmezdi.
      surface?.draw?.(heldPoints, held?.plan ?? null);
    }
    render?.();
    return { drawn: !!sceneMissing, reason: "hold", points: 0 };
  }

  const signature = pointsSignature(points);
  const key = typeof drawKey === "string" ? drawKey : "";
  if (
    points.length === feed.count
    && signature === feed.signature
    && key === (feed.drawKey ?? "")
    && !sceneMissing
  ) {
    return { drawn: false, reason: "unchanged" };
  }
  feed.count = points.length;
  feed.signature = signature;
  feed.drawKey = key;
  // Yetkili alan verilmişse AYNEN kullanılır: noktalar o çerçeveye yerleştiği
  // hâlde sınırlardan yeniden hesaplamak 3B/2B/radar sayılarını ayırıyordu.
  const declared = frame && Number(frame.widthM) > 0 && Number(frame.lengthM) > 0
    ? normaliseFrame(frame)
    : null;
  const window = declared
    ? { frame: declared, span: null, reason: "" }
    : liveFrameFromBounds(dataPointBounds(points));
  // Seviyeleme ARTIMLI: yalnız yeni noktalar işlenir, kapanmış bloklar donar.
  // Seviyeleyici yoksa (dışarıdan kurulmuş kutu) noktalar olduğu gibi çizilir —
  // uydurma ofset yok.
  const leveled = typeof feed.leveler?.level === "function" ? feed.leveler.level(points) : points;
  // Gürültü tabanı HAM listeden (seviyelemeden önce) ölçülür.
  const noise = noiseFloor(points);
  surface?.draw?.(
    leveled,
    window.frame
      ? { frame: window.frame, source: frameSource || "measured", noise, facing }
      : { frame: null, source: "operator", noise, facing },
  );
  render?.();
  return { drawn: true, reason: "live", points: points.length, frame: window.frame };
}
