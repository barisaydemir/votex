# Canlı liste / iz kimlik çapası — takip fikirleri (değere göre)

Tarih: 2026-12-06 · Sürüm: 0.4.812 (kanal) · 0.4.815 (aynı uygulama kodu + kurulum paketi; 0.4.813/0.4.814 numaraları yayınlanmadan tükendi)

## Bugünkü kanıt (fikirlerin dayanağı)

| kanıt | sayı | anlamı |
|---|---|---|
| Gerçek sayfa e2e (`test:e2e:live-track-anchor`) | 11/11 · çapa açık **2 iz / liste 2**, kapalı **1 iz / liste 1** | Çapa, kontrollü sahnede komşu yapının zincirleme yutulmasını gerçekten engelliyor |
| Simülasyon, 3 gerçek kayıt × 180 s (`tespit-takip.md`) | iz `track` 1173 → `track-anchor` 1209 (+%3) · ömür medyan 13 (değişmedi) · oynaklık %4,5 → %4,3 | Çapanın canlı listeye etkisi **ölçülebilir ama küçük**; büyük kazanç snapshot → defter → iz katmanı adımlarında |
| Analiz aralığı churn'ü (`analiz-churn.md`) | 2,5 s: 67 karşılaştırma, 276 ekle/200 çek, **7,1 churn/karşılaştırma**, liste %100 değişiyor | Sakinlik ritimden geliyor; karşılaştırma başına churn düşmüyor → kalan kaynak kimlik eşleştirme/kayma |
| Defter kimlik ölçümü (`defter-eslestirme.md`) | kimlik kaybı 282; yalnız **%16 ≤1 hücre**, medyan 4,06 hücre | Kayıpların çoğu kaymış "aynı cisim" değil, eski kutuya uzak yeni ölçüm |
| Kurtarılan çiftler (`kurtarilan-ciftler.md`) | boşluk-1h "olası aynı" **%24**, şans tabanı %13, üretim referansı %41 | Boşluk toleransı çoğu zaman farklı ölçümleri birleştirir; eşik gevşetme kanıtsız |
| Kurtarma simülasyonu (`kayma-mekanizma.md`) | metrajlı yolda ekle/çek 178/139 → 17/16; metraj yokken sürüyor | Izgara dondurma churn'ü 10 kat düşürdü; kalan kayma sıra ızgarası/kimlik |

**Hüküm:** çapa doğru bir düzeltme ve gerçek sayfada kanıtlandı, fakat ölçülen faydası küçük. Bir sonraki değer, çapanın kendisini daha da akıllandırmak değil, **listenin turdan tura neden hâlâ tamamen değiştiğini** çapanın da içinde olduğu üretim zincirinde ölçmek.

## Sıralama

Değer = operatörün gördüğü liste kararlılığına etki × kanıt gücü. Maliyet = sonda + kod + sürüm.

| # | fikir | değer | maliyet | neden bu sırada |
|---|---|---|---|---|
| 1 | **Çapa AÇIK/KAPALI churn ölçümü** (aynı `liveChurnCadenceProbe`, `matchAnchor` parametreli) | Yüksek | Düşük (sonda parametresi + 3 kayıt koşumu) | Bugünkü tek canlı-kanıt simülasyonda yalnız iz sayısı/oynaklık; asıl operatör metriği "liste kaç kez değişti". Çapa varsayılanını bu sayı belirlemeli: ekle/çek ve `liste değişen` oranı çapayla düşmüyorsa çapanın değeri yalnız komşu yutmayı engellemekle sınırlıdır ve bir sonraki iş eşleştirmeye kayar |
| 2 | **Oynatmada çapayı A/B ölç** (120 ms kare, çapa kapalı vs açık) | Yüksek | Orta (sonda + panelde sınama kapısı zaten var) | Oynatma, kaydı inceleme yoludur; çapa orada kapalı ve bunun gerekçesi **ölçülmedi**. Aynı karelerde çapa açık/kapalı iz sayısı + kimlik sürekliliği karşılaştırılırsa ya "kapalı kalmalı" kanıtlanır ya da inceleme listesi sakinleşir |
| 3 | **Defter eşleştirmesine çapa bilgisi** (iz kimliği defter turuna taşınsın; defter aynı izi "aynı cisim" saysın) | Yüksek | Orta-yüksek (kural + ölçüm + geri alma) | Churn'ün kaynağı defter kimliği; çapa iz katmanında zaten "hangi iz hangi cisim" bilgisini taşıyor ama defter bunu görmüyor. Önce #1'in sayısına bakılmalı: çapa churn'ü düşürmüyorsa sebep tam buradadır |
| 4 | **Gerçek BLE/operatör oturumunda ölçüm** (sahada 5 dk, çapa açık; aynı oturumun kaydıyla çapa kapalı tekrar) | En yüksek (nihai) | Yüksek (cihaz + operatör + oturum) | Tüm kanıt sentetik/zamanlanmış; gerçek paket kaybı ve operatör hareketi ölçülmedi. Bu, diğer fikirlerin hükümlerini "saha" seviyesine taşır ama tek başına kod işi değil |
| 5 | **Çapa parametre süpürmesi** (`TRACK_MATCH_CELLS` 2/3/4, `TRACK_SMOOTHING` 0,3/0,45/0,6) | Orta | Düşük-orta (sonda + 9 koşum) | Menzil 3 hücre sabit ve kalibre edilmedi; komşu yutma ile kimlik sürekliliği arasındaki denge ölçülebilir. Ancak #1 ve #3'ten sonra anlamlı: parametre, eşleştirme kuralı netleşmeden ayarlanmamalı |
| 6 | **Çoklu komşu e2e** (2–3 komşu tepe + menzil sınırına 1 hücre kala) | Orta | Düşük (mevcut sonda genişletmesi) | Bugünkü e2e tek komşuyu kanıtlıyor; gerçek sahnede iki komşu arasında kalan iz en riskli durum. Regresyon kalkanı olarak ucuz, yeni bilgi sınırlı |
| 7 | **Listede çapa/kararlılık göstergesi** (operatör "bu satır sabit iz" görsün) | Düşük-orta | Düşük | Operatörün güveni için görünürlük; ama listeyi sakinleştirmez. Ölçüm işleri bittikten sonra anlamlı |
| 8 | **Kayma p90'ını düşürme** (tespit kutusu büyüklüğü / hücre boyu ile ızgara fazı) | Orta | Yüksek | 2,5 s'de p90 1,84 m; kutular kaba hücrede büyüdü (0.4.516 notu). Eşleştirmeden bağımsız bir iş ve eşik/ızgara dengesi ölçüm istiyor |

## Önerilen sıra

1. **#1** — aynı gece koşulabilir, çapanın gerçek değerini sayıya bağlar (karar kapısı).
2. **#2** — oynatma kararının gerekçesini ölçer; #1 ile aynı sonda altyapısını paylaşır.
3. **#3** — #1 churn'ü düşürmüyorsa zorunlu; düşürüyorsa yine defter tarafındaki kalan kayıp için.
4. **#4** — saha oturumu; kod tarafı hazır olduğunda tek seferde geniş doğrulama.
5. **#5 → #6 → #7 → #8** — parametre, kalkan, görünürlük, kutu/ızgara.

## Kapılar (her fikir için ortak)

- Yeni davranış varsayılan yapılacaksa: gerçek sayfa/e2e kanıtı + önce/sonra sayıları; "ölçüldü" demeden üretim varsayılanı değiştirme.
- Yeni eşik/kural yazacaksan önce sondayı genişlet, kanıtı rapora yaz (`reports/canli-sinyal/`), sonra kodu değiştir.
- Her iş sonunda: `npm run test:js`, `npm run build`, `git diff --check`, ve sürüm kuralı gereği `npm run ship -- patch`.
- Sınır aynı kalıyor: tespitler nesne kanıtı değildir; "daha sakin liste" doğruluk iddiası değildir.
