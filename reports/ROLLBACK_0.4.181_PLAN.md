# VOTEX 0.4.181'e Dönüş — Araştırma ve Uygulama Planı

Tarih: 5 Ekim 2026 · Dal: `cursor/legacy-dik-viewer-fixes` · HEAD `5852cde` (0.4.173) · Güncel sürüm 0.4.220

## 1. Temel bulgu

0.4.181'in **kaynak kodu kurtarılamaz**. Git'te 0.4.181 commit'i/tag'i yok (son commit 0.4.173,
tek tag `v0.4.21`); 174→220 arası tüm sürümler yalnızca commit edilmemiş çalışma ağacında
ve sürüm dosyalarında yaşıyor. VS Code local history en yeni 24 Eylül (0.4.181'den önce),
`C:\votex` 0.4.137, `D:\Votexyeni` eşleşmiyor. Shadow copy sorgusu "Access denied" verdi.

0.4.181'in **çalıştırılabilir paketi diskte ve doğrulanmış durumda**:

| Artefakt | Boyut | SHA256 (ilk 16) |
| --- | --- | --- |
| `KURULUM_PAKETLERI/Votex_0.4.181_Kurulum.exe` | 273.244.798 B | `004e413645f94673` |
| `modules/dft_packager/dist/DFT_Suite_Setup_0.4.181.exe` | aynı | `004e413645f94673` |
| `target/release/bundle/nsis/Votex_0.4.181_x64-setup.exe` | 219.927.533 B | — |

Kurulu `C:\Program Files\VOTEX\Votex.exe` **halen 0.4.181** (hash `5a054e9f490ea36a`).
`C:\Program Files\DFT_Suite` yalnızca `unins001.*` içeriyor → 0.4.220 yükseltmesi
VotexProb.exe üzerinde yarım kalmış, kurulum onarılmalı.

## 2. Kritik kanıt: mtime ile 0.4.181 sınırı

0.4.181 kurulumu **28 Eylül 2026 12:27**'de üretildi. Bu tarihten önce dokunulmuş dosyaların
içeriği 0.4.181 ile birebir aynıdır (yüksek güven).

- **28 dosya bu sınırın önünde → dokunulmadan KORUNACAK**
- **143 dosya sınırın sonrasında → geri alma yüzeyi**

Korunacaklar arasında 0.4.181'in kendi yeni dosyaları da var (untracked olmaları yanıltıcı):
`ui/ui/stageLayout.js`, `ui/ui/__tests__/stageLayout.test.js`, `Derin_Tarama_Asistan/dta_user_data.py`,
`Derin_Tarama_Asistan/tests/test_ui_status_badges.py`, `test_votex_profile_isolation.py`,
`ui/ui/dtaChatPanel.js`, `src-tauri/src/dta_chat.rs`, `ui/viewer/legacyDtaBridge.js`.

## 3. Yedek (atlandı)

`D:\votex_Artemis_backup_220\`
- `tracked_changes.patch` — 108 tracked dosyadaki tüm değişiklikler (611 KB)
- `untracked_files.tar.gz` — 63 yeni dosya (22,8 MB, 63/63 doğrulandı)
- `BASE_HEAD.txt` — `5852cde`

## 4. Geri alınacak özellik blokları (yüksekten düşüğe risk)

| Blok | Sürümler | Ana dosyalar | Not |
| --- | --- | --- | --- |
| ELIC doğrulama çekirdeği + UI | 192, 194, 195 | `src-tauri/src/elic_verify.rs`, `ui/viewer/elicMarkers.js`, `elicVerifyParams.js`, `elicReportExport.js`, `src-tauri/src/commands/csv_cmds.rs`, `src-tauri/src/lib.rs`, `ui/ui/csvPanel.js` | **193/194/195 birbirine bağlı**, tek blok kaldırılmalı |
| Çekim arşivi (foto/rapor) | 198, 205, 206 | `src-tauri/src/csv_shot_archive.rs`, `commands/csv_shot_cmds.rs`, `ui/ui/csvShotArchive.js`, `commands/mod.rs` | 204 lightbox aynı akışta |
| Metal kademeleri / şekil analizi | 209, 218, 219 | `ui/viewer/magneticShapeAnalysis.js`, `ui/viewer/csvOverlay.js`, `ui/ui/csvPanel.js`, `index.html` | 219 kademe etiketleri 218'e bağlı |
| Ölçek denetimi / ölçümlü çizim | 214 | `ui/viewer/measuredScale.js`, `ui/ui/scaleAudit.js`, builders (metal, chamber, shaft, tunnel, water, tierGhost), `ui/app/state.js`, `viewEnhancements.js`, `ground.js`, `metalAlarm.js` | en geniş dokunuş yüzeyi |
| Ölçüm kapsamı notları | 215 | `ui/viewer/scopeNotes.js`, legacy DIK model/export/AI/map, `legacyReportController.js`, `legacyVisualizationController.js` | 21 kopyayı 9 sabide toplayan refactor; geri alma riskli, korumak önerilir |
| HUD temizliği (ELIC/derinlik) | 216, 217 | `src-tauri/src/preprocess.rs`, `ui/viewer/colors.js`, `stageHud.js` | 216 "geniş harita silinmez" düzeltmesi — düzeltme, korumak önerilir |
| Derinlik birim gösterimi | 210 | `ui/viewer/depthDisplay.js`, `analysisPanel.js`, `structureList.js`, `reportExport.js`, `csvHeatmap.js`, `pick.js`, `liveProbe.js`, builders | |
| Yapı/hint yeniden düzenlemesi | 211-213 civarı | `src-tauri/src/structures/*`, `analysis/*`, `ui/viewer/hintEngine.js`, `ui/ui/structureList.js` | 10-02 00:25–01:01 kümesi |
| DTA gecikme tanılama | 182, 183, 188 | `ui/viewer/legacyGeothermalAi.js`, `Derin_Tarama_Asistan/main.py` | |
| Gemini Live VAD / Türkçe akış | 184, 187 | `Derin_Tarama_Asistan/*`, `ui/viewer/legacyDtaBridge.js` bağlantıları | |
| Taşınabilir VPE + gömülü DTA | 185, 186 | `src-tauri/src/prob_client/launch.rs`, `modules/dft_packager/prepare_installer.py` | **paketleme altyapısı — korumak önerilir** |
| `scripts/live` CDP harness | 207 | `scripts/live/*` | test aracı, kullanıcı yüzü değil |

## 5. Korunacaklar (bunları geri alma)

1. **0.4.196 `csvPanel` `t` import düzeltmesi** — geri alınırsa CSV Dosyası Seç akışı ReferenceError ile çöker (gerçek çökme, 0.4.192-195'i etkiliyordu).
2. **0.4.206** `pick_image_file` boş dosya adı (Windows diyaloğu hatası).
3. **0.4.190** ters clamp / ELIC 3D panic düzeltmesi (uygulama kapanmasını önlüyor).
4. **0.4.191** ilk-virgül-ondalık CSV okuma + küre ölçekleme.
5. **0.4.220** Inno `CloseApplicationsFilter` + paketleme/sağlık kontrolü altyapısı.
6. 28 dosyalık "0.4.181 ile birebir" kümesi (§2).
7. `scripts/release.mjs`, `build_single_setup.py`, VPE gömülü paketleme.

## 6. Uygulama fazları

**Faz 0 — güvenlik (tamamlandı):** §3 yedeği + doğrulama.

**Faz 1 — envanter ve bağımlılık haritası:** Her blok için "hangi dosyada hangi satırlar" çıkarımı;
`git diff` üzerinden blok bazlı hunk listesi. Çıktı: `reports/rollback_181_blocks.md`.

**Faz 2 — düşük bağımlılıklı kaldırmalar (güvenli):** `scripts/live` (207), `magneticShapeAnalysis` (218-219),
`csvShotArchive` + Rust komutları (198/205), `elicVerifyParams` (195), `elicReportExport` (194), `depthDisplay` (210).
Her adımda `npm run test:js` + `cargo check`.

**Faz 3 — yüksek bağımlılıklı kaldırmalar:** ELIC doğrulama zinciri (192-195), `measuredScale` (214) ve
türevleri, `scopeNotes` (215 — koruma kararına bağlı), yapı/hint kümesi.

**Faz 4 — DTA katmanı:** gecikme tanılama (182/183/188), Gemini VAD (184), Türkçe akış (187).
`Derin_Tarama_Asistan/tests/*` içindeki yeni testlerin kaldırılması/açılması.

**Faz 5 — doğrulama:** `npm run test:js` · `cargo check --manifest-path src-tauri/Cargo.toml` ·
`git diff --check` · `python modules/dft_packager/build_single_setup.py --check-ui` ·
elle: DIK görünümü, CSV paneli, 3B sahne, DTA sohbet.

**Faz 6 — sürüm ve paket:** `scripts/release.mjs` ile senkron 0.4.221 bump + CHANGELOG bölümü +
lockfile + NSIS + birleşik kurulum + hash doğrulaması.

## 7. Riskler

- **Kritik:** 182→220 arası *düzeltmeler* özellikle geri alınırsa uygulama yeniden çöker/yavaşlar
  (bkz. §5). Bu yüzden düzeltmeler korunuyor; geri alınan şey özellik katmanı.
- `legacyDikPanel.js` / `legacyDikOverlay.js` AGENTS.md'de büyük koordinatör olarak tanımlı;
  214-219 dokunuşları bu iki dosyada birikir, sürüm sözleşmesi (`legacyTargetSession`,
  `numberingDirection`) bozulursa görünürlük testleri kırılır.
- UI sağlık kontrolü (`panel-ops · panel-stage · panel-intel`) kaldırma sonrası yeniden doğrulanmalı.
- Commit edilmemiş 108 tracked değişiklik: geri alma bunların üzerine yazılır; yedek zorunlu.

## 8. Beklenen sonuç

Uygulama 0.4.181'in görünür davranışını (mikrofon göstergesi, tablette büyük kontroller,
klavye kısayolları, kalıcı bağlantı tanılama; ELIC doğrulama kutusu, çekim arşivi, metal
kademeleri, ölçek denetimi görünmez) 0.4.221 paketiyle sunar; derleme/paketleme altyapısı
ve yukarıdaki düzeltmeler korunur.