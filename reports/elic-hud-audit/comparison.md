# Proton ELIC — HUD kaynaklı aday kontrolü

## Yöntem
Uygulama kaynakları ve orijinal JPEGler değiştirilmedi. Mevcut Rust desktop analiz yolu ayrı inceleme aracında çalıştırıldı; UI oturumuna/arşive yazılmadı. Aynı min güven 0.45, grid 192, auto hedef, toprak kapalı ve ipuçsuz koşullar kullanıldı. Hem side hem top çalıştırıldı.

Orijinal piksel koordinatlarıyla maskeler (sağ/alt sınır hariç):
- Sol üst simge: x=58..115, y=40..100 (tam dikdörtgen).
- Pusula: x=500..1420, y=40..155.
- Nişangâh + Depth metni/çizgileri: x=900..1380, y=430..645.

`glyph` yöntemi pusula/nişangâh bölgelerinde HSV doygunluk<0.48 ve parlaklık>0.42 pikselleri yeşil arka plana çevirdi. Alan dışındaki pikseller değişmedi. Bu renk seçimi gerçek soluk harita piksellerini de etkileyebilir; eksiksiz UI segmentasyonu veya gizli sinyalin geri kazanımı değildir. Nişangâhtaki kırmızı küçük çizgiler özellikle korunur. Tam dikdörtgen silme ikinci kontrol olarak çalıştırıldı ama gerçek harita sinyalini kestiği için esas bulgu kabul edilmedi.

## Mevcut motor sonucu
| Görüntü | Mod | Kontrol | Metal | Oda/şaft | Tünel | Duvar ipucu |
|---|---|---|---:|---:|---:|---:|
| oda22 | side | original | 5 | 4 | 3 | 27 |
| oda22 | side | glyph-icon | 5 | 4 | 3 | 27 |
| oda22 | side | glyph-compass | 5 | 4 | 3 | 21 |
| oda22 | side | glyph-crosshair | 5 | 4 | 3 | 22 |
| oda22 | side | glyph-all | 5 | 4 | 3 | 16 |
| oda22 | top | original | 1 | 2 | 2 | 27 |
| oda22 | top | glyph-icon | 1 | 2 | 2 | 27 |
| oda22 | top | glyph-compass | 1 | 2 | 2 | 21 |
| oda22 | top | glyph-crosshair | 1 | 2 | 1 | 22 |
| oda22 | top | glyph-all | 1 | 2 | 1 | 16 |
| oda-guney | side | original | 4 | 3 | 6 | 33 |
| oda-guney | side | glyph-icon | 4 | 3 | 6 | 33 |
| oda-guney | side | glyph-compass | 4 | 3 | 6 | 26 |
| oda-guney | side | glyph-crosshair | 4 | 2 | 6 | 31 |
| oda-guney | side | glyph-all | 4 | 2 | 6 | 24 |
| oda-guney | top | original | 2 | 1 | 6 | 33 |
| oda-guney | top | glyph-icon | 2 | 1 | 6 | 33 |
| oda-guney | top | glyph-compass | 2 | 1 | 6 | 26 |
| oda-guney | top | glyph-crosshair | 2 | 0 | 8 | 31 |
| oda-guney | top | glyph-all | 2 | 0 | 7 | 24 |
| muammer2 | side | original | 3 | 2 | 5 | 30 |
| muammer2 | side | glyph-icon | 3 | 2 | 5 | 30 |
| muammer2 | side | glyph-compass | 3 | 2 | 5 | 23 |
| muammer2 | side | glyph-crosshair | 3 | 2 | 5 | 30 |
| muammer2 | side | glyph-all | 3 | 2 | 5 | 23 |
| muammer2 | top | original | 1 | 1 | 0 | 30 |
| muammer2 | top | glyph-icon | 1 | 1 | 0 | 30 |
| muammer2 | top | glyph-compass | 1 | 1 | 0 | 23 |
| muammer2 | top | glyph-crosshair | 1 | 1 | 0 | 30 |
| muammer2 | top | glyph-all | 1 | 1 | 0 | 23 |

## Doğrulanan ayrım
1. Sol üst simge mevcut motorla bu üç görüntüde kabul edilen metal sayısını değiştirmiyor. Önceki maskeli-ortalama deneyindeki sol üst metal adayının simgeyle ilişkisi doğrulandı: sadece simge silindiğinde oda22 side 6→5, oda güney side 5→4, muammer2 side 7→6. Konumlar temizlenmiş haritada (0.018,0.027), (0.019,0.021), (0.019,0.021); güvenler %79.2/%81.2/%81.3. Önceki deneydeki bu adaylar mevcut üretim motorunda kabul edilmiş hedefler değildi.
2. Nişangâh/Depth çizgileri mevcut yapı çıkarımını etkiliyor: oda güney side 3 oda→2 oda, metal 4 ve tünel 6 sabit. Kaybolan oda adayı (cx=0.590,cy=0.540) kaynak görüntüde yaklaşık (1153,633) piksele denk geliyor, Depth yatay çizgisi yakınında. Overlay kaynaklı etkilenme güçlü; gerçek hedefin yokluğu kanıtlanmaz.
3. oda22 top nişangâh kontrolünde tünel 2→1; metal 1 ve oda 2 sabit. Pusula kontrolü metal sayısını değiştirmedi; üçünde duvar ipuçlarını 27→21,33→26,30→23 azalttı.
4. Muammer side tüm glyph maskeleri ile metal sayısı 3 kaldı; bir adayın güveni %60.4→%59.4, merkez y=0.336→0.340. Yani HUD etkisi yalnız aday sayısı değildir.
5. Önceki deneysel maskeli-ortalama yolunda Muammer pusula çevresindeki (0.314,0.072)/(0.372,0.072) adayları pusula glyph maskesiyle ortadan kalktı; ancak üst tarafta başka adaylar oluştu. Bunların tamamını HUD diye sınıflandırmak mümkün değil: aynı bölgede gerçek renkli sinyal ve eksik maske var. 'Pusula kaynaklı bütün adaylar kesin temizlendi' sonucu çıkarılmaz.
6. Muammerde tam nişangâh dikdörtgeni silinince mevcut side metal 3→5, top metal 1→2 oldu. Bu, gerçek sinyali parçalayan geniş silmenin güvenilir olmadığını gösteriyor.

## Sınırlar ve doğrulama
VPE istemcisi yine `HTTP hata: 200 OK` bildirip mevcut yerel fallback motoruna geçti. VPE destekli/UI sonucu doğrulanmadı; bu karşılaştırmalar yerel mevcut motor içindir.
- 6 baseline önceki çalışmadaki tam pipeline çıktısıyla birebir aynı.
- 48 görüntü kontrolünde otomatik kırpma orijinalle aynı.
- Tekrar çalıştırmada 6 JSON sonucu SHA-256 birebir aynı.
- Uygulamanın tüm Rust dosyalarının ve üç JPEGin başlangıç/bitiş SHA-256 değerleri aynı.
- Sayılan oda/şaft/tünel/metal öğeleri algoritma adaylarıdır; saha doğrulaması yok.
- Görsel rapor gerçek kontrol kopyalarını gösterir; çizimler yeni hedef teşhisi değildir.
