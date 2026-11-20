# Cihaz adım testi — 2026-10-29 (operatör, gerçek cihaz)

Cihaz bağlıyken beş adım koşuldu (duruş · 90° çevirme · mıknatıs · 1 m kaydırma ·
ısıtma). Panelin ürettiği hüküm **olduğu gibi** aşağıda; yorumu ayrı bölümde.

## Panelin ölçtüğü (özet satır)

`# 12 sütun · manyetik 6 · harekete duyarlı 3 · sabit 1 · tanımsız 2`

| # | hüküm | ölçülen |
|---|-------|---------|
| 1 | manyetik | mıknatısta 5 sıçrama · tepe z 27 (taban MAD 3) · uyaran bitince döndü (%7) |
| 2 | manyetik | 4 sıçrama · z 29 (MAD 5) · döndü (%8) |
| 3 | manyetik | 5 sıçrama · z 22 (MAD 7) · döndü (%14) |
| 4 | manyetik | 3 sıçrama · z 12 (MAD 13) · döndü (%1) |
| 5 | manyetik | 2 sıçrama · z 15 (MAD 17) · döndü (%1) |
| 6 | manyetik | 2 sıçrama · z 13 (MAD 11) · döndü (%4) |
| 7 | harekete duyarlı | kaydırmada z 16, kalıcı değil (tepenin %87'si) |
| 8 | tanımsız | mıknatıs z 18 ama sıçrama 1 (en az 2 gerekir) · kaydırma z 5 · ısıtma ölçülmedi |
| 9 | tanımsız | mıknatıs z 7 · kaydırma z 5 · sıçrama 1 |
| 10 | harekete duyarlı | kaydırmada z 8, kalıcı değil (%46) |
| 11 | sabit | duruşta hep 0 · hiçbir adımda değişmedi |
| 12 | harekete duyarlı | kaydırmada z 6, kalıcı değil (%67) |

Panelin kendi uyarıları (değiştirilmedi):

- `ölçülemeyen adım: Isıt (0/20 satır) — bu adımın kanıtı kullanılmadı`
- `mıknatısa 10 bitişik sütun tepki verdi — tek üçlü beklenirdi, eşleme kontrol edilmeli`

## Ne KANITLANDI

1. **`#12` renk skalasını süren "Data" değildir.** Mıknatısa tepkisi yok; kaydırmada
   kısa süreli bir sıçrama var, kalıcı değil (%67 → tepe geri düşüyor). Yani
   "haritanın asıl değeri #12" iddiası **düştü**.
2. **`#11` taşınmıyor**: duruşta hep 0, hiçbir adımda değişmedi.
3. **Konum çifti `#2/#3` olamaz**: bu testte `#2` ve `#3` "manyetik" sınıfına düştü.
   Bu, `positionSource` kapısının arşivden ölçtüğü sonucu (sabit büyüklüklü dönen
   vektör) bağımsız bir uyaranla doğruluyor — çift konum değil.

## Ne KANITLANMADI (rol yazılmadı)

- **Bx/By/Bz = #1/#2/#3 ataması YAPILMADI.** Mıknatıs adımında **10 bitişik sütun**
  birlikte oynadı; tek üçlü ayrımı bu veriyle kurulamaz (panel de bunu yazdı).
  Bu yüzden `votex-ble-12` eşlemesi (`bx #4 · by #5 · bz #6`) değiştirilmedi —
  kanıtsız rol yazmak, yanlış bileşenden |B| hesaplamak olurdu.
- **Isıtma adımı** 20 satırın 0'ında geldi → kanıt kullanılmadı, sıcaklık sütunu yok.
- **`#8/#9`** eşik üstü kalıcı tepki vermedi → rol verilemez ("tanımsız").
- **Konum sütunu hâlâ BİLİNMİYOR**: 12 sütunun hiçbiri bu testte konum gibi
  davranmadı (kaydırma adımı yalnız `#7/#10/#12`'de kısa sıçrama üretti).

Tekrar koşum önerisi (aynı test, daha ayrıştırıcı): mıknatısı cihaza **tek eksende**
yaklaştırıp uzaklaştırmak (döndürmeden) ve kaydırmayı **iki ayrı yönde** yapmak;
"sıçrama sayısı ≥ 2 + uyaran bitince dönüş" kapısı ancak o zaman tek üçlüyü ayırır.

## Kod tarafında düzeltilen (harita modu)

Bu oturumda bulunan gerçek kusur: canlı ekran "konum reddedilse de çiz" kararını
veriyordu (`positionDrawPolicy`), ama **dönüşüm katmanı kapıyı yeniden uyguluyordu** —
`deviceMeterPoints` nokta istiyor, `legacyRowsToMeterPoints` boş dizi dönüyordu.
Sonuç: 2B harita izi, 2B ısı haritası ve 3B boşluk/anomali katmanı boş kalıyordu.

- `ui/device/btStream.js`: `legacyRowsToMeterPoints` / `legacyRowsToHeatPoints` /
  `createLiveHeatAccumulator` artık `allowUnmeasuredPosition` bayrağını taşıyor.
  Bayrağın adı tek yerde: `LIVE_MAP_MODE`. **Varsayılan KAPALI** — HİBRİT ve DİK
  yolu reddedilen çiftten yapı üretmez (0.4.425 kuralı korunuyor).
- `ui/ui/deviceLink.js`: canlı nokta ve canlı ısı yolu `LIVE_MAP_MODE` ile çalışıyor.
- İddia metinde kapanıyor: künye `konum yok — çift eğim/yönelim (CV … · salınım … m)`
  yazar, 2B cetvel **"ölçek yok"** der (metre iddiası yok).
- Ölçüm: `ui/device/btStream.test.js` (harita modu: varsayılan boş · bayrakla dolu ·
  ısı biriktiricisi bayrağı geçirir), `ui/device/linkWiring.test.js` (bayrak yol
  boyunca taşınıyor, ölçek iddiası kapalı). Tam paket **231 test dosyası geçti**,
  `npm run build` temiz.

## Protokol değişti: eksenli adımlar (8 adım)

Yukarıdaki koşumun sonucu iki şeyi söyledi: `#12` renk skalasını sürmüyor ve
**tek mıknatıs penceresi eksen ayrımı yapamıyor** (10 bitişik sütun birlikte
oynadı). Test bu yüzden yeniden düzenlendi — ölçüm kuralı aynı modülde
(`ui/device/identityProbe.js`), yalnız uyaran bölündü:

| # | Adım | Süre | Operatörün yaptığı |
|---|------|------|--------------------|
| 1 | Duruş | 15 s | cihaz masada, oynamadan |
| 2 | 90° çevir | 12 s | dikey eksende 90°, sonra geri |
| 3 | Mıknatıs X | 12 s | mıknatıs UZUN kenar yönünden, 2 kez |
| 4 | Mıknatıs Y | 12 s | aynı mıknatıs KISA kenar yönünden, 2 kez |
| 5 | Mıknatıs Z | 12 s | aynı mıknatıs ÜSTTEN, 2 kez |
| 6 | Kaydır X | 15 s | cihazı UZUN kenarı yönünde ~1 m, sonra dur |
| 7 | Kaydır Y | 15 s | cihazı KISA kenarı yönünde ~1 m, sonra dur |
| 8 | Isıt | 20 s | dokunmadan ısıt |

Toplam 113 s (önce 74 s).

**Neyi çözer**

- **Manyetik üçlü**: mıknatıs kendi ekseninden yaklaşınca o bileşen baskın olur.
  Üç eksenin en güçlü sütunları **farklı** ve her biri kendi ekseninde öteki
  eksenlerdeki en büyük tepkiden `magnetAxisDominance` kat güçlüyse üçlü
  `Bx/By/Bz` olarak yazılır; aksi hâlde kimlik "manyetik" KALIR, **eksen
  yazılmaz** ve not sebebi söyler ("mıknatıs eksenleri ayrışmadı: …").
- **Konum X/Y**: dik iki kaydırmada bir sütun BİR yönde kalıcı olur, ötekinde
  olmaz → ekseni bu ayrım verir. İki yönde de kalıcıysa (eğik kaydırma) eksen
  ayrılmaz ve bu yazılır.
- **Eşleme adayı** artık eksenli: `Konum X ← #2 · Y ← #3 · Manyetik Bx ← #4 ·
  By ← #5 · Bz ← #6`.

**Sınırlar (dürüstçe)**

- Eksen baskınlık eşiği **1,25×** henüz gerçek cihazda kalibre EDİLMEDİ; ilk
  eksenli koşumun sayılarıyla güncellenecek. "Kalibre edildi" denmez.
- Eksen adları protokol sözleşmesidir (X = uzun kenar, Y = kısa kenar,
  Z = dikey) — ölçüm değil. Cihazı çevirip kaydırırsanız ayrım bozulur; test
  uyaranın talimata göre uygulandığını varsayar.
- Eşleme hâlâ otomatik YAZILMAZ: test aday söyler, uygulama eşlemeyi operatörün
  onayıyla alır.

**Eski kayıtlar**: 5 adımlı eski dosyalar `--magnet` / `--shift` ile okunur;
eksen ayrımı yapılmaz ve not bunu yazar. Dosya adı eşleşmesinde eksen zorunlu
(`mıknatıs-x.dat`, `kaydir-y.dat`): düz `mıknatıs.dat` üç eksene birden
eşleşmez.

Ölçüm: `ui/device/identityProbe.test.js` (37 — eksen çözümü, baskınlık, dik
kaydırma, ayrışmayan eksen, eski pencere), `ui/live/__tests__/identityRun.test.js`
(14 — 8 adım/113 s), `ui/live/__tests__/liveIdentityWiring.test.js` (11 — gerçek
panel: "Konum X ← #2 · Y ← #3 · Bx ← #4 · By ← #5 · Bz ← #6"), 
`scripts/deviceIdentityTest.test.js` (11 — CLI, `--dir`, kontrol kipi),
`scripts/columnClaim.test.js` (9); tam paket **231 test dosyası**, build temiz.

## Operatör gözlemi — 2026-10-30 (ölçüm DEĞİL, kod eşlemesi yapılmadı)

- Operatör canlı monitörde gördü: mıknatıs **üstten (Z) yaklaşınca `#10` büyüyor,
  uzaklaşınca küçülüyor**. Bu, `#10`'un Z'ye duyarlı olduğu yönünde göz kanıtıdır.
- Otomatik kapı aynı koşularda `#10`'u manyetik yazmadı: son koşuda `z 532 +
  2 sıçrama` vardı ama tepki tabana dönmediği için (kalan/tepe ≥ 0,35) kapıdan
  düştü; önceki koşuda `z 813 + 5 sıçrama` ile döndü (kalan %13) ama X penceresi
  boş kaldığı için (`X 0,00×`) eksen oranı kurulamadı (`Z 0,65× < eşik 1,49×`).
- Hüküm: `#10` için anlam **kanıtlanmamış** (Z şüphesi yalnız göz gözlemi); `bz ← #10` eşlemesi **YAZILMADI**.
  Gerekçe: `fieldRoles` kuralı beşi birlikte ister (`bx/by/bz + konum X/Y`); tek
  sütunla yarım eşleme uygulanmaz, `bx/by` uydurulamaz.
- Kapatacak deney: `Duruş + Mıknatıs X + Mıknatıs Z` koşusunda `#10` Z'de büyük +
  dönen, X'te küçük/sessiz kalırsa ve oran eşiği geçerse `bz ← #10` yazılır.
