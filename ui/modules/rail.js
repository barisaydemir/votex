/**
 * rail.js — Sol modül rayı: her modül kendi ekranını açar.
 *
 * Modüller:
 *   image   → GÖRÜNTÜ (DTA / Proton ELIC) — varsayılan ekran
 *   csv     → CSV / Excel verisi
 *   legacy  → LEGACY3DMAG (JSON dik tarama)
 *   tools   → ARAÇLAR (analiz, rapor, dışa aktarma, ölçüm)
 *   hybrid  → HİBRİT analiz (image + csv)
 *   live    → CANLI 3D (cihaz akışı + kayıt/oynatma; ağır analiz yapmaz)
 *   recording → KAYIT ANALİZİ (tek çekim, tek analiz: çiz/aday/ele)
 *   sys     → SİSTEM (lisans, DTA/VPE, arşiv, güncelleme)
 *
 * Davranış:
 *   - body[data-mod] + ops-core / fold-zone görünürlüğü ile her modülün
 *     kendi ekranı açılır; CSV, LEGACY3DMAG ve ARAÇLAR ayrı üst sekmelerdir.
 *     Aktif olmayan modülün kontrolleri gizlenir.
 *   - Modül JS'i ilk açılışta lazy yüklenir (csvPanel, unifiedPanel) —
 *     three.js + CSV motoru yalnızca ihtiyaç olunca yüklenir.
 *   - 3D sahne katmanları modüle göre gösterilir (DTA / CSV / ipuçları).
 *
 * API:
 *   bindModuleRail()   — ray butonlarını bağla + ilk modülü uygula
 *   setModule(name)    — programatik modül değiştir
 *   activeModule()     — şu anki modül adı
 */

import { state } from "../app/state.js";
import { heartbeatSet, heartbeatBusy } from "../ui/heartbeat.js";
import { isHintsVisible } from "../viewer/hintEngine.js";
import { invalidate } from "../viewer/scene.js";
import {
  WORLD_CSV,
  countWorldObjects,
  isHintLayer,
  layerVisibleInWorld,
  worldForModule,
} from "../app/worldLayers.js";
import {
  defaultModuleFor,
  isArtemisMode,
  isModuleAllowed,
  moduleFoldGroups,
  moduleRegistry,
  modulesForMode,
} from "../app/appMode.js";
import { applyIntelGroups } from "../app/intelPanels.js";
import { readUiMemory, rememberModule, resolveStartModule } from "../app/uiMemory.js";
import { ANALYTICS_EVENTS, trackEvent } from "../app/analytics.js";
import { syncStagePaneTab } from "../ui/stageLayout.js";
import { paintScreenActions } from "../app/screenActions.js";

// Tüm modüllerin sözlüğü ve her modülün gösterdiği üst içerik, modül
// sahipliğinin TEK kaynağından gelir (ui/app/appMode.js → MODULE_REGISTRY).
// Hangilerinin BU derlemede görüneceğini mod belirler; VotexArtemis'te
// live · legacy · tools · sys kalır (CANLI 3D 0.4.456'da paylaşılan modül
// oldu: bağlı cihazın akışı Artemis'te de canlı 3B çizilir).
// Burada paralel bir liste TUTMAYIN.
const MODULES = moduleRegistry();

/** hangi modülde hangi üst içerik görünür (other `hidden`) — kayıttan türer */
const FOLD_GROUPS = moduleFoldGroups();

/**
 * Lazy modül yükleyicileri — modül adı → STATİK import.
 *
 * Specifier'lar bilerek yazılıdır: Vite chunk'ları ancak statik
 * `import("...")` ifadelerinden görebilir, hesaplanan/URL tabanlı import
 * pakete girmez (kurulumda 404 olur). Kayıttaki `entry` (depo göreli yol)
 * bu specifier ile AYNI dosyayı göstermek zorundadır —
 * ui/app/__tests__/appMode.test.js bunu doğrular.
 */
const LAZY_LOADERS = {
  csv: async (current = () => true) => {
    const { bindCsvPanel } = await import("../ui/csvPanel.js");
    if (current()) bindCsvPanel();
  },
  hybrid: async (current = () => true) => {
    const { bindUnifiedPanel } = await import("../hybrid/unifiedPanel.js");
    if (current()) bindUnifiedPanel();
  },
  live: async (current = () => true) => {
    const { bindLivePanel } = await import("../live/livePanel.js");
    if (current()) bindLivePanel();
  },
  recording: async (current = () => true) => {
    // KAYIT DESTESİ (kaydet · ad · seç · oynat · kare) üç ekranda AYNI
    // bileşendir; bu sekmede de canlı panel bağlayıcısı koşar. Aksi hâlde
    // deste burada ölü kalıyordu (radar yükleyicisi bunu zaten yapıyor).
    const [{ bindLivePanel }, { bindRecordingPanel }] = await Promise.all([
      import("../live/livePanel.js"),
      import("../recording/recordingPanel.js"),
    ]);
    if (current()) {
      bindLivePanel();
      bindRecordingPanel();
    }
  },
  // RADAR sekmesi TEK kayıt/oynatma panelini paylaşır: aynı bağlayıcı koşar
  // (ikinci bir dinleyici/ID yok), böylece kayıt düğmeleri burada da çalışır.
  radar: async (current = () => true) => {
    const { bindLivePanel } = await import("../live/livePanel.js");
    if (current()) bindLivePanel();
  },
};

let _panelsPrepared = false;

function sectionByLabel(root, label) {
  return [...root.querySelectorAll("details.tree-section")]
    .find((el) => el.querySelector(":scope > summary .tree-label")?.textContent?.trim() === label);
}

/**
 * Mevcut DOM düğümlerini yeni üst sekmelere taşır.
 * ID'ler değişmediği için main.js ve csvPanel.js bağlayıcıları bozulmaz.
 */
function prepareModulePanels() {
  if (_panelsPrepared) return;
  _panelsPrepared = true;

  const foldZone = document.getElementById("panel-fold-zone");
  if (!foldZone) return;

  // JSON kutusunu CSV akışından çıkarıp kendi üst sekmesine al.
  const legacyBox = document.getElementById("legacy-dik-box");
  if (legacyBox) {
    const legacyFold = document.createElement("details");
    legacyFold.className = "dta-settings-fold module-tab-fold";
    legacyFold.id = "legacy-fold";
    legacyFold.dataset.fold = "legacy";
    legacyFold.innerHTML = `
      <summary>
        <span class="panel-tag">JSON</span>
        <span>LEGACY3DMAG · DİK ÇEKİM (JSON · CSV · DAT)</span>
      </summary>
      <div class="dta-settings module-tab-body" id="legacy-panel"></div>`;
    legacyFold.querySelector("#legacy-panel").appendChild(legacyBox);
    foldZone.appendChild(legacyFold);
  }

  // Cihaz bağlantısı kutusunu (BLE/COM) KENDİ üst sekmesine al. Fold sahibi
  // ARAÇLAR'dır (paylaşılan modül) → kutu TEK kopyayla hem VOTEX'te hem
  // VOTEXARTEMIS'te görünür. Üst içerik kimliği tek modüle ait olur
  // (appMode.test.js kuralı); ikinci kutu/kopya üretilmez.
  const deviceBox = document.getElementById("bt-device-box");
  if (deviceBox) {
    const deviceFold = document.createElement("details");
    deviceFold.className = "dta-settings-fold module-tab-fold";
    deviceFold.id = "device-fold";
    deviceFold.dataset.fold = "device";
    deviceFold.innerHTML = `
      <summary>
        <span class="panel-tag">LINK</span>
        <span>📱 CİHAZ BAĞLANTISI · BLE / COM</span>
      </summary>
      <div class="dta-settings module-tab-body" id="device-panel"></div>`;
    deviceFold.querySelector("#device-panel").appendChild(deviceBox);
    foldZone.appendChild(deviceFold);
  }

  // Analiz araçları, rapor/dışa aktarma ve ölçüm araçlarını tek üst sekmede topla.
  const toolsFold = document.createElement("details");
  toolsFold.className = "dta-settings-fold module-tab-fold";
  toolsFold.id = "tools-fold";
  toolsFold.dataset.fold = "tools";
  toolsFold.innerHTML = `
    <summary>
      <span class="panel-tag">TOOLS</span>
      <span>ARAÇLAR · ANALİZ VE DIŞA AKTARMA</span>
    </summary>
    <div class="dta-settings module-tab-body" id="tools-panel"></div>`;
  const toolsBody = toolsFold.querySelector("#tools-panel");
  const opsA = document.getElementById("ops-core-a");
  const opsB = document.getElementById("ops-core-b");
  if (opsA) {
    const analysisTools = sectionByLabel(opsA, "ANALİZ ARAÇLARI");
    const tools = sectionByLabel(opsA, "ARAÇLAR");
    if (analysisTools) toolsBody.appendChild(analysisTools);
    if (tools) toolsBody.appendChild(tools);
    const freeDraw = document.getElementById("fd-panel");
    if (freeDraw) toolsBody.appendChild(freeDraw);
  }
  if (opsB) {
    for (const label of ["OTURUMLAR", "3D ÖLÇÜM", "DERİNLİK PROFİLİ"]) {
      const section = sectionByLabel(opsB, label);
      if (section) toolsBody.appendChild(section);
    }
  }
  foldZone.appendChild(toolsFold);
}

let active = defaultModuleFor();
// Her `setModule` çağrısı yeni bir nesil açar. Async chunk yüklemesi/sekme
// temizliği bitene kadar operatör başka sekmeye geçebilir; eski çağrının
// sahneye katman eklemesi (özellikle 3D RADAR) yeni sekmenin üstünde kalırdı.
let _moduleEpoch = 0;
// main.js CSV bağlayıcısını başlangıçta kurduğu için ikinci kez bağlamayalım.
// Artemis derlemesinde CSV/GÖRÜNTÜ yok; LEGACY3DMAG panelini main.js bağlar.
const loaded = new Set(isArtemisMode() ? ["legacy"] : ["image", "csv"]);

// ── 3D katmanlar: modül/dünya → görünürlük ──

/**
 * Sahne katman görünürlüğünü uygular. Her sekme tek bir 3B dünya gösterir:
 * GÖRÜNTÜ → ELIC, CSV/LEGACY3DMAG → CSV verisi; HİBRİT → operatörün panelden
 * seçtiği dünya (`state.hybridWorld`).
 *
 * Neden: her dünya kendi ölçeğinde çizilir. ELIC görüntü dünyası (`dta` +
 * `hint-dta`) GÖRÜNTÜ sekmesinin "Harita okuma scalası" (ör. 109 m) ile, CSV
 * veri dünyası (`csv` + `hint-csv`) kendi küpüyle ölçeklenir; hibrit metraj
 * çerçevesi (ör. 10 m) bunlardan bağımsızdır. Üçünü aynı anda çizmek üst üste
 * binmiş, uyuşmayan ölçekte "3 ayrı 3B harita" görüntüsü üretiyordu.
 * Kararın tek kaynağı `ui/app/worldLayers.js`.
 *
 * @returns {{world: string|null, drawn: number}} gösterilen dünya ve o
 *   dünyadaki katman sayısı (görünürlükten bağımsız — "boş görünüm" uyarısı)
 */
export function applyLayerVisibility() {
  const scene = state.scene;
  if (!scene) return { world: null, drawn: 0 };

  const world = worldForModule(active, state.hybridWorld);

  scene.traverse((obj) => {
    const layer = obj.userData?.votexLayer;
    if (!layer) return;
    // Geriye dönük `hint` katmanı dünyasız: yalnız kullanıcı tercihine uyar.
    if (layer === "hint") { obj.visible = isHintsVisible(); return; }
    obj.visible = world !== null
      && layerVisibleInWorld(layer, world)
      && (!isHintLayer(layer) || isHintsVisible());
  });
  // CSV overlay (kendi başına bir kök) aynı kurala uyar.
  if (state.csvOverlay) state.csvOverlay.visible = world === WORLD_CSV;
  invalidate();
  return { world, drawn: world === null ? 0 : countWorldObjects(scene, world) };
}

// ── Ekran görünürlüğü (ops-core + fold-zone) ──
function applyScreen() {
  const isImage = active === "image";

  // Görüntü çekirdeği (#ops-core-a / #ops-core-b) yalnız image modülünde
  document.querySelectorAll(".ops-core").forEach((el) => {
    el.hidden = !isImage;
  });

  // Fold bölgesi: sadece aktif modülün üst sekme içeriği görünür
  const showList = FOLD_GROUPS[active] || [];
  document.querySelectorAll("[data-fold]").forEach((el) => {
    const on = showList.includes(el.id);
    el.hidden = !on;
    if (on) el.open = true;
  });

  // data-mod-show elemanları (ör. split-heatmap sadece CSV'de)
  document.querySelectorAll("[data-mod-show]").forEach((el) => {
    const sets = el.dataset.modShow.split(",").map((s) => s.trim());
    const show = sets.includes(active);
    el.hidden = !show;
    el.style.display = show ? "" : "none";
  });

  // Sağ panel (INTEL) modüle göre AYRI gruplardır: GÖRÜNTÜ'nün analiz raporu
  // (varsayılan) ve HİBRİT'in kendi yapı listesi. Karar `ui/app/intelPanels.js`
  // içindedir; burada yalnız uygulanır — panele ikinci bir görünürlük kuralı
  // yazmayın.
  applyIntelGroups(active);
}

export async function setModule(name) {
  if (!MODULES[name] || !isModuleAllowed(name)) name = defaultModuleFor();
  const prev = active;
  active = name;
  const epoch = ++_moduleEpoch;
  const current = () => epoch === _moduleEpoch && active === name;

  // MODÜL DAMGASI HEMEN: `await`den ÖNCE yazılır. Gecikirse aynı sekmeye
  // yapılan ikinci çağrı (hızlı çift tıklama/ölçüm aracı) yeni nesil açar ve
  // ilk çağrının lazy bağlaması `current()` kapısında düşer — panel bir daha
  // bağlanmaz (0.4.713'te ölçüldü: KAYIT ANALİZİ listesi boş kaldı).
  const switched = document.body.dataset.module !== name;
  document.body.dataset.module = name;
  applyScreen();

  // HUD KAPANIŞI — TEK YOL. HUD (pusula + derinlik cetveli + ray üzerindeki
  // "şimdi" kutusu) çizilen 3B çıktının parçasıdır: sekme değişince kapanır.
  // Kapatılmazsa yeni sekmede eski modülün ölçeği "hâlâ buradayım" gibi okunur
  // (0.4.713'te gerçek uygulamada ölçüldü: CANLI 3B → GÖRÜNTÜ/ARAÇLAR ve
  // HİBRİT → GÖRÜNTÜ geçişlerinde görünür kalıyordu). Sekmeye giren modül
  // kendi HUD'unu kendi durumundan geri kurar (KAYIT ANALİZİ redraw, 3D RADAR
  // açılış, GÖRÜNTÜ yüzeyi) — bu yüzden gizleme tek yerde ve KOŞULSUZdur;
  // modül dalları kendi gizleme kopyasını YAZMAZ.
  if (switched) {
    try {
      const { hideStageDepthFocus } = await import("../ui/stageDepthFocus.js");
      // HOVER de sekmenin çıktısıdır: imleç kıpırdamadan sekme değişirse çip
      // eski sekmenin gövdesini gösteriyordu (ölçüldü: pointerleave ateşlenmez).
      // Bırakma tek yerde — paneller kendi kopyasını yazmaz.
      const { releaseLiveBodyPickHover } = await import("../live/liveBodyPick.js");
      // Sekme bu chunk çözülürken yine değiştiyse karar YENİ çağrınındır.
      if (current()) {
        hideStageDepthFocus();
        releaseLiveBodyPickHover();
      }
    } catch (e) {
      console.warn("[Rail] HUD kapanışı:", e);
    }
  }

  // Son seçilen sekme oturumlar arası hatırlanır (arayüz belleği TEK kaynak:
  // ui/app/uiMemory.js). Sekmeyi değiştiren tek yol burasıdır.
  rememberModule(name);
  // KAYIT DESTESİ + KLAVYE — TEK BAĞLAMA YOLU. Deste kendi `bind()`ini
  // getirir (livePanel'e bağımlı değil); üç ölçüm sekmesinde de buradan
  // bağlanır. Idempotent: düğüm/belge dinleyicileri bir kez kurulur, sekme
  // değişimi ikinci bir dinleyici eklemez.
  if (name === "live" || name === "radar" || name === "recording") {
    try {
      const { bindRecordingDeck } = await import("../recording/recordingDeck.js");
      if (current()) bindRecordingDeck();
    } catch (e) {
      console.warn("[Rail] Kayıt destesi bağlanamadı:", e);
    }
  }
  // Sekme kullanımı = özellik benimseme ölçüsü (rıza yoksa olay sessizce düşer).
  trackEvent(ANALYTICS_EVENTS.tabOpened, { tab: name });

  // Sekme aktifliği
  document.querySelectorAll("#votex-ray .vr-btn").forEach((b) => {
    const selected = b.dataset.mod === name;
    b.classList.toggle("active", selected);
    b.setAttribute("aria-selected", selected ? "true" : "false");
  });

  // SOL/SAĞ/DTA düzeni sekme başına hatırlanır: yeni sekmenin kendi düzenini uygula.
  syncStagePaneTab();
  // ORTAK EYLEM ÇUBUĞU: üç ölçüm ekranında etiket/ipucu tek kaynaktan basılır
  // (panel metin yazmaz); sekme değişiminde de tazelenir.
  paintScreenActions();
  heartbeatSet(`${MODULES[name].label} · ${MODULES[name].note}`);

  // HİBRİT'ten çıkınca birleşik analiz sahnesini tamamen kaldır (gizlemek yerine).
  // CANLI 3D bu sahneyi TABAN alır (son analizin çerçevesi + yüzeyi orada
  // kalır), bu yüzden hybrid → live geçişinde sahne KORUNUR.
  if (prev === "hybrid" && name !== "hybrid" && name !== "live") {
    try {
      const { clearUnifiedScene } = await import("../hybrid/unifiedAnalysis.js");
      const removed = clearUnifiedScene(state.scene);
      if (removed) {
        console.log("[Rail] HİBRİT sahnesi temizlendi");
        // Panelin 2D haritası/obje listesi de bu sahnenin sonucudur: sahne
        // kalkarken ekranda kalan eski harita "hâlâ geçerli analiz" gibi
        // okunuyordu. Temizlik tek yoldan yapılır (panel kendi fonksiyonu).
        try {
          const panel = await import("../hybrid/unifiedPanel.js");
          panel.invalidateAnalysisDisplay({
            note: "Sekmeden çıkıldı — önceki analiz kaldırıldı. HİBRİT'e dönünce BAŞLAT ile yeniden çözün.",
          });
        } catch (e) {
          console.warn("[Rail] HİBRİT panel temizliği:", e);
        }
      }
    } catch (e) {
      console.warn("[Rail] HİBRİT sahne temizliği:", e);
    }
  }

  // CANLI 3D'den çıkınca canlı ölçüm sahnesi kaldırılır: aynı etiketli (`hybrid`)
  // grup HİBRİT sekmesinde görünür kalırdı — canlı yüzey analiz sahnesine
  // karışmaz. Son analizin kendi sahnesi ELLENMEZ (o hibritin malıdır).
  if (prev === "live" && name !== "live") {
    try {
      const { clearLiveScene } = await import("../live/liveScene.js");
      if (clearLiveScene(state.scene)) console.log("[Rail] CANLI 3D sahnesi temizlendi");
    } catch (e) {
      console.warn("[Rail] CANLI 3D sahne temizliği:", e);
    }
    // HUD MODÜL DURUMU da oturumla biter: panelin alt künye/kilit rozeti
    // `stageHud`ta tutulur ve her karede yeniden basılır. Temizlenmezse
    // kendi künyesini yazmayan bir sekmede eski CANLI 3D sayıları görünürdü.
    // Panelin KENDİ kapanış fonksiyonu çağrılır (KAYIT ANALİZİ ile aynı
    // sözleşme); tam panel kapanışı (`stopLivePanel`) burada ÇAĞRILMAZ.
    try {
      const { stopLivePanelSurfaces } = await import("../live/livePanel.js");
      stopLivePanelSurfaces();
    } catch (e) {
      console.warn("[Rail] CANLI 3D HUD temizliği:", e);
    }
  }

  // KAYIT ANALİZİ kendi 3B çıktısını (ölçülen yüzey + gövdeler + sensör izi)
  // ortak sahnede tutar; sekmeden çıkınca kaldırılır — canlı/hibrit sahnesine
  // karışmaz. Geri dönüşte panel ELDEKİ sonuçtan yeniden çizer (analiz
  // tekrar koşmaz) — bu yüzden temizlik güvenlidir.
  if (prev === "recording" && name !== "recording") {
    try {
      const { clearRecordingStructures } = await import("../recording/recordingScene.js");
      if (clearRecordingStructures(state.scene)) console.log("[Rail] KAYIT ANALİZİ sahnesi temizlendi");
    } catch (e) {
      console.warn("[Rail] KAYIT ANALİZİ sahne temizliği:", e);
    }
    // ALT KÜNYE de oturumla biter: panelin `setStageFootTargets` ile yazdığı
    // Hedef/Değerli metni HUD'un modül durumunda durur ve her karede yeniden
    // basılır — temizlenmezse kendi künyesini yazmayan bir sekmede (GÖRÜNTÜ)
    // eski kaydın sayıları görünürdü (CANLI 3D'de aynı sızıntı ölçüldü).
    // Panelin KENDİ kapanış fonksiyonu çağrılır; analiz düşmez.
    try {
      const { stopRecordingPanel } = await import("../recording/recordingPanel.js");
      stopRecordingPanel();
    } catch (e) {
      console.warn("[Rail] KAYIT ANALİZİ künye temizliği:", e);
    }
  }

  // 3D RADAR AYRI SEKMEDİR: katman YALNIZ bu sekmede kurulur. Sekmeden
  // çıkınca kaldırılır — CANLI 3D'nin ölçüm sahnesine karışmaz, orada
  // kendiliğinden açılmaz. (CANLI 3D düğmeleri bu nedenle aşamadan kaldırıldı.)
  if (name === "radar") {
    try {
      // Radar sekmesi CANLI 3D'nin ÖLÇÜM HATTINI kullanır: 12 kanal monitörü
      // ve derinlik hücreleri aynı akış aboneliğinden gelir. Panel bağlı
      // değilse bağlanır (`bindLivePanel` idempotent) — ikinci bir ölçüm yolu
      // kurulmaz. Radar dünyası çizilmediği için CANLI 3D sahnesi görünmez.
      const { bindLivePanel } = await import("../live/livePanel.js");
      if (!current()) return;
      bindLivePanel();
    } catch (e) {
      console.warn("[Rail] 3D Radar ölçüm paneli bağlanamadı:", e);
    }
    try {
      const { openVoxelRadarPanel } = await import("../ui/voxelRadarController.js");
      // Sekme bu chunk yüklenirken değiştiyse radar katmanını KURMA: aksi
      // hâlde 3D RADAR sahnesi yeni sekmenin üstünde kalır (ekran temizlenmez).
      if (!current()) return;
      openVoxelRadarPanel();
    } catch (e) {
      console.warn("[Rail] 3D Radar katmanı kurulamadı:", e);
    }
  } else if (prev === "radar") {
    try {
      const { closeVoxelRadarPanel } = await import("../ui/voxelRadarController.js");
      if (!current()) return;
      closeVoxelRadarPanel();
    } catch (e) {
      console.warn("[Rail] 3D Radar katmanı kaldırılamadı:", e);
    }
    // RADAR sekmesi CANLI 3D'nin ÖLÇÜM HATTINI kullanır: aynı panel aynı HUD
    // modül durumuna yazar. Sekmeden çıkışta o durum da bırakılır.
    if (!current()) return;
    try {
      const { stopLivePanelSurfaces } = await import("../live/livePanel.js");
      stopLivePanelSurfaces();
    } catch (e) {
      console.warn("[Rail] 3D Radar HUD temizliği:", e);
    }
  }

  // Modül JS'ini ilk açılışta yükle (lazy chunk)
  const loadModule = LAZY_LOADERS[name];
  if (!loaded.has(name) && loadModule) {
    loaded.add(name);
    heartbeatBusy(true);
    try {
      await loadModule(current);
    } catch (e) {
      console.warn(`[Rail] ${name} modülü yüklenemedi:`, e);
    } finally {
      heartbeatBusy(false);
    }
    if (!current()) return;
  }
  // Kayıt sekmesine dönüş: çıkışta kaldırılan 3B çıktıyı eldeki sonuçtan geri
  // kur (yeni analiz YOK; sadece aynı tespitlerin sahnesi).
  if (name === "recording") {
    try {
      const { bindRecordingPanel, redrawRecordingScene } = await import("../recording/recordingPanel.js");
      // BAĞLAMA GARANTİSİ: lazy yükleme sekme değişimiyle yarıda kaldıysa
      // `current()` kapısı bağlamayı atlıyor, modül yine `loaded` sayılıyordu —
      // sekmeye dönüşte kayıt seçme/analiz düğmeleri ÖLÜ kalıyordu (tarayıcıda
      // ölçüldü). Bağlayıcı idempotenttir: her girişte çağrılır.
      bindRecordingPanel();
      if (current()) redrawRecordingScene();
    } catch (e) {
      console.warn("[Rail] KAYIT ANALİZİ sahnesi yeniden çizilemedi:", e);
    }
  }

  if (current()) applyLayerVisibility();
  // GÖRÜNTÜ'nün HUD'u kendi yüzeyine bağlıdır: sekmeden dönünce son uygulanan
  // yüzeyden geri kurulur (yeni kural değil — `main.js` yüzey uygularken aynı
  // fonksiyonu çağırıyor). Yüzey yoksa HUD kapalı kalır.
  if (name === "image" && state.surfaceState) {
    try {
      const { syncStageHudFromSurface } = await import("../ui/stageHud.js");
      if (current()) syncStageHudFromSurface(state.surfaceState);
    } catch (e) {
      console.warn("[Rail] GÖRÜNTÜ HUD geri kurulumu:", e);
    }
  }
}

export function activeModule() {
  return active;
}

export async function bindModuleRail({ start, only } = {}) {
  const rail = document.getElementById("votex-ray");
  if (!rail || rail.dataset.bound === "1") return;
  rail.dataset.bound = "1";
  prepareModulePanels();

  // İpuçları aç/kapa tercihi BİRDEN FAZLA yüzeyden yazılır (araç çubuğundaki
  // İPUÇLARI kutusu, HİBRİT panelindeki katman düğmesi). Hangi yüzey yazarsa
  // yazsın sahne katmanları aynı kurala göre yeniden uygulanır — çağıranların
  // ayrı ayrı `applyLayerVisibility` çağırmasını beklemek yerine tek bağ.
  if (!rail.dataset.hintsSync) {
    rail.dataset.hintsSync = "1";
    window.addEventListener("votex:hints-visibility", () => { applyLayerVisibility(); });
  }

  // Mod damgası: CSS ve testler hangi programın derlendiğini görebilsin.
  document.documentElement.dataset.appMode = isArtemisMode() ? "artemis" : "elic";

  // Bu derlemede olmayan modüllerin butonlarını DOM'dan kaldır (gizlemek
  // yetmez: .vr-btn display'i [hidden] kuralını ezebilir).
  // `only`: çağıran modül kümesini daraltır (SAHA kipi: yalnız CANLI 3D).
  // Daraltma DOM'dan düğümü de kaldırır — tıklanınca panel yüklenemez.
  const allowed = only ?? modulesForMode();
  rail.querySelectorAll(".vr-btn").forEach((btn) => {
    if (!allowed.includes(btn.dataset.mod)) {
      btn.remove();
      return;
    }
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", btn.classList.contains("active") ? "true" : "false");
    btn.addEventListener("click", () => setModule(btn.dataset.mod));
  });

  // Açılış sekmesi: kullanıcının son açtığı sekme BU derlemede izinliyse o
  // açılır, aksi hâlde moda bağlı varsayılan (Votex: image, VotexArtemis:
  // legacy). Kayıt okunamazsa davranış değişmez.
  await setModule(
    start ??
      resolveStartModule(readUiMemory().module, {
        isAllowed: isModuleAllowed,
        fallback: defaultModuleFor(),
      })
  );
}