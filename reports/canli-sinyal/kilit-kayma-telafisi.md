# Kilit kayma telafisi — öncesi/sonrası (gerçek kayıt)

- Ölçüm: 2026-12-05T18:16:53.574Z · 40 kayıt · pencere 90 s
- Zincir: kayıt → `measureLedgerIdentity(collectPasses)` (üretim analizi) → her turdaki her tespit bir kilit tohumu; her tohum sonraki turlara `lockTarget` ile taşınır.
- `taban` = bugünkü kilit (`predict:false`) · diğer satırlar = tahmin modelleri (`predict:true`).
- Kimlik kaybı = kilit bırakma. Yanlış birleştirme = kabul edilen tahmin çiftinin, aynı fikstürdeki ÜRETİM eşleşmelerinden okunan ölçü/güç p90 kapısından geçmemesi.
- ÜRETİM: TARGET_LOCK_PREDICT_DEFAULT = false · model {"velocityScale":1,"padCells":1,"maxCells":4} · günlük `live/lockLog` yalnız kilit DEĞİŞTİĞİNDE satır üretir; #live-lock-log son 5 olayı en yeni başta tutar.

## Önceki ölçümler (geçmiş dosyası)

- 2026-12-05T17:36:36.106Z · 20 kayıt · taban 8123/15087 (%54) · mevcut 8083/15410 (%52) · tahmin 125 · yanlış 2/125 (%2)
- 2026-12-05T18:06:47.928Z · 40 kayıt · taban 14286/29354 (%49) · mevcut 14218/29814 (%48) · tahmin 210 · yanlış 8/210 (%4)
- 2026-12-05T18:10:18.159Z · 40 kayıt · taban 14321/29042 (%49) · mevcut 14253/29497 (%48) · tahmin 207 · yanlış 6/207 (%3)

## Havuz — öncesi/sonrası

| kural | kilit-tur | bırakma | bırakma/tur | tahmin | yanlış birleştirme | belirsizlik medyan | p90 |
|---|---|---|---|---|---|---|---|
| taban | 29042 | 14321 | %49 | 0 | — | — | — |
| mevcut (hız×1 + 1 hücre · sınır 4) | 29497 | 14253 | %48 | 207 | 6/207 (%3) | 3.4 | 3.9 |
| tam+1h (hız×1 + 1 hücre · sınır 3) | 29093 | 14310 | %49 | 33 | 0/33 (%0) | 2.8 | 3 |
| tam+2h (hız×1 + 2 hücre · sınır 4) | 29178 | 14304 | %49 | 76 | 7/76 (%9) | 3.7 | 4 |

- Taban kaybının hücre dağılımı: medyan 5.18 · p90 10.21 hücre (14321 kayıp).
- YANLIŞ BİRLEŞTİRME TABANI: kabul edilen 14721 taban eşleşmesinden 7050 tanesi imza kapısından geçmiyor (%48) — tahmin modelinin "artırıp artırmadığı" bununla kıyaslanır.
- Tahmin sınırı (üretim): 4 hücre · hız ölçülmedi (tek tur) 9184 · ölçü bandı uymadı 4944 · tahmin belirsizliği 122 · tahmin adayı belirsiz 3

## Kayıt bazında

| kayıt | tur | taban bırakma | mevcut bırakma | tam+1h bırakma | tam+2h bırakma |
|---|---|---|---|---|---|
| cihaz-ble-20261205-180301-587.bin | 34 | 262/641 | 262/641 | 262/641 | 262/641 |
| cihaz-ble-20261205-175902-529.bin | 35 | 204/492 | 204/493 | 204/492 | 204/492 |
| cihaz-ble-20261205-175459-648.bin | 33 | 132/202 | 132/204 | 132/202 | 132/208 |
| cihaz-ble-20261205-175312-506.bin | 29 | 115/253 | 115/253 | 115/253 | 115/253 |
| cihaz-ble-20261205-174848-911.bin | 29 | 81/299 | 81/299 | 81/299 | 81/299 |
| cihaz-ble-20261205-174129-322.bin | 35 | 144/255 | 133/268 | 144/255 | 144/256 |
| cihaz-ble-20261205-173807-096.bin | 31 | 129/220 | 129/220 | 129/220 | 129/220 |
| cihaz-ble-20261205-173611-980.bin | 30 | 90/571 | 90/575 | 90/571 | 90/571 |
| cihaz-ble-20261205-172803-429.bin | 34 | 77/199 | 77/199 | 77/199 | 77/199 |
| cihaz-ble-20261205-142903-212.bin | 34 | 250/448 | 247/490 | 250/448 | 250/448 |
| cihaz-ble-20261205-142650-614.bin | 32 | 133/211 | 133/212 | 133/211 | 133/211 |
| cihaz-ble-20261205-142239-736.bin | 35 | 158/371 | 158/372 | 158/371 | 158/372 |
| cihaz-ble-20261205-122418-082.bin | 11 | 44/49 | 44/49 | 44/49 | 44/49 |
| cihaz-ble-20261205-122241-112.bin | 28 | 118/193 | 118/195 | 118/195 | 118/195 |
| cihaz-ble-20261205-121759-070.bin | 34 | 56/492 | 56/499 | 56/499 | 56/510 |
| cihaz-ble-20261205-115533-424.bin | 19 | 1261/2003 | 1258/2012 | 1259/2005 | 1259/2007 |
| cihaz-ble-20261205-112622-735.bin | 14 | 230/264 | 230/267 | 230/264 | 229/265 |
| cihaz-ble-20261205-112312-600.bin | 31 | 84/169 | 84/169 | 84/169 | 84/170 |
| cihaz-ble-20261205-110752-907.bin | 25 | 86/157 | 86/157 | 86/157 | 86/157 |
| cihaz-ble-20261205-090815-593.bin | 32 | 2084/4025 | 2081/4069 | 2084/4035 | 2084/4042 |
| cihaz-ble-20261205-090032-912.bin | 35 | 233/450 | 233/450 | 233/450 | 233/450 |
| cihaz-ble-20261205-084015-712.bin | 32 | 558/1346 | 558/1371 | 558/1346 | 557/1349 |
| cihaz-ble-20261205-081514-546.bin | 35 | 445/929 | 418/1065 | 445/929 | 445/929 |
| cihaz-ble-20261205-074608-450.bin | 19 | 897/1400 | 894/1429 | 897/1403 | 894/1417 |
| cihaz-ble-20261205-074436-931.bin | 11 | 7/24 | 7/24 | 7/24 | 7/24 |
| cihaz-ble-20261205-074338-556.bin | 20 | 46/274 | 46/278 | 46/274 | 46/274 |
| cihaz-ble-20261205-012523-130.bin | 35 | 580/877 | 580/879 | 580/877 | 580/877 |
| cihaz-ble-20261205-011249-363.bin | 29 | 776/1206 | 775/1224 | 775/1209 | 775/1210 |
| cihaz-ble-20261205-010923-824.bin | 32 | 133/222 | 133/222 | 133/222 | 133/222 |
| cihaz-ble-20261205-010759-052.bin | 35 | 179/565 | 179/573 | 179/569 | 179/570 |
| cihaz-ble-20261204-233234-312.bin | 31 | 108/152 | 108/152 | 108/152 | 108/152 |
| cihaz-ble-20261204-220240-347.bin | 35 | 35/304 | 35/304 | 35/304 | 35/304 |
| cihaz-ble-20261204-215731-579.bin | 34 | 251/410 | 251/412 | 251/410 | 251/410 |
| cihaz-ble-20261204-215158-697.bin | 35 | 1354/2624 | 1351/2657 | 1354/2625 | 1354/2651 |
| cihaz-ble-20261204-214855-929.bin | 29 | 59/134 | 59/134 | 59/134 | 59/134 |
| cihaz-ble-20261204-214343-237.bin | 34 | 1241/2391 | 1233/2455 | 1233/2407 | 1233/2410 |
| cihaz-ble-20261204-214119-135.bin | 34 | 465/1331 | 463/1335 | 465/1334 | 465/1335 |
| cihaz-ble-20261204-213622-445.bin | 33 | 423/1015 | 419/1015 | 423/1015 | 423/1017 |
| cihaz-ble-20261204-213419-935.bin | 35 | 411/982 | 411/982 | 411/982 | 411/982 |
| cihaz-ble-20261204-213010-763.bin | 35 | 382/892 | 382/893 | 382/892 | 381/896 |

## Karar

- **Varsayılan KAPALI** (üretim: false).
- En iyi aday **mevcut** — bırakma %49 → %48 (kazanç var), yanlış birleştirme 6/207 (%2,9; taban %47,9).
- Gerekçe: yanlış birleştirme bütçesi aşıldı — 6/207 (%2,9), bütçe 3/125 (%2,4).
- Sınırlar: taban kaybı bir "gerçek cisim" etiketi değil, kilit bırakmasıdır; fikstür bu makinedeki kayıtlardır, saha hükmü değildir. Yanlış birleştirme denetimi yalnız KABUL EDİLEN tahmin çiftlerine bakar.

## Günlük geçmişi (panel)

- `#live-lock-log` son 5 olayı EN YENİ BAŞTA gösterir; depo yuvanın kendi metnidir, panelde ikinci dizi yok.
- Olay yalnız gerçek değişimde doğar (düşme / tahminli taşıma / kimlik değişimi). Geçmişi boşaltan noktalar: kilit DÜŞTÜKTEN sonraki ilk başarılı kilit (temiz sayfa), odak bırakma, sahne temizleme, oturum kapanışı. Kilit ayaktayken yapılan seçim geçmişi SİLMEZ (günlük oturumun kilit olaylarıdır, son seçimin değil).
- Sınır testleri `ui/live/__tests__/lockLogHistory.test.js`: 0 kayıt (boş günlük + temizleme), 1 kayıt, tam 5, 6. olay, tekrar aynı olaylar, satır sonu katlama, boş satır, DOM adaptörü. Kapasite sabittir (çağrıya göre değişmez); üçüncü argümanın yok sayıldığı da test edilir.
- Üretim varsayılanı KAPALI olduğundan "kilit taşındı (tahmin)" satırı sahada yalnız bayrak açıkken görünür; düşme/kimlik satırları aynen kalır.

## Sadeleştirme (taze gözden geçirme)

- **Atılan gereksiz durum:** `pushLockLog`un test-only `capacity` parametresi ve üretimde hiç uğranmayan `limit === 0` dalı kaldırıldı; kırpma tek sabitten (`LOCK_LOG_CAPACITY - 1`). Sınır testleri artık gerçek kapasiteyle (0/1/5/6. olay) yazılıyor.
- **Daralan yüzey:** satır ayrıştırma (`logLines`) modül içine alındı; dışa açık tek kural `pushLockLog`, tek sabit `LOCK_LOG_CAPACITY`.
- **Korunan kurgu:** DOM yazımı ayrı adaptörde (`lockLogView.writeLockLog`) kaldı — yuva metni tek depo kalır ve sınır testi gerçek `textContent` üzerinde çalışır; panelde ikinci dizi yok.
- **Yorumlar kodla hizalandı:** panelde "yeni seçim" diye anılan temizleme gerçekte "kayıp sonrası ilk başarılı kilit"tir; tahmin varsayılanının gerekçesi rapordaki güncel koşumla aynı sayıyı (6/207) taşır.

## Uygulama

- `ui/live/targetLock.js`: `lockVelocity`/`lockPrediction` + `lockTarget({predict, predictModel})` — tahminli eşleşme `estimated` ve `uncertaintyCells` ile etiketlenir; belirsizlik/band/tek-aday kapıları burada.
- `ui/live/lockLog.js`: `lockChangeText` — YALNIZ bırakma / tahminli taşıma / kimlik değişiminde satır (kimlik kaybı hücre+metre, yeni tespit, eşik kaynakları); `pushLockLog(text, event)` son `LOCK_LOG_CAPACITY` (5) olayı en yeni başta tutar — kapasite parametresi YOK, kırpma tek sabitten.
- `ui/live/targetLock.js`: tahmin varsayılanının gerekçesi raporun GÜNCEL koşumuyla aynı sayıyı taşır (6/207 %2,9; tekrar 8/210; bütçe 3/125).
- `ui/live/lockLogView.js` + `#live-lock-log`: geçmiş yuvanın KENDİ metninde (panelde ikinci dizi yok); sıfırlama/temizleme yuvayı boşaltır.
- `ui/live/livePanel.js` + `index.html`: kilit geçmişi (son 3 konum), `cellStepOf` hücre boyu, çok satırlı günlük yuvası.
- Testler: `ui/live/__tests__/lockDrift.test.js` (telafi + günlük), `scripts/liveLockDriftProbe.test.js` (ölçüm), `scripts/lockDriftWiring.test.js` (zincir).
