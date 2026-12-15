# Canlı 3D tespit konumu — gerçek kayıtlarda kestirim

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid` → `shouldAutoAnalyze` → `analyzeLiveCells` (iz) → `updatePositionEstimates`
- Mod: iz kimliği/yaşı + analiz çerçevesindeki x/z geçmişi; en az 3 gerçek ölçüm
- Zaman modeli: cihaz turu 250 ms · analiz aralığı 2500 ms · pencere 60 s (SİMÜLASYON)
- Birim: **çerçeve birimi** (mutlak konum/çıpa yok; metre iddiası yok)
- Ölçüm: 2026-12-13T13:09:57.439Z
<!-- /AUTO:s0 -->

## Varsayımlar (açık)

<!-- AUTO:s1 -->
- konum çerçeveye/saha tarama uzayına GÖRELİDİR; mutlak çıpa/BLE RSSI yok
- x/y, tespitin analiz çerçevesindeki/saha tarama uzayındaki yatay konumudur; mutlak ölçüm değildir
- ilk konum sıfır kabul edilmez; yalnız tekrarlı ölçümlerin ortalamasıdır
- belirsizlik bir MODELDİR (standart hata + hücre tabanı), ölçülmüş doğruluk değildir
- hareket hızı TUR/KARE başınadır (m/tur · birim/tur); saniye ölçülmediği için m/s değildir
<!-- /AUTO:s1 -->

## Havuz

<!-- AUTO:s2 -->
| kare | konum üretilen | üretilemeyen | kapsam | kestirim | belirsizlik aralığı |
|---|---|---|---|---|---|
| 61 | 48 | 13 | 78.7% | 271 | ±0.354–5.173 |
<!-- /AUTO:s2 -->

## Kayıt bazında

<!-- AUTO:s3 -->
| kayıt | kare | konum üretilen | üretilemeyen | iz | kestirim | belirsizlik min–maks (medyan) | erken-son medyan |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 20 | 16 (80%) | 4 | 14 | 84 | ±0.354–4.745 (1.351) | 0.316 |
| cihaz-ble-20261213-113046-968.bin | 23 | 18 (78.3%) | 5 | 43 | 139 | ±0.355–3.046 (0.905) | 0.463 |
| cihaz-ble-20261213-113017-489.bin | 18 | 14 (77.8%) | 4 | 9 | 48 | ±0.413–5.173 (1.235) | 0.776 |
<!-- /AUTO:s3 -->

## Üretilemeyen karelerin sebepleri

<!-- AUTO:s4 -->
- 5 kare · tespit yok
- 3 kare · yeterli ölçüm yok (1/3)
- 5 kare · yeterli ölçüm yok (2/3)
<!-- /AUTO:s4 -->

## Okuma

<!-- AUTO:s5 -->
- Konum, tespitin **analiz çerçevesindeki x/z** geçmişinin ortalamasıdır; son ölçümün kopyası değildir.
- Belirsizlik standart hata + hücre tabanı + eksik tur payıdır; gürültüyle artar, veri azsa `null` döner.
- `erken-son medyan`, aynı izin ilk kestirimi ile son kestirimi arasındaki mesafedir; referans değil, kendi kendine tutarlılık ölçüsüdür.
<!-- /AUTO:s5 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s6 -->
- **Mutlak konum referansı YOK**: kayıtlarda BLE RSSI/çıpa/barometre bulunmuyor; `#2/#3` konum kapısından reddediliyor. Bu sayılar gerçek dünya koordinatı değildir.
- Konum çerçevesi tarama sırası ızgarasından kurulur (hücre = tarama sırası); metre iddiası yoktur.
- Sentetik geometri testi (`ui/live/__tests__/livePositionEstimate.test.js`) bilinen doğru konuma yakınsamayı ve gürültü-belirsizlik monotonluğunu kilitler; gerçek kayıtta aynı etiket yoktur.
- SİMÜLASYON: kayıt 250 ms turlara bölünür; gerçek BLE paket zamanlaması/operatör etkileşimi yoktur.
<!-- /AUTO:s6 -->
