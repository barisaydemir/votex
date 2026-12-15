# Canlı sinyal — kalibrasyon kayması denetimi (Fikir 10)

<!-- AUTO:s0 -->
- Kimlik klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\identity`
- Denetlenen oturum: 11 · kabul edilen kalibrasyon: **0**
- Kayma eşiği: **%5** (göreli ölçek)
- Gürültü tekrarı: 200 sentetik koşum
- Ölçüm: 2026-12-13T13:09:51.121Z
<!-- /AUTO:s0 -->

## Gerçek kimlik oturumları

<!-- AUTO:s1 -->
| oturum | kabul | X birim/m | Y birim/m | sütunlar | sonuç |
|---|---|---|---|---|---|
| kimlik-pencereleri-20261118-160731-243.json | ⛔ | — | — | — | kaydır X penceresi yetersiz (0 < 40 satır) — ölçüm yapılmadı |
| kimlik-pencereleri-20261116-155857-566.json | ⛔ | — | — | — | kaydır Y penceresi yetersiz (17 < 40 satır) — ölçüm yapılmadı |
| kimlik-pencereleri-20261030-182533-001.json | ⛔ | — | — | — | kaydır X penceresi yetersiz (0 < 40 satır) — ölçüm yapılmadı |
| kimlik-pencereleri-20261030-172423-714.json | ⛔ | — | — | — | eksenler ayrışmadı (#10 karşı kaydırmada 36,08× · #7 24× gürültü) — dönen çift konum sayılmaz |
| kimlik-pencereleri-20261030-171955-000.json | ⛔ | — | — | — | kaydır Y penceresi yetersiz (23 < 40 satır) — ölçüm yapılmadı |
| kimlik-pencereleri-20261030-170813-112.json | ⛔ | — | — | — | kaydır Y penceresi yetersiz (23 < 40 satır) — ölçüm yapılmadı |
| kimlik-pencereleri-20261030-160640-114.json | ⛔ | — | — | — | kaydırmada eşik üstü tepki yok (X #10 · Y — · eşik 5× gürültü) — konum sütunu kanıtlanmadı |
| kimlik-pencereleri-20261030-154618-693.json | ⛔ | — | — | — | eksenler ayrışmadı (#12 karşı kaydırmada 0× · #10 50,67× gürültü) — dönen çift konum sayılmaz |
| kimlik-pencereleri-20261030-154617-208.json | ⛔ | — | — | — | eksenler ayrışmadı (#12 karşı kaydırmada 0× · #10 50,67× gürültü) — dönen çift konum sayılmaz |
| kimlik-pencereleri-20261030-152624-758.json | ⛔ | — | — | — | eksenler ayrışmadı (#2 karşı kaydırmada 0,5× · #12 21× gürültü) — dönen çift konum sayılmaz |
| kimlik-pencereleri-20261030-083240-082.json | ⛔ | — | — | — | kaydır X penceresi yetersiz (0 < 40 satır) — ölçüm yapılmadı |

### Gerçek kayma — ölçülemedi

- **Kabul edilen kalibrasyon 0/11**; referans/artık çifti kurulamadı → gerçek saha kayma sıklığı **ölçülmedi** (0 yazmak "kayma yok" demek olurdu).

### Kabul edilmeyenlerin sebebi

- **3** × kaydır X penceresi yetersiz (0 < 40 satır) — ölçüm yapılmadı
- **2** × kaydır Y penceresi yetersiz (23 < 40 satır) — ölçüm yapılmadı
- **2** × eksenler ayrışmadı (#12 karşı kaydırmada 0× · #10 50,67× gürültü) — dönen çift konum sayılmaz
- **1** × kaydır Y penceresi yetersiz (17 < 40 satır) — ölçüm yapılmadı
- **1** × eksenler ayrışmadı (#10 karşı kaydırmada 36,08× · #7 24× gürültü) — dönen çift konum sayılmaz
- **1** × kaydırmada eşik üstü tepki yok (X #10 · Y — · eşik 5× gürültü) — konum sütunu kanıtlanmadı
- **1** × eksenler ayrışmadı (#2 karşı kaydırmada 0,5× · #12 21× gürültü) — dönen çift konum sayılmaz
<!-- /AUTO:s1 -->

## Sentetik eşik ölçümü (gerçek ölçüm değil)

<!-- AUTO:s2 -->
- Bilinen kaydırma: X 1250 · Y 1180; gürültü SD 2 sayaç; 200/200 ölçüm kabul edildi
- X sapması: medyan **+0%** · p95 **+0,1%** · en yüksek **+0,1%**
- Y sapması: medyan **+0%** · p95 **+0,1%** · en yüksek **+0,2%**
- Eşik **%5**: sentetik gürültünün p95'inin üstünde pay bırakır; gerçek saha tekrarıyla DOĞRULANMADI.
<!-- /AUTO:s2 -->

## Sentetik kayma kararları (kural doğrulaması)

<!-- AUTO:s3 -->
| durum | kod | satır |
|---|---|---|
| +0% | stable | kalibrasyon kayması: sabit · X 0% · Y 0% · eşik %5 (en büyük X) |
| +4% / +3% | stable | kalibrasyon kayması: sabit · X +4% · Y +3% · eşik %5 (en büyük X) |
| +5,1% | drift | kalibrasyon kayması: KAYMA · X +5,1% · Y 0% · eşik %5 (en büyük X) |
| −4% / −3% | stable | kalibrasyon kayması: sabit · X −4% · Y −3% · eşik %5 (en büyük X) |
| sütun değişti | incompatible | kalibrasyon kayması: karşılaştırılamaz — sütun eşlemesi değişti (X #2→#4 · Y #3→#5) |
| işaret döndü | incompatible | kalibrasyon kayması: karşılaştırılamaz — eksen işareti döndü (X 1→-1 · Y 1→1) |
<!-- /AUTO:s3 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s4 -->
- **Gerçek saha kayma sıklığı ölçülmedi**: arşivde kabul edilen kalibrasyon yoksa referans/artık çifti kurulamaz; "0 kayma" yazmak ölçüm değil, yokluk olurdu.
- Sentetik bilinen kaydırma + gürültü gerçek ölçüm DEĞİLDİR: eşik, sentetik gürültünün p95'inin üstünde bir tasarım payıdır; sahada doğrulanmadı.
- Ground truth (yer gerçeği) yok: kalibrasyon ölçeği 1 m kaydırmanın kendisine bağlıdır; kaydırma 1 m değilse ölçek bozulur ve kayma denetimi de yanıltır.
- Ölçek cihazın kendi sayacındadır (`birim/m`); "cm/m" iddiası yoktur.
- Gerçek saha kaydı simüle edilmedi; BLE zamanlaması/operatör etkileşimi yoktur.
<!-- /AUTO:s4 -->
