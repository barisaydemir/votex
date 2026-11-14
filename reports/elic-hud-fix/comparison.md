# Proton ELIC HUD temizleme — kontrollü örnek karşılaştırması

## Uygulanan değişiklik
[preprocess.rs](../../src-tauri/src/preprocess.rs) içinde ortak `clean_elic_screenshot` aşamasına pusula cetveli ve eşleşmiş Depth/nişangâh geometrisini tanıyan, yalnız nötr-soluk ince çizgi piksellerini yerel RGB örnekleriyle dolduran bir temizleyici eklendi. Bölge tespiti için renkli ince çizgi kontrastı kullanılabilir, fakat doygun/tintli harita pikselleri hiçbir koşulda değiştirilmez. Kırpma koordinatları temizlemeden önce orijinal görüntüden hesaplanır.

## Örnek sonuçları
Metal / oda-şaft / tünel sayıları, aynı mevcut yerel Rust pipeline’ında aynı parametrelerle alınmıştır; bunlar aday sayılarıdır, saha doğrulaması değildir.

| Örnek | Görünüm | Önce M/O/T | Sonra M/O/T | Duvar ipuçları (sonra) |
|---|---|---:|---:|---:|
| oda22 | side | 5/4/3 | 5/4/3 | 27 |
| oda22 | top | 1/2/2 | 1/2/2 | 27 |
| oda-guney | side | 4/3/6 | 4/3/6 | 34 |
| oda-guney | top | 2/1/6 | 2/1/6 | 34 |
| muammer2 | side | 3/2/5 | 3/2/5 | 30 |
| muammer2 | top | 1/1/0 | 1/1/0 | 30 |

## Piksel koruma ve süre
| Örnek | Değiştirilen piksel | HSV doygunluğu ≥0.38 olan değişiklik | HUD aşaması (debug harness) |
|---|---:|---:|---:|
| oda22 | 2784 | 0 | 40.1 ms |
| oda-guney | 3914 | 0 | 52.2 ms |
| muammer2 | 3233 | 0 | 50.3 ms |

Renkli sinyal koruma sayacı tüm görüntülerde sıfırdır. Bu, yalnız doygun renklerin korunmasına dair piksel seviyesinde kontroldür; nötr-soluk gerçek harita kenarları geometrik HUD bölgeleriyle çakışırsa interpolasyonla değişebilir. Doldurma, kapatılan ölçümü geri getirmez.

Örnek temizleme görselleri:
- oda22: [temizlenmiş görüntü](oda22-hud-cleaned.png)
- oda-guney: [temizlenmiş görüntü](oda-guney-hud-cleaned.png)
- muammer2: [temizlenmiş görüntü](muammer2-hud-cleaned.png)

## Doğrulama ve sınırlar
- Rust birim suite: 291/291; HUD/crop testleri: 6/6.
- JS suite: 774/774; Vite build ve `cargo check` başarılı.
- Üç orijinal JPEG iki görünümde de tekrar analiz edildi; crop ölçüleri baseline ile aynı kaldı, kategori aday sayıları altı görünümün tamamında değişmedi. Değişen wall-cue sayıları yalnız bilgi amaçlıdır, iyileşme garantisi değildir.
- VPE istemcisi `HTTP hata: 200 OK` ile başarısız bildiriyor; ölçümler UI değil, yerel fallback pipeline’dandır. VPE/UI uçtan uca doğrulanmadı.
- Görseller Proton ELIC RB-I M2 IF ekran görüntüleridir; HUD ile gerçek sinyalin üst üste geldiği yerlerde kusursuz ayırım iddiası yoktur. Orijinal JPEG dosyaları değiştirilmedi.
