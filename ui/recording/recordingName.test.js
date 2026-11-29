import { describe, it, expect } from "vitest";
import {
  RECORDING_NAME_MAX_CHARS,
  fileSafeName,
  normaliseRecordingName,
  recordingLabel,
} from "./recordingName.js";

describe("kayıt adı — operatör etiketi", () => {
  it("adı kırpar, denetim karakterlerini atar, sınırda keser", () => {
    expect(normaliseRecordingName("  Kuzey tünel  ")).toBe("Kuzey tünel");
    // Satır sonu/sekme adın içine taşınmaz (künye tek satır kalır).
    expect(normaliseRecordingName("Kuzey\ntünel\t2")).toBe("Kuzeytünel2");
    expect(normaliseRecordingName("   ")).toBe("");
    expect(normaliseRecordingName(null)).toBe("");
    const long = "a".repeat(RECORDING_NAME_MAX_CHARS + 20);
    expect(normaliseRecordingName(long)).toHaveLength(RECORDING_NAME_MAX_CHARS);
  });

  it("etiket ad + dosya adı; ad yoksa dosya adı, o da yoksa 'kayıt'", () => {
    expect(recordingLabel("Kuzey tünel", "cihaz-ble-1.bin")).toBe("Kuzey tünel · cihaz-ble-1.bin");
    expect(recordingLabel("", "cihaz-ble-1.bin")).toBe("cihaz-ble-1.bin");
    expect(recordingLabel("Kuzey tünel", "")).toBe("Kuzey tünel");
    expect(recordingLabel("", "")).toBe("kayıt");
  });

  it("indirilen dosya adında yasak karakterler '-' olur", () => {
    expect(fileSafeName("Kuzey/tünel: 2?")).toBe("Kuzey-tünel- 2-");
    expect(fileSafeName("  ")).toBe("kayit");
    expect(fileSafeName("a\\b|c")).toBe("a-b-c");
  });
});
