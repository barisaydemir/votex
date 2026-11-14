# Gerçek kayıtlarda konum çifti ölçümü

Soru: BLE kayıtlarında konum kapısı #2/#3 çiftini reddediyor; **başka bir ham çift gerçek tarama konumunu taşıyor mu?**

Ölçüm üretim kapısından geçer: `ui/device/positionSource.js` → `positionPairEvidence` (konum eşlemesinin kullandığı fonksiyonun ta kendisi). Sonda: `scripts/radarPositionPairProbe.mjs`.

- Kayıt: **56** (12 kanallı çerçeve; 3 dosya farklı çerçevede ayrıldı) · satır medyanı **3921**
- Ölçek: kayıt künyesi birimi (`cm` → ×0,01 m); birim yoksa cm
- Kapı eşikleri koddan: minimum yayılım/ilerleme/dönen-vektör kuralları DEĞİŞTİRİLMEDİ
- Kayıt düzeyi: **53/56** kayıtta herhangi bir çift 0,5 m yayılımı geçiyor (hareket var) · **9/56** kayıtta herhangi bir çift %5 ilerlemeyi geçiyor (yürüyüş izi var)

## 1) Ham çift taraması (tüm i<j)

| çift | kapı açık kayıt | medyan yayılım (m) | yürüyüş ilerlemesi | \|çift\| CV | reddetme sebepleri |
| --- | ---: | ---: | ---: | ---: | --- |
| #1/#7 | 1/56 | 11.53 | 15.5% | 0.67 | {"no-walk":28,"static":15,"stuck":6,"rotating":2} |
| #1/#8 | 1/56 | 11.53 | 15.5% | 0.40 | {"no-walk":21,"static":15,"rotating":9,"stuck":6} |
| #1/#9 | 1/56 | 11.53 | 15.2% | 0.70 | {"no-walk":30,"static":15,"stuck":3,"rotating":3} |
| #1/#12 | 1/56 | 11.53 | 13.9% | 0.48 | {"no-walk":31,"static":15,"stuck":3,"rotating":2} |
| #7/#8 | 1/56 | 3.18 | 6.0% | 0.41 | {"rotating":21,"static":20,"no-walk":8,"stuck":2} |
| #7/#12 | 1/56 | 3.12 | 6.6% | 0.37 | {"no-walk":28,"static":18,"stuck":3,"rotating":2} |
| #7/#9 | 1/56 | 1.86 | 10.9% | 0.25 | {"no-walk":24,"static":18,"rotating":6,"stuck":3} |
| #1/#2 | 0/56 | — | — | — | {"rotating":24,"static":15,"no-walk":12,"stuck":1} |
| #1/#3 | 0/56 | — | — | — | {"no-walk":21,"rotating":15,"static":14,"stuck":2} |
| #1/#4 | 0/56 | — | — | — | {"no-walk":36,"static":8,"stuck":7,"rotating":1} |
| #1/#5 | 0/56 | — | — | — | {"no-walk":35,"static":12,"stuck":4,"rotating":1} |
| #1/#6 | 0/56 | — | — | — | {"no-walk":37,"static":14,"stuck":1} |

**Sonuç: tarama benzeri aday YOK.** Hiçbir çift 2+ kayıtta kapıyı açmadı; en iyi çift yalnız 1/56 kayıtta geçti.

Ayrılan dosyalar (12 kanallı çerçeve değil): `cihaz-ble-20261104-121454-428.bin` (335 sütun · 8782 satır) · `cihaz-ble-20261104-161306-264.bin` (181 sütun · 2808 satır) · `cihaz-ble-20261106-101406-553.bin` (131 sütun · 1298 satır)

## 2) Kanal karakteri (tarama ızgarası izi aranıyor)

| kanal | medyan aralık | medyan tekil seviye | monotonluk | durma (aynı değer) | kayıt |
| --- | ---: | ---: | ---: | ---: | ---: |
| #1 | 656 | 182 | 55.3% | 10.6% | 52 |
| #2 | 686 | 230 | 55.5% | 11.7% | 52 |
| #3 | 693 | 260 | 54.6% | 8.9% | 52 |
| #4 | 1356 | 230 | 54.6% | 9.6% | 52 |
| #5 | 1467 | 293 | 54.6% | 8.9% | 52 |
| #6 | 1117 | 223 | 55.3% | 10.6% | 52 |
| #7 | 141 | 75 | 72.6% | 45.2% | 52 |
| #8 | 145 | 112 | 73.1% | 45.7% | 52 |
| #9 | 155 | 103 | 73.5% | 47.3% | 52 |
| #10 | 4486 | 849 | 49.8% | 2.1% | 52 |
| #11 | 0 | 1 | 100.0% | 100.0% | 52 |
| #12 | 260 | 90 | 64.5% | 29.1% | 52 |
| adim | 199 | 200 | 100.0% | 0.0% | 1 |
| zaman | 716400 | 200 | 100.0% | 0.0% | 1 |
| K1 | 41 | 37 | 70.9% | 36.2% | 1 |
| K2 | 39 | 38 | 67.8% | 33.7% | 1 |
| A1 | 11 | 12 | 78.9% | 56.8% | 1 |
| A2 | 10 | 11 | 84.4% | 68.8% | 1 |

## 3) Yorum (ölçümün söylediği)

- **#2/#3 gerçek konum değil**: örnek kayıtta `|çift|` ortalaması 10,40 m, sd 0,43 m (**CV %4,1**), yayılım 14,57 m, yol 1 154 m / net 6,4 m (**ilerleme %0,6**) → sabit yarıçaplı, gürültülü dönen vektör (eğim/yönelim bileşenleri). Kapı doğru reddediyor.
- Tarama ızgarası izi (uzun durma blokları + az sayıda seviye) hiçbir kanalda yok: tekil seviye sayıları yüzlerde, durma oranı düşük; #11 tek değer (0) ve ölü.
- Tüm çiftlerin reddetme dağılımı `static` / `stuck` / `no-walk` / `rotating` — yani kayıtlarda ya hiç hareket yok ya da hareket dönen bir vektör.
- En yüksek yürüyüş ilerlemesini veren çiftler bile kapıda `stuck` kalıyor; sebep #11: tek değer (0), yani ölü eksen:

| çift | ilerleme | yayılım (m) | CV | reddetme |
| --- | ---: | ---: | ---: | --- |
| #1/#7 | 15.5% | 11.53 | 0.67 | no-walk, static, stuck, rotating |
| #1/#8 | 15.5% | 11.53 | 0.40 | no-walk, static, rotating, stuck |
| #1/#9 | 15.2% | 11.53 | 0.70 | no-walk, static, stuck, rotating |
| #1/#12 | 13.9% | 11.53 | 0.48 | no-walk, static, stuck, rotating |
| #7/#8 | 6.0% | 3.18 | 0.41 | rotating, static, no-walk, stuck |
| #7/#12 | 6.6% | 3.12 | 0.37 | no-walk, static, stuck, rotating |


**Hüküm: bu kayıtlarda gerçek tarama konumu taşıyan ham çift YOK.** Radar bu kayıtlardan 0 nokta üretir (konum kapısı); uydurma dolgu yazılmadı ve eşleme değiştirilmedi.

## Sınırlar

- Yalnız bu makinedeki 56 `.bin` kayıt ölçüldü; konumlu yeni bir tarama kaydı bu tabloyu değiştirebilir (sonda yeniden koşulur).
- Ölçek kayıt künyesindeki birimden; künyesiz eski kayıtta cm varsayıldı (kapı kararı birime duyarlı: mm/cm farkı yayılımı değiştirir, ama CV/ilerleme oranları birimden bağımsızdır).
- Bu bir nesne/derinlik doğrulaması değildir: yalnız "hangi çift konum gibi davranıyor" sorusunu ölçer.
