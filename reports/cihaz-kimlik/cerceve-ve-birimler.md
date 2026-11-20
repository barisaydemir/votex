# Proton ELIC RB-I M-2 IF — çerçeve alanları ve birimler

Tarih: 2026-10-29 · Cihaz: RB-I M-2 IF · seri 0706221 · V0.1

> **Kılavuz durumu:** operatörde User CD / basılı kılavuz **yok**; internette de
> protokol/çerçeve dokümanı yok (bkz. [proton-elic-uretici-dokumani.md](proton-elic-uretici-dokumani.md)).
> Bu yüzden aşağıdaki alan/ birim tablosu **kılavuzdan değil, cihazın kendi
> kayıtlarından** çıkarıldı. Kılavuz sonradan gelirse: aynı tabloya "kılavuz"
> kolonu eklenir ve yalnız DEĞİŞEN satırlar işaretlenir.

## 1. Ölçülen çerçeve

- **12 alan**, virgülle ayrılmış ASCII, satır başına bir çerçeve (10 kayıt · 19 227 satır).
- Çerçeve hızı **6,5–17,9 satır/s** (kayıttan kayıda değişiyor; ölçüldü, sabit değil).
  Üreticinin "ekran yenileme 0.2 sn"si **PC yazılımının** yenilemesidir, BLE çerçeve
  hızı değil — ikisini eşitleme.
- Tam envanter ve imza testleri: [reports/cihaz-alanlari/latest.md](../cihaz-alanlari/latest.md)
  (`npm run device:audit` üretir).

## 2. Alan tablosu (ölçülen rol + kanıt)

| alan | ölçülen | kanıt | birim |
|---|---|---|---|
| #1 | tanımsız | tamsayı, ±yüzler; +1 adım payı %1–9; mod 256/65536 sarma yok | — |
| #2 | **konum X** | hücre içi yayılım **1,27** (5 cm hücre), açıklık 51…1319 | **cm ile tutarlı** |
| #3 | **konum Y** | aynı (1,27), açıklık −688…1247 | cm ile tutarlı |
| #4 | **anomali bileşeni** | sıfır merkezli, \|B\| max 2081 ≫ ortanca 282 | nT **kanıtsız** |
| #5 | anomali bileşeni | aynı aile | nT kanıtsız |
| #6 | anomali bileşeni | aynı aile | nT kanıtsız |
| #7 | **3 eksenli vektör** | \|v\| p50 ≈ 225, CV **%0,5–8** (kayıttan kayıda neredeyse sabit) | aday: 0,1 µT · mg · ham LSB |
| #8 | 3 eksenli vektör | aynı üçlü | aynı |
| #9 | 3 eksenli vektör | aynı üçlü | aynı |
| #10 | Mıknatısa tepki veriyor (operatör gözlemi, kayıtla doğrulanmadı) | −33 086…11 864 sıçrama; \|B\| ve hızla \|r\|<0,15 | — |
| #11 | **kullanılmıyor** | tüm kayıtlarda tam 0 | — |
| #12 | konum benzeri, kimliksiz | X/Y ile R² 0,38–0,93 ama yol ile \|r\|<0,4 | — |

## 3. Birim: ne KANITLI, ne DEĞİL

**Kanıtlı**
- **#2/#3 = cm**: aynı 5 cm hücrede tekrar yayılımı 1,27 → ölçek cm ile tutarlı.
- **#4–#6 mutlak alan DEĞİL**: sıfır merkezli ve \|B\| ortancası 282 (kayıtlar arası
  16…416), max 2081. Mutlak alan olsaydı Dünya'nın ~50 000 nT'lik alanı **sabit
  ofset** olarak görünürdü; görünmüyor. Bunlar anomali/faz kanalı.
- **#7–#9 = 3 eksenli vektör**: büyüklük kayıttan kayıda neredeyse sabit (CV %0,5–8),
  bileşenler dönüyor → yön/oryantasyon vektörü (pusula veya ivmeölçer adayı).

**Kanıtsız (ve kodun "nT" yazdığı yer)**
- **#4–#6'nın nT'ye ölçeği yok.** Kayıtlarda bu alanların nT karşılığını veren bir
  kalibrasyon ya da referans ölçüm yok; üretici listesindeki "±150 Ut" de makine
  çevirisi ve bu aralıkla bağdaşmıyor (değerler ±1600'e çıkıyor).
- **#7–#9'un birimi 3 aday arasında ayrılmıyor:** `225 × 0,1 µT = 22,5 µT` yerel
  yatay alan mertebesiyle **tutarlı** (kanıt değil, tutarlılık); `225 mg` ivmeölçer
  için düşük; ham LSB de olabilir. Ayırmak için bilinen bir referans (ör. telefon
  manyetometresi 48 µT / 360° döndürme) gerekir.

## 4. Kod ↔ kanıt çelişkileri

| kod iddiası | yer | kanıt | hüküm |
|---|---|---|---|
| `#4/#5/#6 = bx/by/bz` (tek noktanın 3 ekseni), `\|B\| = hypot(...)` | [deviceProfile.js:58](../../ui/device/deviceProfile.js#L58) · [btStream.js:428](../../ui/device/btStream.js#L428) | ölçüm: üç kanal **anomali** ölçüyor, \|B\| 5× değişiyor (mutlak alan olsa sabit kalırdı); üretici M-2 için **"one axis"** diyor, 3 eksen M-4'te | **kanıtsız** — kanal rolleri doğrulanmadı |
| "Proton ELIC ±500 nT" varsayılanı | [gridRender.js:34](../../ui/hybrid/gridRender.js#L34) · [signedScale.js:42](../../ui/hybrid/signedScale.js#L42) | hiçbir kayıt/ doküman ±500 nT ölçeği vermiyor | **uydurma aralık değil ama etiketi yanlış**: "±500 birim" olmalı |
| canlı seri birimi varsayılan `nT` | [liveSeries.js:40](../../ui/live/liveSeries.js#L40) | ölçek yok | ekranda **nT yazmak yanıltıcı**; "birim" demek dürüst |
| konum birimi `cm` | [deviceProfile.js:59](../../ui/device/deviceProfile.js#L59) | hücre içi yayılım 1,27 | **tutarlı** |
| eşleme için `bx/by/bz` **zorunlu** | [fieldRoles.js:37](../../ui/device/fieldRoles.js#L37) | M-2 tek eksenli okuma yapıyorsa zorunlu üçlü eşleme cihaza uymaz | **gözden geçirilmeli** (ölçümden sonra) |
| `#7–#9` kullanılmıyor (analizde) | `fieldRoles` rolleri | ölçüm: sabit büyüklüklü 3 eksenli vektör = **yön kaynağı adayı** | fırsat: yön/heading buradan doğrulanabilir |

## 5. Kalan iki ölçüm (kılavuz yerine)

1. `npm run claim:column -- --stance … --magnet … --rotate …` → **hangi kanal**
   mıknatısa sıçrıyor, #12 "renk skalasını süren Data" mı.
2. Bilinen **1 m** düz kaydırma + **360°** döndürme kaydı:
   - 1 m → `#2/#3` ölçeğini cm olarak çarpar (birim kanıtı),
   - 360° → `#7–#9` dönüşü (yön kaynağı) ve varsa ayrı yön alanı.

Bu iki kayıt gelmeden ne birim ne kanal rolü "doğrulandı" sayılmaz; bu belge
ölçüleni yazar, olmayanı **açık** bırakır.

## 6. Uygulama — "nT" etiketi kaldırıldı

Tek kaynak: [ui/device/magUnit.js](../../ui/device/magUnit.js) → `MAG_UNIT_LABEL =
"birim"`, `MAG_UNIT_NOTE = "birim (nT ölçeği kanıtlanmadı)"`. Panel/harita kendi
sözcüğünü yazmaz, buradan okur. Değişen yüzeyler:

- **Canlı:** durum çubuğu (`liveSeries`), kutup künyesi/notu (`livePolar`, `livePlanView`),
  gürültü tabanı (`noiseFloor`), boşluk kanıtı (`liveVoidEvidence`), seviyeleme
  (`levelOffsets`), analiz satırı (`liveAnalysis`), 3B prob/HUD (`viewer/liveProbe`, `viewer/pick`).
- **Harita:** ölçüm çubuğu künyesi (`signedScale`), ipucu etiketleri (`hybridHints`),
  çapraz doğrulama eşiği (`unifiedPanel`), yapı süzgeci (`filterPanel`),
  CSV ısı haritası/lejantı (`csvHeatmap`, `csvOverlay`), kesit profili (`depthProfile`),
  `index.html` (iso kontur, min/max ölçek, manyetik etiket).
- **Kilit:** `ui/device/magUnit.test.js` + `ui/live/__tests__/magUnitLabelWiring.test.js`
  (kullanıcıya giden yedi metnin hiçbirinde `nT` geçmediğini doğrular).

**Açık kalanlar (bilinçli):** `#4/#5/#6 = bx/by/bz` rolü, `fieldRoles`teki zorunlu
üçlü ve `SIGNED_SCALE_FALLBACK_NT`/`DEFAULT_NT_RANGE` **adları** — bunlar ölçüm
(1 m kaydırma, 360° dönüş, mıknatıs) gelmeden değiştirilmedi; adlar tarihsel,
artık künyede görünmüyor.
