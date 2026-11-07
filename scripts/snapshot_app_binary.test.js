import { describe, expect, it } from "vitest";
import { releaseDirCandidates, snapshotName, snapshotSource } from "./snapshot_app_binary.mjs";

describe("snapshot_app_binary — moda özel derleme kopyası", () => {
  it("her mod kendi adını alır", () => {
    expect(snapshotName("elic")).toBe("votex-elic.exe");
    expect(snapshotName("artemis")).toBe("votex-artemis.exe");
  });

  it("bilinmeyen/eksik mod elic'e düşer (paylaşılan adı kullanmaz)", () => {
    expect(snapshotName(undefined)).toBe("votex-elic.exe");
    expect(snapshotName("bilinmeyen")).toBe("votex-elic.exe");
  });

  it("hata mesajı hangi komutun çalıştırılacağını söyler", () => {
    expect(snapshotSource("artemis")).toBe("npm run build:installer:artemis");
    expect(snapshotSource("elic")).toBe("npm run build:installer");
  });

  it("iki release klasörü adayı vardır (kök target + src-tauri/target)", () => {
    const dirs = releaseDirCandidates("C:/repo");
    expect(dirs).toHaveLength(2);
    expect(dirs[0].replace(/\\/g, "/")).toBe("C:/repo/target/release");
    expect(dirs[1].replace(/\\/g, "/")).toBe("C:/repo/src-tauri/target/release");
  });

  it("iki modun snapshot adı asla çakışmaz", () => {
    expect(snapshotName("elic")).not.toBe(snapshotName("artemis"));
  });
});
