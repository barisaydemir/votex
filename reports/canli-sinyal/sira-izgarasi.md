# Sıra ızgarası biçimi — dondurma adaylarının ölçümü

Bu dosya ELLE yazılır, SAYILARI elle yazılmaz: aşağıdaki `AUTO` blokları sonda
koşumunda ölçümden üretilir (`scripts/liveStepGridShapeProbe.mjs` →
`scripts/reportBlocks.mjs`). Sayı kaynağı `reports/canli-sinyal/sira-izgarasi.json`dur.

<!-- AUTO:header -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Mod: `karekok` (metraj yok) · tur: 30 · hassasiyet: %50
- Ölçüm: 2026-12-13T11:48:28.930Z
<!-- /AUTO:header -->

## Adaylar

- `mevcut` — dondurma yok (her turda karekök biçimi).
- `sutun` — sütun sayısı ilk turdan dondurulur, satır adımla büyür.
- `gecis` — geçiş uzunluğu (sütun başına adım) dondurulur, sütun sayısı büyür.

<!-- AUTO:rows -->
| kayıt | aday | dondurma | tur | biçim değişti | yeniden dağıtım | çözünürlük değişti | tespit | eklenen | geri çekilen | kayma medyan | kayma p90 | hücreden büyük |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | mevcut | yok | 30 | 28 | 28 | 13 | 0–27 | 27 | 0 | 0 m | 2.24 m | 47/324 |
| cihaz-ble-20261213-113347-960.bin | sutun | colCount | 30 | 29 | 0 | 18 | 0–37 | 37 | 0 | 0 m | 3.07 m | 125/546 |
| cihaz-ble-20261213-113347-960.bin | gecis | rowCount | 30 | 29 | 0 | 21 | 0–21 | 21 | 0 | 0.57 m | 2.1 m | 113/232 |
| cihaz-ble-20261213-113046-968.bin | mevcut | yok | 30 | 29 | 29 | 29 | 3–137 | 137 | 0 | 0 m | 6.32 m | 467/1590 |
| cihaz-ble-20261213-113046-968.bin | sutun | colCount | 30 | 29 | 0 | 9 | 3–110 | 110 | 0 | 0 m | 5.28 m | 291/1749 |
| cihaz-ble-20261213-113046-968.bin | gecis | rowCount | 30 | 29 | 0 | 9 | 3–189 | 189 | 0 | 0 m | 0 m | 180/2316 |
| cihaz-ble-20261213-113017-489.bin | mevcut | yok | 30 | 28 | 28 | 12 | 0–18 | 18 | 0 | 0 m | 1.6 m | 36/272 |
| cihaz-ble-20261213-113017-489.bin | sutun | colCount | 30 | 29 | 0 | 20 | 0–28 | 28 | 0 | 0 m | 2.87 m | 136/441 |
| cihaz-ble-20261213-113017-489.bin | gecis | rowCount | 30 | 29 | 0 | 24 | 0–27 | 27 | 0 | 0 m | 2 m | 127/274 |
<!-- /AUTO:rows -->

## Sınırlar (hüküm değil)

- SİMÜLASYON: kayıt büyüyen liste gibi beslenir; cihazın canlı tur ritmi ve BLE zamanlaması burada yok.
- Sıra ızgarasında hücre = tarama SIRASI, metre iddiası yok; kayma ızgara noktalarının metre uzayındaki merkez farkıdır.
- Tespitler nesne kanıtı değildir; bu ölçüm yalnız biçim dondurmasının kaymayı azaltıp azaltmadığını söyler.
- `sutun` adayı serpentin ızgarada satır sayısını değiştirmeden duramaz: satır sayısı adımla büyüdüğü için adımların sütun içi yeri yeniden dağılır — ölçüm bunu ayırt eder.
