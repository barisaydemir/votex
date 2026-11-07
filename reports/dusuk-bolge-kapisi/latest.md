# Düşük (negatif) bölge kapısını gevşetmek ne kazandırır? (0.4.413 ölçümü)

İstek (operatör): *"Gerçek kayıtlarda düşük (negatif) bölge kapısını gevşetmenin ne
kazandırıp ne bozduğunu ölç ve raporla; kazanç ölçülmezse eşiği değiştirme."*

**Sonuç: eşikler DEĞİŞTİRİLMEDİ** (`VOID_MIN_SPAN_M` = 0,5 m · `VOID_MIN_CELLS` = 3).
Aşağıdaki ölçüm gösteriyor ki gevşetme **2 objelik gerçek ama marjinal** bir görünürlük
kazandırıyor, karşılığında zayıf kümeleri "onaylı" kademeye terfi ettiriyor ve o bölgeler
**zaten mavi hücre olarak görünüyor**.

## Yöntem (üretim yolu, tek değişken)

Girdi: `%APPDATA%\Votex\recordings` altındaki **10 dolu kayıt**;
hat `recordingDeviceMapping` (hazır 12 sütun profili) → `pointsFromRecordingBase64` →
`planRecording` → `buildDataGrid` (96 ızgara) → tespit.

Kapı kolları için üretim modülünün (`ui/hybrid/structureTiers.js`) **kendi kaynağı** okunup
yalnız `VOID_MIN_SPAN_M` / `VOID_MIN_CELLS` satırları değiştirilerek geçici bir kopya
koşturuldu; kümeler `buildStructureDetections` + `tieredStructureSets` (üretim fonksiyonları)
ile üretildi. **Referans kol** (0,5 m / 3 hücre) üretim yolunun kendisiyle
(`analyzeLiveCells`) karşılaştırıldı ve **birebir eşleşti** (kayıt başına 27 · 10 · 7 · 8 ·
47 · 27 · 63 · 37 · 34 · 46 tespit) — yoksa ölçüm geçersiz sayılacaktı.

## Kol kol ne değişiyor (10 kayıt toplamı)

| kol | tespit | negatif | fark |
|---|---|---|---|
| **taban: 0,5 m / 3 hücre** | **254** | **3** (tek kayıtta) | — |
| 0,5 m / 2 hücre | 254 | 3 | **hiçbir şey** (hücre kapısı bağlayıcı değil) |
| 0,3 m / 3 hücre | 256 | 5 | +2 negatif, 2 kayıtta 1'er tane |
| 0,3 m / 2 hücre | 256 | 5 | 0,3/3 ile aynı |
| 0,15 m / 1 hücre | 257 | 6 | +1 (0,24 × 0,27 m — 0,5 m'nin ALTINDA) |
| 0,1 m / 1 hücre | 259 | 8 | +2 daha (0,26 × 0,46 · 0,26 × 0,31 m — hepsi altında) |

**Pozitifler hiç değişmedi**: metal sayıları kol boyunca aynı (24 · 10 · 7 · 8 · 47 · 27 ·
63 · 37 · 34 · 46). Yani kapı yalnız negatif yolu etkiliyor, yan etkisi yok.

0,3 m'de doğan iki yeni nesne operatörün **en yeni iki taramasında**:

| kayıt | yeni nesne | hücre boyu |
|---|---|---|
| `…20261027-103132-021` | void 0,46 × 0,63 m | 8 × 9 cm |
| `…20261027-105444-442` | void 0,44 × 0,55 m | 11 × 14 cm |

## Hangi kapı düşürüyor (kademe ölçümü)

| kayıt | iddia kapısı sonrası | kademe sonrası | not |
|---|---|---|---|
| `…103132-021` | 1 negatif (0,46 × 0,63 m · `measuredRegion=false` · güven 0,512) | **0** | 0,5 m'lik kapıyı ZATEN geçiyor; düşüren **hassasiyet kademesi** |
| `…105444-442` | 0 (uzun eksen 0,41 m) | 0 | gevşetmeyle doğuyor |
| `…145804-380` | 3 (biri `measuredRegion=false`, güven 0,555) | 3 | kuraldan bağımsız geçen tek kayıt |

Yani gevşetmenin görünür etkisi kısmen **kademe terfisi**: kapıyı 0,3 m yapınca zayıf bir
bölge "ölçülmüş bölge" sayılıp `onaylı`ya yükseliyor. Bu, "iki nesne daha göster" değil
"kararı bir kademe yukarı taşı" demektir.

## Kapının altındaki bölgeler neye benziyor (kapı uygulanmadan)

Küme genişliği **kısa × uzun** (m), `a` = hücre sayısı, `z` = tohumun gücü (motorun kendi
ölçeği, keşif eşiği 1,75):

| kayıt | ≥2 hücrelik düşük kümeler | tek hücre |
|---|---|---|
| `…145804-380` | 0,52 × 0,76 a17 z1,81 · 0,52 × 0,61 a10 z1,85 · 0,26 × 0,76 a9 z2,08 · 0,13 × 0,31 a5 · 0,13 × 0,15 a2 | 17 |
| `…152710-967` | 0,18 × 0,20 a9 z2,26 | 3 |
| `…103132-021` | **0,37 × 0,55 a19 z1,76** · 0,08 × 0,09 a2 · 0,08 × 0,09 a2 · 0,00 × 0,08 a2 | 15 |
| `…105444-442` | **0,33 × 0,41 a8 z1,77** | 5 |
| `…113624-846` | 0,08 × 0,10 a2 · 0,00 × 0,10 a2 | 4 |
| `…150159-582 · 152740-682 · 152847-251 · 111538-986 · 123347-990` | — | 0–2 |

İki yeni aday **en zayıf** kümeler: keşif eşiğini 0,01–0,02σ ile geçiyorlar (1,76 · 1,77).

## Ayrışma ölçümü (aynı boyutta rastgele bloklara karşı)

Ölçü: hücre başına sağlam z (medyan/MAD), aday = kümenin kendi hücreleri; sıfır dağılımı =
**aynı kenar uzunluğunda 200 rastgele bitişik blok** (karşılaştırma blok **min**i ile —
tepe ile elma-elma).

| bölge | aday min z | aday ort z | rastgele blok min p5 | aday yüzdeliği |
|---|---|---|---|---|
| `…145804-380` a17 | −2,57 | −2,30 | −2,19 | **0** |
| `…145804-380` a10 | −2,56 | −2,21 | −2,39 | 2 |
| `…152710-967` a9 | −2,40 | −2,32 | −1,36 | **0** |
| `…103132-021` a19 | −2,44 | −2,13 | −2,13 | **0** |
| `…105444-442` a8 | −1,89 | −1,82 | −1,79 | 2 |

Adaylar rastgele aynı boy bloklardan **ayrışıyor** — ama bu ölçüm tek başına "boşluk" demez:
kümeler zaten eşiğin altındaki hücrelerden tohumlandığı için "rastgeleden derin" olmaları
kısmen yapı gereğidir. Etiket (ground truth) olmadığı için bu ayrışma **gereklidir, yeterli
değildir**.

## Zaten görünüyorlar — düşük ALAN katmanı (0.4.398)

Aynı 10 kayıtta ölçülen düşük alanın mavi boyanan hücreleri (`lowFieldSummary`, k = 1,75):

| kayıt | mavi hücre | eşik |
|---|---|---|
| `…103132-021` (yeni aday) | **40/974 (%4,1)** | 139,6 nT |
| `…105444-442` (yeni aday) | **13/1101 (%1,2)** | 56,7 nT |
| `…145804-380` | 60/843 (%7,1) | 151,9 nT |
| `…152710-967` | 12/192 (%6,3) | 134,3 nT |
| `…152847-251` | 2/1125 (%0,2) | 27,9 nT |
| `…113624-846` | 8/1654 (%0,5) | 71,2 nT |
| kalan 4 kayıt | 0 | — |

Gevşetmenin yeni **iddia edeceği** iki düşük bölge, 3B yüzeyde **zaten mavi hücre olarak**
görünüyor. Fark şu: katman "burada ölçülmüş düşük alan var" der (iddia yok), nesne ise
"burada bir boşluk var" der.

## Karar ve gerekçe

**Eşik değiştirilmedi.** Ölçülen kazanç: 10 kaydın 2'sinde 1'er nesne, pozitifler sabit.
Karşılığı: (1) o iki nesne motorun keşif eşiğini 0,01–0,02σ ile geçiyor — "en zayıf küme"
sınıfı; (2) kısa eksenleri 0,33–0,37 m, yani daha önce ölçülen iddia eşiğinin (gerçek
bölgeler 0,65–2,39 m, gürültü 0,04–0,15 m) **altında**; (3) gevşetmenin görünür etkisinin
bir kısmı kademe **terfisi** (zayıf bölge "onaylı"ya yükseliyor); (4) aynı bölgeler zaten
mavi hücre olarak görünüyor. Etiket olmadığı için "bunlar boşluk" iddiası ölçümle
savunulamaz — bu yüzden **eşiği düşürmek yerine mevcut alan katmanı bırakıldı**.

**Kararı değiştirecek ölçüm:** aynı noktanın tekrar tarandığı bir kayıt (bölge aynı
büyüklükte tekrar ediyor mu) ya da sahadan doğrulanmış (etiketli) tek bir boşluk vakası.

## Sınırlar

- 10 kayıt bu makinenin arşivi; HİBRİT görüntü yolunda aynı kapı kullanılıyor ama burada
  ölçülmedi (girdi CSV/cihaz kaydı).
- Kapı kolları üretim modülünün geçici kopyasıyla koşuldu; referans kol üretim çıktısıyla
  birebir eşleştiği için kopya sapması ölçülmedi diyemeyiz — yine de ürün koduna dokunulmadı.
- Yüzdeliğin sıfır çıkması "mükemmel ayrışma" değil; kümelerin tohumlanma kuralı gereği
  beklenen bir sonuçtur (yukarıda yazıldı).
