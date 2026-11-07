# #12. sütun — "renk skalasını süren Data" iddiasının ölçümü

Tarih: 2026-10-29

## Kaynaklar

- (kayıt verilmedi)

## Hüküm

**#12 ölçülemedi — "Data" iddiası sınanmadı**

duruş penceresi yetersiz

> Bu bir HÜKÜM DEĞİLDİR: uyaran uygulanmış kayıt yok. Cihaz gelince `npm run claim:column -- --stance durus.bin --magnet miknatis.bin` (isteğe bağlı `--rotate cevir.bin`) ile yeniden koşulur. Dosyalar, canlı paneldeki «🧪 Kimlik testi (5 adım)» akışının yazdığı adım kayıtlarıdır — aynı beş adım, aynı çözümleyici (`deviceIdentityTest.parseTextRecording`).

## Karar kuralı (uyaran → hüküm)

- **Mıknatıs iki kez** (protokolün kendisi 2 kez uygular): #12 iki ayrı sıçrama + geri dönüş gösteriyorsa → DOĞRULANDI (renk skalasını süren Data).
- Mıknatısta #12 SUSUP başka sütunlar sıçrıyorsa → ÇÜRÜDÜ: renk değeri o sütun değil.
- #12 mıknatısta susup 90° çevirmede çiftiyle dönüyorsa → Data değil YÖN VEKTÖRÜ.
- #12 hiçbir adımda değişmiyorsa → Data olamaz (sabit).

## Sınır

Bu test sütunları ÖLÇÜLEN tepkiyle adlandırır: eşlemeyi kendisi yazmaz, X/Y sırasını ayırmaz, cihazın kendi zaman sayacı ile konum sütununu ayrı tutar. Adımın GERÇEKTEN uygulandığını varsayar — uyaran uygulanmadan koşulursa doğal sıçramalar da tepki gibi görünür (ölçüldü: uyaransız taramada 5 sıçramalı bir sütun "manyetik" çıktı). Etiket (yer gerçeği) yoksa "doğru tespit" denmez.

- Adım dosyaları **aynı kimlik testi koşusundan** olmalı; farklı oturumların pencerelerini eşlemek iki farklı tabanı karşılaştırır ve hüküm anlamsız olur (araç bunu engellemez, rapordaki kaynak satırı kontrol edilir).

