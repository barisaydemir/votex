# Canlı sinyal — iz boşluğu köprüsü + belirsizlik elipsi (Fikir 13 + 14)

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Tur sayısı: 30 · hassasiyet: %50
- Ölçüm: 2026-12-13T13:02:58.758Z
<!-- /AUTO:s0 -->

## Sentetik doğrulama (bilinen yörünge)

<!-- AUTO:s1 -->
| koşum | ölçüm | düğüm | köprü | en büyük hata |
|---|---|---|---|---|
| düz çizgi (3–4. turlar ölçülmemiş) | 6 | 8 | 2 | 0 |

- Düz çizgi satırı: `iz 8 nokta · 6 ölçüm · 2 köprü`
- Sınırı aşan boşluk (5 tur > 2): köprü **0** · kesinti **1** · segment **2**

### Elips (ölçülen uncertainty × harita ölçeği)

| çerçeve | merkez (px) | rx (px) | ry (px) | belirsizlik (m) |
|---|---|---|---|---|
| 10×10 m kare | 160×160 | 32 | 32 | 1 |
| 20×10 m kare olmayan | 160×160 | 16 | 32 | 1 |
- Kestirim yoksa: `ok:false` · sebep: **konum kestirimi yok**
<!-- /AUTO:s1 -->

## Gerçek kayıtlar — iz boşluğu dağılımı

<!-- AUTO:s2 -->
| kayıt | yol | tur | iz | ölçüm | köprü | kesinti | en uzun boşluk | belirsizlik medyan (m) |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | step-grid | 30 | 21 | 178 | 0 | 0 | 1 | 0.55 |
| cihaz-ble-20261213-113046-968.bin | step-grid | 30 | 32 | 70 | 6 | 0 | 3 | 0.932 |
| cihaz-ble-20261213-113017-489.bin | step-grid | 30 | 11 | 132 | 0 | 0 | 1 | 0.495 |
<!-- /AUTO:s2 -->

## Havuz

<!-- AUTO:s3 -->
- Ölçülen iz: **64** · ölçüm noktası **380** · köprü **6** · kesinti **0**
<!-- /AUTO:s3 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s4 -->
- Gerçek kayıtta "doğru köprü" etiketi (ground truth) YOK → tablo boşluk
  dağılımını ve kesinti oranını ölçer, köprünün doğru cismi bağladığı hükmünü
  VERMEZ; köprü doğruluğu yalnız sentetik bilinen yörüngede (hata 0) sınanır.
- Elips bir MODELDİR: yarıçaplar `livePositionEstimate`in ÖLÇÜLEN
  `uncertainty` (m) değeri × haritanın kendi ölçeğidir; "cisim elipsin
  içinde" hükmü verilmez ve yön (dönme) iddiası yoktur (eksen-hizalı, 0°).
- Piksel dönüşümü sentetik çerçevede sınandı; gerçek kayıtta harita ölçeği
  (px/m) ve elips pikseli ÖLÇÜLMEDİ — tabloda metre cinsinden belirsizlik var.
- Kayıt büyüyen canlı akış gibi beslenir (tur dilimleri simülasyon); gerçek
  BLE zamanlaması/operatör etkileşimi yok, tespitler nesne kanıtı değildir.
<!-- /AUTO:s4 -->
