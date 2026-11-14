# Örüntü tekrarı — P4 ölçümü

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: `stepGridPoints` → `planLiveGrid` → `buildDataGrid` → `analyzeLiveCells` → `followPatternConsistency` (ÜRETİM izleyicisi)
- Tur: 3 artımlı dilim (canlı akış gibi büyür) · hassasiyet %50
- Ölçüm: 2026-11-10T13:37:10.918Z

## Kayıt başına

| kayıt | satır | tur | tespit (toplam) | ölçülebilir desen çifti | tutarlılık metni |
|---|---|---|---|---|---|
| cihaz-ble-20261110-125559-269.bin | 7513 | 3 | 83 | 0 | 0 |
| cihaz-ble-20261110-123849-305.bin | 4348 | 3 | 27 | 1 | 1 |
| cihaz-ble-20261110-123700-736.bin | 1762 | 3 | 23 | 0 | 0 |

## Havuz

- Ölçülen kayıt: 3 · tespit: 133
- Ölçülebilir desen çifti: 1 (pay %1)
- Tutarlılık metni yazılan: 1

## Sonuç (ölçülen sayıdan türetildi)

- ölçülebilir desen çifti 1/133 tespit (1 tutarlılık metni)

## Sınırlar (hüküm değil)

- Desen `cellPattern` korelasyonunu kullanır (≥3 ortak kutu ister); altında gösterge yazılmaz.
- Turlar artımlı dilimlerdir; gerçek BLE zamanlaması ve operatör etkileşimi yoktur.
- "Aynı cisim" iddiası burada kurulmaz: defter kimliği korunuyorsa çift vardır.
