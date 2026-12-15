# İsim penceresine hızlı ad seçimi — plan, ölçüm, kanıt

Tarih: 9 Aralık 2026 · sürüm 0.4.834 · commit/push YOK (HEAD `f3768ea`).
Son iş: "Kaydı başlat" katlama kapalıyken de erişilir (bölüm 12, 0.4.834).

## 1. İstek

"Kayda isim ver" penceresine son kullanılan adları (su sarnıcı, dükkan 1, ev, tunel,
kaya, kaya2 gibi) **hızlı seçim düğmesi** olarak ekle; ad yine **tek depoya**
(analiz notuna) yazılsın.

## 2. Karar — adlar nereden gelir

Ad TEK depoda: kaydın yanındaki analiz notu (`RecordingAnalysisNote.name`). Öneriler
de aynı yerden okunur: `sessionRecordingLibrary().recent[].name` (Rust künye taraması).

- İkinci ad deposu YOK · ikinci tarama YOK.
- Düğme **yalnız girdi alanını doldurur**. Adı yazmaz: yazma yolu değişmedi —
  `promptRecordingName` → `saveDeckRecordingName` (analiz notu).
- Kaydetmek operatörün kararı: düğmeye basınca pencere **kapanmaz**; Enter veya
  **Kaydet** onaylar. "Hayır" yine tarih-saat adı yazar.
- Düğme **tarih-saat adı** önermez ("Hayır"ın sonucu saha adı değildir).
- Aynı ad bir kez gösterilir (büyük/küçük harf farkı yeni ad sayılmaz).
- Pencere kitaplık taramasını **beklemez**: pencere hemen açılır, adlar tarama
  bitince düğme olur. Tarama pencere kapandıktan sonra biterse düğme basılmaz.

## 3. Ölçüm — gerçek klasör fikstürü

Kaynak: `ui/recording/__fixtures__/gercek-kayit-taramasi.json` (operatör klasörünün
9 Aralık 2026 taraması).

| Ölçü | Değer |
| --- | --- |
| Ad taşıyan kayıt | 16 |
| Benzersiz ad | 7 (`deneme` 10 bölütte tekrar → 1 düğme) |
| Düğmeler (yeniden eskiye) | `deneme` · `kaya2` · `kaya` · `tunel` · `ev` · `dükkan 1` · `su sarnıcı` |

Sınır **6 iken** "su sarnıcı" listeye girmiyordu (en eski saha adı). Ölçümden sonra
sınır **8** yapıldı: gerçek klasördeki 7 ad da görünür, düğmeler tek satıra sığar.
Sınır sabiti `RECORD_NAME_CHOICE_LIMIT` — tek yerden değişir.

## 4. Gerçek Chromium çizimi (ekran kanıtı)

`tmp/verify/isim-secim-gorunum.mjs` — üretim `styles.css` + `index.html` modal
markup'ı + **üretim modülü** (`openRecordNameDialog`), 720×420 @2x, gerçek CDP
tıklaması:

- `#record-name-modal` açık, panel 440×223 px.
- 7 düğme tek satır: en geniş `su sarnıcı` 65×32 px — taşma yok.
- **Gerçek fare tıklaması** `tunel` düğmesine → girdi `tunel` oldu, pencere **açık
  kaldı** (`window.__answer` hâlâ `null`). Yani tıklama adı YAZMADI.
- Girdi alanı en üstte: `elementFromPoint` → `record-name-input` (lisans katmanı
  yok; önceki turun dersi).
- Ekran: `reports/kayit/cihaz-6-hizli-ad.png`.

Not: bu çizim tarayıcıda yapıldı; gerçek cihaz bağlantısıyla pencere açılışı
önceki turda doğrulandı (`gercek-cihaz-kontrolu.md`). Yeni düğmelerin **gerçek
cihaz kaydı sırasında** göründüğünü bu turda görmedim (cihazdan veri akmıyordu).

## 5. Kod

- `ui/device/recordNamePrompt.js`
  - `RECORD_NAME_IDS.choices` (`record-name-choices`) + `RECORD_NAME_CHOICE_LIMIT` (8),
  - `recentRecordNameChoices(rows, {limit})` — saf: temizle, tarih-saat atla,
    tekrarsız, sıra korunur,
  - `renderChoiceButtons` — düğme yalnız `input.value = name` + odak,
  - `fillRecordNameChoices(choices, {doc})` — açık pencereye geç yazım; kapalıysa 0,
  - kapanışta düğmeler silinir, dinleyiciler bırakılır.
- `ui/ui/deviceLink.js` — `sessionRecordingLibrary()` paralel okunur, adlar
  `recentRecordNameChoices` ile süzülür, `fillRecordNameChoices` ile basılır;
  yazma yolu DEĞİŞMEDİ (`saveDeckRecordingName`).
- `index.html` — `#record-name-choices` yuvası (gizli).
- `ui/styles.css` — `.record-name-choices` / `.record-name-choice` (hap düğme).

## 6. Test

- `ui/device/recordNamePrompt.test.js` — **20/20**: saf seçim kuralları (boş/tekrar/
  tarih-saat/limit), düğme tıklaması yalnız girdiyi doldurur + Enter seçilen adı
  kaydeder, öneri yoksa kutu gizli, geç yazım açık pencereye girer / kapalıya girmez.
- `ui/device/linkWiring.test.js` — **42/42**: adlar kitaplıktan okunur
  (`library?.recent`), düğme gövdesinde `finish(` YOK (kendi başına kaydetmez).
- `ui/recording` paketi — 26 dosya · 326 test yeşil.
- Tam paket `npm run test:js` — **538 dosya · 6 481 test yeşil** (76 atlandı).
  `npm run build` ✓ · `git diff --check` ✓.

## 7. Yayın — 0.4.832 (9 Aralık 2026)

İlk `npm run ship -- patch` koşumu **derleme aşamasında düştü**: `link.exe` exit
`0xc0000142` (DLL başlatma hatası). Sebep kod değil makine: boş RAM 0,9 GB, commit
27,9 GB (32,8 GB sınır). rustc aynı derlemede 195 s CPU'da kalmıştı (~2 saat).

Kurtarma (bump İKİ KEZ YAPILMADI):
1. `npm run build:binary` → `Finished release profile in 6m 57s` · `votex.exe`
   11,6 MB · sha256 `2992c0b4c5e034d3…`.
2. `npm run release -- --publish-only` (bump/derleme yok) → 2/2 kanal yayınlandı.

Doğrulama: `D:\votex_Artemis` ve `modules/dft_packager/dist/UpdatePackage` —
manifest 0.4.832 · notlar CHANGELOG'la birebir · `Votex.exe` bu turun derlemesi
(`2992c0b4…`) · ekran 0.4.832'de "Güncel (0.4.832)", 0.4.831'de
"Güncelleme hazır · 0.4.831 → 0.4.832". Setup ÜRETİLMEDİ. Commit/push YOK
(HEAD `f3768ea`).

## 8. Sınır

- Butonların gerçek cihaz turunda görünmesi ölçülmedi (veri 0 bayt; cihazı açıp
  tarama başlatmak insan adımı).
- "deneme" gibi deneme adları da önerilir: ad, operatörün verdiği addır — sonda
  adı ayıklamaz.

## 9. Uçtan uca kayıt turu — 9 Aralık 2026 (gerçek çalıştırma)

**Komut:** `node tmp/verify/isim-hizli-secim-uctan-uca.mjs` (yeni sonda).
Ham çıktı: `reports/kayit/isim-hizli-secim-uctan-uca.json` ·
ekran: `reports/kayit/cihaz-7-uctan-uca.png`.

Sonda ÜRETİM yolunu çalıştırır: gerçek Chromium, gerçek `styles.css` + `index.html`
modal markup'ı, **üretim `startSessionRecording`** (ad penceresi, kitaplık okuması,
`recentRecordNameChoices`, `fillRecordNameChoices`, `saveDeckRecordingName`).
Cihaz YOK: üretimdeki sınama kapısı `__votexTestConnect` yalnız bağlantı durumunu
işaretler; Tauri köprüsü stub'dır (kayıt yolu, `session_recording_library`,
`load/save_recording_analysis`). Bayt yazılmaz — ölçülen şey AD PENCERESİ ve AD
YAZIMIDIR.

### Tur 1 — gerçek klasör taraması (372 kayıt, fikstür)

1. `startSessionRecording()` → kayıt açıldı, ad penceresi açıldı (`data-open="1"`).
2. 7 düğme: `deneme · kaya2 · kaya · tunel · ev · dükkan 1 · su sarnıcı`.
   Beklenen liste (sondanın BAĞIMSIZ hesabı) ile **birebir** — en yeni ad
   **en başta** (`deneme`, taramanın ilk adlı kaydı).
3. Tarih-saat biçimli ad yok (`gg.aa.yyyy ss:dd` denetimi: 0 eşleşme).
4. **Gerçek fare tıklaması** `tunel` düğmesine (CDP `Input.dispatchMouseEvent`):
   - girdi `tunel` oldu; pencere açık kaldı (`__answer` yok),
   - pencere DIŞINDAKİ tüm id'li alanların izi önce/sonra **0 fark**,
   - `save_recording_analysis` çağrısı **0** (düğme kaydetmiyor).
   - Ekran: 7 düğme tek satır, girdi dolu, pencere açık.
5. **Gerçek Enter tuşu** (CDP `Input.dispatchKeyEvent`):
   - `save_recording_analysis` çağrıldı; not `name: "tunel"`,
   - ad DIŞINDAKİ alanlar korundu (`note: "elle yazılmış not"`, `tags: ["a"]`),
   - pencere kapandı, düğme listesi temizlendi (0 düğme, kutu gizli).

### Tur 2 — 12 adlı kitaplık (sınır + tarih-saat + tekrar)

Liste: `ada 1 · ada 2 · ADA 2 · 09.12.2026 05:46 · ada 3 … ada 9 · son ad`.
Sonuç: **8 düğme** (`ada 1 … ada 8`) — sınır tam 8'de kesiyor; `ADA 2` tekrar
sayılmadı, tarih-saat adı listeye girmedi, sıra yeniden eskiye korundu.
Beklenen liste ile birebir.

### Hüküm

| Ölçüt | Sonuç |
| --- | --- |
| En çok 8 düğme | ✅ 7 (gerçek tarama) · 8 (12 adlı kitaplık) |
| Tarih-saat adı listede yok | ✅ 0 eşleşme |
| Düğme yalnız isim girdisini dolduruyor | ✅ tek fark `input.value`; 0 kayıt çağrısı; pencere açık |
| En son ad en başta | ✅ `deneme` ilk düğme; iki turda da sıra birebir |
| Ad tek depoya yazıldı | ✅ not `name` = tıklanan ad, diğer alanlar korundu |

**Kırık davranış bulunmadı → kod değişmedi, sürüm 0.4.832'de kaldı.**
Odak testleri yeniden koşuldu: `recordNamePrompt.test.js` 20/20 +
`linkWiring.test.js` 42/42.

**Sınır (bu tur):** tur 2'deki 12 ad yapaydır (sınırı ölçmek için); kayıt baytları
YAZILMADI (stub köprü). Gerçek cihaz verisiyle aynı tur hâlâ koşulmadı.

**Sadeleştirme (9 Aralık 2026):** sonda taze gözle toparlandı: tek düğme seçicisi,
ortak fare tıklama yardımcısı, kopya durum alanları (ikinci `shown` beklemesi,
kullanılmayan `inputPlaceholder`/`panel`, sayfa başındaki yinelenen veri kurulumu)
kaldırıldı; CDP günlüğü yalnız hata tutuyor; boş CDP portu işletim sisteminden
alınıyor (sabit aralık çakışması gitti). Aynı sonda yeniden koşuldu: 10/10 hüküm
`true`, 7 düğme aynı sırayla, tıklama `tunel`, not aynı. Yukarıdaki sayılar
değişmedi; ham çıktı ve ekran tazelendi.

## 10. Kurulu 0.4.832 uygulamasında hızlı ad — 9 Aralık 2026 (gerçek fare)

**Soru:** aynı tur KURULU uygulamada, adımların hepsi GERÇEK fare girdisiyle
çalışıyor mu? Geçen tur "Kaydı başlat" düğmesi `element.click()` ile geçilmişti.

**Komut:** `npm run test:e2e:record-name-installed` ·
ham ölçüm: `reports/kayit/isim-hizli-secim-kurulu.json` ·
ekran: `reports/kayit/kurulu-isim-hizli-ad.png`.

**Nerede:** `C:\Program Files\VOTEX\Votex.exe` — 12 135 424 B, sha256
`2992c0b4…` = kanal (`D:\votex_Artemis`) ikilisiyle birebir aynı bayt; kanal
manifesti 0.4.832. Sayfa `http://tauri.localhost/` (gömülü `dist`), WebView2
`Edg/158.0.4370.61`, `__TAURI_INTERNALS__` var → gerçek Rust komutları.

**İzolasyon:** geçici `%APPDATA%` (lisans `DFT` kopyası) + geçici WebView2
profili. Operatörün 404 kaydı **sabit bağ** ile aynalandı (kopya yok, mtime
korunur). Yeni kayıt yalnız geçici klasöre yazıldı. Cihaz yok: sınama kapısı
(`__VOTEX_TEST_FEED__`) yalnız bağlantı DURUMUNU işaretler.

### Gerçek fare zinciri — 11/11 hüküm yeşil

| Adım | Girdi | Kanıt |
| --- | --- | --- |
| Lisans kapısı "Devam" | gerçek fare | kapı kapandı |
| CANLI 3D sekmesi | gerçek fare | `body.dataset.module === "live"` |
| "OTURUM KAYDI" katlaması | gerçek fare (`#live-record-fold > summary`) | `open === true`, yol `fare` |
| "▶ KAYDI BAŞLAT" | **gerçek fare** | nişan (89, 380) · `elementFromPoint` → `BUTTON#btn-live-record-start` · yeni `.bin` 404 → 405 |
| İsim penceresi | kayıt başlatınca kendiliğinden | 440×257 px · en üstte · başlık "Kayda isim ver" |
| Ad düğmesi `deneme 3` | **gerçek fare** | `elementFromPoint` → `BUTTON` (`hitInside true`) |
| "HAYIR" | gerçek fare | pencere kapandı |

Düğmeler: `deneme 4 · deneme 3 · deneme 2 · deneme · kaya2 · kaya · tunel · ev`
— 8 düğme, 8'i de görünür, en yeni başta, tarih-saat adı yok.

Pencere içi tıklama sonucu: girdi `deneme 3`, pencere AÇIK (`data-open="1"`),
pencere dışındaki tüm id'li alanlarda **0 fark**.

### Geçen turdaki kestirmenin KÖK NEDENİ (koordinat kanıtıyla)

Sonda artık her tıklamadan önce nişan kanıtı yazar: düğümün kutusu,
`elementFromPoint` sonucu ve `elementsFromPoint` yığını.

- Katlama KAPALIYKEN `#btn-live-record-start` kutusu (37, 410, 105×32) duruyor
  ama **boyanmıyor**; tıklama noktası (89, 426) üstünde `DIV#live-scan-next`
  var (tarama kartı, y 426–439, tam genişlik). Yığın: `live-scan-next` →
  `live-scan-card` → `screen-record-group` … **düğme yığında YOK**.
- Yani vuruş-alanı kusuru DEĞİL: kapalı katlamanın içindeki düğme gerçek
  kullanıcı için görünmez ve tıklanamaz. `el.click()` yalnız kutusu olan gizli
  düğümü çalıştırıyordu — gerçek kullanıcı akışı değildi.
- Katlama **gerçek fareyle** açılınca nişan (89, 380) oldu,
  `elementFromPoint` → `BUTTON#btn-live-record-start`, `hitInside: true`;
  gerçek tıklama pencereyi açtı.

**Ürün kodu değişmedi.** Kapalı katlamanın içeriğinin tıklanamaması tasarım
gereğidir. Operatör notu: panelden kayıt başlatmak için önce "OTURUM KAYDI"
satırını aç.

**Görünüm notu:** panel 440 px geniş; 8 düğme **iki satıra** sarar (7 + 1).
Kırık değil, sarmalı yerleşim. Ekran görüntüsünde katlama açık, kayıt satırı ve
kütüphane satırı (405 kayıt · geçici klasör) görünür.

**Sınır (bu tur):**
- Kayıt **0 bayt**: cihaz verisi akmıyor, bölüt dönüşü tetiklenmedi.
- Ekran, CDP `Page.captureScreenshot` ile pencere içeriğinden alındı (monitör
  yakalaması değil); görüntü gözle doğrulandı.
- Kurulu klasördeki `manifest.json` bayat (0.4.600 yazar); sürüm kanal
  manifestinden ve ikili sha256 eşitliğinden okunur.
## 11. Hızlı ad listesinden ad gizleme — 0.4.833 (9 Aralık 2026)

**Sorun:** hızlı ad listesi son 8 adı gösterir. `deneme 4` gibi deneme adları
listeyi doldurunca gerçek saha adları (`su sarnıcı`) düşüyordu.

**Çözüm:** her ad düğmesinin yanında küçük bir **×** var. Basınca o ad listeden
gizlenir ve bir daha düğme olmaz.

- `ui/device/recordNamePrompt.js`: `renderChoiceButtons` her adı sarmalayıcıya
  alır (ad düğmesi + `×`); `×` → `onHide(name, yeniGizliListe)` ve liste yeniden
  basılır. `recentRecordNameChoices(rows, { hidden })` gizli adı süzer
  (tr küçük harf — `DENEME 4` = `deneme 4`); **sınır süzgeçten SONRA** uygulanır,
  yani boşalan yeri bir sonraki (daha eski) ad alır.
- `ui/app/uiMemory.js`: `hiddenRecordNames` (arayüz belleği, localStorage
  `votex-ui-memory-v1`) · en çok 50 ad · ad başına 80 karakter · tekrar yok ·
  `rememberHiddenRecordName` tek yazma yolu.
- `ui/ui/deviceLink.js`: `fillRecordNameChoices(library?.recent, { hidden:
  hiddenRecordNames(), onHide: (name) => rememberHiddenRecordName(name) })`.
- `index.html` `#record-name-hint`: "Bir adı listeden gizlemek için yanındaki
  ×'e bas." (yalnız düğme varken görünür) · `ui/styles.css`
  `.record-name-choice-item` / `.record-name-choice-hide`.

**Gizleme adı SİLMEZ.** Adın tek deposu yine analiz notudur; gizleme yalnız
"bu ad önerilmesin" tercihidir. Kaydetme yolu (`saveDeckRecordingName`)
değişmedi.

**Ölçüm (birim):** `recordNamePrompt.test.js` 24/24 (4 yeni: gizli ad süzülür,
sınır sonra uygulanır, × gizler + yerine sonraki ad gelir + girdi dolmaz, gizli
liste pencereye gelince düğme yok) · `uiMemory.test.js` 58/58 (3 yeni: kırpma/
tekrar/sınır, kayıt yoksa boş, kalıcı yazma) · `linkWiring.test.js` 42/42
(bağlantı tek yol) · `npm run build` ✓.

**Gerçek koşum (paketlenmiş 0.4.833 ikilisi, WebView2 + gerçek fare):**
`npm run test:e2e:record-name-installed -- --binary=target/release/votex.exe`
→ **13/13 hüküm yeşil**.

- İlk pencere: 8 düğme `deneme 4 · deneme 3 · deneme 2 · deneme · kaya2 · kaya ·
  tunel · ev`.
- **Gerçek fareyle ×** `deneme 4` üzerinde: ad düştü, yerine `dükkan 1` geldi
  (yine 8 düğme) ve tercih depoya yazıldı (`["deneme 4"]`).
- Kayıt durdurulup yeniden başlatıldı → ikinci pencere: `deneme 3 · deneme 2 ·
  deneme · kaya2 · kaya · tunel · ev · dükkan 1` — **gizli ad YOK**.
- Kayıt yolu düğmesi ve pencere içi tıklama (yalnız girdi dolar, dış fark 0)
  hükümleri de yeşil kaldı.

Ekran: `kurulu-isim-hizli-gizle.png` (gizlemeden sonra, ×'ler ve ipucu satırı
görünür) · `kurulu-isim-hizli-ikinci.png` (ikinci açılış, gizli ad yok) — ikisi
de gözle doğrulandı. 0.4.833 kopyaları: `…-0833.png` / `…-0833.json`.

**Yayın:** `npm run ship -- patch` → **0.4.833** iki kanalda (ikili sha256
`17e51ffc…`, kanal doğrulaması "Güncelleme hazır · 0.4.832 → 0.4.833"). Setup
ÜRETİLMEDİ. Commit/push YOK.

**Sınır (bu tur):**
- Cihaz verisi yok: kayıt 0 bayt (kanalın gerçek cihaz turu hâlâ açık).
- Gizli liste MAKİNEYE özeldir (WebView2 profili/localStorage); başka makineye
  taşınmaz.
- Gizlenen adı geri getiren bir düğme YOK; tek geri dönüş yolu arayüz
  belleğini sıfırlamak (`clearUiMemory`, tüm tercihleri siler).
- §10'daki 0.4.832 kanıt dosyaları bu koşumla tazelendi; 0.4.832 değerleri §10
  metninde yazılıdır, 0.4.833 kopyaları yukarıdaki `-0833` dosyalarındadır.

## 12. "Kaydı başlat" katlama kapalıyken erişilebilir — 0.4.834 (9 Aralık 2026)

**Sorun (operatör, kurulu uygulama):** "Kaydı başlat" düğmesi kapalı
"OTURUM KAYDI" katlamasının içinde kalıyordu. Düğmenin kutusu vardı ama
boyanmıyordu; gerçek tıklama alttaki tarama kartına gidiyordu. Yani düğme
ekranda yoktu ve kayıt başlatılamıyordu.

**Kök neden:** düğme satırı `<details id="live-record-fold">` gövdesindeydi.
Kapalı `details` gövdesi boyanmaz (kutu ölçüsü kalır). `elementFromPoint`
kapalıyken `DIV#live-scan-next` döndürüyordu (§10'da ölçüldü). Vuruş alanı
kusuru DEĞİLDİ.

**Çözüm — düğme satırı katlamanın DIŞINA taşındı:**
- `index.html`: yeni `#live-record-controls` satırı, `<details>`in HEMEN
  ÖNÜNDE, her zaman görünür. İçinde `#btn-live-record-start` ve
  `#btn-live-record-stop` (kimlikler ve dinleyiciler değişmedi).
- Katlama (`#live-record-fold`) durur: özet satırı durumu tek satırda gösterir
  (`#live-record-fold-state`), gövdede uzun notlar/ayarlar kalır
  (`#live-record-status` katlama içinde). Durum metni hâlâ TEK kaynaktan gelir
  (`sessionRecord.recordStatusText`).
- Kilit: `ui/live/__tests__/liveClutterWiring.test.js` yeni test —
  iki düğme katlama gövdesinde OLAMAZ; `#live-record-controls` katlamadan
  ÖNCE gelir ve iki düğmeyi taşır.

**Ölçüm (birim):** `liveClutterWiring` 10/10 (1 yeni) · `livePanel` 119/119 ·
`recordRow` 14/14 · `recordingShortcuts` 12/12 · toplam 155/155.

**Gerçek koşum (paketlenmiş 0.4.834 ikilisi, WebView2 + gerçek fare):**
`npm run test:e2e:record-name-installed -- --binary=target/release/votex.exe`
→ **13/13 hüküm yeşil**. Sonda artık katlamayı AÇMAZ; kanıt kapalıyken toplanır.

- Katlama: önce kapalı, sonra kapalı — hiç açılmadı.
- Gerçek fare nişanı (79, 377): düğme 105×32 px, `elementFromPoint` →
  `BUTTON#btn-live-record-start`, `hitInside: true`.
- Kayıt başladı: `.bin` 435 → 436 (yeni `cihaz-ble-20261209-180323-476.bin`).
- İsim penceresi açıldı (440×277 px) ve en üstte; 8 hızlı ad düğmesi doğru
  sırada; tıklama yalnız girdiyi doldurdu (dış fark 0); × ile gizleme ve
  ikinci açılış hükümleri de yeşil.

Ekran: `reports/kayit/kurulu-isim-hizli-ad.png` — gözle doğrulandı:
"▶ KAYDI BAŞLAT" ve "DURDUR" düğmeleri kapalı "OTURUM KAYDI" satırının
ÜSTÜNDE görünür, isim penceresi açık. Ölçüm:
`reports/kayit/isim-hizli-secim-kurulu-0834.json`.

**Yayın:** 0.4.834 iki kanalda (ikili sha256 `76752ceb…`; kanal doğrulaması
"Güncelleme hazır · 0.4.833 → 0.4.834"). Setup ÜRETİLMEDİ. Commit/push YOK.

**Sınır (bu tur):**
- Kurulu `C:\Program Files\VOTEX\Votex.exe` hâlâ 0.4.832/0.4.833; güncelleme
  SİSTEM > Güncelleme ile insan adımıdır. Kanıt paketlenmiş 0.4.834 ikilisiyle
  alındı.
- Cihaz verisi yok: kayıt 0 bayt (kanalın gerçek cihaz turu hâlâ açık).
- Ekran CDP ile alındı; fare olayları gerçek CDP fare olayıdır, insan eli değil.

## 13. Klavye yolu — Tab, odak halkası, Escape, Enter (0.4.836, 10 Aralık 2026)

**Soru (operatör):** "İsim penceresinde fare dışındaki yolu ölç: Tab sırası,
görünür odak halkası, Escape ve Enter davranışı kurulu uygulamada doğru mu?"

**Sonda:** `scripts/isimKlavyeKuruluProbe.mjs` ·
`npm run test:e2e:record-name-keyboard` (`-- --binary=<yol>`). Tuşlar GERÇEK
CDP tuş olayıdır (`Input.dispatchKeyEvent`); `el.click()` kestirmesi yok.
Sonda izole `%APPDATA%` kullanır, kayıtları sabit bağla aynalar. 8 hüküm.
Uygulama yoksa `⏭️ atlandı: …` yazar ve 0 ile döner.

### Ölçüm — kurulu 0.4.835 (düzeltmeden ÖNCE): 5/8

| Hüküm | Sonuç | Kanıt |
| --- | --- | --- |
| Pencere açılınca odak girdide | ✅ | `document.activeElement` → `record-name-input` |
| Tab sırası ve pencere dışına çıkmama | ❌ | 19 durak; **16 kez dışarı** (`btn-lang-tr`, `btn-launch-dta`, `vr-btn`, `recording-name` …) |
| Her durakta görünür odak halkası | ❌ | Kaydet/Hayır: `outline 0.8px auto` var ama `clip-path` KIRPIYOR |
| Shift+Tab geri sarar | ❌ | Girdiden `btn-recording-name-save`e (pencere dışı) |
| Escape kapatır, tarih-saat yazar | ✅ | `09.12.2026 23:46` |
| Enter yazılan adı kaydeder | ✅ | `klavye kaya` |

Ham ölçüm: `reports/kayit/isim-klavye-kurulu-0835.json` (kırmızı önce).

### Kök neden ve çözüm

1. **Odak tuzağı yoktu.** `openRecordNameDialog` yalnız `Escape` ve girdideki
   `Enter` tuşunu dinliyordu; Tab tarayıcının varsayılan sırasına gidiyor,
   modal açıkken arkadaki panel gezilebiliyordu.
   Çözüm (`ui/device/recordNamePrompt.js`): `tabTargets()` sırayı kurar —
   **girdi → her ad düğmesi + × → Kaydet → Hayır → başa döner**; Tab ve
   Shift+Tab `preventDefault` edilir, odak listede tutulur. Sıra her Tab'da
   yeniden kurulur (× listeyi değiştirebilir). `Array.from(box.children)`
   ŞART: gerçek DOM'da `children` HTMLCollection'dır, dizi değildir. İlk
   düzeltme bu yüzden ad düğmelerini atladı; sonda yakaladı (19 beklenen,
   görülen yalnız girdi/Kaydet/Hayır).
2. **Odak halkası kırpılıyordu.** `button.mil` `clip-path` taşır; tarayıcının
   çizdiği dış halka bu kırpmayla görünmez oluyordu.
   Çözüm (`ui/styles.css`): girdi ve ad düğmeleri
   `outline: 2px solid #3ec8ff`; Kaydet/Hayır `box-shadow: inset 0 0 0 2px #3ec8ff`
   (iç halka clip-path ile kesilmez).
3. **Escape ve Enter zaten doğruydu.** Escape her odakta pencereyi kapatıp
   tarih-saat adını yazar; Enter girdide yazılan adı kaydeder. Bu iki yol
   DEĞİŞMEDİ; ölçüm onları yeşil buldu.

### Ölçüm — düzeltilmiş ve yayınlanmış 0.4.836: 8/8

`npm run test:e2e:record-name-keyboard -- --binary=Votex.exe` → çıkış 0.

- Kanal sürümü 0.4.836 · ikili sha256 `a83cda1dbc1f…`.
- Odak pencere açılınca `record-name-input`.
- **Tab: 19 durak, 0 kez dışarı**, sıra beklenenle birebir; son duraktan
  sonra girdiye döner.
- **19/19 durakta görünür halka** (girdi + 16 ad/× düğmesi + Kaydet + Hayır).
- Shift+Tab girdiden `btn-record-name-skip` (Hayır).
- Escape → pencere kapandı, depoya `10.12.2026 00:24` yazıldı.
- Enter → pencere kapandı, depoya `klavye kaya` yazıldı.

Ham ölçüm: `reports/kayit/isim-klavye-kurulu.json` (+ yeşil kopya
`…-0836.json`) · ekran: `reports/kayit/kurulu-isim-klavye-odak.png` (gözle:
girdide mavi halka, pencere başlığı "Kayda isim ver", 8 ad düğmesi).

### Birim testleri

- `ui/device/recordNamePrompt.test.js` **27/27** (3 yeni: tam Tab zinciri ve
  başa dönüş, ad düğmesi yokken girdi→Kaydet→Hayır döngüsü, düğme
  odağındayken Escape).
- `scripts/isimKlavyeKuruluProbe.test.js` **15/15**: sağlıklı ölçüm 8/8; her
  kırmızı olgu (kanal baytı, Vite, ilk odak, sıra kayması, dışarı çıkma,
  halka, Shift+Tab, Escape adı, Enter adı) YALNIZ kendi hükmünü düşürür;
  atlama kuralı, npm betiği ve odak halkası CSS'i kilitli.
- Tam paket (ship kapısı): **6 524 geçti · 77 atlandı**; `npm run build` ✓.

**Yayın:** 0.4.836 iki kanalda (ikili `a83cda1d…`); kanal doğrulaması
"Güncel (0.4.836)" ve "Güncelleme hazır · 0.4.835 → 0.4.836". Setup
ÜRETİLMEDİ. Commit/push YOK.

**Sınır (bu tur):**
- Kurulu `C:\Program Files\VOTEX\Votex.exe` hâlâ **0.4.835**; yeni klavye
  düzeltmesi ona SİSTEM > Güncelleme ile insan adımında gelir. 8/8 kanıtı
  yayınlanan 0.4.836 ikilisiyle alındı.
- Tuş olayları CDP tuş olayıdır (insan eli değil); ekran CDP ile alındı.
- Cihaz verisi yok: kayıt 0 bayt.

## 14. Hızlı ad düğmeleri tek satırda — 0.4.837 (10 Aralık 2026)

**Kusur (ölçüldü):** pencere 440 px genişken 8 hızlı ad düğmesi (her biri ad +
×) `flex-wrap: wrap` yüzünden **7+1** olarak iki satıra sarıyordu; ikinci satırda
tek düğme kalıyordu.

**Çözüm (`ui/styles.css`):**

- `.record-name-choices` → `flex-wrap: nowrap` + `overflow-x: auto` +
  `scrollbar-width: thin`; odak halkası kırpılmasın diye 4 px iç boşluk.
- `.record-name-choice-item` ve `.record-name-choice` → `flex: 0 0 auto`
  (düğmeler sıkışmaz); `.record-name-choice` → `white-space: nowrap`.
- Panel genişliği, ad sayısı ve gizleme kuralı **değişmedi**. Taşan kısım
  yatay kaydırmayla gelir; Tab ile odak düğmeye gelince tarayıcı onu görünür
  alana kaydırır.

**Ölçüm (paketlenmiş 0.4.837 ikilisi, `npm run test:e2e:record-name-keyboard
-- --binary=target/release/votex.exe`):**

- Hızlı ad: **8 düğme · 1 satır** · satır içeriği **711 px**, görünen alan
  **410 px** · `flex-wrap nowrap`.
- Klavye hükümleri **8/8 yeşil**: Tab 19 durak / 0 dışarı, 19/19 görünür halka,
  Shift+Tab → Hayır, Escape tarih-saat (`10.12.2026 01:16`), Enter
  `klavye kaya`.
- Ekranlar: `reports/kayit/kurulu-isim-tek-satir.png` (satır başı, ilk 5 ad +
  kaydırma çubuğu) ve `reports/kayit/kurulu-isim-tek-satir-son.png` (satır
  sonu, kalan adlar aynı satırda). Gözle doğrulandı.
- Ham ölçüm: `reports/kayit/isim-klavye-kurulu.json` (+ kopyalar
  `…-0837.json`, `…-0838.json`). Son koşum 0.4.838 ikilisiyle aynı sayıları
  verdi: 8 düğme · 1 satır · 711/410 px · 8/8 hüküm yeşil, çıkış 0.
- `npm run test:e2e:record-name-keyboard.test` kilidi 16/16 · `git diff
  --check` temiz.

**Birim testleri:** `scripts/isimKlavyeKuruluProbe.test.js` **16/16** (yeni
kilit: `.record-name-choices` bloğu `nowrap` + `overflow-x: auto` taşır,
`wrap` taşımaz) · `ui/device/recordNamePrompt.test.js` 27/27.

**Yayın:** 0.4.837 iki kanalda (ikili `1d254ce9…`); setup ÜRETİLMEDİ.
Commit/push YOK.

**Sınır:** satır kaydırmalıdır — 8 ad 440 px'e yazı boyutu küçültülmeden
sığmaz; ekranlar CDP ile alındı (insan eli değil). Kurulu
`C:\Program Files\VOTEX\Votex.exe` bu sürümü SİSTEM > Güncelleme ile alır.
