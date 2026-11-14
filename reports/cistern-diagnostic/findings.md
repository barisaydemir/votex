# Sarnıç çekimi — aday üretim teşhisi

## Kapsam
Uygulama davranışı ve derinlik hesabı değiştirilmedi. İzole Rust çalıştırıcısı bugünkü üretim analiz modüllerini doğrudan derleyip `D:/cekim/su sarnıcı.jpg` üzerinde çalıştırdı. Kullanıcının ayar dosyasına yazılmadı; tanı ayarları bu klasördeki isolated-appdata altında tutuldu.

Girdi SHA256: `36adb82bd417e8d35a65b728025a12d0e392b1c03276744ce9653b05bb9dc987`.

Parametreler: min confidence 0.45, signal ratio 0.50, wall support 0.50, target auto, grid sınırı 192, soil off, deep/staged kapalı, DTA hints boş, fiziksel ölçek yok. Çekim bir açı haritasıdır; yan/üstten modlar doğru fiziksel projeksiyon olduğu iddiasıyla değil, mevcut algoritmanın davranışını karşılaştırmak için kullanıldı.

## Ölçülen sonuç
| Mod | Kırmızı üzerinden yapı | Oda | Tünel | Metal anomalisi | Toplam aday |
|---|---|---:|---:|---:|---:|
| Yan | Açık | 3 | 2 | 3 | 8 |
| Yan | Kapalı | 3 | 1 | 2 | 6 |
| Üstten | Açık | 0 | 5 | 1 | 6 |
| Üstten | Kapalı | 0 | 3 | 0 | 3 |

Bu toplamlar gerçek yapı sayısı değil, algoritmanın aday sayısıdır. Metal anomalileri oda/tünel ile aynı fiziksel yapı kategorisi değildir. Varsayılan %50 görünürlük eşiğinde bu adayların tamamı görünür kalıyor (metal ayrı görünürlük yolunda).

## Aday gerekçeleri
- Yan/açık T1: `vpe/geo_link`, confidence 0.97. İlk iki oda adayının merkezleri arasında sonradan üretilmiş bağlantı. İsmindeki vpe ifadesine rağmen bu çalışmada karar yerel yedek üzerinden geldi.
- Yan/açık T2: `rewrite:red_interior_host`, confidence 0.6429. Kırmızı üzerinden yapı seçeneği kapatılınca bu tünel kayboldu; üç oda adayı aynı konum ve skorla kaldı.
- Üstten/açık T4 ve T5: `green_line`, confidence 0.8734 ve 0.7050. Beyaz/yeşil çizgi kanıtından türetilen tüneller; kırmızı üzerinden yapı kapalıyken de varlar.
- Üstten/açık T1: `rewrite:through_red_rescue`, confidence 0.68. Kırmızı üzerinden yapı kapatılınca kayboldu.
- Üstten/açık T3: `rewrite:red_interior_host`, confidence 0.6411. Kırmızı üzerinden yapı kapatılınca kayboldu.
- Üç yan oda adayı renk bölgesi sınıflandırmasından geldi. Bu deney, üçünün aynı gerçek boşluk olduğu veya birbirinden bağımsız olduğu sonucunu kanıtlamaz.
- Genel kaynak kodunda büyük yan odaları bölme yolu bulunuyor; bu çekimde o yolu tetiklediği bu raporla doğrulanmadı. Sonraki geometri zenginleştirmesi bazı erken yöntem etiketlerini değiştirebildiği için yalnız nihai yöntem etiketinden tetiklenmediği de söylenemez.

## Önerilen müdahale sırası
1. Derinlik hesabına dokunmadan `green_line` kanıtını önce duvar/sınır olarak ele almak; bağımsız koridor kanıtı olmadan tünel üretmemek.
2. Kırmızı metal anomalisinden `red_interior_host` ile ayrıca yapı üretimini ayrı bir karar kapısına almak.
3. Oda bağlantılarını yalnız yakınlık/geometriyle değil, bağımsız sürekli koridor kanıtıyla çizmek.
4. Mavi bölge parçalanmasını ara adayları kaydederek incelemek; kanıtsız oda birleştirmemek.

Kırmızı üzerinden yapı seçeneğini bütünüyle kapatmak önerilen nihai çözüm değildir: üstten modda metal adayını da sıfırladı.

## Doğrulama ve sınırlar
- İzole çalıştırıcı mevcut kaynakla başarıyla derlendi ve dört vaka tamamlandı.
- İkinci çalıştırmada aday sayıları ve gerekçe grubu toplamları birebir tekrarlandı.
- Rapor üreticisi JSON sayımlarını assertion ile doğruladı.
- HTML raporu HTTP 200 ile sunuldu ve Preview sekmesine kaydedildi. Tarayıcı ekran görüntüsü alınamadı; browser tab/profile araçları uygun oturum sağlamadı.
- `git diff --check` exit 0.
- VPE HTTP yanıtı `HTTP hata: 200 OK` olarak reddedildi. Dört analiz de açıkça yerel yedeğe düştü. Çevrimiçi VPE sonucu ve kullanıcının aktif uygulama ayarları bu sonuçla doğrulanmadı.
- Çizim motorunun tam UI akışı bu tanı çalıştırıcısıyla test edilmedi; görünürlük sayısı mevcut JS filtre kurallarına göre hesaplandı.
- Fiziksel saha doğrulaması ve doğru oda/tünel sayısı kullanıcıdan alınmadı; hiçbir aday kesin yanlış olarak etiketlenmedi.

Dosyalar: comparison.html (görsel rapor), summary.json (parametre/motor durumu), candidate-counts.json (sayım), side/top-through-red-true/false.json (tam sonuç), src/main.rs (çalıştırıcı), build-report.mjs (rapor üreticisi), run.log/repeat.log (loglar).
