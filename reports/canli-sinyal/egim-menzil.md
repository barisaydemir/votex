# Eğim açısından hedef menzili — kurulabilir mi?

> Bu rapor bir ÖLÇÜMDÜR. Üretim davranışı, menzil metni ve sıcak/soğuk kuralı
> DEĞİŞMEDİ; aday model yalnız burada koşar ve doğrulanmadığı için üretime
> ALINMADI.

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Aday model: `d = Δh · tan α` (α = eğim, Δh = hedefin sensör altındaki dikey uzaklığı)
- Eğim kaynağı: sütun 1-3 yerçekimi üçlüsü · `acos(uz)` = `Tilt::from_accel` (mag_signal.rs:315) = panel `pitchDeg`
- İvme kapısı: |‖g‖ − medyan| ≤ %15 (Rust `DEFAULT_ACCEL_TOLERANCE_RATIO`, mag_signal.rs:62)
- Ölçüm: 2026-11-28T12:06:07.143Z

## Etiket denetimi

**242** JSON dosyası: 0 kayda bağlı etiket · 0 bozuk · 2 kaydı yok · 0 sınanan küme dışında (limit) · 240 kayıt yan dosyası (etiket değil).

**Kaydı yok:**
- `votex-kare-20261104-180156.json`
- `votex-kare-20261104-191712.json`

## Kayıtlar

| kayıt | satır | eğim örneği | medyan α | p10–p90 | adım σ | ‖g‖ medyan | kapı geçen | Δh için gereken (1 m) | bağıl hata ~ | model derinliği |
|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261128-120210-311.bin | 4093 | 4093 | 58,8° | 25,7–67,8 | 0,2° | 1053 | %99 | 0,61 m | %1 | — |
| cihaz-ble-20261127-151525-354.bin | 6548 | 6548 | 11,7° | 6,4–25,8 | 0,6° | 1038 | %99 | 4,83 m | %5 | 2,08–4,74 m |
| cihaz-ble-20261127-151212-022.bin | 3088 | 3088 | 18,3° | 9,3–50,4 | 0,5° | 1041 | %100 | 3,03 m | %3 | 5,34–6,67 m |
| cihaz-ble-20261127-150532-917.bin | 5042 | 5042 | 57,9° | 47,9–60,6 | 0,5° | 1045 | %100 | 0,63 m | %2 | 6,8–6,8 m |
| cihaz-ble-20261127-150116-670.bin | 3532 | 3532 | 41,2° | 24,6–88 | 0,6° | 1041 | %99 | 1,14 m | %2 | 2,74–3,16 m |
| cihaz-ble-20261127-103759-626.bin | 1264 | 1264 | 60,2° | 52,6–73,3 | 0,2° | 1048 | %100 | 0,57 m | %1 | 0,62–6,23 m |
| cihaz-ble-20261127-103612-715.bin | 1867 | 1867 | 60,2° | 60–60,5 | 0,2° | 1048 | %100 | 0,57 m | %1 | 0,72–4,06 m |
| cihaz-ble-20261127-102625-056.bin | 7241 | 7241 | 59,1° | 14,5–60,4 | 0,2° | 1047 | %100 | 0,6 m | %1 | 1,84–4,69 m |
| cihaz-ble-20261127-091601-320.bin | 1316 | 1316 | 60,2° | 60–61,5 | 0,1° | 1049 | %100 | 0,57 m | %1 | 2,05–3,22 m |
| cihaz-ble-20261127-090522-464.bin | 1836 | 1836 | 60,1° | 59,9–60,3 | 0,1° | 1049 | %100 | 0,57 m | %1 | 0,38–5,21 m |
| cihaz-ble-20261127-090200-189.bin | 1761 | 1761 | 60,1° | 59,9–60,3 | 0,1° | 1050 | %100 | 0,57 m | %1 | 0,28–2,76 m |
| cihaz-ble-20261127-090033-771.bin | 936 | 936 | 60,1° | 59,9–60,3 | 0,1° | 1050 | %100 | 0,57 m | %1 | 2,7–7,53 m |
| cihaz-ble-20261127-085809-146.bin | 2557 | 2557 | 60,1° | 59,9–60,3 | 0,1° | 1049 | %100 | 0,57 m | %1 | 0,27–2,46 m |
| cihaz-ble-20261127-085426-260.bin | 2078 | 2078 | 60,1° | 59,9–60,3 | 0,1° | 1050 | %100 | 0,57 m | %1 | 1,16–5,02 m |

## Etiket karşılaştırması (d_model = Δh · tan α)

Hiçbir kayıtta etiket yok — hiçbir satırda sayı UYDURULMADI.
Değerlendirilebilir etiketli kayıt yok.
Nişansız (kalibrasyon) kol yok — hata modelden mi açı ölçümünden mi geldiği ayrılamaz.

| kayıt | Δh (m) | α (°, nişansızda ölçer/kayıt) | d_model (m) | d_tape (m) | bağıl hata | durum |
|---|---|---|---|---|---|---|
| cihaz-ble-20261128-120210-311.bin | — | 58,8° | — | — | — | etiket yok |
| cihaz-ble-20261127-151525-354.bin | — | 11,7° | — | — | — | etiket yok |
| cihaz-ble-20261127-151212-022.bin | — | 18,3° | — | — | — | etiket yok |
| cihaz-ble-20261127-150532-917.bin | — | 57,9° | — | — | — | etiket yok |
| cihaz-ble-20261127-150116-670.bin | — | 41,2° | — | — | — | etiket yok |
| cihaz-ble-20261127-103759-626.bin | — | 60,2° | — | — | — | etiket yok |
| cihaz-ble-20261127-103612-715.bin | — | 60,2° | — | — | — | etiket yok |
| cihaz-ble-20261127-102625-056.bin | — | 59,1° | — | — | — | etiket yok |
| cihaz-ble-20261127-091601-320.bin | — | 60,2° | — | — | — | etiket yok |
| cihaz-ble-20261127-090522-464.bin | — | 60,1° | — | — | — | etiket yok |
| cihaz-ble-20261127-090200-189.bin | — | 60,1° | — | — | — | etiket yok |
| cihaz-ble-20261127-090033-771.bin | — | 60,1° | — | — | — | etiket yok |
| cihaz-ble-20261127-085809-146.bin | — | 60,1° | — | — | — | etiket yok |
| cihaz-ble-20261127-085426-260.bin | — | 60,1° | — | — | — | etiket yok |

## Duyarlılık (ölçülen adım σ ile)

Havuz medyanı: eğim **60,1°** · adım σ **0,2°** · ivme kapısını geçen **%100**.
Açı hatası menzile `σd/d = σα / (sinα·cosα)` olarak geçer — tan() türevi.

| α | bağıl hata | Δh = 1 m ise menzil |
|---|---|---|
| 15° | %1,1 | 0,27 m |
| 30° | %0,6 | 0,58 m |
| 45° | %0,5 | 1 m |
| 60° | %0,6 | 1,73 m |
| 75° | %1,1 | 3,73 m |

## Modelin istediği ölçümler

| girdi | mevcut kayıtta var mı | neden gerekli |
|---|---|---|
| α (eğim) | **var** — sütun 1-3, ivme kapısıyla | huzmenin düşeyden sapması |
| Δh (dikey baz) | **yok** — sensör yüksekliği ölçülmüyor; hedef derinliği modelden | menzilin ölçeği tamamen buna bağlı (1:1) |
| huzme nişanı | **yok** — operatör niyeti veride yok | hedef huzme üzerinde değilse denklem yanlış |
| referans menzil | **yok** — kayıtlarda etiket yok | mutlak doğruluk sınanamaz |
| nişansız kalibrasyon kolu | **yok** — ölçerli (30/45/60°) kayıt yok | α ile d mekanik bağlı değil: model hatası açı hatasından ayrılır |

## Bulgular (ölçülen)

- Eğim GERÇEKTEN ölçülüyor: 14 kayıtta ivme kapısını geçen oran medyanı %100,
  ‖g‖ 1049 (kayıtlar arası sabit).
- Açı GÜRÜLTÜSÜ küçük: adım σ medyanı 0,2° → 45°'de ~%1 bağıl hata.
  Yani engel açı ölçümünün gürültüsü DEĞİL.
- **7/14 kayıtta eğim sabit** (p10–p90 ≤ 2°): açı hedefe göre değişmiyor,
  montaj açısı gibi davranıyor. Sabit açı hedefin mesafesini taşımaz — model için gereken "hedefe dönme" bilgisi bu kayıtlarda YOK.
- Δh adayı tek kaynak model derinliği: 13 kayıtta tespit derinliği medyanı 2,62 (1,84–7,53); bu bir MODEL çıktısıdır, ölçülmüş dikey baz değildir.
- Derinliğin KAYIT İÇİ yayılımı menzile 1:1 geçiyor: medyan eğimde (60,1°) 0,27 m → 0,47 m, 7,53 m → 13,09 m.
- Nişansız kol YOK: ölçerli (30/45/60°) kayıt gelince hata model ↔ açı ölçümü olarak ayrılır.

## Hüküm

- **ÜRETİME ALINMADI.** 14 kayıtta eğim ölçüldü; modelin iki girdisi  (Δh, nişan) hiçbir yerde ölçülmüyor ve kayıtlarda referans menzil yok.
- Sensörün eğimi tek başına yön/koni verir, MESAFE vermez: `d = Δh·tanα` denkleminde Δh
  bilinmiyorsa menzil de bilinmiyor (Δh hatası menzile 1:1 geçer).
- Sahada kurulabilmesi için gereken asgari yeni ölçüm: **sensörün yerden yüksekliği**
  (sabit baz) + hedefin huzme üzerinde olduğunu doğrulayan bir nişan (ör. en güçlü
  sinyal yönü) + en az birkaç ETİKETLİ mesafe (şerit metre) kaydı. Ölçüm adımları:
  `reports/canli-sinyal/saha-olcumu-protokolu.md`.

## Sınırlar (hüküm değil)

- Kayıtlar 12 kanal cihazın ham satırlarıdır; huzme nişanı, sensör yüksekliği ve
  gerçek mesafe kayda girmez — bu yüzden model kendi verisiyle sınanamaz.
- Eğim "yerçekimi baskın" varsayımıyla okunur; hızlı sallamada Rust kapısı ölçümü
  reddeder, burada da kapı geçen oran raporlanır.
- Bu rapor menzil, konum ya da metre iddiası ÜRETMEZ.
