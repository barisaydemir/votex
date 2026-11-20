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
 */

/** Kanal imzaları — monitör ve eşleme aynı listeyi kullanır. */
export const CHANNEL_SEMANTICS = Object.freeze([
  // #1'in sensör anlamı ÖLÇÜLMEDİ (sayaç da değil). Sensör adı uydurmak yerine
  // ham/genel kanal denir; operatör serbest etiketle kendi adını verebilir.
  { id: 1, hint: "Ham / Genel kanal · sensör anlamı ölçülmedi", shortHint: "Ham/Genel", kind: "raw" },
  { id: 2, hint: "Eğim X · Yerçekimi 1g", shortHint: "Eğim X", kind: "tilt_x" },
  { id: 3, hint: "Eğim Y · Yerçekimi 1g", shortHint: "Eğim Y", kind: "tilt_y" },
  { id: 4, hint: "Manyetik Bx (Anomali)", shortHint: "Manyetik Bx", kind: "bx" },
  { id: 5, hint: "Manyetik By (Anomali)", shortHint: "Manyetik By", kind: "by" },
  { id: 6, hint: "Manyetik Bz (Anomali)", shortHint: "Manyetik Bz", kind: "bz" },
  { id: 7, hint: "Yön X · Sabit Pusula", shortHint: "Yön X", kind: "heading_x" },
  { id: 8, hint: "Yön Y · Sabit Pusula", shortHint: "Yön Y", kind: "heading_y" },
  { id: 9, hint: "Yön Z · Sabit Pusula", shortHint: "Yön Z", kind: "heading_z" },
  // #10 = MANYETİK SENSÖR (|B| tek kanal). 0.4.601: operatör sahada test etti
  // ("10 manyetik sensör verisi testini yaptım"); kayıtlarda da #4–#6 sıçramaları
  // ile birlikte büyük salınım gösteriyor (p1…p99 ≈ −5 400…+6 000). Boşluk ve
  // adım ızgarası |B| değerini bu kanaldan okur.
  { id: 10, hint: "Manyetik sensör |B| (tek kanal · operatör testi)", shortHint: "Manyetik |B|", kind: "b_mag" },
  { id: 11, hint: "Sabit 0 / Rezerve", shortHint: "Sabit 0", kind: "constant" },
  // #12: 9…194 arası, artıp azalıyor — sayaç DEĞİL, anlamı belgelenmedi.
  { id: 12, hint: "Ham / Genel kanal · anlamı belgelenmedi (sayaç değil)", shortHint: "Ham #12", kind: "raw" },
]);

const BY_ID = new Map(CHANNEL_SEMANTICS.map((channel) => [channel.id, channel]));

/**
 * 12 kanalın MONİTÖRLE uyumlu rol eşlemesi.
 *
 * - B üçlüsü `#4–#6` (eksen) — `#7–#9` yön vektörü DEĞİL.
 * - |B| `#10` (tek kanal manyetik sensör, operatör testi). Eksenler ayrıca
 *   eşli kalır (vektör kenarları); büyüklük `#10`'dan okunur.
 * - `#12` ölçüm değeri DEĞİL (anlamı belgelenmedi) — veri hattına bağlanmaz.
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

/** Rol başına monitörde beklenen kanal türü. Boş dizi = ölçülmüş kanal yok. */
const EXPECTED_KINDS = Object.freeze({
  x_pos: Object.freeze(["tilt_x"]),
  y_pos: Object.freeze(["tilt_y"]),
  bx: Object.freeze(["bx"]),
  by: Object.freeze(["by"]),
  bz: Object.freeze(["bz"]),
  b_mag: Object.freeze(["b_mag"]),
  value: Object.freeze(["value", "lidar"]),
  z_pos: Object.freeze([]),
  tilt_x: Object.freeze(["tilt_x"]),
  tilt_y: Object.freeze(["tilt_y"]),
  heading_x: Object.freeze(["heading_x"]),
  heading_y: Object.freeze(["heading_y"]),
  heading_z: Object.freeze(["heading_z"]),
  lidar: Object.freeze(["lidar"]),
  constant: Object.freeze(["constant"]),
  raw: Object.freeze(["raw"]),
});

const ROLE_WORDS = Object.freeze({
  x_pos: "Konum X",
  y_pos: "Konum Y",
  bx: "Manyetik Bx",
  by: "Manyetik By",
  bz: "Manyetik Bz",
  b_mag: "Manyetik |B|",
  value: "Ölçüm değeri",
  z_pos: "Konum Z",
  tilt_x: "Eğim X",
  tilt_y: "Eğim Y",
  heading_x: "Yön X",
  heading_y: "Yön Y",
  heading_z: "Yön Z",
  lidar: "Lidar / Ham sensör",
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

/** Seçenek yazısı: `#4 · Manyetik Bx`; adlı sütunda dokunulmaz. */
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
