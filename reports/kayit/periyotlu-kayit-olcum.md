# Periyotlu kayıt — bölütleme kuralının ölçümü

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Ölçüm: 3 kayıt × 60 s · cihaz turu 250 ms · analiz ritmi 2500 ms
- Zincir: üretim (`stepGridPoints` → `planLiveGrid` → `buildDataGrid` → `shouldAutoAnalyze` → `analyzeLiveCells` + defter)
- Kural: `segmentSignificance` — düşük aile açıklığı ≥ 0.5 m; oda/tünel için `detectionClaim.isStructure`; metal için kompakt/değerli sınıf (yayılım ≤ 0.6)
- Zaman: 2026-12-13T14:02:39.248Z
<!-- /AUTO:s0 -->

## Aday politikalar (havuz)

<!-- AUTO:s1 -->
| politika | bölüt | tetik | tetik/dk | süre medyan | süre min–max | metal | oda | tünel | boşluk | min-süre bloke | kimlik kaybı (bastırılan) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| onay 1 · min 0 s | 4 | 1 | 0.4 | 47.8 s | 7.5–48 s | 1 | 0 | 0 | 0 | 0 | 0 |
| onay 3 · min 0 s | 3 | 0 | 0 | 48 s | 43–55.3 s | 0 | 0 | 0 | 0 | 0 | 0 |
| onay 6 · min 0 s | 3 | 0 | 0 | 48 s | 43–55.3 s | 0 | 0 | 0 | 0 | 0 | 0 |
| onay 3 · min 20 s | 3 | 0 | 0 | 48 s | 43–55.3 s | 0 | 0 | 0 | 0 | 0 | 0 |
| onay 3 · min 45 s | 3 | 0 | 0 | 48 s | 43–55.3 s | 0 | 0 | 0 | 0 | 0 | 0 |
<!-- /AUTO:s1 -->

## Kayıt bazında

<!-- AUTO:s2 -->
- Ölçüm notu: Kayıt bazında (onay 3 · min 20 s)

| kayıt | ölçüm penceresi | bölüt | tetik | süre medyan | tetik türleri |
|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 48 s | 1 | 0 | 48 s | — |
| cihaz-ble-20261213-113046-968.bin | 55.3 s | 1 | 0 | 55.3 s | — |
| cihaz-ble-20261213-113017-489.bin | 43 s | 1 | 0 | 43 s | — |
<!-- /AUTO:s2 -->

## Gerçek dosya dönüşü (tetik → bayt kesimi)

<!-- AUTO:s3 -->
Aynı tetikler GERÇEK `.bin` üzerinde kesilir: kesim son `\n` sınırına oturtulur,
parçalar birleşince dosya birebir aynı olmalı ve satır toplamı korunmalıdır.
(Rust `session_record::rotate` aynı kuralı yazar: `set_len` ile son satır sonuna kadar,
kalan bayt `carry` olarak yeni dosyanın başına.)

| kayıt | kesim | parça | satır (parça) | satır toplamı | bayt (parça) | bayt toplamı | carry | sonuç |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 0 | 1 | 586 | 586 | 23458 | 23458 | 0 | ✓ bayt+satır bütünlüğü korundu |
| cihaz-ble-20261213-113046-968.bin | 0 | 1 | 3372 | 3372 | 134440 | 134440 | 0 | ✓ bayt+satır bütünlüğü korundu |
| cihaz-ble-20261213-113017-489.bin | 0 | 1 | 538 | 538 | 21018 | 21018 | 0 | ✓ bayt+satır bütünlüğü korundu |
<!-- /AUTO:s3 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s4 -->
- SİMÜLASYON: kayıt 250 ms'lik turlara bölünür; gerçek BLE paket zamanlaması, bağlantı kopması ve operatör etkileşimi yoktur.
- Bölütleme KARARI simülasyonda analiz turunda verilir (üretim modülü `ui/live/segmentTrigger.js`); dosya dönüşünü Rust `session_record::rotate` `link_record_rotate` komutuyla yapar.
- Gerçek dosya dönüşü SİMÜLE EDİLMİŞ tetik anlarında sınanır (yukarıdaki tablo): canlı cihazla uçtan uca koşu bu sondanın kapsamı DEĞİLDİR.
- Tespitler nesne kanıtı değildir: "önemli bulgu" burada ÖLÇÜLMÜŞ bir kural (açıklık + simetri iddiası + metal sınıfı), teşhis değil.
- `kimlik kaybı (bastırılan)` sayısı defterin aynı cismi yeni kimlikle yazdığı durumları gösterir (kutu örtüşmesi); 0 olması kimlik kaybı olmadığını KANITLAMAZ, yalnız bu pencerede bastırma tetiklenmedi demektir.
- Kayıt başına düşen bölüt sayısı veri yoğunluğuna bağlıdır; bu ölçüm 1 dakikalık pencerelerdir, saatlik saha kullanımına ölçeklenmez.
<!-- /AUTO:s4 -->
