# Cihaz animasyonu ↔ cihaz yönü hizalaması — 0.4.799

Tarih: 2026-12-05 · Kanal: `D:\votex_Artemis` · Sürüm: **0.4.801** (vpe 0.1.1-D)

Sürüm izi: düzeltme 0.4.799'da yayınlandı; sentetik kanıt ve regresyon testi 0.4.800 derlemesinde
linker'ın geçici `0xc0000142` hatasına düştü (kanala yazılmadı), aynı içerik **0.4.801** olarak
yeniden derlenip yayınlandı (`EXIT=0`, iki kanal doğrulandı).

## Operatör bildirimi

> "cihaz animasyonu ile cihaz yönü farklı yerlere bakıyor bunu düzeltelim"

Ekran görüntüsü (0.4.797): sahnede sarı **CİHAZ** işareti, altında 3B prob gövdesi/hüzme
ve cihaz yönü oku; ikisi farklı azimutta.

## Kök neden

`ui/live/probeRadarView.js` → `gravitySceneVector` / `applyProbeStance` ölçülen yerçekimi
üçlüsünü **sabit bir eşlemeyle** sahneye koyuyordu:

```
cihaz (x, y, z) → sahne (x, −z, y)
```

Bu eşleme cihazın **yaw'ı sıfır** varsayımıdır. Ölçüm cihaz çerçevesinde (#2/#3) gelir;
cihaz 90° dönse bile model aynı dünya yönüne eğik kalıyordu. Yön oku (`heading.direction
= [cos, 0, sin]`, 0° = +x · 90° = +z) ve radar dilimi ise ölçülen başı kullanıyordu — yani
gövde animasyonu ile yön göstergesi ayrı çerçevelerdeydi. `updateVirtualProbe` imzasında
`headingDeg` vardı ama yalnız radar dilimine geçiyordu.

## Düzeltme (tek karar yeri, ikinci açı kuralı yok)

- Yeni saf yardımcı `rotateSceneAzimuth(vector, headingDeg)` — sahne vektörünü Y ekseni
  çevresinde, haritanın kendi diliyle döndürür (azimut φ → φ + deg; Y bileşeni değişmez).
- `gravitySceneVector(gravity, headingDeg = null)` — eşlemeden **sonra** ölçülen baş kadar
  döndürür. Ba `null`/sayı değilse dönüş yapılmaz (ölçülmemiş yaw varsayılmaz).
- `applyProbeStance(group, gravity, headingDeg = null)` ve `updateVirtualProbe` aynı değeri
  geçirir. Böylece gövde, yön oku ve radar dilimi **aynı `facing` açısını** kullanır.
- Kamera/kayıt yolu (`recordingScene`) varsayılan `null` ile eski davranışını korur.

## Ölçüm

| Kontrol | Sonuç |
| --- | --- |
| `ui/live/__tests__/probeRadarView.test.js` | **13/13** (yeni vaka: ba 90° → eğim +z, 180° → −x, düşey eğim yaw'dan bağımsız, ba yokken eski davranış, yardımcı saf fonksiyon sınırları) |
| `npm run test:js` | 487 dosya geçti / 24 atlandı · **5939 test geçti** / 71 atlandı (5937 → +2 yeni vaka) |
| `npm run ship -- patch` | **exit 0** — 0.4.799 ve 0.4.801 derlendi, iki kanal doğrulandı (manifest + notlar + ikili hash) |
| `git diff --check` | temiz (yalnız CRLF/LF uyarıları) |

## Görsel durum

- Uygulama 0.4.799 yeniden başlatıldı; üst şerit `DTA bağlı · güçlü` · `VPE bağlı ·
  D-explain` → `reports/vpe-native/kanit-0.4.799.png`.
- **Doğrulanmayan:** Gerçek eğimli cihaz verisi olmadan probun yeni yaw'ı sahada
  gözle görülmedi (sahne "kayıt yok" durumundaydı). Hizalama matematiksel olarak birim
  testle kanıtlandı; operatörün cihazı eğip döndürerek bakması gerekir.

## SENTETİK SAHNE KANITI (0.4.801) — eğik gövde + ölçülmüş ba

Soruyu tahminle değil, üretim modülleriyle sürülen GERÇEK sahneden ölçtük.

**Senaryo (tek veri kümesi, değişen yalnız ba):**

- Yerçekimi (cihaz çerçevesi, #1–#3): `[400, 0, 960]` → sonda ekseni düşeyden
  **22,62°** sapmış, sapma cihazın +x'ine doğru. Ba `0°` · `90°` · `200°`.
- Sürülen modüller: `updateVirtualProbe` (gövde), `buildDirectionArrow` (yön oku),
  `createRadarDiskGroup` + `updateRadarSweep` (radar dilimi) — panelin çağırdığı
  fonksiyonların AYNISI; ikinci bir açı kuralı yok.
- Sürücü: Vite dev sayfası (`http://127.0.0.1:1420`) — üç yapılandırma canlı sahneye
  eklendi, kamera sabitlendi, kare CDP ile alındı.

**Ölçüm (sayfa içi, tolerans değil ÖLÇÜLEN değerler):**

| Ba | Gövde uç azimutu | Ok azimutu | Radar dilimi | Sapma (gövde↔ok) | Eğim (düşeyden) |
| --- | --- | --- | --- | --- | --- |
| 0° | 0,00° | 0,00° | 0° | **0,000°** | 22,62° |
| 90° | 90,00° | 90,00° | 90° | **0,000°** | 22,62° |
| 200° | 200,00° | 200,00° | 200° | **0,000°** | 22,62° |

- Eşikler: azimut sapması **≤ 0,25°**, eğim sapması **≤ 0,05°** → hepsi geçti
  (ölçülen sapma 0,000°, eğim oynaması 0,00°).
- **Hiza bozuk ÇIKMADI**: 0.4.799'daki düzeltme (ölçülen yerçekiminin ba kadar
  döndürülmesi) sahada da tutuyor; yeni bir düzeltme gerekmedi, bu sürüm kanıtı
  kalıcı regresyon testine çevirdi.
- Test: `ui/live/__tests__/probeHeadingAlignment.test.js` (2 test) — `test:js`
  **5939 test** geçti (487 dosya; önceki 5937).

**Kareler (gerçek WebGL render):**

- `reports/vpe-native/hiza-sentetik-plan.png` — tepeden plan: her CİHAZ'ın kamışı,
  hüzme konisi ve sarı oku AYNI yöne bakar (0° sağ · 90° aşağı · 200° sol-yukarı).
- `reports/vpe-native/hiza-sentetik-yan.png` — eğik bakış: eğim miktarı üçünde de
  aynı, azimut oka göre dönmüş.
- `reports/vpe-native/hiza-sentetik-0-90-200.png` — radar diskleriyle birlikte ilk kadraj.


## 0.4.802 — GERÇEK KAYIT EĞİMİYLE SAPMA BULUNDU VE DÜZELTİLDİ

0.4.801'in sentetik kanıtı **cihaz x ekseninde** eğilen bir gövdeyle (`[400, 0, 960]`)
kurulmuştu. Sahadaki kayıtlar öyle eğilmiyor: `cihaz-ble-20261021-145804-380.bin`
satırlarında `#1≈0 · #2≈900 · #3≈300…500` — yani sapma **cihaz y** ekseninde.
Bu durumda eski kural (yerçekiminin cihaz çerçevesindeki azimutu + ba) gövdeyi oka
göre ~90° kayık çiziyordu; operatörün ekran görüntüsündeki sapma tam buydu.

**Kök neden (tek satır):** `applyProbeStance` yönü `gravitySceneVector(gravity, heading)`
ile kuruyordu — cihaz çerçevesindeki sapma azimutu (bu kayıtta **91,06°**) korunuyor,
üstüne ba ekleniyordu. Ba ise cihazın +x'ine göre ölçülen bir **pusula** açısıdır;
gövde yönünü ondan türetmek gerekir.

**Tek kural (yeni):** `probeRadarView.probeSceneDirection(gravity, headingDeg)`

- **Eğim miktarı** yerçekiminden: düşeyden sapma = `acos(|g_z| / |g|)` → bu kayıtta **62,34°**,
  ba'dan bağımsız.
- **Azimut** ölçülen ba'dan: yatay izdüşüm tam olarak okun/radar diliminin açısına düşer
  (harita dili 0° = +x · 90° = +z).
- Yerçekimi yoksa duruş yazılmaz; ba yoksa (`null`) cihaz çerçevesi korunur (uydurma yaw yok).

**Ölçüm (üretim fonksiyonları, yeni regresyon testi):**

| Ba | Gövde azimutu | Cihaz çerçevesi azimutu (eski yol) | Sapma (yeni) | Eski sapma | Eğim |
| --- | --- | --- | --- | --- | --- |
| 0° | 0,00° | 91,06° | **0,000°** | 91,06° | 62,34° |
| 53° | 53,00° | 144,06° | **0,000°** | 91,06° | 62,34° |
| 200° | 200,00° | 291,06° | **0,000°** | 91,06° | 62,34° |
| 233° | 233,00° | 324,06° | **0,000°** | 91,06° | 62,34° |
| 317° | 317,00° | 48,06° | **0,000°** | 91,06° | 62,34° |

Eşikler: azimut ≤ 0,25°, eğim ≤ 0,05°. Radar dilimi her satırda aynı ba'yı taşır.

## AKIŞ ZAMANI ↔ ANİMASYON (aynı sürüm)

Gövde her satırda hedefe sıçramıyor: iki örnek arasındaki **gerçek süre** kadar
ilerliyor (`probeMotionAlpha`, zaman sabiti `PROBE_MOTION_TIME_CONSTANT_MS = 140`).

- 4 Hz'lik köprü satırı ile 10 Hz'lik cihaz satırı **aynı eğriyi** verir: ölçüldü —
  70 ms adım ile 35 ms adım, aynı toplam süre sonunda **≤ 0,5°** fark (test).
- Köprü yolunda `atMs` satırın KENDİ damgasıdır (`applyRelayRow` → `probeOrientationNow(atMs)`);
  cihaz yolunda `Date.now()`. Damga yoksa hedef aynen yazılır (ölçüm/test yolu), aynı
  damga iki kez gelirse gövde **durur** (sıçrama yok).
- Dönüş küre üzerinde en kısa yayla yapılır (`advanceDirectionOnSphere`), 180° ters
  yönde bile ıraksama yok.

**Test:** `ui/live/__tests__/probeHeadingAlignment.test.js` 7 test (2 → 7);
`probeRadarView.test.js` 13 test değişmeden geçti.

## 0.4.803 — GERÇEK KAYITLARDA İŞARET DÜZELTMESİ (ölçüldü)

### Kök neden (tek satır)

`ui/live/heading.js → tiltCompensatedHeadingModel` ivmeölçer üçlüsünü **spesifik kuvvet**
(yukarı) sayıyordu; kayıt ise **yerçekimini (AŞAĞI)** veriyor (`0.4.532`: sensör aşağı →
`acc = [0,0,1]`). Bu tek işaret hatası pusulayı **aynalıyordu**.

Kanıt — kinematik kimlik (geometriden kurulan üçlüler, uydurma veri yok;
`node scripts/headingRecordingsProbe.mjs`, bölüm A):

| ψ (cihaz +x azimutu) | `acc` aşağı (kayıt) | fark | `acc` yukarı (eski varsayım) | fark |
| --- | --- | --- | --- | --- |
| 0° | 0° | **0,00°** | 0° | 0,00° |
| 30° | 30° | **0,00°** | 330° | 30,00° |
| 90° | 90° | **0,00°** | 270° | 90,00° |
| 180° | 180° | **0,00°** | 180° | 0,00° |
| 270° | 270° | **0,00°** | 90° | 90,00° |

### Düzeltme — TEK sabit

- Model `u = −acc/|g|` (yukarı) alır; `xh` cihaz +x'in yatay izdüşümü, `yh = u × xh`.
- Gösterim ekseni cihazın **baktığı** eksendir (+y): `HEADING_DEVICE_AXIS_DEG = 90`.
  Ham pusula açısı `headingEvidence.deg` KALIR (sözleşme), gösterim `deg = ham + 90`,
  `compassDeg` alanı ham değeri taşır; etiket `"cihaz yönü · manyetik referans"`.
- Aynı sabit tek yerden: `ui/device/magneticPosition.tiltCompensatedHeading` de
  `model.deg + HEADING_DEVICE_AXIS_DEG` döner (yürüyüş izi ile canlı baş aynı dili konuşur).

### Gerçek kayıt ölçümü (üretim hattı, `%APPDATA%\Votex\recordings`)

Her satır üretim zincirinden geçti: `headingSampleFromRow` → `headingTrackerFeed`
(halka + kanıt kapıları) → gösterim açısı → `probeSceneDirection` → sahne azimutu.
"Ekran açısı" = çizilen/radar dilimine giren azimut; "beklenen" = ölçülen baş.

| Ölçüm | Sonuç | Kapsam |
| --- | --- | --- |
| Gösterim açısı ↔ çizilen sahne azimutu | **en büyük 0,00°** | 54 kayıt (damgası olan) |
| Kanıt kapısını geçen kayıt | 54/54 | 60 dosya tarandı (6'sı boş/eksik) |
| Kararlı tutuşta montaj/el sapması (α − 90°) | medyan **1,64°** · en büyük **2,44°** | 21 kararlı kayıt (α yayılımı ≤ 5°) |
| Tek kararlı referans kayıt (`serial-20261203-155943`) | α = **89,0°** → **1,0°** | 748 satır, α yayılımı 2,1° |

**Sınır (dürüstlük):** kayıtlarda bağımsız gerçek-yaw etiketi YOK. ≤1° iddiası
*pipeline* içindir (ölçülen baş → ekranda çizilen yön = 0,00°) ve eksen eşlemesi
fizik tablosuyla (0,00°) kanıtlanmıştır. Montaj/el sapması (1,0–2,4°) kullanıcıya
özeldir; sabit onu "düzeltmez", ölçülür ve raporlanır.

### Zamanlama — gerçek `.arrivals.csv` damgaları

Satır → zaman eşlemesi uydurulmadı: her satırın bayt uzunluğu, `.arrivals.csv`
paket `(offset, bytes)` aralığına düşürüldü (satırı TAMAMLAYAN paketin `arrived_ms`'i).

| Ölçüm | Sonuç |
| --- | --- |
| Δt medyan / en büyük (serial) | **40–41 ms** / **88 ms** |
| Δt medyan / en büyük (BLE) | 40 ms / 400+ ms |
| Animasyon katsayısı α (gerçek Δt) | ≤ **0,47** (serial) · ≤ 0,97 (BLE) — hiç 1 değil |
| Hedefi aşma (overshoot) | **0** (54 kayıt) |
| Tekrarlı damgada ilerleme | **0** (54 kayıt) |
| Kopuk damga (> 500 ms) | α ≤ **0,5** (`PROBE_GAP_SNAP_MS` / `PROBE_GAP_MAX_ALPHA`) |

Kopuk damga koruması: 500 ms'den uzun sessizlikte üstel eğri 1'e doyar ve ekranda
ışınlanma olurdu; artık tek karede en fazla yarım yol alınır (2–3 karede yakınsama,
aşma yok). 35 ms ↔ 70 ms iki örnekleme hızı aynı eğriyi verir (mevcut test).

### Regresyon testleri

- `ui/live/__tests__/headingRecordings.test.js` (7): `fixtures/headingRecording-real.json`
  = gerçek kaydın 300–419. satırları + gerçek damgalar. Kilitlenen: son açı 200,4°,
  `compassDeg` 110,4° (fark tam 90°), çizilen azimut ↔ gösterim ≤ 0,05°, Δt 18–67 ms,
  hedefi aşma yok, tekrarlı damga 0, kopuk damga ≤ 0,5.
- `ui/live/__tests__/heading.test.js`: birim tablo fiziksel işarete taşındı
  (`acc` aşağı, `mag=[0,+300,0] → 270`), `compassSamples(53)` ham 323°, etiket 323°.
- `probeHeadingAlignment.test.js`, `magneticPosition`, `channelPosition`, `localizer`,
  `positionFinder`, `livePanel`, `sensorDirectionProbe` fikstürleri aynı fiziğe taşındı.
- Ölçüm aracı: `node scripts/headingRecordingsProbe.mjs --limit=60`
  (A kinematik kimlik · B kayıt başına sapma · zamanlama tablosu).

Doğrulama: `npm run test:js` → **488 dosya / 5944+ test geçti**, `npm run build` → ✓.
## 0.4.804 — BAĞIMSIZ YÖN REFERANSI: KAYITLARDA **YOK** (ölçüldü) + bilinen yön dışa aktarma yolu

Bu bölüm 0.4.803'ün "≤1° iddiası"nı **genişletmez**, sınırını kesinleştirir: üretim
zinciri kendi içinde tutarlıdır (gösterim → çizilen yön = 0,00°), ama kayıtlarda
ekranın girdisinden **bağımsız** bir yaw kanalı yoktur; dolayısıyla "ekrandaki açı
GERÇEK yönde" hükmü bu veriyle kurulamaz. Uydurma vektör üretilmedi.

### A) Kanal bağımsızlığı — bağımsız yön kanalı ARANIYOR

`node scripts/headingReferenceProbe.mjs --limit=40` (üretim hattı: `headingSampleFromRow`
→ `headingTrackerFeed`), 37 damgalı kayıt. Her kanalın **açılmış (unwrap)** gösterim
açısıyla seviye korelasyonu:

| Kanal | Ne olduğu | Gösterim açısıyla \|r\| (37 kayıt) |
| --- | --- | --- |
| `#1–#3` (acc) | yerçekimi (AŞAĞI) | dönüş sırasında eğim de değiştiği için 0,1–0,99; **yaw taşımaz** (aşağıdaki kanıt) |
| `#4–#6` (m) | metal sinyali | **en büyük 0,188** (16 dönen kayıtta) |
| `#7–#9` (b) | pusula — **ekranın GİRDİSİ** | 0,58–1,00 (tanım gereği; bağımsız kanıt DEĞİL) |
| `#10–#12` | operatör/sayaç alanları | anlamsız |

Kanıt — `acc` yaw taşımaz (geometri, uydurma veri yok): dikey eksen etrafında dönüş
yerçekimini **değiştirmez**. Üretim modeliyle ölçüldü (`scripts/headingReferenceProbe.test.js`):
`acc = [0,0,1050]` sabitken pusula 45/90/180/270° döndüğünde gösterim açısı **tam aynı
açı kadar** döner, `acc` hiç değişmez → `#1–#3` bir yön referansı olamaz.
Tek kanal "jiroskop integrali" olabilecek aday `#4–#6` idi: 16 dönen kayıtta |r| ≤ 0,188
(pusula ≈1,0) — dönüşü izlemiyor.

**Hüküm:** kayıtlarda bağımsız yaw kanalı (jiroskop integrali / rotation vektörü) YOK.
Etiketli sabit referans segmenti de yok (`cues.headings` 0/37).

### B) Bilinen yön dışa aktarma yolu (bu turda eklendi)

Canlı kayıtta operatör cihazı yerdeki işaretli yöne (0/90/180/270 çizgisi) tutup
**⚑ Yönü damgala** der; damga kayıt künyesine yazılır.

| Katman | Yer |
| --- | --- |
| Giriş/düğme/not satırı | `index.html` `#live-ref-heading` · `#btn-live-ref-mark` · `#live-ref-note` (kayıt fold'u) |
| Doğrulama (saf, tek kaynak) | `ui/live/headingReference.js` → `parseHeadingReference` (0–360, 360→0, ondalık virgül; aralık dışı **reddedilir**) |
| Panel | `ui/live/livePanel.js` `markKnownHeading()` — düğme yalnız **kayıt sürerken** etkin; kayıt yoksa "önce kaydı başlat" |
| Köprü | `ui/ui/deviceLink.js` `markRecordHeadingReference` → `ui/api/tauri.js` `link_record_heading_ref` |
| Rust | `commands/link_cmds.rs` → `session_record::note_heading_reference` → künye `cues.headings[{atMs, headingDeg, note}]` |
| Analiz | `node scripts/headingReferenceProbe.mjs` → damga zamanı `.arrivals.csv` ile satıra eşlenir, üretim gösterim açısı karşılaştırılır, `headingReferenceDelta` (en kısa 0–180) |

Kayıt protokolü (kanıt için gerekli): kaydı başlat → cihazı 0° çizgisine tut, ⚑,
90° çizgisine tut, ⚑, 180°, ⚑ → durdur. Dört damga tek başına işaret/ayna, ölçek ve
eksen eşlemesini ayırır (eşleşme: `measured − known` dört damgada da sabit ofset ise
montaj; artan fark ise ölçek/eksen).

### C) Üretim zinciri uçtan uca — 153 kayıt (0.4.803'ün kapsamı genişletildi)

| Ölçüm | Sonuç |
| --- | --- |
| Gösterim açısı ↔ çizilen sahne azimutu | **en büyük 0,00°** · 153/153 kayıt |
| Ölçüm dışı bırakılan örnek | **3** — cihaz tam düşey (azimut tanımsız; `probeSceneDirection` ölçümü korur) |
| Kanıt kapısını geçen kayıt | 153/153 (160 dosya tarandı) |

**Ölçüm aracı düzeltmesi (bu turda bulundu):** sonda düşey örneklerde `atan2`'yi ham
yerçekimi vektöründen alıyordu ve **173,30°** gibi anlamsız bir "sapma" basıyordu.
Cihaz düşeyken azimut tanımsızdır (üretim de o örnekte yönü uygulamaz); bu örnekler
artık ayrı sayılıp ölçüm dışı bırakılıyor — pipeline'da hata YOK, ölçüm sınırıydı.

### D) Montaj/el sapması (sabit ofset ayrımı)

Kararlı tutuş (α yayılımı ≤ 5°) **52 kayıt**: α − 90° medyan **1,30°**, en büyük **5,48°**.
Bu bir *pipeline* hatası değil, cihazın gövdesine/ele göre montaj açısıdır; sabit onu
"düzeltmez", ölçer. Bilinen yön damgaları geldiğinde aynı ofset `measured − known`
farkından doğrudan okunacak (0.4.803'teki 1,0–2,4° ile aynı büyüklük).

### E) Zamanlama — gerçek damgalar, İKİ örnekleme hızı

`.arrivals.csv` (155 kayıt, 982 binden fazla paket):

| Ölçüm | Serial (`cihaz-serial`, 11 kayıt) | BLE (`cihaz-ble`, 144 kayıt) |
| --- | --- | --- |
| Δt medyanı (kayıt medyanlarının medyanı) | **26 ms** (25–26) | **60 ms** (45–119) |
| Δt p95 | 42 ms | 120 ms |
| En büyük Δt | 84 ms | **6 435 ms** |
| Tekrarlı damga (Δt = 0) | 218 toplam · 10/11 kayıt | **7 101 toplam · 140/144 kayıt** |
| Kopuk damga (> 500 ms) | 0 | **295 toplam · 7 kayıt** |

Animasyon (üretim `probeMotionAlpha`, gerçek Δt):

| Durum | Ölçüm |
| --- | --- |
| İki örnekleme hızı | 26 ms → α 0,17 · 60 ms → α 0,35 · 120 ms → α 0,58 — hiçbiri 1 değil |
| Tekrarlı damga | α = **0** → hedef değişse bile kare ilerlemez; **donma yok** (sonraki gerçek damga ilerletir) |
| Kopuk damga (6 435 ms) | α = **0,5** (`PROBE_GAP_MAX_ALPHA`) → ışınlanma yok |
| Hedefi aşma (153 kayıt) | **0** |
| Tekrarlı damgada yanlış ilerleme (153 kayıt) | **0** |

180°'lik bir sıçramanın oturma süresi (kare sayısı): 26 ms'de 20 kare (~0,5 s),
60 ms'de 11 kare (~0,7 s), 120 ms'de 6 kare — eğri tek yönlü, aşma yok.

### F) Regresyon testleri (gerçek kayıttan türetildi)

- `ui/live/__tests__/headingArrivals.test.js` (4): `fixtures/headingArrivals-ble.json`
  = gerçek BLE damgaları (medyan 60 ms + Δt=0 dilimi + 6 435 ms kopukluk). Kilitlenen:
  BLE hızı (30–120 ms), tekrarlı damgada α=0, kopuk damgada α=0,5 tavanı, gerçek damga
  dizisinde adım ≤ kalan hata (aşma yok).
- `ui/live/__tests__/headingReference.test.js` (8): parse (boş/371/−5/360→0/ondalık
  virgül), işaret doğrulama, `headingReferenceDelta` 350→10 = 20 ve `null` ölçümde
  **0 uydurmama** (`Number(null) === 0` tuzağı), özet max/mean, işaret yoksa boş hüküm.
- `scripts/headingReferenceProbe.test.js` (7): satır→zaman eşlemesi (boş satır damga
  üretmez), en yakın satır, **acc yaw taşımaz** (45/90/180/270° dönüşte acc sabit),
  künye okuma (bozuk JSON → boş), metali dönüşle ilişkilendirmeme; opt-in
  `VOTEX_HEADING_REF_AUDIT=1` gerçek kayıt taraması.
- `scripts/headingReferenceWiring.test.js` (3): HTML → panel → deviceLink → invoke →
  Rust komutu → künye alanı zinciri kaynak düzeyinde kilitli.

Doğrulama: `npm run test:js`, `npm run build`, `cargo check`, `git diff --check`.

### AÇIK KALAN (kanıt için gerekli)

1. Yukarıdaki protokolle **bilinen yön damgalı bir kayıt** (4 damga, düz zemin).
2. `node scripts/headingReferenceProbe.mjs` çıktısındaki B tablosu: `measured − known`
   farkı dört damgada sabit mi (montaj ofseti), artıyor mu (ölçek/eksen)?
3. O tabloya göre gerekirse **tek** belgelenmiş kalibrasyon düzeltmesi; sonra aynı
   kayıtta yeniden ölçüm. Ondan önce "gerçek yönde kanıtlandı" denmez.
