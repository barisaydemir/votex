# Birleşik boşluk katmanı — gerçek kayıt ölçümü

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON` (kayıtlı roller, uygulamanın gördüğü eşleme)
- Ölçüm: 2026-11-09T14:09:01.580Z

| kayıt | hücre | gerçek boşluk | gerçek birleşik | üye | giriş adayı | biçim | kontrol birleşik | kontrol giriş |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261106-142525-104.bin | — | ölçülemedi: nokta yok (konum kapısı veri döndürmedi) | — | — | — | — | — | — |
| cihaz-ble-20261106-142521-441.bin | — | ölçülemedi: nokta yok (konum kapısı veri döndürmedi) | — | — | — | — | — | — |
| cihaz-ble-20261106-142521-049.bin | 3 | 0 | 0 | 0 | 0 | — | 0 | 0 |
| cihaz-ble-20261106-142518-840.bin | — | ölçülemedi: nokta yok (konum kapısı veri döndürmedi) | — | — | — | — | — | — |

**Okuma kuralı**: birleşik gövde SAYISI tek başına kanıt değildir; kontrol (karıştırılmış değer) gerçeği geçiyorsa sayı ızgara geometrisinden doğuyor demektir. Bu rapor hüküm vermez, `structureMerge` eşiklerini ölçmek için zemin verir.
