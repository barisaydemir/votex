# Tünel denetimi — duvarsız kurtarma adayları (0.4.365 → 0.4.366)

Komut (normal test koşumunda ÇALIŞMAZ, `#[ignore]`):

```bash
VOTEX_ARCHIVE_DIR="$APPDATA/Votex/archive" \
  cargo test --manifest-path src-tauri/Cargo.toml --lib \
  archive_audit -- --ignored --nocapture
```

Yöntem: arşivdeki görüntüler (`source.jpg` + `meta.json`) ÜRETİM yolundan
(`surface::colormap_to_surface_scaled` → `extract_validated`) yeniden analiz edilir.
VPE motoru çevrimdışı → yerel yedek (legacy); arşiv de aynı yolla üretilmişti.
"Eski" = arşivdeki `surface.json` (önceki motor), "yeni" = bu koşum.

> **Düzeltme (0.4.366):** arşivde 51 vaka var ama yalnız **14 tekil görüntü** —
> 36 vaka aynı dosyanın farklı hassasiyetle tekrarı. Önceki rapordaki "50 vaka"
> sayıları mükerrer dosyalarla şişmişti; aşağıdaki tablolar SHA-256 ile
> tekilleştirilmiştir. 0.4.365 sürüm notundaki 173 → 83 sayıları da bu yüzden
> **vaka** sayısıdır, tekil görüntü değil.

## Sonuç (14 tekil görüntü)

| Ölçüm | Arşiv (eski motor) | 0.4.365 kapısı | 0.4.366 (yeşil hat çıktı) | 0.4.367 (duvar halkası) |
|---|---|---|---|---|
| Tünel kaydı | 50 | 21 | 14 | **4** |
| En az bir tünelli görüntü | 13 / 14 | 8 / 14 | 7 / 14 | **3 / 14** |
| Duvar desteği sıfır tünel | 15 | **0** | **0** | **0** |
| "Koridor düzensiz" etiketli | 22 | 11 | 4 | **0** |
| Arayüzde **TÜNEL** görünen | — | 10 · 6 görüntü | 10 · 6 görüntü | **4 · 3 görüntü** |
| Yeşil hat kaynaklı tünel | 7 | 7 | **0** | **0** |

Arayüzde TÜNEL = duvar/zar desteği ölçülmüş **ve** motor "düzensiz" demiyor
(`objectSummary.tunnelSupport`). Kalan 4 "düzensiz" kayıt KORİDOR ADAYI olarak
listelenir, tünel sayımına girmez.

Kalan 4 tünelin ilk gerekçesi: `score:tunnel` 2 · `score:tomb` 1 · `score:shaft` 1 —
hepsi duvar/zar destekli ve motorun etiketiyle düzenli.

## Kurallar

1. **Duvarsız tünel üretilmez** (0.4.365): `validate::require_measured_support`
   (`evidence.wall_support > 0`), tek çağrı yeri `extract_validated` →
   `validate::drop_unsupported_tunnels` (host'u düşen metal yeniden çözülür,
   sayaçlar güncellenir). Uydurma destek sabitleri (`0.35`) kaldırıldı.
2. **Yeşil hat tünel kanıtı değildir** (0.4.366): tek ince açık çizgi duvar çifti,
   genişlik ve yükseklik ölçmez; yükseklik çizgi gücünden türetiliyordu. Ölçüm
   [reports/green-line/latest.md](../green-line/latest.md). Segment çıkarımı oda
   zarf desteği için korunur.
3. **Tünelin duvar desteği yalnız duvarlardan gelir** (0.4.367): halka ölçümü
   yeşil hat cue'larını da duvar sayıyordu. Ölçüldü: vuruşların 170/184'ü yeşil
   hat, yalnız 12'si mavi boşluğa komşu; yeşil hat çıkarılınca ayırt edicilik
   AUC 0,80 → 0,57. Ayrıntı [reports/wall-ring/latest.md](../wall-ring/latest.md).

## Operatörün iki vakası

| Vaka | Arşiv | Yeni |
|---|---|---|
| `1792420398-b167e` ("ers bahçe") | 3 tünel | **0** |
| `1792420319-372139` | 1 tünel | **0** |

## 0.4.373 — operatör bilgisi: beyaz çizgi DUVARDIR

Operatör: "duvar deteği zaten ben verdim; tünel de geri gelsin — renk geçişleri,
beyaz çizgiler yapı duvarının manyetik yansımasıdır." Yani 0.4.366'nın varsayımı
("tek ince çizgi duvar çifti ölçmez" ⇒ `wall_support = 0`) saha bilgisiyle
çelişiyor: çizginin ÖLÇÜLEN gücü duvarın kendisidir.

Değişen tek şey kanıtın kaynağı ve arayüz sınıfıdır (geometri aynı kalır):

1. `structures/build.rs` → `build_tunnel_from_green_line`: `wall_support =
   seg.strength` (pikselden ölçülen güç; uydurma sabit yok). Üretim kapısı
   (`require_measured_support`) bu kaydı artık düşürmüyor.
2. `ui/hybrid/objectSummary.js` → `tunnelSupport`: sınıf **yalnız duvar
   kanıtına** bakar. Motor "Koridor düzensiz (%30)" dese de kayıt **TÜNEL**'dir;
   düzensizlik gerekçe metninde yazılır (sınıfı düşürmez — biçim ölçüsü,
   duvarın yokluğu değil).
3. `surface/mod.rs` smoke testi tersine çevrildi: yeşil zemin + düz beyaz çizgi
   artık **tünel** üretir (destek > 0, gerekçe `green_line`).

### Ölçüm (aynı 14 tekil görüntü, üretim yolu)

| Ölçüm | 0.4.367 | **0.4.373** |
|---|---|---|
| Tünel kaydı | 4 | **11** |
| Tünelli görüntü | 3 / 14 | **6 / 14** |
| Yeşil hat kaynaklı tünel | 0 | **7** |
| Duvar desteği sıfır tünel | 0 | **0** |
| Arayüzde **TÜNEL** görünen | 4 · 3 görüntü | **11 · 6 görüntü** |
| "düzensiz" etiketli (artık sınıf düşürmüyor) | 0 | 7 |

Kalan tünellerin ilk gerekçesi: `green_line` 7 · `score:tunnel` 2 ·
`score:tomb` 1 · `score:shaft` 1. Yeşil hat tünellerinin 7'si de odadan
bağımsız (oda içinde/kenarında 0) — yani hakim tünellerin host'u değil.

Sınır (dürüstlük): çizgi tünellerinin **yüksekliği/genişliği çizgiden
TÜRETİLİR** (`height` güçten, `width` 1.35 m bandı). Bu ölçüm değil, tahmindir;
kanıt yalnızca duvarın varlığıdır. Geometriyi "ölçüldü" diye sunma.

## 0.4.374 — geometri ölçümden geliyor (genişlik + yükseklik)

Operatör isteği: "çizgiden üretilen tünelin genişliğini çizgi kalınlığından
GERÇEKTEN ölç; 1.35 m bandını ve güçten türetilen yüksekliği ölçümle değiştir."

### Ne ölçülüyor

1. **Kalınlık** (`WallCue.thickness_px`, yeni): ipucu pikselinden çizgiye DİK
yönde kesintisiz "çizgi pikseli" (beyaz/açık yeşil) koşusu; iki yön toplanır.
Paralel yön (tarama izi) ölçüye girmez. Segment kalınlığı = üye noktaların
ortalaması (ölçülemeyen nokta 0'dır ve ortalamaya girmez).
2. **Genişlik** = `thickness_px ÷ piksel ölçeği` (px/m = görüntü genişliği ÷
harita EN). Piksel ölçeği yoksa ya da kalınlık ölçülemediyse tünel kaydı
ÜRETİLMEZ — uydurma genişlik yazılmaz. Eski `1.35 m` bandı kaldırıldı.
3. **Renk bandı** (`WallCue.band_min/band_max`, yeni): aynı dik koşudaki
piksellerin renk değerlerinin alt/üst ucu. Segmentte ortalaması alınır.
4. **Yükseklik** = bant uçlarının derinliği: güçlü uç → tavan (`crown`), zayıf uç
→ taban (`floor`); yükseklik farklarıdır. Tek bir güç değerinden türetme YOK.
Bant aralığı yoksa (`band_min == band_max`) yükseklik iddia EDİLMEZ:
`height_m = 0`, gerekçe `height:unmeasured`.

### Ölçüm (aynı 14 tekil arşiv görüntüsü, üretim yolu)

| Tünel | Genişlik | Yükseklik | Etiket |
|---|---|---|---|
| 1 | 2,21 m | 0,90 m | Koridor düzensiz (%18) |
| 2 | 1,25 m | 2,74 m | Koridor düzensiz (%30) |
| 3 | 1,51 m | 3,35 m | Koridor düzensiz (%25) |
| 4 | 0,82 m | 0,90 m | Koridor düzensiz (%30) |
| 5 | 1,11 m | 1,91 m | Koridor düzensiz (%29) |
| 6 | 1,40 m | 3,34 m | Koridor düzensiz (%26) |
| 7 | 1,60 m | 3,71 m | Koridor düzensiz (%21) |

Ölçülen aralık: genişlik **0,82–2,21 m**, yükseklik **0,90–3,71 m** — koridor
ölçeğinde makul. Tünel sayısı 11 (aynı), tünelli harita 6/14, arayüzde TÜNEL 11.

> Önceki tahminim ("6 px ≈ 8 cm") audit'in ESKİ kalınlık fonksiyonundan
geliyordu (parlaklık eşiği ≥120, her yönde en çok 6 px). Üretim yolu artık
çizgi piksellerini renk sınıfına göre sayıyor ve iki yönü topluyor → gerçek
kalınlık daha büyük, genişlikler koridor ölçeğinde.

## Sıradaki soru

Aynı kirlenme **oda/mezar/şaft** yolunda duruyor (bu turda kapsam dışı): oda duvar
desteği hâlâ yeşil hat cue'larından beslenebilir. Bir sonraki dürüst adım o.
