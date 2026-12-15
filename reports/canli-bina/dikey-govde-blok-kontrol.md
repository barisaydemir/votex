# Dikey metal kapısı — blok kontrolü + yerel derinlik tutarlılığı

Tarih: 12 Aralık 2026 · Sürüm: 0.4.871

## Ne ölçüldü

Aynı **40 gerçek kayıt** üzerinde iki soru:

1. Komşuluk kapısı, değerleri yalnız blok içinde karıştıran (yerel dokuyu ve
   komşuluğu koruyan) güçlü kontrolü ayırt ediyor mu?
2. Dikey gövdenin **yerel derinlik tutarlılığı** gerçek veriden ayırt
   edilebiliyor mu, yoksa edilemiyor mu?

## Sabit kayıt kümesi (ölçüm tekrarlanabilirliği)

Uygulama bu sırada kayıt yazıyordu. "En yeni 40 kayıt" her dakika kaydığı için
aynı sonda iki koşumda farklı aday verdi (64 ↔ 49). Bu yüzden 40 kayıt sabit
listeye alındı: `reports/canli-bina/dikey-govde-olcum-kayitlari.json`. Sondalar
`VOTEX_VERTICAL_RECORD_SET` ile bu listeyi okur; aşağıdaki iki tablo da **aynı**
40 kayıttan.

> İlk (sabitlenmemiş) koşumun sayıları — gerçek 20 dikey gövde, blok 3×3 32 —
> kayıt kümesi kaydığı için bu tabloyla birebir aynı değildir; yön aynı.

## Yöntem

- Sondalar: `scripts/verticalBlockControlProbe.mjs` (blok) ve
  `scripts/verticalDepthCoherenceProbe.mjs` (derinlik).
- Zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` →
  `analyzeLiveCells` (üretim yolu, değişmedi).
- Blok sınırı `gx/gy`den gelir; her bloğun değer kümesi korunur, yerleri
  deterministik karışır.

## 1) Blok karıştırma kontrolü

| varyant | tespit | kompakt metal adayı | dikey gövde | kayıt başına | ≥1 dikey gövde olan kayıt | kontrol / gerçek |
|---|---|---|---|---|---|---|
| **gerçek** | 142 | 49 | **16** | **0,40** | **8/40** | 1,00 |
| blok 2×2 | 140 | 56 | 16 | 0,40 | 8/40 | 1,00 |
| blok 3×3 | 152 | 63 | **30** | **0,75** | 11/40 | **1,88** |
| blok 4×4 | 151 | 62 | 23 | 0,57 | 9/40 | 1,44 |
| blok 5×5 | 148 | 53 | 23 | 0,57 | 9/40 | 1,44 |
| tam karıştırma | 130 | 45 | 1 | 0,03 | 1/40 | 0,06 |

Alternatif kapılar (aynı aday kümesi):

| kapı | gerçek | blok 2×2 | blok 3×3 | blok 4×4 | blok 5×5 |
|---|---|---|---|---|---|
| G1 aynı derinlik (±0,5 m, 5 m) | 16 | 16 | **30** | 23 | 23 |
| G2 + benzer ayak izi (±%25) | 13 | 10 | 25 | 19 | 18 |
| G3 + benzer güç (z ±0,5) | 13 | 12 | 25 | 19 | 23 |
| G4 + ızgara hizası (≤1 m) | 15 | 14 | 18 | 13 | 20 |
| G5 ≥2 komşu | 4 | 0 | 6 | 8 | 6 |

Hiçbiri blok kontrolünü ayırmıyor. Kapı ayrıştırıcı değil.

## 2) Yerel derinlik tutarlılığı (ölçüldü)

**Derinlik nerede taşınıyor — kod kanıtı:** `analyzeLiveCells` derinliği
`analyzeDepth({ fusionGrid, gridRes, ntRange, cellSizeM, anomalyOnly: true })`
ile üretir (`ui/live/liveAnalysis.js:712`). Bu ızgara **dönen analiz nesnesinde
YOKTUR**; `depthGrid` yalnız `assembleStructures` seçeneği olarak geçer
(`ui/live/liveAnalysis.js:739`) ve `return` bloğunda yer almaz. Önceki turda
"boş döndü" sanılan şey buydu: alan hiç yoktu.

Sonda, aynı hücreleri aynı üretim fonksiyonuna verir (ikinci bir derinlik
formülü yok): `ntRange = robustDisplayRange(magnetic)`, `cellSizeM =
((widthM+lengthM)/2)/gridRes`, `gridRes` plandan. Izgarada derinlik **tüm
hücreler** için hesaplanır; `depthMeasured: false` olanlar halkaya girmez.

**Metrik:** her aday için `gap = |derinlik − çevre medyanı|`; çevre = merkez
hücreden Chebyshev uzaklığı 1–2 olan ölçülmüş derinlikler (en az 3 hücre,
yoksa ölçüm yok). Hücre boyu 1,0 m → değerler metre.

| varyant | aday | ölçülen | medyan gap (m) | p90 gap (m) | gap ≤0,5 m | gap ≤1 m | gap ≤2 m |
|---|---|---|---|---|---|---|---|
| **gerçek** | 50 | 49 | **0,83** | 2,33 | 11/49 | 28/49 | 44/49 |
| blok 2×2 | 57 | 54 | 0,97 | 4,36 | 14/54 | 27/54 | 44/54 |
| blok 3×3 | 61 | 60 | 1,17 | 2,66 | 19/60 | 28/60 | 49/60 |
| blok 4×4 | 63 | 63 | 1,00 | 3,75 | 14/63 | 31/63 | 45/63 |
| blok 5×5 | 53 | 53 | 1,08 | 2,55 | 14/53 | 24/53 | 43/53 |
| tam karıştırma | 45 | 44 | 1,77 | 6,52 | 3/44 | 8/44 | 24/44 |

Yalnız dikey gövdelere bakınca (kapı sonrası):

| varyant | dikey gövde | medyan gap (m) | gap ≤0,5 m | gap ≤1 m |
|---|---|---|---|---|
| **gerçek** | 15 | 0,77 | 3/15 | 8/15 |
| blok 2×2 | 14 | 0,67 | 5/14 | 10/14 |
| blok 3×3 | 29 | 0,89 | 12/29 | 17/29 |
| blok 4×4 | 23 | 0,53 | 10/23 | 18/23 |
| blok 5×5 | 21 | 0,53 | 9/21 | 14/21 |
| tam karıştırma | 1 | 5,84 | 0/1 | 0/1 |

**Sonuç: yerel derinlik tutarlılığı ayrıştırmıyor.** Gerçek medyanı (0,83 m)
kontrollerden biraz düşük (0,97–1,17 m) ama fark %20–40 ve dağılımlar büyük
ölçüde örtüşüyor; blok 2×2'de aday medyanı neredeyse eşit. Eşik olarak
kullanınca gerçek ile kontrol aynı yerlerde kalıyor (≤0,5 m'de gerçek 11/49,
2×2 14/54, 3×3 19/60 — kontrol daha çok). Dikey gövdelerde kontrol daha
tutarlı (medyan 0,53 m), yani sinyal ters yönde. Yalnız TAM karıştırma
ayrışıyor (1,77 m) — o da komşuluğu büsbütün yok ettiği için.

Bu, önceki turun "kapı ayrıştırıcı değil" hükmünü değiştirmiyor; açık kalan
derinlik maddesi ölçülmüş ve **negatif** sonuçla kapanmıştır.

## Karar

- Eşik gevşetilmedi, yükseltilmedi; kapıya derinlik koşulu EKLENMEDİ. Veri
  ayırt edici eşik vermiyor.
- Üretim davranışı ve çizim DEĞİŞMEDİ: dikey gövdeler eskisi gibi çizilir.
  Sınıf, metal tespitinin dikey çizim biçimidir; "ayrıştırıcı sınıf" iddiası
  yoktur (önceki rapor düzeltmesi geçerli).

## Yayın

`npm run ship -- patch` → **0.4.871**, setup ÜRETİLMEDİ. İki kanal doğrulandı:
manifest 0.4.871 · ikili `0bc3fa629c9318ac…` · ekran "Güncelleme hazır · 0.4.870 → 0.4.871".
Tam paket: **6 771 geçti · 96 atlandı**; yeni dosya `scripts/verticalDepthCoherenceProbe.mjs`
(5 kural testi) + opt-in ölçüm testi. `npm run build` ve `git diff --check` temiz.
Üretim kodu (çizim) DEĞİŞMEDİ.

## Sınırlar

- Derinlik modeli göreli genlikten türetilir (`relative-amplitude`); mutlak
  derinlik kalibrasyonu yoktur. Metre birimi hücre geometrisinden gelir.
- `anomalyOnly: true` arka plan hücrelerini `depthMeasured: false` yapar; halka
  bu yüzden bazen 3 hücrenin altında kalır (gerçekte 1/50 aday ölçülemedi).
- Blok karıştırma "gerçek gürültü" modeli değil, daha güçlü bir boş hipotezdir.
- Tespit sayıları nesne kanıtı değildir.
