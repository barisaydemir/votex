/**
 * acquisitionExport.js — CANLI ÖLÇÜMÜ HİBRİT'E VERİLECEK BİÇİME ÇEVİRİR (saf, testli).
 *
 * Neden: canlı oturumun verisi bugüne kadar yalnız `.bin` (ham bayt) olarak
 * duruyordu; HİBRİT sekmesi ise VERİ olarak `x,y,değer` (CSV/DAT) + GÖRÜNTÜ
 * bekliyor. Operatör "bu veriyi dat olarak kaydetsin, 2B resimle birlikte
 * hibritte analiz edebilelim" dedi — dönüşüm burada TEK yerde.
 *
 * Sözleşmeler:
 *  - Veri satırı `x,y,değer` veya Z eşlenmişse `x,y,z,değer`: konum METRE
 *    (rol eşlemesinden, haritanın kullandığı noktalarla AYNI liste), değer
 *    ölçülen |B| (`magnetic`). İkinci bir eşleme/ölçek hesabı yazma: girdi
 *    `scene.points`/`planPoints`. Z YOKSA uydurulmaz — satır eski 3 sütunda
 *    kalır ve CSV ayrıştırıcı `z=0` okur; Z VARSA satır 4 sütun yazılır.
 *  - Başlık satırı YOK (sayısal olmayan ilk satır ayrıştırıcıyı yanıltmasın).
 *  - Sayılar `.` ondalıkla, 3 hane: cihazın kendi dökümü gibi okunur.
 *  - Geçersiz (konum/değer okunamayan) satır ATILIR ve sayısı bildirilir.
 *  - 3 satırdan az ya da tüm noktalar aynı yerdeyse dışa aktarım YAPILMAZ:
 *    hibrit böyle bir dosyadan harita kuramaz ("boş dosya analiz edildi"
 *    demektense sebep yazmak dürüst).
 */

/** HİBRİT analizi için en az nokta (üç nokta bir düzlem/alan kurar). */
export const HYBRID_EXPORT_MIN_POINTS = 3;

/** Sayı mı — `Number(null)=0` tuzağı: boş değer SATIR ÜRETMEZ. */
const finite = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Sayı → `1.234` (sabit 3 hane, `.` ondalık). */
const num = (v) => Number(v).toFixed(3);

/**
 * Noktaları `.dat` metnine çevirir: `x,y,değer` veya Z varsa `x,y,z,değer`.
 *
 * Satır başına karar: `z` sonluysa 4 sütun, yoksa 3 sütun — karışık dosyayı
 * CSV ayrıştırıcı okur (3 sütun `z=0`). Eksik Z'ye 0 YAZILMAZ.
 *
 * @param {Array<{x:number,y:number,z?:number,magnetic:number}>} points
 * @returns {{text:string, rows:number, dropped:number, zRows:number}}
 */
export function hybridDatText(points = []) {
  const list = Array.isArray(points) ? points : [];
  const lines = [];
  let dropped = 0;
  let zRows = 0;
  for (const point of list) {
    const x = finite(point?.x);
    const y = finite(point?.y);
    const v = finite(point?.magnetic ?? point?.value);
    if (x === null || y === null || v === null) {
      dropped += 1;
      continue;
    }
    const z = finite(point?.z);
    if (z === null) {
      lines.push(`${num(x)},${num(y)},${num(v)}`);
    } else {
      lines.push(`${num(x)},${num(y)},${num(z)},${num(v)}`);
      zRows += 1;
    }
  }
  return { text: lines.length ? `${lines.join("\n")}\n` : "", rows: lines.length, dropped, zRows };
}

/**
 * Dışa aktarım planı — dosya adları + kapı (yazma kararı DEĞİL).
 *
 * @param {{points?:Array, now?:Date}} [input]
 * @returns {{ok:boolean, reason:string, base:string, datName:string, imageName:string,
 *   rows:number, dropped:number, zRows:number, hasZ:boolean,
 *   span:{x:number,y:number}, text:string}}
 */
export function hybridExportPlan({ points = [], now = new Date() } = {}) {
  const dat = hybridDatText(points);
  const base = hybridExportBase(now);
  const plan = {
    ok: false,
    reason: "",
    base,
    datName: `${base}.dat`,
    imageName: `${base}-2b.png`,
    rows: dat.rows,
    dropped: dat.dropped,
    zRows: dat.zRows,
    hasZ: dat.zRows > 0,
    span: { x: 0, y: 0 },
    text: dat.text,
  };
  if (!dat.rows) {
    return { ...plan, reason: "dışa aktarılacak ölçüm noktası yok (önce canlı ölçüm yapın ya da bir kayıt yükleyin)" };
  }
  if (dat.rows < HYBRID_EXPORT_MIN_POINTS) {
    return { ...plan, reason: `en az ${HYBRID_EXPORT_MIN_POINTS} nokta gerekir (${dat.rows} var)` };
  }
  // Açıklık: tüm noktalar aynı yerdeyse harita kurulamaz.
  const xs = [];
  const ys = [];
  for (const point of Array.isArray(points) ? points : []) {
    const x = finite(point?.x);
    const y = finite(point?.y);
    if (x === null || y === null) continue;
    xs.push(x);
    ys.push(y);
  }
  const span = {
    x: xs.length ? Math.max(...xs) - Math.min(...xs) : 0,
    y: ys.length ? Math.max(...ys) - Math.min(...ys) : 0,
  };
  if (span.x <= 0 && span.y <= 0) {
    return { ...plan, span, reason: "tüm noktalar aynı konumda — harita için konum değişimi yok" };
  }
  return { ...plan, ok: true, span };
}

/**
 * Dosya adı tabanı: `votex-olcum-YYYYMMDD-HHMM`.
 *
 * Saat VERİLİR (test/çağrı kendi zamanını verir); modül saat okumaz.
 */
export function hybridExportBase(now = new Date()) {
  const date = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date(0);
  const pad = (v) => String(v).padStart(2, "0");
  return `votex-olcum-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
    + `-${pad(date.getHours())}${pad(date.getMinutes())}`;
}
