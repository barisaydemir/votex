# Örüntü tekrarı — P4 ölçümü

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: `stepGridPoints` → `planLiveGrid` → `buildDataGrid` → `analyzeLiveCells` → `followPatternConsistency` (ÜRETİM izleyicisi)
- Tur: 3 artımlı dilim (canlı akış gibi büyür) · hassasiyet %50
- Ölçüm: 2026-12-13T13:11:17.204Z
<!-- /AUTO:s0 -->

## Kayıt başına

<!-- AUTO:s1 -->
| kayıt | satır | tur | tespit (toplam) | ölçülebilir desen çifti | tutarlılık metni |
|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 586 | 3 | 18 | 1 | 1 |
| cihaz-ble-20261213-113046-968.bin | 3372 | 3 | 96 | 17 | 17 |
| cihaz-ble-20261213-113017-489.bin | 538 | 3 | 13 | 1 | 1 |
<!-- /AUTO:s1 -->

## Havuz

<!-- AUTO:s2 -->
- Ölçülen kayıt: 3 · tespit: 127
- Ölçülebilir desen çifti: 19 (pay %15)
- Tutarlılık metni yazılan: 19
<!-- /AUTO:s2 -->

## Sonuç (ölçülen sayıdan türetildi)

<!-- AUTO:s3 -->
- ölçülebilir desen çifti 19/127 tespit (19 tutarlılık metni)
<!-- /AUTO:s3 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s4 -->
- Desen `cellPattern` korelasyonunu kullanır (≥3 ortak kutu ister); altında gösterge yazılmaz.
- Turlar artımlı dilimlerdir; gerçek BLE zamanlaması ve operatör etkileşimi yoktur.
- "Aynı cisim" iddiası burada kurulmaz: defter kimliği korunuyorsa çift vardır.
<!-- /AUTO:s4 -->
