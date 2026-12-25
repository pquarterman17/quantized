// Stat Stage Pareto chart, screen <-> export parity, pinned to the shared wire fixture
// `tests/fixtures/wire/stat_pareto.json` (its Python half is `tests/test_stat_pareto.py`).
//
// The real hook is driven on a dataset (a category column with text levels, a value column, a
// last row that is EXCLUDED), the export request it posts must be the fixture request, the TS
// builders must equal the Python series and geometry, and the canvas painter must draw the
// fixture vertices. The numbers are also checked by hand against the Origin specimen's table.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { cellText, paretoGeometry, paretoSeries, type ParetoGeometry, type ParetoSeries } from "../../lib/statPareto";
import type { Dataset } from "../../lib/types";
import { parseWorkspace } from "../../lib/workspace";
import { serializeWorkspace } from "../../lib/workspaceSerialize";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { draw, plotRect } from "./statRender";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

const here = dirname(fileURLToPath(import.meta.url));
type Case = { request: Record<string, unknown> & { data: number[]; labels: string[]; dist3: { table: boolean; value_label?: string } }; response: ParetoSeries; geometry: ParetoGeometry };
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_pareto.json"), "utf-8")).cases as Record<"sum" | "count", Case>;

const withoutColors = (r: unknown) => {
  const { palette: _p, dist3, ...rest } = r as Record<string, unknown> & { dist3: Record<string, unknown> };
  const { bar_color: _b, line_color: _l, ...d3 } = dist3;
  return { ...rest, dist3: d3 };
};
function closeTo(a: unknown, b: unknown): void {
  if (Array.isArray(b)) {
    expect((a as unknown[]).length).toBe(b.length);
    b.forEach((x, i) => closeTo((a as unknown[])[i], x));
  } else if (b && typeof b === "object") {
    expect(Object.keys(a as object).sort()).toEqual(Object.keys(b).sort());
    for (const k of Object.keys(b)) closeTo((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]);
  } else if (typeof b === "number") expect(a as number).toBeCloseTo(b, 9);
  else expect(a).toEqual(b);
}

// Columns: value (channel 0) and cat (channel 1, a text level table), then ONE excluded row.
const LEVELS = ["alpha", "beta", "gamma", "delta", "eps"];
function load() {
  const labels = FIX.sum.request.labels;
  const values = FIX.sum.request.data;
  const ds: Dataset = {
    id: "p", name: "p.csv", excludedRows: [labels.length],
    data: {
      time: [...labels.map((_, i) => i), labels.length],
      values: [...labels.map((l, i) => [values[i], LEVELS.indexOf(l)]), [500, 0]],
      labels: ["value", "cat"], units: ["", ""], metadata: {}, cat_levels: { 1: LEVELS },
    },
  };
  const init = useApp.getInitialState();
  useApp.setState({ datasets: [ds], activeId: "p", statMode: true, statPicks: {}, plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [] });
}
function useWiredStage() {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
  });
}
async function pareto(opts: { sum: boolean; table: boolean }) {
  load();
  const hook = renderHook(() => useWiredStage());
  act(() => hook.result.current.setMode("pareto"));
  act(() => hook.result.current.setGroupCol(1));
  act(() => hook.result.current.setValueCol(0));
  act(() => hook.result.current.setDist2({ paretoSum: opts.sum, paretoTable: opts.table }));
  await waitFor(() => {
    const d = hook.result.current.draw;
    expect(d?.mode === "pareto" && d.table === opts.table && (d.rows.values != null) === opts.sum).toBe(true);
  });
  return hook;
}
const exported = async (hook: { result: { current: { exportFigure: (f: string) => Promise<unknown> } } }) => {
  await act(async () => {
    await hook.result.current.exportFigure("svg");
  });
  return vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
});

describe("pareto: the TS math equals the Python one", () => {
  it.each(["sum", "count"] as const)("%s: series and geometry equal the fixture", (name) => {
    const c = FIX[name];
    const s = paretoSeries(c.request.labels, name === "sum" ? c.request.data : null);
    closeTo(s, c.response);
    closeTo(paretoGeometry(s, c.request.dist3.table, c.request.dist3.value_label), c.geometry);
  });

  it("the Origin specimen's table, worked by hand (42/27/15/9/4 of 97)", () => {
    const labels = [...Array(42).fill("alpha"), ...Array(27).fill("beta"), ...Array(15).fill("gamma"), ...Array(9).fill("delta"), ...Array(4).fill("eps")];
    const geo = paretoGeometry(paretoSeries(labels, null), true);
    expect(geo.table!.cells).toEqual([
      ["42", "27", "15", "9", "4"],
      ["43.3", "27.84", "15.46", "9.28", "4.12"],
      ["43.3", "71.13", "86.6", "95.88", "100"],
    ]);
    expect(geo.y_domain).toEqual([0, 97]);
  });

  it("the table's first row names the summed column; a count says Count, no name says Sum (C1)", () => {
    const summed = paretoSeries(["a", "a", "b"], [2, 3, 1]);
    expect(paretoGeometry(summed, true, "Score").table!.rows).toEqual(["Score", "Percent", "Cum %"]);
    expect(paretoGeometry(summed, true).table!.rows[0]).toBe("Sum");
    expect(paretoGeometry(paretoSeries(["a"], null), true, "Score").table!.rows[0]).toBe("Count");
  });

  it("cells drop trailing zeros; refusals name the reason", () => {
    expect([43.3, 100, 9.278, 0].map(cellText)).toEqual(["43.3", "100", "9.28", "0"]);
    expect(() => paretoSeries(["a", "b"], [1, -1])).toThrow(/non-negative/);
    expect(() => paretoSeries(["a"], [0])).toThrow(/sum to zero/);
    expect(() => paretoSeries(["a", "b"], [1])).toThrow(/same length/);
    expect(paretoSeries(["a", "b"], [1, Number.NaN]).labels).toEqual(["a"]);
  });
});

describe("pareto: the stage and the fixture agree", () => {
  it.each(["sum", "count"] as const)("%s: the settled draw exports the fixture request", async (name) => {
    const hook = await pareto({ sum: name === "sum", table: FIX[name].request.dist3.table });
    const d = hook.result.current.draw;
    if (d?.mode !== "pareto") throw new Error("not a pareto draw");
    closeTo(d.series, FIX[name].response); // the excluded row (500, alpha) is in neither
    const spec = await exported(hook);
    // the stage titles the Y axis from its column ("value") or "Count"; the colours are the theme's
    expect(withoutColors(spec)).toEqual(withoutColors({ ...FIX[name].request, x_label: "cat" }));
  });

  it("the canvas draws each bar, the cumulative line from 0 and its markers at the fixture vertices", async () => {
    const hook = await pareto({ sum: false, table: true });
    const d = hook.result.current.draw;
    if (d?.mode !== "pareto") throw new Error("not a pareto draw");
    const rects: number[][] = [];
    const arcs: number[][] = [];
    const texts: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get(_t, k: string) {
        if (k === "fillRect") return (...a: number[]) => rects.push(a);
        if (k === "arc") return (...a: number[]) => arcs.push(a);
        if (k === "fillText") return (t: string) => texts.push(t);
        return () => ({ width: 10 });
      },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400 } as HTMLElement, d);
    const geo = FIX.count.geometry;
    const r = plotRect(600, 400, d);
    const sx = (v: number) => r.x + ((v - geo.x_domain[0]) / (geo.x_domain[1] - geo.x_domain[0])) * r.w;
    const sy = (v: number, dom: [number, number]) => r.y + r.h - ((v - dom[0]) / (dom[1] - dom[0])) * r.h;
    geo.bars.forEach(([x0, x1, , v], k) => {
      const [x, y, w, h] = rects[k];
      expect(x).toBeCloseTo(sx(x0));
      expect(w).toBeCloseTo(sx(x1) - sx(x0));
      expect(y).toBeCloseTo(sy(v, geo.y_domain));
      expect(y + h).toBeCloseTo(sy(0, geo.y_domain));
    });
    expect(arcs.length).toBe(geo.line.length); // one marker per vertex, the first at 0 %
    geo.line.forEach(([x, y], i) => {
      expect(arcs[i][0]).toBeCloseTo(sx(x));
      expect(arcs[i][1]).toBeCloseTo(sy(y, geo.y2_domain));
    });
    expect(texts).toEqual(expect.arrayContaining(["Cumulative %", "100%", "0%", "Count", "Percent", "Cum %", ...paretoGeometry(d.series, true).table!.cells[1], ...d.series.labels]));
  });

  it("the table gives the graph its bottom margin only when on; the right axis always has room", async () => {
    const off = await pareto({ sum: false, table: false });
    const a = plotRect(600, 400, off.result.current.draw!); // both hooks read the one store: measure before the next
    const on = await pareto({ sum: false, table: true });
    const b = plotRect(600, 400, on.result.current.draw!);
    expect(a.w).toBe(b.w);
    expect(a.h).toBeGreaterThan(b.h);
    expect(a.x + a.w).toBeLessThanOrEqual(600 - 64);
  });

  it("refuses without a category and on a negative sum, naming the reason", async () => {
    load();
    const hook = renderHook(() => useWiredStage());
    act(() => hook.result.current.setMode("pareto"));
    act(() => hook.result.current.setGroupCol(null));
    await waitFor(() => expect(hook.result.current.error).toMatch(/pick a "group by" column/));
    expect(hook.result.current.draw).toBeNull();
    act(() => hook.result.current.setGroupCol(1));
    act(() => hook.result.current.setDist2({ paretoSum: true }));
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: { ...d.data, values: d.data.values.map((r, i) => (i === 0 ? [-1, r[1]] : r)) } })) }));
    await waitFor(() => expect(hook.result.current.error).toMatch(/non-negative/));
  });

  it("the mode, the sum and the table are saved with the graph, and a save carries paretoSum", async () => {
    await pareto({ sum: true, table: true });
    expect(useApp.getState().statPicks).toMatchObject({ mode: "pareto", paretoSum: true, paretoTable: true });
    const st = useApp.getState();
    const text = serializeWorkspace({ ...st, plotWindows: st.windowsForSave() });
    useApp.setState({ statPicks: {}, datasets: [] });
    useApp.getState().loadWorkspace(parseWorkspace(text));
    expect(useApp.getState().statPicks).toMatchObject({ mode: "pareto", paretoSum: true, paretoTable: true });
  });
});
