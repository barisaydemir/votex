# Desen rozeti — kayıt oynatımında görünme oranı

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Kare sınırı: ≤40 · ölçüm: 2026-11-10T07:54:20.768Z
- Taranan kayıt: **37** · haritalı (oynatmada yüzey çizilir): **1** · haritasız: **36**
- Zincir: `pointsFromRecordingBase64` → `createRecording` → `recordingSlice` → `buildDataGrid` → `analyzeLiveCells` → `followPatternConsistency` (üretim panelinin oynatma yolu).

## Kayıt özeti

| kayıt | nokta | kare | rozet adayı satır | rozetli satır | pay | rozetli kare | benzersiz rozetli/aday | son kare |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261106-142521-049.bin | 6 | 6 | 0 | 0 | %— | 0/6 (%0) | 0/0 (%—) | 0/0 (%—) |

## Haritasız kayıtlar (oynatmada rozet SORULAMAZ)

| kayıt | sebep |
|---|---|
| cihaz-ble-20261109-161614-336.bin | konumlu nokta yok |
| cihaz-ble-20261109-160906-037.bin | konumlu nokta yok |
| cihaz-ble-20261109-155225-404.bin | konumlu nokta yok |
| cihaz-ble-20261106-142525-104.bin | konumlu nokta yok |
| cihaz-ble-20261106-142521-441.bin | konumlu nokta yok |
| cihaz-ble-20261106-142518-840.bin | konumlu nokta yok |
| cihaz-ble-20261106-142516-568.bin | konumlu nokta yok |
| cihaz-ble-20261106-101406-553.bin | konumlu nokta yok |
| cihaz-ble-20261105-151510-481.bin | konumlu nokta yok |
| cihaz-ble-20261105-143212-892.bin | konumlu nokta yok |
| cihaz-ble-20261105-093154-591.bin | konumlu nokta yok |
| cihaz-ble-20261104-161306-264.bin | konumlu nokta yok |
| cihaz-ble-20261104-145710-720.bin | konumlu nokta yok |
| cihaz-ble-20261104-145338-560.bin | konumlu nokta yok |
| cihaz-ble-20261104-143206-999.bin | konumlu nokta yok |
| cihaz-ble-20261104-132631-315.bin | konumlu nokta yok |
| cihaz-ble-20261104-121454-428.bin | konumlu nokta yok |
| cihaz-ble-20261102-142808-809.bin | konumlu nokta yok |
| cihaz-ble-20261031-125042-285.bin | konumlu nokta yok |
| cihaz-ble-20261030-082516-393.bin | konumlu nokta yok |
| cihaz-ble-20261029-162111-136.bin | konumlu nokta yok |
| cihaz-ble-20261029-110030-677.bin | konumlu nokta yok |
| cihaz-ble-20261029-105553-541.bin | konumlu nokta yok |
| cihaz-ble-20261029-104841-255.bin | konumlu nokta yok |
| cihaz-ble-20261029-103318-171.bin | konumlu nokta yok |
| cihaz-ble-20261029-082305-975.bin | konumlu nokta yok |
| cihaz-ble-20261027-105444-442.bin | konumlu nokta yok |
| cihaz-ble-20261027-103132-021.bin | konumlu nokta yok |
| cihaz-ble-20261025-123347-990.bin | konumlu nokta yok |
| cihaz-ble-20261025-113624-846.bin | konumlu nokta yok |
| cihaz-ble-20261025-111538-986.bin | konumlu nokta yok |
| cihaz-ble-20261024-152847-251.bin | konumlu nokta yok |
| cihaz-ble-20261024-152740-682.bin | konumlu nokta yok |
| cihaz-ble-20261024-152710-967.bin | konumlu nokta yok |
| cihaz-ble-20261021-150159-582.bin | konumlu nokta yok |
| cihaz-ble-20261021-145804-380.bin | konumlu nokta yok |

## Aynı kayıtlar CANLI yolda (oynatma DEĞİL) — rozet ölçümü

Oynatma ölçülemediği için en yakın ölçüm: kayıt canlı akış gibi beslenir,
sıra ızgarası (|B|) + canlı pencere + aynı rozet kuralı. Panelde canlı yol
haritayı bu ızgaradan çizer; oynatma ise konumlu nokta ister.

| kayıt | tur | rozet adayı | rozetli | pay | benzersiz rozetli/aday |
|---|---|---|---|---|---|
| cihaz-ble-20261109-161614-336.bin | 40 | 61 | 0 | %0 | 0/61 |
| cihaz-ble-20261109-160906-037.bin | 40 | 31 | 0 | %0 | 0/31 |
| cihaz-ble-20261109-155225-404.bin | 40 | 240 | 45 | %18.8 | 12/137 |

## Toplam (ölçülen kayıtlar)

- Rozet adayı satır-kare: **0** · rozetli: **0** → **%—**
- Benzersiz satır kimliği: aday **0** · rozetli **0** → **%—**

## Kare tablosu (ilk ölçülen kayıt)

| kare | nokta | hücre | gridRes | liste satırı | aday | rozetli | pass |
|---|---|---|---|---|---|---|---|
| 1 | 1 | 1 | 96 | 0 | 0 | 0 | 1 |
| 2 | 2 | 2 | 96 | 0 | 0 | 0 | 2 |
| 3 | 3 | 3 | 96 | 0 | 0 | 0 | 3 |
| 4 | 4 | 4 | 96 | 0 | 0 | 0 | 4 |
| 5 | 5 | 5 | 96 | 0 | 0 | 0 | 5 |
| 6 | 6 | 6 | 96 | 0 | 0 | 0 | 6 |

## Sınırlar (hüküm değil)

- Oynatma SİMÜLASYONU: kareler zamanlayıcıyla değil, plan adımlarından eşit aralıkla seçilir — 120 ms'lik kare ritmi ve operatörün duraklatması yok.
- Rozet yalnız **ölçülebilen** (korelasyon ≥3 ortak kutu) ve **bu karede yeniden ölçülen** satırda doğar; korunan (bayat) satır ve kimliksiz tespit rozet almaz.
- Desen ölçütü 3 kayıtta GENELLENMEDİ (0.4.525): rozet teşhis göstergesidir, nesne kanıtı değildir.
- Tespitler nesne kanıtı değildir; bu rapor yalnız "rozet kaç satırda görünüyor" sorusunu sayar.
