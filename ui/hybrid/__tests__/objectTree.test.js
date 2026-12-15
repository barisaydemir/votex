import { describe, expect, it } from "vitest";
import { objectTreeGroups, objectTreeVisibleRows } from "../objectTree.js";

const row = (over = {}) => ({
  index: 0, number: "1", merged: false, parentBody: false, memberCount: 0, ...over,
});

describe("objectTree", () => {
  it("gövde satırı ve ardışık üyeleri tek grupta toplanır", () => {
    const groups = objectTreeGroups([
      row({ merged: true, memberCount: 2 }),
      row({ parentBody: true, number: "1.1" }),
      row({ parentBody: true, number: "1.2" }),
      row({ number: "2" }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].members).toHaveLength(2);
    expect(groups[1].members).toHaveLength(0);
  });

  it("varsayılan KAPALI: üyeler görünmez; açılan gövdenin üyeleri görünür", () => {
    const rows = [
      row({ merged: true, memberCount: 2 }),
      row({ parentBody: true, number: "1.1" }),
      row({ parentBody: true, number: "1.2" }),
      row({ number: "2" }),
      row({ merged: true, memberCount: 1, number: "3" }),
      row({ parentBody: true, number: "3.1" }),
    ];
    expect(objectTreeVisibleRows(rows).map((r) => r.number)).toEqual(["1", "2", "3"]);
    expect(objectTreeVisibleRows(rows, new Set(["1"])).map((r) => r.number))
      .toEqual(["1", "1.1", "1.2", "2", "3"]);
    expect(objectTreeVisibleRows(rows, ["1", "3"]).map((r) => r.number))
      .toEqual(["1", "1.1", "1.2", "2", "3", "3.1"]);
  });

  it("gövdesiz parentBody kendi grubunda durur (kaybolmaz)", () => {
    const groups = objectTreeGroups([
      row({ parentBody: true, number: "9.1" }),
      row({ merged: true, memberCount: 0 }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].row.number).toBe("9.1");
    expect(groups[1].row.number).toBe("1");
  });
});
