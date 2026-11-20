/**
 * deviceRolesView.js — alan eşleme ekranının DOM basımı (tek yer).
 *
 * Rol listesi ve sözcükleri `ui/device/fieldRoles.js`ten gelir; bu modül yalnız
 * seçicileri ve durum satırını basar. Panel (`deviceLink.js`) seçim değişimini
 * `data-role` üzerinden okur ve kaydeder — ikinci bir rol listesi yazılmaz.
 *
 * Cihazdan gelen alan adları GÜVENİLMEZ metindir: `option.textContent` ile
 * yazılır, HTML olarak yorumlanmaz.
 */

import {
  FIELD_ROLES,
  normaliseFieldRoles,
  normaliseRoleLabels,
  rolesStatusText,
} from '../device/fieldRoles.js';
import { profileSummaryText } from '../device/deviceProfile.js';
import { NO_SIGNATURE_TEXT } from '../device/fieldSignatures.js';
import { channelOptionText } from '../device/channelRoles.js';
import { CONFIDENCE_WORDS, suggestionButtonText } from '../device/fieldRoleSuggest.js';

/** Paneldeki yuva kimlikleri (markup aynı sabiti okur). */
export const ROLES_VIEW_IDS = Object.freeze({
  device: 'bt-roles-device',
  rows: 'bt-roles-rows',
  fields: 'bt-roles-fields',
  status: 'bt-roles-status',
  suggest: 'bt-roles-suggest',
  suggestNote: 'bt-roles-suggest-note',
  suggestBtn: 'btn-bt-roles-suggest',
});

/** İmza satırının özniteliği (panel/test sözcük aramaz, veriyi okur). */
export const SIGNATURE_ROW_ATTR = 'data-signature';

/**
 * Alan imzalarını bas: her alanın yanında ÖLÇÜLEN imza.
 *
 * KURAL: ölçüm yoksa alan ADI yazılmaz — `measureStreamSignatures` o durumda
 * `label` alanına "ölçüm yok" koyar ve sebebi `reason`da söyler. Burada ikinci
 * bir adlandırma kuralı yok; sözcükler modülden gelir.
 *
 * @param {Document} doc
 * @param {{measured?:boolean, reason?:string, rows?:number,
 *   fields?:Array<{name:string, label:string, note:string, signature:string|null}>}|null} [signatures]
 */
export function renderFieldSignatures(doc, signatures = null) {
  const el = doc?.getElementById ? doc.getElementById(ROLES_VIEW_IDS.fields) : null;
  if (!el) return;
  const fields = Array.isArray(signatures?.fields) ? signatures.fields : [];
  if (!fields.length) {
    if (typeof el.replaceChildren === 'function') el.replaceChildren();
    el.textContent = '';
    el.hidden = true;
    return;
  }
  el.hidden = false;
  if (typeof el.replaceChildren === 'function') el.replaceChildren();
  if (signatures?.measured !== true) {
    // Ölçüm yok: tek satır, SEBEBİYLE. Alan başına uydurma etiket basılmaz.
    const reason = String(signatures?.reason || '').trim();
    el.textContent = reason ? `Alan imzaları: ${NO_SIGNATURE_TEXT} — ${reason}` : `Alan imzaları: ${NO_SIGNATURE_TEXT}`;
    return;
  }
  el.textContent = '';
  for (const field of fields) {
    const row = doc.createElement('div');
    row.className = 'bt-sig-row';
    if (typeof row.setAttribute === 'function') {
      row.setAttribute(SIGNATURE_ROW_ATTR, String(field.signature ?? ''));
    }
    const name = doc.createElement('span');
    name.className = 'bt-sig-name';
    name.textContent = String(field.name ?? '');

    const label = doc.createElement('span');
    label.className = 'bt-sig-label';
    label.textContent = String(field.label ?? '');

    const note = doc.createElement('span');
    note.className = 'bt-sig-note';
    note.textContent = String(field.note ?? '');
    if (typeof note.setAttribute === 'function') note.setAttribute('title', String(field.note ?? ''));

    row.appendChild(name);
    row.appendChild(label);
    row.appendChild(note);
    el.appendChild(row);
  }
}

/** Seçicide rol kimliğini taşıyan öznitelik (panel delegasyonu bunu okur). */
export const ROLE_SELECT_ATTR = 'data-role';

/** Serbest etiket girdisinde rol kimliğini taşıyan öznitelik. */
export const ROLE_LABEL_ATTR = 'data-role-label';

/** Eşleme yokken seçeneğin yazısı. */
export const NO_ROLE_OPTION = '— yok —';

/**
 * Seçicileri ve durum satırını basar.
 *
 * @param {Document} doc
 * @param {{deviceKey?:string, profile?:object|null, roles?:Record<string,string>,
 *   roleLabels?:Record<string,string>,
 *   inventoryNames?:string[], signatures?:object|null,
 *   suggestion?:ReturnType<import('../device/fieldRoleSuggest.js').suggestFieldRoles>}} [state]
 */
export function renderRolesView(doc, state = {}) {
  if (!doc || typeof doc.getElementById !== 'function') return;
  const { deviceKey = '', profile = null, roles = {}, roleLabels = {}, inventoryNames = [], signatures = null, suggestion = null } = state;
  renderFieldSignatures(doc, signatures);
  const clean = normaliseFieldRoles(roles).roles;
  const labels = normaliseRoleLabels(roleLabels);
  const suggestedByRole = new Map(
    (Array.isArray(suggestion?.rows) ? suggestion.rows : []).map((row) => [row.role, row]),
  );
  const names = [];
  for (const name of Array.isArray(inventoryNames) ? inventoryNames : []) {
    const s = String(name ?? '').trim();
    if (s && !names.includes(s)) names.push(s);
  }

  const deviceEl = doc.getElementById(ROLES_VIEW_IDS.device);
  if (deviceEl) {
    // Cihaz kimliği + PROFİL özeti tek satırda (ad · roller · birim · alan).
    // Özet metni `deviceProfile`den gelir; burada cümle kurulmaz.
    const summary = profile ? profileSummaryText(profile) : '';
    deviceEl.textContent = deviceKey
      ? `profil: ${deviceKey}${summary ? ` · ${summary}` : ''}`
      : summary
        ? `profil: ${summary}`
        : 'profil: cihaz kimliği yok — bağlanınca kaydedilir';
    if (summary) deviceEl.title = summary;
    else if (typeof deviceEl.removeAttribute === 'function') deviceEl.removeAttribute('title');
  }

  const rowsEl = doc.getElementById(ROLES_VIEW_IDS.rows);
  if (rowsEl) {
    if (typeof rowsEl.replaceChildren === 'function') rowsEl.replaceChildren();
    for (const role of FIELD_ROLES) {
      const label = doc.createElement('label');
      label.className = 'bt-role-row';

      const caption = doc.createElement('span');
      caption.className = 'bt-role-label';
      caption.textContent = role.label;

      const select = doc.createElement('select');
      select.className = 'legacy-select';
      if (typeof select.setAttribute === 'function') {
        select.setAttribute(ROLE_SELECT_ATTR, role.id);
      }

      const empty = doc.createElement('option');
      empty.value = '';
      empty.textContent = NO_ROLE_OPTION;
      select.appendChild(empty);

      for (const name of names) {
        const option = doc.createElement('option');
        option.value = name;
        // Monitörle AYNI sözlük: `#4 · Manyetik Bx`, `#7 · Yön X`. Operatör
        // seçtiği kanalın ne olduğunu burada görür (ikinci ad listesi yok).
        option.textContent = channelOptionText(name);
        select.appendChild(option);
      }
      const saved = clean[role.id];
      if (saved) {
        const lower = saved.toLowerCase();
        const present = names.some((n) => n.trim().toLowerCase() === lower);
        if (!present) {
          // Kayıtlı alan akışta yok: seçim KAYBOLMAZ, nedeni yazılır.
          const option = doc.createElement('option');
          option.value = saved;
          option.textContent = `${saved} (akışta yok)`;
          select.appendChild(option);
        }
        select.value = saved;
      } else {
        select.value = '';
      }

      label.appendChild(caption);
      label.appendChild(select);
      // TANIM ROLÜ: serbest etiket. METİN YALNIZ ETİKETTİR — sütun adına,
      // eşlemeye ya da veri hattına yazılmaz. Seçim boş olsa da etiket
      // saklanır; operatör veride olmayan özel kanalı adlandırabilir.
      if (role.canonical === null) {
        const labelInput = doc.createElement('input');
        labelInput.type = 'text';
        labelInput.className = 'bt-role-label-input legacy-input';
        labelInput.placeholder = 'özel kanal etiketi (isteğe bağlı)';
        labelInput.value = labels[role.id] || '';
        if (typeof labelInput.setAttribute === 'function') {
          labelInput.setAttribute(ROLE_LABEL_ATTR, role.id);
          labelInput.setAttribute('aria-label', `${role.label} için serbest kanal etiketi`);
        }
        label.appendChild(labelInput);
      }
      // Satır ipucu: önerinin ALANI ve gerekçesi (tam metin `title`da).
      const hint = suggestedByRole.get(role.id);
      if (hint) {
        const hintEl = doc.createElement('span');
        hintEl.className = 'bt-role-hint';
        hintEl.textContent = `öneri: ${hint.field}`;
        const word = CONFIDENCE_WORDS[hint.confidence] || hint.confidence;
        hintEl.title = `${word} güven · ${hint.reason}`;
        if (typeof hintEl.setAttribute === 'function') {
          hintEl.setAttribute('data-role-suggest', role.id);
        }
        label.appendChild(hintEl);
      }
      rowsEl.appendChild(label);
    }
  }

  const statusEl = doc.getElementById(ROLES_VIEW_IDS.status);
  if (statusEl) statusEl.textContent = rolesStatusText({ roles: clean, roleLabels: labels, inventoryNames: names });

  // Gerekçe dökümü + not: panel cümle kurmaz, modülün metnini basar.
  const suggestEl = doc.getElementById(ROLES_VIEW_IDS.suggest);
  if (suggestEl) {
    const detail = String(suggestion?.detailText || '');
    suggestEl.textContent = detail;
    suggestEl.hidden = !detail;
  }
  const noteEl = doc.getElementById(ROLES_VIEW_IDS.suggestNote);
  if (noteEl) {
    const note = String(suggestion?.noteText || '');
    noteEl.textContent = note;
    noteEl.hidden = !note;
  }
  const btn = doc.getElementById(ROLES_VIEW_IDS.suggestBtn);
  if (btn) {
    const enabled = !!suggestion?.applyEnabled;
    btn.disabled = !enabled;
    btn.textContent = suggestion ? suggestionButtonText(suggestion) : '✨ Öneri yok';
    btn.title = String(suggestion?.noteText || 'Ölçülen alan envanterinden eşleme önerisi');
  }
}
