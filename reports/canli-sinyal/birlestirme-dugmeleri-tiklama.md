# Birleştirme düğmeleri — canlı sayfada GERÇEK liste değişimi

<!-- AUTO:s0 -->
Koşum: `npm run test:e2e:live-merge-buttons` · 2026-12-13T14:31:50.588Z
Ortam: http://localhost:1420/ (Vite dev) · 1400×950 · Chromium (CDP · headless)
Yol: ölçüm köprüsü (1422) → `relayClient` → panelin canlı turu → GERÇEK "Analiz Et" → `analyzeLiveCells` → `#live-structure-list` → düğmeye GERÇEK `.click()` → liste TEKRAR okunur

| düğme | tarama | önce | sonra | geri | önce→sonra farkı | birleşik gövde satırı (önce→sonra) | geri tam metin farkı | geri tür eşleşmesi | analiz yolu |
|---|---|---|---|---|---|---|---|---|---|
| room | room | 4 satır | 4 satır | 4 satır | çıkan 0 · giren 0 | 0 → 0 | 0 | 4/4 | düğme tıklaması |
| tunnel | tunnel | 3 satır | 3 satır | 3 satır | çıkan 0 · giren 0 | 0 → 0 | 0 | 3/3 | düğme tıklaması |
| void | void | 2 satır | 2 satır | 2 satır | çıkan 0 · giren 0 | 0 → 0 | 0 | 2/2 | düğme tıklaması |
| metal | metal | 2 satır | 2 satır | 2 satır | çıkan 0 · giren 0 | 0 → 0 | 0 | 2/2 | düğme tıklaması |
<!-- /AUTO:s0 -->

## Tıklama analizi yolu (yedek "Analiz Et")

<!-- AUTO:s1 -->
- Düğme tıklaması analizi KENDİSİ başlattı: **4/4** sınıf · yedek "Analiz Et" ile ölçülen: **yok**
  - yedek yol kullanılmadı: ölçümün her turu düğme tıklamasının başlattığı analizle okundu.
<!-- /AUTO:s1 -->

## Satır dökümü (normalize edilmiş)

<!-- AUTO:s2 -->
### room

- önce: ["1 · MANYETİK İZ · 2.4 × 2.4 m · 3.9–4.8 m iç derinlik · yapı doğrulanmadı · kanıt 25 hücre · konum x 3.1 · y 3.1 m · yakalandı · obje x 3,2 · y 3,2 m · simetri %80 · bana 12,5 m · 225° · veri çerçevesi","2 · MANYETİK İZ · 1.9 × 2.4 m · 3.9–4.8 m iç derinlik · yapı doğrulanmadı · kanıt 20 hücre · konum x 5.8 · y 3.1 m · yakalandı · obje x 5,8 · y 3,2 m · simetri %80 · bana 10,8 m · 235° · veri çerçevesi","3 · MANYETİK İZ · 2.4 × 1.9 m · 3.9–4.8 m iç derinlik · yapı doğrulanmadı · kanıt 20 hücre · konum x 3.1 · y 5.8 m · yakalandı · obje x 3,2 · y 5,8 m · simetri %80 · bana 10,8 m · 215° · veri çerçevesi","4 · MANYETİK İZ · 1.9 × 1.9 m · 3.9–4.8 m iç derinlik · yapı doğrulanmadı · kanıt 16 hücre · konum x 5.8 · y 5.8 m · yakalandı · obje x 5,8 · y 5,8 m · simetri %80 · bana 8,75 m · 225° · veri çerçevesi"]
- sonra: ["1 · MANYETİK İZ · 2.4 × 2.4 m · 3.9–4.8 m iç derinlik · yapı doğrulanmadı · kanıt 25 hücre · konum x 3.1 · y 3.1 m · yakalandı · obje x 3,2 · y 3,2 m · simetri %80 · bana 12,5 m · 225° · veri çerçevesi","2 · MANYETİK İZ · 1.9 × 2.4 m · 3.9–4.8 m iç derinlik · yapı doğrulanmadı · kanıt 20 hücre · konum x 5.8 · y 3.1 m · yakalandı · obje x 5,8 · y 3,2 m · simetri %80 · bana 10,8 m · 235° · veri çerçevesi","3 · MANYETİK İZ · 2.4 × 1.9 m · 3.9–4.8 m iç derinlik · yapı doğrulanmadı · kanıt 20 hücre · konum x 3.1 · y 5.8 m · yakalandı · obje x 3,2 · y 5,8 m · simetri %80 · bana 10,8 m · 215° · veri çerçevesi","4 · MANYETİK İZ · 1.9 × 1.9 m · 3.9–4.8 m iç derinlik · yapı doğrulanmadı · kanıt 16 hücre · konum x 5.8 · y 5.8 m · yakalandı · obje x 5,8 · y 5,8 m · simetri %80 · bana 8,75 m · 225° · veri çerçevesi"]
- geri: ["1 · MANYETİK İZ · 2.4 × 2.4 m · 3.9–4.8 m iç derinlik · yapı doğrulanmadı · kanıt 25 hücre · konum x 3.1 · y 3.1 m · yakalandı · obje x 3,2 · y 3,2 m · simetri %80 · bana 12,5 m · 225° · veri çerçevesi","2 · MANYETİK İZ · 1.9 × 2.4 m · 3.9–4.8 m iç derinlik · yapı doğrulanmadı · kanıt 20 hücre · konum x 5.8 · y 3.1 m · yakalandı · obje x 5,8 · y 3,2 m · simetri %80 · bana 10,8 m · 235° · veri çerçevesi","3 · MANYETİK İZ · 2.4 × 1.9 m · 3.9–4.8 m iç derinlik · yapı doğrulanmadı · kanıt 20 hücre · konum x 3.1 · y 5.8 m · yakalandı · obje x 3,2 · y 5,8 m · simetri %80 · bana 10,8 m · 215° · veri çerçevesi","4 · MANYETİK İZ · 1.9 × 1.9 m · 3.9–4.8 m iç derinlik · yapı doğrulanmadı · kanıt 16 hücre · konum x 5.8 · y 5.8 m · yakalandı · obje x 5,8 · y 5,8 m · simetri %80 · bana 8,75 m · 225° · veri çerçevesi"]

### tunnel

- önce: ["1 · MANYETİK İZ · 1.4 × 1.4 m · 0.7–0.8 m iç derinlik · yapı doğrulanmadı · kanıt 9 hücre · konum x 3.1 · y 3.1 m · yakalandı · obje x 3,2 · y 3,2 m · simetri %67 · bana 12,5 m · 225° · veri çerçevesi","2 · MANYETİK İZ · 1.4 × 1.0 m · 1.0 m derinlik · yapı doğrulanmadı · kanıt 6 hücre · konum x 3.1 · y 4.8 m · yakalandı · obje x 3,2 · y 4,8 m · simetri %100 · bana 11,4 m · 219° · veri çerçevesi","3 · MANYETİK İZ · 1.4 × 1.0 m · 0.5–0.7 m iç derinlik · yapı doğrulanmadı · kanıt 6 hücre · konum x 3.1 · y 6.3 m · yakalandı · obje x 3,2 · y 6,3 m · simetri %67 · bana 10,5 m · 213° · veri çerçevesi"]
- sonra: ["1 · MANYETİK İZ · 1.4 × 1.4 m · 0.7–0.8 m iç derinlik · yapı doğrulanmadı · kanıt 9 hücre · konum x 3.1 · y 3.1 m · yakalandı · obje x 3,2 · y 3,2 m · simetri %67 · bana 12,5 m · 225° · veri çerçevesi","2 · MANYETİK İZ · 1.4 × 1.0 m · 1.0 m derinlik · yapı doğrulanmadı · kanıt 6 hücre · konum x 3.1 · y 4.8 m · yakalandı · obje x 3,2 · y 4,8 m · simetri %100 · bana 11,4 m · 219° · veri çerçevesi","3 · MANYETİK İZ · 1.4 × 1.0 m · 0.5–0.7 m iç derinlik · yapı doğrulanmadı · kanıt 6 hücre · konum x 3.1 · y 6.3 m · yakalandı · obje x 3,2 · y 6,3 m · simetri %67 · bana 10,5 m · 213° · veri çerçevesi"]
- geri: ["1 · MANYETİK İZ · 1.4 × 1.4 m · 0.7–0.8 m iç derinlik · yapı doğrulanmadı · kanıt 9 hücre · konum x 3.1 · y 3.1 m · yakalandı · obje x 3,2 · y 3,2 m · simetri %67 · bana 12,5 m · 225° · veri çerçevesi","2 · MANYETİK İZ · 1.4 × 1.0 m · 1.0 m derinlik · yapı doğrulanmadı · kanıt 6 hücre · konum x 3.1 · y 4.8 m · yakalandı · obje x 3,2 · y 4,8 m · simetri %100 · bana 11,4 m · 219° · veri çerçevesi","3 · MANYETİK İZ · 1.4 × 1.0 m · 0.5–0.7 m iç derinlik · yapı doğrulanmadı · kanıt 6 hücre · konum x 3.1 · y 6.3 m · yakalandı · obje x 3,2 · y 6,3 m · simetri %67 · bana 10,5 m · 213° · veri çerçevesi"]

### void

- önce: ["1 · MANYETİK İZ · 1.4 × 1.4 m · 0.7 m derinlik · yapı doğrulanmadı · kanıt 9 hücre · konum x 3.1 · y 3.1 m · yakalandı · obje x 3,2 · y 3,2 m · simetri %67 · bana 12,5 m · 225° · veri çerçevesi","2 · MANYETİK İZ · 1.4 × 1.0 m · 0.7 m derinlik · yapı doğrulanmadı · kanıt 6 hücre · konum x 3.1 · y 4.8 m · yakalandı · obje x 3,2 · y 4,8 m · simetri %67 · bana 11,4 m · 219° · veri çerçevesi"]
- sonra: ["1 · MANYETİK İZ · 1.4 × 1.4 m · 0.7 m derinlik · yapı doğrulanmadı · kanıt 9 hücre · konum x 3.1 · y 3.1 m · yakalandı · obje x 3,2 · y 3,2 m · simetri %67 · bana 12,5 m · 225° · veri çerçevesi","2 · MANYETİK İZ · 1.4 × 1.0 m · 0.7 m derinlik · yapı doğrulanmadı · kanıt 6 hücre · konum x 3.1 · y 4.8 m · yakalandı · obje x 3,2 · y 4,8 m · simetri %67 · bana 11,4 m · 219° · veri çerçevesi"]
- geri: ["1 · MANYETİK İZ · 1.4 × 1.4 m · 0.7 m derinlik · yapı doğrulanmadı · kanıt 9 hücre · konum x 3.1 · y 3.1 m · yakalandı · obje x 3,2 · y 3,2 m · simetri %67 · bana 12,5 m · 225° · veri çerçevesi","2 · MANYETİK İZ · 1.4 × 1.0 m · 0.7 m derinlik · yapı doğrulanmadı · kanıt 6 hücre · konum x 3.1 · y 4.8 m · yakalandı · obje x 3,2 · y 4,8 m · simetri %67 · bana 11,4 m · 219° · veri çerçevesi"]

### metal

- önce: ["1 · METAL · 1.4 × 1.4 m · 0.7 m derinlik · kanıt 9 hücre · konum x 8.0 · y 2.2 m · yakalandı · obje x 8 · y 2,2 m · dikey metal · simetri %67 · %82 güven · güçlü · bana 10,6 m · 248° · veri çerçevesi","2 · METAL · 1.4 × 1.0 m · 0.7 m derinlik · kanıt 6 hücre · konum x 8.0 · y 3.9 m · yakalandı · obje x 8 · y 3,9 m · dikey metal · simetri %67 · %82 güven · güçlü · bana 9,07 m · 244° · veri çerçevesi"]
- sonra: ["1 · METAL · 1.4 × 1.4 m · 0.7 m derinlik · kanıt 9 hücre · konum x 8.0 · y 2.2 m · yakalandı · obje x 8 · y 2,2 m · dikey metal · simetri %67 · %82 güven · güçlü · bana 10,6 m · 248° · veri çerçevesi","2 · METAL · 1.4 × 1.0 m · 0.7 m derinlik · kanıt 6 hücre · konum x 8.0 · y 3.9 m · yakalandı · obje x 8 · y 3,9 m · dikey metal · simetri %67 · %82 güven · güçlü · bana 9,07 m · 244° · veri çerçevesi"]
- geri: ["1 · METAL · 1.4 × 1.4 m · 0.7 m derinlik · kanıt 9 hücre · konum x 8.0 · y 2.2 m · yakalandı · obje x 8 · y 2,2 m · dikey metal · simetri %67 · %82 güven · güçlü · bana 10,6 m · 248° · veri çerçevesi","2 · METAL · 1.4 × 1.0 m · 0.7 m derinlik · kanıt 6 hücre · konum x 8.0 · y 3.9 m · yakalandı · obje x 8 · y 3,9 m · dikey metal · simetri %67 · %82 güven · güçlü · bana 9,07 m · 244° · veri çerçevesi"]

- Yenileme öncesi düğmeler: live-merge-void=true · live-merge-tunnel=true · live-merge-room=false · live-merge-metal=true
- Yenileme sonrası düğmeler: live-merge-void=true · live-merge-tunnel=true · live-merge-room=false · live-merge-metal=true
- Yenileme önce/sonra satır farkı: {"missing":0,"added":0,"changed":false}
- Kontroller: **23/27** · KALAN: ROOM düğmesi LİSTEYİ DEĞİŞTİRİR · TUNNEL düğmesi LİSTEYİ DEĞİŞTİRİR · VOID düğmesi LİSTEYİ DEĞİŞTİRİR · METAL düğmesi LİSTEYİ DEĞİŞTİRİR
- Sayfa hatası: yok
<!-- /AUTO:s2 -->

## Kontroller

<!-- AUTO:s3 -->
- ✓ ROOM listesi DOLU (kanıt satırı var) — 4 satır · not: analiz: 625 hücre · %50 · 1.75σ · 4 manyetik iz · kanıt 81 hücre · derinlik 4.8–4.8 m (formül — kalibrasyonsuz
- ✗ ROOM düğmesi LİSTEYİ DEĞİŞTİRİR — 4 → 4 satır · çıkan 0 · giren 0 · analiz: düğme tıklaması başlattı
- ✓ ROOM tekrar basınca liste ESKİ hâline döner — 4 satır · tür 4/4 · tam metin farkı 0
- ✓ ROOM düğmesi aria-pressed'ü DEĞİŞTİRİR — true → false
- ✓ ROOM tercihi localStorage'a YAZILIR — tercih {"void":true,"tunnel":true,"room":false,"building":false,"metal":true} · düğme false
- ✓ ROOM yalnız KENDİ durumunu değiştirir — diğer üçü sabit
- ✓ TUNNEL listesi DOLU (kanıt satırı var) — 3 satır · not: analiz: 625 hücre · %50 · 1.75σ · 3 manyetik iz · kanıt 21 hücre · derinlik 0.7–1.0 m (formül — kalibrasyonsuz
- ✗ TUNNEL düğmesi LİSTEYİ DEĞİŞTİRİR — 3 → 3 satır · çıkan 0 · giren 0 · analiz: düğme tıklaması başlattı
- ✓ TUNNEL tekrar basınca liste ESKİ hâline döner — 3 satır · tür 3/3 · tam metin farkı 0
- ✓ TUNNEL düğmesi aria-pressed'ü DEĞİŞTİRİR — true → false
- ✓ TUNNEL tercihi localStorage'a YAZILIR — tercih {"void":true,"tunnel":false,"room":true,"building":false,"metal":true} · düğme false
- ✓ TUNNEL yalnız KENDİ durumunu değiştirir — diğer üçü sabit
- ✓ VOID listesi DOLU (kanıt satırı var) — 2 satır · not: analiz: 625 hücre · %50 · 1.75σ · 2 manyetik iz · kanıt 15 hücre · derinlik 0.7–0.7 m (formül — kalibrasyonsuz
- ✗ VOID düğmesi LİSTEYİ DEĞİŞTİRİR — 2 → 2 satır · çıkan 0 · giren 0 · analiz: düğme tıklaması başlattı
- ✓ VOID tekrar basınca liste ESKİ hâline döner — 2 satır · tür 2/2 · tam metin farkı 0
- ✓ VOID düğmesi aria-pressed'ü DEĞİŞTİRİR — true → false
- ✓ VOID tercihi localStorage'a YAZILIR — tercih {"void":false,"tunnel":true,"room":true,"building":false,"metal":true} · düğme false
- ✓ VOID yalnız KENDİ durumunu değiştirir — diğer üçü sabit
- ✓ METAL listesi DOLU (kanıt satırı var) — 2 satır · not: analiz: 625 hücre · %50 · 1.75σ · 1 metal · kanıt 15 hücre · derinlik 0.7–0.7 m (formül — kalibrasyonsuz görün
- ✗ METAL düğmesi LİSTEYİ DEĞİŞTİRİR — 2 → 2 satır · çıkan 0 · giren 0 · analiz: düğme tıklaması başlattı
- ✓ METAL tekrar basınca liste ESKİ hâline döner — 2 satır · tür 2/2 · tam metin farkı 0
- ✓ METAL düğmesi aria-pressed'ü DEĞİŞTİRİR — true → false
- ✓ METAL tercihi localStorage'a YAZILIR — tercih {"void":true,"tunnel":true,"room":true,"building":false,"metal":false} · düğme false
- ✓ METAL yalnız KENDİ durumunu değiştirir — diğer üçü sabit
- ✓ yenileme sonrası düğme durumu KORUNUR — beklenen live-merge-void,live-merge-tunnel,live-merge-metal · okunan live-merge-void,live-merge-tunnel,live-merge-metal
- ✓ yenileme sonrası liste AYNI durumla basılır — 4 → 4 satır · tür 4/4 · tam metin farkı 0
- ✓ sayfada yakalanan hata yok — 
<!-- /AUTO:s3 -->

## Sınırlar

<!-- AUTO:s4 -->
- Girdi sentetik taramadır (donanım yok); yol üretimin kendisidir.
- Depoda canlı listeye beslenebilecek GERÇEK tarama (anomali) fikstürü yok; gerçek veri kullanılmadı.
- Tarayıcı koşumunda geri dönüş tam metin eşleşmesidir.
- Her sınıf KENDİ taramasıyla ölçülür: sınıfın gövdesi yoksa düğme listeyi değiştiremez.
- Fare olayı CDP `element.click()`tir (işletim sistemi imleci değil).
<!-- /AUTO:s4 -->

## Yayın ikilisi

<!-- AUTO:s5 -->
- Ölçüm notu: Yayın ikilisi (0.4.843)

- Artefakt: `D:\votex_Artemis\modules\dft_packager\dist\UpdatePackage\Votex.exe` · sha256 `12412600d69da5a95bdb4c8678d16ae48564c98712d7ea815dd6909b297e5887`
- Sayfa: `http://tauri.localhost/` · başlık "Votex 0.4.843 — Magnetic Anomaly Analysis"
- Paket kanıtı: 73 JS dosyası okundu, **73/73** yerel derlemeyle sha256 BİREBİR (farklı 0)
- Kök neden 1 (sınıf birleşik ayak izinden): kaynakta ui/live/structureMerge.js · pakette `uiMemory-CrEuqAva.js` (birleşme metni + tavan yuvarlama birlikte)
- Kök neden 2 (tavan yuvarlanan komşuluk toleransı): kaynakta ui/live/structureMerge.js, ui/live/metalInVoid.js · pakette `Math.ceil(... * 100) / 100` uiMemory-CrEuqAva.js, linkHealth-CWZiSMRH.js
Yol: ölçüm köprüsü (1422) → `relayClient` → panelin canlı turu → GERÇEK "Analiz Et" → `analyzeLiveCells` → `#live-structure-list` → düğmeye GERÇEK `.click()` → liste TEKRAR okunur

| düğme | tarama | önce | sonra | geri | önce→sonra farkı | birleşik gövde satırı (önce→sonra) | geri tam metin farkı | geri tür eşleşmesi | analiz yolu |
|---|---|---|---|---|---|---|---|---|---|
| room | room | 12 satır | 11 satır | 12 satır | çıkan 12 · giren 11 | 1 → 0 | 0 | 12/12 | düğme tıklaması |
| tunnel | tunnel | 14 satır | 14 satır | 14 satır | çıkan 9 · giren 9 | 3 → 3 | 18 | 14/14 | düğme tıklaması |
| void | void | 14 satır | 14 satır | 14 satır | çıkan 6 · giren 6 | 3 → 3 | 12 | 14/14 | düğme tıklaması |
| metal | metal | 19 satır | 20 satır | 19 satır | çıkan 16 · giren 17 | 3 → 4 | 0 | 19/19 | düğme tıklaması |
<!-- /AUTO:s5 -->
