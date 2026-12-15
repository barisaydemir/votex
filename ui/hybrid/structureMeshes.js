/**
 * structureMeshes.js — HİBRİT sahnesinde tespitin TÜRÜNE göre gövde.
 *
 * Neden: her tespit düz kutu çiziliyordu; tünel tünele, mezar mezara
 * benzemiyordu. Buradaki her gövde ÖLÇÜLEN ayak izinden kurulur
 * (`widthM`/`lengthM`, tünelde `x0,z0→x1,z1` uçları) — ölçü banda uysun diye
 * ESNETİLMEZ. Ölçülmeyen tek eksen YÜKSEKLİKTİR: tespit yüksekliği taşımıyor,
 * bu yüzden `nominalHeightFor` türe göre gösterim yüksekliği verir ve gövde
 * `userData.heightMeasured = false` ile bunu söyler (künye/rapor uydurmaz).
 *
 * Kemer profili TEK kaynaktan gelir (`ui/viewer/vaultProfile.js`): legacy ELIC
 * tüneli ile HİBRİT tüneli aynı D-kesiti çizer.
 */

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { breachSpec, reliefSpec, tunnelCollapseSpec, tunnelDebrisSpec } from "./structureDefects.js";

import { unitVaultShape } from "../viewer/vaultProfile.js";
import { METAL_CLASS } from "./metalSignature.js";

/**
 * Yapı renkleri — HİBRİT dünyasının TEK paleti.
 *
 * Gövde kurucusu ile onu çizen her yer (HİBRİT sahnesi, CANLI 3D analiz
 * gövdeleri) buradan okur: aynı tür her yüzeyde aynı renktir, ikinci bir
 * palet yazılmaz.
 */
export const STRUCTURE_COLORS = Object.freeze({
  chamber: 0x4a9eff,  // Mavi
  tunnel: 0x00d4aa,   // Camgöbeği
  metal: 0xff4444,    // Kırmızı
  // Boşluk MAVİ çizilir (operatör isteği): odanın açık mavisinden daha doygun
  // bir ton — iki sınıf yan yana geldiğinde ayırt edilir. Gri-mavi ton
  // boşluğu "soluk/ikincil" gösteriyordu.
  void: 0x1f5eff,     // Doygun mavi (küçük boşluk)
  // YAPI DEĞİL: doğrulanmamış düşük alan ayak izi. Gri = "manyetik iz";
  // mavi/mor bir oda/boşluk iddiası olurdu (0.4.862).
  trace: 0x8a94a6,
  // BİNA GÖVDESİ: simetrik ayak izli metal bölge. Kırmızı metal gövdesinden
  // ayrılır (yeşil-sarı ton): hangi gövdenin "bina" okunduğu renkten bellidir.
  building: 0xd6c45a,
  water: 0x5ec8e0,    // Açık mavi (olası su — ELIC yapı dökümüyle aynı ton)
  // DİKEY YAPI (kuyu): kendi tonu. Negatif kutupta gövde yine MAVİdir
  // (`detectionBodyColor` önce işareti okur); bu ton işaretsiz kayıtta kalır.
  shaft: 0x22c3a6,
  // DİKEY METAL (donatı/boru): metal ailesiyle aynı kırmızı — sınıf metal,
  // biçim dikey. İşaret varsa yine kutupluluk rengi önce gelir.
  column: 0xff4444,
  hint_consensus: 0x9b5cf6, // Mor (konsensüs)
  hint_image: 0xf59e0b,     // Altın (sadece image)
  hint_csv: 0x3b82f6,       // Mavi (sadece CSV)
});

/**
 * ÖLÇÜLEN kutupluluk renkleri — operatör kuralı: negatif veri MAVİ, pozitif KIRMIZI.
 *
 * Kaynak: tespitin geldiği kümenin z-skor işareti (`structureTiers` → `det.sign`:
 * `-1` = düşük/negatif bölge, `+1` = yüksek/pozitif tepe). Tür renkleri
 * (`STRUCTURE_COLORS`) sınıfın dilidir (boşluk/tünel/oda/metal); bu iki renk ise
 * "alan aşağı mı yukarı mı saptı" sorusunun cevabıdır ve tür ne olursa olsun
 * aynı kalır.
 */
export const ANOMALY_SIGN_COLORS = Object.freeze({
  negative: STRUCTURE_COLORS.void,  // 0x1f5eff — doygun MAVİ
  positive: STRUCTURE_COLORS.metal, // 0xff4444 — KIRMIZI
});

/**
 * Gövde rengi TEK kural: kutupluluk varsa o, yoksa tür rengi.
 *
 * `sign` ÖLÇÜLMÜŞ bir alandır; eski/elle kurulmuş kayıtta yoktur ve o zaman renk
 * UYDURULMAZ — kaydın tür rengi kalır. `Number(null) = 0` tuzağı: imzasız kayıt
 * "0" sayılıp negatif/pozitif diye boyanmaz (0 hiçbir dala girmez, tür rengine
 * düşer).
 *
 * @param {{sign?:number, type?:string}} [det]
 * @returns {number} three.js renk (hex)
 */
export function detectionBodyColor(det) {
  // MANYETİK İZ rengi kutup/tür renginden ÖNCE gelir: düşük alan olsa da
  // "boşluk" mavisiyle çizilmez (çizim yapı iddiası kurmaz).
  if (det?.trace === true || String(det?.type) === "trace") return STRUCTURE_COLORS.trace;
  // BİNA: simetrik metal bölge kendi tonuyla çizilir (kırmızı metal gövdesinden
  // ayrılsın; operatör biçimi renkten de okur).
  if (String(det?.shape) === "building") return STRUCTURE_COLORS.building;
  const sign = Number(det?.sign);
  if (Number.isFinite(sign)) {
    if (sign < 0) return ANOMALY_SIGN_COLORS.negative;
    if (sign > 0) return ANOMALY_SIGN_COLORS.positive;
  }
  return STRUCTURE_COLORS[det?.type] || 0xffffff;
}

/**
 * GÖVDE ÇÖZÜNÜRLÜĞÜ — TEK yer (operatör: "bulunan obje yeterince ayrıntı
 * içermiyor, 3D çizimi daha yüksek çözünürlüklü olabilir").
 *
 * Ölçü DEĞİLDİR: yalnız yüzey/pürüzsüzlük çözünürlüğü. Eski değerler kutuları
 * 2 bölmeyle, küreleri 16×12'yle, kemer profillerini 24 yayla çiziyordu —
 * yakın planda köşeler kırık, eğriler çok yüzlü görünüyordu. Bu değerler
 * ölçülen en/boy/yüksekliği DEĞİŞTİRMEZ (gövde yine ölçülen ayak izine oturur).
 */
export const STRUCTURE_DETAIL = Object.freeze({
  /** Yuvarlatılmış kutu bölmesi (köşe yayı bu sayıyla örülür). */
  boxSegments: 4,
  /** Küre (hale) enlem/boylam dilimi. */
  sphereWidthSegments: 32,
  sphereHeightSegments: 24,
  /** Taban yayı dilimi (bağımsız kırmızı halkası). */
  ringSegments: 28,
  /** Küp/pithos döner profili. */
  latheSegments: 48,
  /** Tünel D-kemer profili yayı. */
  vaultCurveSegments: 48,
  /** Tünel gövdesi boyunca kesit aralığı (m) — küçük = daha pürüzsüz eğri. */
  vaultStepM: 0.75,
  /** Octahedron/ikosahedron alt bölme kademesi. */
  polyDetail: 2,
});

/** Türe göre GÖSTERİM yüksekliği (m) — ölçüm değil. */
export const NOMINAL_HEIGHT_M = {
  grave: 0.5,
  chest: 0.45,
  tombRoom: 1.8,
  tunnel: 2,
  // Kuyu: derinlik ÖLÇÜLMEMİŞSE gösterim yüksekliği (ölçü değil).
  shaft: 3,
  // Dikey metal: derinlik ölçülmezse gösterim yüksekliği (ölçü değil).
  column: 3,
  // Bina: tek kat yüksekliği (gösterim; ölçü DEĞİL). Kısa kenarla sınırlıdır.
  building: 3,
  unknown: 0.5,
};

/**
 * Küçük ayak izli gövdenin gösterim yüksekliği sınırı.
 *
 * Yükseklik ÖLÇÜLMÜYOR; türe göre nominal değer veriliyor. Sabit 0,3 m taban,
 * canlı ızgarada 0,1 × 0,3 m'lik bir tespiti 3 kat dikey bir sütuna çeviriyordu
 * (operatör: "dik ve dar"). Bu yüzden gövdeler kısa ÖLÇÜLEN kenarın 1,5
 * katından yüksek çizilmez; taban yine görünür kalır (0,12 m).
 *
 * 2026-11-17 (gerçek kayıt ölçümü): istisna KALDIRILDI — tünel/oda da aynı
 * sınıra tabidir. 1 m geniş bir tünel 2 m yüksekliğiyle (h/kısa = 2) "dar ve
 * dik" görünüyordu; kemer biçimi korunur, yükseklik ölçüyle orantılanır.
 *
 * Ölçülen `widthM`/`lengthM` DEĞİŞMEZ; bu yalnız gösterim yüksekliğidir.
 * Tünel/oda gibi mimari biçimler kendi tür yüksekliğini korur.
 */
export const NOMINAL_HEIGHT_MIN_M = 0.12;
export const NOMINAL_HEIGHT_ASPECT = 1.5;

/** Kompakt gövde için kısa kenardan türeyen yükseklik tavanı. */
function compactHeightCap(w, l) {
  return Math.max(NOMINAL_HEIGHT_MIN_M, Math.min(w, l) * NOMINAL_HEIGHT_ASPECT);
}

/**
 * Gövde yüksekliği: ölçülen yükseklik varsa o, yoksa türe göre nominal.
 * @returns {{heightM:number, measured:boolean}}
 */
export function nominalHeightFor(shape, { heightM = null, widthM = null, lengthM = null } = {}) {
  const given = Number(heightM);
  if (Number.isFinite(given) && given > 0) return { heightM: given, measured: true };
  const w = Number(widthM) > 0 ? Number(widthM) : 1;
  const l = Number(lengthM) > 0 ? Number(lengthM) : w;
  const cap = compactHeightCap(w, l);
  if (shape === "jar") {
    // Küp/pithos: gövde çapı kadar, hafif uzun boyun payı.
    return { heightM: Math.min(0.95, Math.max(0.45, Math.max(w, l) * 1.05), cap), measured: false };
  }
  if (shape === "metal") {
    return { heightM: Math.min(1.2, Math.max(NOMINAL_HEIGHT_MIN_M, Math.max(w, l) * 0.6), cap), measured: false };
  }
  const nominal = NOMINAL_HEIGHT_M[shape] ?? NOMINAL_HEIGHT_M.unknown;
  // TEK sınır: mimari biçim de kısa ölçülen kenarın 1,5 katını aşmaz. Yükseklik
  // zaten ölçüm değil gösterimdir; sınır ölçüyü DEĞİŞTİRMEZ (en/boy aynen kalır).
  return { heightM: Math.min(nominal, cap), measured: false };
}

/** Ölçülen kenar (m); okunamıyorsa en küçük obje kenarı. */
function span(value, fallback = 1.2) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Tünel koridor çerçevesi: uçlar YÖN/merkez verir, ÖLÇÜLEN BOY uzunluğu verir.
 *
 * Kök neden (0.4.660, gerçek kayıtta ölçüldü): tespitin `lengthM`si kümenin
 * hücre MERKEZLERİ aralığı + BİR HÜCRE ADIMIDIR (`structureTiers`:
 * `spanYm + cellStepL`); `x0..z1` uçları ise yalnız hücre merkezleridir. Gövde
 * uçlara oturtulunca ölçülen ayak izi bir hücre adımı KISA çiziliyordu
 * (1,78 m gövde · 2,22 m ayak izi). Uzunluk artık ölçülen boydur; uçlar yönü
 * ve merkezi verir — ölçü esnetilmez, eksik çizim düzeltilir.
 */
export function tunnelFrame({ x0, z0, x1, z1, widthM, lengthM }) {
  const finite = [x0, z0, x1, z1].every((v) => Number.isFinite(Number(v)));
  const measured = Number(lengthM) > 0 ? Number(lengthM) : null;
  if (finite) {
    const dx = Number(x1) - Number(x0);
    const dz = Number(z1) - Number(z0);
    const segment = Math.hypot(dx, dz);
    return {
      cx: (Number(x0) + Number(x1)) / 2,
      cz: (Number(z0) + Number(z1)) / 2,
      len: Math.max(measured ?? segment, 0.45),
      segmentLen: segment,
      angle: Math.atan2(dz, dx),
      fromSegment: true,
    };
  }
  const len = Math.max(measured ?? span(lengthM, span(widthM, 1.2) * 2), 0.45);
  return { cx: 0, cz: 0, len, segmentLen: null, angle: 0, fromSegment: false };
}

/**
 * Tünel: D-kemer gövdesi (taban düz) — ölçülen genişlik ve uzunlukla.
 *
 * EKSEN-FARKINDA ÖLÇÜ (0.4.660): `widthM`/`lengthM` EKSEN yayılımlarıdır (X ve
 * Z). Tünelde BOY koridor ekseni boyunca olan yayılımdır, KESİT ise dik olan.
 * Eskiden kesit hep `widthM`, boy hep `lengthM` sayılıyordu: yatay tünelde
 * ikisi ters düşüyor, gövde ölçülen ayak izinden farklı (kesiti boy kadar,
 * boyu kesit kadar) çiziliyordu.
 */
export function buildTunnelVault({ widthM, lengthM, heightM, x0, z0, x1, z1, material }) {
  const finite = [x0, z0, x1, z1].every((v) => Number.isFinite(Number(v)));
  const horizontal = finite
    ? Math.abs(Number(x1) - Number(x0)) >= Math.abs(Number(z1) - Number(z0))
    : true;
  let alongM = lengthM;
  let crossM = widthM;
  if (finite) {
    alongM = horizontal ? widthM : lengthM;
    crossM = horizontal ? lengthM : widthM;
  } else {
    // Uç yoksa eksen bilinmiyor: uzun ölçü koridor boyu, kısa ölçü kesittir
    // (eski davranış `lengthM`yi boy sayıyordu; 8 × 4 bir alanda ters düşerdi).
    const a = Number(widthM);
    const b = Number(lengthM);
    if (Number.isFinite(a) && a > 0 && Number.isFinite(b) && b > 0) {
      alongM = Math.max(a, b);
      crossM = Math.min(a, b);
    }
  }
  const w = span(crossM, 2);
  const frame = tunnelFrame({ x0, z0, x1, z1, widthM: w, lengthM: alongM });
  const { heightM: h } = nominalHeightFor("tunnel", { heightM, widthM: w, lengthM: alongM });
  const shape = unitVaultShape(w / 2, h);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: frame.len,
    bevelEnabled: false,
    curveSegments: STRUCTURE_DETAIL.vaultCurveSegments,
    steps: Math.max(1, Math.floor(frame.len / STRUCTURE_DETAIL.vaultStepM)),
  });
  geo.translate(0, 0, -frame.len / 2);

  const group = new THREE.Group();
  const shell = new THREE.Mesh(geo, material);
  shell.position.y = -h / 2; // taban zemine otursun
  group.add(shell);

  const edge = new THREE.LineSegments(
    new THREE.EdgesGeometry(geo, 30),
    new THREE.LineBasicMaterial({
      color: material?.color ?? 0x4ec0d4,
      transparent: true,
      opacity: 0.55,
    }),
  );
  edge.position.y = -h / 2;
  group.add(edge);

  // TÜNEL İÇİ DÖKÜNTÜ (yapısal bozulma): moloz parçaları tabanda, ölçülen
  // uzunluk boyunca deterministik yerleşir (`structureDefects.tunnelDebrisSpec`).
  // Ayak izi BÜYÜMEZ: parçalar kemerin içinde kalır.
  const debris = tunnelDebrisSpec({ widthM: w, lengthM: frame.len, heightM: h });
  if (debris?.length) {
    const base = material?.color ? new THREE.Color(material.color) : new THREE.Color(0x4ec0d4);
    const debrisMat = new THREE.MeshBasicMaterial({
      color: base.clone().multiplyScalar(0.45),
      transparent: true,
      opacity: 0.85,
    });
    for (const piece of debris) {
      const chunk = new THREE.Mesh(new THREE.IcosahedronGeometry(piece.r, 1), debrisMat);
      chunk.position.set(piece.side, -h / 2 + piece.r * 0.9, piece.along * frame.len);
      chunk.rotation.y = piece.along * 3;
      chunk.userData.debris = true;
      group.add(chunk);
    }
  }

  // TAVAN GÖÇÜĞÜ: kemerin iç yüzeyine oturan koyu oyuklar (yapı bozulması).
  // Tepe ÖLÇÜLEN yüksekliği aşmaz (merkez `h/2 − r`).
  for (const patch of tunnelCollapseSpec({ widthM: w, lengthM: frame.len, heightM: h }) || []) {
    const hole = new THREE.Mesh(
      new THREE.IcosahedronGeometry(patch.r, 1),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x0b1418),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    hole.position.set(0, h / 2 - patch.r, patch.along * frame.len);
    hole.scale.set(1, 0.6, 1.25);
    hole.userData.relief = "collapse";
    group.add(hole);
  }

  // MERKEZ uçların ortasıdır: ölçülen boy uçların iki yanına eşit taşar
  // (uçlardan tek yana büyütmek gövdeyi ayak izinden kaydırırdı).
  group.position.set(frame.cx, 0, frame.cz);
  // Extrude +Z boyunca gider; segment yönüne çevirmek için Y ekseni
  // döndürmesi π/2 − açıdır (+Z → (sin θ, 0, cos θ)).
  group.rotation.y = Math.PI / 2 - frame.angle;
  group.userData.vault = {
    widthM: w,
    heightM: h,
    lengthM: frame.len,
    segmentLengthM: frame.segmentLen,
    fromSegment: frame.fromSegment,
  };
  return group;
}

/**
 * Yüzey kusurlarını gövdeye ekle (girinti + çıkıntı).
 *
 * Konumlar `structureDefects.reliefSpec`ten gelir (deterministik, ölçüden
 * türetilmiş); burada ikinci bir kusur kuralı YOK. Çekirdek gövde `shrinkM`
 * kadar küçültülmüş olduğu için çıkıntılar ölçülen zarfı AŞMAZ.
 */
function applyRelief(group, relief, material) {
  if (!relief) return 0;
  let added = 0;
  for (const bump of relief.bumps) {
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(bump.r, 1),
      material,
    );
    mesh.position.set(bump.x, bump.y, bump.z);
    mesh.userData.relief = "bump";
    group.add(mesh);
    added += 1;
  }
  // Girinti: gövde içine gömülü koyu oyuk — okunur "delik", ölçü değişmez.
  const base = material?.color ? new THREE.Color(material.color) : new THREE.Color(0x8899aa);
  const dentMat = new THREE.MeshBasicMaterial({
    color: base.clone().multiplyScalar(0.35),
    transparent: true,
    opacity: Math.min(0.85, (material?.opacity ?? 0.6) + 0.2),
    depthWrite: false,
  });
  for (const dent of relief.dents) {
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(dent.r, 1), dentMat);
    mesh.position.set(dent.x, dent.y, dent.z);
    mesh.userData.relief = "dent";
    group.add(mesh);
    added += 1;
  }
  return added;
}

/** Mezar: alçak, yuvarlatılmış dikdörtgen çukur + kapak çizgisi + yüzey kusurları. */
function buildGrave({ widthM, lengthM, heightM, material }) {
  const w = span(widthM, 2);
  const l = span(lengthM, 0.7);
  const { heightM: h } = nominalHeightFor("grave", { heightM, widthM: w, lengthM: l });
  const relief = reliefSpec({ shape: "grave", widthM: w, lengthM: l, heightM: h });
  const s = relief?.shrinkM ?? 0;
  const cw = Math.max(w - 2 * s, w * 0.5);
  const cl = Math.max(l - 2 * s, l * 0.5);
  const ch = Math.max(h - 2 * s, h * 0.5);
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(cw, ch, cl, STRUCTURE_DETAIL.boxSegments, Math.min(0.08, ch * 0.3, cw * 0.5, cl * 0.5)),
    material,
  );
  group.add(body);
  // Kapak çizgisi: mezarı "kutu"dan ayıran tek çizgi (dekoratif ışık yok).
  const seam = new THREE.Mesh(
    new THREE.BoxGeometry(cw * 0.94, 0.02, cl * 0.94),
    new THREE.MeshBasicMaterial({
      color: material?.color ?? 0xffffff,
      transparent: true,
      opacity: 0.35,
    }),
  );
  seam.position.y = ch * 0.5;
  group.add(seam);
  applyRelief(group, relief, material);
  return group;
}

/** Sandık: yuvarlatılmış kutu + iki kuşak çizgisi + yüzey kusurları. */
function buildChest({ widthM, lengthM, heightM, material }) {
  const w = span(widthM, 1);
  const l = span(lengthM, 0.5);
  const { heightM: h } = nominalHeightFor("chest", { heightM, widthM: w, lengthM: l });
  const relief = reliefSpec({ shape: "chest", widthM: w, lengthM: l, heightM: h });
  const s = relief?.shrinkM ?? 0;
  const cw = Math.max(w - 2 * s, w * 0.5);
  const cl = Math.max(l - 2 * s, l * 0.5);
  const ch = Math.max(h - 2 * s, h * 0.5);
  const group = new THREE.Group();
  group.add(new THREE.Mesh(
    new RoundedBoxGeometry(cw, ch, cl, STRUCTURE_DETAIL.boxSegments, Math.min(0.05, ch * 0.25, cw * 0.5, cl * 0.5)),
    material,
  ));
  const bandMat = new THREE.MeshBasicMaterial({
    color: material?.color ?? 0xffffff,
    transparent: true,
    opacity: 0.4,
  });
  for (const t of [-0.28, 0.28]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.06, ch * 1.01, cl * 0.98), bandMat);
    band.position.x = cw * t;
    group.add(band);
  }
  applyRelief(group, relief, material);
  return group;
}

/** Küp/pithos: gövde + boyun (döner profil) — çap ölçülen kenardan. */
function buildJar({ widthM, lengthM, heightM, material }) {
  const w = span(widthM, 0.7);
  const l = span(lengthM, w);
  const radius = Math.min(w, l) / 2;
  const { heightM: h } = nominalHeightFor("jar", { heightM, widthM: w, lengthM: l });
  const profile = [];
  profile.push(new THREE.Vector2(radius * 0.35, 0)); // taban
  profile.push(new THREE.Vector2(radius * 0.75, h * 0.16));
  profile.push(new THREE.Vector2(radius, h * 0.45));
  profile.push(new THREE.Vector2(radius * 0.92, h * 0.68));
  profile.push(new THREE.Vector2(radius * 0.55, h * 0.84));
  profile.push(new THREE.Vector2(radius * 0.42, h)); // ağız
  const geo = new THREE.LatheGeometry(profile, STRUCTURE_DETAIL.latheSegments);
  geo.translate(0, -h / 2, 0);
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geo, material));
  return group;
}

/**
 * Oda-mezar: duvarlar + taban (üstü açık), bir duvarda YAPISAL BOZULMA.
 *
 * Delik (açıklık) `structureDefects.breachSpec`ten gelir: duvar iki parçaya
 * ayrılır, üstünde lento kalır ve ağızda moloz durur — "içindeki boşluk/delik
 * yapısal bozulma gibi" okunur. Duvar uçları ve dolayısıyla ÖLÇÜLEN ayak izi
 * DEĞİŞMEZ; açıklığın yeri/boyu deterministik gösterim oranıdır.
 */
/**
 * DİKEY METAL (donatı/boru): YÜZEYDEN (y=0) aşağı inen ince çubuk.
 *
 * Boy ÖLÇÜLEN model derinliğidir; ayak izi ölçüsü DEĞİŞMEZ (çubuk kesiti
 * ölçülen kompakt alanın içine düşer). Dikey okunsun diye yüzey bileziği +
 * ölçülen derinlikte taban halkası çizilir. Ölçü yoksa gösterim yüksekliği.
 *
 * SINIR: derinlik model derinliğidir; gövdenin yüzeyden oraya KESİNTİSİZ
 * gittiği varsayımdır (katman verisi yok). Uzunluk iddiası ölçülen derinliktir.
 */
function buildColumn({ widthM, lengthM, heightM, depthM, material }) {
  const w = span(widthM, 0.4);
  const l = span(lengthM, w);
  const given = Number(depthM) > 0 ? Number(depthM) : null;
  const { heightM: nominalH } = nominalHeightFor("column", { heightM, widthM: w, lengthM: l });
  const depth = Math.max(0.5, given ?? nominalH);
  // Kesit: ölçülen ayak izinin içinde kalan ince çubuk (yarıçap ≤ kısa kenar/2).
  const radius = Math.max(0.06, Math.min(w, l) / 2 * 0.55);
  const color = material?.color ?? STRUCTURE_COLORS.column;
  const group = new THREE.Group();
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, depth, STRUCTURE_DETAIL.sphereWidthSegments, 1, false),
    material,
  );
  rod.name = "column-rod";
  rod.position.y = -depth / 2;
  group.add(rod);
  // YÜZEY BİLEZİĞİ: çubuğun zeminden çıktığı yer (ağız).
  const collar = new THREE.Mesh(
    new THREE.RingGeometry(radius * 1.15, radius * 1.85, STRUCTURE_DETAIL.ringSegments),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  collar.name = "column-collar";
  collar.rotation.x = -Math.PI / 2;
  group.add(collar);
  // ÖLÇÜLEN DERİNLİK HALKASI: çubuğun bittiği kot (uydurma boy yok).
  const base = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.9, radius * 1.5, STRUCTURE_DETAIL.ringSegments),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.6,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  base.name = "column-base";
  base.rotation.x = -Math.PI / 2;
  base.position.y = -depth;
  group.add(base);
  group.userData = { ...(group.userData || {}), depthM: given, columnDepthM: depth };
  return group;
}

/**
 * BİNA GÖVDESİ — ölçülen SİMETRİK ayak izinin iki kademeli simetrik kütlesi.
 *
 * Neden (operatör, 2026-12-12): büyük metal bölgeler küre/oktahedron olarak
 * çizildiğinde "tünel/boru" gibi okunuyordu. Burada ayak izi ÖLÇÜLENDİR (w × l,
 * esnetilmez); gövde aynı merkez üzerinde simetrik iki kademe + düz damlardır.
 * Yükseklik ÖLÇÜLMÜYOR (`heightMeasured:false`, nominal tek kat).
 */
function buildBuilding({ widthM, lengthM, heightM, material }) {
  const w = span(widthM, 4);
  const l = span(lengthM, w);
  const { heightM: h } = nominalHeightFor("building", { heightM, widthM: w, lengthM: l });
  const group = new THREE.Group();
  const geo = STRUCTURE_DETAIL.boxSegments;
  // Alt kademe: TAM ayak izi (ölçü).
  const baseH = h * 0.62;
  const base = new THREE.Mesh(new RoundedBoxGeometry(w, baseH, l, geo, Math.min(0.06, baseH * 0.3)), material);
  base.name = "building-base";
  base.position.y = -baseH / 2;
  group.add(base);
  // Üst kademe: aynı merkezde %62 ayak izi, simetri korunur.
  const topW = w * 0.62;
  const topL = l * 0.62;
  const topH = h - baseH;
  const top = new THREE.Mesh(new RoundedBoxGeometry(topW, topH, topL, geo, Math.min(0.05, topH * 0.3)), material);
  top.name = "building-top";
  top.position.y = -baseH - topH / 2;
  group.add(top);
  // DÜZ DAM + simetri çizgisi: kütleyi "bina" diye okutur, tünel izlenimi vermez.
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(topW * 1.04, 0.03, topL * 1.04),
    new THREE.MeshStandardMaterial({ color: material?.color ?? STRUCTURE_COLORS.building, transparent: true, opacity: 0.75 }),
  );
  roof.name = "building-roof";
  roof.position.y = -h;
  group.add(roof);
  group.userData = { ...(group.userData || {}), heightM: h, heightMeasured: false, vertical: false, building: true };
  return group;
}

function buildShaft({ widthM, lengthM, heightM, depthM, material }) {
  const w = span(widthM, 1.2);
  const l = span(lengthM, w);
  const given = Number(depthM) > 0 ? Number(depthM) : null;
  const { heightM: nominalH } = nominalHeightFor("shaft", { heightM, widthM: w, lengthM: l });
  const depth = Math.max(0.35, given ?? nominalH);
  const radius = Math.max(0.2, Math.min(w, l) / 2);
  const group = new THREE.Group();
  // Gövde: açık silindir, ÜSTÜ yüzeyde (y=0), altı `-depth`.
  const geo = new THREE.CylinderGeometry(
    radius, radius * 0.92, depth,
    STRUCTURE_DETAIL.sphereWidthSegments, 1, true,
  );
  geo.translate(0, -depth / 2, 0);
  const shell = new THREE.Mesh(geo, material);
  shell.name = "shaft-shell";
  group.add(shell);
  // Ağız halkası (yüzeyde, parlak): kuyunun ağzı burada.
  const rim = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.72, radius * 1.06, STRUCTURE_DETAIL.ringSegments),
    new THREE.MeshBasicMaterial({
      color: material?.color ?? 0x22c3a6,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  rim.name = "shaft-rim";
  rim.rotation.x = -Math.PI / 2;
  group.add(rim);
  // Dikey kılavuz çizgileri: gövdenin DİKEY olduğu okunsun (dört yan).
  const edgeMat = new THREE.LineBasicMaterial({
    color: material?.color ?? 0x22c3a6,
    transparent: true,
    opacity: 0.5,
  });
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x, 0, z),
        new THREE.Vector3(x * 0.92, -depth, z * 0.92),
      ]),
      edgeMat,
    );
    line.name = `shaft-guide-${i + 1}`;
    group.add(line);
  }
  // Taban halkası: gövdenin bittiği çizgi (dip "ölçüldü" demek değil).
  const bottom = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.55, radius * 0.92, STRUCTURE_DETAIL.ringSegments),
    new THREE.MeshBasicMaterial({
      color: 0x0b1418,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  bottom.name = "shaft-bottom";
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = -depth;
  group.add(bottom);
  group.userData.shaftDepthM = Number(depth.toFixed(3));
  group.userData.shaftDepthKnown = given !== null;
  return group;
}

function buildTombRoom({ widthM, lengthM, heightM, material }) {
  const w = span(widthM, 3);
  const l = span(lengthM, 3);
  const { heightM: h } = nominalHeightFor("tombRoom", { heightM, widthM: w, lengthM: l });
  const wall = Math.min(0.18, Math.max(0.08, Math.min(w, l) * 0.05));
  const group = new THREE.Group();
  const breach = breachSpec({ shape: "tombRoom", widthM: w, lengthM: l, heightM: h });
  // Duvar tanımları: uzun eksen boyunca uçtan uca; `along` = X mi Z mi.
  const walls = [
    { id: "north", along: "x", span: w, x: 0, z: -l / 2 + wall / 2 },
    { id: "south", along: "x", span: w, x: 0, z: l / 2 - wall / 2 },
    { id: "west", along: "z", span: l, x: -w / 2 + wall / 2, z: 0 },
    { id: "east", along: "z", span: l, x: w / 2 - wall / 2, z: 0 },
  ];
  const addPiece = (along, len, at, y, height, x, z) => {
    if (!(len > 0.001) || !(height > 0.001)) return;
    const geo = along === "x"
      ? new THREE.BoxGeometry(len, height, wall)
      : new THREE.BoxGeometry(wall, height, len);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(along === "x" ? at : x, y, along === "x" ? z : at);
    group.add(mesh);
  };
  for (const spec of walls) {
    const hit = breach && breach.wall === spec.id ? breach : null;
    if (!hit) {
      addPiece(spec.along, spec.span, 0, 0, h, spec.x, spec.z);
      continue;
    }
    // Duvar iki yana ayrılır; açıklık tabandan `hit.height`e kadar boş kalır.
    const half = spec.span / 2;
    const leftLen = Math.max(0, hit.from + half);
    const rightLen = Math.max(0, half - hit.to);
    addPiece(spec.along, leftLen, -half + leftLen / 2, 0, h, spec.x, spec.z);
    addPiece(spec.along, rightLen, half - rightLen / 2, 0, h, spec.x, spec.z);
    const openingLen = Math.max(0, hit.to - hit.from);
    const lintelH = Math.max(0, h - hit.height);
    addPiece(spec.along, openingLen, (hit.from + hit.to) / 2, -h / 2 + hit.height + lintelH / 2, lintelH, spec.x, spec.z);
    // Moloz: açıklığın ağzında, tabanın hemen üstünde (ölçünün dışına çıkmaz).
    const rubbleMat = new THREE.MeshBasicMaterial({
      color: material?.color ?? 0x8899aa,
      transparent: true,
      opacity: Math.min(0.9, (material?.opacity ?? 0.6) + 0.15),
    });
    const chunk = Math.min(0.22, Math.max(0.05, Math.min(w, l) * 0.05));
    for (let i = 0; i < 3; i += 1) {
      const at = (hit.from + (hit.to - hit.from) * (0.25 + i * 0.25)) * 0.85;
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(chunk * (0.7 + i * 0.12), 0), rubbleMat);
      const inward = spec.id === "north" ? wall * 1.6 : spec.id === "south" ? -wall * 1.6 : 0;
      const sideward = spec.id === "west" ? wall * 1.6 : spec.id === "east" ? -wall * 1.6 : 0;
      if (spec.along === "x") mesh.position.set(at, -h / 2 + chunk * 0.8, spec.z + inward);
      else mesh.position.set(spec.x + sideward, -h / 2 + chunk * 0.8, at);
      mesh.userData.rubble = true;
      group.add(mesh);
    }
  }
  // ÇAPA = GÖVDENİN MERKEZİ (2026-11-17): duvarlar `−h/2`de dururken odanın
  // TAMAMI çapanın altında kalıyordu (aşağı sarkan gövde). Diğer tüm biçimler
  // gibi merkezlenir → çapadan en fazla h/2 aşağı iner; ölçü değişmez.
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, wall, l), material);
  floor.position.y = -h / 2 + wall / 2;
  group.add(floor);
  group.userData.breach = breach;
  return group;
}

/**
 * Metal: değerli metal olasılığı → kompakt, keskin gövdeli; oksitlenmiş taban
 * metal → çekirdek + ÖLÇÜLEN yayılım kadar hale kabuğu; belirsiz → çekirdek.
 * "Altın" rengi/etiketi YOK — sınıf adı ve gerekçe `metalSignature`ten gelir.
 *
 * `independent` (host'u geri çekilen kırmızı): kapalı gövde yerine AÇIK tel
 * kabuk + kesikli taban halkası — sahne, host'lu metalden ayrı bir dil kullanır.
 */
function buildMetal({ widthM, lengthM, heightM, material, metalClass, metalSpread, independent = false }) {
  const w = span(widthM, 1);
  const l = span(lengthM, w);
  const { heightM: h } = nominalHeightFor("metal", { heightM, widthM: w, lengthM: l });
  const group = new THREE.Group();
  const r = Math.min(w, l) / 2;

  if (independent) {
    // BAĞIMSIZ KIRMIZI ANOMALİ (host'u geri çekildi): kapalı gövde DEĞİL.
    // Açık tel kabuk + KESİKLİ taban halkası çizilir — sürekli halka "bir
    // yapının içinde" dilidir; kesikli halka "bağ yok" der. Ölçü esnetilmez:
    // kabuk ve halka ÖLÇÜLEN ayak izine (w × l) oturur.
    const color = material?.color ?? 0xff5a5a;
    // Tel kabuk: birim ikosahedron ÖLÇÜLEN kutuya (w × h × l) oturtulur —
    // köşe noktaları eksenlere tam değmediği için sabit yarıçap bbox'ı
    // küçültürdü; ölçü kendi geometrisinden ölçeklenir (uydurma esnetme yok).
    const unit = new THREE.IcosahedronGeometry(1, STRUCTURE_DETAIL.polyDetail);
    unit.computeBoundingBox();
    const u = unit.boundingBox.getSize(new THREE.Vector3());
    const shell = new THREE.Mesh(
      unit,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, wireframe: true }),
    );
    shell.scale.set(w / Math.max(u.x, 1e-6), h / Math.max(u.y, 1e-6), l / Math.max(u.z, 1e-6));
    group.add(shell);
    // Kesikli taban halkası: 6 yay, aralarında boşluk. Halka ELİPS'tir
    // (yarıçap w/2, z'de l/w ölçekli) — ayak izini aşmaz.
    const ringR = w / 2;
    const arcMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const arcs = 6;
    for (let i = 0; i < arcs; i += 1) {
      const arc = new THREE.Mesh(
        new THREE.RingGeometry(
          ringR * 0.86,
          ringR,
          STRUCTURE_DETAIL.ringSegments,
          1,
          (i * Math.PI * 2) / arcs + 0.18,
          (Math.PI * 2) / arcs - 0.36,
        ),
        arcMat,
      );
      arc.scale.set(1, l / Math.max(w, 1e-6), 1);
      arc.rotation.x = -Math.PI / 2;
      arc.position.y = -h / 2;
      group.add(arc);
    }
    group.userData.independent = true;
    return group;
  }

  if (metalClass === METAL_CLASS.PRECIOUS) {
    // Keskin, yönlü gövde: yayılımın yokluğunu şekil de anlatır.
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(Math.max(r, 0.12), STRUCTURE_DETAIL.polyDetail), material);
    core.scale.set(1, h / Math.max(r * 2, 0.01), 1);
    group.add(core);
    return group;
  }

  if (metalClass === METAL_CLASS.OXIDIZED) {
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(Math.max(r * 0.75, 0.1), STRUCTURE_DETAIL.polyDetail), material);
    group.add(core);
    // Hale: ÖLÇÜLEN yayılım oranıyla büyür (uydurma sabit yarıçap yok).
    const spread = Number.isFinite(Number(metalSpread)) ? Math.max(0, Number(metalSpread)) : 1;
    const haloR = Math.max(r * (1.05 + Math.min(spread, 3) * 0.45), r * 1.05);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x8a5a3a,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(haloR, STRUCTURE_DETAIL.sphereWidthSegments, STRUCTURE_DETAIL.sphereHeightSegments),
      haloMat,
    );
    halo.scale.set(1, Math.max(0.35, h / (haloR * 2)), 1);
    group.add(halo);
    return group;
  }

  const core = new THREE.Mesh(new RoundedBoxGeometry(w, h, l, STRUCTURE_DETAIL.boxSegments, 0.05), material);
  group.add(core);
  return group;
}

/**
 * Tür → gövde. Bilinmeyen tür ölçülen ayak izi kadar yuvarlatılmış kutudur.
 *
 * @returns {THREE.Object3D} `userData.heightMeasured` ve `userData.shape` yazar
 */
export function buildStructureMesh({
  shape = "unknown",
  widthM = null,
  lengthM = null,
  heightM = null,
  material = null,
  metalClass = null,
  metalSpread = null,
  independent = false,
  // DİKEY YAPI: ölçülen model derinliği (gövde boyu). Verilmezse gösterim.
  depthM = null,
  x0, z0, x1, z1,
} = {}) {
  const mat = material ?? new THREE.MeshStandardMaterial({ color: 0x8899aa, transparent: true, opacity: 0.6 });
  const dims = { widthM, lengthM, heightM };
  let object;
  if (shape === "tunnel") {
    object = buildTunnelVault({ ...dims, x0, z0, x1, z1, material: mat });
  } else if (shape === "grave") {
    object = buildGrave({ ...dims, material: mat });
  } else if (shape === "chest") {
    object = buildChest({ ...dims, material: mat });
  } else if (shape === "jar") {
    object = buildJar({ ...dims, material: mat });
  } else if (shape === "shaft") {
    object = buildShaft({ ...dims, depthM, material: mat });
  } else if (shape === "column") {
    object = buildColumn({ ...dims, depthM, material: mat });
  } else if (shape === "tombRoom") {
    object = buildTombRoom({ ...dims, material: mat });
  } else if (shape === "building") {
    object = buildBuilding({ ...dims, material: mat });
  } else if (shape === "metal") {
    object = buildMetal({ ...dims, material: mat, metalClass, metalSpread, independent });
  } else {
    const w = span(widthM, 1.2);
    const l = span(lengthM, w);
    const h = nominalHeightFor("unknown", dims).heightM;
    // Bilinmeyen tür: ölçülen kutu + yüzey kusurları (girinti/çıkıntı).
    const relief = reliefSpec({ shape: "unknown", widthM: w, lengthM: l, heightM: h });
    const s = relief?.shrinkM ?? 0;
    const cw = Math.max(w - 2 * s, w * 0.5);
    const cl = Math.max(l - 2 * s, l * 0.5);
    const ch = Math.max(h - 2 * s, h * 0.5);
    const group = new THREE.Group();
    group.add(new THREE.Mesh(
      new RoundedBoxGeometry(cw, ch, cl, STRUCTURE_DETAIL.boxSegments, Math.min(0.04, cw * 0.5, cl * 0.5, ch * 0.5)),
      mat,
    ));
    applyRelief(group, relief, mat);
    object = group;
  }
  const height = nominalHeightFor(shape === "tunnel" ? "tunnel" : shape, dims);
  // DİKEY METAL: gövde boyu ÖLÇÜLEN derinliktir (`depthM`) — nominal değil.
  const measuredVertical = shape === "column" && Number(depthM) > 0 ? Number(depthM) : null;
  object.userData = {
    ...(object.userData || {}),
    shape,
    heightM: measuredVertical ?? height.heightM,
    heightMeasured: measuredVertical !== null ? true : height.measured,
    vertical: shape === "column",
    independent: independent === true,
  };
  return object;
}
