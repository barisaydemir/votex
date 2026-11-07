# Konum kaynağı — eğim mi, konum mu? (0.4.424 ölçümü)

Cihaz: `Proton Elic RB-I M-2 IF` (BLE, 12 alanlı başlıksız satırlar). Hazır profil
`votex-ble-12` bu akışta `x_pos = #2`, `y_pos = #3` diyor; canlı 2B/3B harita da bu
çifti konum sanıp çiziyordu. Ölçüm: **çift konum değil, yerçekimi (eğim)**.

## Ölçüm (arşivdeki 10 dolu kayıt, ÜRETİM yolu)

Yol: `.bin` → `createBtJsonAssembler` → `collectLegacyRows` → `recordingDeviceMapping`
(`votex-ble-12`, birim `cm`) → `legacyPositionEvidence` (birim dönüşümü **sonrası**,
yani metre).

| kayıt | n | \|çift\| ort ± SD | CV | salınım |
|---|---|---|---|---|
| 20261021-145804-380 | 3 280 | 1 040 ± 43 | %4,1 | 14,57 m |
| 20261021-150159-582 | 1 130 | 1 046 ± 15 | %1,5 | 3,97 m |
| 20261024-152710-967 | 225 | 1 002 ± 70 | %7,0 | 6,35 m |
| 20261024-152740-682 | 273 | 1 037 ± 22 | %2,2 | 9,43 m |
| 20261024-152847-251 | 1 990 | 1 034 ± 63 | %6,1 | 13,09 m |
| 20261025-111538-986 | 1 020 | 1 031 ± 50 | %4,8 | 18,05 m |
| 20261025-113624-846 | 5 289 | 1 024 ± 40 | %3,9 | 9,16 m |
| 20261025-123347-990 | 1 398 | 1 033 ± 40 | %3,9 | 8,28 m |
| 20261027-103132-021 | 1 700 | 1 035 ± 34 | %3,3 | 8,71 m |
| 20261027-105444-442 | 2 922 | 1 034 ± 56 | %5,4 | 13,05 m |

Yorum: büyüklük **1G** (1 002–1 046) ve salınım metrelerce — çift **uzamıyor,
dönüyor**. Yol/net yer değiştirme oranı 0,0006–0,038 (en uçta 208 485 · 130).
Haritadaki "yay" bu dönmenin çizimidir.

## Kusur (ölçüldü): kapı hiç ateşlenmiyordu

`positionSource` eşiği ham sayaç birimine göre yazılmıştı:

- `POS_MIN_PAIR_SPAN = 100` — kapıya gelen çift ise **metre** (birim dönüşümü önce
  koşuyor): gerçek salınım 3,97–18,05 → eşiğin altında kalıyordu;
- `POS_MAX_PAIR_CV = 0,05` — üç kayıt (%5,4 · %6,1 · %7,0) bu eşiğin üstünde.

Sonuç: **10 kaydın 10'u `measured`** → canlı 2B/3B harita yerçekimini konum diye
çiziyordu.

## Düzeltme

- Eşik birim sözleşmesine bağlandı: `POS_MIN_PAIR_SPAN = 0,5` (**metre**).
- `POS_MAX_PAIR_CV = 0,20` — ölçülen ayrışma: dönen çift %1,5–7,0 · dolaşan tarama
  %37–58 (serpantin 0,395 · düz yürüyüş 0,578 · düzgün disk ≈ 0,33).
- Sebep metni ölçtüğünü söylüyor ("dönen çift eğim/yönelimdir (yerçekimi
  bileşenleri), konum değil"); **2B harita künyesi**, **kutup künyesi** ile **3B
  çerçeve satırı** aynı kaynaktan yazıyor (panel kendi sebebini kurmuyor).
- İki uzunluk, tek ölçüm: durum satırı **tam** cümleyi, kart içi dar satırlar
  (3B kadraj · 2B künye · kutup) **kısa** künyeyi yazar — `konum yok — çift
  eğim/yönelim (CV %4,1 · salınım 14,57 m)` (**<62 karakter**). Uzun cümle kadraj
  satırını 3+ satıra taşıyıp 3B görünümü sıkıştırıyordu (satır bütçesi ≤2).

Aynı yol yeniden koşuldu: **10/10 kayıt `rotating`** → nokta üretilmiyor, harita
boş kalıyor ve sebep ekranda yazıyor. Oynatma yolu da ölçüldü (üretim:
`pointsFromRecordingBase64` + `recordingDeviceMapping`): **10/10 kayıtta 0 nokta**
ve künye `konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %4,1 ≤ %20 ·
salınım 14,57 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil`
(iki boş dosya: 0 satır, not yok).

## Sınır

- Bu cihazın akışında **konum kanalı yok**: `#1–#3` yerçekimi, `#4–#6` anomali,
  `#7–#9` sabit büyüklüklü yön vektörü (kimliksiz), `#10/#12` tek yönlü sayaç
  değil. Bu yüzden canlı saha haritası bu veriden **kurulamaz**; "yürüyüş izi"
  görüntüsü yerçekimi vektörünün yayıydı.
- Bu düzeltmeden ÖNCE canlı haritadan üretilen "yapı/boşluk" sonuçları o eğim
yayından türemiştir; yeni veriyle yeniden üretilmeden geçerli sayılmamalıdır.
- `#2/#3` çiftinin eğim olarak kullanılması (pitch/roll göstergesi) ayrı bir iş:
  baş (yaw) ölçümü `ui/live/heading.js`te ve pusula alanı olmadığı için kapalı.
- LEGACY DİK hattı **artık aynı kapıda** (0.4.425): `buildLegacyJsonFromMessages`
  belgeyi kurmadan önce çifti ölçüyor; reddedilirse belge üretilmiyor, motor
  çağrılmıyor, önceki DİK haritası/listesi temizleniyor ve sebep panele + durum
  satırına yazılıyor. Ölçüldü (10 gerçek kayıt, hem `cm` hem `m` biriminde):
  **10/10 blok · 0 belge**.
- CSV/DAT **dosya** içe aktarma yolu (`pick_legacy_input` → `legacyMeasurementImport`)
  bu kapıdan geçmiyor: orada koordinatlar dosyanın kendi sütunlarıdır, cihazın
  `#2/#3` çifti değil — ayrı bir sözleşme.
