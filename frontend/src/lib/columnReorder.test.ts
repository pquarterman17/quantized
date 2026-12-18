import { describe, expect, it } from "vitest";

import { reorderPerm } from "./columnReorder";

describe("reorderPerm", () => {
  it("moves one column before / after a target", () => {
    expect(reorderPerm(5, [3], 1, "before")).toEqual([0, 3, 1, 2, 4]);
    expect(reorderPerm(5, [3], 1, "after")).toEqual([0, 1, 3, 2, 4]);
    expect(reorderPerm(5, [0], 4, "after")).toEqual([1, 2, 3, 4, 0]);
  });
  it("moves a selection together, keeping its own order", () => {
    expect(reorderPerm(6, [4, 1], 5, "before")).toEqual([0, 2, 3, 1, 4, 5]);
    expect(reorderPerm(6, [1, 2], 5, "after")).toEqual([0, 3, 4, 5, 1, 2]);
  });
  it("is null when nothing changes or the target is a moved column", () => {
    expect(reorderPerm(4, [1], 0, "after")).toBeNull();
    expect(reorderPerm(4, [1], 2, "before")).toBeNull();
    expect(reorderPerm(4, [1, 2], 2, "after")).toBeNull();
    expect(reorderPerm(4, [], 2, "after")).toBeNull();
    expect(reorderPerm(4, [9], 2, "after")).toBeNull();
  });
});
