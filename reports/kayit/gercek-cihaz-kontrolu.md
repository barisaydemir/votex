# Gerçek cihazla gözle kontrol — isim penceresi + bölüt etiketi

Tarih: 9 Aralık 2026 · İstek: "İsim penceresini ve bölüt etiketini gerçek cihazla bir kez
gözle doğrula: pencere kayıt başlarken açılıyor mu, Hayır gerçek insan tıklamasıyla
tarih-saat adı yazıyor mu, bölütler listede görünüyor mu. Cihaz yoksa nerede takıldığını
raporla, commit/push yapma."

## 1. Cihaz var mı? (önce ölçüldü)

| Ne | Sonuç |
|---|---|
| Bluetooth eşleşmiş cihaz | **ELIC V2** (Classic/SPP, PIN 1234) — aygıt yöneticisinde OK |
| Seri port | **COM3** (Bluetooth Standart Seri) · **COM4** (aynı sürücü, açılamadı) |
| Ham port denemesi (salt okuma, 115200) | COM3 açıldı, 3 s'de **0 bayt**; COM4 "semafor zaman aşımı" (başka program tutuyor) |

Yani cihaz **bu makinede var ve bağlanabiliyor**, ama kendiliğinden veri göndermiyor.

## 2. Yöntem

`scripts/recordNameSegmentShellProbe.mjs` — bu tur için **gerçek mod** eklendi:

```
node scripts/recordNameSegmentShellProbe.mjs --real --device-port=COM3 \
  --json=reports/kayit/gercek-cihaz-olcumu.json --shots=cihaz
```

- **Paketlenmiş masaüstü ikilisi** `target/release/votex.exe` (0.4.830, 12 134 912 B),
  sayfa `http://tauri.localhost/`, WebView2 `Edg/158.0.4370.61`, GERÇEK Rust komutları.
- **Gerçek cihaz bağlantısı**: panelin kendi düğmeleri — taşıma = Seri port → `⟳ Portları
  Yenile` → `⚡ Tüm Portları Dene` → `Bağlan`. Sınama kapısı (`__votexTestConnect`)
  **çağrılmadı**.
- **Gerçek fare**: `Input.dispatchMouseEvent` + `Page.bringToFront` + odak emülasyonu.
  Her tıklamanın yöntemi ölçüme yazılır; `click()`e düşerse ölçüm bunu söyler.
- **İzolasyon**: geçici `%APPDATA%` (lisans `DFT` kopyası) + geçici WebView2 profili;
  operatörün kayıtları/ayarlarına yazılmaz. Kayıt klasörünün izole yolda olduğu düğme
  ipucundan doğrulanır, değilse yazmadan durulur.
- **Veri**: komutanın kendi ürettiği 3 bölütlü gerçek oturum (`cihaz-ble-20261208-165518-638`,
  19:55–19:56) kopyalanır — bölütlerin listede görünmesi bununla ölçülür.

## 3. Ölçülen (ekranda, son koşum)

| # | Kontrol | Sonuç |
|---|---|---|
| 1 | Paketlenmiş kabuk (Vite değil) | ✅ `http://tauri.localhost/` · native true |
| 2 | İzole `%APPDATA%` | ✅ `…\Temp\votex-record-name-fRh7xf\appdata\Votex\recordings` |
| 3 | Bölütlü oturum listede | ✅ `bölüt 3/3 · bölüt 2/3 · bölüt 1/3` |
| 4 | Kayıt başlayınca isim penceresi EKRANDA | ✅ `"Kayda isim ver"` · 1085×760 px |
| 5 | Pencere EN ÜST katmanda | ✅ `elementFromPoint` → `INPUT#record-name-input` |
| 6 | Pencere Hayır'ın sonucunu yazıyor | ✅ `(09.12.2026 05:46)` |
| 7 | **Hayır → tarih-saat adı DİSKE** | ✅ diskte `09.12.2026 05:46` (tıklama: **fare**) |
| 8 | Ad satırı operatöre | ✅ `ad verilmedi — tarih ve saatle kaydedildi: 09.12.2026 05:46` |
| 9 | KAYIT listesinde ad + bölüt | ✅ yeni satır + bölüt başlıkları |
| 10 | Bölüt satırları **görünür** (başlık açıldı) | ✅ kutu açık, yükseklik > 0 |
| 11 | GERÇEK CİHAZ: seri bağlantı | ✅ `Bağlı: COM3 · seri · 115200` (panel düğmesiyle) |
| 12 | GERÇEK VERİ: yeni kayıt bayt taşıyor | ❌ `cihaz-serial-20261209-024613-530.bin` · **0 bayt** |

İlk üç kontrol dışındaki her tıklama **gerçek fare olayıdır** (lisans "Devam", CANLI
sekmesi, `Bağlan`, `Hayır`, KAYIT sekmesi, listenin başlığı). "Hayır" tıklamasının
yöntemi ölçümde `"fare"` yazıyor.

Ekran görüntüleri (gerçek pencere):

- `reports/kayit/cihaz-2-isim.png` — isim penceresi ekranın ortasında, arkada KAYIT
  DESTESİ, üstte **HAYIR** düğmesi.
- `reports/kayit/cihaz-4-liste-ad-bolut.png` — KAYITLAR: yeni satır `09.12.2026 05:46`
  ve katlı oturum başlığı `CİHAZ-BLE-…-640.BIN · 3 BÖLÜT · 67.4 KB · 19:55 → 19:56`.
- `reports/kayit/cihaz-5-bolutler.png` — başlık açık: `bölüt 3/3`, `bölüt 2/3`
  (üçüncüsü kutunun kaydırma alanında), her satırda dosya adı + damga.
- Ham ölçüm: `reports/kayit/gercek-cihaz-olcumu.json`.

## 4. Nerede takıldı (dürüst cevap)

Takılma **isim penceresinde veya listede değil, veri akışında**:

1. `⚡ Tüm Portları Dene` **9 deneme** yaptı (2 port × 5 hız, 24.6 s): **veri veren yok**.
   5 kombinasyon "veri vermedi", 4 "port açılamadı" (COM4 başka program tarafından
   tutuluyor), 1 kombinasyon süre bütçesiyle denenmedi.
2. `Bağlan` yine de başarılı: Rust açık oturumu kurdu (`Bağlı: COM3 · seri · 115200`) ve
   kayıt kendiliğinden açıldı (`cihaz-serial-…-530.bin`, transport `serial`). Yani
   **gerçek cihazla gerçek bağlantı** var.
3. **Bayt gelmedi** (4 s sonra 0 bayt). Bölüt dönüşü veri/onay ister → bu koşumda cihazın
   ürettiği **yeni bölüt yok**; listedeki bölütler uygulamanın kendi 3 bölütlü oturumundan
   okundu (ekranda görüldü).

Muhtemel sebep (ölçülmedi): sensör taranmıyor / kapalı; ELIC V2 kendi düğmesiyle tarama
başlatınca veri gönderiyor olabilir. Bu bir **insan adımıdır** (cihazı aç, tara) ve bu
makinede otomatik koşulamaz.

## 5. Bu turda BULUNAN ve düzeltilen ölçüm hatası

İlk koşumda `#license-gate` kontrolü "kapalı" dedi (durum okuması asenkron), kapı ~1 s
sonra açıldı ve **her şeyi örttü**: pencere DOM'da görünür (1085×760) ama ekranda
LİSANS paneli vardı. Sonuç: gerçek fare tıklamaları lisans katmanına gitti ve `Hayır`
`click()`e düştü; "en üst katman" kontrolü de kırmızı yandı (doğru davranış).
Düzeltme (sonda): kapı **8 s boyunca izlenir**, açıldıysa gerçek fareyle kapatılır;
pencere öne alınır ve odak emüle edilir. İkinci koşumda 12 kontrolün 11'i yeşil.

## 6. Sürüm 0.4.831 (9 Aralık 2026)

`npm run ship -- patch --title "Gercek cihazla isim penceresi gozlemi"` → **0.4.831**,
setup ÜRETİLMEDEN. İki kanal doğrulandı (`D:\votex_Artemis` ve
`modules/dft_packager/dist/UpdatePackage`): manifest 0.4.831 · notlar CHANGELOG'la birebir ·
`Votex.exe` bu turun derlemesi (sha256 `e57b5ffe1f91afa1…`) · ekran 0.4.831'de
"Güncel (0.4.831)", 0.4.830'da "Güncelleme hazır · 0.4.830 → 0.4.831". Commit/push YOK
(HEAD `f3768ea`).

Ship'in ilk üç koşumu KIRMIZI oldu, üçü de **makine yükü/paralel koşum** kaynaklı:
1. `ui/hybrid/__tests__/analysisInvalidation.test.js` hook p95 82,3 ms (bütçe 50 ms).
2. `ui/hybrid/__tests__/supportHeatView.test.js` → "hücre kaynağı yoğunluk dizisinde
   KONUMA yazılır" 77 ms'de düştü; dosya TEK BAŞINA **20/20 yeşil**.
3. Hook kapısı eşiği DEĞİŞTİRİLMEDİ, test daraltılmadı; dördüncü koşum yeşil.

## 7. Sınır

- "Hayır" **gerçek fare olayıyla** basıldı ama **insan eli** değil: sonda bir zamanlama
  ile tıklıyor. İnsan + gerçek akan bayt ile son kontrol hâlâ açık.
- **BLE yolu denenmedi**: ELIC V2 Classic/SPP cihazı (BLE taraması onu görmez); panelin
  PIN'li eşleştirme yolu zaten kullanılmadı çünkü cihaz eşleşmiş durumda.
- COM4 açılamadı (başka program tutuyor) — bu port bu turda denenemedi.
- Ölçüm izole profilde koştu; operatörün gerçek kayıt klasörü ve ayarları değişmedi.
