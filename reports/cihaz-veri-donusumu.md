# Cihazdan gelen veriyi programa uygun hâle getirme — mevcut hat, sınırlar, plan

Tarih: 21 Ekim 2026 · Durum: **inceleme raporu** (kod değişikliği yapılmadı)
Kapsam: `ui/device/*` · `ui/live/*` · `ui/ui/deviceLink.js` · `src-tauri/src/{serial_link,bt_link,session_record,legacy_mag_json}`

---

## 1. Kısa cevap

Cihaz verisi bugün **zaten tek bir dönüşüm hattından** geçiyor ve hattın çıktısı programın kendi
şemasıdır: `metadata + scan.columns/data` (Legacy3DMag JSON). Yani "çevirme" işi bitmiş değil ama
**iskeleti var** — eksik olan üç şey: **birim/ölçek sözleşmesi**, **ikili (binary) protokol çözücüsü**
ve **zaman/kalibrasyon**.

Cihaz bugün ne gönderirse göndersin şu beş adım koşuyor:

```
ham bayt (BLE / COM)
  → çerçeveleme        (frameSplitter: satır · bitişik JSON · sabit kayıt boyu · pencere)
  → alan envanteri     (frameProfile: hangi alan, sayı mı metin mi, aralık, tekrar)
  → rol eşleme         (fieldRoles + fieldRoleSuggest: px→x_coords, x→bx …)
  → şema dönüşümü      (btStream.buildLegacyJsonFromMessages → Legacy JSON)
  → analiz             (legacyDikPanel.analyzeLegacyContent → Rust motoru → 3B/2D/rapor)
```

Aynı satırlardan iki tüketici daha besleniyor: **canlı 2D ısı haritası** (`legacyRowsToHeatPoints`) ve
**HİBRİT veri ızgarası** (`deviceMeterPoints` → `legacyRowsToMeterPoints`). Üçü de aynı dönüşüm
fonksiyonlarını okur; ikinci bir sözlük/ölçek kuralı yok.

---

## 2. Bugünkü hat, adım adım (kod kanıtıyla)

### 2.1 Taşıma — Rust "aptal" kalıyor
- BLE (`bt_link.rs`) ve SPP/COM (`serial_link.rs`) **ham baytı** okur ve base64 olarak `bt-data`
  olayıyla UI'a basar (`serial_link.rs:435`, `bt_link.rs:660`). Protokol bilgisi Rust'ta **yok**.
- Durum/olay adları ortak: `bt-data`, `bt-link`. Taşıma ayrımı yalnız `transport: "ble" | "serial"`
  alanında. Bu bilinçli bir karar (tasarım: `docs/superpowers/specs/2026-10-18-cihaz-com-baglanti-design.md`).
- Oturum kaydı **ham baytı geldiği anda** diske yazar (`session_record.rs`) + `.meta.json`; yeniden
  oynatmada aynı hattan geçer (`liveStream.pointsFromRecordingBase64`, `livePanel` cihazın kayıtlı
  rol eşlemesini verir).

### 2.2 Çerçeveleme — `ui/device/frameSplitter.js`
Kip kendi öğrenilir, üç kanıt sırayla:

| Kip | Kanıt | Not |
|---|---|---|
| `line` | akışta `\n` / `\r\n` / `\r` | en yaygın cihaz biçimi |
| `json` | ilk anlamlı bayt `{` / `[` | bitişik JSON belgeleri tek tek çıkarılır |
| `fixed` | otokorelasyonla tekrar eden kayıt boyu (4–256 bayt) | sabit uzunluklu ikili kayıt |
| `chunk` | 4096 bayta kadar boy bulunamazsa 64 baytlık pencere | panel "ayırıcı öğrenilemedi" der |

Sessiz yutma yok: `droppedBytes`, `pendingBytes`, `learnFailed` sayılır ve panelde yazılır.

### 2.3 Alan envanteri — `ui/device/frameProfile.js`
Her alan için **ölçülen** envanter: kaç kez geldi, sayı/metin, min–max, ilk/son değer, kaç farklı
değer, kaç yukarı/aşağı/aynı adım. Başlık adayı ancak bir sonraki aynı genişlikte sayısal satırla
onaylanırsa başlık olur ("cihaz hazır" cümlesi alan adına dönüşmez). Çözülemeyen satır
`garbageLines` olarak **sayılır**, gizlenmez. İkili çerçevede alan adı **uydurulmaz** — yalnız boy
ve hex örnek yazılır.

### 2.4 Rol eşleme — `ui/device/fieldRoles.js` + `fieldRoleSuggest.js`
Programın istediği kanonik adlar `FIELD_ROLES`tadır:

| Rol | Kanonik sütun | Zorunlu |
|---|---|---|
| Konum X | `x_coords` | ✅ |
| Konum Y | `y_coords` | ✅ |
| Manyetik Bx / By / Bz | `bx` / `by` / `bz` | ✅ |
| Ölçüm değeri | `value` | — |

- Eşleme **cihaz anahtarıyla** saklanır (`serial:COM5`, `ble:Cihaz`); kimliksiz eşleme saklanmaz.
- **Yarım eşleme uygulanmaz**: zorunlu rollerden biri eksikse sütunlar olduğu gibi kalır ve panel
  eksiği adıyla söyler (`applyFieldRoles` → `ok:false`).
- Öneri motoru ölçülen sinyalden konuşur (tekrar oranı, yön değişimi, ad ipucu); kanıt yetmezse rol
  boş kalır, uydurma atama yok.

### 2.5 Şema dönüşümü — `ui/device/btStream.js`
- `collectLegacyRows`: belge (`scan`/`table`), nesne kayıtları ve dizi satırları tek tabloya indirir;
  sütun yoksa satır genişliğinden standart Legacy dizilimi ya da `col_i` üretir.
- `buildLegacyJsonFromMessages` çıktısı **programın kendi şeması**:

```json
{
  "metadata": { "device_code": "Legacy3DMagDevice", "date": "…", "x_meters": 4.0, "y_meters": 5.0 },
  "scan": { "columns": ["x_coords","y_coords","bx","by","bz"], "data": [[…]] },
  "segment_ranges": [[0,30],[30,60]]
}
```

- Varsayılan sütun çözümü (`resolveLegacyFieldColumns`) Rust `parse_outer_and_table` ile **aynı**
  kuralları uygular: `bx/by/bz` takma adları yoksa `x/y/z` manyetik sayılır; konum sütunu yoksa
  **tahmin üretilmez** (`null` → nokta yok).
- Tek dönüşüm noktası: `legacyRowToMeterPoint` → `{x, y, magnetic: hypot(bx,by,bz)}`. Isı haritası
  piksel ölçeğine, HİBRİT ızgarası metreye buradan bakar.

### 2.6 Analiz ve sonrası
`analyzeLegacyContent` → Rust motoru (`legacy_mag_json`) → normalize → 3B şekiller + sol liste + 2D
saha haritası + saha raporu + arşiv kaydı. Yeni girdi temizliği 0.4.354'te tek sözleşmeye bağlandı
(`ui/app/analysisContract.js`).

---

## 3. Bugünkü sınırlar (hepsi kodda kanıtlı)

| # | Sınır | Kanıt / etki |
|---|---|---|
| 1 | **Birim/ölçek yok** — x/y "metre" varsayılıyor | `parse.rs:199-200`: `x_meters.unwrap_or(0.0).max(0.1)` → alan ölçüsü girilmezse sahne **10 cm × 10 cm** olur; mm/cm/sayım gönderen cihazda tüm ölçüler yanlış |
| 2 | **İkili protokol çözülemez** | `frameProfile` ikili çerçevede yalnız boy/hex sayar ("alan adı yok"); offset/tip/endian bilgisi hiç yok |
| 3 | **Rol seti dar** | `FIELD_ROLES`: 5 zorunlu + `value`. Zaman (`t`), derinlik/konum Z, sıcaklık, kalite, pil yok |
| 4 | **Zaman yok** | Zaman damgası okunmadığı için örnekleme hızı, kayıt boşluğu, drift ölçülemiyor; "bu tarama ne kadar sürdü" yalnız duvar saatiyle |
| 5 | **Kalibrasyon yok** | Sensör bias/eksen dönüşü uygulanmıyor; ham B değerleri doğrudan analize giriyor |
| 6 | **Eksen/oryantasyon sözleşmesi yok** | Hangi eksen hangi yöne (+/−), X/Y takası yalnız ad ipucuyla; cihaz ters bağlanırsa harita aynalanır |
| 7 | **Sessiz satır kaybı (Rust)** | `parse_scan_table`: `filter_map(row.as_array())` — yanlış genişlikte satır sessizce düşer, sayı raporlanmaz |
| 8 | **Dönüşüm raporu yok** | JS'te `legacyRowToMeterPoint` NaN satırı atlar; kaç satırın neden atıldığı yazılmaz (`buildLegacyJsonFromMessages` yalnız `pointCount` verir) |
| 9 | **Cihaz → CSV VERİ köprüsü yok** | Cihaz akışı Legacy hattına gider; CSV VERİ sekmesi yalnız dosya içe aktarır. Aynı veriyi CSV tarafının dilim/ısı analizine sokmak için dışa aktarma yok |
| 10 | **Matris/geçiş bilgisi cihazdan gelmiyor** | `segment_ranges` yalnız cihaz belgesi taşıyorsa geçer; yoksa `detectScanPasses` nokta sırasından çıkarır (uydurmuyor, ama cihaz söylese daha güçlü) |

Bugünkü test kapsamı bu katmanların çoğunu kilitliyor: `ui/device` + `ui/live` = **20 dosya, 285 test**
(çerçeveleme, profil, rol eşleme/öneri, JSON şeması, kayıt oynatma, bağlantı sağlığı).

---

## 4. Öneri: "Cihaz Profili" sözleşmesi (tek dosya, tek dönüşüm)

Sorun tek tek yamalarla değil, **cihazın kendi tanımıyla** çözülür. Bugünkü `deviceFieldRoles`
(sadece rol→alan adı) genişletilir; paralel bir depo açılmaz.

```json
{
  "id": "legacy3dmag-spp",
  "label": "Legacy3DMag (SPP)",
  "match": { "transport": "serial", "name": "COM5" },
  "framing": { "mode": "line", "terminator": "\n" },
  "fields": [
    { "name": "px", "role": "x_pos", "unit": "cm", "scale": 0.01, "offset": 0 },
    { "name": "py", "role": "y_pos", "unit": "cm", "scale": 0.01, "offset": 0 },
    { "name": "x",  "role": "bx", "unit": "nT", "scale": 1, "offset": 0 },
    { "name": "y",  "role": "by", "unit": "nT", "scale": 1, "offset": 0 },
    { "name": "z",  "role": "bz", "unit": "nT", "scale": 1, "offset": 0 },
    { "name": "t",  "role": "t",  "unit": "ms" }
  ],
  "field": { "widthM": 4.0, "lengthM": 5.0, "origin": "top-left", "invert": { "x": false, "y": true } },
  "calibration": { "bx": { "offset": 0.0, "gain": 1.0 }, "by": { "offset": 0.0, "gain": 1.0 } },
  "binary": { "recordSize": 0, "endian": "little", "layout": [] }
}
```

Yeni saf modül: **`ui/device/deviceProfile.js`**

- `normaliseDeviceProfile(json)` — şema doğrulama; bilinmeyen rol/alan/eksik birim reddedilir.
- `profileFieldMap(profile)` — `fieldRoles` eşlemesini **üretir** (tek depo: mevcut
  `deviceFieldRoles` kaydı bunun içine taşınır, ikinci bir eşleme yazılmaz).
- `convertRow(row, map, profile)` — `value * scale + offset`, eksen işareti, X/Y takası, `|B|`.
  Bugünkü `legacyRowToMeterPoint` bunun **yerine** geçer (kopya değil, genişletme).
- `conversionReport(rows, { map, profile })` — `rowsIn`, `pointsOut`, `dropped[]` (neden:
  eksik alan, NaN, aralık dışı, zaman geri), `rateHz`, `unitsGuessed`.
- `binaryLayout(profile)` — `DataView` ile offset/tip/endian çözümü; `frameSplitter`in öğrendiği
  kayıt boyu profille **eşleşmezse** dönüşüm yapılmaz ve sebep yazılır.

Akış (değişen tek yer zincirin başı ve sonu):

```
bt-data → frameSplitter → profile (binary ise layout) → convertRow → buildLegacyJsonFromMessages
                                                                  ↘ conversionReport → panel satırı
```

Birim kanıtı için ölçüt, CSV tarafında zaten kurulu olan mantığın kardeşi olur
(`ui/hybrid/csvUnits.js`): eş-yarıçaplı/ızgara adımı gibi **ölçülen** kanıt varsa birim önerilir,
yoksa "birim" yazılır ve **metre iddia edilmez**. `x_meters` 0.1 varsayılanı yerine: profil alan
ölçüsü yoksa panel "alan ölçüsü girilmedi — ölçek belirsiz" uyarısı verir (sessiz 10 cm sahne yok).

---

## 5. Yol haritası (küçükten büyüğe)

### Faz 1 — Ölçek ve dürüstlük (en yüksek getiri, en az risk)
- `deviceScale` (profilin birim/scale alanı): sütun → metre dönüşümü; `x_meters`/`y_meters`
  metadata'sına **gerçekten** yazılması (bugün yalnız panel girdisi).
- `conversionReport`: kaç satır geldi, kaç nokta çıktı, kaç satır neden düştü — panelde tek satır.
- `parse_scan_table`'daki sessiz satır kaybını say (Rust tarafında `dropped` döndür).
- Test: birim (m/cm/mm/sayım) × düşen satır × boş alan ölçüsü senaryoları; canlı DOM'da uyarı satırı.

### Faz 2 — Profil dosyası
- `shared/deviceProfiles/<id>.json` + panelde "Profili kaydet / yükle"; cihaz anahtarıyla eşleme.
- Öneri motoru (`fieldRoleSuggest`) profili **önerir**, operatör onaylar (karar operatörde kalır).
- Test: şema doğrulama, eksik zorunlu alan, yanlış birim, kayıt/yükleme turu.

### Faz 3 — İkili çözücü
- `binaryDecoder` (DataView, offset/tip/endian, ölçek/offset) + `frameSplitter` boyuyla eşleşme kapısı.
- **Golden dosyalar**: gerçek cihazdan alınmış ham döküm (`session_record` çıktısı) → beklenen nokta
  tablosu. Bu, "protokolü bildiğimizi" iddia etmenin tek dürüst yolu.

### Faz 4 — Zaman, kalibrasyon, CSV köprüsü
- `t` rolü → örnekleme hızı, boşluk, süre; raporda "tarama 6 dk 12 s · 18.4 Hz".
- Eksen bias/gain kalibrasyonu (profilde saklanır) + ters eksen işareti.
- Cihaz akışını `loadDataFiles` ile CSV VERİ sekmesine aktarma (aynı analiz + HİBRİT füzyonu).

---

## 6. Kabul ölçütleri (nasıl "oldu" deriz)

1. Gerçek bir cihaz kaydı (≥ 10 000 satır) profille dönüştürülüp analize giriyor; **düşen satır sayısı
   ve nedeni** panelde yazıyor, 0 ise 0.
2. Alan ölçüsü yokken program **uyarıyor**; 10 cm'lik uydurma sahne üretmiyor.
3. Aynı kayıt iki farklı birimde (cm / m) aynı metre sonucunu veriyor (ölçek testi).
4. İkili protokolde: kayıt boyu profille uyuşmazsa dönüşüm **reddediliyor** ve sebep yazılıyor.
5. `ui/device` testleri + yeni golden testler yeşil; mevcut 285 test bozulmuyor.

---

## 7. Senden gereken (raporu kesinleştirmek için)

- Cihazın **marka/modeli** ve taşıma (BLE mi, COM/SPP mi, baud).
- Cihazın gönderdiği **bir örnek satır** (ya da 10–20 satırlık ham döküm): paneldeki
  "Ham döküm" → "Dosyaya kaydet" çıktısı yeterli.
- Koordinatların **birimi** (mm/cm/m/sayım) ve alanın gerçek **en × boy** ölçüsü.
- Varsa cihazın kendi kılavuzundaki protokol/çerçeve tanımı.

Bunlar gelmeden yapılacak en doğru iş **Faz 1**dir: birim/ölçek dürüstlüğü ve dönüşüm raporu —
cihaz protokolü ne olursa olsun her hatta yarar sağlar.
