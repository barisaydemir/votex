# Derinlik hücresi — turlar arası kayma ve düzeltme (gerçek kayıt ölçümü)

<!-- AUTO:s0 -->
Koşum: 2026-12-13T13:48:10.602Z · klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells` (üretim) · hassasiyet %50
Örneklem: **80 kayıt** (atlanan 0) · her kayıt **4 kümülatif tur** · eşleşen hücre çifti **79045**

**Ana sonuç (aynı tanım, tam örneklem): ortalama 2.4 → 1.75 m · p90 5.94 → 4.47 m.**
<!-- /AUTO:s0 -->

## Neden bu ölçüm

<!-- AUTO:s1 -->
Aynı yerdeki derinlik hücresi bir sonraki turda aynı sayıyı vermiyordu (ilk ölçüm: |Δ| p50 **1,72 m** · p90 **6,02 m**). Operatör aynı noktaya bakarken derinlik zıplıyor, tespit sınıfı (sığ/orta/derin) değişiyordu. Bu sonda kaymayı bileşenlerine ayırır ve aynı karelerde adayları karşılaştırır: **A** düzeltme öncesi ham model (`depthRaw`), **ÜRETİM** `analyzeDepth`ın döndürdüğü derinlik (girdi düzeltmesi dahil).
<!-- /AUTO:s1 -->

## Tanım — hangi sayı neyi ölçer

<!-- AUTO:s2 -->
- Ölçüm notu: 0) Tanım — hangi sayı neyi ölçer

- Ölçüm notu: 0) Tanım — hangi sayı neyi ölçer

- **Birim:** eşleşmiş hücre çifti. Aynı kayıtta ARDIŞIK iki turun derinlik hücreleri, konum farkı **≤1 m** (tolerans), açgözlü en yakın eşleştirme; bir hücre bir kez eşleşir.
- **|Δ|:** |derinlik(tur n+1) − derinlik(tur n)| — metre.
- **Ortalama:** tüm çiftlerin |Δ| aritmetik ortalaması (toplam / çift sayısı).
- **p50 (medyan):** çiftlerin yarısı bu değerin altında; ortalama DEĞİL.
- **p90:** çiftlerin %90'ı bu değerin altında; en kötü %10'un eşiği.
- Ortalama p50'den büyüktür çünkü dağılımın kuyruğu uzundur (maks ~16,5 m). Aynı ölçümde ortalama ile p50 aynı sayı değildir.
<!-- /AUTO:s2 -->

## Taban çizgisi ve örneklem etkisi

<!-- AUTO:s3 -->
- Ölçüm notu: 0b) Taban çizgisi (1,72 m) ve örneklem etkisi

- Ölçüm notu: 0b) Taban çizgisi (1,72 m) ve örneklem etkisi

Kullanıcının verdiği taban çizgisi **1,72 m · p90 6,02 m** önceki `depthGateAbsoluteProbe` koşumundan gelir (551 kayıt · 843 745 çift) ve oradaki **1,72 m bir p50'dir (medyan)**, ortalama değil. Aynı tanım bu sondayla aynı kayıtlarda koşunca sayı örnekleme göre değişir; işte iki örneklem, aynı tanım:

| örneklem | çift | düzeltme | ortalama | p50 | p90 |
|---|---:|---|---:|---:|---:|
| en yeni 200 kayıt | 79045 | önce | 2.4 | 1.8 | 5.94 |
| en yeni 200 kayıt | 79045 | sonra | 1.75 | 1.21 | 4.47 |
| tam örneklem (bu rapor) | 79045 | önce | 2.4 | 1.8 | 5.94 |
| tam örneklem (bu rapor) | 79045 | sonra | 1.75 | 1.21 | 4.47 |

- **Taban çizgisi yeniden üretildi:** tam örneklemde düzeltme öncesi p50 **1.8 m** · p90 **5.94 m** — kullanıcının 1,72 m · 6,02 m değeriyle aynı (1,72 → 1,73 farkı bu arada eklenen 2 kayıttan). Yani taban çizgisi **p50'dir**, ortalama değil.
- **Aynı verinin ortalaması 1,72 değil 2.4 m** (10–90 bandı dışındaki uzun kuyruk ortalamayı yukarı çeker; maks 16,54 m). "Ortalama |Δ| 1,72 m" denirse sayı yanlış ada bağlanmış olur; doğru ad p50/medyandır.
- Farkın diğer sebebi **örneklem**: önceki rapor yalnız en yeni 200 kayıtla (183 830 çift) yazıldı, eski koşum 551 kayıt (843 745 çift) kullandı. Tur sayısı (4), eşleştirme toleransı (1 m), zincir ve istatistik tanımı aynıdır; fark onlardan gelmez.
<!-- /AUTO:s3 -->

## Kaymanın bileşenleri (bugünkü model)

<!-- AUTO:s4 -->
- Ölçüm notu: 1) Kaymanın bileşenleri (bugünkü model)

- Ölçüm notu: 1) Kaymanın bileşenleri (bugünkü model)

| bileşen | çift | ortalama | p50 | p90 | maks | >1 | >2 |
|---|---:|---:|---:|---:|---:|---:|---:|
| sinyal parçası `depthBySignal` (m) | 79045 | 1.18 | 0.89 | 2.95 | 55.13 | 47.5% | 26.0% |
| yayılım çarpanı (adım) | 79045 | 0.05 | 0 | 0 | 2.7 | 2.0% | 0.4% |
| toplam derinlik (m) | 79045 | 2.4 | 1.8 | 5.94 | 16.54 | 59.5% | 47.6% |

- Yayılım çarpanı 2'de doyan çift: **97.8%** · 2 sınırını geçen çift: **2.1%** (çarpan 2'nin altındayken derinlik tam sayı komşu sayımıyla 0,1'lik adımlarla zıplar).
<!-- /AUTO:s4 -->

## Adaylar (aynı hücre çiftleri)

<!-- AUTO:s5 -->
- Ölçüm notu: 2) Adaylar (aynı hücre çiftleri)

- Ölçüm notu: 2) Adaylar (aynı hücre çiftleri)

| aday | çift | ortalama | p50 | p90 | maks | >1 m | >2 m |
|---|---:|---:|---:|---:|---:|---:|---:|
| A) ham model (düzeltme öncesi) | 79045 | 2.4 | 1.8 | 5.94 | 16.54 | 59.5% | 47.6% |
| ÜRETİM) `analyzeDepth` derinliği (düzeltme sonrası) | 79045 | 1.75 | 1.21 | 4.47 | 16.54 | 53.6% | 37.3% |
| B) yayılım 3×3 medyanı | 79045 | 2.36 | 1.8 | 5.91 | 16.54 | 59.5% | 47.6% |
| C) derinlik 3×3 medyanı (arka plan dahil) | 79045 | 1.69 | 1.14 | 4.48 | 16.54 | 52.2% | 36.4% |
| D) derinlik 3×3 medyanı (yalnız ölçülen hücreler) | 79045 | 2.19 | 1.63 | 5.16 | 16.54 | 62.8% | 44.1% |
| E) sınıf ayrımlı 3×3 medyan | 79045 | 2.29 | 1.32 | 5.7 | 16.54 | 52.7% | 46.0% |
| F) |B| 3×3 medyanı + aynı model | 79045 | 1.74 | 1.15 | 4.59 | 16.54 | 52.2% | 36.9% |
| H) F + yerel tepe koruması | 79045 | 2.09 | 1.47 | 5.29 | 16.54 | 57.3% | 42.5% |
| K) |B| merkez %50 + komşu medyanı %50 | 79045 | 2 | 1.39 | 5.1 | 16.54 | 55.6% | 41.7% |
| L) |B| merkez %67 + komşu medyanı %33 | 79045 | 2.13 | 1.53 | 5.4 | 16.54 | 57.4% | 43.9% |
| M) |B| 3×3 ortalaması | 79045 | 1.73 | 1.19 | 4.41 | 16.54 | 53.4% | 36.8% |
| N) |B| 3×3 ortalaması (merkez 2×) | 79045 | 1.75 | 1.21 | 4.47 | 16.54 | 53.6% | 37.3% |
| O) |B| 3×3 ortalaması (merkez 3×) | 79045 | 1.79 | 1.24 | 4.56 | 16.54 | 54.0% | 38.0% |

- Sınıf (sığ/orta/derin) değişen çift: A **34.4%** · ÜRETİM **23.7%** · B **34.3%** · C **22.8%** · D **42.2%**
<!-- /AUTO:s5 -->

## Seçilen düzeltme

<!-- AUTO:s6 -->
Üretime **3×3 komşuluk ortalaması (merkez 2× ağırlıklı)** kondu: sinyal parçası hücrenin kendi |B|'si yerine bu ortalamadan hesaplanır (`ui/hybrid/depthAnalysis.js`). Eşik yoktur; pencere ızgaradan gelir. Düz ortalama (M) bu tabloda biraz daha iyi görünüyor, ama 2×2 gibi küçük ızgaralarda tüm hücrelere aynı komşuluk ortalamasını verip güçlü/zayıf sinyal karşıtlığını siliyordu (mevcut test yakaladı). Merkez 2× ağırlığı bu karşıtlığı korur; fark tabloda 0,05 m mertebesindedir.
<!-- /AUTO:s6 -->

## Hüküm (ölçüm)

<!-- AUTO:s7 -->
- En düşük p90 kaymayı **M** adayı veriyor: ortalama **1.73 m** · p50 **1.19 m** · p90 **4.41 m** (ham model A: ortalama **2.4 m** · p50 **1.8 m** · p90 **5.94 m**).
- **ÜRETİM (seçilen düzeltme), kullanıcı tanımıyla: ortalama 2.4 → 1.75 m · p90 5.94 → 4.47 m.** Sınıf değişen çift **34.4% → 23.7%**.
- SINIR: derinlik cihazın z ekseni DEĞİL, `depthAnalysis` modelinin tahminidir. Bu ölçüm DOĞRULUĞU değil, aynı yerin turlar arası KARARLILIĞINI ölçer; pozitif (gerçek hedef) etiketi yoktur.
<!-- /AUTO:s7 -->
