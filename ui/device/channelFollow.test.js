/**
 * channelFollow.test.js — kanal kimliği izleme sözleşmesi.
 *
 * Kilitlenen davranış (0.4.484): sınıf YALNIZ kanıtı olan ayrımdır (`sabit` =
 * aralık 0, `değişken` = aralık > 0); "konum"/"sinyal" ETİKETİ YOKTUR (sınırda
 * salınıyorlardı). Sınıf etiketi histersiz değişmez, X/Y eşlemesi TAŞINMAZ ve
 * |B| yalnız eşlenen kanal ÖLÜ ise taşınır.
 */

import { describe, expect, it } from "vitest";
import {
  CHANNEL_CLASSES,
  CLASS_CONFIRM_WINDOWS,
  FOLLOW_CONFIRM_WINDOWS,
  FOLLOW_MIN_ROWS,
  channelFollowStep,
  followStatusText,
  measureChannelClasses,
  proposeRoleFollow,
  stabiliseClasses,
} from "./channelFollow.js";

/** Kanal üreticileri (uydurma değer yok: her satır açıkça kurulur). */
const constant = () => 42;
/** Her satırda değişen kanal (durma %0, 600 tekil değer). */
const signal = (i) => Math.sin(i / 7) * 100 + (i % 3);
/** Yavaş/kovaryant kanal: küçük aralık, çoğu adım aynı. */
const variable = (i) => 10 + (i % 7);

const names = ["k1", "k2", "k3"];
const rowsOf = (n, makers) => Array.from({ length: n }, (_, i) => makers.map((m) => m(i)));

describe("measureChannelClasses", () => {
  it("yalnız sabit/değişken sınıflarını yazar, sayıları gerekçeye koyar", () => {
    const rows = rowsOf(200, [constant, signal, variable]);
    const m = measureChannelClasses({ names, rows });
    expect(m.measured).toBe(true);
    expect(m.rows).toBe(200);
    expect(m.channels.map((c) => c.cls)).toEqual([
      CHANNEL_CLASSES.CONSTANT,
      CHANNEL_CLASSES.VARIABLE,
      CHANNEL_CLASSES.VARIABLE,
    ]);
    expect(m.channels[0].reason).toContain("aralık 0");
    expect(m.channels[1].reason).toContain("durma %0");
    expect(m.channels[1].reason).toContain("her satırda değişiyor");
    expect(m.channels[2].reason).not.toContain("her satırda değişiyor");
  });

  it("sınıf sözlüğünde \"konum\" ya da \"sinyal\" ETİKETİ yok (kanıtsız iddia yazılmaz)", () => {
    const values = Object.values(CHANNEL_CLASSES);
    expect(values).not.toContain("konum");
    expect(values).not.toContain("sinyal");
    expect(values).toEqual(["sabit", "değişken", "tanımsız"]);
  });

  it("hareketlilik ölçümü: durma %0 ve çok tekil değer → active", () => {
    const m = measureChannelClasses({ names: ["hizli", "yavas"], rows: rowsOf(200, [signal, variable]) });
    expect(m.channels[0].active).toBe(true);
    expect(m.channels[1].active).toBe(false);
  });

  it("aralığı 0 olan kanal sabittir; tek satırlık sapma aralığı 0 yapmaz", () => {
    const steady = rowsOf(150, [() => 7]);
    expect(measureChannelClasses({ names: ["k"], rows: steady }).channels[0].cls).toBe(CHANNEL_CLASSES.CONSTANT);
    const oneBlip = rowsOf(150, [(i) => (i === 40 ? 8 : 7)]);
    const m = measureChannelClasses({ names: ["k"], rows: oneBlip });
    expect(m.channels[0].cls).toBe(CHANNEL_CLASSES.VARIABLE);
    expect(m.channels[0].span).toBe(1);
  });

  it("yetersiz satırda sınıf YAZMAZ, sebebini söyler", () => {
    const m = measureChannelClasses({ names, rows: rowsOf(FOLLOW_MIN_ROWS - 1, [constant, signal, variable]) });
    expect(m.measured).toBe(false);
    expect(m.channels).toEqual([]);
    expect(m.reason).toContain(String(FOLLOW_MIN_ROWS));
  });

  it("kanal adı yoksa ölçüm yapmaz", () => {
    const m = measureChannelClasses({ names: [], rows: [] });
    expect(m.measured).toBe(false);
    expect(m.reason).toContain("kanal adı yok");
  });
});

describe("stabiliseClasses (sınıf histerezisi)", () => {
  const measure = (rows) => measureChannelClasses({ names: ["k1"], rows });

  it("ilk ölçümde sınıfı doğrudan yazar (bekleyecek geçmiş yok)", () => {
    const stable = stabiliseClasses({ previous: {}, measurement: measure(rowsOf(200, [constant])) });
    expect(stable.next.k1.cls).toBe(CHANNEL_CLASSES.CONSTANT);
    expect(stable.pending).toEqual([]);
  });

  it("sınıf değişimi ONAYSIZ gösterilmez, sayaç birikir", () => {
    const first = stabiliseClasses({ previous: {}, measurement: measure(rowsOf(200, [constant])) });
    let previous = first.next;
    for (let i = 1; i < CLASS_CONFIRM_WINDOWS; i += 1) {
      const step = stabiliseClasses({ previous, measurement: measure(rowsOf(200, [signal])) });
      previous = step.next;
      // Gösterilen sınıf SABİT kalır; ham sınıf ayrı alanda durur.
      expect(step.measurement.channels[0].cls).toBe(CHANNEL_CLASSES.CONSTANT);
      expect(step.measurement.channels[0].rawCls).toBe(CHANNEL_CLASSES.VARIABLE);
      expect(step.pending[0]).toMatchObject({ name: "k1", cls: CHANNEL_CLASSES.VARIABLE, count: i });
      expect(step.changes).toEqual([]);
    }
    const last = stabiliseClasses({ previous, measurement: measure(rowsOf(200, [signal])) });
    expect(last.changes).toEqual([
      { name: "k1", from: CHANNEL_CLASSES.CONSTANT, to: CHANNEL_CLASSES.VARIABLE, count: CLASS_CONFIRM_WINDOWS },
    ]);
    expect(last.measurement.channels[0].cls).toBe(CHANNEL_CLASSES.VARIABLE);
    expect(last.pending).toEqual([]);
  });

  it("araya başka sınıf girerse sayaç sıfırlanır (oynak ölçüm sınıf taşımaz)", () => {
    const first = stabiliseClasses({ previous: {}, measurement: measure(rowsOf(200, [constant])) });
    const one = stabiliseClasses({ previous: first.next, measurement: measure(rowsOf(200, [signal])) });
    expect(one.next.k1).toMatchObject({ cls: CHANNEL_CLASSES.CONSTANT, candidate: CHANNEL_CLASSES.VARIABLE, count: 1 });
    const settled = stabiliseClasses({ previous: one.next, measurement: measure(rowsOf(200, [constant])) });
    expect(settled.next.k1).toMatchObject({ cls: CHANNEL_CLASSES.CONSTANT, candidate: null, count: 0 });
    const back = stabiliseClasses({ previous: settled.next, measurement: measure(rowsOf(200, [signal])) });
    expect(back.next.k1.count).toBe(1);
    expect(back.changes).toEqual([]);
  });

  it("ölçüm yoksa önceki sınıfları korur", () => {
    const previous = { k1: { cls: CHANNEL_CLASSES.CONSTANT, candidate: null, count: 0 } };
    const stable = stabiliseClasses({ previous, measurement: { measured: false, reason: "az satır" } });
    expect(stable.next).toEqual(previous);
    expect(stable.changes).toEqual([]);
  });
});

describe("proposeRoleFollow", () => {
  const measured = (rows, namesArg = names) => measureChannelClasses({ names: namesArg, rows });

  it("eşlenmemiş role kanal ATAMAZ", () => {
    const result = proposeRoleFollow(measured(rowsOf(200, [constant, signal, variable])), { roles: {} });
    expect(result.roles).toEqual({});
    expect(result.changes).toEqual([]);
    expect(result.uncertain).toEqual([]);
  });

  it("X/Y eşlemesini TAŞIMAZ, gerekçesi ölçüme dayanır", () => {
    const result = proposeRoleFollow(measured(rowsOf(200, [signal, signal, variable])), {
      roles: { x_pos: "k1", y_pos: "k2" },
    });
    expect(result.changes).toEqual([]);
    expect(result.roles.x_pos).toBe("k1");
    expect(result.uncertain[0].reason).toContain("X/Y sırası ölçümle ayrılmaz");
  });

  it("|B| eşlenen kanal ÖLÜ ise hareketli kanala taşınır", () => {
    const strong = (i) => Math.sin(i / 3) * 1000 + (i % 5);
    const rows = rowsOf(200, [constant, strong, constant]);
    const result = proposeRoleFollow(measured(rows), { roles: { b_mag: "k3" } });
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0].role).toBe("b_mag");
    expect(result.changes[0].to).toBe("k2");
    expect(result.changes[0].reason).toContain("ölü");
  });

  it("eşlenen kanal ÖLÜ DEĞİLSE |B| taşınmaz", () => {
    const strong = (i) => Math.sin(i / 3) * 1000 + (i % 5);
    const rows = rowsOf(200, [constant, strong, variable]);
    const result = proposeRoleFollow(measured(rows), { roles: { b_mag: "k3" } });
    expect(result.changes).toEqual([]);
    expect(result.uncertain[0].reason).toContain("ölü değil");
  });

  it("eşlenen kanal ölü ama hareketli kanal yoksa karar vermez", () => {
    const rows = rowsOf(200, [constant, variable, constant]);
    const result = proposeRoleFollow(measured(rows), { roles: { b_mag: "k3" } });
    expect(result.changes).toEqual([]);
    expect(result.uncertain[0].reason).toContain("hareketli kanal yok");
  });

  it("iki hareketli kanal ayrışmıyorsa seçim yapmaz", () => {
    const strong = (i) => Math.sin(i / 3) * 1000 + (i % 5);
    const similar = (i) => Math.sin(i / 4) * 1000 + (i % 5);
    const rows = rowsOf(200, [strong, similar, constant]);
    const result = proposeRoleFollow(measured(rows), { roles: { b_mag: "k3" } });
    expect(result.changes).toEqual([]);
    expect(result.uncertain[0].reason).toContain("birden fazla hareketli kanal");
  });
});

describe("channelFollowStep (histerezis)", () => {
  const strong = (i) => Math.sin(i / 3) * 1000 + (i % 5);
  const measurement = measureChannelClasses({ names, rows: rowsOf(200, [constant, strong, constant]) });
  const roles = { b_mag: "k3" };

  it("onay penceresi dolmadan eşlemeyi değiştirmez", () => {
    let pending = {};
    for (let i = 1; i < FOLLOW_CONFIRM_WINDOWS; i += 1) {
      const step = channelFollowStep({ pending, measurement, roles });
      pending = step.pending;
      expect(step.changed).toBe(false);
      expect(step.roles.b_mag).toBe("k3");
      expect(step.held[0].count).toBe(i);
    }
    const last = channelFollowStep({ pending, measurement, roles });
    expect(last.changed).toBe(true);
    expect(last.confirmed[0].role).toBe("b_mag");
    expect(last.roles.b_mag).toBe("k2");
    expect(last.pending).toEqual({});
  });

  it("öneri kaybolursa bekleyen sayaç sıfırlanır", () => {
    const first = channelFollowStep({ pending: {}, measurement, roles });
    expect(first.pending.b_mag.count).toBe(1);
    // Yeni pencerede hiç hareketli kanal yok → öneri kayboldu, sayaç sıfırlanır.
    const settled = measureChannelClasses({ names, rows: rowsOf(200, [constant, variable, constant]) });
    const second = channelFollowStep({ pending: first.pending, measurement: settled, roles });
    expect(second.pending).toEqual({});
    expect(second.changed).toBe(false);
  });

  it("ölçüm yoksa bekleyenleri temizler, rol yazmaz", () => {
    const step = channelFollowStep({
      pending: { b_mag: { to: "k2", count: 2 } },
      measurement: { measured: false, reason: "az satır" },
      roles,
    });
    expect(step.pending).toEqual({});
    expect(step.changed).toBe(false);
    expect(step.roles).toEqual(roles);
  });
});

describe("followStatusText", () => {
  it("ölçüm yokken sebebi yazar", () => {
    expect(followStatusText({ measurement: { measured: false, reason: "az satır" } })).toContain("az satır");
  });

  it("sabit kanalı ve değişken sayısını yazar, hareketli ölçümü ayırır", () => {
    const measurement = measureChannelClasses({
      names: ["a", "b", "c"],
      rows: rowsOf(200, [constant, signal, variable]),
    });
    const text = followStatusText({ measurement });
    expect(text).toContain("sabit: a");
    expect(text).toContain("değişken: 2 kanal");
    expect(text).toMatch(/her satırda değişen: b \(durma %\d+\)/);
    // Sınıf ETİKETİ olarak "konum" yazılmamalı (kapanış cümlesindeki uyarı hariç).
    expect(text).not.toContain("konum:");
  });

  it("eşlenen rolün KANALINI ve ölçülen aralığını yazar", () => {
    const measurement = measureChannelClasses({ names: ["a", "b"], rows: rowsOf(200, [variable, signal]) });
    const text = followStatusText({ measurement, roles: { b_mag: "a" } });
    expect(text).toContain("eşlenen: b_mag a aralık 6");
  });

  it("sınıf değişimi beklerken sayaç gösterir", () => {
    const measurement = measureChannelClasses({ names: ["a"], rows: rowsOf(200, [signal]) });
    const text = followStatusText({
      measurement,
      stabilised: { pending: [{ name: "a", cls: CHANNEL_CLASSES.CONSTANT, count: 1, need: 3 }] },
    });
    expect(text).toContain("sınıf değişiyor: a sabit (1/3)");
  });

  it("otomatik yazma kapalıyken onayı \"uygulanmadı\" diye ayırır", () => {
    const text = followStatusText({
      measurement: { measured: true, rows: 600, channels: [{ name: "k2", cls: CHANNEL_CLASSES.VARIABLE }] },
      step: { confirmed: [{ role: "b_mag", from: "k3", to: "k2" }], held: [], proposal: { uncertain: [] } },
      auto: false,
    });
    expect(text).toContain("eşleme hazır");
    expect(text).toContain("uygulanmadı");
    expect(text).toContain("değişken: 1 kanal");
  });
});
