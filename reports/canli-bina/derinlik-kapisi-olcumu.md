# Derinlik kapısı — MUTLAK kesim gerekli mi? (gerçek kayıt ölçümü)

Koşum: 2026-12-12T02:52:53.713Z · klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells` (üretim) · hassasiyet %50
Örneklem: **573 kayıt** (atlanan 1) · her kayıt **4 kümülatif tur** (tarama büyürken)

## Neden bu ölçüm

Derinlik kapısı bugün GÖRELİ: aday derinliği turun TÜM derinlik ızgarasının medyanıyla (`surfaceDepthReference`) karşılaştırır; mutlak metre sınırı yoktur. "Mutlak kesim gerekli mi?" sorusu en az üç ölçüm ister: (1) adaylarda iki kümeye ayrılan doğal bir boşluk var mı, (2) aynı tespitin mutlak derinliği turlar arasında ne kadar kayıyor, (3) referans kayıtlar arasında hangi bantlara yayılıyor. Aşağıdaki tablolar bunları verir; **eşik DEĞİŞTİRİLMEDİ**.

## 1) Referans ve aday dağılımı

| ölçüm | p5 | p25 | p50 | p75 | p95 | min | maks |
|---|---:|---:|---:|---:|---:|---:|---:|
| tur referansı (m) · n=2280 | 12.38 | 13.22 | 13.74 | 14 | 14 | 0.53 | 28.63 |
| tespit derinliği (m) · n=2984 | 2.41 | 8.27 | 14 | 14 | 14 | 0.5 | 14 |
| tespit / referans oranı | 0.18 | 0.62 | 1 | 1.02 | 1.07 | 0.04 | 1.19 |

- Kayıt SONU referansı bantlara dağılımı: **derin (≥10 m): 567** · **yok: 3** · **orta (3–10 m): 2** · **sığ (<3 m): 1**
- Tur bazında referans bantları: derin (≥10 m): 2261 · orta (3–10 m): 12 · yok: 12 · sığ (<3 m): 7
- Referans turdan tura değişimi: p50 **0.23 m** · p90 **1.07 m** · maks **16.54 m** (göreli: p90 **8.4%**)
- Hücre adımı: p5 **1 m** · p50 **1 m** · p95 **1 m** · referans/hücre adımı oranı p50 **13.7** (p5 **12.4** · p95 **14**)
- Referans tek bir değere yapışıyor mu? En sık tespit derinliği **14 m**, tespitlerin **52.0%** kadarı bu değerde.

## 2) Aynı tespitin turlar arası mutlak derinliği (KARARLILIK)

- Eşleşen tespit çifti: **21** (1 hücre adımı + ölçü oranı ≤1,5)
- Tespit tabanlı |Δ|: p50 **0 m** · p90 **2.62 m** · maks **3.01 m**
- **Aynı YERDEKİ derinlik hücresi** (tolerans 1 m, eşleşen çift **861116**): |Δ| p50 **1.35 m** · p90 **5.1 m** · maks **16.54 m**
- Hücre |Δ| > 0,5 m: **63.4%** · > 1 m: **55.3%** · > 2 m: **40.8%**

## 2b) Referans kayması tünel derinlik kapısını değiştiriyor mu?

Soru: düzeltmeden sonra tur derinlik referansı turlar arasında p90 **1,07 m** kayıyor (1. bölüm). Kapı adayı bu referansla karşılaştırır (`tunnelDepthGate`: derinlik ≥ referans), yani kapının eşiği her turda yeniden yazılır. Ölçüm AYNI aday derinliğini iki referansla karşılaştırır: kendi turunun referansı (üretim kararı) ve önceki turun referansı. Aday sabit tutulduğu için değişen karar YALNIZ referans kaymasından gelir.

| ölçüm | değer |
|---|---:|
| karşılaştırılan tespit (tur ≥2, derinliği bilinen) | 2498 |
| referans kayması · p50 / p90 | 0.23 / 1.07 m |
| kapı sınırına uzaklık \|derinlik − referans\| · p10 / p50 / p90 | 0 / 0.82 / 8.14 m |
| kararı DEĞİŞEN (aynı derinlik, önceki referans) | **25** (1.0%) |
| — geçer → reddet | 5 |
| — reddet → geçer | 20 |
| sınıra yakın tespit (\|fark\| ≤ kayma) | 935 (37.4%) |
| bunlarda değişen | 25 (2.7%) |
| değişen kararların kayma büyüklüğü · p50 / p90 | 0.54 / 1.18 m |
| değişen kararların p90 kaymadan (≤1.07 m) küçük turlardaki payı | 84.0% |

- Bu kararlar tünel iddiasının YALNIZ derinlik koşuludur; tünel sınıfı ayrıca karşılıklı duvar kapısını ister (`opposingWalls`). Yani nihai tünel sayısına etki en çok **25** tespit kadardır; bu sonda duvar kapısını yeniden ölçmez.
- Aynı tespit çiftinde gerçek sıra (referans + aday birlikte kayar): **21** çift · kapı kararı değişen **1** (4.8%). Değişimin ayrıştırması: yalnız referans **0** · yalnız aday derinliği **1** · ikisi birlikte gerekli **0**.
- Eşleşen tespit çifti az (21); asıl sayı yukarıdaki referans-only tablodur (2498 tespit).

## 3) Aday mutlak kesimlerin etkisi

| mutlak kesim | reddedilen tespit | göreli kapı GEÇER ama kesim reddeder | göreli kapı reddeder ama kesim geçerir | eşleşen çiftte sınıf DEĞİŞİMİ |
|---:|---:|---:|---:|---:|
| < 0.5 m | 0 (0.0%) | 0 | 1397 | 0 (0.0%) |
| < 1 m | 40 (1.3%) | 0 | 1357 | 0 (0.0%) |
| < 2 m | 125 (4.2%) | 0 | 1272 | 0 (0.0%) |
| < 3 m | 189 (6.3%) | 0 | 1208 | 1 (4.8%) |
| < 5 m | 306 (10.3%) | 0 | 1091 | 1 (4.8%) |
| < 8 m | 690 (23.1%) | 0 | 707 | 3 (14.3%) |
| < 10 m | 1050 (35.2%) | 0 | 347 | 2 (9.5%) |
| < 15 m | 2984 (100.0%) | 1587 | 0 | 0 (0.0%) |

## 4) Ayrışma (aday derinlikleri iki kümeye ayrılıyor mu?)

- Aday derinlik: p10 **4.9 m** · p50 **14 m** · p90 **14 m** · IQR **5.73 m**
- En büyük boşluk: **0.09 m** (4.79 m civarı) · alt küme **295** · üst küme **2689** · en büyük küme payı **90.1%**
- Medyana ±%15 içinde kalan tespit: **57.7%**
- **Ayrışma hükmü: AYRIŞMA YOK** — kural: boşluk ≥1 m · iki yanda en az %15 (min 10) tespit · en büyük küme ≤%75.

## Hüküm (ölçüm)

- **Mevcut kayıtlarda mutlak kesim GEREKTİĞİNE DAİR kanıt yok: tespit derinlikleri tek bir kütleye yapışıyor (ayrışan iki küme yok) ve kesimler sınıf değiştirmiyor. Üretimde göreli kapı korundu; eşik DEĞİŞTİRİLMEDİ.**
- **Referans kayması**: aynı aday derinliği önceki turun referansıyla karşılaştırılınca kapı kararı **25 / 2498** tespitte (1.0%) değişiyor — geçer→reddet **5**, reddet→geçer **20**. Sınır şeridinde (\|derinlik − referans\| ≤ kayma) duran tespit **935** (37.4%); kapı bu şeritte **2.7%** oynuyor, şeridin dışında karar sabit.
- **Eşleşen tespit çiftinde** (21) gerçek sıra kapı kararını **1** kez değiştiriyor; ayrıştırma: yalnız referans **0** · yalnız aday derinliği **1** · ikisi birlikte **0**. Eşleşen çift az olduğu için karar "referans-only" tablosundan okunur.
- Düşük tespit: **2984** · derinliği bilinen: **2984** · göreli kapının reddettiği: **1397** (46.8%)

## Yorum (yalnız ölçümden)

- Aday mutlak kesim, göreli kapıyı SIKILAŞTIRMIYOR: 1–10 m arasındaki her kesim, göreli kapının reddettiği **1397** tespitin **347–1357**'ini GEÇİRİR. Yani mutlak kesim bir iyileştirme değil, daha gevşek ve farklı bir kural olur.
- Referans neredeyse sabit olduğu için "üstüne mutlak kesim ekle" pratikte aynı eşiği ikinci kez yazmak demektir. Referans hücre adımıyla ölçekleniyor (oran **13.7**); sabit metre sayısı çözünürlük değişince kayar.
- Kararlılık: aynı yerdeki derinlik hücresinin turlar arası |Δ| p50 **1.35 m** · p90 **5.1 m**. Kesim bu oynaklığın altında kalırsa aynı hücre turlar arasında sınıf değiştirir.
- SINIR: derinlik cihazın z ekseni DEĞİL, `depthAnalysis` modelinin tahminidir (cihaz z göndermiyor). Bu yüzden "ölçülen derinlik" denmez; "model derinliği" denir. Girdi gerçek kayıtlardır; pozitif (gerçek tünel/hedef) etiketi yoktur — bu yüzden sığ/hedef DOĞRULUĞU değil, kesimin AYRILABİLİRLİĞİ ve KARARLILIĞI ölçüldü.

