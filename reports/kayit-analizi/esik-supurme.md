# Kayıt analizi — eşik süpürmesi (hassasiyet × ölçü toleransı)

Ölçüm: 2026-11-25 · 10 kayıt

Süpürme YALNIZ parametre geçirir; üretim kuralı ve varsayılanları
(`MERGE.SIZE_TOLERANCE` = 0.25, hassasiyet %50) DEĞİŞMEDİ.

Seçim ölçütü (sondada yazılı): **kapsam** = en az bir "çiz" üreten kayıt sayısı;
eşit kapsamda **oran** = çiz/toplam tespit KÜÇÜK olan (daha çok eleyen) kazanır.

| hassasiyet | tolerans | tespit | çiz | aday | ele | çiz/toplam | kapsam (kayıt) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| %20 | 0.1 | 13 | 4 | 9 | 0 | 0.31 | 2/10 |
| %20 | 0.25 | 13 | 7 | 6 | 0 | 0.54 | 2/10 |
| %20 | 0.4 | 13 | 10 | 3 | 0 | 0.77 | 3/10 |
| %20 | 0.55 | 13 | 10 | 3 | 0 | 0.77 | 3/10 |
| %35 | 0.1 | 18 | 6 | 12 | 0 | 0.33 | 3/10 |
| %35 | 0.25 | 18 | 9 | 9 | 0 | 0.50 | 3/10 |
| %35 | 0.4 | 18 | 12 | 6 | 0 | 0.67 | 4/10 |
| %35 | 0.55 | 18 | 12 | 6 | 0 | 0.67 | 4/10 |
| %50 | 0.1 | 18 | 6 | 12 | 0 | 0.33 | 3/10 |
| %50 | 0.25 | 18 | 9 | 9 | 0 | 0.50 | 3/10 |
| %50 | 0.4 | 18 | 12 | 6 | 0 | 0.67 | 4/10 |
| %50 | 0.55 | 18 | 12 | 6 | 0 | 0.67 | 4/10 |
| %65 | 0.1 | 19 | 6 | 13 | 0 | 0.32 | 3/10 |
| %65 | 0.25 | 19 | 9 | 10 | 0 | 0.47 | 3/10 |
| %65 | 0.4 | 19 | 12 | 7 | 0 | 0.63 | 4/10 |
| %65 ⭐ | 0.55 | 19 | 14 | 5 | 0 | 0.74 | 5/10 |
| %80 | 0.1 | 19 | 4 | 15 | 0 | 0.21 | 2/10 |
| %80 | 0.25 | 19 | 7 | 12 | 0 | 0.37 | 2/10 |
| %80 | 0.4 | 19 | 11 | 8 | 0 | 0.58 | 3/10 |
| %80 | 0.55 | 19 | 15 | 4 | 0 | 0.79 | 5/10 |

**Seçilen (yalnız öneri, üretime uygulanmadı):** hassasiyet %65 · tolerans 0.55 → 14 çiz / 19 tespit (0.74 oran), 5/10 kayıtta kapsam.

## Kayıt bazında — %65 · t=0.55

| kayıt | tespit | çiz | aday | ele |
| --- | --- | --- | --- | --- |
| cihaz-ble-20261125-152348-536.bin | 2 | 0 | 2 | 0 |
| cihaz-ble-20261125-151629-457.bin | 0 | 0 | 0 | 0 |
| cihaz-ble-20261125-151146-181.bin | 2 | 2 | 0 | 0 |
| cihaz-ble-20261125-150645-338.bin | 0 | 0 | 0 | 0 |
| cihaz-ble-20261124-134533-619.bin | 1 | 0 | 1 | 0 |
| cihaz-ble-20261124-134339-165.bin | 7 | 6 | 1 | 0 |
| cihaz-ble-20261124-133850-718.bin | 3 | 2 | 1 | 0 |
| cihaz-ble-20261124-102005-012.bin | 0 | 0 | 0 | 0 |
| cihaz-ble-20261123-115734-113.bin | 2 | 2 | 0 | 0 |
| cihaz-ble-20261123-115035-318.bin | 2 | 2 | 0 | 0 |

SINIR: tespitler nesne kanıtı değildir; yüksek hassasiyet tespit SAYISINI da
artırır, yani "daha çok çiz" daha iyi eşleşme demek değildir.
