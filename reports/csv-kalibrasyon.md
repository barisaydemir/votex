# CSV sekmesi kontrolleri → hibrit obje bulma · otomatik kalibrasyon incelemesi

Tarih: 2026-10-22 · sürüm: **0.4.369** · ölçüm: arşiv (51 vaka / 14 tekil görüntü) + kod sözleşmesi

Sorulan: “CSV sekmesindeki bir sürü kontrol çubuğu var; bunlar hibrit sekmesindeki
obje bulunmasını etkiliyor — otomatik bir kalibrasyon yapılamaz mı?”

Kısa cevap: **o çubukların çoğu hibrit obje bulmayı ETKİLEMİYOR** (yalnız CSV
sekmesinin kendi 2D/3D katmanını etkiliyor); hibriti etkileyen tek CSV çubuğu
“Havuz boyutu” ve o da yalnız çerçeve yedeği olarak. Otomatik kalibrasyon zaten
kısmen var (veri profilinden seçim + öğrenme + hassasiyet çubuğu) ve eksik olan
yer “eşik seçmek” değil, **hangi ayarın hangi yüzeyi etkilediğini görünür kılmak**.

---

## 1. Ölçülen sözleşme: hangi çubuk neyi etkiliyor

Kanıt: `index.html` (kontroller) + `ui/ui/csvPanel.js` (dinleyiciler) +
`ui/hybrid/unifiedPanel.js` (hibrit girdileri). Dinleyici satırları parantez içinde.

| Kontrol (id) | Neyi değiştiriyor | Hibrit objeyi etkiliyor mu? |
|---|---|---|
| Havuz boyutu `csv-pool-size` (2072) | CSV katmanı normalizasyonu **+ hibrit metraj çerçevesinin YEDEĞİ** | **Dolaylı** — yalnız EN/BOY boş **ve** veri sınırları metre kanıtlı değilse (`unifiedPanel.poolFrameValue` → `resolveHybridFrame`) |
| Sığdırma payı `csv-fit` (2205), Otomatik kutu `csv-auto-box` (2218) | CSV 3B kutusunun ölçüsü | Hayır |
| Nokta boyutu `csv-point-size` (2230) | Yalnız nokta sprite boyu | Hayır |
| Yer altı filtresi `csv-underground-filter` (2097) | CSV ısı haritası/katman süzgeci | Hayır |
| Derinlik dilimi `csv-depth-slice` (2134) · dilim oynatma | CSV katmanında tek bant | Hayır |
| Dilim sayısı `csv-slice-count` (2148) | **CSV dilim raporu** (`analyzeDepthSlices`) + katman | Hayır |
| Tespit eşiği `csv-threshold` (2193) · Min güç `csv-min-strength` (2197) | CSV dilim raporu + CSV katmanındaki JS tespitleri | Hayır |
| Grid çözünürlüğü `csv-grid-res` (2250) | CSV katmanı ızgarası | Hayır |
| Anomali σ `csv-sigma` (2047) · eşik alt/üst | CSV ısı haritası eşikleri | Hayır |

**Hibrit obje bulmayı gerçekten belirleyenler** (`unifiedPanel.handleStart` → `runUnifiedAnalysis`):

1. **Yapı hassasiyeti** `unified-sensitivity-slider` → `shared/sensitivity.json`
   (eşleşme toleransı, min hücre alanı, `confirmedZ`/`confirmedConf`) — hem tespit
   kümesini hem kademeyi bu belirler.
2. **CSV desteği** `unified-csv-weight` (füzyon ağırlığı).
3. **Çapraz doğrulama eşikleri** `cv-match-dist` / `cv-depth-diff` / `cv-magnetic-diff`.
4. **Metraj çerçevesi EN × BOY** `unified-frame-width/-length` → obje ölçüsü, şekil
   bandı (`objectShape.classifyObjectShape`), sınıf kararı hep buradan.
5. Toprak profili.

Yani “CSV’de ayar oynattım, hibritte objeler değişti” gözlemi **iki ayrı yüzeyin
karışmasından** doğuyor: CSV katmanı (3B’de kendi yapıları, dilim raporu) ile
HİBRİT listesi aynı görsel dilde çiziliyor, ama ayrı karar zincirleri.

---

## 2. Otomatik kalibrasyon: bugün ne var, ne yok

### Var

| Parça | Ne yapıyor | Kanıt |
|---|---|---|
| `applyCsvAutoTune` | CSV yüklenince **dilim sayısı, tespit eşiği, min güç, σ**'yı veri profilinden seçer (SNR, yoğunluk, boşluk oranı, alan) | `ui/ui/autoTunePanel.js:105`, `csvPanel.js:563` |
| `computeSuggestions` kuralları | 10 parametre için açıklamalı kural + 45 sn “kullanıcı ezdi” öğrenmesi (profil parmak izi başına) | `ui/hybrid/autoTune.js` |
| ⚡ AUTO kartı | Aynı önerileri **gerekçesiyle** gösterip uygular (hassasiyet + CSV ağırlığı dâhil) | `autoTunePanel.runAutoTune` |
| Hassasiyet → kademe | Çubuk tespit kümesini değil kademeyi canlı taşır; ONAYLI sınırı çubuktan muaf | `ui/hybrid/sensitivity.js`, `tierFilter.js` |
| Metal eşik kalibrasyonu | `npm run metal:calibrate` arşivden AUC ölçer; **AUC < 0.75 ise `--apply` REDDEDER** (uydurma eşik yazmaz) | `scripts/metalCalibration.mjs:53` |

### Yok / eksik

1. **Hibrit için otomatik kalibrasyon yok.** CSV tarafı kendi 4 parametresini
   seçiyor; hibritin eşleşme toleransı/min alanı yalnız operatörün hassasiyet
   çubuğundan geliyor. AUTO kartı bir öneri veriyor ama analiz akışında kendiliğinden
   uygulanmıyor.
2. **Elle yapılan CSV ayarı sonraki dosyada sessizce ezilir.** Öğrenme kaydı profil
   parmak izine bağlı (`density/snr/gap/area` kovaları — `dataProfiler.hashProfile`);
   farklı profildeki yeni dosya yeni anahtar üretir, kural kazanır. Operatörün
   “ayar tutturmaya çalışması” bu yüzden sonuç vermiyor.
3. **Hiçbir yerde “bu çubuk hibriti etkiler / etkilemez” yazmıyor.** Kalibrasyon
   döngüsü kurulamıyor çünkü operatör hangi çubuğun hangi sonucu oynattığını
   ekrandan göremiyor.
4. **Etiket (ground truth) yok.** Otomatik kalibrasyon ancak ölçülebilir bir hedef
   varsa anlamlı: “kaç obje doğru” bilgisi arşivde yok. Bu yüzden yapılabilecek şey
   eşik uydurmak değil, **veri istatistiğinden ölçek/eşik türetmek** (bugün yapılan)
   ve **ayrışmayan eşiği reddetmek** (metal kalibrasyonunun yaptığı).

---

## 3. Bu turda ölçülen metal bulgusu (operatör: “değerli metalde oksitlenmiş metal oldu”)

`VOTEX_ARCHIVE_DIR=… cargo test --lib archive_metal_class_is_stable -- --ignored`

| Ölçüm | Sonuç |
|---|---|
| Arşiv | 14 tekil görüntü · saklanan (eski motor) **36** metal |
| Yeni motorda **kapı öncesi** | **28** metal (8 kayıt eski motorda vardı, yeni hat aynı görüntüde üretmiyor) |
| 0.4.367 kapısı | **28 → 10**: **18 metal silindi**; hepsi `hostKind = tunnel` |
| 0.4.369 (bu tur) | **28 metal korunuyor**; **9'u “bağımsız (host yok)”**, 19'u hâlâ host'lu |
| Eşleşen 26 metalde morfoloji değişimi | **0** |
| Motor etiketi “Değerli metal” | saklanan **2** → yeni **3** (değerli → oksitlenmiş **tek vaka yok**) |
| 93 arşiv metalinde sınıf dağılımı | diffuse 68 → oksitlenmiş · compact 14 → oksitlenmiş · core_halo 11 → değerli · **0 çelişki** |

Yani arşivde **precious → oxidized sınıf dönüşümü yok**. Görünen değişim iki şeyden:

- **Kayıt düşmesi (0.4.369'da düzeltildi):** tüneli duvar kanıtı olmadığı için düşen
  metal, host'u kalmadığı için listeden tamamen çıkıyordu (18/28). Arşivdeki
  `1792420398-b167e` vakasında 3 metalin 3'ü, `1791730872-7d8df7` vakasında 9 metalin
  2'si bu yolla gitti. Artık metal **silinmiyor**: host iddiası düşer, ölçülen ayak izi
  (rx/ry + metraj) korunur, satır “bağımsız (host yok)” der. İLK BAĞ kuralı değişmedi —
  hiç host bulamayan kırmızı hâlâ "yapı değildir" diye listelenmez.
- **Host etiketi çiftlenmesi (0.4.368'de düzeltildi):** host yeniden çözülünce
  `stamp_intersect_label` eskisinin üstüne yazıyordu → “Demir ve Oksitlenme ·
  tünel içi · room içi”. Ölçüldü: 9 eşleşen metalin **8'inde** çift host; düzeltmeden
  sonra **3** (kalan 3 gerçek host değişimi). Tek etiket, tek host kuralı testle kilitli
  (`reattached_metal_carries_only_one_host_suffix`).

Ayrıca aynı metal iki yüzeyde **farklı sözcükle** yazılıyor:
CSV/INTEL listesi motor etiketini (`Demir veya Bakır` · `Değerli metal`),
HİBRİT satırı bizim sınıfı (`oksitlenmiş taban metal` · `değerli metal olasılığı`).
İkisi aynı morfolojiden türüyor ama metin tek kaynaktan gelmiyor — operatörün
“biri değerli, öbürü oksitlenmiş” okuması buradan doğabilir.

---

## 4. Öneri (sırayla)

1. **Görünürlük (en ucuz, en çok kazanç):** her CSV çubuğunun yanına hangi yüzeyi
   etkilediğini yazan küçük bir rozet (`yalnız CSV` / `HİBRİT çerçeve`). Ayarın
   sonucu görünmüyorsa kalibrasyon da tartışılamaz.
2. **Hibrit için veri-tabanlı başlangıç:** dosya profilinden (SNR, yoğunluk, boşluk)
   hassasiyet çubuğu için bir **öneri** hesapla ve CSV ağırlığı gibi analiz öncesi
   kartta göster — otomatik uygulama değil, gerekçeli öneri (operatör kararı kalsın).
3. **Elle ayarın kilidi:** bir çubuğu operatör elle değiştirdiğinde o parametre
   “elle sabitlendi” işaretlensin ve otonom seçim onu **ezmesin** (şu an profil
   değişince eziliyor).
4. **Metal kararı (uygulandı):** host'u geri çekilen metal ölçülen ayak iziyle
   “bağımsız kırmızı anomali” olarak listede kalıyor; ilk bağda host bulamayan
   kırmızı yine “yapı değildir” diye listelenmiyor. Değişiklik testle kilitli
   (`production_gate_keeps_metal_with_measured_footprint_when_host_retracted`,
   `production_gate_reattaches_metal_to_remaining_room`).
5. Sınıf sözlüğü tek kaynağa inince (motor etiketi ↔ bizim sınıf) CSV ve HİBRİT
   satırları aynı sözcüğü yazar; “değerli ↔ oksitlenmiş” çelişkisi okunamaz hâle gelir.

---

## 5. Bağımsız kırmızı — sunum (0.4.370)

Kayıt 0.4.369'da korunuyordu ama **görünüm** hâlâ host'lu metal gibiydi:
aynı `METAL` etiketi, aynı dolu gövde, sayaçta aynı "metal" kovası. Bu tur
yalnız sunum katmanı değişti (motor/ölçüm aynı):

| Yüzey | Host'lu metal | Bağımsız kırmızı |
|---|---|---|
| Liste etiketi | `METAL` | `BAĞIMSIZ KIRMIZI ANOMALİ` |
| Liste satır dili | düz satır | `obj-row-independent`: kesikli üst çizgi + kırmızı sol şerit |
| Sayım | `N metal` | `M bağımsız` (metalin hemen ardında: "2 metal · 2 bağımsız") |
| Kart | Tür/Metal/Ölçü… | ek **Bağ** alanı: "host yok … ayak izi rx/ry'den ölçüldü, yapı sayılmaz" |
| 3B gövde | dolu çekirdek (+hale) | **açık tel kabuk** + 6 yaylı **kesikli** taban halkası; sürekli halka çizilmez |
| 3B ölçü | sınıfın gövdesi | tel kabuk/halka ÖLÇÜLEN ayak izine oturur (bbox = w × l) |

Karar tek yerde: `objectSummary.isIndependentRedAnomaly` (`geometry.method =
red_orphan_measured`; eski kayıtta `insideChamber === false` + boş host). Sınıf
metni DEĞİŞMEZ ("oksitlenmiş taban metal" kalır) — bu bir sınıf dönüşümü değil,
bağ/sunum ayrımıdır. Sahne bayrağı `elicStructures` → `det.independent`, gövde
a `structureMeshes.buildMetal` okur; panel yalnız sınıfı basar.

Ölçüm: `objectSummary.test.js` (5), `objectListScope.test.js` (1 — GERÇEK panel
HTML'i, sınıf + "1 metal · 1 bağımsız"), `elicStructures.test.js` (1 — sahne
bayrağı), `objectShapes.test.js` (2 — tel kabuk/kesikli halka, bbox = ölçü,
sahnede sürekli halka YOK). Tam JS paketi **2231 test** geçti.

### Eski DTA 3B görüntüleyicisi (0.4.371)

Aynı dil `ui/viewer/builders/metal.js` içine de taşındı. Host'suz metal önceden
kapalı küre + glow'du; artık `buildIndependentAnomalyShell` **açık tel kabuk +
6 yaylı kesikli elips taban halkası** çiziyor ve glow eklenmiyor. Karar viewer'da
YENİDEN yazılmadı: `makeMetal` `objectSummary.isIndependentRedAnomaly`i okur
(HİBRİT listesiyle tek kaynak).

| Durum | DTA 3B'de gövde |
|---|---|
| `red_orphan_measured` (host geri çekildi) | açık tel kabuk + kesikli halka, hale yok |
| host'lu (`shaft`/`tunnel`/`room`/`tomb`) | eski gövde (silindir/plume/dolu kutu), ayrı dil YOK |
| eski kayıt, host alanları yok | bağımsız SAYILMAZ — eski küre kalır (kanıt yok) |

Ölçü esnetilmiyor: tel kabuk birim ikosahedronun kendi bbox'ından ölçekleniyor,
halka elips (w × l); ölçüldü bbox **1.2 × 0.6 × 0.9 m** (w · h · l). Ölçüm:
`ui/viewer/builders/metalIndependent.test.js` (4 — gövde/ayak izi, ÜRETİM
`makeMetal` yolu, host'lu kayıt ayrı, eski kayıt bağımsız değil). Tam JS paketi
**2235 test** geçti.

---

### Yeniden üretim

```bash
# metal sınıfı kararlılığı + kapı öncesi/sonrası metal sayısı (arşiv gerekir)
VOTEX_ARCHIVE_DIR="$APPDATA/Votex/archive" \
  cargo test --manifest-path src-tauri/Cargo.toml --lib archive_metal_class_is_stable -- --ignored --nocapture

# metal eşik kalibrasyonu (yazmaz, ölçer)
npm run metal:calibrate
```
