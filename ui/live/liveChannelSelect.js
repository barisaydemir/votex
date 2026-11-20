/**
 * liveChannelSelect.js — CANLI 3D'de "hangi kanal ne olsun" seçicileri (tek yer).
 *
 * Neden: 14 baytlık ikili çerçeve (`adim, zaman, K1, K2, A1, A2`) fiziksel
 * büyüklük ADI taşımıyor — hangi kanalın konum ekseni, hangisinin sinyal
 * olduğunu operatör seçer. Rol listesi `device/fieldRoles.js`ten gelir; burada
 * ikinci bir rol/eşleme kuralı yoktur. Kaydetme de tek yoldan geçer
 * (`deviceLink.saveDeviceFieldRoles` → `persistFieldRoles`).
 *
 * Dürüstlük: seçilen kanal "eksen/sinyal kabul edilir" — bu bir konum ya da
 * metal ölçümü iddiası değildir ve not satırı bunu açıkça yazar. Ölçüm
 * iddiasını `positionSource`/analiz katmanı verir, arayüz vermez.
 *
 * Cihazdan gelen alan adları GÜVENİLMEZ metindir: `option.textContent` ile
 * yazılır, HTML olarak yorumlanmaz.
 */

import { FIELD_ROLES, normaliseFieldRoles, rolesStatusText } from "../device/fieldRoles.js";

/** Seçicide gösterilen roller: xyz konum + manyetik B + eğim (diğerleri panelde yok). */
const SHOWN_ROLE_IDS = Object.freeze(["x_pos", "y_pos", "bx", "by", "bz", "b_mag", "tilt_x", "tilt_y"]);
import { channelOptionText } from "../device/channelRoles.js";

/** Paneldeki yuva kimlikleri (markup aynı adları taşır). */
export const LIVE_CHANNEL_IDS = Object.freeze({
  rows: "live-channel-rows",
  status: "live-channel-status",
  note: "live-channel-note",
});

/** Seçicide rol kimliğini taşıyan öznitelik (panel delegasyonu bunu okur). */
export const LIVE_CHANNEL_ATTR = "data-live-role";

/** "Bu rolü kullanma" seçeneğinin yazısı. */
export const LIVE_CHANNEL_NONE = "— kullanma —";

/** Not satırı — TEK metin kaynağı (panel kendi cümlesini kurmaz). */
export const LIVE_CHANNEL_NOTE = "seçim tek seferlik kaydedilir";

/**
 * Seçim değişikliğini yeni eşlemeye çevirir (saf).
 *
 * Boş seçim rolü SİLER. Bilinmeyen rol kimliği yok sayılır (uydurma rol
 * yazılmaz); aynı alanın iki role atanması burada engellenmez — tek kural
 * `normaliseFieldRoles`, ikinci bir kural yazma.
 *
 * @param {Record<string,string>} roles
 * @param {string} role
 * @param {string} field
 * @returns {Record<string,string>}
 */
export function nextRoles(roles, role, field) {
  const next = { ...normaliseFieldRoles(roles).roles };
  const id = String(role ?? "").trim();
  if (!id) return next;
  const known = FIELD_ROLES.some((r) => r.id === id);
  if (!known) return next;
  const name = String(field ?? "").trim();
  if (name) next[id] = name;
  else delete next[id];
  return next;
}

/**
 * Yeniden basım anahtarı: alan listesi ya da eşleme değişmediyse seçiciler
 * yeniden kurulmaz (her turda DOM yeniden kurmak operatörün açtığı listeyi
 * kapatıyordu). Saf; test edilir.
 */
export function channelRowsKey({ fields = [], roles = {}, deviceKey = "" } = {}) {
  const names = (Array.isArray(fields) ? fields : []).map((f) => String(f ?? "").trim()).filter(Boolean);
  const clean = normaliseFieldRoles(roles).roles;
  const pairs = Object.keys(clean).sort().map((k) => `${k}=${clean[k]}`);
  return `${String(deviceKey || "")}|${names.join(",")}|${pairs.join(";")}`;
}

/**
 * Seçicileri + durum satırını basar.
 *
 * Akışta alan yoksa (henüz satır gelmedi) seçici KURULMAZ: boş listeye rol
 * seçtirmek "kaydettim" yanılgısı üretirdi — durum satırı beklemeyi söyler.
 *
 * @param {Document} doc
 * @param {{fields?:string[], roles?:Record<string,string>, deviceKey?:string}} [state]
 */
export function renderLiveChannelSelect(doc, state = {}) {
  if (!doc || typeof doc.getElementById !== "function") return;
  const fields = [];
  for (const raw of Array.isArray(state.fields) ? state.fields : []) {
    const name = String(raw ?? "").trim();
    if (name && !fields.includes(name)) fields.push(name);
  }
  const clean = normaliseFieldRoles(state.roles).roles;
  const noteEl = doc.getElementById(LIVE_CHANNEL_IDS.note);
  if (noteEl) noteEl.textContent = LIVE_CHANNEL_NOTE;

  const rowsEl = doc.getElementById(LIVE_CHANNEL_IDS.rows);
  const statusEl = doc.getElementById(LIVE_CHANNEL_IDS.status);
  if (rowsEl) {
    if (typeof rowsEl.replaceChildren === "function") rowsEl.replaceChildren();
    if (!fields.length) {
      rowsEl.textContent = "kanal seçimi için önce akıştan satır gelmeli (cihaz bağlı, veri akıyor)";
    } else {
      rowsEl.textContent = "";
      for (const role of FIELD_ROLES.filter((r) => SHOWN_ROLE_IDS.includes(r.id))) {
        const label = doc.createElement("label");
        label.className = "bt-role-row";

        const caption = doc.createElement("span");
        caption.className = "bt-role-label";
        caption.textContent = role.label;

        const select = doc.createElement("select");
        select.className = "legacy-select";
        if (typeof select.setAttribute === "function") {
          select.setAttribute(LIVE_CHANNEL_ATTR, role.id);
        }
        const empty = doc.createElement("option");
        empty.value = "";
        empty.textContent = LIVE_CHANNEL_NONE;
        select.appendChild(empty);

        for (const name of fields) {
          const option = doc.createElement("option");
          option.value = name;
          // Monitörle AYNI sözlük: kanalın ne taşıdığı seçenekte yazar.
          option.textContent = channelOptionText(name);
          select.appendChild(option);
        }
        const saved = clean[role.id];
        if (saved) {
          const lower = saved.toLowerCase();
          const present = fields.some((n) => n.toLowerCase() === lower);
          if (!present) {
            // Kayıtlı kanal akışta yok: seçim kaybolmaz, nedeni yazılır.
            const option = doc.createElement("option");
            option.value = saved;
            option.textContent = `${saved} (akışta yok)`;
            select.appendChild(option);
          }
          select.value = saved;
        } else {
          select.value = "";
        }
        label.appendChild(caption);
        label.appendChild(select);
        rowsEl.appendChild(label);
      }
    }
  }
  if (statusEl) {
    statusEl.textContent = fields.length
      ? rolesStatusText({ roles: clean, inventoryNames: fields })
      : "eşleme bekliyor — akış alanları okunamadı";
  }
}
