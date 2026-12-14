// The side-by-side layout of a several-column histogram, through the REAL store and toolbar: the layout select writes the
// picks, the canvas draws the fixture's bars, the export request is the fixture's, and the pick survives a save and
// reopen. Fixture: `tests/fixtures/wire/stat_sidehist.json` (Python half: `tests/test_stat_side_hist.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsHistogramMulti } from "../../lib/api";
import { exportStatplotFigure } from "../../lib/api/figures";
import { finiteDomain, zeroBasedDomain } from "../../lib/statstage";
import type { DataStruct, Dataset } from "../../lib/types";
import { parseWorkspace } from "../../lib/workspace";
import { serializeWorkspace } from "../../lib/workspaceSerialize";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import StatDist3Controls from "./StatDist3Controls";
import { draw, plotRect } from "./statRender";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsHistogramMulti: vi.fn() }));
vi.mock("../../lib/api/figures", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api/figures")>()), exportStatplotFigure: vi.fn() }));

const here = dirname(fileURLToPath(import.meta.url));
const FX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_sidehist.json"), "utf-8")) as {
  request: Record<string, unknown> & { data: number[][]; labels: string[] };
  response: { edges: number[]; series: { counts: number[] }[] };
  geometry: { edges: number[]; bars: number[][][]; y_max: number };
};
const strip = (r: unknown) => { const { palette: _p, ...rest } = r as Record<string, unknown>; return rest; };
const nan = Number.NaN;

function table(): Dataset {
  const cols = FX.request.data;
  const rows = Math.max(...cols.map((c) => c.length));
  const data: DataStruct = {
    time: Array.from({ length: rows }, (_, i) => i),
    values: Array.from({ length: rows }, (_, i) => cols.map((c) => c[i] ?? nan)),
    labels: FX.request.labels, units: cols.map(() => ""), metadata: {},
  };
  return { id: "s", name: "side.csv", data, excludedRows: [] };
}

function useWiredStage() {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
  });
}
function Toolbar() {
  return createElement(StatDist3Controls, { st: useWiredStage() });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  vi.mocked(statsHistogramMulti).mockResolvedValue({ ...FX.response, n_bins: 0 } as never);
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [table()], activeId: "s", statMode: true,
    statPicks: { mode: "histogram", histCols: [1, 2], bins: "sturges" },
    plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [],
  });
});

const layout = () => screen.getByLabelText("layout") as HTMLSelectElement;

describe("the histogram layout control", () => {
  it("offers overlaid, stacked and side by side, and each choice writes exclusive picks", () => {
    render(createElement(Toolbar));
    expect([...layout().options].map((o) => o.text)).toEqual(["Overlaid", "Stacked", "Side by side"]);
    expect(layout().value).toBe("overlaid");
    fireEvent.change(layout(), { target: { value: "side" } });
    expect(useApp.getState().statPicks).toMatchObject({ histSide: true, histStack: false });
    fireEvent.change(layout(), { target: { value: "stacked" } });
    expect(useApp.getState().statPicks).toMatchObject({ histSide: false, histStack: true });
    fireEvent.click(screen.getByLabelText("100 %"));
    fireEvent.change(layout(), { target: { value: "side" } });
    expect(useApp.getState().statPicks).toMatchObject({ histSide: true, histStack: false, histPercent: false }); // 100 % is a stack's
    fireEvent.change(layout(), { target: { value: "overlaid" } });
    expect(useApp.getState().statPicks).toMatchObject({ histSide: false, histStack: false });
  });

  it("shows no 100 % box beside side by side", () => {
    useApp.setState({ statPicks: { mode: "histogram", histCols: [1, 2], histSide: true } });
    render(createElement(Toolbar));
    expect(layout().value).toBe("side");
    expect(screen.queryByLabelText("100 %")).toBeNull();
  });
});

describe("side by side: the stage, the canvas and the export agree with the fixture", () => {
  async function stage() {
    const hook = renderHook(() => useWiredStage());
    render(createElement(Toolbar));
    fireEvent.change(layout(), { target: { value: "side" } });
    await waitFor(() => expect(hook.result.current.draw?.mode === "histogram" && hook.result.current.draw.side).toBe(true));
    return hook;
  }

  it("exports the fixture request (clustered, not stacked)", async () => {
    const hook = await stage();
    await act(async () => { await hook.result.current.exportFigure("svg"); });
    expect(strip(vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0])).toEqual(strip(FX.request));
  });

  it("draws the fixture's bars: each in its own x range inside the bin, all on the baseline", async () => {
    const hook = await stage();
    const rects: number[][] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (_t, k: string) => (k === "fillRect" ? (x: number, y: number, w: number, h: number) => rects.push([x, y, w, h]) : () => {}),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400 } as HTMLElement, hook.result.current.draw);
    const R = plotRect(600, 400);
    const [x0, x1] = finiteDomain([FX.geometry.edges]);
    const [y0, y1] = zeroBasedDomain([FX.response.series.map((s) => s.counts).flat()]);
    const sx = (v: number) => R.x + ((v - x0) / (x1 - x0)) * R.w;
    const sy = (v: number) => R.y + R.h - ((v - y0) / (y1 - y0)) * R.h;
    let drawn = 0;
    for (const row of FX.geometry.bars) {
      for (const [b0, b1, , top] of row) {
        if (!top) continue;
        const want = [sx(b0), sy(top), sx(b1) - sx(b0), R.y + R.h - sy(top)];
        expect(rects.some((r) => r.every((v, i) => Math.abs(v - want[i]) < 1e-6)), `bar ${b0}..${b1}`).toBe(true);
        drawn++;
      }
    }
    expect(drawn).toBeGreaterThan(FX.geometry.edges.length - 1); // more than one series is drawn
  });

  it("survives a save and reopen as a v13 file, and old overlaid/stacked picks stay below v13", () => {
    useApp.setState({ statPicks: { mode: "histogram", histCols: [1, 2], histSide: true, histStack: false } });
    const st = useApp.getState();
    const text = serializeWorkspace({ ...st, plotWindows: st.windowsForSave() });
    expect((JSON.parse(text) as { version: number }).version).toBe(13);
    useApp.setState({ statPicks: {}, datasets: [] });
    useApp.getState().loadWorkspace(parseWorkspace(text));
    expect(useApp.getState().statPicks).toMatchObject({ histSide: true });
    useApp.setState({ statPicks: { mode: "histogram", histCols: [1, 2], histStack: true } });
    const st2 = useApp.getState();
    expect((JSON.parse(serializeWorkspace({ ...st2, plotWindows: st2.windowsForSave() })) as { version: number }).version).toBeLessThan(13);
  });
});

describe("the X title of a several-column histogram is the shared quantity, on screen and in the export", () => {
  const xLabel = (hook: { result: { current: ReturnType<typeof useStatStage> } }) => {
    const d = hook.result.current.draw;
    return d?.mode === "histogram" ? d.valueLabel : undefined;
  };
  const exportedXLabel = async (hook: { result: { current: ReturnType<typeof useStatStage> } }) => {
    await act(async () => { await hook.result.current.exportFigure("svg"); });
    return (vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0] as { x_label?: string }).x_label;
  };

  it("columns with different names and no shared unit: Value (not the first column's name)", async () => {
    const hook = renderHook(() => useWiredStage());
    await waitFor(() => expect(xLabel(hook)).toBe("Value"));
    expect(await exportedXLabel(hook)).toBe("Value");
  });

  it("different names with one shared unit: Value (unit)", async () => {
    const ds = table();
    ds.data = { ...ds.data, units: ds.data.labels.map(() => "nm") };
    useApp.setState({ datasets: [ds] });
    const hook = renderHook(() => useWiredStage());
    await waitFor(() => expect(xLabel(hook)).toBe("Value (nm)"));
    expect(await exportedXLabel(hook)).toBe("Value (nm)");
  });

  it("a user-set X title wins", async () => {
    useApp.setState({ statPicks: { mode: "histogram", histCols: [1, 2], bins: "sturges", dist2Extra: { xTitle: "Thickness" } } });
    const hook = renderHook(() => useWiredStage());
    await waitFor(() => expect(xLabel(hook)).toBe("Thickness"));
    expect(await exportedXLabel(hook)).toBe("Thickness");
  });
});
