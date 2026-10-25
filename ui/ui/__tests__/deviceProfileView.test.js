import { describe, expect, it } from 'vitest';
import { createFrameProfiler } from '../../device/frameProfile.js';
import { PROFILE_VIEW_IDS, renderProfileView } from '../deviceProfileView.js';

class FakeElement {
  constructor() {
    this.textContent = '';
    this.title = '';
    this.hidden = false;
    this.children = [];
    this.innerHTML = '<YAZILMAMALI>';
  }
  appendChild(child) {
    this.children.push(child);
    return child;
  }
  replaceChildren() {
    this.children = [];
  }
}

function setup({ withFields = true } = {}) {
  const slots = {
    [PROFILE_VIEW_IDS.status]: new FakeElement(),
    [PROFILE_VIEW_IDS.shapes]: new FakeElement(),
    [PROFILE_VIEW_IDS.note]: new FakeElement(),
  };
  if (withFields) slots[PROFILE_VIEW_IDS.fields] = new FakeElement();
  const created = [];
  const doc = {
    getElementById: (id) => slots[id] || null,
    createElement: (tag) => {
      const el = new FakeElement();
      el.tag = tag;
      created.push(el);
      return el;
    },
  };
  return { doc, slots, created };
}

describe('gelen veri envanteri görünümü', () => {
  it('özet satırını ve alan tablosunu basar', () => {
    const { doc, slots } = setup();
    const p = createFrameProfiler();
    p.pushText('{"x":1.5,"y":2,"z":3,"data":4,"temp":21.5}\n');
    renderProfileView(doc, p.snapshot());

    expect(slots[PROFILE_VIEW_IDS.status].textContent).toContain('1 çerçeve');
    expect(slots[PROFILE_VIEW_IDS.status].textContent).toContain('x · y · z · data · temp');

    const body = slots[PROFILE_VIEW_IDS.fields];
    expect(body.children).toHaveLength(5);
    const firstRow = body.children[0];
    expect(firstRow.tag).toBe('tr');
    expect(firstRow.children.map((td) => td.textContent)).toEqual(['x', 'sayı', '1.5 … 1.5', '1.5']);
    expect(firstRow.children.every((td) => td.tag === 'td')).toBe(true);
  });

  it('cihaz metnini HTML olarak YORUMLAMAZ (textContent)', () => {
    const { doc, slots } = setup();
    const p = createFrameProfiler();
    p.pushText('{"<img src=x onerror=alert(1)>":"ok"}\n');
    renderProfileView(doc, p.snapshot());
    const body = slots[PROFILE_VIEW_IDS.fields];
    expect(body.children[0].children[0].textContent).toBe('<img src=x onerror=alert(1)>');
    expect(body.innerHTML).toBe('<YAZILMAMALI>');
  });

  it('biçim ve uyarı yoksa satırları gizler (boş satır basmaz)', () => {
    const { doc, slots } = setup();
    const p = createFrameProfiler();
    p.pushText('1,2,3,4\n');
    renderProfileView(doc, p.snapshot());
    expect(slots[PROFILE_VIEW_IDS.shapes].hidden).toBe(false);
    expect(slots[PROFILE_VIEW_IDS.shapes].textContent).toContain('satır 4 alan');
    expect(slots[PROFILE_VIEW_IDS.note].hidden).toBe(true);

    p.reset();
    renderProfileView(doc, p.snapshot());
    expect(slots[PROFILE_VIEW_IDS.shapes].hidden).toBe(true);
    expect(slots[PROFILE_VIEW_IDS.fields].children).toHaveLength(0);
  });

  it('çözülemeyen satır uyarısını basar', () => {
    const { doc, slots } = setup();
    const p = createFrameProfiler();
    p.pushText('cihaz hazır\n1,2\n');
    renderProfileView(doc, p.snapshot());
    expect(slots[PROFILE_VIEW_IDS.note].hidden).toBe(false);
    expect(slots[PROFILE_VIEW_IDS.note].textContent).toContain('bu tabloya giremedi');
  });

  it('eksik yuvalarda patlamaz, tablo yuvası yoksa alan çizmez', () => {
    const { doc, slots, created } = setup({ withFields: false });
    const p = createFrameProfiler();
    p.pushText('{"x":1}\n');
    expect(() => renderProfileView(doc, p.snapshot())).not.toThrow();
    expect(slots[PROFILE_VIEW_IDS.status].textContent).toContain('1 çerçeve');
    expect(created).toHaveLength(0);
    expect(() => renderProfileView(null, p.snapshot())).not.toThrow();
  });

  it('örnek değer son değerden farklıysa satır ipucunda yazılır', () => {
    const { doc, slots } = setup();
    const p = createFrameProfiler();
    p.pushText('durum,deger\nbekliyor,1\ntamam,2\n');
    renderProfileView(doc, p.snapshot());
    const row = slots[PROFILE_VIEW_IDS.fields].children[0];
    expect(row.children[0].textContent).toBe('durum');
    expect(row.title).toBe('örnek: bekliyor');
    expect(row.children[3].textContent).toBe('tamam');
  });
});
