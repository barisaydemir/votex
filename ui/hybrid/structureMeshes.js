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
  water: 0x5ec8e0,    // Açık mavi (olası su — ELIC yapı dökümüyle aynı ton)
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
  const sign = Number(det?.sign);
  if (Number.isFinite(sign)) {
    if (sign < 0) return ANOMALY_SIGN_COLORS.negative;
    if (sign > 0) return ANOMALY_SIGN_COLORS.positive;
  }
  return STRUCTURE_COLORS[det?.type] || 0xffffff;
}

/** Türe göre GÖSTERİM yüksekliği (m) — ölçüm değil. */
export const NOMINAL_HEIGHT_M = {
  grave: 0.5,
  chest: 0.45,
  tombRoom: 1.8,
  tunnel: 2,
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

/** Tünel koridor çerçevesi: uçlar varsa onlar, yoksa ölçülen boy. */
export function tunnelFrame({ x0, z0, x1, z1, widthM, lengthM }) {
  const finite = [x0, z0, x1, z1].every((v) => Number.isFinite(Number(v)));
  if (finite) {
    const dx = Number(x1) - Number(x0);
    const dz = Number(z1) - Number(z0);
    const len = Math.hypot(dx, dz);
    return {
      ax: Number(x0),
      az: Number(z0),
      len: Math.max(len, 0.45),
      angle: Math.atan2(dz, dx),
      fromSegment: true,
    };
  }
  const len = Math.max(span(lengthM, span(widthM, 1.2) * 2), 0.45);
  return { ax: 0, az: 0, len, angle: 0, fromSegment: false };
}

/** Tünel: D-kemer gövdesi (taban düz) — ölçülen genişlik ve uzunlukla. */
export function buildTunnelVault({ widthM, lengthM, heightM, x0, z0, x1, z1, material }) {
  const w = span(widthM, 2);
  const frame = tunnelFrame({ x0, z0, x1, z1, widthM: w, lengthM });
  const { heightM: h } = nominalHeightFor("tunnel", { heightM, widthM: w, lengthM });
  const shape = unitVaultShape(w / 2, h);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: frame.len,
    bevelEnabled: false,
    curveSegments: 24,
    steps: Math.max(1, Math.floor(frame.len / 1.5)),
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

  group.position.set(frame.ax + Math.cos(frame.angle) * frame.len * 0.5, 0, frame.az + Math.sin(frame.angle) * frame.len * 0.5);
  // Extrude +Z boyunca gider; segment yönüne çevirmek için Y ekseni
  // döndürmesi π/2 − açıdır (+Z → (sin θ, 0, cos θ)).
  group.rotation.y = Math.PI / 2 - frame.angle;
  group.userData.vault = { widthM: w, heightM: h, lengthM: frame.len, fromSegment: frame.fromSegment };
  return group;
}

/** Mezar: alçak, yuvarlatılmış dikdörtgen çukur + kapak çizgisi. */
function buildGrave({ widthM, lengthM, heightM, material }) {
  const w = span(widthM, 2);
  const l = span(lengthM, 0.7);
  const { heightM: h } = nominalHeightFor("grave", { heightM, widthM: w, lengthM: l });
  const group = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, l, 2, Math.min(0.08, h * 0.3)), material);
  group.add(body);
  // Kapak çizgisi: mezarı "kutu"dan ayıran tek çizgi (dekoratif ışık yok).
  const seam = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.94, 0.02, l * 0.94),
    new THREE.MeshBasicMaterial({
      color: material?.color ?? 0xffffff,
      transparent: true,
      opacity: 0.35,
    }),
  );
  seam.position.y = h * 0.5;
  group.add(seam);
  return group;
}

/** Sandık: yuvarlatılmış kutu + iki kuşak çizgisi. */
function buildChest({ widthM, lengthM, heightM, material }) {
  const w = span(widthM, 1);
  const l = span(lengthM, 0.5);
  const { heightM: h } = nominalHeightFor("chest", { heightM, widthM: w, lengthM: l });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new RoundedBoxGeometry(w, h, l, 2, Math.min(0.05, h * 0.25)), material));
  const bandMat = new THREE.MeshBasicMaterial({
    color: material?.color ?? 0xffffff,
    transparent: true,
    opacity: 0.4,
  });
  for (const t of [-0.28, 0.28]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(w * 0.06, h * 1.01, l * 0.98), bandMat);
    band.position.x = w * t;
    group.add(band);
  }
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
  const geo = new THREE.LatheGeometry(profile, 20);
  geo.translate(0, -h / 2, 0);
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geo, material));
  return group;
}

/** Oda-mezar: duvarlar + taban (üstü açık) — ölçülen ayak izi kadar. */
function buildTombRoom({ widthM, lengthM, heightM, material }) {
  const w = span(widthM, 3);
  const l = span(lengthM, 3);
  const { heightM: h } = nominalHeightFor("tombRoom", { heightM, widthM: w, lengthM: l });
  const wall = Math.min(0.18, Math.max(0.08, Math.min(w, l) * 0.05));
  const group = new THREE.Group();
  const walls = [
    { geo: new THREE.BoxGeometry(w, h, wall), x: 0, z: -l / 2 + wall / 2 },
    { geo: new THREE.BoxGeometry(w, h, wall), x: 0, z: l / 2 - wall / 2 },
    { geo: new THREE.BoxGeometry(wall, h, l), x: -w / 2 + wall / 2, z: 0 },
    { geo: new THREE.BoxGeometry(wall, h, l), x: w / 2 - wall / 2, z: 0 },
  ];
  // ÇAPA = GÖVDENİN MERKEZİ (2026-11-17): duvarlar `−h/2`de dururken odanın
  // TAMAMI çapanın altında kalıyordu (aşağı sarkan gövde). Diğer tüm biçimler
  // gibi merkezlenir → çapadan en fazla h/2 aşağı iner; ölçü değişmez.
  for (const spec of walls) {
    const mesh = new THREE.Mesh(spec.geo, material);
    mesh.position.set(spec.x, 0, spec.z);
    group.add(mesh);
  }
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, wall, l), material);
  floor.position.y = -h / 2 + wall / 2;
  group.add(floor);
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
    const unit = new THREE.IcosahedronGeometry(1, 1);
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
          10,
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
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(Math.max(r, 0.12), 0), material);
    core.scale.set(1, h / Math.max(r * 2, 0.01), 1);
    group.add(core);
    return group;
  }

  if (metalClass === METAL_CLASS.OXIDIZED) {
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(Math.max(r * 0.75, 0.1), 1), material);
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
    const halo = new THREE.Mesh(new THREE.SphereGeometry(haloR, 16, 12), haloMat);
    halo.scale.set(1, Math.max(0.35, h / (haloR * 2)), 1);
    group.add(halo);
    return group;
  }

  const core = new THREE.Mesh(new RoundedBoxGeometry(w, h, l, 2, 0.05), material);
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
  } else if (shape === "tombRoom") {
    object = buildTombRoom({ ...dims, material: mat });
  } else if (shape === "metal") {
    object = buildMetal({ ...dims, material: mat, metalClass, metalSpread, independent });
  } else {
    const w = span(widthM, 1.2);
    const l = span(lengthM, w);
    const h = nominalHeightFor("unknown", dims).heightM;
    object = new THREE.Mesh(new RoundedBoxGeometry(w, h, l, 2, 0.04), mat);
  }
  const height = nominalHeightFor(shape === "tunnel" ? "tunnel" : shape, dims);
  object.userData = {
    ...(object.userData || {}),
    shape,
    heightMeasured: height.measured,
    independent: independent === true,
  };
  return object;
}
