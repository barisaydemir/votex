import { describe, it, expect } from "vitest";
import {
  APPROVAL_ID_FIELD,
  APPROVAL_LABEL,
  approvalKey,
  approvalLabel,
  approvalsOf,
  approvedRowIndices,
  isApprovable,
  pruneApprovals,
  recordingApprovalId,
  visibleApprovedCount,
  withApprovalId,
} from "./recordingApproval.js";
import { withMetricGeometry } from "./recordingRange.js";

describe("aday operatör onayı — köken etiketi", () => {
  it("hükümden, kademeden ve skordan kökeni yazar (sayı uydurmaz)", () => {
    expect(approvalLabel({ verdict: "candidate", tier: "confirmed", score: 0.8 }))
      .toBe(`${APPROVAL_LABEL} · köken: aday · kademe confirmed · skor 0,80`);
    // Eksik alanlar tire olur — sıfır/sayı uydurulmaz.
    expect(approvalLabel({ verdict: "candidate" }))
      .toBe(`${APPROVAL_LABEL} · köken: aday · kademe — · skor —`);
    expect(approvalLabel(null)).toBe("");
  });

  it("yalnız aday satırı onaylanabilir; çiz/elem onay istemez", () => {
    expect(isApprovable({ verdict: "candidate" })).toBe(true);
    expect(isApprovable({ verdict: "draw" })).toBe(false);
    expect(isApprovable({ verdict: "drop" })).toBe(false);
    expect(isApprovable(null)).toBe(false);
  });

  it("onay kimliği satır değil ÖLÇÜLEN tespit imzasıdır", () => {
    const a = { type: "void", x: 1, y: -2, z: 3, widthM: 2, lengthM: 2.2 };
    const same = { ...a, tier: "candidate", score: 0.4 };
    const moved = { ...a, x: 1.5 };
    expect(approvalKey(a)).toBe(approvalKey(same));
    expect(approvalKey(a)).not.toBe(approvalKey(moved));
    expect(approvalKey(null)).toBe("");
  });

  it("onay imzası BİRİMDEN bağımsız: metraj ölçeği imzayı değiştirmez", () => {
    const raw = { type: "void", x: 12, y: -3, z: 7, widthM: 2, lengthM: 2.2 };
    const [identified] = withApprovalId([raw]);
    expect(identified[APPROVAL_ID_FIELD]).toBe(approvalKey(raw));
    const [metric] = withMetricGeometry([identified], { scale: { x: 4, y: 5 } });
    // Geometri metreye döndü…
    expect(metric.x).toBe(3);
    expect(metric.widthM).toBe(0.5);
    // …ama imza veri çerçevesinde kaldı: onay metraj girip çıkınca kaybolmaz.
    expect(approvalKey(metric)).toBe(approvalKey(raw));
  });

  it("sonuçta bulunmayan onay budanır; sayı ✓ görünen adaylardan okunur", () => {
    const raw = { type: "void", x: 12, y: -3, z: 7, widthM: 2, lengthM: 2.2 };
    const other = { ...raw, x: 40 };
    const detections = withApprovalId([raw, other]);
    const stale = "eski|imza";
    const approved = new Set([
      approvalKey(detections[0]),
      approvalKey(detections[1]),
      stale,
    ]);
    // Yalnız İLK tespit elde: diğeri ve eski imza onay taşımaz.
    pruneApprovals(approved, [detections[0]]);
    expect(approved.has(approvalKey(detections[0]))).toBe(true);
    expect(approved.has(approvalKey(detections[1]))).toBe(false);
    expect(approved.has(stale)).toBe(false);

    const rows = [
      { index: 0, verdict: "candidate" },
      { index: 1, verdict: "draw" },
    ];
    expect(visibleApprovedCount(rows, detections, approved)).toBe(1);
    // Çiz hükmündeki tespit ✓ düğmesi göstermez: künye sayısına GİRMEZ.
    const drawOnly = new Set([approvalKey(detections[1])]);
    expect(visibleApprovedCount([{ index: 1, verdict: "draw" }], detections, drawOnly)).toBe(0);
    // Onay kümesi yoksa sayı uydurulmaz.
    expect(visibleApprovedCount(rows, detections, null)).toBe(0);
    // Tablo işareti / künye / CSV AYNI indeks kümesini okur.
    expect([...approvedRowIndices(rows, detections, approved)]).toEqual([0]);
    expect(approvedRowIndices(rows, detections, null).size).toBe(0);
  });

  it("kayıt kimliği yolu tercih eder; tarayıcıda dosya adına düşer", () => {
    expect(recordingApprovalId({ path: "C:\\Kayitlar\\A.bin", fileName: "A.bin" }))
      .toBe("path:c:/kayitlar/a.bin");
    // Yol yoksa dosya adı kalır (tarayıcı); ikisi de yoksa kimlik YOK.
    expect(recordingApprovalId({ fileName: "A.bin" })).toBe("name:A.bin");
    expect(recordingApprovalId({ fileName: "  " })).toBe("");
    expect(recordingApprovalId(null)).toBe("");
  });

  it("depodan yalnız o kaydın geçerli imzaları okunur", () => {
    const key = "void|12.00|-3.00|7.00|2.00|2.20";
    const store = { "name:A.bin": [key], "name:B.bin": [7, ""] };
    expect(approvalsOf(store, "name:A.bin")).toEqual([key]);
    // Bozuk girdiden onay uydurulmaz; bilinmeyen kayıt boş döner.
    expect(approvalsOf(store, "name:B.bin")).toEqual([]);
    expect(approvalsOf(store, "name:C.bin")).toEqual([]);
    expect(approvalsOf(null, "name:A.bin")).toEqual([]);
  });
});
