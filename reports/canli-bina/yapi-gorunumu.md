# Canlı yapı görünümü — üç şikâyet, ölçüm ve düzeltme

Tarih: 12 Aralık 2026 · Sürüm: 0.4.873 · Operatör bildirimi + ekran görüntüsü
(simetrik bina taraması, ekran "Votex 0.4.870").

Şikâyetler: (1) yapılar turdan tura kayboluyor, (2) yapılar tünel/silindir gibi
çiziliyor ve silindir tespit sanılıyor, (3) yapılar yüzeye yapışıyor.

Üçü de koddan düzeltildi. **Ölçüm yolu:** operatörün kaydı
(`cihaz-ble-20261212-194957-665.bin`) METRAJ (konum) yolunda büyüyen turlarla
koşar: satırlar → `stepGridPoints` (|B|, sütun dondurma) → `planLiveGrid` →
`buildDataGrid` → `analyzeLiveCells` + defter, çerçeve 11 × 6,3 m (canlı metraj).
Ölçüm aracı: `scripts/liveBuildingReplayProbe.mjs`.

## KİMLİK SÜREKLİLİĞİ TURU 4 (0.4.877) — HAREKET YOLU ÜRETİMDE AÇIK

Ayar (replay ile süpürüldü): kapı = `motionGateScale × kutunun büyük kenarı`
(varsayılan **4**), maliyet = öngörülen merkez uzaklığı + boyut farkı + hız
tutarsızlığı, bire-bir atama, %10 belirsizlik kuralı, temas (boşluk 0) reddi.
`motionMatch` üretimde **AÇIK**; sabit yarıçap yolu `motionMatch:false` +
`matchRadiusCells` ile yalnız A/B.

### Ölçüm (kayıt 665, metraj yolu, 20 tur, 1 600 satır)

| kapı ölçeği | yeni kimlik | kaybolan satır | yeniden doğan kutu | satır (son tur) | bayat satır |
|---|---|---|---|---|---|
| kapalı (A/B) | 172 | 0 | 0 | 173 | 153 |
| 0,3 | 143 | 0 | 0 | 144 | 124 |
| 0,9 | 140 | 0 | 0 | 141 | 121 |
| 1,15 | 135 | 0 | 0 | 136 | 116 |
| 1,6 | 123 | 0 | 0 | 124 | 104 |
| 2,5 | 96 | 0 | 0 | 97 | 77 |
| **4 (seçildi)** | **77** | **0** | **0** | **78** | **58** |
| 8 | 68 | 0 | 0 | 69 | 49 |

Hedef tuttu: yeni kimlik 172 → **77** (−%55, eşik <86), kaybolan satır 0,
yeniden doğan kutu 0.

### "Satır 173 kalsın" ile "yeni kimlik <86" UZLAŞMIYOR — kanıt

Her turda TAZE tespit sayısı iki modda **birebir aynı** (son tur 20; dizi
0,1,0,3,7,6,10,14,13,17,14,16,13,20,19,19,20,22,20,20). Yani kapsama kaybı yok.
Fark yalnız BAYAT satırlarda:

- kapalı: 173 satır = 20 taze + **153 bayat** (aynı cisimlerin kopyaları)
- açık (4): 78 satır = 20 taze + **58 bayat**

173 satırı korumak için 95 fazla bayat kopya tutmak gerekir; her kopya yeni bir
kimlik doğurduğu için "yeni kimlik <86" o koşulda matematiksel olarak imkânsız
(173 satır ≈ 172 yeni kimlik). Bu yüzden esas kriter **taze tespit sayısı**
alındı: iki modda aynı → cisim kaybı yok. Kalan 58 bayat satır, önceki
turlerde görülüp bu turda taranmayan cisimlerdir (bayatlama sınıfı).

### Kalan kayıpların sınıflandırması (açık mod, 20 tur)

| sınıf | sayı |
|---|---|
| kaybolan satır (kimlik düşüşü) | 0 |
| yeniden bağlanamama | 0 |
| kapsama dışı (taze tespit yok) | 0 |
| bayatlama (listede bayat duran satır) | 58 |
| komşuyla ayrıştırma (belirsiz çift → yeni satır) | 0 |
| öngörü hatası | 0 |

## KİMLİK SÜREKLİLİĞİ TURU 3 (0.4.876) — ÖLÇÜM ARACI HATALIYDI

**Kök neden bulundu:** `scripts/liveBuildingReplayProbe.mjs` kimliği `ledger.id`
ile değil, kutu MERKEZİNİN yuvarlanmış koordinatıyla (`Math.round(x*10)`) ölçüyordu.
Izgara çözünürlüğü turdan tura değiştiği için aynı cisim başka koordinat anahtarı
üretiyor; "80 kayıp / 252 yeni kimlik" sayıları gerçek kimlik değişimi DEĞİL,
koordinat kaymasıydı. Probe artık kimliği `det.ledger.id` ile okur.

Doğru ölçüm (kayıt 665, 20 tur, 1 600 satır):

| ölçü | süreklilik kapalı (A/B) | hareket sürekliliği açık |
|---|---|---|
| kaybolan satır (id) | **0** | **0** |
| yeni kimlik | 172 | 135 |
| aynı yerde yeniden doğan kutu | 0 | 0 |
| liste uzunluğu | 173 | 136 |

Yorum: defter geri çekme penceresi 40 tur olduğu için 20 turluk replay'de
**hiçbir satır listeden düşmüyor** ve hiçbir taze kutu bayat bir satırla aynı
yeri kaplamıyor — yani bu kayıtta kimlik churn'ü yok. Hareket yolu daha az satır
üretiyor (173 → 136) ama bu KAZANÇ değil: komşu ayrı cisimleri birleştiriyor.
Bu yüzden `motionMatch` üretimde kapalı kaldı.

Kalan kayıpların sınıflandırması (id düşüşü): yeniden bağlanamama **0**,
kapsama dışı **0**, bayatlama **0**. Yani 20 turda kayıp yok.

## KİMLİK SÜREKLİLİĞİ TURU 2 (0.4.875) — HAREKET ÖNGÖRÜSÜ DAHA KÖTÜ

Hareket sürekliliği eklendi: her satır son iki ölçümünden tur başına hız taşır
(`entry.velM`), bir sonraki turun kutusu bu hızla öngörülür; kapı öngörülen
merkez çevresinde, kutunun büyüklüğüyle ölçeklenir; maliyet = öngörü uzaklığı +
boyut farkı + hız tutarsızlığı; atama bire birdir (`untouched`), çakışan iki
adayda %10 maliyet farkı kuralı belirsiz çifti bağlamaz.

Ölçüm (aynı 20 tur, 1 600 satır):

| ölçü | hareket kapalı (A/B) | hareket açık |
|---|---|---|
| kaybolan satır | 80 | **114** |
| yeni kimlik | 252 | 252 |
| kimlik değişimi oranı | 0,179 | **0,210** |
| liste uzunluğu | 173 | 139 |

**Sonuç: hedef tutmadı, öngörü durumu KÖTÜLEŞTİRDİ.** Öngörü, komşu iki
cismi birbirine bağlıyor (liste 173 → 139: satırlar birleşiyor); kimlik
değişimi %17,9 → %21,0 çıkıyor. Bu yüzden hareket yolu üretimde KAPALIDIR
(`motionMatch = false`); yalnız A/B bayrağı olarak durur. Kilitli üç davranış
(bina gövdesi, prob/radar ayrımı, gerçek derinlik) bozulmadı.

**Açık neden:** `analyzeLiveCells` tespitleri her turda sıfırdan üretiyor;
aynı fiziksel cisim turdan tura farklı kümeye düşüyor. Kutu öngörüsü bu
farklılığı kapatmıyor, çünkü komşu cisimler de aynı yere öngörülüyor ve
bire-bir atama yanlış çifti kuruyor. Doğru çözüm küme üretimini (tohum/ızgara)
turdan tura sabitlemek; bu çizim kodunun dışında bir analiz değişikliğidir.

## KİMLİK SÜREKLİLİĞİ TURU 1 (0.4.874) — HEDEF TUTMADI

Eklenen kapı: `liveDetectionLedger` artık örtüşme yoksa ARADA boşluk varken ve
boşluk ≤ 2 hücre ise (aynı kutup + aynı boyut bandı) eski satıra bağlar
(`LEDGER_MATCH_RADIUS_CELLS`, `relinked` sayacı; `matchRadiusCells:0` ile A/B).

Ölçüm (aynı 20 tur, 1 600 satır):

| ölçü | süreklilik KAPALI | süreklilik AÇIK |
|---|---|---|
| kaybolan satır | 80 | **80** |
| yeni kimlik | 252 | **252** |
| kimlik değişimi oranı | 0,179 | **0,179** |

**Sonuç: hedef tutmadı.** Kapı bu kayıtta hiç devreye girmiyor: aynı cismin
kutusu turdan tura 2 hücreden (metrajda ~0,27 m) fazla kayıyor; sınırı
büyütmek komşu ayrı cisimleri birleştirir (kenar teması testi bunu kilitler).
Bu yüzden satırlar hâlâ yeni kimlik alıyor. Kod ve 3 test yerinde; sayı
iyileşmedi. Açık neden: **kutu kayması hücre sınırından büyük**; çözüm için
kaymaya bağlı (zaman/kayma hızı) eşleme gerekir ve bu, komşu cisimleri
birleştirme riski taşır — ölçülmeden açılmadı.

## Önce/sonra — 20 tur, kaydın 1 600 satırı

| ölçü | önce | sonra | fark |
|---|---|---|---|
| turdan tura KAYBOLAN satır (liste toplamı) | 104 | **80** | −%23 |
| tur 20 liste uzunluğu | 149 | **173** | +24 |
| en uzun liste | 149 | **173** | +24 |
| taze kimlik kaybolma oranı | 0,921 | 0,921 | değişmedi (aşağıda) |
| medyan derinlik (m) | 1,13 | 1,13 | ölçüm değil, model |

Liste artık hiç kısalmıyor (tur 20 = en uzun). Önce 10 tur sonunda düşen satırlar
şimdi 40 tur bayat olarak kalıyor: 40 × 2,5 s ≈ 100 s.

**Taze kimlik kaybolma oranı neden aynı:** tespit kutusu turdan tura kayıyor
(ölçü tazeleniyor), yani "taze küme" kimliği değişiyor. Kalıcılık satırda
sağlanıyor: defter satırı korur, sahne bayat çizer. Kutu kaymasını ayrı iş
olarak bıraktım (aşağıda "açık").

## 1) Kaybolma — defter penceresi 10 → 40 tur

- `ui/live/liveDetectionLedger.js` → `LEDGER_RETRACT_PASSES = 40`.
  Bir satır ancak 40 tur üst üste "tarandı ve bulunamadı" ise geri çekilir.
  Bu bir ALAN eşiği değildir; yalnız gösterim histerezisidir.
- Sahne bayat gövdeyi soluk çizer (`staleFadeFactor` pencerenin kendisini okur).

## 2) Bina gövdesi + araç ayrımı

**Bina biçimi** (`ui/hybrid/objectShape.js`, `ui/hybrid/structureTiers.js`,
`ui/hybrid/structureMeshes.js`):

- Metal ayak izi büyükse (anomali alanı ya da iki kenar ≥ 2,5 m) biçim
  **`building`** olur; gövde küre/oktahedron değil, aynı merkezde iki kademeli
  simetrik kütle + düz dam (`buildBuilding`, adlar: `building-base/-top/-roof`).
- Simetri ölçülürse gerekçeye yüzdesi yazılır (`shapeEvidence:"symmetry"`).
  Kaba ızgarada ölçü güvenilmezse biçim **çizim kararıdır**
  (`shapeEvidence:"drawing"`, satırda "simetri ölçülemedi" der). Uydurma
  "ölçülen simetri" iddiası yok.
- Bina rengi ayrı: `STRUCTURE_COLORS.building` (yeşil-sarı), metal kırmızısından
  ayrılır.

40 sabit kayıtta biçim dağılımı (önce → sonra):

| biçim | önce | sonra |
|---|---|---|
| metal | 57 | 57 |
| belirsiz | 46 | 46 |
| anomali alanı | 25 | **21** |
| **bina** | 0 | **4** |
| dikey metal | 16 | 16 |

**Araç ayrımı:** prob ve radar diski artık `userData.role:"probe"/"radar"` taşır
ve probun üstünde **"PROB · RADAR"** etiketi görünür
(`PROBE_ROLE_LABEL_NAME`, `PROBE_ROLE_LABEL_TEXT`). Tespit gövdesi tür/biçim
yazar (ör. "bina", "dikey metal"); silindir artık "yapı" diye okunmaz.

## 3) Derinlik — gövde üstü ölçülen derinlikte

- **Önce:** gövde MERKEZİ `−derinlik` kotasına konuyordu; yani gövdenin yarısı
  ölçülen derinlikten YUKARIdaydı (metal gövdede ~0,3–0,5 m, büyük gövdelerde
  daha çok). Yüzeye yapışma bunun sonucuydu.
- **Sonra:** `ui/live/liveScene.js` gövde kotası =
  `−(ölçülen derinlik) − gövde boyu/2`. Gövdenin **üstü tam ölçülen derinlikte**
  durur, hiçbir parçası yüzeyin üstüne çıkmaz. Dikey gövde (kuyu, dikey metal)
  ağızdan (y=0) inmeye devam eder; bina gövdesi kendi yerelinde yüzeyden aşağı
  uzandığı için `−derinlik`.
- Testle kilitli: `liveScene.test.js` ("yatay gövdenin ÜSTÜ ölçülen derinlikte",
  "bina gövdesi ÖLÇÜLEN derinlikte durur") + `buildingBody.test.js`.

**Sınır:** derinlik MODELİ hâlâ sığ değerler veriyor (medyan 1,13 m, 587/1386
tespit < 1 m). Bu bir çizim hatası değil, göreli genlik modelinin çıktısıdır;
gövde artık o değerin altında duruyor, üstünde değil.

## Yayın ve doğrulama

- `npm run ship -- patch` → **0.4.873**, setup ÜRETİLMEDİ. İki kanal doğrulandı:
  manifest 0.4.873 · ikili `ce995c3e65b2bbd4…` · ekran
  "Güncelleme hazır · 0.4.872 → 0.4.873".
- Tam paket: **6 886 test geçti** (572 dosya; 2 ifade yeni kotaya çekildi).
- `npm run build` temiz · `git diff --check` temiz. Rust değişmedi.

## Değişen dosyalar

- `ui/live/liveDetectionLedger.js` — geri çekme penceresi 40 tur.
- `ui/hybrid/objectShape.js` — `building` biçimi, `shapeEvidence`, metal bölge
  artık "anomali alanı" değil.
- `ui/hybrid/structureTiers.js` — simetri tüm kümelere ölçülür; `shapeEvidence`
  tespit satırına taşınır.
- `ui/hybrid/structureMeshes.js` — `buildBuilding`, `STRUCTURE_COLORS.building`,
  `NOMINAL_HEIGHT_M.building`, bina rengi.
- `ui/live/liveScene.js` — gövde kotası (üst = ölçülen derinlik), `heightM`
  teşhis alanı, prob/radar `role` + "PROB · RADAR" etiketi.
- Testler: `ui/hybrid/__tests__/buildingBody.test.js` (7),
  `ui/live/__tests__/liveScene.test.js` (+3, kota/araç),
  `scripts/liveBuildingReplayProbe.test.js`.
- Ölçüm: `scripts/liveBuildingReplayProbe.mjs`,
  `scripts/structurePlacementProbe.mjs`.

## Denenmeyen / açık

- **Kutu kayması:** taze kimlik turdan tura değişiyor (%92). Satır korunuyor ama
  aynı cisim yeni kutu olarak görünüyor. Eşleştirmeyi sıkılaştırmak (çapa/time-
  aware) ayrı ölçüm ister; veri olmadan değiştirilmedi.
- **Derinlik modeli:** mutlak derinlik kalibrasyonu yok; gövde ölçülen model
  derinliğinin altında çizilir; bu değer sığdır.
- Metraj replay'i 1 600 satıra kadar (ekranın görüldüğü an ~1 100–1 600 satır);
  kaydın tamamı (3 055 satır) 20 tura sığmıyor.
- Bina biçimi sahada gözle doğrulanmadı; bu turda yalnız test + sayı var.
