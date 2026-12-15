# Panel kalınlığı — gerçek kayıtlarda `thicknessCells` dağılımı

<!-- AUTO:s0 -->
Koşum: 2026-12-13T13:27:18.561Z · zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells` → `assembly.parts.walls` (ÜRETİM panelleri) · hassasiyet %50
Kalınlık tanımı üretimden okunur (`wallStacks.panelOf`): panelde yığılan HAT SAYISI. Sonda kendi kalınlığını hesaplamaz.

| ölçüm | değer |
|---|---:|
| işlenen kayıt | **636** |
| atlanan kayıt | 4 |
| toplam ızgara hücresi | 431983 |
| eşiği geçen hücre | 16653 (3.9%) |
| üretim paneli | **2782** (kayıt başına 4.4) |
| kalınlığı 1'den büyük panel | **279** (10.0%) |
| panel gerçek hücre toplamı | 14136 |
| panel kutusu alanı (kalınlık × boy) | 16600 |
<!-- /AUTO:s0 -->

## 1) Kalınlık dağılımı (panel sayısına göre)

<!-- AUTO:s1 -->
| kalınlık (hücre) | panel | pay |
|---:|---:|---:|
| 1 | 2503 | 90.0% |
| 2 | 198 | 7.1% |
| 3 | 47 | 1.7% |
| 4 | 15 | 0.5% |
| 5 | 5 | 0.2% |
| 6 | 3 | 0.1% |
| 7+ | 11 | 0.4% |

Panel kutusu toplamı eşiği geçen hücre sayısına 53 hücre farklı; gerçek hücre toplamı 14136 (boş kutu hücresi ölçülmez, filledRatio bunu taşır).

Medyan kalınlık **1** hücre; en kalın panel **30** hücre. Panellerin **90.0%**'i 1 hücre kalınlıkta; **10.0%**'i 2 hücre ya da daha kalın.
<!-- /AUTO:s1 -->

## 2) Uzunluk ve alan ağırlıklı kalınlık

<!-- AUTO:s2 -->
Panel sayısı tek başına yanıltır: kısa bir parça sayıyı şişirir. Aşağıda panelin kapladığı duvar UZUNLUĞU (hücre) ve hücre ALANI (kalınlık × uzunluk) kalınlık sınıfına göre paylaştırılır.

| ölçüm | kalınlık 1 | kalınlık ≥ 2 |
|---|---:|---:|
| duvar uzunluğu (hücre) | 7674 | **3078** |
| uzunluk payı | 71.4% | **28.6%** |
| panel kutusu alanı (kalınlık × boy) | 7674 | **8926** |
| kutu payı | 46.2% | **53.8%** |
| panelin ÖLÇÜLEN hücresi | 7674 | **6462** |
| ölçülen hücre payı | 54.3% | **45.7%** |

Yani ölçülen duvar uzunluğunun **28.6%**'i kalınlığı 2 ve üstü olan panellerden geliyor; panel kutusunda bu pay **53.8%**, gerçek hücrede **45.7%**. Kutunun boş kalan payı: 14.8% (kutu 16600 · ölçülen hücre 14136).
<!-- /AUTO:s2 -->

## 3) İki hücrelik paneller kesit mi?

<!-- AUTO:s3 -->
Beklenti: 2 hücrelik parça, geniş şeridin kesiti ise onun da kalınlığı 1'den büyük olmalı. Aşağıda paneller boy sınıfına ayrılır.

| panel boyu | panel | kalınlığı ≥ 2 olan | pay |
|---|---:|---:|---:|
| tam 2 hücre | 1560 | **11** | **0.7%** |
| 3 hücre ve üstü | 1222 | 268 | 21.9% |

2 hücrelik paneller uzun panellerden DAHA AZ kalın: 0.7%'e karşı 21.9%. Bu örneklemde kısa parça kalınlık taşımıyor.

Kalınlık nerede toplanıyor? Aynı iki sınıfın boy dağılımı:

| ölçüm | kalınlık 1 | kalınlık ≥ 2 |
|---|---:|---:|
| panel | 2503 | 279 |
| boy medyanı (hücre) | 2 | 7 |
| boyu 3 hücre ve üstü | 38.1% | **96.1%** |

Kalın panellerin **96.1%**'inin boyu 3 hücre ya da üstü (medyan 7 hücre); ince panellerde bu pay 38.1%. Yığılma kuralı bunu açıklar: birleşen panelin boyu iki koşunun BİRLEŞİMİDİR, bu yüzden 2 hücrelik koşu ancak tam 2 hücrelik komşuyla birleşirse kalın ve kısa kalır. Kesit ölçüsüyle (hücrenin eşiği geçen dik komşusu) çelişki yok: kesiti oluşturan şerit komşu hattır; birleşince panelin boyu büyür, 2 hücrelik kova çoğunlukla ince kalır.
<!-- /AUTO:s3 -->

## 4) Doluluk oranı kalınlıkla değişiyor mu?

<!-- AUTO:s4 -->
`filledRatio` = panelin kutusunda ÖLÇÜLEN hücre payı (1 = tam dikdörtgen). Kalın panel eksik satır taşıyorsa oran 1'in altına düşer.

| sınıf | panel | medyan doluluk | en düşük |
|---|---:|---:|---:|
| kalınlık 1 | 2503 | 1 | 1 |
| kalınlık ≥ 2 | 279 | 0.7 | 0.35 |

Boşluk yalnız kalın panellerde: kalın panellerin kutusunun **27.6%**'i boş, ince panellerde 0.0%. Yani kalınlık ölçülen hücrelerin birleşimidir; araya hücre eklenmiyor (uydurma dolgu yok).
<!-- /AUTO:s4 -->

## 5) Kayıt bazında

<!-- AUTO:s5 -->
| ölçüm | değer |
|---|---:|
| kalınlığı 1'den büyük panel içeren kayıt | **216 / 636** |
| kayıt başına en kalın panel (medyan) | 1 |
<!-- /AUTO:s5 -->

## 6) Karıştırılmış kontrol — komşuluk bozulunca

<!-- AUTO:s6 -->
Aynı hücre değerleri karışık konumlara dağıtıldı; μ/σ ve eşik aynı, komşuluk yok. Üretim zinciri aynen koşar.

| kalınlık (hücre) | gerçek panel | kontrol paneli |
|---:|---:|---:|
| 1 | 2503 | 1591 |
| 2 | 198 | 26 |
| 3 | 47 | 2 |
| 4 | 15 | 0 |
| 5 | 5 | 0 |
| 6 | 3 | 0 |
| 7+ | 11 | 0 |

Kontrol paneli 1619; bunların **1.7%**'i kalın. Gerçekte bu pay **10.0%**. Komşuluk bozulunca kalın panel oranı DÜŞÜYOR; yani kalınlık gerçek kayıtta konum bağından geliyor.
<!-- /AUTO:s6 -->

## 7) Aynı hat birleşmesinden sonra

<!-- AUTO:s7 -->
Montaj `structureAssembly.mergeCollinearWalls` ile aynı hat üzerindeki panelleri birleştirir. Kural okunurken görülen davranış: birleşen panelin `thicknessCells` değeri İLK parçadan taşınır (en kalın parçadan değil). Aşağıdaki sayı bu etkiyi ölçer.

| liste | panel | kalınlığı ≥ 2 | pay |
|---|---:|---:|---:|
| üretim panelleri (`parts.walls`) | 2782 | **279** | **10.0%** |
| aynı hat birleşmiş (`mergedWalls`) | 2778 | 275 | 9.9% |

Birleşme panel sayısını 2782 → 2778 indiriyor; kalınlığı 1'den büyük panel sayısı 279 → 275. Kalan fark, kalınlığın birleşmede İLK parçadan taşınmasından gelir; bu ölçüm kuralı DEĞİŞTİRMEZ, yalnız görünür kılar.
<!-- /AUTO:s7 -->

## 8) Sınırlar ve karar

<!-- AUTO:s8 -->
- Kalınlık yığılan HAT SAYISIDIR (hücre); metre karşılığı yazılmaz, iki gerçek duvar ayrımı bu ölçümle kurulmaz.
- Izgara 1 hücre çözünürlüktedir; 1 hücreden ince şerit ile 1 hücrelik şerit ayrılamaz.
- Karıştırılmış kontrol 'gerçek duvar yok' demek değildir; 'konum bağı olmadan bu eşikte şu kadar kalın panel çıkıyor' demektir.
- Kalınlık tek başına duvar kanıtı değildir: kontrolde de kalın panel çıkıyor (1.7%). Ayrım orandadır (5.8×), tek panelde değil.
- En kalın panel uç değerdir (tek panel); dağılım medyanı ve paylarıyla okunmalıdır.
- Üretim yolu değişmedi: sonda yalnız `analyzeLiveCells` çıktısını okur; `structureAssembly`, `occupancyGrid`, `liveAnalysis`, `liveAssembly`, `structureParts`, `wallStacks` aynı kaldı.

Tekrar: `VOTEX_PANEL_THICKNESS_AUDIT=1 npx vitest run scripts/wallPanelThicknessProbe.test.js` · `VOTEX_BUILDING_ASSEMBLY_ROWS` ile kayıt sayısı sınırlanır.
<!-- /AUTO:s8 -->
