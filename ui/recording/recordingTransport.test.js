import { describe, it, expect } from "vitest";
import {
  TRANSPORT_NOTE,
  TRANSPORT_SPEED_CHOICES,
  TRANSPORT_STEP_S,
  clampTransportM,
  formatTransportClock,
  normaliseTransportSpeed,
  transportClockText,
  transportDurationS,
  transportFraction,
  transportSeekM,
  transportSpeedText,
  transportStepM,
} from "./recordingTransport.js";

describe("recordingTransport — gösterim saati", () => {
  it("süre iz uzunluğu / gösterim hızıdır; okunamazsa 0", () => {
    expect(transportDurationS(12, 2.4)).toBe(5);
    expect(transportDurationS(0, 2.4)).toBe(0);
    expect(transportDurationS(12, 0)).toBe(0);
    expect(transportDurationS(null, 2.4)).toBe(0);
  });

  it("saat d:ss,d biçiminde; dakika taşınca büyür", () => {
    expect(formatTransportClock(0)).toBe("0:00,0");
    expect(formatTransportClock(4.2)).toBe("0:04,2");
    expect(formatTransportClock(62.5)).toBe("1:02,5");
    expect(formatTransportClock(-3)).toBe("0:00,0");
    expect(formatTransportClock("yok")).toBe("0:00,0");
  });

  it("sayaç ilerleme / toplam yazar; iz yoksa sıfır kalır", () => {
    expect(transportClockText({ travelledM: 6, totalM: 12, speedMps: 2.4 }))
      .toBe("0:02,5 / 0:05,0");
    expect(transportClockText({ totalM: 0 })).toBe("0:00,0 / 0:00,0");
    // Sınırı aşan mesafe kırpılır — saat toplamı geçmez.
    expect(transportClockText({ travelledM: 99, totalM: 12, speedMps: 2.4 }))
      .toBe("0:05,0 / 0:05,0");
  });

  it("adım ve sarma sınırda kırpılır", () => {
    expect(clampTransportM(-1, 12)).toBe(0);
    expect(clampTransportM(20, 12)).toBe(12);
    expect(clampTransportM("yok", 12)).toBe(0);
    expect(transportStepM(TRANSPORT_STEP_S, 2.4)).toBe(2.4);
    expect(transportStepM(1, 0)).toBe(0);
    expect(transportSeekM(0.5, 12)).toBe(6);
    expect(transportSeekM(2, 12)).toBe(12);
    expect(transportSeekM(-1, 12)).toBe(0);
    expect(transportFraction(6, 12)).toBe(0.5);
    expect(transportFraction(6, 0)).toBe(0);
  });

  it("hız çarpanı listeden gelir; liste dışı 1×'e düşer", () => {
    expect([...TRANSPORT_SPEED_CHOICES]).toEqual([0.5, 1, 2]);
    expect(normaliseTransportSpeed("2")).toBe(2);
    expect(normaliseTransportSpeed(0.5)).toBe(0.5);
    expect(normaliseTransportSpeed(3)).toBe(1);
    expect(normaliseTransportSpeed("yok")).toBe(1);
    expect(transportSpeedText(0.5)).toBe("0,5×");
    expect(transportSpeedText(2)).toBe("2×");
  });

  it("sınır cümlesi sürenin ölçüm olmadığını yazar", () => {
    expect(TRANSPORT_NOTE).toContain("zaman damgası");
    expect(TRANSPORT_NOTE).toContain("gösterim");
  });
});
