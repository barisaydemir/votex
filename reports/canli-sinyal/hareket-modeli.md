# Canlı sinyal — sınıfa özgü IMM hareket modeli (8. madde)

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Tur sayısı: 30 · hassasiyet: %50
- Ölçüm: 2026-12-13T13:09:41.629Z
<!-- /AUTO:s0 -->

## Gerçek kayıtlar — model dağılımı

<!-- AUTO:s1 -->
| kayıt | yol | tur | iz | hareketli | duran | metal | boşluk | hız medyan (m/tur) | ort. hareket olasılığı | model değişimi |
|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | step-grid | 30 | 178 | 50 | 128 | 150 | 28 | 0.11 | 0.29 | 6 |
| cihaz-ble-20261213-113046-968.bin | step-grid | 30 | 203 | 77 | 126 | 133 | 70 | 0 | 0.02 | 19 |
| cihaz-ble-20261213-113017-489.bin | step-grid | 30 | 132 | 44 | 88 | 89 | 43 | 0.11 | 0.17 | 18 |
<!-- /AUTO:s1 -->

## Havuz

<!-- AUTO:s2 -->
- Ölçülen iz: **513** · hareketli **171** · duran **342**
- Sınıf: metal **372** · boşluk **141**
- Hız medyanı: 0.11 m/tur · hareket olasılığı medyanı 0.17 · model değişimi 43
<!-- /AUTO:s2 -->

## Sentetik doğrulama (üretim yolu: `updatePositionEstimates` → `motionModelOf`)

<!-- AUTO:s3 -->
| koşum | beklenen | model | hız | hata | olasılık | sınıf |
|---|---|---|---|---|---|---|
| metal düz çizgi | hareketli | moving | 0.8 m/tur | 0 | 1 | metal |
| boşluk düz çizgi | hareketli | moving | 0.8 m/tur | 0 | 1 | nonmetal |
| sabit nokta (gürültülü) | duran | stationary | 0.01 m/tur | 0.01 | 0.14 | metal |
<!-- /AUTO:s3 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s4 -->
- Gerçek kayıtta HAREKET ETİKETİ (ground truth) yok → tablo model dağılımı/kararlılığı ölçer, doğruluk hükmü VERMEZ; sınıfa özgü doğruluk yalnız sentetik bilinen yörüngede sınanır.
- Zaman ekseni tur/karedir: hız birimi `m/tur` ya da `birim/tur`; saniye ölçülmediği için `m/s` iddiası YOK.
- Model geçiş/süreç kuralları SINIFTAN gelir (metal hareket etmeye daha yatkın, boşluk daha durağan); bu fiziksel bir hüküm değil, ölçümle seçilecek varsayımdır.
- Kayıt büyüyen canlı akış gibi beslenir; gerçek BLE zamanlaması/operatör etkileşimi yok. Tespitler nesne kanıtı değildir.
<!-- /AUTO:s4 -->
