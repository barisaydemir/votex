# Dikey yapı (kuyu) sınıfı — ölçüm

<!-- AUTO:s0 -->
Koşum: 2026-12-13T13:09:19.558Z · zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells` (üretim) · hassasiyet %50
Örneklem: **639 kayıt** · karıştırılmış kontrol aynı 639 kayıt · pozitif kontrol 40 koşum.
<!-- /AUTO:s0 -->

## 1) Gerçek kayıtlar

<!-- AUTO:s1 -->
| ölçüm | değer |
|---|---:|
| tespit (tüm sınıflar) | 3462 |
| **kuyu (`shaft`) tespiti** | **0** (0 kayıt) |
| manyetik iz | 1041 |
| düşük (negatif) tespit | 1041 |
| kuyu ölçü bandında | 67 |
| ağız halkası kapalı (4/4 yan, kapsam ≥ eşik) | 0 |
| derinlik ölçülen (bilgi, kapı DEĞİL) | 560 |

Kuyu İKİ kanıtın birlikte geçmesini ister: ağız ölçü bandı (`objectShape.SHAPE_BANDS.shaft`)
ve dört yanı kapalı halka (`shaftGate.ringCoverage`, eşik `WALL_MIN_COVERAGE`).
Derinlik ÖLÇÜLÜR ama kapı DEĞİLDİR: derinlik modeli güçlü düşük sinyali sığ gösterir;
pozitif koşumda ağız 2,8 m, tur medyanı 12,6 m çıktı. Tablo hangi kanıtın kaç tespitte
geçtiğini ayrı ayrı gösterir — tek başına geçen kanıt sınıf üretmez.

Kanıtı geçen kuyu adayı, komşuluk (cohesion) kapısına TAKILMAZ: kuyu ağzının çevresi
zorunlu olarak yüksektir ve komşuluk ölçüsü bu biçimde negatife düşer. Sınıfın gürültü
sınavı karıştırılmış kontroldür (aşağıdaki tablo).
<!-- /AUTO:s1 -->

## 2) Karıştırılmış kontrol

<!-- AUTO:s2 -->
| ölçüm | gerçek | kontrol |
|---|---:|---:|
| tespit | 3462 | 3405 |
| kuyu | **0** | **0** |
| kuyu çıkan kayıt | 0 | 0 |

Kontrol gerçeği geçmiyor: sınıf gürültüde daha çok üretilmiyor.
<!-- /AUTO:s2 -->

## 3) Pozitif kontrol (yapay kuyu gömülü)

<!-- AUTO:s3 -->
- Gömülen kuyu ağzı: **2 m** (2 × 2 hücre, kaydın kendi hücre adımıyla).
- `analyzeLiveCells` **shaft yazan koşum: 40 / 40**.
- Kanıt sayıları: ölçü bandı 45 · halka 40.
Yapay kuyu her koşumda sınıf üretti: kapı, kuyu biçimini tanıyor.
<!-- /AUTO:s3 -->

## 4) Sınırlar

<!-- AUTO:s4 -->
- Gerçek kuyu etiketli kayıt YOK: pozitif kontrol sentetiktir (gerçek zemin değil).
- Derinlik cihazın z ekseni değil, `depthAnalysis` modelinin tahminidir.
- Ölçüm "kuyu doğru mu" sorusunu değil, "sınıf ne kadar üretiliyor ve kapı neden açılıyor" sorusunu yanıtlar.
<!-- /AUTO:s4 -->
