#!/usr/bin/env node
/**
 * mergeButtonsPanelProbe.mjs — DÖRT BİRLEŞTİRME DÜĞMESİ LİSTEYİ DEĞİŞTİRİYOR MU?
 *
 * Soru (operatör): "birleştirme butonları etki etmiyor gibi geldi." 0.4.839'un
 * sondası yalnız `aria-pressed`/`localStorage` bakıyordu — düğme durumu
 * değişiyor, LİSTE değişmiyordu (0.4.842'de kök neden: `toggleMergeClass`
 * eski analizi yeniden basıyordu).
 *
 * Bu sonda KULLANICININ GÖRDÜĞÜ LİSTEYİ ölçer (üretim yolunun kendisi):
 *   Node → ölçüm köprüsü (1422) → sayfa `relayClient` → panelin canlı turu
 *        → GERÇEK "Analiz Et" → `analyzeLiveCells` → `#live-structure-list`
 *        → düğmeye GERÇEK `.click()` → liste satırları TEKRAR okunur
 *
 * Her sınıf için AYRI sentetik tarama basılır (o sınıfın gövdesini üretir):
 * oda · tünel · boşluk (mezar/sandık dışı) · metal öbeği. Ölçülenler:
 *   - tıklamadan ÖNCEKİ satırlar
 *   - tıklamadan SONRAKİ satırlar (fark = düğmenin etkisi)
 *   - düğmeye TEKRAR basınca satırların ESKİ hâline dönmesi
 *   - sayfa YENİLENDİKTEN sonra düğme durumunun korunması ve listenin aynı
 *     durumla basılması
 *
 * Kullanım: `npm run test:e2e:live-merge-buttons [-- --headed] [--dist] [--exe=<yol>]`
 * `--dist` Vite önizlemesinde (derlenmiş `dist/`) koşar.
 * `--exe` YAYIN KANALINDAKİ ikiliyi açar (WebView2 uzaktan hata ayıklama) ve
 * sayfanın kendi paket kodunu okur — asıl yayın kanıtı budur, yerel `dist`
 * tek başına kanıt sayılmaz. Çıkış: tüm kontroller geçerse 0.
 */

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  CdpClient,
  browserCandidates,
  cdpTargets,
  evaluate,
  stopStarted,
  waitForServer,
  waitForTargets,
} from "./e2e_panel_framing.mjs";
import { pointsSignature } from "../ui/live/liveFeed.js";
import { writeSectionsReport } from "./reportBlocks.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const REPORT_PATH = join(ROOT, "reports", "canli-sinyal", "birlestirme-dugmeleri-tiklama.md");
const SHOT_PATH = join(ROOT, "reports", "canli-sinyal", "birlestirme-dugmeleri.png");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Ölçüm köprüsü portu = sayfanın SABİT köprü adresi (`relayClient.RELAY_PORT`).
 * Sayfa başka portu okumaz; bu yüzden yönlendirme/yama YOK — port doluysa
 * sonda açık köprüyü kapatmayı ister (yanlış köprüye ölçüm yazmaz).
 */
export const MERGE_PROBE_RELAY_PORT = 1422;
/** `--dist` koşumunda Vite önizleme portu. */
export const MERGE_PROBE_PREVIEW_PORT = 4173;
/** Yayın kanalındaki ikili (varsayılan) — `--exe` bunu açar. */
export const MERGE_PROBE_CHANNEL_EXE = "modules/dft_packager/dist/UpdatePackage/Votex.exe";

/** Dört düğmenin DOM kimlikleri ve tercih anahtarları. */
export const MERGE_BUTTON_IDS = [
  ["live-merge-void", "void"],
  ["live-merge-tunnel", "tunnel"],
  ["live-merge-room", "room"],
  ["live-merge-metal", "metal"],
];

const FIELD = 12;
const STEP = 0.5;
const BG = 120;

/**
 * Dikdörtgen yama (metre): `amp` negatif = düşük (boşluk), pozitif = metal.
 * Gauss yerine DÜZ yama: kenarı dik olduğu için iki yama arasında boş hücre
 * kalır → iki AYRI tespit doğar (birleşik gövde için şart, `mergeVoids` iki üye
 * ister). Gauss kuyrukları tek kümeye yapışıyordu (0.4.843'te ölçüldü).
 */
function rectPatch(x, z, [cx, cz], hx, hz, amp) {
  return Math.abs(x - cx) <= hx + 1e-9 && Math.abs(z - cz) <= hz + 1e-9 ? amp : 0;
}

/** 12 × 12 m ızgara; `patches` düz yamalar. */
export function patchScan({ patches = [], span = FIELD, step = STEP } = {}) {
  const points = [];
  for (let z = 0; z <= span + 1e-9; z += step) {
    for (let x = 0; x <= span + 1e-9; x += step) {
      let magnetic = BG;
      for (const p of patches) magnetic += rectPatch(x, z, p.at, p.hx, p.hz, p.amp);
      points.push({
        x: Number(x.toFixed(3)),
        y: Number(z.toFixed(3)),
        magnetic: Number(magnetic.toFixed(1)),
      });
    }
  }
  return points;
}

/**
 * ODA: dört 2 × 2 m düşük yama (2 × 2 düzen, 0,5 m aralık). Her yama `void`
 * doğar; birleşince BİRLEŞİK AYAK İZİ 5,5 × 2,5 m → oda sınıfı gövde.
 */
export function roomScan() {
  return patchScan({
    patches: [
      { at: [3, 3], hx: 1.15, hz: 1.15, amp: -400 },
      { at: [3, 5.8], hx: 1.15, hz: 1.15, amp: -400 },
      { at: [5.8, 3], hx: 1.15, hz: 1.15, amp: -400 },
      { at: [5.8, 5.8], hx: 1.15, hz: 1.15, amp: -400 },
    ],
  });
}

/**
 * TÜNEL: üç 1,5 × 1,0 m düşük yama tek sırada 2 m aralıkla. Üyeler `void`
 * (dar/kısa), birleşik ayak izi 1,5 × 5,5 m → oran ≥ 2,5 · boy ≥ 4 → tünel.
 */
export function tunnelScan() {
  return patchScan({
    patches: [
      { at: [3, 3], hx: 0.75, hz: 0.55, amp: -400 },
      { at: [3, 4.6], hx: 0.75, hz: 0.55, amp: -400 },
      { at: [3, 6.2], hx: 0.75, hz: 0.55, amp: -400 },
    ],
  });
}

/** BOŞLUK: iki 1,5 × 1,0 m düşük yama (birleşik gövde biçimi band dışı → void). */
export function voidScan() {
  return patchScan({
    patches: [
      { at: [3, 3], hx: 0.75, hz: 0.55, amp: -400 },
      { at: [3, 4.6], hx: 0.75, hz: 0.55, amp: -400 },
    ],
  });
}

/** METAL: iki 1 × 1 m sıcak yama 2 m aralıkla (metal öbeği düğmesiyle birleşir). */
export function metalScan() {
  return patchScan({
    patches: [
      { at: [8, 2], hx: 0.55, hz: 0.55, amp: 900 },
      { at: [8, 3.7], hx: 0.55, hz: 0.55, amp: 900 },
    ],
  });
}

/**
 * Sınıf → tarama. Her sınıf KENDİ taramasıyla ölçülür: sınıfın gövdesi yoksa
 * düğme listeyi değiştiremez (bu bir kusur değil, sınıfın yokluğudur) — bu
 * yüzden sınıf başına kanıtlı veri basılır, tek taramada dört sınıf beklenmez.
 */
export const MERGE_CLASS_SCANS = [
  { key: "room", id: "live-merge-room", build: roomScan },
  { key: "tunnel", id: "live-merge-tunnel", build: tunnelScan },
  { key: "void", id: "live-merge-void", build: voidScan },
  { key: "metal", id: "live-merge-metal", build: metalScan },
];

export function publish(relayUrl, points, note) {
  return fetch(new URL("publish", relayUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      at: Date.now(),
      unit: "m",
      positionNote: note,
      row: null,
      record: { active: true, text: "birleştirme düğmesi ölçümü" },
      points,
    }),
  }).then((res) => ({ ok: res.ok, status: res.status }))
    .catch((error) => ({ ok: false, status: 0, text: String(error) }));
}

/** Listeyi satır metinlerinden okur; yakalama saati karşılaştırmayı bozmasın. */
export const READ_UI = `(() => {
  const diag = typeof globalThis.__votexSurfaceDiag === "function" ? globalThis.__votexSurfaceDiag() : null;
  const list = document.getElementById("live-structure-list");
  const buttons = ${JSON.stringify(MERGE_BUTTON_IDS.map(([id]) => id))}.map((id) => {
    const el = document.getElementById(id);
    return { id, pressed: el?.getAttribute("aria-pressed") ?? null, disabled: !!el?.disabled };
  });
  let memory = null;
  try {
    const raw = localStorage.getItem("votex-ui-memory-v1");
    memory = raw ? (JSON.parse(raw).liveMergeClasses ?? null) : null;
  } catch { memory = "okunamadı"; }
  const guidance = document.getElementById("live-target-guidance");
  return {
    module: String(document.body?.dataset?.module || ""),
    // Sınama kapısı (yalnız yayın kanalı ikilisinde kullanılır).
    testFeed: globalThis.__VOTEX_TEST_FEED__ === true,
    diag,
    rows: list ? [...list.children].map((li) => ({
      text: String(li.textContent || "").replace(/\\\\s+/g, " ").trim(),
      selected: li.getAttribute("aria-selected") === "true"
        || li.dataset.selected === "true"
        || li.classList.contains("is-selected"),
    })) : [],
    buttons,
    memory,
    guidance: String(guidance?.textContent || "").trim(),
    guidanceHidden: guidance ? guidance.hidden === true : null,
    analysisNote: String(document.getElementById("live-analysis-note")?.textContent || "").trim(),
    // Köprü bandı okuyucunun KENDİ durumunu yazar (hangi adres, ne hata).
    // bandHidden false ise panel köprü OKUYUCUSUNU kurmuş demektir.
    relayBand: String(document.getElementById("relay-band")?.textContent || "").trim().slice(0, 160),
    // Bant METNİ statik olabilir ("KÖPRÜ ARANIYOR" yazılı gelir); hazır olma
    // yalnız hidden durumundan okunur: gizliyse okuyucu KURULMAMIŞtır.
    bandHidden: document.getElementById("relay-band")?.hidden ?? null,
  };
})()`;

/**
 * YAYIN KANALI enjeksiyonu: panel köprü OKUYUCUSUNU kullanmaz (masaüstünde veri
 * `bt-data`dan gelir) → satırlar üretimin sınama kapısından verilir; çözücü,
 * konum kapısı, analiz ve liste AYNI üretim kodudur.
 */
export const FEED_INJECTION = `(() => {
  globalThis.__VOTEX_TEST_FEED__ = true;
  const state = { lastError: "" };
  globalThis.__votexProbeState = state;
  globalThis.__votexProbeEmit = (text) => {
    if (typeof globalThis.__votexFeedDeviceRow !== "function") {
      state.lastError = "sınama kapısı kurulmadı (deviceLink)";
      return 0;
    }
    try {
      globalThis.__votexFeedDeviceRow(text);
      return 1;
    } catch (e) {
      state.lastError = String((e && e.message) || e);
      return 0;
    }
  };
})();`;

/**
 * TARAYICI enjeksiyonu: yalnız SINAMA KAPISI. Teşhis nesnesi
 * (`__votexSurfaceDiag`) ve cihaz besleme kapısı bu bayrağa bağlıdır; bayrak
 * yoksa sonda listeyi okuyamaz. Köprü adresi YAMALANMAZ: ölçüm köprüsü
 * sayfanın kendi portunda (1422) çalışır.
 */
export const GATE_INJECTION = "globalThis.__VOTEX_TEST_FEED__ = true;";

/**
 * Paketlenmiş kabukta veri `bt-data` yolundan gelir: sentetik noktalar ADLI
 * sütunlara çevrilir (x/y cm, |B| = bx). Ölçüler tarayıcı koşumuyla AYNIDIR;
 * eksen/oran değişmez, yalnız taşıyıcı farklıdır.
 */
export function deviceRows(points = [], { scale = 100, background = 120 } = {}) {
  // Cihaz satırı |B| büyüklüğüdür: NEGATİF olamaz. Tarayıcı taramasının işaretli
  // değerleri (taban 120, boşluk −400, metal +900) büyüklüğe çevrilirken
  // boşluk TABANDAN DÜŞÜK (100), metal tabandan YÜKSEK (1200) kalır; aksi hâlde
  // "−280" büyüklükte 280 olup YÜKSEK sanılır ve bütün yamalar metal doğar
  // (0.4.843 kabuk koşumunda ölçüldü: 11 metal, 0 boşluk).
  const magnitudeOf = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n === background) return 500;
    return n < background ? 100 : 1200;
  };
  return (Array.isArray(points) ? points : []).map((point, index) => ({
    time: index + 1,
    x_coords: Math.round(Number(point.x) * scale),
    y_coords: Math.round(Number(point.y) * scale),
    bx: magnitudeOf(point.magnetic),
    by: 0,
    bz: 0,
  }));
}

/**
 * Satır metinlerini karşılaştırılabilir hâle getirir: yakalama saati ve
 * "önceki turdan" işareti iki koşumda aynı olmak zorunda değil (aynı ölçümün
 * başka saniyede yazılmış hâli). Geometri, tür ve birleşik gövde metni KALIR.
 */
export function normaliseRows(rows = []) {
  return (Array.isArray(rows) ? rows : []).map((row) => String(row?.text ?? "")
    .replace(/yakalandı [^·]*/g, "yakalandı")
    // Desen tutarlılığı İKİ TUR arası teşhistir: ilk analizde yok, ikincide
    // %100 yazılır — liste değişimi ölçümünü kirletmesin (ölçü değişmiyor).
    .replace(/·\s*desen tutarlılığı %\d+/g, "")
    // Ayraç çevresi boşluğu turlar arası değişebiliyor ("yakalandı· obje" /
    // "yakalandı · obje"); ayraç aralığı SUNUMdur, ölçüye girmez.
    .replace(/\s*·\s*/g, " · ")
    .replace(/\s+/g, " ")
    .trim());
}

/**
 * Satır TÜRÜ dizisi: yayın ikilisinin kabuğunda canlı seviyeleyici tespit
 * kutusunu turdan tura kaydırdığı için (ölçüldü: `1.18x3.75 → 3.60 → 3.54`)
 * satır metni birebir dönmüyor. `shape` kipinde geri dönüş, satır SAYISI +
 * tür SIRASI ile ölçülür; tam metin farkı ayrıca sayı olarak yazılır.
 */
export function rowShape(rows = []) {
  const words = [
    ["birleşik boşluk", "birleşik-boşluk"],
    ["birleşik metal", "birleşik-metal"],
    ["boşluk", "boşluk"],
    ["tünel", "tünel"],
    ["tunnel", "tünel"],
    ["oda", "oda"],
    ["metal", "metal"],
  ];
  return (Array.isArray(rows) ? rows : []).map((row) => {
    const text = String(row?.text ?? "").toLocaleLowerCase("tr");
    for (const [needle, type] of words) if (text.includes(needle)) return type;
    return text.trim().split(/\s+/)[0] || "";
  });
}

/** Tür dizisi farkı: kaç satır türü yerinde, satır sayısı aynı mı. */
export function shapeDiff(before = [], after = []) {
  const a = rowShape(before);
  const b = rowShape(after);
  let same = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) if (a[i] === b[i]) same += 1;
  return {
    count: a.length,
    afterCount: b.length,
    same,
    changed: a.length !== b.length || same !== a.length,
  };
}

/** İki satır dizisi arasındaki fark sayısı (metin bazlı, sıra duyarsız). */
export function rowDiff(before = [], after = []) {
  const a = normaliseRows(before);
  const b = normaliseRows(after);
  const rest = [...b];
  let missing = 0;
  for (const text of a) {
    const hit = rest.indexOf(text);
    if (hit >= 0) rest.splice(hit, 1);
    else missing += 1;
  }
  return { missing, added: rest.length, changed: missing > 0 || rest.length > 0 };
}

/**
 * Hükümler: saf; sayfa kendi kararını vermez.
 * `fallbacks` ölçüm sırasında tıklamanın analizi başlatmadığı (ya da analiz
 * sinyalinin geciktiği) yerlerdir; her sınıfın kontrol satırında YOL olarak
 * yazılır — böylece "yedek Analiz Et ile ölçüldü" sessizce kaybolmaz.
 */
export function mergeButtonVerdicts({ classes = [], reload = null, errors = [], restoreMode = "exact", fallbacks = [] } = {}) {
  const shapeMode = restoreMode === "shape";
  const checks = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
  const labels = new Map(MERGE_BUTTON_IDS);

  for (const step of classes) {
    const key = labels.get(step.id) || step.id;
    const before = normaliseRows(step.before?.rows);
    const diff = rowDiff(step.before?.rows, step.after?.rows);
    const back = rowDiff(step.before?.rows, step.restored?.rows);
    const backShape = shapeDiff(step.before?.rows, step.restored?.rows);
    const pressOf = (read) => (read?.buttons || []).find((b) => b.id === step.id)?.pressed ?? null;
    // Ölçüm yolu: düğme tıklaması analizi kendisi başlattı mı, yoksa yedek
    // "Analiz Et" mi kullanıldı? Kontrol satırı bunu her koşumda yazar.
    const path = (Array.isArray(fallbacks) ? fallbacks : []).filter((f) => f.id === step.id);
    const pathText = path.length
      ? ` · analiz: YEDEK "Analiz Et" ${path.length} kez · son liste ${path.at(-1)?.rows ?? "?"} satır`
      : " · analiz: düğme tıklaması başlattı";
    check(`${key.toUpperCase()} listesi DOLU (kanıt satırı var)`, before.length > 0,
      `${before.length} satır · not: ${String(step.before?.analysisNote || "").slice(0, 110)}`);
    check(`${key.toUpperCase()} düğmesi LİSTEYİ DEĞİŞTİRİR`, diff.changed,
      `${before.length} → ${(step.after?.rows || []).length} satır · çıkan ${diff.missing} · giren ${diff.added}${pathText}`);
    check(`${key.toUpperCase()} tekrar basınca liste ESKİ hâline döner`,
      shapeMode ? !backShape.changed : !back.changed,
      `${(step.restored?.rows || []).length} satır · tür ${backShape.same}/${backShape.count} · tam metin farkı ${back.missing + back.added}`);
    check(`${key.toUpperCase()} düğmesi aria-pressed'ü DEĞİŞTİRİR`,
      !!pressOf(step.before) && !!pressOf(step.after) && pressOf(step.before) !== pressOf(step.after),
      `${pressOf(step.before)} → ${pressOf(step.after)}`);
    check(`${key.toUpperCase()} tercihi localStorage'a YAZILIR`,
      String(step.after?.memory?.[key]) === String(pressOf(step.after) === "true"),
      `tercih ${JSON.stringify(step.after?.memory)} · düğme ${pressOf(step.after)}`);
    const others = (step.after?.buttons || []).filter((btn) => btn.id !== step.id
      && (step.before?.buttons || []).find((b) => b.id === btn.id)?.pressed !== btn.pressed);
    check(`${key.toUpperCase()} yalnız KENDİ durumunu değiştirir`, others.length === 0,
      others.map((b) => `${b.id}:${b.pressed}`).join(" · ") || "diğer üçü sabit");
  }

  if (reload) {
    const saved = reload.before?.memory || {};
    const buttonsAfter = new Map((reload.after?.buttons || []).map((b) => [b.id, b.pressed]));
    const wanted = MERGE_BUTTON_IDS.filter(([, key]) => saved[key] === true)
      .map(([id]) => id);
    const got = MERGE_BUTTON_IDS.filter(([id]) => buttonsAfter.get(id) === "true").map(([id]) => id);
    check("yenileme sonrası düğme durumu KORUNUR",
      wanted.join(",") === got.join(","),
      `beklenen ${wanted.join(",") || "—"} · okunan ${got.join(",") || "—"}`);
    const diff = rowDiff(reload.before?.rows, reload.after?.rows);
    const diffShape = shapeDiff(reload.before?.rows, reload.after?.rows);
    check("yenileme sonrası liste AYNI durumla basılır",
      shapeMode ? !diffShape.changed : !diff.changed,
      `${(reload.before?.rows || []).length} → ${(reload.after?.rows || []).length} satır · tür ${diffShape.same}/${diffShape.count} · tam metin farkı ${diff.missing + diff.added}`);
  }

  check("sayfada yakalanan hata yok", errors.length === 0, errors.slice(0, 3).join(" · "));
  return checks;
}

async function main() {
  const opts = { port: 9344, headed: false, dist: false, exe: "" };
  for (const raw of process.argv.slice(2)) {
    const arg = String(raw);
    if (arg.startsWith("--port=")) opts.port = Number(arg.slice(7)) || opts.port;
    else if (arg === "--headed") opts.headed = true;
    else if (arg === "--dist") opts.dist = true;
    else if (arg === "--exe") opts.exe = MERGE_PROBE_CHANNEL_EXE;
    else if (arg.startsWith("--exe=")) opts.exe = arg.slice(6);
  }
  const started = { server: null, browser: null, relay: null, app: null };
  const exePath = opts.exe ? resolve(ROOT, opts.exe) : "";
  const devUrl = opts.dist
    ? `http://localhost:${MERGE_PROBE_PREVIEW_PORT}/`
    : "http://localhost:1420/";
  const relayUrl = `http://127.0.0.1:${MERGE_PROBE_RELAY_PORT}/`;
  const log = (line) => console.log(line);
  let client = null;
  /**
   * Ölçüm yolları: tıklamanın analizi başlatmadığı yerler. Rapora ve kontrol
   * satırlarına yazılır (konsol tek başına kanıt değil).
   */
  const analysisPath = [];
  // Sayfada yakalanan hatalar: koşum düşerse de sebebi yazılsın (rapora giden
  // liste aynı; ikinci bir toplayıcı yok).
  const errors = [];
  /** Sayfayı kapat, başlatılan yardımcı süreçleri (köprü · tarayıcı · ikili) durdur. */
  const shutdown = () => {
    try { client?.close(); } catch { /* zaten kapalı */ }
    stopStarted(started);
    // Köprü portu (1422) uygulamanın kendi köprü portudur: kendi başlattığımız
    // süreci kapatmazsak sonraki koşum "port dolu" der.
    if (started.relay?.pid) {
      spawnSync("taskkill", ["/PID", String(started.relay.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    }
    if (started.app?.pid) {
      spawnSync("taskkill", ["/PID", String(started.app.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    }
  };
  /** Sayfa yenilemede CDP oturumu düşerse `send` yanıtsız kalabilir: her komut sınırlı bekler. */
  const sendBounded = (method, params, timeoutMs = 45_000) => Promise.race([
    client.send(method, params),
    wait(timeoutMs).then(() => { throw new Error(`${method} yanıt vermedi (${timeoutMs} ms)`); }),
  ]);
  // ÖLÇÜM BÜTÇESİ: CDP yanıtı gelmezse (sayfa yenilemede oturum düşer) tek bir
  // `send` sonsuza kadar bekleyebilir; koşum sessizce asılı kalmasın.
  const budgetMs = opts.exe ? 20 * 60_000 : 10 * 60_000;
  const watchdog = setTimeout(() => {
    console.error(`❌ ölçüm ${Math.round(budgetMs / 60_000)} dakikada bitmedi — takılan tur durduruldu`);
    shutdown();
    process.exit(1);
  }, budgetMs);
  try {
    if (!opts.exe) {
      // Köprü portu TEK sahip ister: başka bir köprü (kurulu uygulama veya
      // unutulmuş `npm run relay`) oradaysa ölçüm yanlış depoya yazardı.
      if (await waitForServer(relayUrl, 1200)) {
        throw new Error(`port ${MERGE_PROBE_RELAY_PORT} zaten açık (VOTEX köprü portu)`
          + " — açık uygulamayı/köprüyü kapatıp yeniden koş");
      }
      log(`🔵 Ölçüm köprüsü (port ${MERGE_PROBE_RELAY_PORT})…`);
      started.relay = spawn(process.execPath, ["scripts/liveRelay.mjs"], {
        cwd: ROOT,
        stdio: "ignore",
        windowsHide: true,
        env: { ...process.env, VOTEX_RELAY_PORT: String(MERGE_PROBE_RELAY_PORT) },
      });
      if (!(await waitForServer(relayUrl, 30_000))) throw new Error("ölçüm köprüsü açılamadı");
    }
    if (opts.exe) {
      // YAYIN KANALI: yerel sunucu KURULMAZ. İkili, kendi WebView2 gömülü
      // paketiyle açılır; ayrı kullanıcı klasörü verilmezse makinede açık
      // başka bir Votex'in tarayıcı süreci hata ayıklama kapısını yutar.
      log(`🔵 Yayın ikilisi: ${exePath}`);
      started.app = spawn(exePath, [], {
        cwd: dirname(exePath),
        stdio: "ignore",
        windowsHide: false,
        env: {
          ...process.env,
          WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${opts.port}`,
          WEBVIEW2_USER_DATA_FOLDER: join(tmpdir(), `votex-merge-exe-${process.pid}`),
        },
      });
    } else if (!(await waitForServer(devUrl, 4000))) {
      if (opts.dist) {
        log(`🔵 Vite önizlemesi (dist · port ${MERGE_PROBE_PREVIEW_PORT})…`);
        started.server = spawn(
          "npx",
          ["vite", "preview", "--port", String(MERGE_PROBE_PREVIEW_PORT), "--strictPort"],
          { cwd: ROOT, shell: true, stdio: "ignore" },
        );
      } else {
        log("🔵 Vite dev sunucusu…");
        started.server = spawn("npm", ["run", "dev:vite"], { cwd: ROOT, shell: true, stdio: "ignore" });
      }
      if (!(await waitForServer(devUrl, 90_000))) throw new Error("Vite sunucusu açılamadı");
    }
    let target = (await cdpTargets(opts.port)).find((t) => t.type === "page") || null;
    if (!target && opts.exe) target = await waitForTargets(opts.port, 90_000);
    if (!target) {
      const candidates = browserCandidates();
      if (!candidates.length) throw new Error("Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver");
      const args = [
        `--remote-debugging-port=${opts.port}`,
        `--user-data-dir=${join(tmpdir(), `votex-merge-buttons-${process.pid}`)}`,
        "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--hide-scrollbars",
        "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
        "--window-size=1400,950",
      ];
      if (!opts.headed) args.push("--headless=new");
      log(`🔵 Tarayıcı: ${candidates[0]}${opts.headed ? "" : " (headless)"}`);
      started.browser = spawn(candidates[0], [...args, `${devUrl}?run=${Date.now()}`], { stdio: "ignore" });
      target = await waitForTargets(opts.port, 30_000);
      if (!target) throw new Error("CDP sayfası bulunamadı");
    }
    client = await CdpClient.connect(target.webSocketDebuggerUrl);
    await client.send("Runtime.enable");
    await client.send("Page.enable");
    client.on("Runtime.exceptionThrown", (p) => {
      const text = String(p?.exceptionDetails?.exception?.description || p?.exceptionDetails?.text || "");
      if (text) errors.push(text.split("\n").slice(0, 2).join(" · ").slice(0, 300));
    });
    client.on("Runtime.consoleAPICalled", (p) => {
      if (p?.type !== "error") return;
      const text = (p?.args || []).map((a) => String(a?.value ?? a?.description ?? "")).join(" ").slice(0, 300);
      if (text) errors.push(`[error] ${text}`);
    });
    await client.send("Emulation.setDeviceMetricsOverride", {
      width: 1400, height: 950, deviceScaleFactor: 1, mobile: false,
    });
    // Sınama kapısı her iki kipte de gerekli (teşhis nesnesi + cihaz beslemesi).
    const injectProbe = () => client.send("Page.addScriptToEvaluateOnNewDocument", {
      source: opts.exe ? FEED_INJECTION : GATE_INJECTION,
    });
    await injectProbe();
    // Paketli WebView2 yazılım çiziminde (GPU yok) ilk kare 15 s'yi aşabiliyor;
    // tarayıcı koşumunda süre aynı kalır.
    const bootTimeout = opts.exe ? 90_000 : 15_000;
    /**
     * CANLI 3D'yi açar. Tarayıcıda soğuk Vite başlangıcı ilk yüklemeyi
     * bağımlılık yenilemesiyle kesebiliyor: `reloadIfStuck` verilirse bağlanma
     * 45 s içinde gelmezse adres YENİDEN açılır (en çok 2 kez).
     */
    const openLive = async ({ reloadIfStuck = "", freshNav = 0 } = {}) => {
      let boot = null;
      let reloads = 0;
      const bootAt = Date.now();
      while (Date.now() - bootAt < 240_000) {
        try {
          boot = await evaluate(client, `({
            bound: document.getElementById('votex-ray')?.dataset?.bound ?? '',
            module: document.body.dataset.module || '',
            href: location.href,
            title: document.title,
            ready: document.readyState,
          })`, bootTimeout);
        } catch { boot = null; }
        if (boot?.bound === "1" && boot?.module) break;
        if (reloadIfStuck && reloads < 2 && Date.now() - bootAt > 45_000) {
          reloads += 1;
          log(`   … sayfa bağlanmadı (${boot?.ready || "?"} · "${boot?.title || ""}") — yeniden açılıyor`);
          await sendBounded("Page.navigate", { url: `${reloadIfStuck}?run=${Date.now()}` });
        }
        await wait(500);
      }
      if (boot?.bound !== "1") {
        throw new Error(`ray açılışta bağlanmadı · ${boot?.ready || "?"} · \`${boot?.href || "?"}\` · "${boot?.title || ""}"`);
      }
      const readUi = async (timeoutMs = bootTimeout) => {
        try { return await evaluate(client, READ_UI, timeoutMs); } catch { return null; }
      };
      const untilUi = async (predicate, timeoutMs = 30_000) => {
        const t0 = Date.now();
        let last = null;
        for (;;) {
          last = await readUi();
          if (last && predicate(last)) return last;
          if (Date.now() - t0 > timeoutMs) return last;
          await wait(250);
        }
      };
      const moduleNow = async () => String(await evaluate(client, "document.body.dataset.module || ''", 10_000).catch(() => ""));
      // CANLI'yi GERÇEK tıklamayla aç. Panel köprü okuyucusunu yalnız modül
      // AÇILIRKEN kurar; belge zaten CANLI'da açıldıysa bu bağlama atlanır
      // (ölçüldü: okuyucu kurulmadı, sayfa 0 nokta gördü, bant gizli kaldı) ve
      // sonradan tıklamak no-op kalır. Bu yüzden başka modüle geçilir, belge
      // yeniden yüklenir (açılış o modülde olur), CANLI'ya tıklanır.
      if (!opts.exe && await moduleNow() === "live") {
        const leaving = await evaluate(client, `(() => {
          const el = [...document.querySelectorAll("#votex-ray [data-mod]")].find((e) => e.dataset.mod !== "live");
          if (!el) return "";
          el.click();
          return String(el.dataset.mod || "");
        })()`, 10_000).catch(() => "");
        if (!leaving) throw new Error("CANLI dışında modül düğmesi yok — ray bağlanmadı");
        if (freshNav >= 2) throw new Error("belge CANLI dışında açılmadı — panel bağlanmıyor");
        const leftAt = Date.now();
        while (await moduleNow() === "live" && Date.now() - leftAt < 8_000) await wait(200);
        log(`   … belge CANLI'da açılmış: ${leaving} sekmesine geçilip yeniden yüklendi`);
        // Sabit uyku YOK: belgenin GERÇEKTEN yenilendiği sinvali `?run=` değeridir.
        const run = `?run=${Date.now()}`;
        const navAt = Date.now();
        await sendBounded("Page.navigate", { url: `${devUrl}${run}` });
        while (Date.now() - navAt < 15_000) {
          const search = await evaluate(client, "location.search", 5_000).catch(() => "");
          if (search === run) break;
          await wait(150);
        }
        return openLive({ reloadIfStuck: devUrl, freshNav: freshNav + 1 });
      }
      await evaluate(client, "document.querySelector('#votex-ray [data-mod=live]')?.click(); true", 10_000);
      const live = await untilUi((ui) => ui.module === "live" && !!ui.diag, 30_000);
      if (live?.module !== "live" || !live?.diag) {
        throw new Error(`CANLI 3D modülü açılmadı · modül "${live?.module || "?"}" · teşhis ${live?.diag ? "var" : "YOK"}`);
      }
      if (!opts.exe) {
        // GERÇEK HAZIRLIK: panel köprü okuyucusunu kurdu mu? Band gizliyse
        // okuyucu YOKTUR ve hiçbir tarama çizilmez.
        const wired = await untilUi((ui) => ui.bandHidden === false, 30_000);
        if (wired?.bandHidden !== false) {
          throw new Error(`panel köprü okuyucusunu kurmadı · modül "${wired?.module || "?"}"`);
        }
      }
      await evaluate(client, `(() => {
        const box = document.getElementById("live-auto-analyze");
        if (box && box.checked) box.click();
        return true;
      })()`, 10_000);
      return { readUi, untilUi };
    };
    if (opts.exe) {
      // Sayfa ikilinin İÇİNDEN geldi: adres DEĞİŞTİRİLMEZ, yalnız tazelenir
      // (enjekte edilen sınama kapısı + köprü yönlendirmesi yeniden koşar).
      await sendBounded("Page.reload", { ignoreCache: true });
      // Yenileme bazen boş belge bırakıyor (ölçüldü: başlık ve kaynak listesi
      // boş kalıyordu). Uygulama adresine yeniden gidilir; enjeksiyon yeni
      // belgeye de uygulandığı için sınama kapısı korunur.
      for (let i = 0; i < 8; i += 1) {
        const st = await evaluate(client, `({ href: location.href, ready: document.readyState, title: document.title })`, 60_000).catch(() => null);
        if (st?.title && String(st.href).includes("tauri.localhost") && st.ready !== "loading") break;
        if (i === 2) await sendBounded("Page.navigate", { url: "http://tauri.localhost/" });
        await wait(3000);
      }
    } else {
      await sendBounded("Page.navigate", { url: `${devUrl}?run=${Date.now()}` });
    }
    // YAYIN KANITI (dosya düzeyi): sayfa paketini İKİLİNİN KENDİSİNDEN okur,
    // her paket dosyasının sha256'sını alır ve yerel derlemedeki aynı adlı
    // dosyayla BİREBİR karşılaştırır. Düzeltilmiş tolerans satırı da paketin
    // içinde aranır (küçültmede boşluklar kaybolur, bu yüzden desen esnek).
    let artifact = null;
    if (opts.exe) {
      // Paket yüklenmesi yazılım çiziminde gecikebiliyor: başlık ve kaynak
      // listesi oturmadan okuma YAPILMAZ (0.4.843 koşumunda 6 s'de 0 dosya
      // geldi — sayfa henüz hazır değildi).
      let proof = null;
      for (let attempt = 0; attempt < 10; attempt += 1) {
        proof = await evaluate(client, `(async () => {
        const urls = [...new Set(performance.getEntriesByType("resource")
          .map((e) => e.name)
          .filter((u) => /\\/assets\\/.*\\.js$/.test(u)))];
        const files = [];
        for (const u of urls) {
          try {
            const buf = await (await fetch(u, { cache: "force-cache" })).arrayBuffer();
            const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
            const sha = [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
            const text = new TextDecoder().decode(buf);
            // Tolerans satırı küçültmede Math.ceil(...*100)/100 olur; anlamlı
            // kanıt: AYNI dosyada birleşme metni (structureMerge) de var.
            // Düzenli ifade KULLANILMAZ: şablon dizesinde ters bölü kaçışı
            // bozuluyor (0.4.843 koşumunda sayfa SyntaxError verdi).
            let ceil = false;
            let at = text.indexOf("Math.ceil(");
            while (at >= 0 && !ceil) {
              ceil = text.slice(at + 10, at + 100).includes("*100)/100");
              at = text.indexOf("Math.ceil(", at + 1);
            }
            const merge = text.includes("birleşik gövde yok");
            files.push({ name: u.split("/").pop(), sha, bytes: buf.byteLength, ceil, merge });
          } catch { /* okunamadı */ }
        }
        return { title: document.title, href: location.href, files };
      })()`, 120_000).catch(() => null);
        if (proof?.files?.length) break;
        log(`   … paket bekleniyor (${attempt + 1}) · başlık "${proof?.title || ""}" · dosya ${proof?.files?.length || 0}`);
        await wait(4000);
      }
      const localDist = join(ROOT, "dist", "assets");
      let same = 0;
      let different = 0;
      for (const file of proof?.files || []) {
        try {
          const sha = createHash("sha256").update(readFileSync(join(localDist, file.name))).digest("hex");
          if (sha === file.sha) same += 1; else different += 1;
        } catch {
          different += 1;
        }
      }
      const ceilFiles = (proof?.files || []).filter((f) => f.ceil).map((f) => f.name);
      const mergeFiles = (proof?.files || []).filter((f) => f.merge && f.ceil).map((f) => f.name);
      // KAYNAK eşleşmesi: düzeltilen iki kök neden yerel kaynakta AÇIKÇA
      // duruyor mu (paket sha256'sı bu derlemenin aynısı çıktığı için paket
      // bu kodu taşır; tahmin değil dosya içeriği).
      const sourceFiles = ["ui/live/structureMerge.js", "ui/live/metalInVoid.js"]
        .map((rel) => ({ rel, text: readFileSync(join(ROOT, rel), "utf8") }));
      const unionSource = sourceFiles.filter((f) => f.text.includes("const unionShape") && f.text.includes("birleşik gövde yok")).map((f) => f.rel);
      const ceilSource = sourceFiles.filter((f) => f.text.includes("Math.ceil(cells * step * 100) / 100")).map((f) => f.rel);
      artifact = {
        exe: exePath,
        exeSha: createHash("sha256").update(readFileSync(exePath)).digest("hex"),
        title: String(proof?.title || ""),
        href: String(proof?.href || ""),
        files: (proof?.files || []).length,
        same,
        different,
        ceilFiles,
        mergeFiles,
        unionSource,
        ceilSource,
      };
      log(`🔵 yayın ikilisi başlık: ${artifact.title} · paket dosyası ${artifact.files}`);
      log(`🔵 paket ↔ yerel derleme: ${same} birebir · ${different} farklı`);
      log(`🔵 tavan yuvarlanan tolerans kodu: ${ceilFiles.join(", ") || "YOK"}`);
      log(`🔵 birleşme kodunun bulunduğu paket: ${mergeFiles.join(", ") || "YOK"}`);
      if (!artifact.files) throw new Error("yayın ikilisinin paket dosyaları okunamadı");
      if (different > 0 || same === 0) throw new Error(`yayın paketi yerel derlemeyle aynı değil (${same} aynı · ${different} farklı)`);
      if (!mergeFiles.length) throw new Error("yayın paketinde birleşme+tolerans kodu bir arada yok");
    }
    // Tarayıcıda soğuk Vite başlangıcı olabilir: takılan ilk yükleme yenilenir.
    let { readUi, untilUi } = await openLive({ reloadIfStuck: opts.exe ? "" : devUrl });

    const clearScene = async () => {
      // Kabukta sahne değil CIHAZ AKIŞI sıfırlanır (panel köprü okuyucusunu
      // kullanmaz); tarayıcıda sahne temizlenir.
      const id = opts.exe ? "btn-bt-reset" : "btn-live-clear";
      await evaluate(client, `(() => { const b = document.getElementById("${id}"); if (b && !b.disabled) b.click(); return true; })()`, 10_000);
      const zero = await untilUi((ui) => Number(ui.diag?.livePoints) === 0, opts.exe ? 30_000 : 20_000);
      if (!zero) throw new Error("sahne sıfırlanmadı");
    };

    /** Taramayı bas ve yüzeyin çizilmesini bekle; sonra düğmeye bas. */
    const analyseNow = async (label) => {
      // Kabukta düğme veri oturana kadar PASİF kalabiliyor (yenileme sonrası
      // ölçüldü): kısa bekleme turu, sonra aynı hata.
      for (let i = 0; i < 40; i += 1) {
        const ready = await evaluate(client, "!!(document.getElementById('btn-live-analyze') && !document.getElementById('btn-live-analyze').disabled)", 10_000).catch(() => false);
        if (ready) break;
        await wait(500);
      }
      const before = Number((await readUi())?.diag?.trackerPass) || 0;
      const clicked = await evaluate(client, `(() => {
        const btn = document.getElementById("btn-live-analyze");
        if (!btn || btn.disabled) return false;
        btn.click();
        return true;
      })()`, 10_000);
      if (!clicked) throw new Error(`analiz düğmesi basılamadı (${label})`);
      const after = await untilUi((ui) => (Number(ui.diag?.trackerPass) || 0) > before, 45_000);
      if (!((Number(after?.diag?.trackerPass) || 0) > before)) {
        // İz turu sayacı donabilir (yüzey tazelenmez). Ölçü LISTEDİR: bekleme
        // `analyseSettled` içindeki TEK yoldan yapılır; hüküm satır farkından
        // verilir. Yol açıkça yazılır: "iz turu ilerlemedi".
        analysisPath.push({ where: "analiz", label, pass: Number(after?.diag?.trackerPass) || 0, rows: (after?.rows || []).length });
        log(`   … ${label}: iz turu ilerlemedi (${after?.diag?.trackerPass ?? "?"}) — rapora YEDEK yol olarak yazıldı`);
      }
      return after;
    };

    /**
     * Liste İKİ EŞİT ÖRNEKLEME arasında sabitlenene kadar bekler. Ek analiz
     * TIKLANMAZ: kabukta her ek tur iz/seviye durumunu kaydırıp ölçüye düğmeden
     * bağımsız fark katıyor (ölçüldü: aynı tarama 14 → 11 satır).
     */
    const readSettled = async (timeoutMs = 20_000) => {
      let prev = null;
      let prevKey = null;
      const t0 = Date.now();
      while (Date.now() - t0 < timeoutMs) {
        const cur = await readUi();
        const key = normaliseRows(cur?.rows).join("|");
        if (prev && key === prevKey) return cur;
        prev = cur;
        prevKey = key;
        await wait(700);
      }
      return prev;
    };

    /**
     * Tek analiz + liste oturması. KİP FARKI ÖLÇÜLDÜ (2026-12-10): tarayıcıda
     * okuma sinyalden HEMEN sonra yapılır (tam metin karşılaştırması); kabukta
     * seviyeleyici kutu boyunu kaydırdığı için liste sabitlenene kadar beklenir.
     * Beklemeyi tek yola indirme denemesi tarayıcıda 2/3 düşürdü (birim sözcüğü
     * ve geri dönüş satırı kaydı) — bu ayrım ölçülmüş, kaldırma.
     */
    const analyseSettled = async (label) => {
      const read = await analyseNow(label);
      return opts.exe ? (await readSettled()) || read : read;
    };

    const clickToggle = async (id) => {
      const atClick = await readUi();
      const before = Number(atClick?.diag?.trackerPass) || 0;
      const clicked = await evaluate(client, `(() => {
        const btn = document.getElementById(${JSON.stringify(id)});
        if (!btn) return false;
        btn.click();
        return true;
      })()`, 10_000);
      if (!clicked) throw new Error(`düğme bulunamadı: ${id}`);
      // Tıklama analizi yeniden koşar (sınıf kapıları analizin girdisidir).
      const after = await untilUi((ui) => (Number(ui.diag?.trackerPass) || 0) > before, 20_000);
      if (!((Number(after?.diag?.trackerPass) || 0) > before)) {
        // Tıklama analizi KENDİSİ başlatmadı (ölçüldü: tur dondu). Tercih yine
        // düğmeden yazıldı; liste "Analiz Et" ile ölçülür. Bu yol KONTROL
        // SATIRINDA ve RAPORDA görünür — sessizce geçilmez.
        log(`   … ${id}: tıklama analizi başlatmadı (tur ${before}) — YEDEK "Analiz Et" ile ölçülüyor`);
        const entry = { where: "tıklama", id, pass: before, rows: atClick?.rows?.length || 0 };
        analysisPath.push(entry);
        const again = Number((await readUi())?.diag?.trackerPass) || 0;
        const pressed = await evaluate(client, `(() => {
          const btn = document.getElementById("btn-live-analyze");
          if (!btn || btn.disabled) return false;
          btn.click();
          return true;
        })()`, 10_000);
        entry.fallback = !!pressed;
        const resumed = await untilUi((ui) => (Number(ui.diag?.trackerPass) || 0) > again, 45_000);
        entry.passAfter = Number(resumed?.diag?.trackerPass) || again;
      }
      // Kabukta analiz asenkron bitiyor ve seviyeleyici kutu boyunu kaydırıyor;
      // liste sabitlenene kadar beklenir. Tarayıcıda okuma sinyalden hemen
      // sonra yapılır (tam metin karşılaştırması bunu bekler — ölçüldü).
      await wait(1200);
      const settled = opts.exe ? await readSettled() : await readUi();
      const last = analysisPath.at(-1);
      if (last && last.id === id) last.rows = (settled?.rows || []).length;
      return settled;
    };

    /**
     * Sahneyi temizle ve taramayı bas. Köprü son yayını saniyede bir yeniden
     * basar: temizlikten hemen sonra ESKİ tarama bir kez geri gelebilir. Bu
     * yüzden imza SABİTLEŞENE kadar beklenir (iki okuma aynı imza + sayı) —
     * hedef tarama çizilmeden analiz koşmaz.
     */
    const feedScan = async (points, label) => {
      if (opts.exe) {
        await clearScene();
        // YENİ ÇİZİM imza değişimiyle beklenir: sayı aynı kalır (her tarama 625
        // nokta), eski yüzey duruyorsa sayı tek başına "çizildi" demek değildir.
        const sigBefore = String((await readUi())?.diag?.liveSignature ?? "");
        const text = `${deviceRows(points).map((row) => JSON.stringify(row)).join("\n")}\n`;
        const sent = await evaluate(client, `(() => ({
          n: Number(window.__votexProbeEmit(${JSON.stringify(text)})),
          err: String(window.__votexProbeState?.lastError || ""),
        }))()`, 90_000);
        if (!sent?.n) throw new Error(`satırlar verilemedi (${label}): ${sent?.err || "?"}`);
        const drawn = await untilUi((ui) => Number(ui.diag?.livePoints) === points.length
          && String(ui.diag?.liveSignature ?? "") !== sigBefore, 120_000);
        if (!drawn) throw new Error(`yüzey çizilmedi (${label})`);
        return drawn;
      }
      // Yenileme sonrası akış yeniden bağlanırken ilk yayın kaybolabiliyor
      // (0.4.843 koşumunda "yüzey çizilmedi" ile düştü; --dist koşumu geçti).
      // Aynı tarama İKİ kez basılır: ölçüm değişmez, yarış ortadan kalkar.
      // TÜM taramalar 625 nokta basar ve "nokta sayısı tuttu" yeterli DEĞİL.
      // Üretim imzası (`pointsSignature`) Node'da da hesaplanabilir; yüzey
      // ancak ÇİZİLEN imza beklenen imzayla AYNI olduğunda tazelenmiş sayılır.
      // (0.4.843 --dist koşumunda metal taraması gelmeyince sonda eski boşluk
      // taramasını ölçmüştü; imza karşılaştırması bu yarışı kapatır.)
      const expectedSig = pointsSignature(points);
      let last = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await clearScene();
        const published = await publish(relayUrl, points, label);
        if (!published.ok) throw new Error(`yayın reddedildi: ${JSON.stringify(published)}`);
        const fresh = (ui) => Number(ui.diag?.livePoints) === points.length
          && String(ui.diag?.liveSignature ?? "") === expectedSig;
        const drawn = await untilUi(fresh, attempt === 0 ? 20_000 : 40_000);
        if (drawn) {
          last = drawn;
          break;
        }
        last = await readUi();
      }
      if (!last || Number(last?.diag?.livePoints) !== points.length
        || String(last?.diag?.liveSignature ?? "") !== expectedSig) {
        // Teşhis sayıları hataya yazılır: "çizilmedi" tek başına hangi yarışın
        // kaldığını söylemiyor (yanlış nokta mı, eski imza mı, boş yüzey mi).
        const dump = await evaluate(client, `({
          diag: typeof globalThis.__votexSurfaceDiag,
          status: String(document.getElementById("live-stream-status")?.textContent || "").slice(0, 120),
          band: String(document.getElementById("relay-band")?.textContent || "").trim().slice(0, 160),
          list: document.getElementById("live-structure-list")?.children.length ?? -1,
        })`, 15_000).catch((e) => ({ error: String(e?.message || e) }));
        throw new Error(`yüzey çizilmedi (${label}) · sayfa ${last?.diag?.livePoints ?? "?"} nokta`
          + ` · imza ${String(last?.diag?.liveSignature ?? "—").slice(0, 8)} (beklenen ${expectedSig.slice(0, 8)})`
          + ` · durum ${JSON.stringify(dump)}`
          + (opts.exe ? ` · sınama kapısı ${last?.testFeed ? "var" : "YOK"}` : ""));
      }
      // Köprü son yayını saniyede bir yeniden basar: bir bekleme turu sonra
      // yüzey AYNI imzayı göstermeli (eski tarama geri gelmemiş olmalı).
      await wait(1200);
      const held = await readUi();
      if (Number(held?.diag?.livePoints) !== points.length
        || String(held?.diag?.liveSignature ?? "") !== expectedSig) {
        throw new Error(`yüzey tutmadı (${label}) · sayfa ${held?.diag?.livePoints ?? "?"} nokta`
          + ` · imza ${String(held?.diag?.liveSignature ?? "—").slice(0, 8)} (beklenen ${expectedSig.slice(0, 8)})`
          + (opts.exe ? ` · sınama kapısı ${held?.testFeed ? "var" : "YOK"}` : ""));
      }
      return held;
    };

    const classes = [];
    for (const spec of MERGE_CLASS_SCANS) {
      const points = spec.build();
      await feedScan(points, `${spec.key} taraması`);
      // Kabukta liste `analyseSettled` ile, tarayıcıda tek analizle okunur; ikisi
      // de aynı üretim yoludur — ayrı bir "kararlı okuma" dalı yok.
      const before = opts.exe ? await analyseSettled(`${spec.key} önce`) : await analyseNow(`${spec.key} önce`);
      log(`🔵 ${spec.key} önce: ${before.rows.length} satır · "${String(before.analysisNote).slice(0, 110)}"`);
      log(`   teşhis: gövde ${before.diag?.bodies} · adım ${before.diag?.gridStep} · not "${String(before.diag?.mergeNote || "").slice(0, 120)}"`);
      log(`   tespitler: ${JSON.stringify(before.diag?.detDbg || [])}`);
      log(`   çiftler: ${JSON.stringify(before.diag?.pairGaps || [])} · çerçeve ${JSON.stringify(before.diag?.frameDbg)} · res ${before.diag?.resDbg}`);
      for (const row of before.rows) log(`   · ${row.text.slice(0, 120)}`);

      // Tazeleme YOK: iki tıklama AYNI yüzeyde koşar. Yeniden besleme kabukta
      // çerçeveyi yeniden kurup tespit hücrelerini değiştiriyordu (ölçüldü:
      // aynı tarama 11 → 7 tespit), yani ölçüye düğmeden bağımsız fark katıyordu.
      const after = await clickToggle(spec.id);
      log(`🔵 ${spec.key} sonra: ${after.rows.length} satır · fark ${JSON.stringify(rowDiff(before.rows, after.rows))}`);
      const restored = await clickToggle(spec.id);
      const backDiff = rowDiff(before.rows, restored.rows);
      log(`🔵 ${spec.key} geri: ${restored.rows.length} satır · fark ${JSON.stringify(backDiff)}`);
      if (backDiff.changed) {
        const b = normaliseRows(before.rows);
        const r = normaliseRows(restored.rows);
        for (const line of r) if (!b.includes(line)) log(`   + ${line.slice(0, 150)}`);
        for (const line of b) if (!r.includes(line)) log(`   - ${line.slice(0, 150)}`);
        log(`   teşhis önce: ${JSON.stringify((before.diag?.detDbg || []).map((d) => `${d.type}:${d.w.toFixed(2)}x${d.l.toFixed(2)}@${d.x.toFixed(1)},${d.z.toFixed(1)}`))}`);
        log(`   teşhis geri: ${JSON.stringify((restored.diag?.detDbg || []).map((d) => `${d.type}:${d.w.toFixed(2)}x${d.l.toFixed(2)}@${d.x.toFixed(1)},${d.z.toFixed(1)}`))}`);
      }
      classes.push({ key: spec.key, id: spec.id, before, after, restored });
    }

    // YENİLEME: tercihi "oda kapalı · metal açık" yap, AYNI taramayı yayınla,
    // listeyi oku; sayfayı yenile; tercih korunmalı ve liste aynı basılmalı.
    const roomSpec = MERGE_CLASS_SCANS.find((s) => s.key === "room");
    const roomPoints = roomSpec.build();
    /** Düğmeyi yalnız gerekiyorsa tıklar (istenen duruma getirir). */
    const setPref = async (id, want) => {
      await evaluate(client, `(() => {
        const b = document.getElementById(${JSON.stringify(id)});
        if (!b) return false;
        if ((b.getAttribute("aria-pressed") === "true") !== ${want ? "true" : "false"}) b.click();
        return true;
      })()`, 10_000);
    };
    /**
     * Tercihi yaz, AYNI taramayı bas, listeyi oku. Önce/sonra ölçümleri bu
     * yüzden AYNI başlangıçtan koşar. Boş liste gelirse tarama yeniden basılır.
     */
    const fillList = async (label) => {
      await setPref("live-merge-room", false);
      await setPref("live-merge-metal", true);
      // Tercih diske yazıldı mı: analiz onu okur, sabit uyku beklemez.
      await untilUi((ui) => String(ui.memory?.metal ?? "") === "true", 15_000);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await feedScan(roomPoints, `${label} tarama ${attempt + 1}`);
          const read = await analyseSettled(label);
          if (read.rows.length > 0) return read;
        } catch (error) {
          log(`   … ${label} turu ${attempt + 1} düştü: ${error?.message || error}`);
          await wait(2500);
        }
      }
      throw new Error(`${label} taraması listeyi doldurmadı`);
    };
    /**
     * Sayfayı yeniler ve GERÇEK sinyali bekler: ray bağlandı mı (`openLive`),
     * yeni belge sınama kapısını taşıyor mu (`testFeed`)? Sabit uyku YOK.
     * Tarayıcıda kapı yoksa betik yeniden kurulur ve adres yeniden açılır;
     * yine yoksa hata açıkça yazılır. Verinin geldiği ayrıca `feedScan`de
     * İMZA eşleşmesiyle ölçülür.
     */
    const reloadPage = async ({ exe = false } = {}) => {
      await sendBounded("Page.reload", { ignoreCache: true });
      await sendBounded("Page.bringToFront", {}).catch(() => null);
      ({ readUi, untilUi } = await openLive(exe ? {} : { reloadIfStuck: devUrl }));
      // Kabuk belgesi ikilinin içinden gelir; enjekte edilen kapı yeniden koşar.
      if (exe) return;
      await relayReadProbe("yenileme sonrası");
      let ready = await untilUi((ui) => ui.testFeed === true, 15_000);
      if (ready?.testFeed === true) return;
      log("   … sınama kapısı yeni belgede yok — betik yeniden kurulup adres açılıyor");
      await injectProbe();
      await sendBounded("Page.navigate", { url: `${devUrl}?run=${Date.now()}` });
      ({ readUi, untilUi } = await openLive({ reloadIfStuck: devUrl }));
      ready = await untilUi((ui) => ui.testFeed === true, 30_000);
      if (ready?.testFeed !== true) throw new Error("yenilemeden sonra sınama kapısı kurulmadı");
    };
    /** Sayfanın köprüye ulaşıp ulaşmadığı — yenileme sonrası tanı satırı. */
    const relayReadProbe = async (label) => {
      const out = await evaluate(client, `(async () => {
        try {
          const res = await fetch("http://localhost:${MERGE_PROBE_RELAY_PORT}/snapshot", { cache: "no-store" });
          const body = await res.json();
          return { status: res.status, points: Array.isArray(body?.points) ? body.points.length : -1 };
        } catch (e) { return { error: String(e && e.message || e) }; }
      })()`, 20_000).catch((e) => ({ error: String(e?.message || e) }));
      log(`   köprü okuması (${label}): ${JSON.stringify(out)}`);
      return out;
    };
    let reloadBefore;
    let reloadAfter;
    if (opts.exe) {
      // Kabukta önce/sonra AYNI başlangıçtan koşar: yenileme iz geçmişini
      // sıfırlar (ölçüldü: önceki taramadan kalan 5 satır → 17'ye karşı 11).
      await reloadPage({ exe: true });
      reloadBefore = await fillList("yenileme öncesi");
      log(`🔵 yenileme öncesi: düğmeler ${reloadBefore.buttons.map((b) => `${b.id}=${b.pressed}`).join(" · ")} · ${reloadBefore.rows.length} satır`);
      for (const row of reloadBefore.rows) log(`   · YÖ ${normaliseRows([row])[0].slice(0, 130)}`);
      await reloadPage({ exe: true });
      reloadAfter = await fillList("yenileme sonrası");
    } else {
      await setPref("live-merge-room", false);
      await setPref("live-merge-metal", true);
      await feedScan(roomPoints, "yenileme öncesi tarama");
      reloadBefore = await analyseNow("yenileme öncesi");
      log(`🔵 yenileme öncesi: düğmeler ${reloadBefore.buttons.map((b) => `${b.id}=${b.pressed}`).join(" · ")} · ${reloadBefore.rows.length} satır`);
      await relayReadProbe("yenileme öncesi");
      await reloadPage();
      // Isınma yayını: köprü ilk turda eski/boş anlık görüntü döndürebiliyor.
      // Peşinden gelen tarama yine İMZA eşleşmesiyle beklenir (`feedScan`).
      await publish(relayUrl, roomPoints, "ısınma");
      for (let attempt = 0; attempt < 5 && !reloadAfter; attempt += 1) {
        try {
          await feedScan(roomPoints, `yenileme sonrası tarama ${attempt + 1}`);
          const read = await analyseNow(`yenileme sonrası ${attempt + 1}`);
          if (read.rows.length > 0) reloadAfter = read;
        } catch (error) {
          log(`   … yenileme turu ${attempt + 1} düştü: ${error?.message || error}`);
          await wait(4000);
        }
      }
    }
    if (!reloadAfter) throw new Error("yenileme sonrası tarama listeyi doldurmadı");
    log(`🔵 yenileme sonrası: düğmeler ${reloadAfter.buttons.map((b) => `${b.id}=${b.pressed}`).join(" · ")} · ${reloadAfter.rows.length} satır`);
    for (const row of reloadAfter.rows) log(`   · YS ${normaliseRows([row])[0].slice(0, 130)}`);
    log(`   teşhis yenileme sonrası: ${String(reloadAfter.diag?.mergeNote || "")} · tespit ${JSON.stringify((reloadAfter.diag?.detDbg || []).length)}`);

    // Ekran: düğmelerin durumu görünür olsun.
    await evaluate(client, "document.getElementById('live-merge-classes')?.scrollIntoView({ block: 'center' }); true", 10_000);
    await wait(300);
    const shot = await client.send("Page.captureScreenshot", { format: "png" }).catch(() => null);
    if (shot?.data) {
      mkdirSync(dirname(SHOT_PATH), { recursive: true });
      writeSectionsReport({ reportPath: SHOT_PATH, jsonPath: String(SHOT_PATH).replace(/\.md$/, ".json"), lines: String(Buffer.from(shot.data, "base64")).split("\n") });;
    }

    const reload = { before: reloadBefore, after: reloadAfter };
    const checks = mergeButtonVerdicts({
      classes,
      reload,
      errors,
      fallbacks: analysisPath,
      // Kabukta canlı seviyeleyici kutu boyunu kaydırıyor: geri dönüş şekil
      // (satır sayısı + tür sırası) ile ölçülür, tam metin farkı yazılır.
      restoreMode: opts.exe ? "shape" : "exact",
    });
    if (artifact) {
      checks.push(
        {
          name: "yayın ikilisinin paketi YEREL DERLEMEYLE birebir",
          ok: artifact.different === 0 && artifact.same === artifact.files && artifact.files > 0,
          detail: `${artifact.same}/${artifact.files} dosya aynı · ${artifact.different} farklı · ikili sha256 ${artifact.exeSha.slice(0, 16)}…`,
        },
        {
          name: "yayın paketinde BİRLEŞME + TAVAN YUVARLANAN tolerans kodu var",
          ok: artifact.mergeFiles.length > 0,
          detail: artifact.mergeFiles.join(", ") || "bulunamadı",
        },
        {
          name: "ikili başlığında sürüm yazıyor",
          ok: /\d+\.\d+\.\d+/.test(artifact.title),
          detail: artifact.title,
        },
        {
          name: "kaynak: sınıf BİRLEŞİK AYAK İZİNDEN okunur (unionShape)",
          ok: artifact.unionSource.length > 0,
          detail: artifact.unionSource.join(", ") || "bulunamadı",
        },
        {
          name: "kaynak: komşuluk toleransı TAVAN yuvarlanır (Math.ceil(...*100)/100)",
          ok: artifact.ceilSource.length > 0,
          detail: artifact.ceilSource.join(", ") || "bulunamadı",
        },
      );
    }
    const failed = checks.filter((c) => !c.ok);
    // Sınıf sayısı YALNIZ tıklama yolu girdilerinden: "iz turu dondu" kaydı
    // bir sınıfın tıklamasını yedeğe düşürmez (bu yüzden `where` ayrılır).
    const clickFallbacks = new Set(analysisPath.filter((f) => f.where === "tıklama").map((f) => f.id));
    for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
    mkdirSync(dirname(REPORT_PATH), { recursive: true });
    writeSectionsReport({ reportPath: REPORT_PATH, jsonPath: String(REPORT_PATH).replace(/\.md$/, ".json"), lines: [
      "# Birleştirme düğmeleri — canlı sayfada GERÇEK liste değişimi",
      "",
      `Koşum: \`npm run test:e2e:live-merge-buttons\` · ${new Date().toISOString()}`,
      artifact
        ? `Ortam: YAYIN KANALI ikilisi \`${artifact.exe}\` · başlık "${artifact.title}" · sha256 ${artifact.exeSha}`
        : `Ortam: ${devUrl}${opts.dist ? " (derlenmiş dist — Vite preview)" : " (Vite dev)"} · 1400×950 · Chromium (CDP${opts.headed ? " · pencereli" : " · headless"})`,
      ...(artifact ? [
        "",
        "## Yayın ikilisi (0.4.843)",
        "",
        `- Artefakt: \`${artifact.exe}\` · sha256 \`${artifact.exeSha}\``,
        `- Sayfa: \`${artifact.href}\` · başlık "${artifact.title}"`,
        `- Paket kanıtı: ${artifact.files} JS dosyası okundu, **${artifact.same}/${artifact.files}** yerel derlemeyle sha256 BİREBİR (farklı ${artifact.different})`,
        `- Kök neden 1 (sınıf birleşik ayak izinden): kaynakta ${artifact.unionSource.join(", ") || "YOK"} · pakette \`${artifact.mergeFiles.join(", ") || "YOK"}\` (birleşme metni + tavan yuvarlama birlikte)`,
        `- Kök neden 2 (tavan yuvarlanan komşuluk toleransı): kaynakta ${artifact.ceilSource.join(", ") || "YOK"} · pakette \`Math.ceil(... * 100) / 100\` ${artifact.ceilFiles.join(", ") || "YOK"}`,
      ] : []),
      "Yol: ölçüm köprüsü (1422) → `relayClient` → panelin canlı turu → GERÇEK \"Analiz Et\" → `analyzeLiveCells` → `#live-structure-list` → düğmeye GERÇEK `.click()` → liste TEKRAR okunur",
      "",
      "| düğme | tarama | önce | sonra | geri | önce→sonra farkı | birleşik gövde satırı (önce→sonra) | geri tam metin farkı | geri tür eşleşmesi | analiz yolu |",
      "|---|---|---|---|---|---|---|---|---|---|",
      ...classes.map((step) => {
        const key = new Map(MERGE_BUTTON_IDS).get(step.id) || step.id;
        const fwd = rowDiff(step.before.rows, step.after.rows);
        const back = rowDiff(step.before.rows, step.restored.rows);
        const backShape = shapeDiff(step.before.rows, step.restored.rows);
        const bodies = (list) => (list || []).filter((row) => /BİRLEŞİK (BOŞLUK|METAL)/.test(String(row?.text ?? ""))).length;
        const used = analysisPath.filter((f) => f.id === step.id);
        const pathText = used.length
          ? `YEDEK "Analiz Et" ${used.length} kez · liste ${used.at(-1).rows} satır`
          : "düğme tıklaması";
        return `| ${key} | ${step.key} | ${step.before.rows.length} satır | ${step.after.rows.length} satır | ${step.restored.rows.length} satır | çıkan ${fwd.missing} · giren ${fwd.added} | ${bodies(step.before.rows)} → ${bodies(step.after.rows)} | ${back.missing + back.added} | ${backShape.same}/${backShape.count} | ${pathText} |`;
      }),
      "",
      "## Tıklama analizi yolu (yedek \"Analiz Et\")",
      "",
      `- Düğme tıklaması analizi KENDİSİ başlattı: **${classes.length - clickFallbacks.size}/${classes.length}** sınıf`
        + ` · yedek \"Analiz Et\" ile ölçülen: **${clickFallbacks.size ? [...clickFallbacks].join(", ") : "yok"}**`,
      ...(analysisPath.length
        ? analysisPath.map((f) => `  - ${f.id ?? f.label} · ${f.where} · tur ${f.pass}${f.passAfter ? ` → ${f.passAfter}` : ""} · liste ${f.rows} satır${f.fallback === false ? ` · yedek düğme BASILAMADI` : ""}`)
        : ["  - yedek yol kullanılmadı: ölçümün her turu düğme tıklamasının başlattığı analizle okundu."]),
      "",
      "## Satır dökümü (normalize edilmiş)",
      "",
      ...classes.flatMap((step) => [
        `### ${step.key}`,
        "",
        "- önce: " + JSON.stringify(normaliseRows(step.before.rows)),
        "- sonra: " + JSON.stringify(normaliseRows(step.after.rows)),
        "- geri: " + JSON.stringify(normaliseRows(step.restored.rows)),
        "",
      ]),
      `- Yenileme öncesi düğmeler: ${reloadBefore.buttons.map((b) => `${b.id}=${b.pressed}`).join(" · ")}`,
      `- Yenileme sonrası düğmeler: ${reloadAfter.buttons.map((b) => `${b.id}=${b.pressed}`).join(" · ")}`,
      `- Yenileme önce/sonra satır farkı: ${JSON.stringify(rowDiff(reloadBefore.rows, reloadAfter.rows))}`,
      `- Kontroller: **${checks.length - failed.length}/${checks.length}**${failed.length ? ` · KALAN: ${failed.map((c) => c.name).join(" · ")}` : ""}`,
      `- Sayfa hatası: ${errors.length ? errors.join(" · ") : "yok"}`,
      "",
      "## Kontroller",
      "",
      ...checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`),
      "",
      "## Sınırlar",
      "",
      artifact
        ? "- Girdi sentetik taramadır (donanım yok); düğme/liste yolu yayın ikilisinin KENDİ paketinde koştu."
        : "- Girdi sentetik taramadır (donanım yok); yol üretimin kendisidir.",
      "- Depoda canlı listeye beslenebilecek GERÇEK tarama (anomali) fikstürü yok; gerçek veri kullanılmadı.",
      opts.exe
        ? "- Kabuğun canlı seviyeleyicisi tespit kutusunu turdan tura kaydırıyor; geri dönüş satır sayısı + tür sırasıyla, tam metin farkı ayrıca sayıyla yazıldı."
        : "- Tarayıcı koşumunda geri dönüş tam metin eşleşmesidir.",
      "- Her sınıf KENDİ taramasıyla ölçülür: sınıfın gövdesi yoksa düğme listeyi değiştiremez.",
      "- Fare olayı CDP `element.click()`tir (işletim sistemi imleci değil).",
      "",
    ].filter((line) => true) });;
    console.log(`\n📝 rapor: ${REPORT_PATH}`);
    console.log(`SONUÇ: ${failed.length ? "KALDI" : "GEÇTİ"} · ${checks.length - failed.length}/${checks.length} kontrol`);
    clearTimeout(watchdog);
    shutdown();
    process.exit(failed.length ? 1 : 0);
  } catch (error) {
    console.error(`❌ birleştirme düğmesi ölçümü çalıştırılamadı: ${error?.message || error}`);
    if (errors.length) console.error(`   sayfa hatası: ${errors.slice(0, 3).join(" · ")}`);
    clearTimeout(watchdog);
    shutdown();
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/birlestirme-dugmeleri-tiklama.md",
];
