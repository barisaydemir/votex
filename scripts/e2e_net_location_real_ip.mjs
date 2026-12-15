/* e2e_net_location_real_ip.mjs — gerçek ağ (IP) akışı, TEK yerde.
 *
 * İki koşum da (`e2e_net_location.mjs` = Chromium, `e2e_net_location_webview.mjs`
 * = masaüstü WebView2) aynı akışı yürütür; kopyalanmış adımlar burada durur:
 *   1. panelin KENDİ servis zinciriyle (`fetchInternetLocation`) gerçek yanıt,
 *   2. o yanıtın sayfaya verilmesi (`window.__netProbe.realIp`),
 *   3. panel hazırlığı (iki düzeltmenin tabanı),
 *   4. iki IP düzeltmesinin ölçümü (`ipPair()` — yön oku çizilmemeli),
 *   5. Node tarafı kanıt (yer değişimi uygulamanın `greatCircle`iyle).
 *
 * Akış `--real-ip` dışında ÇALIŞMAZ: sabitlenmiş modda IP yanıtları ağ
 * katmanında karşılanır (`serveIpPayloads`), bu dosya devreye girmez.
 */

import { COURSE_MIN_MOVE_M, fetchInternetLocation } from "../ui/konum/internetLocation.js";
import { greatCircle } from "../ui/viewer/gpsTransform.js";

/**
 * Gerçek ağdan IP konumu — panelin KENDİ servis zinciriyle (aynı ayrıştırıcı,
 * aynı yedek sırası). Ölçüm başlamadan bir kez koşar; panelin iki düzeltmesi bu
 * yanıtla karşılaştırılır.
 */
export async function preflightRealIp({ fetchImpl = globalThis.fetch } = {}) {
  const fix = await fetchInternetLocation({ fetchImpl });
  if (!fix.ok) return { ok: false, reason: fix.reason, attempts: fix.attempts || [] };
  return {
    ok: true,
    lat: fix.lat,
    lon: fix.lon,
    place: fix.place,
    provider: fix.provider,
    at: fix.at,
  };
}

/**
 * Gerçek ağ koşumunun Node tarafı kanıtı: iki düzeltme arasındaki yer
 * değişimi uygulamanın `greatCircle`iyle ölçülür. Panel zaten "yön oku yok"
 * diyor; burada ölçülen şey İKİNCİ kapının (15 m) da bu çifti reddettiğidir.
 */
export function realIpPairEvidence({ preflight = null, ip = null } = {}) {
  const checks = [];
  const info = {};
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
  const first = ip?.first || null;
  const second = ip?.second || null;
  const geo = first && second
    ? greatCircle(first.lat, first.lon, second.lat, second.lon)
    : null;
  const distanceM = geo ? geo.distanceM : null;
  info.ipReal = {
    provider: preflight?.provider ?? null,
    preflight: preflight ? { lat: preflight.lat, lon: preflight.lon, place: preflight.place } : null,
    first,
    second,
    distanceM,
    minMoveM: COURSE_MIN_MOVE_M,
  };
  check(
    "gerçek ağ yanıtı ölçümden önce alındı",
    !!preflight?.ok,
    preflight?.ok ? `${preflight.provider} · ${preflight.lat}, ${preflight.lon}` : "gerçek ağ yanıtı yok",
  );
  check(
    "gerçek IP çifti 15 m eşiğinin altında (hareket yok)",
    distanceM !== null && distanceM < COURSE_MIN_MOVE_M,
    distanceM === null ? "konum yok" : `${distanceM.toFixed(1)} m < ${COURSE_MIN_MOVE_M} m`,
  );
  return { checks, info };
}

/**
 * `--real-ip` akışının tamamı: ön kontrol → sayfaya gerçek yanıt → panel
 * hazırlığı → iki düzeltme → Node kanıtı.
 *
 * @param {object} run
 * @param {(line: string) => void} [run.log]
 * @param {(expression: string, timeoutMs?: number) => Promise<any>} run.pageEval
 * @param {(name: string, expression: string, timeoutMs: number) => Promise<any>} run.step
 * @param {Array<object>} run.phases adım raporlarının birleştirildiği dizi
 * @param {number} [run.prepareTimeoutMs] panel hazırlığı sınırı (koşuma göre değişir)
 * @param {Function} [run.preflight] testler için gerçek yanıt yerine geçen işlev
 * @returns {Promise<{ipPreflight: object|null, ipPhase: object|null}>}
 */
export async function runRealIpFlow({
  log = () => {},
  pageEval,
  step,
  phases,
  prepareTimeoutMs = 60_000,
  preflight = preflightRealIp,
} = {}) {
  log("🔵 Gerçek ağdan IP konumu alınıyor (panelin kendi servis zinciri)…");
  const ipPreflight = await preflight();
  if (!ipPreflight?.ok) {
    throw new Error(`gerçek ağdan IP konumu alınamadı: ${ipPreflight?.reason}`);
  }
  log(`   ${ipPreflight.provider} · ${ipPreflight.lat}, ${ipPreflight.lon}${ipPreflight.place ? ` · ${ipPreflight.place}` : ""}`);
  await pageEval(
    `window.__netProbe.realIp = ${JSON.stringify({
      lat: ipPreflight.lat,
      lon: ipPreflight.lon,
      provider: ipPreflight.provider,
    })}; true`,
    5_000,
  );

  await step("panel hazırlığı", "window.__netProbe.prepare()", prepareTimeoutMs);

  // İki düzeltme de GERÇEK ağ yanıtından; ağ katmanına dokunulmaz.
  const ipPhase = await step(
    "iki IP düzeltmesi — GERÇEK AĞ (yön oku yok)",
    "window.__netProbe.ipPair()",
    120_000,
  );
  const evidence = realIpPairEvidence({ preflight: ipPreflight, ip: ipPhase?.info?.ip });
  if (Array.isArray(phases)) phases.push(evidence);
  return { ipPreflight, ipPhase };
}
