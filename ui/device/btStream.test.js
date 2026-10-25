import { describe, it, expect } from "vitest";
import { createFrameProfiler } from "./frameProfile.js";
import {
  HEAT_PX_PER_M,
  LEGACY_STANDARD_COLUMNS,
  buildLegacyJsonFromMessages,
  collectLegacyRows,
  computeScanCoverage,
  createBtJsonAssembler,
  createLiveHeatAccumulator,
  extractCompleteJsonValues,
  heatPointsToTrail,
  isPointMessage,
  legacyRowToHeatPoint,
  legacyRowToMeterPoint,
  legacyRowsToHeatPoints,
  legacyRowsToMeterPoints,
  resolveLegacyFieldColumns,
} from "./btStream.js";
import { applyFieldRoles } from "./fieldRoles.js";

describe("computeScanCoverage", () => {
  const P = (xM, yM) => ({ x: xM * HEAT_PX_PER_M, y: yM * HEAT_PX_PER_M });

  it("matris tanımsızsa veya nokta yoksa null döner", () => {
    expect(computeScanCoverage([], { rows: 2, cols: 2, xMeters: 2, yMeters: 2 })).toBeNull();
    expect(computeScanCoverage([P(0.5, 0.5)], { rows: 0, cols: 2 })).toBeNull();
  });

  it("atlanan kenar kareleri listeler", () => {
    // 2×2 matris, 2×2 m alan; yalnızca sol-alt kare ölçülmüş.
    const cov = computeScanCoverage([P(0.4, 0.4), P(0.6, 0.6)], {
      rows: 2,
      cols: 2,
      xMeters: 2,
      yMeters: 2,
    });
    expect(cov.totalCells).toBe(4);
    expect(cov.visitedCount).toBe(1);
    expect(cov.unvisitedCount).toBe(3);
    expect(cov.boundsFromField).toBe(true);
    expect(cov.unvisited.map((c) => `${c.row},${c.col}`).sort()).toEqual(["0,1", "1,0", "1,1"]);
  });

  it("tam dolu matriste uyarı kalmaz", () => {
    const cov = computeScanCoverage([P(0.5, 0.5), P(1.5, 0.5), P(0.5, 1.5), P(1.5, 1.5)], {
      rows: 2,
      cols: 2,
      xMeters: 2,
      yMeters: 2,
    });
    expect(cov.visitedCount).toBe(4);
    expect(cov.unvisitedCount).toBe(0);
    expect(cov.coverage).toBe(1);
  });

  it("alan tanımı yoksa veri sınırlarına düşer ve dürüstçe bildirir", () => {
    const cov = computeScanCoverage([P(0, 0), P(1, 1)], { rows: 1, cols: 2 });
    expect(cov.boundsFromField).toBe(false);
    expect(cov.visitedCount).toBe(2);
    expect(cov.outOfFieldCount).toBe(0);
  });

  it("alan dışındaki noktaları raporlar, heatmap bounds'u genişletir", () => {
    const cov = computeScanCoverage([P(3, 3), P(0.5, 0.5)], {
      rows: 2,
      cols: 2,
      xMeters: 2,
      yMeters: 2,
    });
    expect(cov.outOfFieldCount).toBe(1);
    expect(cov.fieldPx.xMax).toBe(3 * HEAT_PX_PER_M);
  });

  it("heatmap bounds tüm alanı kapsar — atlanan kenar kare görünür kalır", () => {
    const cov = computeScanCoverage([P(1, 1)], { rows: 2, cols: 2, xMeters: 2, yMeters: 2 });
    expect(cov.fieldPx.xMin).toBe(0);
    expect(cov.fieldPx.xMax).toBe(2 * HEAT_PX_PER_M);
    expect(cov.fieldPx.yMin).toBe(0);
    expect(cov.fieldPx.yMax).toBe(2 * HEAT_PX_PER_M);
  });
});

describe("heatPointsToTrail", () => {
  const P = (xM, yM) => ({ x: xM * HEAT_PX_PER_M, y: yM * HEAT_PX_PER_M });

  it("aynı noktaya tekrar basılan ardışık örnekleri atar", () => {
    const trail = heatPointsToTrail([P(1, 1), P(1, 1), P(2, 2), P(2, 2), P(3, 3)]);
    expect(trail).toEqual([P(1, 1), P(2, 2), P(3, 3)]);
  });

  it("minStepPx yakın örnekleri son tutulan noktaya göre sıkıştırır", () => {
    const trail = heatPointsToTrail([P(0, 0), P(0.001, 0), P(1, 0)], HEAT_PX_PER_M * 0.01);
    expect(trail).toEqual([P(0, 0), P(1, 0)]);
  });

  it("geçersiz noktaları atar", () => {
    expect(heatPointsToTrail([null, { x: NaN, y: 1 }, P(1, 1)])).toEqual([P(1, 1)]);
  });
});

describe("extractCompleteJsonValues", () => {
  it("tamamlanmış tek JSON değerini çıkarır", () => {
    const r = extractCompleteJsonValues('{"x":1}\n');
    expect(r.values).toEqual([{ x: 1 }]);
    expect(r.rest).toBe("");
    expect(r.dropped).toBe(0);
  });

  it("yarım kalan değeri tamponda bekletir", () => {
    const r = extractCompleteJsonValues('{"x":');
    expect(r.values).toEqual([]);
    expect(r.rest).toBe('{"x":');
    expect(r.dropped).toBe(0);
  });

  it("JSON dışı artıkları atar, sonraki değerleri yine bulur", () => {
    const r = extractCompleteJsonValues("OK\r\n[1,2,3]\nlog satiri\n{\"a\":9}");
    expect(r.values).toEqual([[1, 2, 3], { a: 9 }]);
    expect(r.rest).toBe("");
    expect(r.dropped).toBeGreaterThanOrEqual(2);
  });

  it("dizgi içindeki süslü parantezleri ayrıştırmayı bozmaz", () => {
    const r = extractCompleteJsonValues('{"s":"a}b {c","t":2}');
    expect(r.values).toEqual([{ s: "a}b {c", t: 2 }]);
    expect(r.rest).toBe("");
  });

  it("çok satırlı pretty-print belgeyi tek değer olarak çıkarır", () => {
    const doc = { metadata: { device_code: "X" }, scan: { columns: ["a"], data: [[1]] } };
    const r = extractCompleteJsonValues(JSON.stringify(doc, null, 2) + "\n");
    expect(r.values).toEqual([doc]);
    expect(r.dropped).toBe(0);
  });
});

describe("createBtJsonAssembler", () => {
  it("base64 parçalarını birleştirip JSON mesajlarına böler", () => {
    const full =
      JSON.stringify({ time: 1, x: 2, y: 3, z: 4 }) +
      "\n" +
      JSON.stringify({ time: 5, x: 6, y: 7, z: 8 }) +
      "\n";
    const cut = Math.floor(full.length / 2);
    const a = createBtJsonAssembler();
    a.pushBase64(btoa(full.slice(0, cut)));
    a.pushBase64(btoa(full.slice(cut)));
    expect(a.stats().messageCount).toBe(2);
    expect(a.stats().pointCount).toBe(2);
    expect(a.stats().byteCount).toBe(full.length);
    expect(a.values()).toEqual([
      { time: 1, x: 2, y: 3, z: 4 },
      { time: 5, x: 6, y: 7, z: 8 },
    ]);
  });

  it("flush tamamlanmamış JSON'u reddeder", () => {
    const a = createBtJsonAssembler();
    a.pushText('{"yarim":');
    a.flush();
    expect(a.stats().messageCount).toBe(0);
    expect(a.stats().droppedCount).toBe(1);
    expect(a.stats().bufferedChars).toBe(0);
  });

  it("reset akışı sıfırlar", () => {
    const a = createBtJsonAssembler();
    a.pushText('{"a":1}');
    a.reset();
    expect(a.stats().messageCount).toBe(0);
    expect(a.values()).toEqual([]);
  });
});

describe("metin (CSV) satır çerçeveleri — JSON olmayan cihaz akışı", () => {
  // Ölçülen gerçek çıktı: başlıksız 12 alanlı satırlar (BLE, 115200).
  const SAMPLE =
    [
      "4,943,452,10,6,5,-40,-245,34,102,0,187",
      "7,943,453,0,5,5,-40,-247,35,130,0,187",
      "5,943,450,-2,11,3,-40,-247,35,155,0,187",
    ].join("\n") + "\n";

  it("sayısal satırları ölçüm mesajına çevirir (JSON birleştirici artık yutmuyor)", () => {
    const a = createBtJsonAssembler();
    a.pushText(SAMPLE);
    expect(a.stats().messageCount).toBe(3);
    expect(a.stats().pointCount).toBe(3);
    expect(a.stats().droppedCount).toBe(0);
    expect(a.values()[0]).toEqual([4, 943, 452, 10, 6, 5, -40, -245, 34, 102, 0, 187]);
  });

  it("base64 parçası satır ortasında bölünse de çerçeve tamamlanınca çıkar", () => {
    const a = createBtJsonAssembler();
    const cut = SAMPLE.indexOf("\n") + 8; // ilk satırın ortası
    a.pushBase64(btoa(SAMPLE.slice(0, cut)));
    expect(a.stats().pointCount).toBe(1);
    a.pushBase64(btoa(SAMPLE.slice(cut)));
    expect(a.stats().pointCount).toBe(3);
    expect(a.stats().bufferedChars).toBe(0);
  });

  it("satır sonu gelmeyen son çerçeveyi flush okur (atılmaz)", () => {
    const a = createBtJsonAssembler();
    a.pushText("1,2,3,4,5,6");
    expect(a.stats().pointCount).toBe(0); // yarım satır tamponda bekler
    a.flush();
    expect(a.stats().pointCount).toBe(1);
    expect(a.stats().droppedCount).toBe(0);
  });

  it("okunamayan satır SAYILIR; tek sayı satırı ölçüm noktası olmaz", () => {
    const a = createBtJsonAssembler();
    a.pushText("cihaz hazır\n1,2,3\n7\n1,2,3,4,5,6\n");
    expect(a.stats().droppedCount).toBe(2); // cümle + tek sayı
    expect(a.stats().pointCount).toBe(2); // iki sayısal çok alanlı satır
  });

  it("başlık satırı sütun adı olarak taşınır (başlıklı CSV cihazı)", () => {
    const a = createBtJsonAssembler();
    a.pushText("bx,by,bz,x_coords,y_coords\n1,2,3,0.5,0.6\n4,5,6,0.7,0.8\n");
    const built = buildLegacyJsonFromMessages(a.values());
    expect(built.ok).toBe(true);
    expect(built.columns).toEqual(["bx", "by", "bz", "x_coords", "y_coords"]);
    expect(built.pointCount).toBe(2);
  });

  it("başlıksız satırların adı envanterle AYNI (#1…#12) — eşleme satırlara uyar", () => {
    const a = createBtJsonAssembler();
    a.pushText(SAMPLE);
    const { columns, rows } = collectLegacyRows(a.values());
    const prof = createFrameProfiler();
    prof.pushText(SAMPLE);
    // TEK ad kaynağı: envanterde görünen ad, ölçüm satırının sütun adıdır.
    expect(columns).toEqual(prof.snapshot().fields.map((f) => f.name));
    // Operatörün envanterdeki adlarla yaptığı eşleme artık uygulanır:
    const applied = applyFieldRoles(columns, { x_pos: "#2", y_pos: "#3", bx: "#4", by: "#5", bz: "#6" });
    expect(applied.ok).toBe(true);
    const heat = legacyRowsToHeatPoints(applied.columns, rows);
    expect(heat).toHaveLength(3);
    expect(heat[0].x).toBeCloseTo(943 * HEAT_PX_PER_M);
    expect(heat[0].y).toBeCloseTo(452 * HEAT_PX_PER_M);
  });
});

describe("isPointMessage", () => {
  it("sayı dizilerini ve düz kayıtları satır sayar", () => {
    expect(isPointMessage([0, 1, 2, 369])).toBe(true);
    expect(isPointMessage({ time: 0, x: 1 })).toBe(true);
  });

  it("belge ve sütun başlığı mesajlarını satır saymaz", () => {
    expect(isPointMessage({ metadata: {}, scan: {} })).toBe(false);
    expect(isPointMessage(["time", "x"])).toBe(false);
  });
});

describe("buildLegacyJsonFromMessages", () => {
  it("nesne kayıtlarını sütun türeterek Legacy belgesine derler", () => {
    const r = buildLegacyJsonFromMessages(
      [
        { time: 0, x: 1, y: 2, z: 369 },
        { time: 1, x: 3, y: 4, z: 371 },
      ],
      { xMeters: 6, yMeters: 8 }
    );
    expect(r.ok).toBe(true);
    expect(r.pointCount).toBe(2);
    const out = JSON.parse(r.content);
    expect(out.scan.columns).toEqual(["time", "x", "y", "z"]);
    expect(out.scan.data).toEqual([
      [0, 1, 2, 369],
      [1, 3, 4, 371],
    ]);
    expect(out.metadata.x_meters).toBe(6);
    expect(out.metadata.y_meters).toBe(8);
  });

  it("tek tam belgeyi koruyarak geçirir (segment_ranges dahil)", () => {
    const doc = {
      metadata: { device_code: "Legacy3DMag", x_meters: 4, y_meters: 5 },
      scan: {
        columns: ["time", "x", "y", "z", "x_coords", "y_coords"],
        data: [
          [0, 0, 0, 369, 0, 0],
          [1, 0, 1, 371, 0, 1],
        ],
      },
      segment_ranges: [{ start: 0, end: 1 }],
    };
    const r = buildLegacyJsonFromMessages([doc]);
    expect(r.ok).toBe(true);
    const out = JSON.parse(r.content);
    expect(out.segment_ranges).toEqual(doc.segment_ranges);
    expect(out.scan.data.length).toBe(2);
    expect(out.metadata.x_meters).toBe(4);
    expect(r.pointCount).toBe(2);
  });

  it("6 sütunlu dizilere standart Legacy sütun adlarını verir", () => {
    const r = buildLegacyJsonFromMessages([
      [0, 0, 0, 369, 0, 0],
      [1, 0, 1, 371, 0, 1],
    ]);
    expect(r.ok).toBe(true);
    const out = JSON.parse(r.content);
    expect(out.scan.columns).toEqual(LEGACY_STANDARD_COLUMNS);
    expect(out.scan.data.length).toBe(2);
  });

  it("sütun başlığı mesajını sonraki dizilere uygular", () => {
    const r = buildLegacyJsonFromMessages([["time", "x", "y", "z"], [0, 1, 2, 369]]);
    expect(r.ok).toBe(true);
    const out = JSON.parse(r.content);
    expect(out.scan.columns).toEqual(["time", "x", "y", "z"]);
    expect(out.scan.data).toEqual([[0, 1, 2, 369]]);
  });

  it("veri yoksa dürüstçe hata döner (uydurma satır üretmez)", () => {
    expect(buildLegacyJsonFromMessages([]).ok).toBe(false);
    const metaOnly = buildLegacyJsonFromMessages([{ metadata: { device_code: "X" } }]);
    expect(metaOnly.ok).toBe(false);
    expect(metaOnly.pointCount).toBe(0);
  });

  it("ek satır gelen akışta segment_ranges bilinçli olarak düşer", () => {
    const doc = {
      metadata: { device_code: "Legacy3DMag" },
      scan: { columns: ["a"], data: [[1]] },
      segment_ranges: [{ start: 0, end: 0 }],
    };
    const r = buildLegacyJsonFromMessages([doc, { a: 2 }]);
    expect(r.ok).toBe(true);
    const out = JSON.parse(r.content);
    expect(out.segment_ranges).toBeUndefined();
    expect(out.scan.data.length).toBe(2);
  });
});

describe("resolveLegacyFieldColumns", () => {
  it("standart Legacy sütunlarını çözer (x/y/z manyetik, *_coords konum)", () => {
    expect(resolveLegacyFieldColumns(LEGACY_STANDARD_COLUMNS)).toEqual({
      bx: 1,
      by: 2,
      bz: 3,
      xm: 4,
      ym: 5,
    });
  });

  it("Bx/By/Bz + konum takma adlarını tanır (Rust parse_outer_and_table ile aynı)", () => {
    expect(resolveLegacyFieldColumns(["time", "bx", "by", "bz", "x_coords", "y_coords"])).toEqual({
      bx: 1,
      by: 2,
      bz: 3,
      xm: 4,
      ym: 5,
    });
    expect(resolveLegacyFieldColumns(["mag_x", "mag_y", "mag_z", "pos_x", "pos_y"])).toEqual({
      bx: 0,
      by: 1,
      bz: 2,
      xm: 3,
      ym: 4,
    });
  });

  it("B bileşenleri varsa konum x/y'ye düşer (bx/by/bz + x/y metre)", () => {
    expect(resolveLegacyFieldColumns(["bx", "by", "bz", "x", "y"])).toEqual({
      bx: 0,
      by: 1,
      bz: 2,
      xm: 3,
      ym: 4,
    });
  });

  it("konum veya manyetik sütun eksikse sessiz tahmin üretmez (null)", () => {
    expect(resolveLegacyFieldColumns(["x", "y", "z"])).toBeNull(); // konum yok
    expect(resolveLegacyFieldColumns(["x_coords", "y_coords"])).toBeNull(); // manyetik yok
    expect(resolveLegacyFieldColumns(["#1", "#2"])).toBeNull(); // bilinmeyen adlar
  });
});

describe("legacyRowToHeatPoint / legacyRowsToHeatPoints", () => {
  it("satırı metre→piksel ölçeğinde noktaya çevirir, ısı = |B| (analizle aynı)", () => {
    const cols = resolveLegacyFieldColumns(LEGACY_STANDARD_COLUMNS);
    const p = legacyRowToHeatPoint([0, 3, 4, 0, 1.5, 2.5], cols);
    expect(p.x).toBeCloseTo(1.5 * HEAT_PX_PER_M);
    expect(p.y).toBeCloseTo(2.5 * HEAT_PX_PER_M);
    expect(p.z).toBeCloseTo(2.5 * HEAT_PX_PER_M);
    expect(p.magnetic).toBeCloseTo(Math.hypot(3, 4, 0));
  });

  it("sayısal olmayan hücreli satırları atlar (uydurma nokta üretmez)", () => {
    const cols = resolveLegacyFieldColumns(LEGACY_STANDARD_COLUMNS);
    expect(legacyRowToHeatPoint([0, "bozuk", 4, 0, 1, 2], cols)).toBeNull();
    expect(legacyRowToHeatPoint([0, 1, 2, 3], cols)).toBeNull(); // kısa satır → NaN
    expect(legacyRowsToHeatPoints(LEGACY_STANDARD_COLUMNS, [[0, 1, 2, 3, 4, 5]])).toHaveLength(1);
  });
});

describe("legacyRowToMeterPoint / legacyRowsToMeterPoints (HİBRİT veri köprüsü)", () => {
  it("konumu PİKSEL çarpanı olmadan metre verir; manyetik |B|", () => {
    const cols = resolveLegacyFieldColumns(LEGACY_STANDARD_COLUMNS);
    const p = legacyRowToMeterPoint([0, 3, 4, 0, 1.5, 2.5], cols);
    // Isı noktası piksel ölçeğinde; HİBRİT noktası METRE — aynı satır, tek dönüşüm.
    expect(p.x).toBeCloseTo(1.5);
    expect(p.y).toBeCloseTo(2.5);
    expect(p.magnetic).toBeCloseTo(5);
    const heat = legacyRowToHeatPoint([0, 3, 4, 0, 1.5, 2.5], cols);
    expect(heat.x).toBeCloseTo(p.x * HEAT_PX_PER_M);
    expect(heat.magnetic).toBeCloseTo(p.magnetic);
  });

  it("konum kolonları yoksa boş dizi — ızgara uydurulmaz", () => {
    expect(legacyRowsToMeterPoints(["x", "y", "z"], [[1, 2, 3]])).toEqual([]);
    expect(legacyRowsToMeterPoints(LEGACY_STANDARD_COLUMNS, [[0, 1, 2, 3]])).toEqual([]);
    expect(legacyRowsToMeterPoints(null, [])).toEqual([]);
  });

  it("geçerli satırları sırayla çevirir", () => {
    const points = legacyRowsToMeterPoints(LEGACY_STANDARD_COLUMNS, [
      [0, 3, 4, 0, 0, 0],
      [0, 0, 0, 5, 2, 3],
      [0, "bozuk", 0, 0, 1, 1],
    ]);
    expect(points).toEqual([
      { x: 0, y: 0, magnetic: 5 },
      { x: 2, y: 3, magnetic: 5 },
    ]);
  });
});

describe("createLiveHeatAccumulator", () => {
  it("mesajlar geldikçe nokta üretir, değişmeyen akışta önbelleği kullanır", () => {
    const acc = createLiveHeatAccumulator();
    expect(acc.update([])).toEqual([]);
    const a = acc.update([[0, 3, 4, 0, 1, 2]]);
    expect(a).toHaveLength(1);
    expect(a[0].magnetic).toBeCloseTo(5);
    expect(acc.update([[0, 3, 4, 0, 1, 2]])).toBe(a); // aynı referans → önbellek
    const b = acc.update([[0, 3, 4, 0, 1, 2], [1, 0, 0, 3, 2, 3]]);
    expect(b).toHaveLength(2);
  });

  it("geç gelen sütun başlığı geriye dönük uygulanır", () => {
    const acc = createLiveHeatAccumulator();
    // 5 sütunlu dizi — başlıksız: `#1…` → çözümlenemez, nokta üretilmez
    expect(acc.update([[1, 2, 3, 4, 5]])).toEqual([]);
    // Başlık mesajı gelince aynı satır geriye dönük eşlenir
    const pts = acc.update([[1, 2, 3, 4, 5], ["x", "y", "z", "x_coords", "y_coords"]]);
    expect(pts).toHaveLength(1);
    expect(pts[0].magnetic).toBeCloseTo(Math.hypot(1, 2, 3));
    expect(pts[0].x).toBeCloseTo(4 * HEAT_PX_PER_M);
  });

  it("reset birikimi sıfırlar", () => {
    const acc = createLiveHeatAccumulator();
    acc.update([[0, 3, 4, 0, 1, 2]]);
    acc.reset();
    expect(acc.update([])).toEqual([]);
  });
});

describe("alan eşlemesi (operatör rolleri)", () => {
  const ROLES = { x_pos: "px", y_pos: "py", bx: "x", by: "y", bz: "z" };
  const rows = [
    { px: 0, py: 0, x: 1, y: 2, z: 3 },
    { px: 1, py: 0, x: 4, y: 5, z: 6 },
  ];

  it("belge sütunlarını kanonik adlara çevirir (Rust bu adları tanır)", () => {
    const built = buildLegacyJsonFromMessages(rows, { fieldRoles: ROLES });
    expect(built.ok).toBe(true);
    const doc = JSON.parse(built.content);
    expect(doc.scan.columns).toEqual(["x_coords", "y_coords", "bx", "by", "bz"]);
    expect(built.fieldRoles.ok).toBe(true);
    expect(built.fieldRoles.missing).toEqual([]);
    // Satır sırası değişmez — yalnız adlar çevrilir.
    expect(doc.scan.data[1]).toEqual([1, 0, 4, 5, 6]);
  });

  it("eksik eşleme YARIM uygulanmaz; varsayılan sütunlar korunur", () => {
    const built = buildLegacyJsonFromMessages(rows, { fieldRoles: { bx: "x", by: "y" } });
    expect(built.ok).toBe(true);
    expect(built.columns).toEqual(["px", "py", "x", "y", "z"]);
    expect(built.fieldRoles.ok).toBe(false);
    expect(built.fieldRoles.missing.map((m) => m.role)).toContain("bz");
  });

  it("eşleme olmadan çözülemeyen akış, eşlemeyle canlı haritaya girer", () => {
    expect(createLiveHeatAccumulator().update(rows)).toEqual([]);
    const acc = createLiveHeatAccumulator({ fieldRoles: ROLES });
    const pts = acc.update(rows);
    expect(pts).toHaveLength(2);
    expect(pts[0].magnetic).toBeCloseTo(Math.hypot(1, 2, 3));
    expect(pts[0].x).toBeCloseTo(0);
    expect(pts[1].x).toBeCloseTo(1 * HEAT_PX_PER_M);
  });
});

describe("koordinat birimi (ölçek + dönüşüm raporu)", () => {
  const ROWS = [
    { time: 0, bx: 1, by: 2, bz: 3, x_coords: 100, y_coords: 250 },
    { time: 1, bx: 4, by: 5, bz: 6, x_coords: 200, y_coords: 300 },
  ];

  it("belgeye metre uzayında yazılır ve birim metadata'da taşınır", () => {
    const built = buildLegacyJsonFromMessages(ROWS, { unit: "cm" });
    const doc = JSON.parse(built.content);
    const cols = doc.scan.columns;
    const ix = cols.indexOf("x_coords");
    const iy = cols.indexOf("y_coords");
    expect(doc.scan.data[0][ix]).toBeCloseTo(1, 12);
    expect(doc.scan.data[0][iy]).toBeCloseTo(2.5, 12);
    expect(doc.scan.data[1][ix]).toBeCloseTo(2, 12);
    // Belgede YAZILI değerler metredir; cihazın birimi ayrıca taşınır.
    expect(doc.metadata.coordinate_unit).toBe("m");
    expect(doc.metadata.coordinate_input_unit).toBe("cm");
    expect(doc.metadata.coordinate_scale).toBeCloseTo(0.01, 12);
    expect(built.conversion).toMatchObject({ unit: "cm", rowsIn: 2, rowsOut: 2, dropped: 0 });
  });

  it("alan ölçüsü verilmezse metadata'ya YAZILMAZ (uydurma 4 × 5 yok) ve rapor null alanla döner", () => {
    const built = buildLegacyJsonFromMessages(ROWS, { unit: "m" });
    const doc = JSON.parse(built.content);
    expect(doc.metadata.x_meters).toBeUndefined();
    expect(doc.metadata.y_meters).toBeUndefined();
    expect(built.conversion.field).toEqual({ widthM: null, lengthM: null });
  });

  it("alan ölçüsü verilirse metadata'ya ve rapora aynı sayı gider", () => {
    const built = buildLegacyJsonFromMessages(ROWS, { unit: "m", xMeters: 4, yMeters: 5 });
    const doc = JSON.parse(built.content);
    expect(doc.metadata.x_meters).toBe(4);
    expect(doc.metadata.y_meters).toBe(5);
    expect(built.conversion.field).toEqual({ widthM: 4, lengthM: 5 });
  });

  it("kullanılamayan satır belgede kalır ama pointCount düşer (sıra kaymaz)", () => {
    const rows = [
      ROWS[0],
      { time: 1, bx: 4, by: 5, bz: 6, x_coords: null, y_coords: 300 },
      ROWS[1],
    ];
    const built = buildLegacyJsonFromMessages(rows, { unit: "m" });
    const doc = JSON.parse(built.content);
    expect(doc.scan.data).toHaveLength(3);
    expect(built.pointCount).toBe(2);
    expect(built.conversion.reasons).toEqual([
      { code: "position", text: "konum okunamadı", count: 1, firstRow: 1 },
    ]);
  });

  it("ısı haritası ve HİBRİT metre köprüsü de aynı birimi okur", () => {
    const cmRows = [[0, 3, 4, 369, 100, 250]];
    const mRows = [[0, 3, 4, 369, 1, 2.5]];
    const heatCm = legacyRowsToHeatPoints(
      LEGACY_STANDARD_COLUMNS,
      cmRows,
      { unit: "cm" },
    );
    const heatM = legacyRowsToHeatPoints(LEGACY_STANDARD_COLUMNS, mRows, { unit: "m" });
    expect(heatCm[0].x).toBeCloseTo(heatM[0].x, 6);
    expect(heatCm[0].y).toBeCloseTo(heatM[0].y, 6);

    const meterCm = legacyRowsToMeterPoints(LEGACY_STANDARD_COLUMNS, cmRows, { unit: "cm" });
    const meterM = legacyRowsToMeterPoints(LEGACY_STANDARD_COLUMNS, mRows, { unit: "m" });
    expect(meterCm[0].x).toBeCloseTo(meterM[0].x, 12);
    expect(meterCm[0].y).toBeCloseTo(meterM[0].y, 12);

    const acc = createLiveHeatAccumulator({ unit: "mm" });
    const mm = acc.update([[0, 3, 4, 369, 1000, 2500]]);
    // 6 sütunlu standart dizilim: [time, x, y, z, x_coords, y_coords] — mm konumu metreye iner.
    expect(mm[0].x).toBeCloseTo(1 * HEAT_PX_PER_M, 6);
    expect(mm[0].y).toBeCloseTo(2.5 * HEAT_PX_PER_M, 6);
  });

  it("doğrulanmamış birim metadata'da işaretlenir", () => {
    const built = buildLegacyJsonFromMessages(ROWS, { unit: "raw" });
    const doc = JSON.parse(built.content);
    // Değerler olduğu gibi kalır ve birim İDDİA EDİLMEZ.
    expect(doc.metadata.coordinate_unit).toBe("");
    expect(doc.metadata.coordinate_unit_verified).toBe(false);
  });

  it("kendi birimini söyleyen belge seçiciyle İKİNCİ kez ölçeklenmez", () => {
    // Daha önce metreye çevrilmiş belge (coordinate_unit m) panelde cm seçiliyken
    // olduğu gibi kalır — çift çarpım sahneyi 100× küçültürdü.
    const doc = {
      metadata: { coordinate_unit: "m", x_coords: 1 },
      scan: { columns: ["x_coords", "y_coords", "bx", "by", "bz"], data: [[1, 2, 3, 4, 5]] },
    };
    const built = buildLegacyJsonFromMessages([doc], { unit: "cm" });
    const out = JSON.parse(built.content);
    expect(out.scan.data[0][0]).toBe(1);
    expect(out.scan.data[0][1]).toBe(2);
    expect(built.conversion.unit).toBe("m");
    expect(out.metadata.coordinate_input_unit).toBeUndefined();
  });
});
