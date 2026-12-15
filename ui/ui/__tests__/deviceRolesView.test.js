import { describe, expect, it } from 'vitest';
import { FIELD_ROLES } from '../../device/fieldRoles.js';
import {
  NO_ROLE_OPTION,
  ROLE_LABEL_ATTR,
  ROLE_SELECT_ATTR,
  ROLES_VIEW_IDS,
  SIGNATURE_ROW_ATTR,
  renderFieldSignatures,
  renderRolesView,
} from '../deviceRolesView.js';

class FakeElement {
  constructor(tag = 'div') {
    this.tag = tag;
    this.className = '';
    this.textContent = '';
    this.value = '';
    this.attributes = {};
    this.children = [];
    this.hidden = false;
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  appendChild(child) {
    this.children.push(child);
    return child;
  }
  replaceChildren() {
    this.children = [];
  }
}

function setup() {
  const slots = {
    [ROLES_VIEW_IDS.device]: new FakeElement(),
    [ROLES_VIEW_IDS.rows]: new FakeElement(),
    [ROLES_VIEW_IDS.status]: new FakeElement(),
    [ROLES_VIEW_IDS.suggest]: new FakeElement(),
    [ROLES_VIEW_IDS.suggestNote]: new FakeElement(),
    [ROLES_VIEW_IDS.suggestBtn]: new FakeElement('button'),
    [ROLES_VIEW_IDS.fields]: new FakeElement(),
  };
  const doc = {
    getElementById: (id) => slots[id] || null,
    createElement: (tag) => new FakeElement(tag),
  };
  return { doc, slots };
}

describe('alan eşleme görünümü', () => {
  it('her rol için bir seçici basar (sözcükler çekirdekten)', () => {
    const { doc, slots } = setup();
    renderRolesView(doc, {
      deviceKey: 'serial:COM5',
      roles: {},
      inventoryNames: ['x', 'y', 'z', 'data'],
    });
    const rows = slots[ROLES_VIEW_IDS.rows].children;
    expect(rows).toHaveLength(FIELD_ROLES.length);
    const selects = rows.map((row) => row.children[1]);
    expect(selects.map((s) => s.getAttribute(ROLE_SELECT_ATTR))).toEqual(
      FIELD_ROLES.map((r) => r.id)
    );
    expect(rows.map((row) => row.children[0].textContent)).toEqual(
      FIELD_ROLES.map((r) => r.label)
    );
    expect(selects[0].children.map((o) => o.textContent)).toEqual([NO_ROLE_OPTION, 'x', 'y', 'z', 'data']);
    expect(slots[ROLES_VIEW_IDS.device].textContent).toBe('profil: serial:COM5');
  });

  it('başlıksız kanallar monitördeki adıyla listelenir', () => {
    const { doc, slots } = setup();
    renderRolesView(doc, {
      deviceKey: 'ble:PROTON',
      roles: { bx: '#7' },
      inventoryNames: ['#4', '#7'],
    });
    const select = slots[ROLES_VIEW_IDS.rows].children[2].children[1]; // B üçlüsü X (#4 jiroskop)
    expect(select.children.map((o) => o.textContent)).toEqual([
      NO_ROLE_OPTION,
      '#4 · Jiroskop X',
      '#7 · Yön X',
    ]);
    // Monitörde Yön X olan kanal Bx seçili: durum satırı çelişkiyi söyler.
    expect(slots[ROLES_VIEW_IDS.status].textContent).toContain('Yön X');
  });

  it('kayıtlı eşlemeyi seçili ve doğru rolde gösterir', () => {
    const { doc, slots } = setup();
    renderRolesView(doc, {
      deviceKey: 'serial:COM5',
      roles: { bx: 'x', by: 'y', bz: 'z', x_pos: 'px', y_pos: 'py' },
      inventoryNames: ['px', 'py', 'x', 'y', 'z'],
    });
    const rows = slots[ROLES_VIEW_IDS.rows].children;
    const byRole = Object.fromEntries(
      rows.map((row) => [row.children[1].getAttribute(ROLE_SELECT_ATTR), row.children[1]])
    );
    expect(byRole.bx.value).toBe('x');
    expect(byRole.x_pos.value).toBe('px');
    expect(byRole.value.value).toBe('');
  });

  it('akışta olmayan kayıtlı alan seçenek olarak korunur ve işaretlenir', () => {
    const { doc, slots } = setup();
    renderRolesView(doc, {
      deviceKey: 'serial:COM5',
      roles: { bx: 'eski_alan' },
      inventoryNames: ['x', 'y'],
    });
    const select = slots[ROLES_VIEW_IDS.rows].children[2].children[1]; // B üçlüsü X (#4 jiroskop)
    expect(select.value).toBe('eski_alan');
    const marked = select.children.find((o) => o.value === 'eski_alan');
    expect(marked.textContent).toBe('eski_alan (akışta yok)');
  });

  it('durum satırı eksik rolleri adıyla yazar', () => {
    const { doc, slots } = setup();
    renderRolesView(doc, { deviceKey: 'ble:HB-1', roles: { bx: 'x' }, inventoryNames: ['x'] });
    const text = slots[ROLES_VIEW_IDS.status].textContent;
    expect(text).toContain(`1/${FIELD_ROLES.length} rol eşlendi`);
    expect(text).toContain('eksik: Konum X');
  });

  it('tanım rollerinde serbest etiket girdisi basar; kayıtlı etiketi korur', () => {
    const { doc, slots } = setup();
    renderRolesView(doc, {
      deviceKey: 'ble:PROTON',
      roles: { raw: '#1' },
      roleLabels: { raw: 'Sağ alt sensör', bx: 'bu etiket değil' },
      inventoryNames: ['#1'],
    });
    const rows = slots[ROLES_VIEW_IDS.rows].children;
    const rawIndex = FIELD_ROLES.findIndex((r) => r.id === 'raw');
    const rawRow = rows[rawIndex];
    const input = rawRow.children.find((c) => c.getAttribute(ROLE_LABEL_ATTR) === 'raw');
    expect(input).toBeTruthy();
    expect(input.value).toBe('Sağ alt sensör');
    // Veri hattı rolü etiket girdisi ALMAZ.
    const bxIndex = FIELD_ROLES.findIndex((r) => r.id === 'bx');
    expect(rows[bxIndex].children.some((c) => c.getAttribute(ROLE_LABEL_ATTR))).toBe(false);
  });

  it('cihaz kimliği yoksa bunu söyler (sessiz kayıt yok)', () => {
    const { doc, slots } = setup();
    renderRolesView(doc, { roles: {}, inventoryNames: [] });
    expect(slots[ROLES_VIEW_IDS.device].textContent).toContain('cihaz kimliği yok');
    expect(slots[ROLES_VIEW_IDS.status].textContent).toContain('eşleme yok');
  });

  it('ölçülen öneriyi gerekçesiyle basar ve düğmeyi açar', () => {
    const { doc, slots } = setup();
    renderRolesView(doc, {
      deviceKey: 'serial:COM5',
      roles: {},
      inventoryNames: ['px', 'py', 'hx', 'hy', 'hz'],
      suggestion: {
        rows: [
          { role: 'x_pos', field: 'px', confidence: 'high', reason: 'ad eşleşmesi (px) · 4 farklı değer / 12 örnek' },
          { role: 'y_pos', field: 'py', confidence: 'medium', reason: 'Y: 3 farklı değer / 12 örnek' },
        ],
        detailText: 'Konum X ← px · yüksek güven · ad eşleşmesi',
        noteText: 'öneri hazır (5/6 rol) · 5 rol değişecek',
        changedRoles: 5,
        complete: true,
        applyEnabled: true,
      },
    });
    const rows = slots[ROLES_VIEW_IDS.rows].children;
    const hints = rows.map((row) => row.children[2]).filter(Boolean);
    expect(hints[0].textContent).toBe('öneri: px');
    expect(hints[0].title).toContain('yüksek güven');
    expect(hints[0].getAttribute('data-role-suggest')).toBe('x_pos');
    expect(slots[ROLES_VIEW_IDS.suggest].textContent).toContain('Konum X ← px');
    expect(slots[ROLES_VIEW_IDS.suggest].hidden).toBe(false);
    expect(slots[ROLES_VIEW_IDS.suggestNote].textContent).toContain('5 rol değişecek');
    expect(slots[ROLES_VIEW_IDS.suggestBtn].disabled).toBe(false);
    expect(slots[ROLES_VIEW_IDS.suggestBtn].textContent).toBe('✨ 5 rolü uygula');
  });

  it('öneri yoksa/eksikse düğme kapalı ve neden yazılıdır', () => {
    const { doc, slots } = setup();
    renderRolesView(doc, {
      roles: {},
      inventoryNames: [],
      suggestion: {
        rows: [],
        detailText: '',
        noteText: 'öneri için akışta ölçülmüş sayısal alan yok',
        changedRoles: 0,
        complete: false,
        applyEnabled: false,
      },
    });
    expect(slots[ROLES_VIEW_IDS.suggest].hidden).toBe(true);
    expect(slots[ROLES_VIEW_IDS.suggestNote].textContent).toContain('sayısal alan yok');
    expect(slots[ROLES_VIEW_IDS.suggestBtn].disabled).toBe(true);
    expect(slots[ROLES_VIEW_IDS.suggestBtn].textContent).toBe('✨ Öneri eşleşiyor');
  });

  it('her alanın ÖLÇÜLEN imzasını satır satır basar', () => {
    const { doc, slots } = setup();
    const fields = Array.from({ length: 12 }, (_, i) => ({
      name: `#${i + 1}`,
      index: i + 1,
      signature: i === 1 || i === 2 ? 'konum' : i === 10 ? 'sabit' : 'tanımsız',
      label: i === 1 || i === 2 ? 'konum' : i === 10 ? 'sabit · hep aynı değer' : 'tanımsız',
      note: i === 1 ? 'hücre içi yayılım 1,27 cm · aralık 51…1319' : 'veri bu alanı adlandırmaya yetmiyor',
      samples: 160,
    }));
    renderRolesView(doc, {
      roles: {},
      inventoryNames: fields.map((f) => f.name),
      signatures: { measured: true, reason: '', rows: 160, cells: 40, fields },
    });
    const slot = slots[ROLES_VIEW_IDS.fields];
    expect(slot.hidden).toBe(false);
    expect(slot.children).toHaveLength(12);
    const first = slot.children[1]; // #2
    expect(first.getAttribute(SIGNATURE_ROW_ATTR)).toBe('konum');
    expect(first.children.map((c) => c.textContent)).toEqual([
      '#2',
      'konum',
      'hücre içi yayılım 1,27 cm · aralık 51…1319',
    ]);
    expect(first.children[2].getAttribute('title')).toContain('hücre içi yayılım');
    expect(slot.children[10].children[1].textContent).toBe('sabit · hep aynı değer');
  });

  it('ölçüm yoksa ALAN ADI yazmaz, sebebini yazar', () => {
    const { doc, slots } = setup();
    const fields = Array.from({ length: 12 }, (_, i) => ({
      name: `#${i + 1}`,
      index: i + 1,
      signature: null,
      label: 'ölçüm yok',
      note: 'imza için en az 60 satır gerekir (12 var)',
      samples: 12,
    }));
    renderFieldSignatures(doc, {
      measured: false,
      reason: 'imza için en az 60 satır gerekir (12 var)',
      rows: 12,
      cells: 0,
      fields,
    });
    const slot = slots[ROLES_VIEW_IDS.fields];
    expect(slot.hidden).toBe(false);
    expect(slot.children).toHaveLength(0);
    expect(slot.textContent).toContain('ölçüm yok');
    expect(slot.textContent).toContain('en az 60 satır');
    expect(slot.textContent).toContain('Alan imzaları:');
    expect(slot.textContent).not.toContain('konum');
    expect(slot.textContent).not.toContain('#1');
  });

  it('imza verisi yoksa yuva gizli kalır (boş iddia basılmaz)', () => {
    const { doc, slots } = setup();
    renderRolesView(doc, { roles: {}, inventoryNames: ['#1'] });
    expect(slots[ROLES_VIEW_IDS.fields].hidden).toBe(true);
    expect(slots[ROLES_VIEW_IDS.fields].textContent).toBe('');
  });

  it('eksik yuvalarda patlamaz', () => {
    const doc = { getElementById: () => null, createElement: () => new FakeElement() };
    expect(() => renderRolesView(doc, { roles: {} })).not.toThrow();
    expect(() => renderRolesView(null, {})).not.toThrow();
    expect(() => renderFieldSignatures(null, { measured: true, fields: [] })).not.toThrow();
  });
});
