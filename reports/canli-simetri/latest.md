# CANLI 3D — gerçek kayıtlarda simetri ve sınıf dökümü

Ölçüm: 25 Ekim 2026 · sürüm 0.4.395 · kaynak `%APPDATA%\Votex\recordings` (5 kayıt)
Ham çıktı: [raw-probe.txt](raw-probe.txt)

## Yöntem (ürünün kendi yolu)

1. Kayıt baytları `liveStream.pointsFromRecordingBase64` ile çözülür (panel de bunu yapar),
   eşleme `deviceProfile.recordingDeviceMapping` + kaydın kendi 12 sütunundan.
2. `liveRecording.createRecording` → oynatma planı (çerçeve kaydın sınırlarına BÜYÜTÜLÜR).
3. `liveSurface.drawSurface` (sahne yok; hücreler aynı yerleştirme kuralından) → `surface.cells`.
4. `liveAnalysis.analyzeLiveCells` → HİBRİT motoru (`structureTiers.buildStructureDetections`),
   varsayılan hassasiyet %50; düşük bölgeler görünsün diye ayrıca %100.

Operatörün HİBRİT çerçevesi 6 × 8 m (arayüz belleği). Kayıt büyükse çerçeve büyür;
küçülmez (`frameScale.fitFrameToBounds`). Operatör tercihi YOKSA taban kaydın ölçülen sınırıdır
(bkz. Bulgu 2).

## Kayıt bazında özet (%50, operatör çerçevesi)

| kayıt | bayt | nokta | çerçeve (m) | ızgara | hücre | tespit | metal | düşük | simetrisi güvenilir | sınıfı simetri değiştirdi | analiz |
|---|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261021-145804-380 | 155 688 | 3 280 | 12,40 × 14,70 | 96 | 836 | 24 | 24 | 0 | 0 | 0 | 13,8–21,6 ms |
| cihaz-ble-20261021-150159-582 | 48 191 | 1 130 | 6,00 × 8,00 | 96 | 75 | 4 | 4 | 0 | 0 | 0 | 0,5–1,9 ms |
| cihaz-ble-20261024-152710-967 | 11 210 | 225 | 6,00 × 8,00 | 96 | 192 | 8 | 7 | 1 | 0 | 0 | 1,3–2,3 ms |
| cihaz-ble-20261024-152740-682 | 12 817 | 273 | 6,50 × 9,60 | 96 | 151 | 8 | 8 | 0 | 0 | 0 | 0,9–1,5 ms |
| cihaz-ble-20261024-152847-251 | 98 066 | 1 990 | 12,10 × 13,20 | 96 | 1 118 | 48 | 48 | 0 | 0 | 0 | 9,2–12,2 ms |
| **TOPAM** | | | | | | **92** | **91** | **1** | **0** | **0** | |

## Düşük bölgelerde simetri (asıl ölçü)

Yalnız düşük (negatif) kümelerde simetri ölçülür; metal sınıfı yayılımdan gelir, simetri yazılmaz.
Beş kayıtta %50'de 91 metal var; simetri yüzdesi **yok** (kural gereği). Tek düşük bölge:

| # | kayıt | hücre | ayak izi | simetri (en asimetrik) | eksenler | sütun | güvenilir | sınıf | neden |
|---|---|---|---|---|---|---|---|---|---|
| 5 | 152710-967 | 1 | 0,06 × 0,08 m | — | — | 0 | hayır | BOŞLUK | tek hücre: simetri ölçülemez; açıklık 0,06 m < 0,45 m |
| 1 | 145804-380 (%100) | 17 | 0,65 × 0,92 m | **%64** | x %64 · y %83 | **5** | **EVET** | BOŞLUK | geometrik kural ODA derdi; iki eksen de asimetrik (<%85 / <%90) → **sınıfı simetri değiştirdi** |
| 1 | 152740-682 (%100) | 15 | 0,54 × 0,40 m | %86 | x %86 · y %92 | 4 | hayır | BOŞLUK | ölçü var ama 4 sütun < 5 → sınıf değişmedi; zaten açıklık 0,40 m < 0,45 m |
| 1 | 152710-967 (%100) | 1 | 0,06 × 0,08 m | — | — | 0 | hayır | BOŞLUK | tek hücre |

%100'de de 5 kayıtta toplam **3** düşük bölge var; yalnız **1**'i güvenilir ölçü taşıyor.

## Sınıf gerekçeleri (kural sırası)

- **METAL** — pozitif küme; simetri ölçülmez, sınıf yayılımdan (`metalSignature`).
- **TÜNEL** — uzamış (oran ≥ 2,5 ve hücre ≥ 5) ya da güvenilir simetride tek eksende asimetrik
  (en asimetrik eksen < %85, öteki ≥ %90).
- **BOŞLUK** — açıklık < 0,45 m (`SHAPE_BANDS.jar.sizeMin`) ya da güvenilir simetride iki eksende
  asimetrik.
- **ODA** — açıklık ≥ 0,45 m, uzamış değil, güvenilir simetride simetrik (≥ %85); ölçü yoksa eski
  hücre kuralı.

## Bulgu 1 — simetri kuralı gerçek kayıtlarda neredeyse hiç iş görmüyor

Varsayılan %50'de 5 kayıtta **hiç düşük bölge yok** (92 tespitin 91'i metal, 1'i 0,1 m'lik tek
hücre) → simetri sütunu tüm satırlarda "—". Kural ancak %100'e çıkınca 3 düşük bölge görüyor ve
bunların 1'i ölçülebilir. Yani "her tespit için simetri yüzdesi" isteği bu veride **metal olmayan,
ölçülebilir bölge yokluğu** nedeniyle büyük ölçüde boş dönüyor: 92 satırın 89'u simetrisiz.

## Bulgu 2 — kayıtlı operatör çerçevesi yoksa çerçeve 30 m'de kalıyordu (DÜZELTİLDİ)

`liveRecording.planRecording` tabanı operatörün arayüz belleğindeki çerçevesinden başlıyor,
`fitFrameToBounds` yalnız BÜYÜYOR. Bellek boşken taban `FRAME_FALLBACK_M` = 30 m oluyor ve kayıt
küçük olduğu için çerçeve 30 × 30 m'de kalıyordu.

Düzeltme: operatör tercihi YOKSA taban artık kaydın kendi ölçülen sınırıdır
(`frameScale.liveFrameFromBounds`, canlı pencerenin kuralı; 1 cm pay). 30 m varsayılanı yalnız
sınır okunamazsa (nokta yok) kullanılır. Tercih VARSA davranış değişmedi (yalnız büyür); tercih
depoya yazılmaz. Hangi kaynağın kullanıldığı `plan.basis` (`operator|recording|fallback`) ile
yazılır; satır/not "kayıtlı canlı tercih yok" der.

Aynı beş kayıt, operatör tercihi yok (önce → sonra):

| kayıt | nokta | çerçeve önce | hücre önce | çerçeve sonra | hücre sonra | tespit (%50) önce → sonra |
|---|---|---|---|---|---|---|
| 145804-380 | 3 280 | 30,00 × 30,00 | 314 | **12,39 × 14,67** | **843** | 10 → 24 |
| 150159-582 | 1 130 | 30,00 × 30,00 | 30 | **4,07 × 2,90** | **151** | 1 → 10 |
| 152710-967 | 225 | 30,00 × 30,00 | 104 | **5,83 × 6,45** | **192** | 5 → 8 |
| 152740-682 | 273 | 30,00 × 30,00 | 68 | **6,47 × 9,53** | **147** | 3 → 8 |
| 152847-251 | 1 990 | 30,00 × 30,00 | 433 | **12,07 × 13,19** | **1 125** | 15 → 47 |

Hücre boyu 0,31 m → 0,13 m (3 280 noktalı kayıt). Simetri ölçülebilir düşük bölge **0 → 1**:
3 280 noktalı kayıtta %100'de 17 hücrelik bölge, simetri %64 (x %64 · y %83), **5 sütun** →
sınıf geometrik ODA'dan **BOŞLUK**'a döndü. Tercih VARKEN sayılar aynı kaldı
(6 × 8 m → 12,40 × 14,70 m · 836 hücre · dışarıda 0).

## Sınırlar

- Etiket (ground truth) yok: bu ölçüm "simetri sınıfı doğru mu" sorusunu değil, "simetri ölçüsü
  hangi tespitte var ve hangi sınıfa yol açtı" sorusunu cevaplar.
- %50'de düşük bölge yokluğu bir tespit kalitesi kanıtı DEĞİL; eşiğin bu veride negatif küme
  üretmediğini söyler.
- Simetri "eğim" vekilidir: top-down haritada çatı eğimi doğrudan görünmez.
