// Rendering the block ops must not walk the sheet's rows: `viewRows` is only
// needed when a menu or a command asks.
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useWorksheetBlockOps, type BlockOpsSource } from "./useWorksheetBlockOps";

describe("useWorksheetBlockOps", () => {
  it("reads the row order only when the mask menu is asked for", () => {
    let walks = 0;
    const order = [0, 1, 2, 3];
    const src = {
      datasetId: "d",
      rows: [2, 1],
      cols: [0],
      get order() {
        walks++;
        return order;
      },
      rowCount: 4,
      writableCols: [0],
      valueAt: () => 0,
      setStatus: () => undefined,
    } as unknown as BlockOpsSource;
    const { result } = renderHook(() => useWorksheetBlockOps(src));
    expect(walks).toBe(0);
    expect(result.current.mask?.blockMask()).toEqual({ maskable: 0, masked: 0 });
    expect(walks).toBe(1);
  });
});
