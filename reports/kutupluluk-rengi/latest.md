# Kutupluluk rengi — negatif MAVİ, pozitif KIRMIZI (0.4.413)

İstek (operatör): *"boşluk dediğimiz şey negatif veri, yani biz sadece pozitif veriyi
değerlendirerek çizim yapıyoruz ve bunu kırmızı çiziyoruz; negatif veriyi de mavi olarak
çizelim."* Tüm yüzeyler seçildi (CANLI 3D + HİBRİT 3B).

## Kural ve tek kaynak

| Parça | Yer | Ne yapar |
|---|---|---|
| Ölçülen kutupluluk | `ui/hybrid/structureTiers.js` → `det.sign` | Kümenin z-skor işareti: **−1** düşük/negatif bölge · **+1** yüksek tepe |
| Renk kuralı | `ui/hybrid/structureMeshes.js` → `detectionBodyColor(det)` | `sign < 0` → `ANOMALY_SIGN_COLORS.negative` (**0x1f5eff**, doygun mavi) · `sign > 0` → `ANOMALY_SIGN_COLORS.positive` (**0xff4444**, kırmızı) · imzasız kayıt → tür rengi |
| Çağıran 1 | `ui/live/liveScene.js` (`showLiveStructures`) | CANLI 3D gövdeleri |
| Çağıran 2 | `ui/hybrid/unifiedAnalysis.js` (`drawStructures`) | HİBRİT 3B gövdeleri |

Tür sözlüğü (`STRUCTURE_COLORS`) **sınıfın dilidir** ve kutupluluğu kapsayamaz: oda da tünel
de negatif bölgeden gelebilir. Bu yüzden kutupluluk ayrı bir ÖLÇÜLMÜŞ alan olarak taşınır;
renk türden değil işaretten okunur (aynı tür iki kutuplulukta iki renk alır).

İmzasız (eski/elle kurulmuş) kayıtta renk **uydurulmaz** — kaydın tür rengi kalır.
`Number(null) = 0` tuzağı testle kilitli: `sign: null` negatif/pozitif sayılmaz, 0 hiçbir
dala girmez.

## Ölçüm — gerçek kayıtlar (üretim yolu)

Girdi: `%APPDATA%\Votex\recordings` altındaki **10 dolu kayıt**; hat
`recordingDeviceMapping` (hazır 12 sütun profili) → `pointsFromRecordingBase64` →
`planRecording` → `buildDataGrid` → `analyzeLiveCells` (varsayılan eşik %50 → 1,75σ).

| kayıt | nokta | hücre | tespit | **negatif (mavi)** | pozitif (kırmızı) |
|---|---|---|---|---|---|
| `…20261021-145804-380` | 3 280 | 843 | 27 | **3** (1 tünel · 2 boşluk) | 24 metal |
| `…20261021-150159-582` | 1 130 | 151 | 10 | 0 | 10 metal |
| `…20261024-152710-967` | 225 | 192 | 7 | 0 | 7 metal |
| `…20261024-152740-682` | 273 | 147 | 8 | 0 | 8 metal |
| `…20261024-152847-251` | 1 990 | 1 125 | 47 | 0 | 47 metal |
| `…20261025-111538-986` | 1 020 | 594 | 27 | 0 | 27 metal |
| `…20261025-113624-846` | 5 289 | 1 654 | 63 | 0 | 63 metal |
| `…20261025-123347-990` | 1 398 | 886 | 37 | 0 | 37 metal |
| `…20261027-103132-021` | 1 700 | 974 | 34 | 0 | 34 metal |
| `…20261027-105444-442` | 2 922 | 1 101 | 46 | 0 | 46 metal |

**Okuma:** kural artık negatif bir bölge geçtiğinde onu mavi çiziyor (145804-380'de 3 tespit
mavi); ama **10 kaydın 9'unda negatif tespit hiç doğmuyor** — hepsi metal (kırmızı). Yani
"ekranda yalnız kırmızı var" gözleminin sebebi renk değil **veri**: düşük (negatif) bölge,
ölçülen ayak izi kapısını (`VOID_MIN_SPAN_M` + `VOID_MIN_CELLS`) geçmiyor. Eşiği bunun için
indirmek tek hücre gürültüsünü mavi yapar (0.4.397/0.4.398'de ölçüldü, yapılmadı).

Eşik yükseltilip düşürülmediği için bu değişiklik **tespit sayılarını değiştirmez**; yalnız
rengi ölçülen işaretten okur.

## Sınırlar (dürüstçe)

- **Zemin katmanı bu maddenin dışında**: 0.4.398'den beri ölçülen düşük alan hücreleri 3B
  yüzeyde zaten mavi taranıyor (`ui/hybrid/lowField.js`, `LOW_FIELD_RGB`); o katman "iddia"
  değil alan ölçümüdür ve bu değişiklikle karıştırılmamalıdır (biri hücre, öbürü obje).
- **HİBRİT 2B haritasında tespit kutusu yok** — harita hücreleri ve CSV noktalarını çizer;
  hücre renkleri zaten işaretli ölçekten gelir (negatif mavi). Yani "2B haritada tespit
  kutularını boyama" diye bir yüzey yok, uydurulmadı.
- **Etiket (ground truth) yok**: hangi negatif bölgenin gerçek boşluk olduğu bu makinede
  doğrulanmış değil; ölçüm yalnız "renk ölçülen işaretten geliyor ve tespit üretimi
  değişmedi" der.

## Ölçüm testleri

`ui/hybrid/__tests__/detectionPolarityColor.test.js` (4: kural · türden bağımsızlık ·
imzasız kayıt ve `null` tuzağı · ÜRETİM YOLU düşük bölge + tepe → iki kutupluluk, her
tespitte sonlu `sign`) + `ui/live/__tests__/liveScene.test.js` (ölçülen kutupluluk gövde
rengini belirler: negatif tünel mavi, pozitif kırmızı, imzasız oda tür renginde) +
`structureTiers.test.js`. Tam paket **207 dosya / 2 885 test** geçti; `npm run build` ve
`git diff --check` temiz.
