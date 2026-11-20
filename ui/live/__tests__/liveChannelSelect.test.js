import { describe, expect, it } from 'vitest';
import {
  LIVE_CHANNEL_ATTR,
  LIVE_CHANNEL_IDS,
  LIVE_CHANNEL_NONE,
  LIVE_CHANNEL_NOTE,
  channelRowsKey,
  nextRoles,
  renderLiveChannelSelect,
} from '../liveChannelSelect.js';

/** Küçük DOM taklidi — yalnız bu görünümün kullandığı API. */
function makeDoc() {
  const els = new Map();
  const makeEl = (tag) => {
    const el = {
      tagName: tag,
      children: [],
      _attrs: {},
      textContent: '',
      value: '',
      className: '',
      hidden: false,
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      replaceChildren() {
        this.children = [];
        this.textContent = '';
      },
      setAttribute(key, value) {
        this._attrs[key] = String(value);
      },
      getAttribute(key) {
        return Object.prototype.hasOwnProperty.call(this._attrs, key) ? this._attrs[key] : null;
      },
    };
    return el;
  };
  for (const id of Object.values(LIVE_CHANNEL_IDS)) els.set(id, makeEl('div'));
  return {
    getElementById: (id) => els.get(id) || null,
    createElement: (tag) => makeEl(tag),
  };
}

const rowLabels = (rowsEl) => rowsEl.children.map((row) => row.children[0].textContent);
const rowSelect = (rowsEl, role) =>
  rowsEl.children.map((row) => row.children[1]).find((sel) => sel.getAttribute(LIVE_CHANNEL_ATTR) === role);

describe('canlı kanal seçicisi', () => {
  it('her rol için bir seçici basar, seçenekler AKIŞTAKİ alanlardır', () => {
    const doc = makeDoc();
    renderLiveChannelSelect(doc, {
      fields: ['adim', 'zaman', 'K1', 'K2', 'A1', 'A2'],
      roles: { x_pos: 'K1', y_pos: 'K2', b_mag: 'A1' },
      deviceKey: 'ble:GLOBAL 3D',
    });
    const rows = doc.getElementById(LIVE_CHANNEL_IDS.rows);
    expect(rowLabels(rows)).toEqual([
      'Konum X',
      'Konum Y',
      'Manyetik Bx',
      'Manyetik By',
      'Manyetik Bz',
      'Manyetik |B| (tek kanal)',
      'Eğim X',
      'Eğim Y',
    ]);
    const xSel = rowSelect(rows, 'x_pos');
    expect(xSel.value).toBe('K1');
    expect(xSel.children.map((o) => o.value)).toEqual(['', 'adim', 'zaman', 'K1', 'K2', 'A1', 'A2']);
    expect(rowSelect(rows, 'b_mag').value).toBe('A1');
  });

  it('başlıksız kanallar monitördeki adıyla listelenir', () => {
    const doc = makeDoc();
    renderLiveChannelSelect(doc, {
      fields: ['#4', '#7', '#12'],
      roles: { bx: '#7' },
      deviceKey: 'ble:PROTON',
    });
    const rows = doc.getElementById(LIVE_CHANNEL_IDS.rows);
    const sel = rowSelect(rows, 'bx');
    expect(sel.children.map((o) => o.textContent)).toEqual([
      LIVE_CHANNEL_NONE,
      '#4 · Manyetik Bx',
      '#7 · Yön X',
      '#12 · Ham #12',
    ]);
    expect(doc.getElementById(LIVE_CHANNEL_IDS.status).textContent).toContain('Yön X');
  });

  it('kayıtlı ama akışta olmayan kanal seçimi kaybolmaz', () => {
    const doc = makeDoc();
    renderLiveChannelSelect(doc, { fields: ['K1', 'K2'], roles: { x_pos: 'eski_kanal' } });
    const sel = rowSelect(doc.getElementById(LIVE_CHANNEL_IDS.rows), 'x_pos');
    const option = sel.children.find((o) => o.value === 'eski_kanal');
    expect(option.textContent).toContain('akışta yok');
    expect(sel.value).toBe('eski_kanal');
  });

  it('akış alanı yoksa seçici kurulmaz, beklemeyi söyler', () => {
    const doc = makeDoc();
    renderLiveChannelSelect(doc, { fields: [], roles: {} });
    const rows = doc.getElementById(LIVE_CHANNEL_IDS.rows);
    expect(rows.children).toEqual([]);
    expect(rows.textContent).toContain('önce akıştan satır gelmeli');
    expect(doc.getElementById(LIVE_CHANNEL_IDS.status).textContent).toContain('eşleme bekliyor');
  });

  it('durum satırı ve not tek kaynaktan gelir', () => {
    const doc = makeDoc();
    renderLiveChannelSelect(doc, { fields: ['K1', 'K2'], roles: {} });
    expect(doc.getElementById(LIVE_CHANNEL_IDS.status).textContent).toContain('eşleme yok');
    expect(doc.getElementById(LIVE_CHANNEL_IDS.note).textContent).toBe(LIVE_CHANNEL_NOTE);
    expect(LIVE_CHANNEL_NOTE).toBe('seçim tek seferlik kaydedilir');
  });
});

describe('seçim → eşleme', () => {
  it('seçim ekler, boş seçim siler', () => {
    expect(nextRoles({}, 'x_pos', 'K1')).toEqual({ x_pos: 'K1' });
    expect(nextRoles({ x_pos: 'K1' }, 'x_pos', '')).toEqual({});
    expect(nextRoles({ x_pos: 'K1' }, 'x_pos', '  ')).toEqual({});
  });

  it('bilinmeyen rol yok sayılır (uydurma rol yazılmaz)', () => {
    expect(nextRoles({ x_pos: 'K1' }, 'tuhaf', 'A1')).toEqual({ x_pos: 'K1' });
    expect(nextRoles({ x_pos: 'K1' }, '', 'A1')).toEqual({ x_pos: 'K1' });
  });

  it('aynı alanın iki role atanması normalise kuralına bırakılır', () => {
    const out = nextRoles({ x_pos: 'K1' }, 'y_pos', 'K1');
    // Tek kural `normaliseFieldRoles`: ikinci atama sorun olarak bildirilir.
    expect(out.y_pos).toBe('K1');
    expect(out.x_pos).toBe('K1');
  });
});

describe('yeniden basım anahtarı', () => {
  it('değişmeyen içerik aynı anahtarı verir, değişen içerik farklı', () => {
    const base = { fields: ['K1', 'K2'], roles: { x_pos: 'K1' }, deviceKey: 'ble:X' };
    expect(channelRowsKey(base)).toBe(channelRowsKey({ ...base, fields: ['K1', 'K2'] }));
    expect(channelRowsKey(base)).not.toBe(channelRowsKey({ ...base, roles: { x_pos: 'K2' } }));
    expect(channelRowsKey(base)).not.toBe(channelRowsKey({ ...base, deviceKey: 'ble:Y' }));
    expect(channelRowsKey(base)).not.toBe(channelRowsKey({ ...base, fields: ['K1'] }));
  });
});
