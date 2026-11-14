#!/usr/bin/env node
/**
 * aethonSetup.mjs — PC ↔ tablet AETHON kurulumu + yayın çoğalma ölçümü.
 *
 * NEDEN: tablette lite paketi bırakıldı; tablet yalnız **AETHON düğümü + tarayıcı**
 * ile çalışacak. Bu betik iki işi yapar:
 *   1) KURULUM: her iki makinede sırayla yapılacakları yazar ve YEREL düğümü
 *      ölçer (ayakta mı, peer_id, dinleme adresleri, güvenilen eş sayısı, anahtar).
 *   2) ÖLÇÜM: PC'de benzersiz bir işaret yayınlar; TABLETTE aynı işareti kendi
 *      yerel defterinde arar. "Çoğaldı" hükmü yalnız işaret KARŞI düğümün
 *      defterinde bulunursa verilir — `peers_notified` tek başına kanıt sayılmaz
 *      (kaynağın kendi sayacıdır, eşin yazdığını göstermez).
 *
 * ÖLÇÜLEN AETHON SÖZLEŞMESİ (0.4.554, gerçek daemon): yetki `x-api-key`,
 * yayın `POST /api/v1/broadcast` + `payload` DİZGE, geçmiş `GET /api/v1/ledger`,
 * `POST /api/v1/trust {peer_id}`, `POST /api/v1/dial {multiaddr}` (admin).
 *
 * AĞ GERÇEĞİ: AETHON API'si YALNIZ geri döngüde dinler; makineler arası yol
 * libp2p mesh'tir (TCP 9000 + mDNS). Yani iki cihaz arasında bir ağ (PC hotspot,
 * telefon hotspot'u, USB tethering, ortak modem) ŞART — bu betik ağ kurmaz.
 *
 * Kullanım:
 *   node scripts/aethonSetup.mjs                     # adım adım rehber
 *   node scripts/aethonSetup.mjs --role pc           # bu makinedeki düğümü ölç
 *   node scripts/aethonSetup.mjs --role tablet
 *   node scripts/aethonSetup.mjs --pair --peer <id> --addr <multiaddr>
 *   node scripts/aethonSetup.mjs --measure           # PC: işaret yayınla
 *   node scripts/aethonSetup.mjs --verify <işaret>   # TABLET: defterde ara
 *   (ortak: --base http://127.0.0.1:9090 --key <api-key>)
 */
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Varsayılan yerel API kökü (AETHON daemon). */
export const AETHON_BASE = "http://127.0.0.1:9090";
/** AETHON'un belgelenmiş geliştirme anahtarı (`aethon.toml` → [api].api_key). */
export const AETHON_DEFAULT_KEY = "aethon-local-dev-key";
/** Ölçüm konusu — VOTEX yayınından AYRI (test kaydı üretim konusuna karışmaz). */
export const AETHON_TEST_TOPIC = "votex.linktest";
/** Varsayılan mesh portu (AETHON `[node].listen_port`). */
export const AETHON_LISTEN_PORT = 9000;

/** Benzersiz işaret: iki düğümde de aynı metin aranır. */
export function makeMarker(now = Date.now(), nonce = Math.random) {
  const tail = Math.floor(Number(nonce()) * 1e6).toString(36).padStart(4, "0").slice(-4);
  return `votex-${Number(now).toString(36)}-${tail}`;
}

/** Ölçüm yayını gövdesi (`payload` DİZGE — AETHON sözleşmesi). */
export function markerBody(marker, { at = Date.now() } = {}) {
  const id = String(marker || "").trim();
  if (!id) return null;
  return { topic: AETHON_TEST_TOPIC, payload: JSON.stringify({ marker: id, ts: new Date(Number(at)).toISOString(), at: Number(at) }) };
}

/** `/api/v1/status` yanıtını okunur özete çevirir (bozuk → null alanlar). */
export function parseStatus(json) {
  if (!json || typeof json !== "object") {
    return { ok: false, peerId: "", addrs: [], height: null, trusted: null, name: "" };
  }
  const addrs = Array.isArray(json.listen_addrs) ? json.listen_addrs.map(String).filter(Boolean) : [];
  const height = Number(json.ledger_height);
  const trusted = Number(json.trusted_peers);
  return {
    ok: json.ok === true,
    peerId: String(json.peer_id || ""),
    addrs,
    height: Number.isFinite(height) ? height : null,
    trusted: Number.isFinite(trusted) ? trusted : null,
    name: String(json.node_name || ""),
  };
}

/** Defterde işaret var mı (konu + marker eşleşmesi). */
export function ledgerHasMarker(records, marker, { topic = AETHON_TEST_TOPIC } = {}) {
  const id = String(marker || "").trim();
  if (!id) return false;
  for (const record of Array.isArray(records) ? records : []) {
    if (String(record?.topic || "") !== String(topic)) continue;
    const raw = record?.payload;
    if (typeof raw !== "string") continue;
    try {
      if (String(JSON.parse(raw)?.marker || "") === id) return true;
    } catch {
      /* bozuk kayıt atlanır */
    }
  }
  return false;
}

/**
 * Eşleştirme planı: iki tarafta da aynı iki adım gerekir (trust + dial).
 *
 * @param {{localPeerId:string, remotePeerId:string, remoteAddrs?:string[]}} input
 */
export function pairPlan({ localPeerId = "", remotePeerId = "", remoteAddrs = [] } = {}) {
  const remote = String(remotePeerId || "").trim();
  const addr = (Array.isArray(remoteAddrs) ? remoteAddrs : []).map(String).find((a) => a.includes("/tcp/")) || "";
  return {
    trustBody: remote ? { peer_id: remote } : null,
    dialAddr: remote && addr ? `${addr.replace(/\/p2p\/.*$/, "")}/p2p/${remote}` : "",
    note: remote
      ? "karşı taraf da AYNI iki adımı kendi peer_id'nizle yapmalı (güven iki yönlü)"
      : "karşı peer_id okunamadı — önce o makinede --role çalıştır",
    localPeerId: String(localPeerId || ""),
  };
}

/** Rehber: sırayla yapılacaklar (makine → adım). Ölçüm değil, talimat. */
export function setupSteps({ lanIp = "<PC-LAN-IP>", aethonExe = "aethon.exe", port = AETHON_LISTEN_PORT } = {}) {
  return {
    pc: [
      `1) AETHON daemon'ını başlat (bu makinede): ${aethonExe} — API 127.0.0.1:9090, mesh portu ${port}`,
      "2) Doğrula: node scripts/aethonSetup.mjs --role pc",
      "3) VOTEX'i aç ve cihaza bağlan — noktalar 1 sn'de bir `votex.live` konusuna yayınlanır",
      "4) Köprüyü aç (tablet sayfası için): npm run relay",
    ],
    tablet: [
      `1) AETHON'u kur: aynı \`${aethonExe}\` + kendi aethon.toml (ayrı listen_port, [api] bind = 127.0.0.1:9090, aynı api_key)`,
      "2) Doğrula: vt. aethonSetup ile --role tablet (ya da aynı komut tablette çalıştırılır)",
      "3) İki cihazı AYNI ağa al (PC hotspot / telefon hotspot / USB tethering) — mesh TCP ister",
      "4) Eşleştir: iki tarafta `--role` çıktısındaki peer_id ile `--pair --peer <karşı> --addr <karşı-adres>`",
      `5) Tarayıcıda aç: http://${lanIp}:1422/ (sayfa PC'deki köprüden gelir)`,
    ],
    measure: [
      "PC: node scripts/aethonSetup.mjs --measure  → işaret + peers_notified yazar",
      "TABLET: node scripts/aethonSetup.mjs --verify <işaret>  → kendi defterinde arar",
      "Hüküm: işaret KARŞI düğümün defterinde bulunursa çoğalma kanıtlanır; bulunamazsa mesh/trust/dial eksik",
    ],
  };
}

/**
 * `--verify` hükmü — DÜRÜSTLÜK KAPISI.
 *
 * İşaret bulundu demek, "bu düğümün defterinde var" demek; TEK BAŞINA çoğalma
 * kanıtı DEĞİLDİR (yayıncı kendi defterine de yazar). Çoğalma hükmü ancak
 * KARŞI makinede koşulunca kurulur — metin bunu söyler, "çoğaldı" diye
 * bağımsız bir iddia yazmaz.
 */
export function verifyVerdictText({ found = false, marker = "" } = {}) {
  const id = String(marker || "").trim();
  if (!id) return "✗ işaret boş — doğrulanacak bir şey yok";
  if (!found) return `✗ işaret yok: ${id} — çoğalma KANITLANMADI`;
  return `✅ işaret bu düğümün defterinde: ${id} · çoğalma kanıtı için KARŞI makinede aynı komutu koş`;
}

/** Rehber metnini tek metne çevirir (CLI çıktısı). */
export function setupGuideText({ lanIp = "<PC-LAN-IP>", ...rest } = {}) {
  const steps = setupSteps({ lanIp, ...rest });
  const lines = ["AETHON kurulumu — PC ve tablet", ""];
  lines.push("PC:", ...steps.pc.map((line) => `  ${line}`), "");
  lines.push("TABLET:", ...steps.tablet.map((line) => `  ${line}`), "");
  lines.push("ÖLÇÜM (çoğalma kanıtı):", ...steps.measure.map((line) => `  ${line}`));
  return lines.join("\n");
}

// ── HTTP yardımcıları (CLI) ────────────────────────────────────────────────

function headers(apiKey) {
  return { "Content-Type": "application/json", "x-api-key": String(apiKey || "") };
}

async function getJson(base, path, apiKey, fetchImpl) {
  const res = await fetchImpl(`${base}${path}`, { headers: headers(apiKey) });
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`);
  return res.json();
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const args = process.argv.slice(2);
  const argOf = (name, fallback = "") => {
    const index = args.indexOf(name);
    return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
  };
  const base = argOf("--base", AETHON_BASE).replace(/\/+$/, "");
  const apiKey = argOf("--key", AETHON_DEFAULT_KEY);
  const role = argOf("--role", "");
  const fetchImpl = globalThis.fetch;

  try {
    if (role === "pc" || role === "tablet") {
      const status = parseStatus(await getJson(base, "/api/v1/status", apiKey, fetchImpl));
      const trust = await getJson(base, "/api/v1/trust", apiKey, fetchImpl).catch(() => null);
      const trustedList = Array.isArray(trust?.peers) ? trust.peers : [];
      console.log(`AETHON (${role}) — ${base}`);
      console.log(`  peer_id     : ${status.peerId || "okunamadı"}`);
      console.log(`  dinleme     : ${status.addrs.join(", ") || "yok (mesh kapalı?)"}`);
      console.log(`  defter      : ${status.height === null ? "okunamadı" : status.height}`);
      console.log(`  güvenilen eş: ${trustedList.length}`);
      if (!trustedList.length) {
        console.log("  ⚠ eş yok — çoğalma için iki tarafta --pair gerekir");
      }
      const plan = pairPlan({ localPeerId: status.peerId, remotePeerId: "<karşı-peer-id>", remoteAddrs: [] });
      console.log(`  karşı taraf için: --pair --peer ${status.peerId} --addr /ip4/<BU-IP>/tcp/${AETHON_LISTEN_PORT}/p2p/${status.peerId}`);
      console.log(`  (${plan.note})`);
    } else if (args.includes("--pair")) {
      const peer = argOf("--peer");
      const rawAddr = argOf("--addr");
      const plan = pairPlan({ remotePeerId: peer, remoteAddrs: [rawAddr] });
      if (!plan.trustBody) throw new Error("--peer gerekli");
      const trustRes = await fetchImpl(`${base}/api/v1/trust`, { method: "POST", headers: headers(apiKey), body: JSON.stringify(plan.trustBody) });
      console.log(`güven: HTTP ${trustRes.status}`);
      if (plan.dialAddr) {
        const dialRes = await fetchImpl(`${base}/api/v1/dial`, { method: "POST", headers: headers(apiKey), body: JSON.stringify({ multiaddr: plan.dialAddr }) });
        console.log(`dial : HTTP ${dialRes.status} · ${plan.dialAddr}`);
      } else {
        console.log("dial : atlandı (adres yok) — yalnız güven eklendi");
      }
    } else if (args.includes("--measure")) {
      const marker = argOf("--marker", makeMarker());
      const body = markerBody(marker);
      const res = await fetchImpl(`${base}/api/v1/broadcast`, { method: "POST", headers: headers(apiKey), body: JSON.stringify(body) });
      const reply = res.ok ? await res.json().catch(() => null) : null;
      console.log(`işaret: ${marker}`);
      console.log(`yayın : HTTP ${res.status} · kayıt #${reply?.index ?? "?"} · peers_notified=${reply?.peers_notified ?? "?"}`);
      const peers = Number(reply?.peers_notified);
      if (!Number.isFinite(peers) || peers <= 0) {
        console.log("⚠ eş düğüme ulaşılmadı — çoğalma ÖLÇÜLEMEDİ (trust/dial/ağ eksik olabilir)");
        console.log("   peers_notified=0 'çoğaldı' DEMEK DEĞİLDİR; tablette --verify ile sınanmalı");
      } else {
        console.log("şimdi TABLETTE: node scripts/aethonSetup.mjs --verify " + marker);
      }
    } else if (args.includes("--verify")) {
      const marker = argOf("--verify");
      if (!marker) throw new Error("--verify <işaret> gerekli");
      const ledger = await getJson(base, "/api/v1/ledger", apiKey, fetchImpl);
      const found = ledgerHasMarker(ledger?.records, marker);
      console.log(`defter: ${ledger?.count ?? "?"} kayıt · konu ${AETHON_TEST_TOPIC}`);
      console.log(verifyVerdictText({ found, marker }));
      if (!found) process.exitCode = 1;
    } else {
      console.log(setupGuideText({ lanIp: argOf("--lan") || "<PC-LAN-IP>" }));
    }
  } catch (error) {
    console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
    console.error("  daemon ayakta mı? (AETHON 127.0.0.1:9090 · --base ile başka adres)");
    process.exitCode = 2;
  }
}
