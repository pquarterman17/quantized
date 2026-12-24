// Regressions for stale hook dependencies on the stage: each test performs the sequence that left a value behind.

import { act, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { usePanelView } from "./PanelLayers";
import { useLazyPlotParts } from "./useLazyPlotParts";
import { useMapColumnPicks } from "./useMapColumnPicks";
import { useStatStagePicks } from "./useStatStagePicks";
import { useTrayRowCap } from "./useTrayRowCap";
import { useLabelHeader } from "./worksheet/useLabelHeader";

const chunks = vi.hoisted(() => {
  const chunk = () => {
    let land!: () => void;
    const state = { ready: false, settled: new Promise<void>((ok) => (land = ok)), land: () => { state.ready = true; land(); } };
    return state;
  };
  return { shapes: chunk(), notes: chunk() };
});
vi.mock("../../lib/shapesLoader", async (orig) => ({
  ...(await orig<typeof import("../../lib/shapesLoader")>()),
  shapesReady: () => chunks.shapes.ready,
  shapesSettled: chunks.shapes.settled,
}));
vi.mock("../../lib/annotationsLoader", async (orig) => ({
  ...(await orig<typeof import("../../lib/annotationsLoader")>()),
  annotationsReady: () => chunks.notes.ready,
  annotationsSettled: chunks.notes.settled,
}));

/** `labels.length` columns over four rows; column j of row i is `values(i)[j]`. */
const sheet = (labels: string[], values: (i: number) => number[], over: Partial<Dataset> = {}): Dataset => ({
  id: "d",
  name: "d",
  data: { time: [0, 1, 2, 3], values: [0, 1, 2, 3].map(values), labels, units: labels.map(() => ""), metadata: {} },
  ...over,
});

const initial = useApp.getState();
afterEach(() => {
  useApp.setState({ datasets: initial.datasets, activeId: initial.activeId, stackMode: initial.stackMode });
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("usePanelView (stacked channels)", () => {
  it("follows a channel role change, which no other input of the view records", () => {
    const ds = sheet(["a", "b"], (i) => [i, i + 1]);
    useApp.setState({ datasets: [ds], activeId: "d", stackMode: true });
    const { result } = renderHook(() => usePanelView(null, undefined));
    expect(result.current.view).toMatchObject({ kind: "stack", channels: [0, 1] });
    act(() => useApp.setState({ datasets: [{ ...ds, channelRoles: { 1: "ignore" } }] }));
    expect(result.current.view).toMatchObject({ kind: "stack", channels: [0] });
  });
});

describe("useStatStagePicks default columns", () => {
  it("follow a column delete under the same dataset id", () => {
    const before = sheet(["x", "y", "group"], (i) => [i, i * 2, i % 2], { channelTypes: { 2: "nominal" } });
    const after = sheet(["group"], (i) => [i % 2], { channelTypes: { 0: "nominal" } });
    const { result, rerender } = renderHook(
      ({ active }) => useStatStagePicks({ active, categoricalCols: [], seed: null, onSeedConsumed: () => {} }),
      { initialProps: { active: before } },
    );
    expect(result.current.groupCol).toBe(2);
    rerender({ active: after });
    expect(result.current.groupCol).toBe(0);
  });

  it("stay on their columns after a type override, then a rename or an added column", () => {
    const before = sheet(["y", "g1", "g2"], (i) => [i, i % 2, i % 2], { channelTypes: { 1: "nominal", 2: "nominal" } });
    const { result, rerender } = renderHook(
      ({ active }) => useStatStagePicks({ active, categoricalCols: [], seed: null, onSeedConsumed: () => {} }),
      { initialProps: { active: before } },
    );
    const overridden: Dataset = { ...before, channelTypes: { 1: "continuous", 2: "nominal" } };
    rerender({ active: overridden });
    expect([result.current.groupCol, result.current.valueCol]).toEqual([1, 0]);
    const renamed = { ...overridden, data: { ...overridden.data, labels: ["signal", "g1", "g2"] } };
    rerender({ active: renamed });
    expect([result.current.groupCol, result.current.valueCol]).toEqual([1, 0]);
    rerender({ active: sheet(["signal", "g1", "g2", "f"], (i) => [i, i % 2, i % 2, i], { channelTypes: overridden.channelTypes }) });
    expect([result.current.groupCol, result.current.valueCol]).toEqual([1, 0]);
  });
});

describe("useMapColumnPicks", () => {
  const before = sheet(["a", "b", "c", "d"], (i) => [i, i + 1, i + 2, i + 3]);

  it("keeps each pick on its column when an earlier column is deleted", () => {
    const after = sheet(["b", "c", "d"], (i) => [i + 1, i + 2, i + 3]);
    const { result, rerender } = renderHook(({ active }) => useMapColumnPicks(active), { initialProps: { active: before } });
    act(() => result.current.setKeys([2, 3, 4])); // b, c, d (column 0 is the X column)
    rerender({ active: after });
    expect(result.current.keys.map((k) => result.current.mapActive!.data.labels[k])).toEqual(["b", "c", "d"]);
  });

  it("goes back to the defaults when a picked column is deleted, and keeps picks across a plain data edit", () => {
    const { result, rerender } = renderHook(({ active }) => useMapColumnPicks(active), { initialProps: { active: before } });
    act(() => result.current.setKeys([4, 3, 2]));
    const picked = result.current.keys;
    rerender({ active: { ...before, data: { ...before.data, values: before.data.values.map((r) => [...r]) } } });
    expect(result.current.keys).toBe(picked);
    rerender({ active: sheet(["a", "b", "c"], (i) => [i, i + 1, i + 2]) });
    expect(result.current.keys).toEqual([0, 1, 2]);
  });
});

describe("useLazyPlotParts", () => {
  it("rebuilds for notes asked for while the shapes chunk was still loading", async () => {
    const onReady = vi.fn();
    const { rerender } = renderHook(({ annotations }) => useLazyPlotParts([], "zoom", onReady, { texts: [], overlays: false, shapes: true, annotations }), {
      initialProps: { annotations: false },
    });
    rerender({ annotations: true });
    await act(async () => chunks.shapes.land());
    onReady.mockClear(); // the shapes' own rebuild: the notes are still not in
    await act(async () => chunks.notes.land());
    expect(onReady).toHaveBeenCalledTimes(1);
  });
});

describe("useTrayRowCap", () => {
  it("measures again when the tray's rows change without the stage resizing", async () => {
    let rows = 1;
    const rect = (top: number, bottom: number) => ({ top, bottom }) as DOMRect;
    vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(function (this: HTMLElement) { return this.parentElement; });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const i = Number((this as HTMLElement).dataset.row ?? -1);
      return i < 0 ? rect(0, 0) : rect(i * 30, i * 30 + 28);
    });
    const Tray = ({ n }: { n: number }) => {
      const ref = useTrayRowCap(() => {}, 0.5);
      return (
        <div ref={ref} data-testid="tray" style={{ paddingBottom: 0, borderBottomWidth: 0 }}>
          {Array.from({ length: n }, (_, i) => <span key={i} data-row={i} />)}
        </div>
      );
    };
    const { rerender, getByTestId } = render(<Tray n={rows} />);
    expect(getByTestId("tray").style.maxHeight).toBe("50%"); // one row fits under the cap
    rows = 4;
    rerender(<Tray n={rows} />);
    await waitFor(() => expect(getByTestId("tray").style.maxHeight).toBe("28px")); // ends on the first row, not through the second
  });
});

describe("useLabelHeader sparkline rows", () => {
  it("re-reads the dropped rows when a column's type changes which filter entries apply", () => {
    const ds = sheet(["a"], (i) => [i], { filter: [{ col: 0, kind: "range", min: 2, max: 9 }], labelRows: ["spark"], channelTypes: { 0: "continuous" } });
    const { result, rerender } = renderHook(({ d }) => useLabelHeader(d), { initialProps: { d: ds } });
    expect([...(result.current.labelView?.drop ?? [])]).toEqual([0, 1]);
    rerender({ d: { ...ds, channelTypes: { 0: "nominal" } } }); // a range entry no longer applies to a nominal column
    expect(result.current.labelView?.drop).toBeUndefined();
  });
});
