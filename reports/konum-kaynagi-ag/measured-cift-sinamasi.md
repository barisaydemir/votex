# `measured` çiftler gerçekten konum mu? — ayrı ölçüm

<!-- AUTO:s0 -->
Tarih: 2026-12-13T16:07:32.393Z
Klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings` · aday çift: 7 · birim: kayıtta yok → cm varsayımı (kapıya metre)
<!-- /AUTO:s0 -->

## Kontroller (referans yapı)

<!-- AUTO:s1 -->
| kontrol | adım ort (m) | adım CV | p90/medyan | düz koşu payı | dönüş/100 |
|---|---|---|---|---|---|
| bilinen düz yürüyüş | 0,02 | 0,039 | 1,05 | 1 | 0 |
| bilinen gürültü | 0,774 | 0,469 | 1,67 | 0 | 30,38 |

Not: adım CV eşiği (1.5) KABA bir kapıdır — bilinen gürültünün CV'si 0,469 ile bu eşiğin ALTINDA kalır. Asıl ayırt edici **düz koşu payı** (yürüyüş 1 · gürültü 0) ile TEKRAR ve EŞ ayırt edicileridir.
<!-- /AUTO:s1 -->

## Aday çiftler — gerçek / karıştırılmış / gürültü-eş

<!-- AUTO:s2 -->
| kayıt | çift | gerçek | oturum | karıştırılmış | gürültü-eş | adım CV | düz koşu | dönüş/100 |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261025-111538-986.bin | #7/8 | measured | 13 | no-walk | no-walk | 0,88 | 0,01 | 7,85 |
| cihaz-ble-20261024-152710-967.bin | #1/7 | measured | 14 | no-walk | measured | 0,958 | 0,05 | 30,8 |
| cihaz-ble-20261024-152710-967.bin | #1/8 | measured | 9 | no-walk | measured | 0,96 | 0,05 | 32,14 |
| cihaz-ble-20261024-152710-967.bin | #1/9 | measured | 11 | no-walk | measured | 0,941 | 0,05 | 24,55 |
| cihaz-ble-20261024-152710-967.bin | #1/12 | measured | 11 | no-walk | no-walk | 0,989 | 0,07 | 29,46 |
| cihaz-ble-20261024-152710-967.bin | #7/9 | measured | 30 | no-walk | no-walk | 0,73 | 0,03 | 7,14 |
| cihaz-ble-20261024-152710-967.bin | #7/12 | measured | 24 | no-walk | no-walk | 1,869 | 0,05 | 7,59 |
<!-- /AUTO:s2 -->

## Karar (tek yer: `decideMappingCandidate`)

<!-- AUTO:s3 -->
- **7/8** (cihaz-ble-20261025-111538-986.bin): öneri yok — düz koşu payı düşük (0.01 < 0.5)
- **1/7** (cihaz-ble-20261024-152710-967.bin): öneri yok — partner yerine gürültü konunca da measured — karar tek kanaldan geliyor · düz koşu payı düşük (0.05 < 0.5)
- **1/8** (cihaz-ble-20261024-152710-967.bin): öneri yok — partner yerine gürültü konunca da measured — karar tek kanaldan geliyor · düz koşu payı düşük (0.05 < 0.5)
- **1/9** (cihaz-ble-20261024-152710-967.bin): öneri yok — partner yerine gürültü konunca da measured — karar tek kanaldan geliyor · düz koşu payı düşük (0.05 < 0.5)
- **1/12** (cihaz-ble-20261024-152710-967.bin): öneri yok — düz koşu payı düşük (0.07 < 0.5)
- **7/9** (cihaz-ble-20261024-152710-967.bin): öneri yok — düz koşu payı düşük (0.03 < 0.5)
- **7/12** (cihaz-ble-20261024-152710-967.bin): öneri yok — adım boyu dağılımı geniş (CV 1.87 > 1.5) · düz koşu payı düşük (0.05 < 0.5)

**Sonuç: 0/7 çift eşleme adayı — EŞLEME ÖNERİSİ ÇIKMADI.** Aday olsa bile bu "konum ölçüldü" demek değildir: eşleme operatör kararıdır ve metre iddiası ancak bilinen mesafeli bir yürüyüşle kurulur.

Öneri çıkması için DÖRDÜ birlikte gerekir: aynı çift ≥2 oturumda `measured` · satır sırası karıştırılınca hüküm düşmeli · partner yerine gürültü konunca `measured` OLMAMALI · düz koşu payı ≥0.5 (adım CV yalnız kaba kapı, ≤1.5).
<!-- /AUTO:s3 -->
