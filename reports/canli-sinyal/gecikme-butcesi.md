# Canlı sinyal — uçtan uca GECİKME BÜTÇESİ (6. madde)

Bu dosya ELLE yazılır, SAYILARI elle yazılmaz: aşağıdaki `AUTO` blokları sonda
koşumunda ölçümden üretilir (`scripts/liveLatencyProbe.mjs` →
`scripts/reportBlocks.mjs`). Sayı kaynağı `reports/canli-sinyal/gecikme-butcesi.json`dur.

<!-- AUTO:header -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Tur sayısı: 20 · hassasiyet: %50
- Bütçe: 360 ms (yakalama 35 · defter 5 · tespit 145 · analiz notu 5 · panel çizimi 170) — en kötü tur ×2 pay, taban pay
- Ölçüm: 2026-12-13T12:38:47.703Z
<!-- /AUTO:header -->

## Kayıt / aşama tablosu

<!-- AUTO:records -->
| kayıt | yol | tur | yakalama | defter | tespit | not | render | toplam | bütçe | en yavaş |
|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | step-grid | 20 | 0.8 | 0.4 | 7 | 0 | 8.3 | 16.5 | ✔ içinde | panel çizimi 14.7 ms |
| cihaz-ble-20261213-113046-968.bin | step-grid | 20 | 3.1 | 1.6 | 31.7 | 0 | 36.7 | 73.1 | ✔ içinde | panel çizimi 100 ms |
| cihaz-ble-20261213-113017-489.bin | step-grid | 20 | 0.5 | 0.1 | 3.9 | 0 | 4.8 | 9.3 | ✔ içinde | panel çizimi 7.7 ms |
<!-- /AUTO:records -->

## Havuz (kayıt medyanlarının medyanı)

<!-- AUTO:pool -->
| aşama | pay (ms) | bütçe (ms) | pay oranı |
|---|---|---|---|
| capture | 0.8 | 35 | 5% |
| ledger | 0.4 | 5 | 2% |
| detection | 7 | 145 | 42% |
| note | 0 | 5 | 0% |
| render | 8.3 | 170 | 50% |
| **toplam** | **16.5** | **360** | 100% |

- Bütçe: en kötü tur ×2 pay + taban pay (aşama bütçeleri bu ölçümden).
- Bütçeyi aşan kayıt: yok
- Toplam bütçe İÇİNDE (16.5 / 360 ms)
- En yavaş havuz aşaması: panel çizimi 8.3 ms — hiçbir aşama bütçeyi AŞMADI.
<!-- /AUTO:pool -->

## Sınırlar (hüküm değil)

- Bu ölçüm bir SİMÜLASYONDUR: gerçek kayıt büyüyen canlı akış gibi beslenir; donanım/BLE tur zamanlaması (yakalama) ve kamera/DOM/GPU çizimi ölçülmez.
- `yakalama` kaydın base64'ten çözülmüş noktalarından tur başına dilimdir (yeni BLE okuması yok); gerçek cihaz okuması değildir.
- `render` yüzey kurulumu (`buildDataGrid`) + liste (`objectRows`) yolunu ölçer; 3B gövde/GPU kare süresi ve DOM boyama süresi ölçülmez.
- Aşama süreleri tur başına medyandır; toplam bu medyanların toplamıdır — tek bir turun gerçek toplamı değil.
