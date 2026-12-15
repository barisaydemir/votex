# Canlı sinyal — duyarlı analiz bütçesi (Fikir 9)

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Tur sayısı: 30 · hassasiyet: %50
- Bütçe payı: **%5** (analiz, duvar saatinin en fazla bu kadarını kullanır)
- Seçenekler: 1 s · 2,5 s · 5 s · varsayılan 2,5 s
- Ölçüm: 2026-12-13T13:09:25.844Z
<!-- /AUTO:s0 -->

## Gerçek kayıtlar — ölçülen analiz maliyeti

<!-- AUTO:s1 -->
| kayıt | yol | tur | maliyet med (ms) | p90 | en yüksek | 1 s'de en yüksek pay | 1 s bütçe med | 1 s bütçe p90 | 1 s uzatılan |
|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | step-grid | 30 | 4,2 | 6,6 | 8,4 | 0,8% | 1 s | 1 s | 0/30 |
| cihaz-ble-20261213-113046-968.bin | step-grid | 30 | 25,5 | 52,8 | 63,4 | 6,3% | 1 s | 1,06 s | 3/30 |
| cihaz-ble-20261213-113017-489.bin | step-grid | 30 | 2,6 | 3,8 | 5,1 | 0,5% | 1 s | 1 s | 0/30 |
<!-- /AUTO:s1 -->

## Havuz (tüm gerçek turlar)

<!-- AUTO:s2 -->
- Ölçülen tur: **90** · maliyet medyan **3,95 ms** · p90 **41 ms** · en yüksek **63,4 ms**

| seçilen aralık | bütçe medyan | bütçe p90 | uzatılan tur |
|---|---|---|---|
| 1 s | 1 s | 1 s | 3/90 |
| 2,5 s | 2,5 s | 2,5 s | 0/90 |
| 5 s | 5 s | 5 s | 0/90 |
<!-- /AUTO:s2 -->

## Bütçe kuralı — sentetik doğrulama (gerçek ölçüm değil)

<!-- AUTO:s3 -->
| analiz maliyeti | seçilen | bütçe aralığı | satır |
|---|---|---|---|
| 0 ms | 1 s | 1 s | analiz bütçesi %5 · — ms analiz → 1 s aralık · seçilen yeterli |
| 20 ms | 1 s | 1 s | analiz bütçesi %5 · 20 ms analiz → 1 s aralık · seçilen yeterli |
| 84 ms | 1 s | 1,68 s | analiz bütçesi %5 · 84 ms analiz → 1,68 s aralık · seçilen 1 s uzatıldı |
| 84 ms | 2,5 s | 2,5 s | analiz bütçesi %5 · 84 ms analiz → 2,5 s aralık · seçilen yeterli |
| 10000 ms | 1 s | 10 s | analiz bütçesi %5 · 10000 ms analiz → 10 s aralık · seçilen 1 s uzatıldı |
<!-- /AUTO:s3 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s4 -->
- Bu koşum **gerçek bir zamanlayıcı değildir**: her turda analiz koşulur ve maliyet ölçülür; bütçe aralığı bu maliyetlerden HESAPLANIR. 30 tur = 7,5 s'lik pencere; 60 s'lik canlı oturum ve operatör etkileşimi simüle edilmedi.
- Gerçek kayıtta **hareket/nesne etiketi (ground truth) yok**; maliyet ve aralık ölçülür, tespit doğruluğu hükmü verilmez.
- Kayıt büyüyen canlı akış gibi beslenir; BLE paket zamanlaması, donanım ve operatör tıklaması yoktur.
- Bütçe yalnız EŞ ZAMANLI analizi seyreltir; operatörün seçtiği aralığın altına inmez ve elle 🔎 analizini sınırlamaz.
<!-- /AUTO:s4 -->
