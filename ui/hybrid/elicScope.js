/**
 * elicScope.js — ELIC yapıları HANGİ görüntüye ait? (saf + testli)
 *
 * Operatör bulgusu: "harita başka olduğu halde aynı objeleri ısrarla çiziyor".
 * Ölçüm (arşiv, 14 tekil görüntü): tespit konumları görüntüler arasında
 * TEKRARLAMIYOR — aynı konumda ≥3 görüntüde tespit yok (oda/tünel/metal 0).
 * Yani tekrar motorun yeniden bulması değil, HİBRİT'in ÖLÇÜLÜ ELIC yapılarını
 * HER kareye eklemesiydi: `state.surfaceState` GÖRÜNTÜ sekmesinin son analizidir
 * ve HİBRİT kendi görüntüsünü değiştirdiğinde o durum ESKİ kareye aittir.
 * Aynı liste her yeni haritada yeniden çiziliyordu (kanıt başka görüntüden).
 *
 * Kural TEK yerde: ELIC yapıları yalnız ANALİZ EDİLEN dosya adı ile HİBRİT'te
 * yüklü görüntünün adı AYNIYSA kanıttır. Ad okunamıyorsa (eski kayıt/test
 * görüntüsü) "ait değil" DENMEZ — kanıt yoksa varsayılan davranış korunur,
 * uydurma eleme yapılmaz.
 */

/**
 * Karşılaştırma için dosya adını sadeleştir: yol, büyük/küçük harf ve arşiv
 * etiketi farkı kimliği değiştirmez.
 *
 * @param {unknown} name
 * @returns {string}
 */
export function normaliseImageName(name) {
  let text = String(name ?? '').trim();
  if (!text) return '';
  // Yol ayırıcıları: yalnız dosya adı kimliğe girer.
  text = text.replace(/^.*[\\/]/, '');
  // Arşivden açılan kare etiketlidir (`dosya.jpg (arşiv)`); aynı dosyadır.
  text = text.replace(/\s*\((?:arşiv|arsiv|archive)\)\s*$/i, '');
  return text.toLowerCase();
}

/**
 * İki ad aynı görüntüyü gösteriyor mu?
 *
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean|null} `null` = KARAR VERİLEMEDİ (ad okunamadı)
 */
export function sameImageName(a, b) {
  const left = normaliseImageName(a);
  const right = normaliseImageName(b);
  if (!left || !right) return null;
  return left === right;
}

/**
 * HİBRİT'in kullanabileceği ELIC kanıtı.
 *
 * @param {{surface?: Object|null, imageName?: string}} [input]
 *   `surface`: GÖRÜNTÜ sekmesinin analizi (`state.surfaceState`), `fileName`
 *   taşır; `imageName`: HİBRİT'te yüklü görüntünün adı (`img.votexName`).
 * @returns {{own: boolean, structures: Object|null, analysedName: string,
 *            reason: 'none'|'same'|'other-image'|'unknown', note: string}}
 *   `own=false` → yapılar bu kareye ait DEĞİL, listeye eklenmez; `note` sebebi
 *   operatöre söyler (sessiz eleme yok).
 */
export function elicScope({ surface = null, imageName = '' } = {}) {
  // `structures` bir NESNEDİR (`chambers`/`tunnels`/`metals`); dizi/bozuk
  // değer kanıt sayılmaz.
  const raw = surface?.structures;
  const structures = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  const analysedName = String(surface?.fileName ?? surface?.file_name ?? '').trim();
  const currentName = String(imageName ?? '').trim();
  const base = { structures: null, analysedName, note: '' };

  if (!structures) return { ...base, own: false, reason: 'none' };

  const same = sameImageName(analysedName, currentName);
  if (same === false) {
    return {
      ...base,
      own: false,
      reason: 'other-image',
      note:
        `ELIC yapıları bu kareye ait değil (analiz: ${analysedName} · yüklü: ${currentName}) — ` +
        'listeye eklenmedi. GÖRÜNTÜ sekmesinde bu kareyi analiz edin.',
    };
  }
  return {
    structures,
    analysedName,
    note: '',
    own: true,
    reason: same === null ? 'unknown' : 'same',
  };
}
