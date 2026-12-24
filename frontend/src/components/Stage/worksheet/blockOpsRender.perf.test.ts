// Rendering the block ops must not walk the sheet's rows: `viewRows` is only
// needed when a menu or a command asks.
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useGridCursor } from "./useGridCursor";
import { useWorksheetBlockOps, type BlockOpsSource } from "./useWorksheetBlockOps";
import { useWorksheetView } from "./useWorksheetView";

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
    expect(result.current.mask?.().blockMask()).toEqual({ maskable: 0, masked: 0 });
    expect(walks).toBe(1);
  });
});

// The app's consumer: with a cell cursor, useGridCursor SPREADS the block ops.
describe("useGridCursor", () => {
  it("walks the row order only when the mask menu asks, across renders with a cursor", () => {
    const ds: Dataset = { id: "w", name: "Book1", data: { time: [1, 2, 3], values: [[10], [20], [30]], labels: ["A"], units: [""], metadata: {} } };
    useApp.setState({ datasets: [ds], activeId: "w" });
    let walks = 0;
    const counted = new WeakSet<number[]>();
    const { result, rerender } = renderHook(() => {
      const view = useWorksheetView(ds);
      if (!counted.has(view.order)) {
        counted.add(view.order);
        view.order.filter = ((...args: Parameters<number[]["filter"]>) => {
          walks++;
          return Array.prototype.filter.apply(view.order, args);
        }) as number[]["filter"];
      }
      return useGridCursor(ds, view, { onColumnMenu: () => {}, onEditHeader: () => {} });
    });
    act(() => result.current.goTo(1, 0));
    expect(result.current.range).not.toBeNull();
    rerender();
    rerender();
    expect(walks).toBe(0);
    expect(result.current.blockOps.mask?.().blockMask()).toEqual({ maskable: 1, masked: 0 });
    expect(walks).toBe(1);
  });
});
