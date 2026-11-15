/**
 * voxelPositionTrack.js — 3B RADAR için KONUM İZİ (saf, Three.js'siz).
 *
 * Konum modülü koordinatları zaten radar sahnesinin SABİT merkezine göredir
 * (`x` doğu, `y` kuzey; metre). Bu modül yalnız onları 3B sahne düzlemine
 * taşır:
 *
 *   konum.x → sahne X
 *   konum.y → sahne Z
 *   yüzey   → sahne Y = 0
 *
 * Derinlik UYDURULMAZ: 2B konumun z'si yoktur, bu yüzden iz yüzeyde durur.
 * Derinlik hücreleri ve tespitler ayrı katmanlardır; bu katman onlara
 * dokunmaz.
 */

/** Çizilecek en fazla nokta — çok uzun yürüyüşte çizgi belleği sınırlı kalır. */
export const POSITION_TRACK_MAX_POINTS = 4096;

/** İzin yüzeyden yüksekliği (m): z-fighting'e düşmesin, ama derinlik iddiası olmasın. */
export const POSITION_TRACK_SURFACE_Y = 0.035;

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Konum sonucundan 3B iz noktalarını kur.
 *
 * `points` manyetik izdir; çıpa çözümünde boştur (`points: []`) ve yalnız
 * `position` vardır. İkisi de aynı sözleşmeyle işlenir: okunamayan koordinat
 * atlanır, son geçerli nokta imleç olur. Konum yoksa `ok:false` döner.
 *
 * @param {object|null} track — `findPositionFromRows` / `positionTrackAt` çıktısı
 * @returns {{ok:boolean, points:Array<{x:number,y:number,z:number}>,
 *   marker:{x:number,y:number,z:number}|null, count:number, mode:string,
 *   static:boolean, reason:string}}
 */
export function buildVoxelPositionTrack(track) {
  const empty = (reason) => ({
    ok: false,
    points: [],
    marker: null,
    count: 0,
    mode: String(track?.mode || ""),
    static: false,
    reason,
  });
  if (!track || track.ok !== true) return empty("konum yok");

  const source = Array.isArray(track.points) ? track.points : [];
  const points = [];
  for (const point of source) {
    const x = finite(point?.x);
    const y = finite(point?.y);
    if (x === null || y === null) continue;
    points.push({ x, y: POSITION_TRACK_SURFACE_Y, z: y });
  }
  // Uzun kayıtta SON parçayı tut: başlangıcı atmak, güncel konumu kaybetmekten
  // iyidir; iz zaten "nereden geldi" sorusunun son 4096 noktasıdır.
  const clipped = points.length > POSITION_TRACK_MAX_POINTS
    ? points.slice(points.length - POSITION_TRACK_MAX_POINTS)
    : points;

  const px = finite(track.position?.x ?? track.x);
  const py = finite(track.position?.y ?? track.y);
  const marker = px !== null && py !== null
    ? { x: px, y: POSITION_TRACK_SURFACE_Y, z: py }
    : (clipped.length > 0 ? clipped[clipped.length - 1] : null);
  if (!marker) return empty("konum koordinatı okunamadı");

  // Çıpa çözümü `points: []` taşır ama tek mutlak konum taşır; iz çizgisi
  // olmasa da imleç çizilir.
  return {
    ok: true,
    points: clipped,
    marker,
    count: clipped.length,
    mode: String(track.mode || ""),
    static: clipped.length === 0,
    reason: "",
  };
}
