# Duvar parçaları — neden 2 hücrelik ve yığılma ölçümü

<!-- AUTO:s0 -->
Koşum: 2026-12-13T13:49:02.547Z · zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells` (üretim) · hassasiyet %50
Örneklem: **636 kayıt** (atlanan 4).

Üretim yolu yığılmayı birleştirir: `buildStructureParts` ham koşulardan sonra `wallStacks.mergeStackedParts` çağırır. Sonda aynı kuralı ikinci kez koşturur ve panel sayısını üretim çıktısıyla karşılaştırır.
<!-- /AUTO:s0 -->

## 1) Panel sayısı nereden geliyor

<!-- AUTO:s1 -->
- Ölçüm notu: 1) Panel sayısı nereden geliyor

`structureParts.extractWallParts` her yüksek hücre için İKİ kez koşu arar: bir kez satırda (`axis x`), bir kez sütunda (`axis z`). `WALL_RUN_MIN_CELLS = 2` olduğu için tek hücre elenir, 2 hücrelik koşu kalır.

| ölçüm | değer |
|---|---:|
| ızgara hücresi (toplam) | 431983 |
| eşiği geçen hücre | **16653** (3.9%) |
| ham duvar koşusu | **4961** (kayıt başına 7.8) |
| koşuların kapsadığı ayrı hücre | 13255 |
| koşu hücresi / ayrı hücre | **1.37×** |
| birden çok koşuya düşen hücre | 4853 |

Okuma: eşiği geçen hücre ızgaranın küçük bir azınlığıdır ve dağınıktır; koşular bu yüzden kısa kalır. Aynı hücre hem satır hem sütun koşusuna girdiği için kapsanan hücre başına birden çok koşu düşer.

Birleştirme olmadan bu 4961 koşu **4821 tek duvar paneli** olurdu: panel sayısı koşu sayısına yakın. Yani ham panel sayısı ayrı duvar sayısı DEĞİL; her panel bir koşu, çoğu 2 hücre. Üretimde yığılan komşu koşular tek panelde birleştiği için panel sayısı **2642**.
<!-- /AUTO:s1 -->

## 2) Koşu boyu dağılımı (ham, üretim)

<!-- AUTO:s2 -->
- Ölçüm notu: 2) Koşu boyu dağılımı (ham, üretim)

| boy (hücre) | koşu | pay |
|---:|---:|---:|
| 2 | 2896 | 58.4% |
| 3 | 999 | 20.1% |
| 4 | 407 | 8.2% |
| 5 | 181 | 3.6% |
| 6 | 104 | 2.1% |
| 7 | 54 | 1.1% |
| 8 | 40 | 0.8% |
| 8+ | 280 | 5.6% |

2 hücrelik koşu payı: **58.4%** · medyan boy **2** hücre.
<!-- /AUTO:s2 -->

## 3) Yığılma (komşu hatlarda aynı şerit)

<!-- AUTO:s3 -->
- Ölçüm notu: 3) Yığılma (komşu hatlarda aynı şerit)

`structureAssembly.mergeCollinearWalls` yalnız AYNI hat (`at`) üzerindeki koşuları birleştirir; komşu hatlardaki koşular bunun için ayrı panel kalırdı. Üretim kuralı (`ui/hybrid/wallStacks.js`): aynı eksende, hatları tam 1 hücre komşu ve uzantıları en az 1 hücre örtüşen koşular tek panelde birleşir; kalınlık = yığılan hat SAYISI.

| ölçüm | değer |
|---|---:|
| yığılan ham koşu (birleştirme öncesi) | **2419** (48.8%) |
| yığılmış panel (düşme öncesi) | 491 |
| iki eksende okunan aynı bloktan düşen panel | 251 |
| üretim paneli (yığılma sonrası) | 2782 (ham 4961) |
| kalan panelin kalınlığı 1 / 2 / 3 / 4+ hücre | 2503 / 198 / 47 / 34 |
| birleşim doluluk oranı (medyan) | 1 |

Doluluk oranı: panelin kutusunda ÖLÇÜLEN hücre payı. 1 = tam dikdörtgen; 1'den küçükse panel eksik satır taşır ve bu oran panelde `filledRatio` olarak durur (uydurma doldurma yok).
<!-- /AUTO:s3 -->

## 4) Üretim ölçümü: montaj aynı kalıyor mu?

<!-- AUTO:s4 -->
- Ölçüm notu: 4) Üretim ölçümü: montaj aynı kalıyor mu?

Aynı hücreler, aynı `assembleWalls`, iki farklı parça listesi: ham koşular (önce) ve yığılma birleşmiş üretim panelleri (sonra).

| ölçüm | ham koşular (önce) | üretim (sonra) |
|---|---:|---:|
| duvar (birleşmiş) | 4961 | 2778 |
| tek duvar paneli | 4821 | 2642 |
| koridor | 70 | 68 |
| kapalı bileşen | **0** | **0** |
| kapsanan hücre kümesi aynı olan kayıt | — | **636 / 636** |

Kapalı bileşen değişmedi (0 → 0): birleştirme yeni duvar ya da oda üretmiyor. Kapsanan hücre kümesi her kayıtta birebir aynı.

Üretim paneli sayısı, sondanın aynı kuralla kurduğu sayıyla **636/636 kayıtta aynı**.

Üretim paneli `mergeCollinearWalls`ten de geçer: aynı hatta kalan 4 panel orada birleşir (2782 → 2778).

Koridor sayısı 70 → 68: koridor iki PARALEL panel ister; yığılmış/çift okunmuş paneller tek panel olunca o çift kalmıyor. Bu, koridor iddiasının azaldığı (uydurulmadığı) yöndür.
<!-- /AUTO:s4 -->

## 5) Pozitif kontrol (gömülü oda)

<!-- AUTO:s5 -->
- Ölçüm notu: 5) Pozitif kontrol (gömülü oda)

- Kayıt: `cihaz-ble-20261213-113347-960.bin` · gömülen oda 6 × 6 m.
- Kapalı bileşen: ham koşularla **1**, üretimde (yığılma birleşik) **1**.
- Yani birleştirme, dört kenarı ölçülen odayı bozmuyor.
<!-- /AUTO:s5 -->

## 6) Sınırlar ve karar

<!-- AUTO:s6 -->
- Ölçüm notu: 6) Sınırlar ve karar

- Yığılma kuralı "1 hücre komşu + 1 hücre örtüşme" ÖLÇÜLEN bir eşiktir; iki gerçek duvar 1 hücre aralıkla duruyorsa bu kural onları tek panel sayar. 1 hücre çözünürlükte bu ayrım yapılamaz — panel kalınlığı `thicknessCells` olarak taşınır, "iki duvar" iddiası yazılmaz.
- Kalınlık yalnız yığılan HAT SAYISIDIR (`thicknessCells`); metreye çevrilmiş ikinci bir alan taşınmaz.
- Birleştirme ÜRETİMDE: `structureParts.buildStructureParts` ham koşulardan sonra `wallStacks.mergeStackedParts` çağırır. Kural tek yerde; montaj (`structureAssembly`) ve doluluk vokseli (`occupancyGrid`) değişmedi.
- Bu set simetrik betonarme binadır; yığılma gerçek duvar kalınlığı mı, eşik gürültüsü mü, ancak etiketli sahada ayrılır.

Tekrar: `VOTEX_WALL_FRAGMENT_AUDIT=1 npx vitest run scripts/wallFragmentProbe.test.js` · `VOTEX_BUILDING_ASSEMBLY_ROWS` ile kayıt sayısı sınırlanır.
<!-- /AUTO:s6 -->
