/**
 * channelRoles.js — 12 kanallı akışın TEK kanal sözlüğü ve rol uyumu.
 *
 * Neden: 12 kanal monitörü kanalları ölçülen imzayla adlandırıyordu
 * (`channelMonitor.CHANNEL_METADATA`) ama alan eşleme ekranı yalnız `#1…#12`
 * yazıyordu. Operatörün seçtiği kanal monitörde başka bir büyüklük olduğunda
 * bunu göremiyordu; gerçek dökümde "Manyetik Bx ← #7" (monitörde Yön X) ve
 * "Konum X ← #12" (Sayaç/Değer) seçilmişti. Sonuç: radar |B| yerine sabit yön
 * vektörünü okuyor, metal anomalisi/derinlik üretmiyordu.
 *
 * Kurallar:
 *  - Kanal adları burada BİR KEZ yazılır; monitör ve eşleme ekranı buradan okur.
 *  - Uyum kontrolü YALNIZ bilinen `#N` kanalları içindir; adlı cihaz sütunları
 *    (`px`, `bx`, `data`…) hakkında bu sözlük hüküm vermez.
 *  - `#2/#3` monitörde EĞİM’dir (yerçekimi bileşenleri). Hazır profil onları
 *    konum rolüne bağlar; konum kapısı çifti reddeder ve harita tarama
 *    ızgarasından kurulur. Bu modül eğimi "konum" diye adlandırmaz.
 *  - Konum Z ve tek kanal |B| bu akışta ÖLÇÜLMEDİ; rol bağlanırsa uyarı yazılır.
 *
 * ÖLÇÜLEN KANAL HARİTASI (2026-12-15, operatörün kimlik testi pencereleri,
 * `%APPDATA%\Votex\identity\kimlik-pencereleri-*.json`, 11 koşum; rapor
 * `reports/cihaz-kimlik/kanal-haritasi-olcum.md`). Cihaz PROTON ELIC RB-I M-2 IF
 * (tek eksen manyetik prob + LIDAR V3 + THERMAL↔MAGNETIC anahtarı). #1–#9 bir
 * 9 eksenli hareket sensörü (IMU) desenidir:
 *   #1–#3  İVMEÖLÇER   — duruşta bileşke ≈ 1030–1050 (1 g, mg); çevirince
 *                        bileşenler yer değiştirir, bileşke sabit kalır.
 *   #4–#6  JİROSKOP    — duruşta ≈ 0; dönünce yüzlerce birim; cihaz kıpırdamadan
 *                        mıknatıs yaklaşınca tepki YOK (z ≈ 2). Manyetik DEĞİL.
 *   #7–#9  PUSULA      — Dünya alanı manyetometresi; bileşke ≈ 190–250 sabit.
 *   #10    MANYETİK PROB — cihaz sabitken mıknatısla Δ 13 000–15 000.
 *   #11    sabit 0.
 *   #12    LİDAR MESAFESİ — duvar testi 2026-12-15 (cihaz sabit, duvara dik):
 *                        0,5 m → 61 · 1 m → 148 · 2 m → 234 · 3 m → 376,
 *                        el kapatınca ≈ 5–30 (uzak mesafeler tahminiydi).
 *                        KALİBRASYON (A4 ile 29,7 / 59,4 / 89,1 cm, lidar
 *                        camından): #12 = 1,027 × cm + 9,0, R² 0,9992, artık
 *                        ≤ 1; şeritle 0,5 m → 61 bağımsız doğrular. Yani
 *                        mesafe(cm) ≈ #12 − 9. Derinliğe/yüksekliğe henüz
 *                        bağlanmaz (ayrı iş).
 *                        Rapor `reports/cihaz-kimlik/lidar-duvar-testi.md`.
 * Termal kanal bu kayıtlarda görülmedi (anahtar MAGNETIC konumundaydı).
 */

/** Kanal imzaları — monitör ve eşleme aynı listeyi kullanır. */
export const CHANNEL_SEMANTICS = Object.freeze([
  // #1–#3 ivmeölçer üçlüsü (ölçüldü: bileşke ≈ 1 g). #2/#3 hazır profilde
  // eğim/konum rolüne bağlı olduğu için kısa adları "Eğim" kalır.
  { id: 1, hint: "İvme 1 · ivmeölçer (#1–#3 bileşkesi ≈ 1 g)", shortHint: "İvme 1", kind: "accel_1" },
  { id: 2, hint: "İvme 2 · Eğim X (yerçekimi bileşeni)", shortHint: "Eğim X", kind: "tilt_x" },
  { id: 3, hint: "İvme 3 · Eğim Y (yerçekimi bileşeni)", shortHint: "Eğim Y", kind: "tilt_y" },
  // #4–#6 JİROSKOP (ölçüldü: duruşta 0, dönüşte sıçrar, mıknatısa tepkisiz).
  // Hazır profil onları `bx/by/bz` rol anahtarına bağlar; veri hattı bu üçlüyü
  // yalnız DÖNÜŞ SÜZGECİ için okur (`trackGrid` hareket eşiği) — |B| `#10`'dandır.
  { id: 4, hint: "Jiroskop X · dönüş hızı (durağanken ≈ 0, manyetik değil)", shortHint: "Jiroskop X", kind: "gyro_x" },
  { id: 5, hint: "Jiroskop Y · dönüş hızı (durağanken ≈ 0, manyetik değil)", shortHint: "Jiroskop Y", kind: "gyro_y" },
  { id: 6, hint: "Jiroskop Z · dönüş hızı (durağanken ≈ 0, manyetik değil)", shortHint: "Jiroskop Z", kind: "gyro_z" },
  { id: 7, hint: "Yön X · Pusula manyetometresi (Dünya alanı)", shortHint: "Yön X", kind: "heading_x" },
  { id: 8, hint: "Yön Y · Pusula manyetometresi (Dünya alanı)", shortHint: "Yön Y", kind: "heading_y" },
  { id: 9, hint: "Yön Z · Pusula manyetometresi (Dünya alanı)", shortHint: "Yön Z", kind: "heading_z" },
  // #10 = MANYETİK PROB (|B| tek kanal) — cihazın asıl dedektörü. Mıknatıs
  // testinde (cihaz sabit) tek tepki veren kanal: Δ 13 000–15 000. Boşluk ve
  // adım ızgarası |B| değerini bu kanaldan okur.
  { id: 10, hint: "Manyetik prob |B| · ana dedektör (mıknatıs testiyle ölçüldü)", shortHint: "Manyetik |B|", kind: "b_mag" },
  { id: 11, hint: "Sabit 0 / Rezerve", shortHint: "Sabit 0", kind: "constant" },
  // #12: LİDAR MESAFESİ — duvar testiyle ölçüldü ve kalibre edildi
  // (2026-12-15): mesafe(cm) ≈ #12 − 9. Veri hattına (derinlik/yükseklik)
  // henüz bağlanmaz.
  { id: 12, hint: "Lidar mesafesi · cm ≈ değer − 9 (duvar testiyle kalibre edildi, derinliğe bağlı değil)", shortHint: "Lidar", kind: "lidar" },
]);

const BY_ID = new Map(CHANNEL_SEMANTICS.map((channel) => [channel.id, channel]));

/**
 * 12 kanalın MONİTÖRLE uyumlu rol eşlemesi.
 *
 * - `bx/by/bz` rol anahtarları `#4–#6`ya bağlıdır, ama bu üçlü JİROSKOPTUR
 *   (ölçüldü). Anahtar adı kayıtlı ayarlar ve kayıt dosyaları için korunur;
 *   veri hattı üçlüyü yalnız dönüş süzgecinde okur (`MONITOR_GYRO_NOTE`).
 * - |B| `#10` (tek kanal manyetik prob, mıknatıs testiyle ölçüldü); büyüklük
 *   yalnız `#10`'dan okunur, `#4–#6`dan hypot ile hesaplanmaz.
 * - `#12` lidar mesafesi — duvar testiyle kalibre edildi (cm ≈ değer − 9);
 *   veri hattına (derinlik/yükseklik) henüz bağlanmaz.
 * - X/Y `#2/#3`: monitörde eğim; konum kapısı reddeder, harita tarama
 *   ızgarasından kurulur. Mutlak konum iddiası yoktur.
 */
export const MONITOR_ROLE_PRESET = Object.freeze({
  raw: "#1",
  x_pos: "#2",
  y_pos: "#3",
  bx: "#4",
  by: "#5",
  bz: "#6",
  b_mag: "#10",
  // TANIM ROLLERİ: veri hattını değiştirmez; monitörde kanalın ne olduğunu
  // operatörün görmesini ve 12 kanalın TAMAMINI tanımlamasını sağlar.
  tilt_x: "#2",
  tilt_y: "#3",
  heading_x: "#7",
  heading_y: "#8",
  heading_z: "#9",
  constant: "#11",
});

/** Kart/durum satırında yazılan kısa konum gerçeği. */
export const MONITOR_POSITION_NOTE =
  "#2/#3 monitörde Eğim; konum çifti değil — harita tarama ızgarasından kurulur";

/**
 * Kart/durum satırında yazılan jiroskop gerçeği: B üçlüsü rolü bu cihazda
 * manyetik vektör DEĞİLDİR, yalnız dönüş süzgecini besler.
 */
export const MONITOR_GYRO_NOTE =
  "#4–#6 jiroskop (dönüş hızı) — B üçlüsü rolü yalnız dönüş süzgecini besler; |B| #10 manyetik probdan";

/** Rol başına monitörde beklenen kanal türü. Boş dizi = ölçülmüş kanal yok. */
const EXPECTED_KINDS = Object.freeze({
  x_pos: Object.freeze(["tilt_x"]),
  y_pos: Object.freeze(["tilt_y"]),
  // 12 kanallı akışta B üçlüsü rol anahtarı jiroskopu taşır (dönüş süzgeci).
  bx: Object.freeze(["gyro_x"]),
  by: Object.freeze(["gyro_y"]),
  bz: Object.freeze(["gyro_z"]),
  b_mag: Object.freeze(["b_mag"]),
  value: Object.freeze(["value"]),
  z_pos: Object.freeze([]),
  tilt_x: Object.freeze(["tilt_x"]),
  tilt_y: Object.freeze(["tilt_y"]),
  heading_x: Object.freeze(["heading_x"]),
  heading_y: Object.freeze(["heading_y"]),
  heading_z: Object.freeze(["heading_z"]),
  lidar: Object.freeze(["lidar"]),
  constant: Object.freeze(["constant"]),
  // `raw` hazır profilde #1'e bağlı TANIM rolüdür; #1 ölçümle ivme ekseni.
  raw: Object.freeze(["raw", "accel_1"]),
});

const ROLE_WORDS = Object.freeze({
  x_pos: "Konum X",
  y_pos: "Konum Y",
  bx: "B üçlüsü X (bu cihazda jiroskop)",
  by: "B üçlüsü Y (bu cihazda jiroskop)",
  bz: "B üçlüsü Z (bu cihazda jiroskop)",
  b_mag: "Manyetik |B|",
  value: "Ölçüm değeri",
  z_pos: "Konum Z",
  tilt_x: "Eğim X",
  tilt_y: "Eğim Y",
  heading_x: "Yön X",
  heading_y: "Yön Y",
  heading_z: "Yön Z",
  lidar: "Lidar mesafesi",
  constant: "Sabit / Rezerve",
  raw: "Ham / Genel kanal",
});

/** `#7` → 7; kanal numarası olmayan adlarda `null`. */
export function channelIdOf(field) {
  const match = /^#(\d{1,2})$/.exec(String(field ?? "").trim());
  if (!match) return null;
  const id = Number(match[1]);
  return BY_ID.has(id) ? id : null;
}

/** Kanal tanımı (`#7` → Yön X kaydı); bilinmeyen adda `null`. */
export function channelSemanticOf(field) {
  const id = channelIdOf(field);
  return id === null ? null : BY_ID.get(id);
}

/** Seçenek yazısı: `#4 · Jiroskop X`; adlı sütunda dokunulmaz. */
export function channelOptionText(field) {
  const name = String(field ?? "").trim();
  const channel = channelSemanticOf(name);
  return channel ? `${name} · ${channel.shortHint}` : name;
}

/**
 * Bu rol için seçilen kanal monitör imzasıyla çelişiyor mu?
 *
 * @returns {string|null} çelişki cümlesi (yoksa `null`)
 */
export function roleChannelConflict(role, field) {
  const channel = channelSemanticOf(field);
  if (!channel) return null;
  const expected = EXPECTED_KINDS[role];
  if (!expected) return null;
  if (expected.includes(channel.kind)) return null;
  const roleWord = ROLE_WORDS[role] || String(role ?? "");
  if (expected.length === 0) {
    return `${field} monitörde ${channel.shortHint} — ${roleWord} bu akışta ölçülmedi`;
  }
  const wanted = expected
    .map((kind) => {
      const channel = CHANNEL_SEMANTICS.find((c) => c.kind === kind);
      return channel ? `#${channel.id} ${channel.shortHint}` : kind;
    })
    .join("/");
  return `${field} monitörde ${channel.shortHint} — ${roleWord} için ${wanted}`;
}

/** Tüm rollerdeki monitör çelişkileri (tekrarsız). */
export function roleChannelWarnings(roles = {}) {
  const source = roles && typeof roles === "object" ? roles : {};
  const out = [];
  for (const role of Object.keys(EXPECTED_KINDS)) {
    const field = String(source[role] ?? "").trim();
    if (!field) continue;
    const conflict = roleChannelConflict(role, field);
    if (conflict && !out.includes(conflict)) out.push(conflict);
  }
  return out;
}

/**
 * Kanal adları başlıksız `#1…#12` ise monitör eşlemesini ver; değilse `null`.
 * Başka bir 12 sütunlu cihazın sırası bu sözlükle varsayılmaz.
 */
export function monitorRolesFor(fields = []) {
  const names = (Array.isArray(fields) ? fields : []).map((f) => String(f ?? "").trim());
  if (names.length !== 12) return null;
  if (!names.every((name, i) => name === `#${i + 1}`)) return null;
  return { ...MONITOR_ROLE_PRESET };
}

/**
 * Eşlemede monitör sözlüğüyle çelişen rolleri düzelt.
 *
 * Operatörün öteki rolleri korunur; yalnız bilinen `#N` kanalında yanlış olan
 * rol değiştirilir. Konum Z bu akışta ölçülmediği için kaldırılır; eski
 * `lidar` ve eski `value:#12` rolleri de kaldırılır (#10 |B|'dir, #12 ölçüm değeri değildir).
 *
 * @returns {{roles:Object, changed:Array<{role:string,from:string,to:string}>,
 *   removed:Array<{role:string,field:string}>}|null}
 */
export function repairRolesToMonitor(fields = [], roles = {}) {
  const preset = monitorRolesFor(fields);
  if (!preset) return null;
  const source = roles && typeof roles === "object" ? { ...roles } : {};
  const changed = [];
  const removed = [];
  for (const [role, field] of Object.entries(preset)) {
    const current = String(source[role] ?? "").trim();
    if (current !== field) {
      source[role] = field;
      changed.push({ role, from: current, to: field });
    }
  }
  // Eski profilde `lidar:#10` / `z_pos` / `value:#12` kalmışsa kaldır: #10 artık
  // `b_mag`dır (preset yukarıda yazdı), Z bu akışta yok, #12 ölçüm değeri değil.
  for (const role of ["lidar", "z_pos", "value"]) {
    const field = String(source[role] ?? "").trim();
    if (!field) continue;
    delete source[role];
    removed.push({ role, field });
  }
  return { roles: source, changed, removed };
}
