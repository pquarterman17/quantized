import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CombineWireScan } from "../../../lib/api/combineScans";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";

const sent: CombineWireScan[][] = [];
vi.mock("../../../lib/api/combineScans", () => ({
  combineScans: vi.fn((req: { scans: CombineWireScan[] }) => {
    sent.push(req.scans);
    const x = req.scans.flatMap((s) => s.x);
    const one = x.map(() => 1);
    return Promise.resolve({ curves: { "": { x, y: one, err: one, source: one, nPooled: one, dx: x.map(() => null), scans: req.scans.map((s) => ({ name: s.name, scale: 1, scaleErr: 0, scaleSource: "reference" })), order: req.scans.map((_, i) => i), seams: [], reference: "a", notes: [], nNegative: 0, nOutsideBackground: 0, plateau: null, scanCurves: [] } } });
  }),
}));

import { useCombineScans } from "./useCombineScans";

const ds = (id: string, x: number[], unit = "counts"): Dataset =>
  ({ id, name: `${id}.csv`, data: { time: x, labels: ["I"], units: [unit], values: x.map(() => [100]), metadata: { counting_time: 1 } }, errorRoles: [] }) as unknown as Dataset;

describe("Combine scans: the curve on show is the curve Save makes", () => {
  beforeEach(() => {
    sent.length = 0;
    useApp.setState({ datasets: [{ ...ds("a", [1, 2, 3, 4]), excludedRows: [1] } as Dataset, ds("b", [3, 4, 5, 6])], selectedIds: ["a", "b"], activeId: "a" });
  });

  it("leaves the excluded rows out, and follows rows excluded while the window is open", async () => {
    const { result } = renderHook(() => useCombineScans());
    await waitFor(() => expect(result.current.fresh).toBe(true));
    expect(sent.at(-1)!.map((s) => s.x)).toEqual([[1, 3, 4], [3, 4, 5, 6]]);
    act(() => useApp.getState().setRowsExcluded("b", [3]));
    expect(result.current.fresh, "the old curve cannot be saved").toBe(false);
    await waitFor(() => expect(result.current.fresh).toBe(true));
    expect(sent.at(-1)!.map((s) => s.x)).toEqual([[1, 3, 4], [3, 4, 5]]);
  });

  it("says which typed scale cannot be used, and does not offer the curve", async () => {
    const { result } = renderHook(() => useCombineScans());
    await waitFor(() => expect(result.current.fresh).toBe(true));
    act(() => result.current.setRow("b", { fit: false, scale: "0" }));
    await waitFor(() => expect(result.current.error).toMatch(/b\.csv: the scale "0"/));
    expect(result.current.fresh).toBe(false);
    expect(result.current.curves).toEqual([]);
    act(() => result.current.setRow("b", { scale: "2" }));
    await waitFor(() => expect(result.current.fresh).toBe(true));
    expect(sent.at(-1)![1].scale).toBe(2);
  });

  it("recombines when a source worksheet's data changes while the window is open", async () => {
    const { result } = renderHook(() => useCombineScans());
    await waitFor(() => expect(result.current.fresh).toBe(true));
    expect(sent.at(-1)![1].y).toEqual([100, 100, 100, 100]);
    // A correction, an Undo or a re-import replaces a source's data.
    const [a, b] = useApp.getState().datasets;
    act(() => useApp.setState({ datasets: [a!, { ...b!, data: { ...b!.data, values: b!.data.values.map(() => [99]) } }] }));
    expect(result.current.fresh).toBe(false); // Save is blocked on the old curve
    await waitFor(() => expect(result.current.fresh).toBe(true));
    expect(sent.at(-1)![1].y).toEqual([99, 99, 99, 99]);
  });
});
