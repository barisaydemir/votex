# Radar kipi — hedefe kilitli çekim (önce/sonra)

<!-- AUTO:s0 -->
Tarih: 10 Kasım 2026 · Durum: ölçüldü (gerçek kayıtlar, üretim zinciri)

Ölçülen: hedef gövdenin **dikey kadraj payı** (ekran yüksekliğinin oranı).
ÖNCE = bugünkü içerik kadrajı (`frameLiveScene`); SONRA = hedef kilit pozu
(`flyCameraPose`, `flyCameraTo` ile aynı kural). Hedef `radarFocusTarget`:
en güçlü ÖLÇÜLMÜŞ genlikli, ölçülmüş kutusu olan tespit.

Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`

| kayıt | tespit | hedef | disk yarıçapı | önce pay | sonra pay | önce mesafe | sonra mesafe | kilit |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 10 | metal · r 1.00 m | 11.55 m | 8.1 % | 23.3 % | 31.57 m | 9.60 m | uygulandı |
| cihaz-ble-20261213-113046-968.bin | 35 | metal · r 3.00 m | 28.55 m | 3.1 % | 19.3 % | 66.02 m | 10.20 m | uygulandı |
| cihaz-ble-20261213-113017-489.bin | 4 | metal · r 7.03 m | 11.05 m | 24.7 % | 29.9 % | 34.45 m | 23.86 m | uygulandı |

Özet (3 kayıt): medyan pay 8.1 % → 23.3 % · 2.9×.
<!-- /AUTO:s0 -->

## Hüküm

<!-- AUTO:s1 -->
- Hedef kilidi kadraj payını 8.1 % → 23.3 % çıkarıyor (medyan).
- Bu bir GEOMETRİK izdüşüm ölçümüdür: nesnenin görünürlüğü/örtülmesi ölçülmedi.
<!-- /AUTO:s1 -->

## Sınırlar

<!-- AUTO:s2 -->
- "Hedef" = tespit listesinin en güçlü üyesi; operatörün doğruladığı nesne değil.
- `flyCameraDistance` tabanı 4 m'dir: küçük hedefte kamera en yakın 9,6 m'ye iner —
  pay bu tabanla sınırlıdır (kural değiştirilmedi, ölçüldü).
- Ölçüm eşik/hassasiyet DEĞİŞTİRMEZ; yalnız iki kamera pozunun payını karşılaştırır.
<!-- /AUTO:s2 -->
