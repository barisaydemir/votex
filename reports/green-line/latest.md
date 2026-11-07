# Yeşil hat ölçümü — tünel kanıtı mı, tarama izi mi? (0.4.366)

> **0.4.373'te DEĞİŞTİ.** Operatör: "renk geçişleri, beyaz çizgiler yapı duvarının
> manyetik yansımasıdır." Bu yüzden çizginin ölçülen gücü yeniden duvar desteği
> sayılıyor (`structures/build.rs`) ve üretim kapısı yeşil hat tünellerini
> üretiyor. Aşağıdaki ölçüm **tarihsel kayıttır** (o günkü varsayımla yapıldı:
> "gerçek duvar = mavi boşluğa komşu cue"); sonuç tablosu ve etkileri
> [tunnel-audit](../tunnel-audit/latest.md) raporunun 0.4.373 bölümünde
> güncellendi.

Komut (normal test koşumunda ÇALIŞMAZ, `#[ignore]`):

```bash
VOTEX_ARCHIVE_DIR="$APPDATA/Votex/archive" \
  cargo test --manifest-path src-tauri/Cargo.toml --lib \
  green_line_audit -- --ignored --nocapture
```

Yöntem: arşivdeki görüntüler `clean_elic_screenshot` → `detect_wall_cues` →
`extract_green_line_segments` üretim yolundan geçirilir; her segmentin **kalınlığı**,
**rengi**, **kenar payı**, **açısı** ve **tekrarı** ölçülür. Görüntüler SHA-256 ile
tekilleştirilir (arşivde 51 vaka **14 tekil görüntü**; 36 vaka aynı dosyanın tekrarı —
tekrarlar sayılırsa istatistik şişer).

## Sonuç

| Ölçüm | Değer |
|---|---|
| Tekil görüntü | 14 |
| Yeşil segment bulunan görüntü | 7 |
| Segment | 15 (medyan uzunluk 0.13 normalize) |
| Görüntü kenarında (ilk/son %6) | **6 / 15** |
| Aynı konumda ≥3 farklı görüntüde tekrar | **0** |
| Yeşil hat ortalama kalınlığı | ~6 px (duvar cue ~1,3 px) |
| Yeşil cue rengi | rgb(113,174,121) ± 71 |

**Yorum (ölçülen):**

1. Yeşil hat **tekrar eden bir arayüz/tarama çizgisi DEĞİL** — 14 tekil görüntüde
   aynı normalize konumda tekrar eden segment yok (önceki "17× tekrar" bulgusu
   arşivdeki mükerrer dosyalardan geliyordu, tekilleştirince sıfırlandı).
2. Segmentlerin **%40'ı görüntünün kenarında** (x≈0.02, y≈0.07/0.98) — çerçeve ve
   renk şeridi bölgesi; bunlar saha içeriği değil.
3. Yeşil hat **tek ince açık çizgidir**: duvar çifti, genişlik veya yükseklik
   ölçmez. `build_tunnel_from_green_line` tünel yüksekliğini çizgi gücünden
   TÜRETİYOR, genişliği 1.35 m'ye kırpıyordu — yani geometri uydurmaydı.

## Karar

Yeşil hat **tünel kanıtı olmaktan çıkarıldı** (`wall_support: 0`): tek çizgi duvar
ölçümü değildir, aynı türden bir uydurma kanıttır. Segment çıkarımı **korunuyor**
(oda zarf desteği `green_line_tunnel_support` yerinde kalır); yalnız tünel iddiası
üretmiyor.

Ölçülen etki (aynı 14 tekil görüntü, üretim yolu):

| | Önce (0.4.365) | Sonra (0.4.366) |
|---|---|---|
| Tünel kaydı | 21 | **14** |
| Tünelli görüntü | 8 / 14 | 7 / 14 |
| Yeşil hat kaynaklı tünel | 7 | **0** |
| Arayüzde TÜNEL görünen | 10 · 6 görüntü | **10 · 6 görüntü** (değişmedi) |

Arayüzde görünen sayının değişmemesi beklenen sonuç: yeşil hat tünellerinin hepsi
motorun kendi etiketiyle **"Koridor düzensiz"**di ve zaten KORİDOR ADAYI olarak
listeleniyordu. Kalan 10 görünür tünel duvar/zar desteği **ölçülmüş** kayıtlar
(`score:tunnel` 6, `rewrite:red_interior_host` 4).

## Kanıt görüntüleri

- [1792420221-4931db kırpma](1792420221-4931db-crop.png) · [temiz harita](1792420221-4931db-clean.png)
- [1791669864-6dab91 kırpma](1791669864-6dab91-crop.png) · [temiz harita](1791669864-6dab91-clean.png)
