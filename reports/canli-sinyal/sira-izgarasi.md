# Sıra ızgarası biçimi — dondurma adaylarının ölçümü

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Mod: `karekok` (metraj yok) · tur: 30 · hassasiyet: %50
- Ölçüm: 2026-11-10T04:10:58.555Z

## Adaylar

- `mevcut` — dondurma yok (her turda karekök biçimi).
- `sutun` — sütun sayısı ilk turdan dondurulur, satır adımla büyür.
- `gecis` — geçiş uzunluğu (sütun başına adım) dondurulur, sütun sayısı büyür.

| kayıt | aday | dondurma | tur | biçim değişti | yeniden dağıtım | çözünürlük değişti | tespit | eklenen | geri çekilen | kayma medyan | kayma p90 | hücreden büyük |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261109-161614-336.bin | mevcut | yok | 30 | 29 | 29 | 29 | 1–46 | 166 | 135 | 0 m | 1.63 m | 56/402 |
| cihaz-ble-20261109-161614-336.bin | sutun | colCount | 30 | 29 | 0 | 6 | 2–6 | 41 | 35 | 0 m | 0 m | 0/79 |
| cihaz-ble-20261109-161614-336.bin | gecis | rowCount | 30 | 29 | 0 | 6 | 0–10 | 39 | 36 | 0 m | 0 m | 0/76 |
| cihaz-ble-20261109-160906-037.bin | mevcut | yok | 30 | 29 | 29 | 29 | 0–15 | 84 | 72 | 0 m | 0 m | 9/174 |
| cihaz-ble-20261109-160906-037.bin | sutun | colCount | 30 | 29 | 0 | 7 | 0–3 | 24 | 23 | 0 m | 0 m | 0/46 |
| cihaz-ble-20261109-160906-037.bin | gecis | rowCount | 30 | 29 | 0 | 8 | 0–3 | 8 | 8 | 0 m | 0 m | 0/16 |
| cihaz-ble-20261109-155225-404.bin | mevcut | yok | 30 | 29 | 29 | 25 | 2–22 | 89 | 70 | 0 m | 2.47 m | 82/297 |
| cihaz-ble-20261109-155225-404.bin | sutun | colCount | 30 | 29 | 0 | 12 | 2–20 | 113 | 97 | 0 m | 3.13 m | 53/307 |
| cihaz-ble-20261109-155225-404.bin | gecis | rowCount | 30 | 29 | 0 | 12 | 2–39 | 231 | 213 | 0 m | 3.06 m | 115/579 |

## Sınırlar (hüküm değil)

- SİMÜLASYON: kayıt büyüyen liste gibi beslenir; cihazın canlı tur ritmi ve BLE zamanlaması burada yok.
- Sıra ızgarasında hücre = tarama SIRASI, metre iddiası yok; kayma ızgara noktalarının metre uzayındaki merkez farkıdır.
- Tespitler nesne kanıtı değildir; bu ölçüm yalnız biçim dondurmasının kaymayı azaltıp azaltmadığını söyler.
- `sutun` adayı serpentin ızgarada satır sayısını değiştirmeden duramaz: satır sayısı adımla büyüdüğü için adımların sütun içi yeri yeniden dağılır — ölçüm bunu ayırt eder.
