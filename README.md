# Votex — Magnetic Anomaly Analysis

Votex, manyetik anomali haritalarını görselleştiren, maskeleyen ve yorumlayan bir masaüstü analiz uygulamasıdır: Tauri 2 + Rust çekirdeği, Three.js tabanlı 3D sahnesi ve opsiyonel **DTA (Derin Tarama Asistan)** sesli asistan entegrasyonuyla saha verisini karar destekte kullanılabilir hale getirir.

## 📄 Broşür

Ürünün yeteneklerine, sensör teorisine ve mimari yaklaşımına dair üç sayfalık teknik özeti buradan inceleyebilirsiniz:

**[votex.pdf](votex.pdf)** — Manyetik Sensör Teorisi ve Kutuplardan Hasasiyete: renk bantlı harita okuma, OpenCV tabanlı kontur/alan analizi, Rust hızlandırmalı görüntü işleme ve VOTEX–DTA entegrasyonuna genel bakış.

## Öne çıkanlar

- **3D jeofizik görselleştirme** — Three.js sahnesinde yüzey tabanlı anomali maskeleme, hedef birleştirme ve adım/zincir analizi (`chainCues`, spatial hash hızlandırmalı)
- **Legacy DIK görüntüleyici** — arşiv uyumluluğu korunarak birleştirilmiş hedef modeli, ölçülen footprint'ler ve görünürlük denetleyicisi
- **DTA sesli asistan köprüsü** — VOTEX panelinden yazılan sorular DTA'ya (Python/Gemini Live) iletilir; yanıtlar panelde akar, panel istekle DTA penceresini tray'e alıp geri getirebilir
- **Vaka kalıcılığı** — sohbet geçmişi ve analiz oturumu vaka arşivine yazılır, açılışta geri yüklenir
- **Tek komutla sürüm** — `npm run release` senkronize sürüm artışı + testler + Windows kurulum paketleri üretir

## Kurulum (son kullanıcı)

`KURULUM_PAKETLERI/` altındaki birleşik kurulumu kullanın:

- `Votex_<sürüm>_Kurulum.exe` — VOTEX + DTA + runtime'lar (Proton ELIC tarafı; GÖRÜNTÜ · CSV VERİ · HİBRİT · ARAÇLAR · SİSTEM)
- `VotexArtemis_<sürüm>_Kurulum.exe` — ayrı program **VotexArtemis** (Artemis cihazı / LEGACY3DMAG · ARAÇLAR · SİSTEM; DTA'sız, hesap motoru VotexProb.exe)

Kurulum `{autopf}` altına yerleşir; VOTEX verileri `%APPDATA%\Votex`, VotexArtemis verileri `%APPDATA%\VotexArtemis` altında tutulur, DTA yapılandırma, log ve raporları ise `%APPDATA%\DFT\DerinTaramaAsistan` ağacındadır (Program Files yazma gerektirmez).

## Geliştirici

```bash
npm install            # bağımlılıklar
npm run dev            # Vite geliştirme sunucusu (Tauri ile)
npm run build          # Votex (Proton ELIC) ön yüzü → dist/
npm run build:artemis  # VotexArtemis (Legacy3DMAG) ön yüzü → dist-artemis/
npm run test:js        # vitest (600+ test)
npm run check:rust     # cargo check
npm run test:rust      # cargo test --lib
npm run release        # sürüm artışı + testler + NSIS + birleşik setup (iki program)
```

### Sayısal okuma ölçümü (`npm run dta:read`)

Gerçek kayıttan (`%APPDATA%\Votexecordings` — en yeni ölçülebilir kayıt) virgüllü CANLI 3D özetini ÜRETİM zinciriyle üretir, DTA'nın üretim sistem talimatıyla önce metin modeline üç tur, sonra gerçek canlı ses modeline (`gemini-2.5-flash-native-audio-preview-12-2025`) üç oturum sorar; taban/sapma/z/kademe yanıtlarını beklenen değerlerle karşılaştırıp `reports/canli-sinyal/dta-sayisal-okuma.md` dosyasına yazar.

```bash
npm run dta:read                      # özet → metin modeli → canlı model → rapor
DTA_PYTHON=python3 npm run dta:read   # venv dışından Python seçmek için
```

- Ön koşul: `Derin_Tarama_Asistan/.venv` ve `Derin_Tarama_Asistan/config/api_keys.json` içinde `gemini_api_key` (repoda izlenmez).
- Model emekli (404), yoğun (503), kota (429) ya da anahtar/izin hatası olursa komut nedeni **konsola ve rapora** yazar; ölçüm yoksa "yanıt yok" kalır, sayı uydurulmaz.
- Canlı modelin üretim konfigi `[AUDIO]` modalitesi taşır: metin yalnız çıktı transkriptinden okunur.

### Depo düzeni

| Yol | İçerik |
| --- | --- |
| `ui/` | Ön yüz: vanilla JS + Three.js sahne, paneller, Tauri API sarmalayıcıları |
| `src-tauri/` | Rust çekirdek: köprü sunucusu (127.0.0.1:18765), komutlar, ayarlar |
| `Derin_Tarama_Asistan/` | DTA sesli asistan (Python/Tk) — ayrı paketlenir |
| `modules/dft_packager/` | Inno Setup + NSIS paketleme betikleri |
| `scripts/` | `release.mjs`, UI sağlık denetimi, CI yardımcıları |

### Respan Gateway (DTA HUD okuması)

DTA'nın ELIC HUD okuması (`Derin_Tarama_Asistan/actions/compass_reader.py` → `_read_hud_with_gemini`) süreç içi **Respan Gateway** üzerinden gider: `Derin_Tarama_Asistan/actions/respan_gateway.py` mevcut `gemini_api_key` değeriyle (konum `config/api_keys.json`, repoda izlenmez) bir Gemini sağlayıcısı kurar ve OpenAI uyumlu `/v1/chat/completions` isteğini Gemini'ye çevirir. Respan hesabı, `RESPAN_API_KEY`, kredi veya izleme ihracatı **gerekmez**; anahtar yalnız bellekteki config sözlüğünde yaşar, dosyaya/log'a/kullanıcıya yazılmaz. Paket kurulu değilse, anahtar boşsa ya da gateway yanıt vermezse kod doğrudan `google-genai` yoluna düşer — davranış değişmez.

- Kurulum: `.venv\Scripts\python.exe -m pip install --only-binary=:all: respan-gateway==0.3.0` (Python 3.10+; tekerlekler macOS x64/arm64, Linux x64/arm64 glibc 2.28+, Windows x64)
- Odaklı kontrol (yerel sahte sağlayıcı; gerçek anahtar ve dış ağ yok): `.venv\Scripts\python.exe -m pytest Derin_Tarama_Asistan/tests/test_respan_gateway.py -q` → 9 test
- Ölçülen sonuç (30.10.2026, `Derin_Tarama_Asistan/tests/sample_elic_screen.png`): uygulama yolu gateway üzerinden `POST /v1beta/openai/chat/completions` attı (model `gemini-2.5-flash`, içerik parçaları `text + image_url`), HUD alanları okundu (`heading NE/45°`, `depth 1.5 m`, `anomaly_gauge 19`, `active_sensor magnetic`); uçtan uca 66 ms, gateway'in kendi ek yükü ~3,5 ms ve istek `gw.requests()` kaydına düştü (`provider: gemini`, `status: 200`). **Canlı Gemini isteği doğrulanmadı** — bu ortamda sağlayıcı anahtarı yok; yerel ölçüm kablolamayı doğrular, sağlayıcı yanıtını değil.
- Normal çalıştırma: `Derin_Tarama_Asistan\baslat.bat` (veya `python Derin_Tarama_Asistan/main.py`); HUD okuması aynı yoldan geçer. Ölçüm/ayna için Gemini sağlayıcısını başka bir uca yönlendirmek isterseniz `RESPAN_GEMINI_OPENAI_CHAT_URL` ayarlayın (dağıtımda boş kalır). Yerel sunucu kiplini (`gw.serve()`) kullanmıyoruz: gateway süreç içinde çalışır ve dinleyici açmaz.
- Kılavuz: [respan-gateway](https://github.com/respanai/respan-gateway?utm_source=freebuff&utm_medium=paid&utm_campaign=respan-gateway&bfcid=bfc_1.eyJpZCI6ImFiZWFjMmYzLTFiOTctNGJiMC04NmUyLTdiZWIxYzZjZWNlOSIsImMiOiIyMDM2ODZkZS1mMzg0LTQ4NTQtYmViNC1hYzBiYWRmNmM1NTUiLCJrIjoiM2IxMGE4YmUtNzgyOS00MmJhLWFmNmEtYmI0YWUxZTRhY2Y4IiwiaWF0IjoxNzkzMzgyOTMxfQ.PMcqJPJ-xWiJeMMXloNmI0pbsZtuQaSau_Q44yIlQ9E) · [Python paketi v0.3.0](https://github.com/respanai/respan-gateway/blob/v0.3.0/python/README.md)

### Sürümleme kuralı

Sürüm `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`, `modules/dft_packager/DFT_Suite.iss`, `VotexArtemis.iss`, `build_single_setup.py` ve `CHANGELOG.md` arasında senkron tutulur; her işlem sonrası `npm run release` ile yeni kurulum paketleri üretilir. Aynı kaynak ağacı iki program derler: `VITE_APP_MODE=elic` (varsayılan) → `npm run build` + `npm run build:installer` + `build_single_setup.py --skip-tauri` Votex'i, `VITE_APP_MODE=artemis` → `npm run build:artemis` + `npm run build:installer:artemis` + `build_single_setup.py --artemis --skip-tauri` VotexArtemis'i üretir; `npm run release` ikisini birlikte paketler. Ayrıntılar için [AGENTS.md](AGENTS.md).
