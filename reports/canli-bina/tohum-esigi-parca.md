# Tohum eşiği ve 2 hücrelik duvar parçası

Koşum: 2026-12-12T12:31:00.009Z · zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `extractWallParts` (üretim koşu çıkarıcısı) · temel tohum `calculateSensitivityParameters(50).seedZ` = **1.75σ**
Örneklem: **581 kayıt** (atlanan 4).

| ölçüm | değer |
|---|---:|
| işlenen kayıt | **581** |
| toplam ızgara hücresi | 399840 |

'2 hücrelik parça' = üretim koşu çıkarıcısının (`WALL_RUN_MIN_CELLS = 2`) ürettiği, boyu tam 2 hücre olan ham koşu. Pay = 2 hücrelik koşu / tüm ham koşular.

## 1) Gerçek kayıtlar — eşik süpürmesi

| tohum (σ) | eşiği geçen hücre | ham koşu | 2 hücrelik koşu | pay |
|---:|---:|---:|---:|---:|
| 1.00 | 54624 | 19097 | 9766 | 51.1% |
| 1.25 | 36694 | 12252 | 6621 | 54.0% |
| 1.50 | 24127 | 7545 | 4217 | 55.9% |
| 1.75 | 15470 | 4598 | 2647 | 57.6% |
| 2.00 | 9918 | 2759 | 1681 | 60.9% |
| 2.25 | 6398 | 1661 | 1044 | 62.9% |
| 2.50 | 4169 | 1030 | 677 | 65.7% |

Tohum 1,0σ'dan 2,5σ'a çıkınca eşiği geçen hücre **54624 → 4169**, ham koşu **19097 → 1030** oluyor. 2 hücrelik pay 1,0σ'da **51.1%**, temel tohumda (1,75σ) **57.6%**, 2,5σ'ta **65.7%**. En üst tohumda koşu sayısı çok küçük olduğu için o pay gürültülüdür; karşılaştırma temel tohum ile kontrol arasında yapılır.

## 2) Karıştırılmış kontrol — aynı değerler, karışık konum

Hücre değerleri aynı çoklukta tutulup konumlara deterministik olarak dağıtıldı: μ/σ ve eşik aynı, komşuluk yok. Bu yüzden buradaki her koşu saf eşik gürültüsüdür.

| tohum (σ) | eşiği geçen hücre | ham koşu | 2 hücrelik koşu | pay |
|---:|---:|---:|---:|---:|
| 1.00 | 54624 | 13993 | 11611 | 83.0% |
| 1.25 | 36694 | 6995 | 6067 | 86.7% |
| 1.50 | 24127 | 3397 | 3042 | 89.5% |
| 1.75 | 15470 | 1600 | 1477 | 92.3% |
| 2.00 | 9918 | 774 | 731 | 94.4% |
| 2.25 | 6398 | 382 | 366 | 95.8% |
| 2.50 | 4169 | 191 | 181 | 94.8% |

Kontrolün 2 hücrelik payı 1,0σ'da **83.0%**, temel tohumda **92.3%**, 2,5σ'ta **94.8%**. Aynı sayıda hücre eşiği geçtiği hâlde kontrol DAHA AZ koşu üretiyor: komşuluk yok, eşiği geçen hücrelerin çoğu tek başına kalıyor. Kalan az sayıda koşu ise neredeyse hep 2 hücrelik.

## 3) Gerçek ile kontrol farkı

| tohum (σ) | gerçek pay | kontrol payı | fark (puan) |
|---:|---:|---:|---:|
| 1.00 | 51.1% | 83.0% | -31.8 |
| 1.25 | 54.0% | 86.7% | -32.7 |
| 1.50 | 55.9% | 89.5% | -33.7 |
| 1.75 | 57.6% | 92.3% | -34.7 |
| 2.00 | 60.9% | 94.4% | -33.5 |
| 2.25 | 62.9% | 95.8% | -33.0 |
| 2.50 | 65.7% | 94.8% | -29.0 |

Temel tohumda gerçek payı kontrolün üstünde olan kayıt: **99 / 581**.

Gerçek pay her eşikte kontrolün ALTINDA. Sebep ölçüde: gerçek kayıtta yüksek hücreler KOMŞU olduğu için uzun koşular oluşuyor, 2 hücrelik parçaların toplam koşuya oranı düşüyor. Kontrolde komşuluk yok, bu yüzden neredeyse her koşu 2 hücrelik. Yani 2 hücrelik parça, gerçek kayıtta koşuların bir parçası; baskın biçim değil.

## 4) Üst tohumda kalma — bu ölçü AYIRMIYOR

Temel tohumda (1,75σ) 2 hücrelik koşu olan her parçanın iki hücresi, **2.00σ** eşiğini de geçiyor mu? Geçiyorsa parça daha sıkı eşikte de ayakta kalır.

| ölçüm | gerçek | kontrol |
|---|---:|---:|
| 2 hücrelik koşu (temel tohum) | 2647 | 1477 |
| üst tohumda kalan | **1215** | 698 |
| kalma payı | **45.9%** | 47.3% |

İki pay birbirine çok yakın (45.9% ve 47.3%). Bu ölçü yalnız "iki hücre de eşiğin üstünde mi" diye bakar; bu, hücre değerinin kendisinden gelir, komşuluğundan gelmez. Karıştırılmış değerlerde de aynı koşul aynı sıklıkla sağlanır. Sonuç: **üst tohumda kalma ölçüsü gerçek ince duvarı eşik gürültüsünden ayırmaz.** Ayrım için komşuluk okunmalıdır (bölüm 5).

## 5) Yan karşıtlığı — ayırt edici ölçü

Temel tohumda 2 hücrelik her koşu için: koşu hücrelerinin ortalama z'si eksi iki yanındaki (koşuya dik) hücrelerin ortalama z'si. Gerçek ince duvarda koşu yüksek, yanlar düşük olur; eşik gürültüsünde yanlar da rastgeledir ve karşıtlık 0'a yakın kalır. Bu bir eşik değil, sayıdır.

| ölçüm | gerçek | kontrol |
|---|---:|---:|
| ölçülen 2 hücrelik koşu | 2647 | 1477 |
| karşıtlık medyanı (σ) | **0.73** | 2.32 |
| karşıtlık ortalaması (σ) | 1.05 | 2.34 |
| karşıtlığı pozitif olan | **83.8%** | 100.0% |
| karşıtlığı ≥ 1σ olan | **44.7%** | 97.7% |

Gerçek kayıtta yan karşıtlığı kontrolden yüksek DEĞİL (medyan 0.73σ'a karşı 2.32σ); ≥1σ oranı da düşük (44.7%). Yön ters: gerçekte 2 hücrelik koşunun YANLARI da yüksek.

Yan karşıtlığı, yanların eşiği GEÇİP geçmediğini söylemez; yalnız «yanlar yüksek mi» der. Eşiği geçen komşu sorusu bölüm 5b'de ölçülüyor (yığılma ölçümüyle çelişmesin diye).

Karar: 2 hücrelik pay, eşik gürültüsünü gerçek ince duvardan ayıran bir gösterge DEĞİL. Bu parçalar üretimde zaten yığılma birleşmesiyle tek panele girer (`duvar-parca-yigilma.md`); panel kalınlığı `thicknessCells` olarak ölçülü kalır, 'ince duvar' iddiası yazılmaz.

## 5b) Eşiği geçen komşu var mı? (yığılma ölçümüyle çelişki kontrolü)

Yan karşıtlığı 'yanlar yüksek' der, 'yanlar eşiği geçer' DEMEZ. İkisi ayrı şeydir: eşiği geçen komşu, ham koşu çıkarıcısında o komşunun da koşuya girmesi demektir. Bu yüzden burada 2 hücrelik her koşunun hücrelerine bakılır: dik yönde (koşuya yan) eşiği geçen hücre var mı?

Bu ölçü `duvar-parca-yigilma.md` ile karşılaştırılabilir: orada yığılma sonrası panellerin büyük kısmı 1 hücre kalınlıkta. İki ölçüm aynı veriyi anlatmalı; anlatmıyorsa biri yanlış okunuyor.

| ölçüm | gerçek | kontrol |
|---|---:|---:|
| 2 hücrelik koşu | 2647 | 1477 |
| eşiği geçen dik komşusu olan hücre | **51.8%** | 12.6% |
| yalıtılmış koşu (iki hücrenin de eşik üstü komşusu yok) | **41.4%** | 77.1% |
| iki hücresi de komşulu koşu | **45.1%** | 2.4% |

Gerçek kayıtta 2 hücrelik koşuların **41.4%**'i yalıtılmış; kontrolde **77.1%**. Yani gerçekte bu koşular çoğunlukla eşiği geçen başka hücrelere DEĞİYOR, kontrolde ise tek başlarına duruyor. Bu, 2 hücrelik koşuların yalıtılmış ince duvar değil, daha geniş yüksek alanın KESİTİ olduğunu söyler; duvar-parca-yigilma.md dosyasının 'panellerin çoğu 1 hücre kalınlıkta' sonucuyla çelişmez: komşu hücre eşiği geçse bile ayrı bir KOŞU olmayabilir (tek hücre WALL_RUN_MIN_CELLS altında kalır), yani panel kalınlığı artmaz.

## 6) Zincir kontrolü

İlk 25 kayıtta süpürmenin temel tohumu üretim analizinin tohumuyla **aynı**; aynı tohumda ham koşu sayısı üretimle **aynı**.

## 7) Sınırlar ve karar

- Karıştırılmış kontrol komşuluğu bilerek bozar; bu yüzden kontrol 'gerçek duvar yok' demek DEĞİL, 'konum bağı olmadan bu eşikte şu kadar parça çıkıyor' demektir.
- 2 hücrelik parça 1 hücre çözünürlükte ölçülür; üst tohumda kalması duvar KALINLIĞI kanıtı değildir, yalnız sinyalin eşiğin üstünde kaldığını gösterir.
- Yan karşıtlığı yalnız VAR olan yan hücrelerden hesaplanır; ızgara kenarındaki parçalarda tek yan kalır, bu yüzden medyan temkinli okunmalıdır.
- Karıştırılmış kontrol doğal olarak geniş şerit üretemez; bu yüzden kontrolün yüksek karşıtlığı 'gerçek duvar' kanıtı değil, ölçünün beklentisidir.
- Bu set simetrik betonarme binadır; 'gerçek ince duvar' hükmü etiketli sahada doğrulanmalıdır.
- Üretim yolu değişmedi: sonda yalnız `extractWallParts` ve `calculateSensitivityParameters` okur; `structureAssembly`, `occupancyGrid`, `liveAnalysis`, `liveAssembly` aynı kaldı.

Tekrar: `VOTEX_WALL_SEED_AUDIT=1 npx vitest run scripts/wallSeedThresholdProbe.test.js` · `VOTEX_BUILDING_ASSEMBLY_ROWS` ile kayıt sayısı sınırlanır.

