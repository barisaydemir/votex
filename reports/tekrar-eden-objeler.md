# "Harita başka, objeler aynı" — ölçüm ve kök neden

Operatör bulgusu: yeni bir harita yüklendiği hâlde **aynı objeler ısrarla
çiziliyor**. Üç ayrı mekanik karşılığı vardı; önce hangisi olduğu ölçüldü.

## 1. Motor farklı haritalarda aynı objeleri mi üretiyor?

Arşivdeki `surface.json` kayıtları okundu (`%APPDATA%\Votex\archive`), vakalar
`source.jpg` SHA-256 ile **tekilleştirildi**: 50 vaka = **14 tekil görüntü**
(kalan 36 vaka aynı dosyanın farklı hassasiyetle tekrarı).

Her tespit tipi için merkez konumlar 0,05 normalize ızgarada kümelendi ve
"kaç AYRI görüntüde aynı konumda tespit var" sayıldı:

| Tip | Kümeler | ≥3 görüntüde aynı konumda | En yüksek tekrar |
|---|---|---|---|
| Oda | 14 | **0** | 2/14 |
| Tünel | 45 | **0** | 2/14 |
| Metal | 34 | **0** | 2/14 |

→ Motor farklı görüntülerde **aynı objeleri yeniden bulmuyor**. Tekrar motordan
gelmiyor.

## 2. Kök neden: ELIC yapıları HER kareye ekleniyordu

HİBRİT paneli ölçülü ELIC yapılarını `state.surfaceState`ten okuyordu — bu,
**GÖRÜNTÜ sekmesinin son analizidir**, HİBRİT'in kendi yüklediği görüntü değil.
HİBRİT'in kendi görüntü seçicisi (`handleHybridPick` / `handleImagePick` →
`applyImage`) `state.surfaceState`i temizlemiyordu; bu yüzden bir kez GÖRÜNTÜ
sekmesinde analiz edilen karenin odaları/tünelleri/metalleri **her yeni haritada
listeye ve 3B sahneye yeniden ekleniyordu** (`elicStructures`,
`hybridObjectRows`, canlı kademe tazelemesi — üç ayrı okuma yolu).

Aynı sınıf hata iki yerde daha vardı:

- Yeni görüntü seçimi yalnız GÖRÜNTÜ sekmesini temizliyordu; HİBRİT'in 2D
  haritası, obje listesi ve 3B sahnesi önceki kareden kalıyordu.
- Arşivden açma `pendingFile`i doğrudan yazdığı için dosya-seçici olayı
  yayılmıyor, önceki analiz ekranda kalıyordu.

## 3. Düzeltme

- **Kapsam kuralı TEK yerde**: `ui/hybrid/elicScope.js` → `elicScope({surface,
  imageName})`. ELIC yapıları yalnız **analiz edilen dosya adı ile HİBRİT'te
  yüklü görüntünün adı aynıysa** kanıttır; farklıysa listeye/sahneye girmez ve
  sebep yazılır ("ELIC yapıları bu kareye ait değil (analiz: X · yüklü: Y) …
  GÖRÜNTÜ sekmesinde bu kareyi analiz edin"). Ad okunamıyorsa eleme YAPILMAZ
  (kanıt yok).
- Görüntünün kimliği yüklemede yazılır (`imageProcessor.loadImageFromDataUrl` →
  `img.votexName`), panel oradan okur; ad panelde türetilmez.
- Panel kapsamı üç okuma yolunda da AYNI fonksiyondan (`elicEvidence`) alır:
  analiz seçenekleri, obje listesi, canlı kademe tazelemesi.
- Girdi temizliği sözleşmeden geçer: yeni kare → `clearAnalysisSurface("image")`
  ve (kayıtlıysa) `clearAnalysisSurface("hybrid")`; arşiv açma da aynı kapıyı
  çağırır.

## 4. Ölçüm

| Kontrol | Sonuç |
|---|---|
| `elicScope.test.js` | 12 test (ad eşleme, arşiv etiketi, karar verilemeyen ad, panel bağlantısı) |
| Tam JS paketi | **2252 test geçti** (171 dosya) |
| `npm run build` | temiz |
| `git diff --check` | temiz |

Not: Aynı kirlenme **oda/mezar/şaft** duvar desteğinde duruyor (yeşil hat
cue'ları hâlâ sayılıyor); bu turun kapsamı dışında, sıradaki dürüst adım
`reports/tunnel-audit/latest.md`teki sıradaki soru.
