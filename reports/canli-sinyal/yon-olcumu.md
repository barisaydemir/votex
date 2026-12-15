# Cihaz yönü ölçümü — rozet · satır · 3B iğne (gerçek Vite sayfası)

Tarih: 2026-12-04 · Sürüm: 0.4.792 · Ölçüm: `npm run test:e2e:live-heading` (gerçek Vite dev sayfası, başsız Chromium)

Bu rapor, "cihaz yönü ve açısı var" itirazına **ölçümle** cevap verir: hangi alan
gerçek yön, hangisi yalnız hedefin kerterizi (radar/prob açısı), hangisi kapıdan
geçmiyor — ve kapı geçtiğinde ekranda ne yazdığı.

---

## 1. Ne değişti (tek bakışta)

| Yer | Değişiklik |
|---|---|
| `ui/live/heading.js` | `tiltCompensatedHeadingModel` — açı/işaret/çerçeve kuralı **tek yerde**; `headingSampleFromRow(row)` (12 kanallı satırdan #1–#3 ivme + #7–#9 pusula) ve `HEADING_SAMPLE_LIMIT = 40` |
| `ui/device/magneticPosition.js` | `tiltCompensatedHeading` artık hesabı **yazmıyor**, `ui/live/heading.js`teki modeli çağırıyor (montaj işareti + yatay pay kapısı onda kalır) |
| `ui/live/livePanel.js` | `pushHeadingSample` (aynı satırın ivme+pusula üçlüleri halkaya girer) → `headingIndicator` kapıları → `panel.deviceHeading`; `draw` → `drawSurface({ facing })`; `probeOrientationNow` artık `#7/#8`in kapısız `atan2`'sini **kullanmıyor** (ölçülen baş, yoksa `null`); köprü satırı sessizleşince yoklamayı sürükleyen tazeleme |
| `ui/live/liveSurface.js` | `drawSurface({ facing })` — ölçülen baş verilirse noktaların kendi örneklerine **düşülmez** (oynatma yolu korunur) |
| `ui/live/probeRadarView.js` | Baş `null` ise tarama çizgisi/dilim **çizilmez** (eskiden 0°'ye düşüyordu) |
| `scripts/liveHeadingProbe.mjs` + `…Page.js` | Yeni ölçüm sondası: köprüye **12 kanallı gerçek satır** basar, sahne iğnesini/rozeti/satırı okur (A/B: 53° ↔ 233°) |

**İşaret kuralı tek yerde:** `ui/live/heading.js` → `tiltCompensatedHeadingModel`.
Kuzey-gövde ilişkisi: doğuya bakan cihazda manyetik kuzey gövde **+Y**'sinde (sol)
— `+Y = u × x` (sağ el). Eski `magneticPosition` kodu `−Y` varsayıp aynı girdiyi
**53° yerine 307°** okuyordu (`reports/canli-sinyal/yon-tersligi.md`'deki "obje ters
tarafta" hatasının kökü). Artık iki modül aynı sayıyı verir; A/B testi
(`ui/live/__tests__/heading.test.js` → "TEK İŞARET") 0/53/90/180/206 için canlı baş
= pusula başı = `tiltCompensatedHeading` eşitliğini kilitler.

---

## 2. Ölçüm — gerçek Vite sayfası (10/10 kontrol geçti)

Sonda akışı: `Node → köprü (/publish: 12 kanallı row) → sayfa relayClient →
applyRelayRow → feedDevicePosition → pushHeadingSample → headingIndicator (kapılar)
→ drawSurface({facing}) → 3B iğne + rozet + yönlendirme satırı`.

```
FAZ 1 (satır: #1–#3 = [0,0,1050], #7–#9 = 53° pusula)
  iğne   : "53° · manyetik kuzey · cihaz çerçevesi"   yön [0.602, 0, 0.799] (= cos53, sin53)
  rozet  : "kilitli · hedef arkada sağda · altında · 6,6 m"
  satır  : "METAL · 6,64 m · 206° · veri çerçevesi · hedef arkanda, arka sağında · …"
FAZ 2 (pusula kanalı 0 — kapı düşer)
  iğne   : ÇİZİLMEDİ (arrowShown=false)
  gerekçe: "cihazda pusula yok — yön harita çerçevesine göre (mutlak kerteriz iddiası yok) (|ort|/SD 2,236 < 3)"
  rozet  : "kilitli · cihaz yönü ölçülmedi — dönüş yazılmadı"
  satır  : "METAL · 6,64 m · 206° · veri çerçevesi · cihaz yönü ölçülmedi — dönüş yazılmadı · …"
FAZ 3 (A/B: baş 233°)
  iğne   : "233° · manyetik kuzey · cihaz çerçevesi"  yön [-0.602, 0, -0.799]
  rozet  : "kilitli · hedef önde solda · altında · 6,6 m"
  satır  : "… · hafif sola dön · …"
```

Okunuşu: hedefin kerterizi **206°** (harita çerçevesi) her fazda aynı — hedef
sabit. Cihaz 53°'deyken hedef **arkada sağda**, 233°'ye dönünce **önde solda**;
dönüş cümlesi de `hedef arkanda, arka sağında` → `hafif sola dön` diye değişiyor.
Yani ekrandaki yön cümlesi **ölçülen başa** bağlı, sabit bir varsayıma değil.

Pusula kanalı kapatılınca (`#7–#9 = 0`) iğne hiç çizilmiyor ve sebep **kapının
kendi ölçüsüyle** yazılıyor (`|ort|/SD 2,236 < 3`); hiçbir yerde açı görünmüyor.

---

## 3. "Cihaz yönü ve açısı var" itirazı — alan alan cevap

| Ekrandaki alan | Nereden gelir | Cihaz yönü müdür? |
|---|---|---|
| 3B **yön iğnesi** (`facing`, etiketi "53° · manyetik kuzey · cihaz çerçevesi") | `livePanel.pushHeadingSample` → `headingIndicator` → `headingEvidence` kapıları (`#1–#3` ivme, `#7–#9` pusula) | **EVET — ölçülen baş.** Kapı geçmezse iğne yok |
| Sağ üst **rozet** ("hedef önde solda") | `targetLockBadge` ← `guidanceModel` ← `relativeBearingDeg(facing, range.bearingDeg)` | **EVET**, ölçülen başın hedefe göre işaretli açısı (yön sözcüğü hedefe ait) |
| **Yönlendirme satırı** ("… 206° … · hafif sola dön") | `206°` = **hedefin kerterizi** (`hybrid/targetRange`, harita çerçevesi); dönüş cümlesi = aynı `facing` | Kısmen: **206° hedefin açısı**, "sola dön" ölçülen baştan |
| **Radar/prob açısı** (`probeOrientationNow().headingDeg`) | Artık sahnenin `facing`i (ölçülen baş); kapı düşerse `null` → tarama çizgisi çizilmez | **EVET/HAYIR:** eskiden `atan2(#8,#7)` **kapısız** bir açıydı ve "ölçülmüş cihaz yönü" gibi görünüyordu; artık kapıdan geçmeyen hiçbir açı buraya yazılmıyor |
| **Pusula başı** (`magneticPosition.tiltCompensatedHeading`) | `ui/live/heading.js` modeli (tek kural) | **EVET** — canlı baş ile aynı işaret/çerçeve (eskiden TERSti: 53° → 307°) |

Dosya/satır: `ui/live/livePanel.js` → `pushHeadingSample`, `freshDeviceHeading`,
`drawSurface({ facing: freshDeviceHeading() })`, `probeOrientationNow`;
`ui/live/heading.js` → `tiltCompensatedHeadingModel`, `headingSampleFromRow`;
`ui/live/liveSurface.js` → `drawSurface({ facing })`;
`ui/live/probeRadarView.js` → `updateRadarSweep` (null → çizim yok).

### Gerçek kayıtlarda neden "cihaz yönü ölçülmedi" yazıyor?

`reports/canli-sinyal/poz-eksen.md`: 46 gerçek kayıtta `#7–#9` kanallarının
DC/SD oranı **0,029–0,14** (kapı ≥ 3). Yani kayıtlı cihazda **pusula kanalı
gürültüden ibaret** — kapı bunu doğru şekilde reddediyor ve gerekçeyi yazıyor.
Ekranda uydurma bir açı görmemenizin sebebi budur; cihazda manyetometre
bağlandığında aynı satır 53° gibi gerçek bir açı yazar (FAZ 1 ölçümü).

---

## 4. Yol boyunca bulunan gerçek kusur (düzeltildi)

Tablet/köprü yolunda **yoklama zinciri bir kez kopunca** panel bayat anlık
görüntüde kalıyordu: köprü 395 ms tazeyken panel "son ölçüm 1 dk önce" diyor,
12 kanal monitörü ve cihaz yönü hiç tazelenmiyordu (ölçüldü: `row` gelmiyor,
`liveChannelMonitorState().frameCount = 0`). `applyRelayRows` artık satır yokken
ve saniyede en çok bir kez `poll()` çağırır; ölçümden sonra band "1 sn önce" ve
satırlar akmaya devam etti (FAZ 1–3 aynı sayfada koştu).

Ayrıca **çizim kapısı** kusuru: canlı yol "aynı nokta sayısı + aynı imza" turunda
yüzeyi yeniden çizmiyordu (`runLiveTurn → unchanged`); yalnız baş değişip
noktalar sabit kalınca iğne bir sonraki içerik değişimini bekliyordu. **0.4.793'te
kapatıldı** — kanıt ve dosya/satır için §7.

---

## 5. Doğrulama

```
npm run test:js            → 483 dosya · 5903 test geçti (71 atlandı) · çıkış 0
npm run build              → ✓ built in 7,22 s
npm run test:e2e:live-heading → SONUÇ: GEÇTİ · 13/13 kontrol (0 istisna, 0 sayfa hatası)
git diff --check           → temiz
```

Yeni/kilitlenen testler:
- `ui/live/__tests__/heading.test.js` (+4): `headingSampleFromRow` (sıra, eksik/bozuk
  satır → `null`), halka kapıdan geçer (53°), **TEK İŞARET** (canlı baş = pusula başı
  = `tiltCompensatedHeading`, 0/53/90/180/206).
- `ui/live/__tests__/livePanel.test.js` (+1): GERÇEK panelde enjekte edilen
  `subscribeRows` musluğundan 12 kanallı satır → yönlendirme satırı "sola" yazar,
  rozet "hedef önde", ok görünür; **A/B** 233°'ye dönünce cümle ters tarafa döner.
- `ui/live/__tests__/probeRadarView.test.js` (+1): baş `null` → tarama çizgisi yok,
  dilim boyanmaz, `lastHeadingDeg = null`.
- `ui/device/__tests__/magneticPosition.test.js`, `ui/konum/__tests__/localizer.test.js`,
  `positionFinder.test.js`, `channelPosition.test.js`: fikstürler yeni işaret
  kuralına taşındı (doğuya bakan cihazda kuzey +Y); 53↔307 çelişkisi kalktı.

## 6. Sınırlar (dürüst)

- Sondaki 12 kanallı satır **sentetiktir** (cihazdan canlı BLE okuması değil);
  ölçülen şey uygulamanın kendi veri hattı ve ekran çıktısıdır, sahadaki sensör
  doğruluğu değil.
- Gerçek kayıtlarda pusula kanalı gürültülü olduğu için canlı yolda ölçülmüş baş
  görülmedi; bu bir hata değil, kapının doğru davranışı (gerekçesi yazılıyor).
- Eski "çizim kapısı" sınırı **kapandı** (§7): noktalar birebir aynı kalsa da
  baş değişince iğne/rozet/satır aynı turda tazelenir.
- §7 ölçümünde dönüş süresi (29,7 s) kanıt penceresinin dolmasıdır, çizim
  gecikmesi değil; sonda hâlâ SENTETİK satır kullanır.

---

## 7. Gecikme kusuru kapandı — baş değişince AYNI turda çizim (0.4.793)

**Kusur (koddan):** `runLiveTurn` çizimi yalnız nokta imzası değişince yapıyordu
(`ui/live/liveFeed.js` — `unchanged` dalı). Cihaz yerinde dönerken nokta verisi
değişmediği için yüzey, iğne, rozet ve dönüş cümlesi bir sonraki içerik
değişimine kadar eski açıda kalıyordu.

**Düzeltme:** ölçülen baş, çizim girdisiyle AYNI kapıda karşılaştırılır; anahtar
`ui/live/heading.js:headingDrawKey` (satır 175) → `ok:<deg>` / `no:<sebep>` /
`none`. `headingDrawKey({ok:true, deg:null})` **0° yazmaz**
(`Number(null) === 0` tuzağı kapalı → `no:` döner).

- `ui/live/liveFeed.js:119–165`: `drawKey` + `facing` girdileri; `feed.drawKey`
  karşılaştırması nokta imzasıyla AYNI koşulda; çizim spec'ine `facing` geçer
  (satır 183–184). `emptyFeed`/`resetFeed` anahtarı sıfırlar (satır 50, 59).
- `ui/live/livePanel.js:6082`: `facingNow = freshDeviceHeading()` — TEK okuma;
  `6101–6102`: `drawKey: headingDrawKey(facingNow)` + `facing: facingNow`
  (`runLiveTurn`); `4609`: `draw` spec'teki başı kullanır
  (`spec?.facing ?? freshDeviceHeading()`) — anahtarı üreten başla çizilen baş aynı.
- Nokta imzası sabit **ve** baş sabit → hâlâ `unchanged` (çizim fırtınası yok).

**Ölçüm (gerçek Vite sayfası, `npm run test:e2e:live-heading`, 12/12 GEÇTİ):**
sonda her karede **birebir aynı** 1 225 noktayı basar (`pointsFrozen: true`),
yalnız 12 kanallı satırın ivme/pusula örnekleri değişir.

```
FAZ 1 (53°)      iğne "53° · manyetik kuzey · cihaz çerçevesi" · yön [0.602,0,0.799]
                 rozet "kilitli · hedef arkada sağda · altında · 6,6 m"
                 satır "… hedef arkanda, arka sağında …"      (35 yayın · nokta sabit)
FAZ 2 (pusula yok) iğne YOK · sebep "|ort|/SD 2,55 < 3"
                 rozet "kilitli · cihaz yönü ölçülmedi — dönüş yazılmadı"   (7 yayın)
FAZ 3 (233°)     iğne "233° · manyetik kuzey · cihaz çerçevesi" · yön [-0.602,0,-0.799]
                 rozet "kilitli · hedef önde solda" · satır "… hafif sola dön …"
                 97 yayın · nokta dizisi DEĞİŞMEDİ · dönüş 29 670 ms
```

29 670 ms **çizim gecikmesi değil**, kanıt penceresinin dolma süresidir: halka 40
örnek (`HEADING_SAMPLE_LIMIT`), köprü yoklaması 800 ms → ilk 233° satırından
kapının geçmesine ~32 s. Kapı geçtiği TURDA çizim olur (`headingDrawKey`
değişir). Eskiden nokta imzası değişmeden hiç çizim olmuyordu; bu yüzden sonda
noktaları sarsmak zorundaydı — artık sarsıntı YOK (kanıt bu yüzden temiz).

**Kalıcı testler:**
- `ui/live/__tests__/liveFeed.test.js` (+3): aynı nokta + farklı `drawKey` →
  `drawn:true` ve yeni `facing` çizim portuna geçer; aynı anahtar → `unchanged`;
  anahtar yokken eski davranış + `resetFeed` anahtarı siler.
- `ui/live/__tests__/heading.test.js` (+2): `headingDrawKey` (ölçü/ret/`none`).
- `ui/live/__tests__/livePanel.test.js`: A/B bölümü artık **nokta eklemeden**
  koşuyor (20 → 60 satır, nokta listesi sabit); 233°'de iğne/rozet/satır aynı
  turda döner.
---

## 8. Büyük açı sıçramasında pencere sıfır — iğne 1,3 s'de dönüyor (0.4.794)

**Sorun:** §7'de kapanan gecikme kusurunun ardından kalan bekleme KANIT
PENCERESİNDEN geliyordu: halka 40 örnek (`HEADING_SAMPLE_LIMIT`), karışık
pencere `field` kapısından (|ort|/SD) düşer, iğne 40 örneğin tamamen
boşalmasını beklerdi — köprü yoklaması 800 ms iken **29 453 ms** (ölçüldü).

**Düzeltme (tek kural `ui/live/heading.js`):**
- `HEADING_JUMP_DEG = 60` (satır 65): ardışık örnek başları bu kadar dönerse
  halka **atılır**; kanıt yalnız yeni yönde birikir. Sıfırlama yalnız KARAR
  verebilen halkadan (`ring.length >= visible`) yapılır — gürültülü kanalda her
  satırda sıfırlanıp sayaç hiç dolmaz.
- `HEADING_JUMP_MIN_SAMPLES = 6` (satır 74): sıçrama sonrası **hızlı kanıt**
  eşiği. **ALAN ve YERÇEKİMİ kapıları DEĞİŞMEDİ** (DC/SD ≥ 3 · |g| CV ≤ %15);
  yalnız örnek sayısı düşer, çünkü pencere artık tek yönlüdür.
  `headingEvidence(samples, { minSamples })` (satır 287) ve `headingIndicator`
  aynı eşiği geçirir; verilmezse `HEADING_MIN_SAMPLES` (12).
- `headingStepDeg(onceki, yeni)` (satır 84): 0..180 en kısa yay; ölçüm yoksa
  `null` ("0° döndü" denmez).
- Panel (`ui/live/livePanel.js`): sıçrama referansı **son ÖLÇÜLEBİLİR baş**
  (`headingLastDeg`, satır 645) — pusula bir süre susarsa (alan 0) aradaki
  örneklerde açı yoktur ve sıçrama gizlenmemeli. `pushHeadingSample`
  (1182–1197) sıçramada halkayı atar, hızlı kanıt eşiğini devreye alır ve
  `startHeadingBurst()` çağırır.
- **Hızlı kanıt yoklaması** (satır 1145 + 576–578): sıçrama sonrası köprü
  120 ms'de bir yoklanır (`HEADING_BURST_POLL_MS`) ve gelen satır HEMEN
  uygulanır; pencere `HEADING_BURST_MS` = 3 s sonra kendini kapatır (olağan
  800 ms yoklamaya dönülür, aynı satır iki kez uygulanmaz — `relayRowAt`).

**ÖLÇÜM (gerçek Vite sayfası, `npm run test:e2e:live-heading`, 13/13 GEÇTİ,
noktalar birebir aynı — `pointsFrozen: true`, 1 225 nokta):**

```
FAZ 3 (53° → 233°, nokta verisi SABİT)
  önce (0.4.793) : dönüş 29 453 ms · 240 yayın · 40 örneklik halka boşalana kadar
  sonra (0.4.794): dönüş  1 258 ms ·  15 yayın · sıçrama → pencere sıfır → 6 örnek
  iğne "233° · manyetik kuzey · cihaz çerçevesi" · yön [-0.602,0,-0.799]
  rozet "kilitli · hedef önde solda · altında · 6,6 m"
  satır "… hafif sola dön …"
FAZ 2 (pusula kanalı 0) : iğne YOK · sebep "|ort|/SD 2,646 < 3" · rozet/satır
  "cihaz yönü ölçülmedi — dönüş yazılmadı"  (hızlı kanıt ALAN kapısını gevşetmedi)
```

**Kalıcı testler:**
- `ui/live/__tests__/heading.test.js` (+5): `headingStepDeg` (sarmada 350→10 = 20,
  ölçü yok → `null`), sıçrama eşiği (60° üstü/altı), hızlı kanıt 6 örnek geçer /
  katı eşikte aynı 6 örnek "6 < 12" der / 5 örnek "5 < 6", **alan kapısı
  gevşemez** (sıfır ortalamalı kanal hızlı eşikte de reddedilir), `headingIndicator`
  hızlı eşiği etiket+yönle geçirir.
- `ui/live/__tests__/livePanel.test.js`: A/B bölümü artık **8 satırla** koşuyor
  (eskiden 60 satır / 40 örneklik halka gerekiyordu) — pencere sıfırlanmasa test
  düşer.

**SINIR:** dönüş süresi köprü yoklamasına bağlı (120 ms burst + 250 ms tur);
cihazın kendi 10 Hz akışında aynı yol 6 örnek ≈ 0,6 s. Sonda satırı hâlâ
SENTETİK; hızlı kanıt yalnız ÖRNEK SAYISINI düşürür, alan/yerçekimi kapıları
aynı eşiklerle koşar.
