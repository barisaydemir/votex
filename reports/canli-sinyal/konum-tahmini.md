# Canlı 3D tespit konumu — gerçek kayıtlarda kestirim

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid` → `shouldAutoAnalyze` → `analyzeLiveCells` (iz) → `updatePositionEstimates`
- Mod: iz kimliği/yaşı + analiz çerçevesindeki x/z geçmişi; en az 3 gerçek ölçüm
- Zaman modeli: cihaz turu 250 ms · analiz aralığı 2500 ms · pencere 60 s (SİMÜLASYON)
- Birim: **çerçeve birimi** (mutlak konum/çıpa yok; metre iddiası yok)
- Ölçüm: 2026-11-16T09:35:36.094Z

## Varsayımlar (açık)

- konum çerçeveye/saha tarama uzayına GÖRELİDİR; mutlak çıpa/BLE RSSI yok
- x/y, tespitin analiz çerçevesindeki/saha tarama uzayındaki yatay konumudur; mutlak ölçüm değildir
- ilk konum sıfır kabul edilmez; yalnız tekrarlı ölçümlerin ortalamasıdır
- belirsizlik bir MODELDİR (standart hata + hücre tabanı), ölçülmüş doğruluk değildir

## Havuz

| kare | konum üretilen | üretilemeyen | kapsam | kestirim | belirsizlik aralığı |
|---|---|---|---|---|---|
| 65 | 32 | 33 | 49.2% | 253 | ±0.383–5.306 |

## Kayıt bazında

| kayıt | kare | konum üretilen | üretilemeyen | iz | kestirim | belirsizlik min–maks (medyan) | erken-son medyan |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261116-092041-388.bin | 18 | 4 (22.2%) | 14 | 19 | 23 | ±0.384–1.205 (0.709) | 0.384 |
| cihaz-ble-20261116-091254-132.bin | 24 | 15 (62.5%) | 9 | 18 | 90 | ±0.46–4.374 (1.655) | 1.538 |
| cihaz-ble-20261116-084559-778.bin | 23 | 13 (56.5%) | 10 | 35 | 140 | ±0.383–5.306 (1.025) | 0.527 |

## Üretilemeyen karelerin sebepleri

- 7 kare · tespit yok
- 13 kare · yeterli ölçüm yok (1/3)
- 9 kare · yeterli ölçüm yok (2/3)
- 4 kare · yeterli ölçüm yok (0/3)

## Okuma

- Konum, tespitin **analiz çerçevesindeki x/z** geçmişinin ortalamasıdır; son ölçümün kopyası değildir.
- Belirsizlik standart hata + hücre tabanı + eksik tur payıdır; gürültüyle artar, veri azsa `null` döner.
- `erken-son medyan`, aynı izin ilk kestirimi ile son kestirimi arasındaki mesafedir; referans değil, kendi kendine tutarlılık ölçüsüdür.

## Sınırlar (hüküm değil)

- **Mutlak konum referansı YOK**: kayıtlarda BLE RSSI/çıpa/barometre bulunmuyor; `#2/#3` konum kapısından reddediliyor. Bu sayılar gerçek dünya koordinatı değildir.
- Konum çerçevesi tarama sırası ızgarasından kurulur (hücre = tarama sırası); metre iddiası yoktur.
- Sentetik geometri testi (`ui/live/__tests__/livePositionEstimate.test.js`) bilinen doğru konuma yakınsamayı ve gürültü-belirsizlik monotonluğunu kilitler; gerçek kayıtta aynı etiket yoktur.
- SİMÜLASYON: kayıt 250 ms turlara bölünür; gerçek BLE paket zamanlaması/operatör etkileşimi yoktur.
