# Cihaz programının 2B ekranı ile bizim 2B haritamız — neden aynı görünmüyor

Tarih: 2026-10-28 · Votex 0.4.421 hattı · Proton ELIC RB-I M-2 IF

Operatör sorusu: *"Cihazın kendi programında çizdiği ekran bu; 2B'de neden biz böyle
çizemiyoruz?"* Bu rapor iki ekranı (cihazınki ↔ bizimki) aynı veri üzerinde ölçer ve
farkın **çizim tercihi değil, veri** olduğunu sayılarla gösterir.

Ölçümde kullanılan dosyalar:

| Dosya | Ne | Kaynak |
|---|---|---|
| `D:/cekim/ev.csv` | cihazın kendi dışa aktarımı, 16 386 satır | 2026-10-03 20:28 |
| `D:/cekim/ev içi/ev içi.dat` | cihazın dışa aktarımı | 2026-10-03 21:48 |
| `D:/cekim/oda2.jpg`, `oda.jpg`, `kuyu1dik.jpg`, `ev.jpg`, `ev içi/ev içi.jpg` | cihaz programının ekran görüntüleri | operatör |
| `OneDrive/Masaüstü/emre mez xxxxx/em3dik.dat` | cihazın dışa aktarımı | operatör |
| `%APPDATA%/Votex/recordings/cihaz-ble-*.bin` | bizim BLE ham akışımız | uygulama |

---

## 1. Cihazın ekranı ne çiziyor

Ekran görüntülerinden okunan dört öğe (üçü `oda2.jpg`/`oda.jpg`/`kuyu1dik.jpg`, biri
`ev içi.jpg`):

1. **Konumsal bir ısı haritası.** Sınırları düzensiz, hücre çizgisi yok, renkler
   sürekli geçiyor — yani örnekler bir ızgaraya **yerleştirilmiş ve aradeğerlenmiş**.
2. **Üstte pusula cetveli** (N / NW / SE etiketleri + derece çentikleri, 39/188/189/192/204).
   Yatay eksen coğrafi yön; ekranın x'i doğuya değil **kuzeye göre** ölçeklenmiş.
3. **Solda değer lejantı** (dikey renk şeridi + sayı kolonu): `180 … −1820`
   (`oda2.jpg`), `1720 … −7290` (`ev.jpg`), `950 … 0` (`ev içi.jpg`).
   Mavi **negatif**, kırmızı **pozitif/tepe** — işaretli değer.
4. **İmleç künyesi**: `Depth 0 m 15 cm`; `ev içi.jpg`'de ayrıca
   `Latitude 40.2164272 / Longitude 29.0543916 / Calculated Distance 1 m 61 cm /
   Measured Distance 1 m 40 cm / Depth 3 m 58 cm`.

Şu son madde tek başına kritik: program **enlem/boylam** ve **ölçülen mesafe** yazıyor.
Yani haritanın çizilebilmesini sağlayan **konum bilgisi cihazın kendi içinde** (GPS +
mesafe sensörü + kendi seyrüseferi) üretiliyor.

## 2. Lejant, bizim zaten okuduğumuz değerin ta kendisi

Lejant aralığı ile dışa aktarılan dosyanın ölçülen aralığı **birebir**:

| Dosya | Cihaz lejantı | Dosyadaki `Data` |
|---|---|---|
| `ev.csv` ↔ `ev.jpg` | `1720 … −7290` (20 çentik × 450) | `+1713.7 … −7285.9` (genişlik 9 000) |
| `ev içi.dat` ↔ `ev içi.jpg` | `950 … 0` | `+843.8 … +149.4` (genişlik 694) |
| `em3dik.dat` ↔ `oda2.jpg` | `180 … −1820` | `+3278.6 … −2616.5` (genişlik 5 895) |

İlk satır tam oturuyor (9 000 / 20 = 450; üst çentik 1 713.7 → 1 720'ye yuvarlanmış, alt
çentik −7 285.9 → −7 290). Yani **ekrandaki renk, dışa aktardığımız `Data` sütununun
aynısı**; ayrı/ölçülmemiş bir kanal değil. Diğer iki satır aynı oturmuyor (canlı ekran
ihracattan önce/sonra farklı bir anı gösteriyor olabilir) — bu bir açık nokta, aşağıda.

## 3. Dışa aktarımda KONUM YOK — küre yön verisi var

Üç dosyanın tamamı: 16 386 satır, ve **her satırda `|XYZ| = 300.000`** (min = max = 300.0).
Yani X/Y/Z bir yer değil, **yön** (küre üzerinde eşit dağılmış 16 386 doğrultu —
`az ∈ [−180°, 180°]`, `el ∈ [−90°, 90°]`), `Data` o doğrultuda ölçülen değer.

Bu yüzden cihazın **kendi dışa aktarımı bile** ekrandaki konumu taşımıyor: ekranı çizen
program konumu kendi oturumundan biliyor, dosyaya yazmıyor.

Aynı dosyayı iki farklı okuma ile çizdim (720×360, °başına):

- **Bizim bugünkü yolu** (X/Y'yi düzlem sanıp yerleştirmek): yarıçapı 300 olan bir
  **disk** — operatörün daha önce "neden yay çiziyor" dediği desenin kaynağı.
- **Yön okuması** (azimut × yükseklik): aşağıdaki gibi Fibonacci-küre noktaları ve
  yumuşak bir alan gradyeni. Oda biçiminde bir şey **çıkmıyor**, çünkü veri oda değil
  doğrultu.

![em3dik.dat — azimut × yükseklik](../2b-harita/azel-em3dik.png)

Sonuç: elimizdeki dosya bir **yön taraması**; cihazın ekranı bir **konum haritası**.
İkisi aynı ölçümün iki farklı gösterimi olamaz, çünkü konum ikisinde de yok.

## 4. Bizim BLE akışında konum/âhenk kanalı yok (ölçüldü)

`cihaz-ble-*.bin` (üç oturum, 1 990–5 289 satır) sütun ölçümleri:

| Sütun | Ölçülen | Yorum |
|---|---|---|
| #1–#3 | `|#1#2#3| = 1 038 ± %5.4`, tek kayıtta −206…456 / −368…1 117 | yerçekimi üçlüsü (1G) — eğim |
| #4–#6 | işaretli, simetrik, sıfır ort. (`−1 833 … +1 207`) | manyetik alan (anomali) |
| #10 | yavaş yürüyen sayaç (−33 086 … 4 577, adımların %47–60'ı artan) | zaman/ölçüm sayacı |
| #12 | 1 … 6 091, adımların %37–40'ı artan | paket/sıra |
| — | **jiroskop yok, dönüş hızı yok, mesafe yok, konum yok** | — |

Yani canlı akıştan konum üretilemez: açısal hız kanalı olmadığı için ölü hesap (dead
reckoning) da yapılamaz. Bu yüzden 2B harita geçen sürümde **konum kapısına** bağlandı:
konum çifti eğim çıktığında harita çizilmiyor, sebep yazılıyor (bkz.
`reports/konum-kaynagi/latest.md`). Uydurma konumla "cihaz gibi" bir resim çizmek
mümkün ama o resim ölçüm değil.

## 5. Sunum farkları — bunlar konumdan bağımsız, düzeltilebilir

Aynı değer alanı üzerinde bile iki ekran farklı görünür, çünkü:

| Konu | Cihaz | Biz |
|---|---|---|
| Renk ölçeği | verinin **kendi min..max**'ı (asimetrik) | **simetrik ±p90(|v|)** (`robustDisplayRange`) |
| Ölçek farkı (ölçüldü) | `ev.csv`: −7 286…+1 714 | ±356 → cihaz ölçeğinin **%1 264'ü** dışarıda (doygun) |
| | `ev içi.dat`: +149…+844 | ±551 → cihaz ölçeğinin **%63'ü** içeride (solgun) |
| | `em3dik.dat`: −2 616…+3 279 | ±712 → **%414** dışarıda (doygun) |
| Hücre | aradeğerlenmiş sürekli alan | `gridRes×gridRes` ayrık hücre, `fillRect(step+1)` — **aradeğer yok** |
| Boşluk | yok (alan sürekli) | `#0a0e14` delik (veri olmayan hücre boyanmaz) |
| Lejant / pusula / derinlik | var | **yok** (2B harita yalnız ızgara + eksen çiziyor) |

Yani "biz böyle çizemiyoruz"un üç ayrı sebebi var: (a) konum yok, (b) renk ölçeği
simetrik ve dar, (c) aradeğerleme/lejant yok.

## 6. Ne yapılabilir

1. **Operatörün tarama deseninden konum (uydurma yok).** Saha, satır × sütun ve
   serpantin sırası operatör tarafından bildirilir; her örnek **indeksinden** hücreye
   yerleşir (LEGACY DİK'te bugün kullanılan kural: `legacyGridTemplate`,
   `deriveScanMatrix`). Konum ölçülmüş olmaz ama **iddia edilen desenden** gelir ve
   ekranda "desen: elle bildirildi" diye yazılır. Böylece 2B harita gerçekten
   konumsal olur ve cihazın görüntüsüne benzer.
2. **Cihazdan konum almak.** Cihaz programı enlem/boylam ve ölçülen mesafeyi biliyor;
   ihracat bunları yazmıyor. Üreticiden konum içeren bir ihracat/protokol istenmesi
   gerekir — kod tarafında yapılacak bir şey yok.
3. **Sunum eşitliği (bugün yapılabilir, konumdan bağımsız).** İşaretli değer,
   verinin kendi min..max ölçeği, hücreler arası aradeğerleme (IDW), renk lejantı,
   dereceli kuzey cetveli ve imleç künyesi. Bu dörtlü, elimizdeki yön taramasını da
   cihazınkine benzer okunur hâle getirir (ama "oda haritası" demek için konum şart).

## Sınırlar

- Ekranların hangi oturuma ait olduğu dosya adlarından çıkarıldı; `ev içi.jpg`'nin
  lejantı (`950…0`) kendi `.dat`ının aralığıyla (`149…844`) tam örtüşmüyor — canlı
  ekran ile ihracat arasında bir an/kanal farkı var, bu ölçülmedi.
- Cihaz programının konumu **nasıl** ürettiği (GPS mi, mesafe + atalet mi) ekran
  künyesinden okunamaz; yalnız "kendi içinde üretiyor" kanıtı var (Lat/Lon + Measured
  Distance satırları).
- `oda2.jpg`'nin lejantı (`180…−1820`) `em3dik.dat`'ın aralığıyla (`−2616…+3279`)
  örtüşmüyor; o ekran başka bir ana/kanala ait olabilir.
