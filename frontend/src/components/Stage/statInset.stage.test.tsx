// The Stat inset through the real stage (item 51): a box plot's painter drawn over a value window, the inset
// box's controls and its drag-zoom, the refusal note, and the export request that carries the same window.
// The painters' `view` is checked against an independent mapping with a recording context.
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { statInsetRefusal } from "../../lib/statInset";
import type { BoxStat } from "../../lib/statstage";
import type { DataStruct, Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { statInsetDomain } from "./statInsetDomain";
import { drawBoxesWithMarks } from "./statRenderBox";
import { drawHistogram } from "./statRenderHist";
import { plotRect, type StatDrawData } from "./statRender";
import StatStage from "./StatStage";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/figures", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api/figures")>()), exportStatplotFigure: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const rows = Array.from({ length: 12 }, (_, i) => [i % 2, 1 + i * 0.6 + (i % 3)]);
const DS: Dataset = {
  id: "si", name: "inset.csv",
  data: { time: rows.map((_, i) => i), values: rows, labels: ["grp", "v"], units: ["", ""], metadata: {}, cat_levels: { 0: ["A", "B"] } } as DataStruct,
};
let sizeSpy: { mockRestore: () => void }[] = [];

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  sizeSpy = [
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800),
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(500),
  ];
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [DS], activeId: "si", statMode: true, statPicks: {}, plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId,
    history: [], future: [], insetMode: true, inset: null,
  } as never);
});
afterEach(() => sizeSpy.forEach((s) => s.mockRestore()));

/** A recording 2D context: every call is kept with its arguments. */
function recorder() {
  const calls: { name: string; args: unknown[] }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? () => ({ width: 5 }) : (...args: unknown[]) => void calls.push({ name: k, args })),
    set: (t, k: string, v) => ((t[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}
const BOX: BoxStat = { label: "A", q1: 2, median: 5, q3: 8, whislo: 0, whishi: 10, fliers: [], mean: 5, sem: 1, ci_lo: 3, ci_hi: 7, n: 9 } as never;
const rect = plotRect(600, 400);

describe("a painter's view window", () => {
  it("maps values through the window, not the plot's own domain, and clips to the frame", () => {
    const d: StatDrawData = { mode: "box", boxes: [BOX], valueLabel: "v", groupLabel: "g", view: { y: [4, 6] } };
    const { ctx, calls } = recorder();
    drawBoxesWithMarks(ctx, rect, d as Extract<StatDrawData, { mode: "box" }>, "#fff", "#999");
    const yOf = (v: number) => rect.y + rect.h - ((v - 4) / 2) * rect.h;
    const medianLine = calls.filter((c) => c.name === "moveTo").map((c) => c.args[1] as number);
    expect(medianLine).toContainEqual(yOf(5));
    expect(calls.some((c) => c.name === "clip")).toBe(true);
    expect(calls.filter((c) => c.name === "save").length).toBe(calls.filter((c) => c.name === "restore").length);
  });
  it("draws a histogram over an X window", () => {
    const d = { mode: "histogram" as const, edges: [0, 2, 4, 6, 8], counts: [3, 5, 2, 1], density: false, valueLabel: "v", view: { x: [2, 6] as [number, number] } };
    const { ctx, calls } = recorder();
    drawHistogram(ctx, rect, d, "#fff", "#999");
    const xs = calls.filter((c) => c.name === "fillRect").map((c) => c.args[0] as number);
    expect(xs).toContainEqual(rect.x); // the bin starting at the window's left edge (x = 2)
    expect(xs).toContainEqual(rect.x - rect.w / 2); // x = 0 lies half a window to the left, clipped
  });
  it("shares the domain the painter reads with the inset's frame", () => {
    const d: StatDrawData = { mode: "box", boxes: [BOX, { ...BOX, label: "B" }], valueLabel: "v", groupLabel: "g" };
    expect(statInsetDomain(d)?.x).toEqual([0.5, 2.5]);
  });
});

async function stageWith(label: "Box" | "Strip" | "Violin") {
  render(<StatStage />);
  fireEvent.click(await screen.findByText(label));
}

describe("the stage", () => {
  it("shows the inset on a box plot and the refusal note on a strip plot, in the predicate's words", async () => {
    await stageWith("Box");
    expect(await screen.findByTestId("stat-inset-box")).toBeTruthy();
    expect(screen.queryByTestId("stat-inset-note")).toBeNull();
    fireEvent.click(screen.getByText("Strip"));
    expect(await screen.findByTestId("stat-inset-note")).toHaveTextContent(statInsetRefusal("strip") as string);
    expect(screen.queryByTestId("stat-inset-box")).toBeNull();
  });

  it("zooms the values on a drag, resets on double-click and toggles the connector lines", async () => {
    await stageWith("Box");
    const area = await screen.findByTestId("stat-inset-area");
    const before = useApp.getState().inset;
    expect(before).toBeNull(); // nothing is written until the user acts
    const pr = plotRect(area.clientWidth - 16, area.clientHeight - 16);
    // a drag over the middle band of the inset's plot area (the host sits 8 px in)
    fireEvent.pointerDown(area, { button: 0, clientX: 8 + pr.x + 10, clientY: 8 + pr.y + pr.h * 0.25, pointerId: 2 });
    fireEvent.pointerUp(area, { button: 0, clientX: 8 + pr.x + 40, clientY: 8 + pr.y + pr.h * 0.5, pointerId: 2 });
    const zoomed = useApp.getState().inset;
    expect(zoomed?.yZoom).toBe(true);
    expect(zoomed?.y && zoomed.y[1] - zoomed.y[0]).toBeGreaterThan(0);
    const seedSpan = (statInsetDomainOf() ?? 1) * 0.3;
    expect(zoomed!.y![1] - zoomed!.y![0]).toBeLessThan(seedSpan); // narrower than the opening window
    fireEvent.click(screen.getByRole("button", { name: "Connector lines" }));
    expect(useApp.getState().inset?.lines).toBe(false);
    fireEvent.doubleClick(area);
    expect(useApp.getState().inset?.yZoom).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Close inset" }));
    expect(useApp.getState().insetMode).toBe(false);
  });
});

/** The value domain's span of the box plot the stage drew (from the same painter function). */
function statInsetDomainOf(): number | null {
  const ds = DS.data.values.map((r) => r[1]);
  const lo = Math.min(...ds);
  const hi = Math.max(...ds);
  return (hi - lo) * 1.16;
}

function useWired() {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks, yBreaks: null,
  });
}

describe("the export request", () => {
  async function exported(mode: "box" | "strip") {
    const hook = renderHook(() => useWired());
    act(() => {
      hook.result.current.setMode(mode);
      hook.result.current.setValueCol(1);
      hook.result.current.setGroupCol(0);
    });
    await waitFor(() => expect(hook.result.current.draw?.mode).toBe(mode));
    await act(async () => {
      await hook.result.current.exportFigure("svg");
    });
    return vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
  }
  it("carries the window the screen shows, the plot's domain and the placement", async () => {
    useApp.setState({ inset: { x: [0.5, 2.5], y: [2, 4], yZoom: true, at: [0.1, 0.2, 0.3, 0.3], lines: false, stat: "box" } } as never);
    const spec = await exported("box");
    expect(spec.inset).toMatchObject({ x: [0.5, 2.5], y: [2, 4], at: [0.1, 0.2, 0.3, 0.3], lines: false });
    expect(spec.inset?.domain.x).toEqual([0.5, 2.5]);
    expect(spec.inset?.domain.y[1]).toBeGreaterThan(4);
  });
  it("carries none when the inset is off, or the plot takes none", async () => {
    useApp.setState({ insetMode: false } as never);
    expect((await exported("box")).inset).toBeUndefined();
    useApp.setState({ insetMode: true } as never);
    expect((await exported("strip")).inset).toBeUndefined();
  });
});

// A category plot's inset windows a run of whole categories (stat-legends2): the drag on the real inset box, then the export.
describe("a category inset windows categories", () => {
  const rows4 = Array.from({ length: 24 }, (_, i) => [i % 4, 1 + i * 0.4 + (i % 3)]);
  const DS4: Dataset = {
    id: "s4", name: "four.csv",
    data: { time: rows4.map((_, i) => i), values: rows4, labels: ["grp", "v"], units: ["", ""], metadata: {}, cat_levels: { 0: ["A", "B", "C", "D"] } } as DataStruct,
  };
  beforeEach(() => useApp.setState({ datasets: [DS4], activeId: "s4" } as never));

  it("a drag across the middle categories saves a whole-category x, and the export names the same run", async () => {
    await stageWith("Box");
    const area = await screen.findByTestId("stat-inset-area");
    const pr = plotRect(area.clientWidth - 16, area.clientHeight - 16);
    fireEvent.pointerDown(area, { button: 0, clientX: 8 + pr.x + pr.w * 0.3, clientY: 8 + pr.y + pr.h * 0.2, pointerId: 3 });
    fireEvent.pointerUp(area, { button: 0, clientX: 8 + pr.x + pr.w * 0.7, clientY: 8 + pr.y + pr.h * 0.6, pointerId: 3 });
    expect(useApp.getState().inset?.x).toEqual([1.5, 3.5]); // categories B and C of [0.5, 4.5]
    fireEvent.doubleClick(area);
    expect(useApp.getState().inset?.x).toEqual([0.5, 4.5]); // reset: the whole run
  });

  it("a mostly vertical drag still zooms values only", async () => {
    await stageWith("Box");
    const area = await screen.findByTestId("stat-inset-area");
    const pr = plotRect(area.clientWidth - 16, area.clientHeight - 16);
    fireEvent.pointerDown(area, { button: 0, clientX: 8 + pr.x + pr.w * 0.4, clientY: 8 + pr.y + pr.h * 0.2, pointerId: 4 });
    fireEvent.pointerUp(area, { button: 0, clientX: 8 + pr.x + pr.w * 0.41, clientY: 8 + pr.y + pr.h * 0.6, pointerId: 4 });
    expect(useApp.getState().inset?.x).toEqual([0.5, 4.5]);
    expect(useApp.getState().inset?.yZoom).toBe(true);
  });

  it("exports the saved run with the plot's domain, as the route's predicate accepts it", async () => {
    useApp.setState({ inset: { x: [1.5, 3.5], y: [2, 4], yZoom: true, at: [0.1, 0.2, 0.3, 0.3], lines: true, stat: "box" } } as never);
    const hook = renderHook(() => useWired());
    act(() => { hook.result.current.setMode("box"); hook.result.current.setValueCol(1); hook.result.current.setGroupCol(0); });
    await waitFor(() => expect(hook.result.current.draw?.mode).toBe("box"));
    await act(async () => { await hook.result.current.exportFigure("svg"); });
    const spec = vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
    expect(spec.inset).toMatchObject({ x: [1.5, 3.5], y: [2, 4] });
    expect(spec.inset?.domain.x).toEqual([0.5, 4.5]);
  });
});
