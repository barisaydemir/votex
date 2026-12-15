# Tohum eşiği ve 2 hücrelik duvar parçası

<!-- AUTO:s0 -->
Koşum: 2026-12-13T13:28:08.851Z · zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `extractWallParts` (üretim koşu çıkarıcısı) · temel tohum `calculateSensitivityParameters(50).seedZ` = **1.75σ**
Örneklem: **636 kayıt** (atlanan 4).

| ölçüm | değer |
|---|---:|
| işlenen kayıt | **636** |
| toplam ızgara hücresi | 431983 |

'2 hücrelik parça' = üretim koşu çıkarıcısının (`WALL_RUN_MIN_CELLS = 2`) ürettiği, boyu tam 2 hücre olan ham koşu. Pay = 2 hücrelik koşu / tüm ham koşular.
<!-- /AUTO:s0 -->

## 1) Gerçek kayıtlar — eşik süpürmesi

<!-- AUTO:s1 -->
| tohum (σ) | eşiği geçen hücre | ham koşu | 2 hücrelik koşu | pay |
|---:|---:|---:|---:|---:|
| 1.00 | 59030 | 20720 | 10666 | 51.5% |
| 1.25 | 39695 | 13314 | 7245 | 54.4% |
| 1.50 | 25992 | 8164 | 4617 | 56.6% |
| 1.75 | 16653 | 4961 | 2896 | 58.4% |
| 2.00 | 10673 | 2988 | 1847 | 61.8% |
| 2.25 | 6925 | 1821 | 1162 | 63.8% |
| 2.50 | 4540 | 1142 | 756 | 66.2% |

Tohum 1,0σ'dan 2,5σ'a çıkınca eşiği geçen hücre **59030 → 4540**, ham koşu **20720 → 1142** oluyor. 2 hücrelik pay 1,0σ'da **51.5%**, temel tohumda (1,75σ) **58.4%**, 2,5σ'ta **66.2%**. En üst tohumda koşu sayısı çok küçük olduğu için o pay gürültülüdür; karşılaştırma temel tohum ile kontrol arasında yapılır.
<!-- /AUTO:s1 -->

## 2) Karıştırılmış kontrol — aynı değerler, karışık konum

<!-- AUTO:s2 -->
Hücre değerleri aynı çoklukta tutulup konumlara deterministik olarak dağıtıldı: μ/σ ve eşik aynı, komşuluk yok. Bu yüzden buradaki her koşu saf eşik gürültüsüdür.

| tohum (σ) | eşiği geçen hücre | ham koşu | 2 hücrelik koşu | pay |
|---:|---:|---:|---:|---:|
| 1.00 | 59030 | 15052 | 12503 | 83.1% |
| 1.25 | 39695 | 7501 | 6512 | 86.8% |
| 1.50 | 25992 | 3599 | 3234 | 89.9% |
| 1.75 | 16653 | 1679 | 1553 | 92.5% |
| 2.00 | 10673 | 804 | 759 | 94.4% |
| 2.25 | 6925 | 397 | 380 | 95.7% |
| 2.50 | 4540 | 198 | 188 | 94.9% |

Kontrolün 2 hücrelik payı 1,0σ'da **83.1%**, temel tohumda **92.5%**, 2,5σ'ta **94.9%**. Aynı sayıda hücre eşiği geçtiği hâlde kontrol DAHA AZ koşu üretiyor: komşuluk yok, eşiği geçen hücrelerin çoğu tek başına kalıyor. Kalan az sayıda koşu ise neredeyse hep 2 hücrelik.
<!-- /AUTO:s2 -->

## 3) Gerçek ile kontrol farkı

<!-- AUTO:s3 -->
| tohum (σ) | gerçek pay | kontrol payı | fark (puan) |
|---:|---:|---:|---:|
| 1.00 | 51.5% | 83.1% | -31.6 |
| 1.25 | 54.4% | 86.8% | -32.4 |
| 1.50 | 56.6% | 89.9% | -33.3 |
| 1.75 | 58.4% | 92.5% | -34.1 |
| 2.00 | 61.8% | 94.4% | -32.6 |
| 2.25 | 63.8% | 95.7% | -31.9 |
| 2.50 | 66.2% | 94.9% | -28.7 |

Temel tohumda gerçek payı kontrolün üstünde olan kayıt: **115 / 636**.

Gerçek pay her eşikte kontrolün ALTINDA. Sebep ölçüde: gerçek kayıtta yüksek hücreler KOMŞU olduğu için uzun koşular oluşuyor, 2 hücrelik parçaların toplam koşuya oranı düşüyor. Kontrolde komşuluk yok, bu yüzden neredeyse her koşu 2 hücrelik. Yani 2 hücrelik parça, gerçek kayıtta koşuların bir parçası; baskın biçim değil.
<!-- /AUTO:s3 -->

## 4) Üst tohumda kalma — bu ölçü AYIRMIYOR

<!-- AUTO:s4 -->
Temel tohumda (1,75σ) 2 hücrelik koşu olan her parçanın iki hücresi, **2,00σ** eşiğini de geçiyor mu? Geçiyorsa parça daha sıkı eşikte de ayakta kalır.

| ölçüm | gerçek | kontrol |
|---|---:|---:|
| 2 hücrelik koşu (temel tohum) | 2896 | 1553 |
| üst tohumda kalan | **1353** | 726 |
| kalma payı | **46.7%** | 46.7% |

İki pay birbirine çok yakın (46.7% ve 46.7%). Bu ölçü yalnız "iki hücre de eşiğin üstünde mi" diye bakar; bu, hücre değerinin kendisinden gelir, komşuluğundan gelmez. Karıştırılmış değerlerde de aynı koşul aynı sıklıkla sağlanır. Sonuç: **üst tohumda kalma ölçüsü gerçek ince duvarı eşik gürültüsünden ayırmaz.** Ayrım için komşuluk okunmalıdır (bölüm 5b).
<!-- /AUTO:s4 -->

## 5) Yan karşıtlığı — bu ölçü de AYIRMADI (ters yön)

<!-- AUTO:s5 -->
Temel tohumda 2 hücrelik her koşu için: koşu hücrelerinin ortalama z'si eksi iki yanındaki (koşuya dik) hücrelerin ortalama z'si. Gerçek ince duvarda koşu yüksek, yanlar düşük olur; eşik gürültüsünde yanlar da rastgeledir ve karşıtlık 0'a yakın kalır. Bu bir eşik değil, sayıdır.

| ölçüm | gerçek | kontrol |
|---|---:|---:|
| ölçülen 2 hücrelik koşu | 2896 | 1553 |
| karşıtlık medyanı (σ) | **0.72** | 2.32 |
| karşıtlık ortalaması (σ) | 1.05 | 2.35 |
| karşıtlığı pozitif olan | **83.7%** | 100.0% |
| karşıtlığı ≥ 1σ olan | **44.6%** | 97.7% |

Gerçek kayıttaki karşıtlık kontrolden yüksek DEĞİL (medyan 0.72σ'a karşı 2.32σ); ≥1σ oranı da düşük (44.6%). Yön ters: gerçekte 2 hücrelik koşunun YANLARI da yüksek.

Yan karşıtlığı yalnız «yanlar yüksek mi» der; eşiği geçen komşu sorusunu yanıtlamaz. Karar bölüm 5b'nin ölçüsüne dayanır.

2 hücrelik parça, eşik gürültüsünü gerçek ince duvardan ayıran bir gösterge DEĞİL. Bu parçalar üretimde zaten yığılma birleşmesiyle tek panele girer (`duvar-parca-yigilma.md`); panel kalınlığı `thicknessCells` olarak ölçülü kalır, 'ince duvar' iddiası yazılmaz.
<!-- /AUTO:s5 -->

## 5b) Eşiği geçen komşu var mı? (yığılma ölçümüyle çelişki kontrolü)

<!-- AUTO:s6 -->
Yan karşıtlığı 'yanlar yüksek' der, 'yanlar eşiği geçer' DEMEZ. İkisi ayrı şeydir: eşiği geçen komşu, ham koşu çıkarıcısında o komşunun da koşuya girmesi demektir. Bu yüzden burada 2 hücrelik her koşunun hücrelerine bakılır: dik yönde (koşuya yan) eşiği geçen hücre var mı?

Bu ölçü `duvar-parca-yigilma.md` ile karşılaştırılabilir: orada yığılma sonrası panellerin büyük kısmı 1 hücre kalınlıkta. İki ölçüm aynı veriyi anlatmalı; anlatmıyorsa biri yanlış okunuyor.

| ölçüm | gerçek | kontrol |
|---|---:|---:|
| 2 hücrelik koşu | 2896 | 1553 |
| eşiği geçen dik komşusu olan hücre | **51.8%** | 12.5% |
| yalıtılmış koşu (iki hücrenin de eşik üstü komşusu yok) | **41.1%** | 77.4% |
| iki hücresi de komşulu koşu | **44.6%** | 2.3% |

Gerçek kayıtta 2 hücrelik koşuların **41.1%**'i yalıtılmış; kontrolde **77.4%**. Yani gerçekte bu koşular çoğunlukla eşiği geçen başka hücrelere DEĞİYOR, kontrolde ise tek başlarına duruyor. Bu, 2 hücrelik koşuların yalıtılmış ince duvar değil, daha geniş yüksek alanın KESİTİ olduğunu söyler; duvar-parca-yigilma.md dosyasının 'panellerin çoğu 1 hücre kalınlıkta' sonucuyla çelişmez: komşu hücre eşiği geçse bile ayrı bir KOŞU olmayabilir (tek hücre WALL_RUN_MIN_CELLS altında kalır), yani panel kalınlığı artmaz.
<!-- /AUTO:s6 -->

## 6) Zincir kontrolü

<!-- AUTO:s7 -->
İlk 25 kayıtta süpürmenin temel tohumu üretim analizinin tohumuyla **aynı**; aynı tohumda ham koşu sayısı üretimle **aynı**.
<!-- /AUTO:s7 -->

## 7) Sınırlar ve karar

<!-- AUTO:s8 -->
- Karıştırılmış kontrol komşuluğu bilerek bozar; bu yüzden kontrol 'gerçek duvar yok' demek DEĞİL, 'konum bağı olmadan bu eşikte şu kadar parça çıkıyor' demektir.
- 2 hücrelik parça 1 hücre çözünürlükte ölçülür; üst tohumda kalması duvar KALINLIĞI kanıtı değildir, yalnız sinyalin eşiğin üstünde kaldığını gösterir.
- Yan karşıtlığı yalnız VAR olan yan hücrelerden hesaplanır; ızgara kenarındaki parçalarda tek yan kalır, bu yüzden medyan temkinli okunmalıdır.
- Karıştırılmış kontrol doğal olarak geniş şerit üretemez; bu yüzden kontrolün yüksek karşıtlığı 'gerçek duvar' kanıtı değil, ölçünün beklentisidir.
- Bu set simetrik betonarme binadır; 'gerçek ince duvar' hükmü etiketli sahada doğrulanmalıdır.
- Üretim yolu değişmedi: sonda yalnız `extractWallParts` ve `calculateSensitivityParameters` okur; `structureAssembly`, `occupancyGrid`, `liveAnalysis`, `liveAssembly` aynı kaldı.

Tekrar: `VOTEX_WALL_SEED_AUDIT=1 npx vitest run scripts/wallSeedThresholdProbe.test.js` · `VOTEX_BUILDING_ASSEMBLY_ROWS` ile kayıt sayısı sınırlanır.
<!-- /AUTO:s8 -->
