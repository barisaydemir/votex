# Yakalama etiketi + kilitli objeye yaklaşma sesi — 0.4.805

Operatör isteği (2026-12-05): (1) cihaz bir objeyi yakaladığında **zamanı,
yeri ve o an cihazın konumu** etiketlensin; (2) obje kilitliyken cihaz
yaklaştıkça **bip sıklaşsın**, uzaklaşınca seyreksin, üzerine gelince
**"obje üzerindesin"** densin.

## 1) Yakalama etiketi

Tek karar yeri `ui/live/detectionCapture.js` (saf):

| Alan | Kaynak | Kural |
| --- | --- | --- |
| `atMs` + `clock` | analiz turunun zamanı | zaman okunamazsa **etiket üretilmez** (`null`) — "şimdi" uydurulmaz |
| `scanX` / `scanY` | tespitin ÖLÇÜLMÜŞ tarama koordinatı | çerçeve-göreli `x/z` "sahadaki yer" diye yazılmaz |
| `deviceX` / `deviceY` | ölçülmüş cihaz izi (`device/positionTrack.lastTrackPoint`) | iz yoksa cihaz kısmı atlanır (0/0 yazmak sahte konum olurdu) |
| `unit` | panelin konum kapısı (`probeRangeUnit`) | kanıt yoksa sayı yazılır ama **"m" denmez** (`birim`) |

Akış: `livePanel.analyzeLiveCells({ capture: {atMs, devicePoint, unit} })` →
`liveDetectionTrack` / `liveDetectionLedger` **yeni satır kurulurken** etiketi
yazar (`captureTag`), satır her turda tazelenirken **ilk etiket korunur**
(yakalama anı sonradan değişmez). Satır metni tek biçimlendiriciden gelir:
`objectSummary.formatObjectRow` → `captureCaption`:

```
1 · OBJE · 2 × 2 m · konum x 12,4 · y 3,1 m · yakalandı 14:03:22 ·
obje x 12,4 · y 3,1 m · cihaz x 11 · y 2,5 m · %78 güven
```

Sınır: bu bir *kayıt etiketi*dir; nesne kimliği iddiası yoktur (tespitler
nesne kanıtı değildir — raporun geri kalanındaki kural aynen geçerli).

## 2) Yaklaşma sesi

Karar `ui/live/targetProximity.js` (saf), ses çıkışı `ui/live/proximityAudio.js`
(Web Audio bip + `speechSynthesis` anons). Panel yalnız mesafeyi okur:
`rangeBetween(cihaz izi, kilitli tespitin scanX/scanY)` — ikinci bir menzil
hesabı yok.

| Kural | Değer | Not |
| --- | --- | --- |
| "Üzerindesin" mesafesi | **0,4 m** (`PROXIMITY_ON_M`) | gösterim politikası |
| Anonsun tekrar açılması | **0,9 m** üstüne çıkınca (`PROXIMITY_RELEASE_M`) | histerezis: aynı anons her karede tekrarlanmaz |
| Bip aralığı | **130 ms** (üzerinde) → **1200 ms** (≥ 8 m) | yaklaştıkça sıklaşır |
| Bip frekansı | **1040 Hz** → **660 Hz** | yaklaştıkça tizleşir |
| Karar turu | **100 ms** | bip sıklığı mesafeden, tur sabit |
| Anons metni | **"obje üzerindesin"** | `speechSynthesis`, `lang="tr-TR"` |

Dürüstlük kapıları:
- Kilit yoksa ya da cihaz/obje konumu ölçülmediyse **ses çıkmaz**, not satırı
  sebebi yazar (`"cihaz ya da obje konumu ölçülmedi — yaklaşma sesi yok"`).
- Birim kanıtsızsa metin "birim" der; eşikler aynı sayısal ölçekle çalışır ama
  "metre" iddiası kurulmaz.
- Ses **varsayılan KAPALI**: tarayıcı/WebView ses izni kullanıcı hareketi ister;
  kutu işaretlenince AudioContext o hareketle kurulur.
- Yeni kilit kurulunca kanal `reset()` edilir — eski hedefin bip ritmi ve anons
  bayrağı yeni objeye taşınmaz.

## Regresyon testleri

- `ui/live/__tests__/detectionCapture.test.js` (8): etiket üretimi/reddi,
  yer·cihaz bağımsızlığı, birim kanıtı, defterde **ilk yakalama anının
  korunması** (kutu tazelenir, `atMs` değişmez), satır metnine düşmesi.
- `ui/live/__tests__/targetProximity.test.js` (9): monoton aralık/frekans,
  "üzerinde" seviyesi, mesafe yoksa ses yok, bip zamanlaması, anonsun bir kez
  olması + histerezis, kanal reset'i.
- `scripts/proximityWiring.test.js` (6): HTML ↔ panel ↔ analiz ↔ defter/iz
  zinciri kaynak düzeyinde kilitli (katman koparsa özellik sessizce ölmez).

Doğrulama: `npm run test:js` → **495 dosya geçti** (24 atlandı), `npm run build` ✓.

**Açık kalan (saha):** sesin gerçek cihazda duyulması ve bip hızının sahada
"yaklaştıkça hızlanıyor" hissi vermesi bu makinede ölçülmedi (hoparlör/el
testi gerekir). Eşikler (0,4 m / 0,9 m / 8 m) gösterim politikasıdır; sahada
dar/gevşek gelirse TEK yerden (`targetProximity` sabitleri) değiştirilir.

## 3) Saha ayarı yüzeyi — eşikleri denemek için sayılar (0.4.806)

Kilitli obje varken panel, ses **kapalıyken de** canlı ölçümü basar (sayılar
okunup eşikler birlikte kalibre edilecek):

```
canlı 2,1 m · bip 890 ms · 947 Hz · bant yakın · eşik 0,4 m anons · 0,9 m çıkış · 8 m en yavaş
oturum: 812 tur · en yakın 0,7 m · en uzak 6,2 m · anons 3 kez      [ölçümü sıfırla]
```

| Satır | Ne söyler | Kaynak |
| --- | --- | --- |
| `canlı … m` | cihaz izi ↔ kilitli tespitin ölçülmüş tarama konumu arasındaki mesafe | `rangeBetween` (tek menzil kaynağı) |
| `bip … ms` / `… Hz` | o mesafede sesin çıkacağı aralık ve frekans | `proximityCue` |
| `bant …` | üzerinde / yakın / uzak | `proximityCue.level` |
| `eşik …` | YÜRÜRLÜKTEKİ üç sabit | `proximityThresholdText()` (sabitlerden türetilir, ikinci tablo yok) |
| `oturum: … tur` | kaç karar turu ölçüldü (100 ms'lik tur) | `createProximitySession` |
| `en yakın / en uzak` | oturumda görülen mesafe uçları (m) | aynı biriktirici |
| `anons … kez` | "obje üzerindesin" kaç kez tetiklendi | aynı biriktirici |

Davranış: ölçüm döngüsü **kilit kurulunca** başlar ve kilit düşünce durur
(boş yere 100 ms tur koşmaz); ses yalnız "yaklaşma sesi" kutusu işaretliyken
çıkar, ölçüm satırı her durumda güncellenir. "ölçümü sıfırla" tur sayacını,
en yakın/en uzak değerleri ve anons sayısını sıfırlar (eşik değiştirip yeni
deneme turu başlatmak için).

**Kalibrasyon protokolü (operatör → ajan):** cihazı kilidin üzerine getir,
`canlı` değeri ve `bant`ı oku; sonra 1 m, 2 m, 4 m, 8 m uzaklaşarak aynı satırı
oku ve `bip ms/Hz` değerlerini bildir. Hangi mesafede "üzerinde" hissi
başladığını ve en yavaş bipin hangi mesafede duyulmak istendiğini söyle →
sabitler tek yerden (`PROXIMITY_ON_M`, `PROXIMITY_RELEASE_M`, `PROXIMITY_NEAR_M`,
`PROXIMITY_MIN/MAX_INTERVAL_MS`, `PROXIMITY_MIN/MAX_FREQ_HZ`) güncellenir ve
aynı protokolle yeniden ölçülür. Hiçbir eşik ölçüm olmadan değiştirilmez.

Sınır: `canlı` değeri ölçülmüş cihaz izi + ölçülmüş tespit konumundan gelir;
kalibrasyon/konum kapısı reddederse sayı yazılmaz (satır "canlı ölçüm yok —
eşik …" der). Birim kanıtsızsa "m" yerine "birim" yazar.

Testler aynı sürümde genişletildi: `targetProximity.test.js` **14** (sayısal
satır, eşik metni, birim dürüstlüğü, oturum biriktirici/sıfırlama),
`proximityWiring.test.js` **6** (yeni DOM kimlikleri + panel bağlantısı).
`npm run test:js` → 495 dosya yeşil · `npm run build` ✓.

## 4) UÇTAN UCA KANIT — panelin gerçek açılış yolu (0.4.807)

Saha ayarının "kâğıt üstünde" değil **panelde** çalıştığı ölçüldü. Test izole
modül çağırmıyor: uygulamanın normal açılışı (`bindLivePanel` — appMode'un
`CANLI 3D` girişi — ve `tickLivePanel`) kuruluyor, sentetik kamera/iz akışı
panelin kendi tüketicisine (`readPoints` · `readDeviceTrack`) veriliyor, obje
**listede satıra basılarak** kilitleniyor ve cihaz izi değiştirilerek mesafe
değiştiriliyor. Okunan düğümler panelin gerçek yuvaları: `#live-proximity-measure`,
`#live-proximity-session`, `#btn-live-proximity-reset`.

Test: `ui/live/__tests__/livePanel.test.js` → **"saha ayarı paneli — kilitli obje
+ değişen cihaz konumu (uçtan uca)"** (3 test, panel dosyası 108/108 geçiyor).

### Ölçülen çıktı (testin okuduğu GERÇEK satırlar)

| Cihaz konumu | `#live-proximity-measure` | `#live-proximity-session` |
| --- | --- | --- |
| hedefe **3 m** | `canlı 3 m · bip 537 ms · 896 Hz · bant yakın · eşik 0,4 m anons · 0,9 m çıkış · 8 m en yavaş` | `oturum: 1 tur · en yakın 3 m · en uzak 3 m · anons 0 kez` |
| hedefe **0,3 m** | `canlı 0,3 m · bip 174 ms · 1024 Hz · bant üzerinde · eşik …` | `oturum: 2 tur · en yakın 0,3 m · en uzak 3 m · anons 1 kez` |
| hedefe **9 m** | `canlı 9 m · bip 1200 ms · 660 Hz · bant uzak · eşik …` | `oturum: 3 tur · en yakın 0,3 m · en uzak 9 m · anons 1 kez` |
| **"ölçümü sıfırla"** | `canlı ölçüm yok — eşik 0,4 m anons · 0,9 m çıkış · 8 m en yavaş` | `oturum ölçümü yok — kilitli obje bekleniyor` |

Kanıtlanan zincir: mesafe **sayı + birimle** yazılıyor; yaklaştıkça bip
**537 → 174 ms** sıklaşıyor ve **896 → 1024 Hz** tizleşiyor; uzaklaşınca
**1200 ms · 660 Hz**'e düşüyor; bant `yakın → üzerinde → uzak` değişiyor;
anons **tam bir kez** sayılıyor (0,3 m'ye ikinci girişte artmıyor, 9 m'de
tekrar etmiyor); tur/en yakın/en uzak sayaçları artıyor; **sıfırla** üçünü de
temizliyor.

### Bu turda bulunan ve düzeltilen gerçek hata

Oturum sayaçları **paneller arasında taşınıyordu**: `proximitySession` modül
düzeyinde yaşıyor, `stopLivePanel` onu sıfırlamıyordu → yeni panel turu eski
en yakın/en uzak değerlerini ve anons sayısını gösteriyordu (testte
"kalibrasyon yok" senaryosu eski `0,3 m` ölçümünü taşıdı). Düzeltme:
`stopLivePanel` artık ölçüm/ses döngüsünü durduruyor **ve** oturum sayaçlarını
sıfırlıyor. Ayrıca ölçümün bir turu üretimden dışa açıldı (`tickLiveProximity`)
— test ve otomasyon panelin kendi kararını çağırır, ikinci hesap yolu yoktur.

### Kalibrasyonsuz durum (aynı test)

`devicePositionTrack(…, calibration: null)` gerçek modülden **0 nokta** +
"kalibrasyon yok" döner; kilit kurulu olsa da satır `canlı ölçüm yok — eşik …`
yazar, `canlı <sayı>` **hiç görünmez**, oturum sayacı artmaz. Kilit hiç yokken
de aynı: sayı yazılmaz (`canlı ölçüm yok`).

### Sahada okuyacağın adımlar

1. CANLI 3D'yi aç, cihazı bağla, tara; listeden objeye bas (rozet **kilitli**).
2. `canlı … m · bip … ms · … Hz · bant …` satırını oku. Bu satır ses kapalıyken
   de güncellenir; **yaklaşma sesi** kutusu yalnız sesi açar.
3. Cihazı hedefin üzerine getir → `bant üzerinde` ve **"obje üzerindesin"**
   anonsu (1 kez). 1 / 2 / 4 / 8 m'ye uzaklaşarak her noktada `canlı`, `bant`,
   `bip ms · Hz` değerlerini not et.
4. Deneme bitince **ölçümü sıfırla** → yeni tur temiz sayaçla başlar.
5. Numaraları bana yaz: hangi metrede "üzerinde" hissi başlamalı, en yavaş bip
   hangi metrede duyulmalı. Sabitler tek yerden (`ui/live/targetProximity.js`)
   güncellenir, sonra aynı protokolle yeniden ölçülür.

Sınır: bu kanıt **panelin ve karar zincirinin** kanıtıdır (sentetik iz, gerçek
DOM yuvaları, gerçek üretim modülleri). Hoparlörden sesin duyulması ve
mesafelerin sahada doğruluğu hâlâ el/cihaz testi ister; bu testte ses çıkışı
yok (başsız ortam), yalnız karar ve ekran metni ölçüldü.

## 5) YAKALANAN OBJELER — CSV/JSON dışa aktarımı + kayıt künyesi (0.4.808)

Etiket artık yalnız satır metninde değil: **liste dosyaya ve kayda taşınır.**
Üç parça tek kaynaktan (`live/detectionCapture` etiketi) beslenir — ikinci bir
ölçüm/konum hesabı yoktur.

### a) CSV / JSON dışa aktarımı

Paneldeki iki düğme (`🧾 yakalananlar CSV` · `🧾 yakalananlar JSON`) `canlı
panel.analysis.rows` satırlarını — yani listeyi çizen satırların KENDİSİNİ —
`live/captureExport` planına verir:

| sütun (CSV) | kaynak |
| --- | --- |
| `#` · `tür` | panel satırı (listede görünen numara/tür) |
| `yakalandı` · `yakalandı ms` | etiketin okunur saati + epoch ms (İLK yakalama anı) |
| `obje x` · `obje y` | ÖLÇÜLMÜŞ tarama koordinatı |
| `cihaz x` · `cihaz y` | o andaki ÖLÇÜLMÜŞ cihaz konumu |
| `birim` | `m` ya da kanıt yoksa `birim` |
| `etiket` | ekranda okunan cümlenin aynısı (`yakalandı 14:03:22 · obje x … · cihaz x …`) |

JSON aynı kümeyi taşır ve dosya kendini tanıtır:
`{kind:"votex-yakalanan", version:1, recording, exportedAt, note, count, captures:[…]}`.
Dürüstlük kuralları modülde kilitli:

1. **Eksik konum boş/null** — `0` yazılmaz (0 sahte konum olurdu).
2. **Birim kanıtı yoksa** `m` denmez (`birim`).
3. **Zaman okunamıyorsa** satır listeye girmez; "şimdi" uydurulmaz.
4. **Yakalanan yoksa dosya istenmez** (`yakalanan obje yok — önce bir objeyi kilitleyin`).
5. CSV `;` ayırıcı + NOKTA ondalık (Türkçe Excel, sayı hücresi); BOM'u çağıran ekler.
6. Liste **zaman sırasına** dizilir (panel güç sırasında gösterse bile).

### b) Kayıt künyesi — `cues.captures`

Kayıt sürerken her YENİ etiket bir kez, açık kaydın `.meta.json` künyesine
yazılır:

```json
"cues": { "captures": [
  { "atMs": 1700000000000, "scanX": 12.44, "scanY": 3.11,
    "deviceX": 11.0, "deviceY": 2.8, "unit": "m", "label": "1 · DEMİR" }
] }
```

Rust tarafı (`session_record::note_capture`, komut `link_record_capture`) üç
kapı uygular ve **reddedileni yazmaz**: zaman 0 olamaz · `x`/`y` ya birlikte
sonlu ya birlikte yok · en az bir konum (obje ya da cihaz) gerekir. Birim `m`
değilse `birim` yazılır; koordinatlar 2 ondalığa yuvarlanır. Kayıt yokken
komut hata döner — "yazıldı" cümlesi künyeye düşmez. Panel aynı etiketi ikinci
kez göndermez (zaman + konum anahtarı); panel kapanınca gönderim defteri
temizlenir.

Sonuç: `.bin` + `.meta.json` birlikte taşınır; kayıt sonradan açıldığında
"hangi obje, ne zaman, nerede yakalandı, cihaz neredeydi" sorusu **künyeden**
okunur — yeniden ölçüm gerekmez.

### c) Bu turda ölçülenler (testler)

- `ui/live/__tests__/captureExport.test.js` — **12 test**: kayıt çıkarma,
  etiketsiz/zamansız satırın düşmesi, zaman sırası, CSV başlık+sütun sırası,
  boş hücre (0 değil), kaçış, JSON tür/not/sayaç, kapı (yakalanan yok →
  `ok:false`, metin yok), CSV+JSON'un AYNI kümeyi taşıması.
- `ui/live/__tests__/livePanel.test.js` — yeni 2 uçtan uca test (panel toplam
  **110/110**): gerçek panel açılışı + sentetik tarama + satıra basıp kilitleme
  → CSV düğmesi `votex-yakalanan-….csv` yazar; başlık `yakalandı · obje x ·
  cihaz x` taşır, her satırda `;m;` ve `yakalandı …` vardır; JSON düğmesi aynı
  `count`u verir ve her kayıtta `atMs>0`, `scanX>0`, `label` yakalama cümlesi
  vardır. Hiç yakalanan yokken **iki düğme de dosya istemez** ve satır
  `yakalanan obje yok` der.
- `scripts/captureExportWiring.test.js` — **6 test**: HTML düğmeleri · panelin
  plan çağrısı + `panel.analysis.rows` kaynağı · `panel.writeFile` seamı ·
  `captureCaption` tek biçimlendirici · köprü `link_record_capture` · Rust
  `cues.captures` + `note_capture` + komut kaydı. Katmanlardan biri koparsa
  test kırılır (özellik sessizce "çalışıyor" görünmez).
- Rust: `cargo test --lib session_record` → **21/21**; yeni
  `yakalama_etiketi_kunyeye_yazilir` iki geçerli satırı künyede doğrular ve
  zaman 0 / yarım çift / konumsuz çağrıların künyeye YAZILMADIĞINI görür.

Genel: `npm run test:js` → **497 dosya geçti** (24 atlandı) · `npm run build` ✓ ·
`git diff --check` temiz.

### d) Sahada nasıl kullanılır

1. Objeye bas (kilit) → satırda `yakalandı <saat> · obje x … · cihaz x …`.
2. Kayıt sürüyorsa etiket kendiliğinden `.meta.json` künyesine yazılır
   (SİSTEM > Güncelleme/klasör: `recordings/cihaz-….bin` yanındaki `.meta.json`).
3. Deneme bitince `🧾 yakalananlar CSV` (tablo) ya da `JSON` (künye) ile dosyayı
   al; iki dosya AYNI kümeyi taşır. Not satırı kaç obje yazıldığını söyler.
4. Sonradan inceleme: `.meta.json` içinde `cues.captures` listesini aç; her
   satır zaman + obje konumu + cihaz konumu + birim taşır. Konum yoksa `null`
   görürsün — bu "ölçülmedi" demektir, 0 değil.

### e) DİSK KALICILIĞI — uçtan uca, cihazsız (0.4.809)

Yakalama listesinin gerçekten **diskten geri geldiği** artık otomatik testle
kanıtlı: gerçek yazma yolu (`SessionRecorder::start_in` → `note_capture` ×2 →
`stop` → `.meta.json`) geçici bir klasöre karşı koşar, sonra gerçek okuma yolu
(`read_recording_capped` → `meta_cues`) aynı dosyayı okur.

Test: `cargo test --lib commands::link_cmds` →
`yakalama_listesi_diskten_birebir_geri_okunur` (**15/15** geçiyor). Ölçülenler:

| diskteki künye | geri okunan |
| --- | --- |
| `"captures"` alanı var + `"complete": true` | — (dosya metni) |
| `atMs 1700000000000 · scanX 12.44 · scanY 3.11 · deviceX 11.0 · deviceY 2.8 · unit m · label "1 · DEMİR"` | aynı değerler (`list[0]` birebir) |
| ikinci satır `atMs 1700000004000 · scanX −2.0 · deviceX null · unit "birim"` | olmayan cihaz konumu `null` (0 değil) |
| **eski kayıt** (0.4.808 öncesi künye: `anchors` + `headings`, `captures` YOK) | çıpa + yön satırları KORUNUR, `captures` `None` (uydurulmaz) |

**Bulunan gerçek hata (düzeltildi):** okuma yolu `RecordingBytes` yakalama
listesini **hiç taşımıyordu** (`captures` alanı yoktu) — yani `.meta.json`a
yazılan liste oynatmaya/incelemeye ulaşmıyordu; 0.4.804'ten beri yazılan
`cues.headings` de aynı şekilde taşınmıyordu. İki alan okuma yoluna eklendi
(`cues.captures`, `cues.headings`). Mutasyonla kanıt: okuma yolunda alan
`captures: None` yapılınca test **kırmızı** (`yakalama listesi okumaya
taşınmalı`), alan tümden çıkarılınca **derlenmiyor** (E0063) — yani alanı
unutmak sessiz kayıp değil, ya derleme ya test hatası üretir. Eski kayıtların
künyesinde alan yok; serde `Option` alanı eksikse `None` okur (eski künye
reddedilmez — `serde(default)` gereksizdi, eklenmedi).

Genel doğrulama: `npm run test:js` **497 dosya**, `npm run build` ✓,
`cargo check` ✓, `cargo test --lib` (link_cmds 15 · session_record 21) ✓,
`git diff --check` temiz.

**Kalan tek adım — kod değil, saha işi:** gerçek cihazla bir kayıt yapıp
`recordings/cihaz-….meta.json` içinde `cues.captures` satırlarını **gözle**
görmek (masaüstü diyalogu + gerçek BLE bağlantısı ister). Bu adım olmadan da
kod yolu kanıtlı; kalan, "gerçek sensörle aynı davranış" doğrulamasıdır.
