/**
 * deviceProfileView.js — gelen veri envanterini panele basan TEK yer.
 *
 * `frameProfile.js` ne gösterileceğini (alan · tür · aralık · son · uyarı)
 * söyler; bu modül yalnız DOM'a yazar. Panel (`deviceLink.js`) kendi alan/
 * aralık hesabını YAPMAZ.
 *
 * Kural: cihazdan gelen alan adları ve değerler GÜVENİLMEZ metindir —
 * `textContent` ile yazılır, `innerHTML` ile asla. Tablo satırı başına dört
 * hücre (Alan · Tür · Aralık · Son) ve ilk örnek `title` ipucudur.
 */

import { profileNoteText, profileShapeText, profileSummaryText } from '../device/frameProfile.js';

/** Paneldeki yuva kimlikleri — markup ve panel aynı sabiti okur. */
export const PROFILE_VIEW_IDS = Object.freeze({
  status: 'bt-profile-status',
  shapes: 'bt-profile-shapes',
  fields: 'bt-profile-fields',
  note: 'bt-profile-note',
});

/**
 * Envanteri verilen belgeye basar.
 *
 * @param {Document} doc
 * @param {ReturnType<import('../device/frameProfile.js').createFrameProfiler>['snapshot']} snapshot
 */
export function renderProfileView(doc, snapshot) {
  if (!doc || typeof doc.getElementById !== 'function') return;
  const statusEl = doc.getElementById(PROFILE_VIEW_IDS.status);
  if (statusEl) statusEl.textContent = profileSummaryText(snapshot);

  const shapeEl = doc.getElementById(PROFILE_VIEW_IDS.shapes);
  if (shapeEl) {
    const text = profileShapeText(snapshot);
    shapeEl.textContent = text;
    shapeEl.hidden = !text;
  }

  const body = doc.getElementById(PROFILE_VIEW_IDS.fields);
  if (body) {
    if (typeof body.replaceChildren === 'function') body.replaceChildren();
    for (const row of snapshot?.fields || []) {
      const tr = doc.createElement('tr');
      for (const value of [row.name, row.kind, row.range, row.last]) {
        const td = doc.createElement('td');
        td.textContent = value;
        tr.appendChild(td);
      }
      if (row.sample && row.sample !== row.last) tr.title = `örnek: ${row.sample}`;
      body.appendChild(tr);
    }
  }

  const noteEl = doc.getElementById(PROFILE_VIEW_IDS.note);
  if (noteEl) {
    const note = profileNoteText(snapshot);
    noteEl.textContent = note;
    noteEl.hidden = !note;
  }
}
