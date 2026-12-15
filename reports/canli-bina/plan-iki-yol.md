# Aynı kaydın iki planı — neden farklı ölçü?

<!-- AUTO:s0 -->
- Tarih: 2026-12-14 · kayıt: `cihaz-ble-20261209-220630-350.bin` (194780 B)
- Eşleme: 13 rol (kayıt künyesi) · birim m
<!-- /AUTO:s0 -->

## Ölçüm — aynı kayıt, iki nokta kümesi

<!-- AUTO:s1 -->
| | Uygulamanın oynatması (iz ızgarası) | Adım ızgarası yolu (rapor planı) |
|---|---|---|
| Nokta kümesi | 0 konum · 38 iz noktası (iz ızgarası (radarPoints)) | 4834 ızgara noktası |
| Çerçeve | 20,0 m × 10,0 m | 30,0 m × 30,0 m |
| Izgara | 40 × 40 · 38 hücre | 30 × 30 · 900 hücre |
| Tespit | 2 | 6 |
| Gövde | 0 | 0 |
| Montaj | montaj: duvar parçası yok | montaj: 0 kapalı bileşen · 1 koridor · 0 tek duvar |
| Plan | bina ayak izi planı (tespit): 6 köşe · 3 dikey + 3 yatay duvar · kapalı halka · 1,5 × 0,8 m | bina ayak izi planı (montaj): 4 köşe · 2 dikey + 2 yatay duvar · kapalı halka · 5,0 × 18,0 m |
<!-- /AUTO:s1 -->

## Fark neden doğuyor — ölçülen sebep

<!-- AUTO:s2 -->
- **Konum kanalı:** kayıtta 0 konum noktası çıktı (4834 satır). Sebep künyede yazılı: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %1,3 ≤ %20 · salınım 1380 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil.
- **Uygulama yolu:** konum noktası olmadığı için oynatma İZ IZGARASINI kullanır (38 nokta; iz ızgarası — konum adım izinden (4 adım · 2.6 m · ±0.7 m) · 6 ölçülen hücre + 32 koridor hücresi (±1.0 m ayak izi varsayımı) · referans: baş+son duruş (kayma düzeltildi) · 637 dönme okuması atıldı). Izgara 40 × 40, çerçeve 20,0 m × 10,0 m → plan: bina ayak izi planı (tespit): 6 köşe · 3 dikey + 3 yatay duvar · kapalı halka · 1,5 × 0,8 m.
- **Adım ızgarası yolu:** aynı 4834 satırın TAMAMI tarama sırası olarak ızgaraya yayılır (4834 nokta). Izgara 30 × 30, çerçeve 30,0 m × 30,0 m → plan: bina ayak izi planı (montaj): 4 köşe · 2 dikey + 2 yatay duvar · kapalı halka · 5,0 × 18,0 m.
- Farkın kaynağı TEK: nokta kümesi. Uygulama yalnız izin geçtiği hücreleri görür (küçük yüzey); adım yolu tüm taramayı kendi kafesine yayar (30 × 30 m). Aynı ham satırlar, iki farklı geometri.
- Bu yüzden rapordaki 5,0 × 18,0 m plan ekrandaki 1,5 m halkanın "büyük hâli" DEĞİLDİR: farklı nokta kümesinden doğan ayrı bir çıktıdır. Adım ızgarası ölçülmüş konum taşımaz; nesne kanıtı sayılmaz.
<!-- /AUTO:s2 -->

## Uygulamada görünüm

<!-- AUTO:s3 -->
- Konum yolu planı 3B'de **camgöbeği**, adım ızgarası planı **turuncu** ve "adım ızgarası yolu" künyesiyle çizilir (aynı sahne, aynı kadraj).
- İkinci plan `liveStepGridPlan` (üretim zinciri) üretir; kayıt yüklenince bir kez kurulur, oynatma karesinde çizilir.
- Ekran görüntüsü: `reports/canli-bina/plan-iki-yol-ekran.png`.
<!-- /AUTO:s3 -->

## Sınırlar

<!-- AUTO:s4 -->
- Bu ölçüm tek kayıt içindir (`VOTEX_RECORD_DIR` / `VOTEX_PLAN_RECORD` ile değiştirilebilir); başka kayıtta sayılar değişir.
- Adım ızgarasında hücre = tarama sırası; metre, ızgaranın kendi yerleşiminden gelir, sahadaki ölçü doğrulaması değildir.
- Rapor bu betiğin çıktısıdır: sayılar AUTO bloğundan gelir, elle yazılmaz.

---

Ham ölçüm: `reports/canli-bina/plan-iki-yol.json` · betik: `scripts/canliPlanYollariProbe.mjs`
<!-- /AUTO:s4 -->
