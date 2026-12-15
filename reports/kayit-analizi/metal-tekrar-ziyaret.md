# Metal tekrarı — göreli izin yeniden ziyaretleri (iki yön)

<!-- AUTO:s0 -->
Ölçüm: 2026-12-13 · 0 kayıt

Pencere EŞİT SATIR SAYISINA BÖLÜNMEDİ. Geçiş, göreli yürüyüş izinin
(`magneticTrack.localization.framePoints`) kendi içinde tekrar etmeyen segmentidir;
iz daha önce geçtiği bir noktaya **1 hücre yarıçapında** dönerse geçiş kapanır,
yenisi orada açılır (en kısa geçiş 6 adım). İz, üretimin KENDİ dönüşümüyle
(`recordingTrackOf`) ızgara uzayına taşınır.
<!-- /AUTO:s0 -->

## 1) İleri yön — dönüş noktalarında metal var mı?

<!-- AUTO:s1 -->
Her dönüş noktası için ÜRETİM metal tespitlerine en yakın mesafe ölçülür.
Geçiş başına ayrı analiz YAPILMAZ: üretim ızgarası (`trackGridPoints`) hücreleri
birleştirir (hücre başına tek medyan + `samples`); birleşik değeri iki geçişe yazmak
tekrarı ÜRETİRDİ.

| kesit | dönüş | dönüşte metal | şans tabanı | tekrar çıkan kayıt |
| --- | --- | --- | --- | --- |
| ≤ 1 hücre | 0 | 0 | 0 | 0 / 0 |
| ≤ 2 hücre | 0 | 0 | 0 | 0 / 0 |
| ≤ 3 hücre | 0 | 0 | 0 | 0 / 0 |
| ≤ 5 hücre | 0 | 0 | 0 | 0 / 0 |

- Geçiş: **0** · dönüş: **0** · kayıtlardaki metal: **0**
<!-- /AUTO:s1 -->

## 2) Ters yön — metal tespitlerinin hücreleri kaç kez ziyaret edilmiş?

<!-- AUTO:s2 -->
İz hücre dizisinde her hücrenin kaç AYRI ziyareti olduğu sayılır (ardışık aynı hücre
tek ziyaret); metal tespitlerinin düştüğü hücrelerin ziyaret sayısı bu dağılımdan okunur.
Şans tabanı: izin gördüğü hücrelerden AYNI SAYIDA deterministik çekiliş
(`200` çekiliş); oran/ortalama bu çekilişlerin ortalamasıdır.

| metal (ziyaretli hücrede) | 1 ziyaret | ≥2 ziyaret | ≥3 ziyaret | ortalama ziyaret | şans ≥2 | şans ortalama |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 0 | 0 | 0 | — | — | — |

- Metal tespiti: **0** · izin HİÇ uğramadığı hücrede: **0**
- Ziyaret edilen hücre: **0** · metal düşen hücre: **0**
- "1 ziyaret" = metal hücresi izde yalnız bir kez geçilmiş; "≥2" = iz oraya geri dönmüş.
- Metal hücresi azsa (burada 2) oran kırılgan: sayı "tekrar yok" değil "ölçülecek kadar örnek yok" demektir.
<!-- /AUTO:s2 -->

## Kayıt bazında

<!-- AUTO:s3 -->
| kayıt | geçiş | dönüş | metal | dönüşte metal ≤1 | ≤2 | ≤5 | 1 ziyaret | ≥2 | ≥3 | şans ≥2 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |

SINIR: iz göreli (adım × varsayım), hücre = tarama sırası/ızgara hücresi (metre iddiası
yok); yakınlık ve ziyaret sayısı "aynı hedef" kanıtı değildir. ÜRETİM KURALI DEĞİŞMEDİ.
<!-- /AUTO:s3 -->
