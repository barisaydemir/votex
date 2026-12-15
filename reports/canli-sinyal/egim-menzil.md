# Eğim açısından hedef menzili — kurulabilir mi?

<!-- AUTO:s0 -->
> Bu rapor bir ÖLÇÜMDÜR. Üretim davranışı, menzil metni ve sıcak/soğuk kuralı
> DEĞİŞMEDİ; aday model yalnız burada koşar ve doğrulanmadığı için üretime
> ALINMADI.

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Aday model: `d = Δh · tan α` (α = eğim, Δh = hedefin sensör altındaki dikey uzaklığı)
- Eğim kaynağı: sütun 1-3 yerçekimi üçlüsü · `acos(uz)` = `Tilt::from_accel` (mag_signal.rs:315) = panel `pitchDeg`
- İvme kapısı: |‖g‖ − medyan| ≤ %15 (Rust `DEFAULT_ACCEL_TOLERANCE_RATIO`, mag_signal.rs:62)
- Ölçüm: 2026-12-13T13:09:35.600Z
<!-- /AUTO:s0 -->

## Etiket denetimi

<!-- AUTO:s1 -->
**1146** JSON dosyası: 0 kayda bağlı etiket · 0 bozuk · 2 kaydı yok · 1 sınanan küme dışında (limit) · 1143 kayıt yan dosyası (etiket değil).

**Kaydı yok:**
- `votex-kare-20261104-180156.json`
- `votex-kare-20261104-191712.json`

**Sınanan küme dışında (kayıt var, bu tur ölçülmedi):**
- `cihaz-ble-20261201-134112-160.json` — kayıt `cihaz-ble-20261201-134112-160.bin`
<!-- /AUTO:s1 -->

## Kayıtlar

<!-- AUTO:s2 -->
| kayıt | satır | eğim örneği | medyan α | p10–p90 | adım σ | ‖g‖ medyan | kapı geçen | Δh için gereken (1 m) | bağıl hata ~ | model derinliği |
|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 586 | 586 | 52,3° | 52,1–52,5 | 0,1° | 1055 | %100 | 0,77 m | %1 | — |
| cihaz-ble-20261213-113046-968.bin | 3372 | 3372 | 51,3° | 51,1–51,6 | 0,1° | 1055 | %100 | 0,8 m | %0 | 2,98–5,95 m |
| cihaz-ble-20261213-113017-489.bin | 538 | 538 | 52,4° | 52,2–52,6 | 0,1° | 1055 | %100 | 0,77 m | %1 | 0,83–4,71 m |
| cihaz-ble-20261213-113003-037.bin | 125 | 125 | 52,4° | 52,2–52,6 | 0,1° | 1055 | %100 | 0,77 m | %0 | — |
| cihaz-ble-20261213-112934-253.bin | 540 | 540 | 52,4° | 52,2–52,6 | 0,1° | 1055 | %100 | 0,77 m | %1 | — |
| cihaz-ble-20261213-112913-743.bin | 319 | 319 | 52,2° | 35,5–55,8 | 0,6° | 1054 | %100 | 0,78 m | %2 | — |
| cihaz-ble-20261213-112821-968.bin | 948 | 948 | 55,1° | 50,7–55,3 | 0,1° | 1055 | %100 | 0,7 m | %1 | — |
| cihaz-ble-20261213-112731-290.bin | 941 | 941 | 55,1° | 55–55,3 | 0,1° | 1055 | %100 | 0,7 m | %1 | — |
| cihaz-ble-20261213-112521-694.bin | 2299 | 2299 | 55,1° | 54,9–55,3 | 0,1° | 1055 | %100 | 0,7 m | %1 | — |
| cihaz-ble-20261213-112219-043.bin | 3429 | 3429 | 55,1° | 55–55,3 | 0,1° | 1055 | %100 | 0,7 m | %0 | — |
| cihaz-ble-20261213-112218-569.bin | 9 | 9 | 55,1° | 55,1–55,2 | 0,1° | 1054 | %100 | 0,7 m | %0 | — |
| cihaz-ble-20261213-112156-093.bin | 86 | 86 | 55,1° | 55–55,3 | 0,1° | 1055 | %100 | 0,7 m | %0 | — |
<!-- /AUTO:s2 -->

## Etiket karşılaştırması (d_model = Δh · tan α)

<!-- AUTO:s3 -->
Hiçbir kayıtta etiket yok — hiçbir satırda sayı UYDURULMADI.
Değerlendirilebilir etiketli kayıt yok.
Nişansız (kalibrasyon) kol yok — hata modelden mi açı ölçümünden mi geldiği ayrılamaz.

| kayıt | Δh (m) | α (°, nişansızda ölçer/kayıt) | d_model (m) | d_tape (m) | bağıl hata | durum |
|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | — | 52,3° | — | — | — | etiket yok |
| cihaz-ble-20261213-113046-968.bin | — | 51,3° | — | — | — | etiket yok |
| cihaz-ble-20261213-113017-489.bin | — | 52,4° | — | — | — | etiket yok |
| cihaz-ble-20261213-113003-037.bin | — | 52,4° | — | — | — | etiket yok |
| cihaz-ble-20261213-112934-253.bin | — | 52,4° | — | — | — | etiket yok |
| cihaz-ble-20261213-112913-743.bin | — | 52,2° | — | — | — | etiket yok |
| cihaz-ble-20261213-112821-968.bin | — | 55,1° | — | — | — | etiket yok |
| cihaz-ble-20261213-112731-290.bin | — | 55,1° | — | — | — | etiket yok |
| cihaz-ble-20261213-112521-694.bin | — | 55,1° | — | — | — | etiket yok |
| cihaz-ble-20261213-112219-043.bin | — | 55,1° | — | — | — | etiket yok |
| cihaz-ble-20261213-112218-569.bin | — | 55,1° | — | — | — | etiket yok |
| cihaz-ble-20261213-112156-093.bin | — | 55,1° | — | — | — | etiket yok |
<!-- /AUTO:s3 -->

## Duyarlılık (ölçülen adım σ ile)

<!-- AUTO:s4 -->
Havuz medyanı: eğim **53,8°** · adım σ **0,1°** · ivme kapısını geçen **%100**.
Açı hatası menzile `σd/d = σα / (sinα·cosα)` olarak geçer — tan() türevi.

| α | bağıl hata | Δh = 1 m ise menzil |
|---|---|---|
| 15° | %1,0 | 0,27 m |
| 30° | %0,6 | 0,58 m |
| 45° | %0,5 | 1 m |
| 60° | %0,6 | 1,73 m |
| 75° | %1,0 | 3,73 m |
<!-- /AUTO:s4 -->

## Modelin istediği ölçümler

<!-- AUTO:s5 -->
| girdi | mevcut kayıtta var mı | neden gerekli |
|---|---|---|
| α (eğim) | **var** — sütun 1-3, ivme kapısıyla | huzmenin düşeyden sapması |
| Δh (dikey baz) | **yok** — sensör yüksekliği ölçülmüyor; hedef derinliği modelden | menzilin ölçeği tamamen buna bağlı (1:1) |
| huzme nişanı | **yok** — operatör niyeti veride yok | hedef huzme üzerinde değilse denklem yanlış |
| referans menzil | **yok** — kayıtlarda etiket yok | mutlak doğruluk sınanamaz |
| nişansız kalibrasyon kolu | **yok** — ölçerli (30/45/60°) kayıt yok | α ile d mekanik bağlı değil: model hatası açı hatasından ayrılır |
<!-- /AUTO:s5 -->

## Bulgular (ölçülen)

<!-- AUTO:s6 -->
- Eğim GERÇEKTEN ölçülüyor: 12 kayıtta ivme kapısını geçen oran medyanı %100,
  ‖g‖ 1055 (kayıtlar arası sabit).
- Açı GÜRÜLTÜSÜ küçük: adım σ medyanı 0,1° → 45°'de ~%0 bağıl hata.
  Yani engel açı ölçümünün gürültüsü DEĞİL.
- **10/12 kayıtta eğim sabit** (p10–p90 ≤ 2°): açı hedefe göre değişmiyor,
  montaj açısı gibi davranıyor. Sabit açı hedefin mesafesini taşımaz — model için gereken "hedefe dönme" bilgisi bu kayıtlarda YOK.
- Δh adayı tek kaynak model derinliği: 2 kayıtta tespit derinliği medyanı 2,85 (1,72–3,98); bu bir MODEL çıktısıdır, ölçülmüş dikey baz değildir.
- Derinliğin KAYIT İÇİ yayılımı menzile 1:1 geçiyor: medyan eğimde (53,8°) 0,83 m → 1,13 m, 5,95 m → 8,12 m.
- Nişansız kol YOK: ölçerli (30/45/60°) kayıt gelince hata model ↔ açı ölçümü olarak ayrılır.
<!-- /AUTO:s6 -->

## Hüküm

<!-- AUTO:s7 -->
- **ÜRETİME ALINMADI.** 12 kayıtta eğim ölçüldü; modelin iki girdisi  (Δh, nişan) hiçbir yerde ölçülmüyor ve kayıtlarda referans menzil yok.
- Sensörün eğimi tek başına yön/koni verir, MESAFE vermez: `d = Δh·tanα` denkleminde Δh
  bilinmiyorsa menzil de bilinmiyor (Δh hatası menzile 1:1 geçer).
- Sahada kurulabilmesi için gereken asgari yeni ölçüm: **sensörün yerden yüksekliği**
  (sabit baz) + hedefin huzme üzerinde olduğunu doğrulayan bir nişan (ör. en güçlü
  sinyal yönü) + en az birkaç ETİKETLİ mesafe (şerit metre) kaydı. Ölçüm adımları:
  `reports/canli-sinyal/saha-olcumu-protokolu.md`.
<!-- /AUTO:s7 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s8 -->
- Kayıtlar 12 kanal cihazın ham satırlarıdır; huzme nişanı, sensör yüksekliği ve
  gerçek mesafe kayda girmez — bu yüzden model kendi verisiyle sınanamaz.
- Eğim "yerçekimi baskın" varsayımıyla okunur; hızlı sallamada Rust kapısı ölçümü
  reddeder, burada da kapı geçen oran raporlanır.
- Bu rapor menzil, konum ya da metre iddiası ÜRETMEZ.
<!-- /AUTO:s8 -->
