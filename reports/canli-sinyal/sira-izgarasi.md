# Sıra ızgarası biçimi — dondurma adaylarının ölçümü

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Mod: `karekok` (metraj yok) · tur: 30 · hassasiyet: %50
- Ölçüm: 2026-11-19T12:39:47.485Z

## Adaylar

- `mevcut` — dondurma yok (her turda karekök biçimi).
- `sutun` — sütun sayısı ilk turdan dondurulur, satır adımla büyür.
- `gecis` — geçiş uzunluğu (sütun başına adım) dondurulur, sütun sayısı büyür.

| kayıt | aday | dondurma | tur | biçim değişti | yeniden dağıtım | çözünürlük değişti | tespit | eklenen | geri çekilen | kayma medyan | kayma p90 | hücreden büyük |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261119-105741-986.bin | mevcut | yok | 30 | 29 | 29 | 28 | 1–97 | 222 | 143 | 0 m | 1.62 m | 215/1404 |
| cihaz-ble-20261119-105741-986.bin | sutun | colCount | 30 | 29 | 0 | 9 | 1–115 | 400 | 298 | 0 m | 0.05 m | 102/2111 |
| cihaz-ble-20261119-105741-986.bin | gecis | rowCount | 30 | 29 | 0 | 9 | 1–138 | 461 | 340 | 0 m | 1.26 m | 221/2484 |
| cihaz-ble-20261119-085901-820.bin | mevcut | yok | 30 | 29 | 29 | 29 | 1–43 | 120 | 80 | 0 m | 1.94 m | 91/635 |
| cihaz-ble-20261119-085901-820.bin | sutun | colCount | 30 | 29 | 0 | 7 | 1–113 | 275 | 205 | 0 m | 0 m | 82/1354 |
| cihaz-ble-20261119-085901-820.bin | gecis | rowCount | 30 | 29 | 0 | 7 | 1–106 | 363 | 275 | 0 m | 0.56 m | 133/1795 |
| cihaz-ble-20261119-083445-120.bin | mevcut | yok | 30 | 29 | 29 | 13 | 5–91 | 278 | 214 | 0 m | 1.27 m | 145/1437 |
| cihaz-ble-20261119-083445-120.bin | sutun | colCount | 30 | 29 | 0 | 4 | 5–72 | 154 | 86 | 0 m | 0 m | 51/1355 |
| cihaz-ble-20261119-083445-120.bin | gecis | rowCount | 30 | 29 | 0 | 4 | 5–256 | 698 | 442 | 0 m | 0 m | 53/5316 |

## Sınırlar (hüküm değil)

- SİMÜLASYON: kayıt büyüyen liste gibi beslenir; cihazın canlı tur ritmi ve BLE zamanlaması burada yok.
- Sıra ızgarasında hücre = tarama SIRASI, metre iddiası yok; kayma ızgara noktalarının metre uzayındaki merkez farkıdır.
- Tespitler nesne kanıtı değildir; bu ölçüm yalnız biçim dondurmasının kaymayı azaltıp azaltmadığını söyler.
- `sutun` adayı serpentin ızgarada satır sayısını değiştirmeden duramaz: satır sayısı adımla büyüdüğü için adımların sütun içi yeri yeniden dağılır — ölçüm bunu ayırt eder.
