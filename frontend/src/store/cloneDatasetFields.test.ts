import { describe, expect, it } from "vitest";

import type { Dataset } from "../lib/types";
import { cloneDatasetFields } from "./cloneDatasetFields";

const DATA = { time: [1, 2], values: [[3], [4]], labels: ["y"], units: [""], metadata: {} };

describe("the copy of a worksheet (Duplicate, Duplicate sheet)", () => {
  it("keeps every setting of how the sheet is shown", () => {
    const src = {
      id: "a", name: "A", data: DATA,
      hiddenCols: [1], frozenCols: 2, frozenRows: 3, labelRows: ["longName", "param:T"], columnProps: { 0: { width: 90 } }, channelTypes: { 0: "numeric" }, notes: "n", tags: ["t"],
    } as unknown as Dataset;
    const copy = cloneDatasetFields(src, "b", "B");
    expect(copy).toEqual({ ...src, id: "b", name: "B" });
    expect(copy.data).not.toBe(src.data);
    expect(copy.hiddenCols).not.toBe(src.hiddenCols);
  });

  it("adds no key the sheet does not have", () => {
    const copy = cloneDatasetFields({ id: "a", name: "A", data: DATA } as unknown as Dataset, "b", "B");
    expect(Object.keys(copy).sort()).toEqual(["data", "id", "name"]);
  });
});
