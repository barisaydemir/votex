# Derinlik hücresi — turlar arası kayma ve düzeltme (gerçek kayıt ölçümü)

Koşum: 2026-12-11T19:09:46.560Z · klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells` (üretim) · hassasiyet %50
Örneklem: **573 kayıt** (atlanan 1) · her kayıt **4 kümülatif tur** · eşleşen hücre çifti **861116**

**Ana sonuç (aynı tanım, tam örneklem): ortalama 2.44 → 1.97 m · p90 6.02 → 5.1 m.**

## Neden bu ölçüm

Aynı yerdeki derinlik hücresi bir sonraki turda aynı sayıyı vermiyordu (ilk ölçüm: |Δ| p50 **1,72 m** · p90 **6,02 m**). Operatör aynı noktaya bakarken derinlik zıplıyor, tespit sınıfı (sığ/orta/derin) değişiyordu. Bu sonda kaymayı bileşenlerine ayırır ve aynı karelerde adayları karşılaştırır: **A** düzeltme öncesi ham model (`depthRaw`), **ÜRETİM** `analyzeDepth`ın döndürdüğü derinlik (girdi düzeltmesi dahil).

## 0) Tanım — hangi sayı neyi ölçer

- **Birim:** eşleşmiş hücre çifti. Aynı kayıtta ARDIŞIK iki turun derinlik hücreleri, konum farkı **≤1 m** (tolerans), açgözlü en yakın eşleştirme; bir hücre bir kez eşleşir.
- **|Δ|:** |derinlik(tur n+1) − derinlik(tur n)| — metre.
- **Ortalama:** tüm çiftlerin |Δ| aritmetik ortalaması (toplam / çift sayısı).
- **p50 (medyan):** çiftlerin yarısı bu değerin altında; ortalama DEĞİL.
- **p90:** çiftlerin %90'ı bu değerin altında; en kötü %10'un eşiği.
- Ortalama p50'den büyüktür çünkü dağılımın kuyruğu uzundur (maks ~16,5 m). Aynı ölçümde ortalama ile p50 aynı sayı değildir.

## 0b) Taban çizgisi (1,72 m) ve örneklem etkisi

Kullanıcının verdiği taban çizgisi **1,72 m · p90 6,02 m** önceki `depthGateAbsoluteProbe` koşumundan gelir (551 kayıt · 843 745 çift) ve oradaki **1,72 m bir p50'dir (medyan)**, ortalama değil. Aynı tanım bu sondayla aynı kayıtlarda koşunca sayı örnekleme göre değişir; işte iki örneklem, aynı tanım:

| örneklem | çift | düzeltme | ortalama | p50 | p90 |
|---|---:|---|---:|---:|---:|
| en yeni 200 kayıt | 183830 | önce | 2.47 | 1.94 | 6 |
| en yeni 200 kayıt | 183830 | sonra | 1.75 | 1.28 | 4.38 |
| tam örneklem (bu rapor) | 861116 | önce | 2.44 | 1.73 | 6.02 |
| tam örneklem (bu rapor) | 861116 | sonra | 1.97 | 1.35 | 5.1 |

- **Taban çizgisi yeniden üretildi:** tam örneklemde düzeltme öncesi p50 **1.73 m** · p90 **6.02 m** — kullanıcının 1,72 m · 6,02 m değeriyle aynı (1,72 → 1,73 farkı bu arada eklenen 2 kayıttan). Yani taban çizgisi **p50'dir**, ortalama değil.
- **Aynı verinin ortalaması 1,72 değil 2.44 m** (10–90 bandı dışındaki uzun kuyruk ortalamayı yukarı çeker; maks 16,54 m). "Ortalama |Δ| 1,72 m" denirse sayı yanlış ada bağlanmış olur; doğru ad p50/medyandır.
- Farkın diğer sebebi **örneklem**: önceki rapor yalnız en yeni 200 kayıtla (183 830 çift) yazıldı, eski koşum 551 kayıt (843 745 çift) kullandı. Tur sayısı (4), eşleştirme toleransı (1 m), zincir ve istatistik tanımı aynıdır; fark onlardan gelmez.

## 1) Kaymanın bileşenleri (bugünkü model)

| bileşen | çift | ortalama | p50 | p90 | maks | >1 | >2 |
|---|---:|---:|---:|---:|---:|---:|---:|
| sinyal parçası `depthBySignal` (m) | 861116 | 1.2 | 0.86 | 3 | 55.13 | 47.0% | 28.0% |
| yayılım çarpanı (adım) | 861116 | 0.05 | 0 | 0 | 2.7 | 1.9% | 0.4% |
| toplam derinlik (m) | 861116 | 2.44 | 1.73 | 6.02 | 16.54 | 58.0% | 47.1% |

- Yayılım çarpanı 2'de doyan çift: **98.0%** · 2 sınırını geçen çift: **1.9%** (çarpan 2'nin altındayken derinlik tam sayı komşu sayımıyla 0,1'lik adımlarla zıplar).

## 2) Adaylar (aynı hücre çiftleri)

| aday | çift | ortalama | p50 | p90 | maks | >1 m | >2 m |
|---|---:|---:|---:|---:|---:|---:|---:|
| A) ham model (düzeltme öncesi) | 861116 | 2.44 | 1.73 | 6.02 | 16.54 | 58.0% | 47.1% |
| ÜRETİM) `analyzeDepth` derinliği (düzeltme sonrası) | 861116 | 1.97 | 1.35 | 5.1 | 16.54 | 55.3% | 40.8% |
| B) yayılım 3×3 medyanı | 861116 | 2.41 | 1.71 | 6 | 16.54 | 57.9% | 47.0% |
| C) derinlik 3×3 medyanı (arka plan dahil) | 861116 | 1.89 | 1.22 | 5.12 | 16.54 | 53.1% | 39.3% |
| D) derinlik 3×3 medyanı (yalnız ölçülen hücreler) | 861116 | 2.46 | 1.85 | 5.75 | 16.54 | 64.0% | 48.1% |
| E) sınıf ayrımlı 3×3 medyan | 861116 | 2.36 | 1.3 | 5.88 | 16.54 | 52.4% | 46.1% |
| F) |B| 3×3 medyanı + aynı model | 861116 | 1.95 | 1.23 | 5.23 | 16.54 | 53.3% | 39.9% |
| H) F + yerel tepe koruması | 861116 | 2.22 | 1.54 | 5.7 | 16.54 | 57.2% | 44.2% |
| K) |B| merkez %50 + komşu medyanı %50 | 861116 | 2.13 | 1.43 | 5.55 | 16.54 | 55.5% | 43.1% |
| L) |B| merkez %67 + komşu medyanı %33 | 861116 | 2.24 | 1.54 | 5.73 | 16.54 | 56.5% | 44.7% |
| M) |B| 3×3 ortalaması | 861116 | 1.96 | 1.33 | 5.05 | 16.54 | 55.1% | 40.5% |
| N) |B| 3×3 ortalaması (merkez 2×) | 861116 | 1.97 | 1.35 | 5.1 | 16.54 | 55.3% | 40.8% |
| O) |B| 3×3 ortalaması (merkez 3×) | 861116 | 2 | 1.36 | 5.15 | 16.54 | 55.4% | 41.2% |

- Sınıf (sığ/orta/derin) değişen çift: A **35.1%** · ÜRETİM **27.0%** · B **34.9%** · C **26.2%** · D **44.0%**

## Seçilen düzeltme

Üretime **3×3 komşuluk ortalaması (merkez 2× ağırlıklı)** kondu: sinyal parçası hücrenin kendi |B|'si yerine bu ortalamadan hesaplanır (`ui/hybrid/depthAnalysis.js`). Eşik yoktur; pencere ızgaradan gelir. Düz ortalama (M) bu tabloda biraz daha iyi görünüyor, ama 2×2 gibi küçük ızgaralarda tüm hücrelere aynı komşuluk ortalamasını verip güçlü/zayıf sinyal karşıtlığını siliyordu (mevcut test yakaladı). Merkez 2× ağırlığı bu karşıtlığı korur; fark tabloda 0,05 m mertebesindedir.

## Hüküm (ölçüm)

- En düşük p90 kaymayı **M** adayı veriyor: ortalama **1.96 m** · p50 **1.33 m** · p90 **5.05 m** (ham model A: ortalama **2.44 m** · p50 **1.73 m** · p90 **6.02 m**).
- **ÜRETİM (seçilen düzeltme), kullanıcı tanımıyla: ortalama 2.44 → 1.97 m · p90 6.02 → 5.1 m.** Sınıf değişen çift **35.1% → 27.0%**.
- SINIR: derinlik cihazın z ekseni DEĞİL, `depthAnalysis` modelinin tahminidir. Bu ölçüm DOĞRULUĞU değil, aynı yerin turlar arası KARARLILIĞINI ölçer; pozitif (gerçek hedef) etiketi yoktur.

