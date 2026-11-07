# Cihaz manyetik akışı — doğrulama, eğim, anomali (araç + ölçüm)

Araç: [`scripts/magnetic_stream_analysis.py`](../../scripts/magnetic_stream_analysis.py) ·
çıktılar: bu klasördeki 11 grafik · örnek veri: operatörün verdiği 3 satır
(`--sample`) · gerçek veri: `%APPDATA%\Votex\recordings` (12 kayıt).

Kullanım:

```
npm run magnetic:analyze -- --selftest
npm run magnetic:analyze -- --sample
npm run magnetic:analyze -- "%APPDATA%\Votex\recordings" --out-dir reports/manyetik-analiz
```

## Sütun sözleşmesi (operatörün onayı + bu makinede ÖLÇÜLEN envanter)

| alan | rol | ölçülen davranış |
|---|---|---|
| 1-3 | ivmeölçer / yerçekimi vektörü | uzunluk **sabit**: gerçek kayıtlarda p50 1 032–1 048 (CV %1,5–5,7) · örnekte 975 |
| 4-6 | manyetik anomali (hedef kanal) | uzunluk **dalgalanıyor**: CV %57–161 |
| 7-9 | kullanılmayan ikinci sabit üçlü | p50 225–252 (CV %0,5–8) |
| 10 | cihaz sayacı/zaman damgası | gerçek kayıtlarda **tek yönlü DEĞİL** (artan False · azalan False) |
| 11 | boş skaler | **12 kayıtta da tam 0** (sözleşme tutuyor) |
| 12 | paket kimliği/sıra | karışık: artan · aynı · azalan karışık (ör. 735 / 230 / 734) |

Doğrulama satırı bunları her dosya için yazar; uydurma yok.

## Kırpılmış satır — gerçek vakayla sınandı

`cihaz-ble-20261027-103132-021.bin` dosyasının **son satırı gerçekten kırpılmış**
(`-13,627,803,-73,47,-48,86,-76,-164,648,0,` = 11 alan). Araç bunu ne doldurur ne
sessizce yutar: satır sayılır ve raporlanır. `--selftest` aynı durumu yapay satırla
sınar (`3 satır kaldı, kırpılmış 1 satır atıldı`).

## Eğim düzeltmesi hakkında ÖLÇÜLEN gerçek (talebin düzeltilmesi)

Talep "eğim/sallantı gürültüsünü |B|'den düş" idi. **Bu matematiksel olarak boş bir
işlemdir**: `|B| = √(x²+y²+z²)` dönmeye kapalıdır — cihaz yalnız dönerse |B| değişmez.
Araç bunu iddia etmekle kalmıyor, kanıtlıyor ve ölçüyor:

- `--selftest`: yerçekimine hizalama dönüşümü uygulandıktan sonra |B| farkı
  **max 0,00e+00** (makine duyarlığında sıfır).
- Gerçek kayıtlarda eğim ↔ **ham |B|** korelasyonu bazı dosyalarda yüksek görünüyor
  (−0,549 · +0,562 · −0,267), ama eğim ↔ **temizlenmiş anomali** korelasyonu
  **−0,155 … +0,159** ve eğim ↔ **düşey bileşen** ≤ 0,08. Yani ham |B|'deki
  eşleşme eğimin |B|'ye bindiğini değil, ikisinin de zaman içinde birlikte
  değiştiğini (tarama sürerken arazi + duruş) gösteriyor; düzeltme sonrası etki
  kayboluyor.

Bu yüzden araç üç şeyi ayırıyor:

1. **Eğim açısı** (pitch/roll/eğim) — ölçülür ve grafikte alt panelde gösterilir.
2. **Tilt-compensated çerçeve** — manyetik üçlü, ivmeölçerden çıkan yerçekimine
   hizalı çerçeveye döndürülür; **düşey bileşen** ve **yatay büyüklük** bu çerçevede
   iyi tanımlıdır (yaw serbest olduğu için yatay X/Y tek başına RAPORLANMAZ).
3. **Gerçekten giderilebilen artefakt**: pas geçişi seviye kayması (ölçüldü, aynı
   nokta farklı geçişte 100–1 100 nT kayıyor) → sağlam taban (koşan medyan) çıkarımı
   + MAD tabanlı sağlam z. σ sıfırsa uydurma taban konmaz; yöntem etiketi
   yazılır ("gürültü tabanı yok (σ=0)").

## Ölçüm tablosu (12 kayıt; 10'unda kullanılabilir satır var)

| kayıt | satır | \|1-2-3\| p50 (CV) | \|4-5-6\| p50 (min…max) | σ_robust | sıçrama | sd azalma | r(eğim,\|B\|) | r(eğim,anomali) |
|---|---|---|---|---|---|---|---|---|
| 20261021-145804-380 | 3 280 | 1 043 (4,0%) | 282 (1…2 081) | 43,7 | 807 | **%54,0** | −0,549 | −0,062 |
| 20261021-150159-582 | 1 130 | 1 046 (1,5%) | 17 (2…495) | 7,5 | 148 | %37,3 | +0,247 | −0,082 |
| 20261024-152710-967 | 225 | 1 048 (3,5%) | 416 (1…1 306) | 119,3 | 29 | %25,9 | −0,020 | +0,159 |
| 20261024-152740-682 | 273 | 1 042 (1,7%) | 77 (3…1 075) | 45,1 | 87 | %23,6 | +0,562 | −0,016 |
| 20261024-152847-251 | 1 990 | 1 044 (5,7%) | 319 (15…1 327) | 126,7 | 139 | %23,5 | +0,059 | −0,015 |
| 20261025-111538-986 | 1 020 | 1 037 (4,0%) | 261 (5…2 001) | 137,5 | 102 | %25,8 | −0,084 | −0,082 |
| 20261025-113624-846 | 5 289 | 1 033 (3,8%) | 269 (2…1 334) | 88,4 | 469 | %38,2 | +0,015 | −0,032 |
| 20261025-123347-990 | 1 398 | 1 033 (3,8%) | 254 (17…1 168) | 98,5 | 84 | %30,7 | +0,135 | −0,009 |
| 20261027-103132-021 | 1 700 | 1 040 (3,1%) | 416 (3…1 316) | 127,0 | 96 | %36,3 | −0,071 | −0,114 |
| 20261027-105444-442 | 2 922 | 1 038 (5,4%) | 302 (2…1 892) | 85,1 | 552 | %40,8 | −0,267 | −0,155 |
| 20261025-102313-329 · 20261025-111500-311 | 0 | — | — | — | — | — | — | — |

İki kayıtta hiç kullanılabilir satır yok (boş kayıt) — araç "kullanılabilir satır
yok" der, çizim üretmez, çökmez.

Örnek veri (3 satır): `|1-2-3|` 975 (CV %0,5) · `|7-8-9|` 244 (CV %0,1) ·
`|4-5-6|` 240 (230…274). **Üç satırda korelasyon ölçülmez**: araç 30 satırın
altında sayı yazmaz ("ölçülmedi (N < 30)") — 3 satırlık `r = −0,62` ölçüm değil
gürültü olurdu.

## Sınırlar (dürüstçe)

- **Etiket yok**: sıçramalar "sağlam tabana göre ani değişim"dir; "burada gömü
  var" demez. Doğruluk sahadan ölçülmedi.
- Koşan medyan tabanı, **basamak biçimindeki seviye sıçramalarını da** sıçrama
  olarak işaretler (pencere basamağa göre kısaysa). Uzun kayıtlarda sıçrama
  sayısının yüksek çıkmasının bir sebebi budur.
- Eğim konvansiyonu: cihaz çerçevesinde 3. eksenin "aşağı" olduğu **varsayıldı**
  (montaj ölçülmedi) — bu yüzden işaret iddiası değil, `eğim açısı` (c3'ten sapma)
  ölçüm olarak raporlanır.
- `|B|` birimi cihazın ham birimi; nT iddiası doğrulanmadı (10. sütunun ms olduğu
  da doğrulanmadı — gerçek kayıtlarda sayaç tek yönlü bile değil).
- Yatay X/Y bileşenleri tek başına raporlanmaz: ivmeölçer yaw vermez, eksenler
  seçime bağlıdır. Raporlanan yatay büyüklük yaw'dan bağımsızdır.

## Ölçüm (araç kendi kendini sınar)

`python scripts/magnetic_stream_analysis.py --selftest` → **9/9 geçti**: kırpılmış
satır atılır, sabit uzunluklu iki üçlü doğrulanır, 11. sütun sözleşmesi, |B|'nin
dönmeye kapalılığı (0,00e+00), eğim açısı sözleşmesi, taban çıkarımı seviye
kaymasını giderir (%53,9), tek sıçrama yakalanır. Grafikler:
`reports/manyetik-analiz/*.png` (11 dosya).
