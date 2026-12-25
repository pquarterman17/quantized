// The Stat Pareto's opt-in ParetoBin layout (F-920): the sheet's category order, the cumulative line on the bar
// centres and the right axis top, screen <-> export, pinned to `tests/fixtures/wire/stat_pareto_bin.json` (its Python
// half is `tests/test_stat_pareto_bin.py`). Off = the plain Pareto, byte for byte.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { paretoRightMaxRefusal } from "../../lib/statOptionRules";
import { cutoffCrossing, paretoGeometry, paretoSeries, type ParetoGeometry, type ParetoSeries } from "../../lib/statPareto";
import type { Dataset } from "../../lib/types";
import { parseWorkspace } from "../../lib/workspace";
import { serializeWorkspace } from "../../lib/workspaceSerialize";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { draw } from "./statRender";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

const here = dirname(fileURLToPath(import.meta.url));
type Dist3 = { keep_order?: boolean; centred?: boolean; right_max?: number; cutoff?: number };
type Case = { request: { data: number[]; labels: string[]; dist3: Dist3 }; response: ParetoSeries; geometry: ParetoGeometry };
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_pareto_bin.json"), "utf-8")).cases as Record<string, Case>;
const BASE = FIX.mcm_like;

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

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
});

describe("pareto ParetoBin layout: the TS math equals the Python one", () => {
  it.each(Object.keys(FIX))("%s: series and geometry equal the fixture", (name) => {
    const c = FIX[name];
    const res = paretoSeries(c.request.labels, c.request.data, c.request.dist3.keep_order);
    closeTo(res, c.response);
    closeTo(paretoGeometry(res, false, "Count", c.request.dist3.cutoff, { centred: c.request.dist3.centred, rightMax: c.request.dist3.right_max }), c.geometry);
  });

  it("keeps the sheet's order and sums a repeated category where it first appears", () => {
    expect(paretoSeries(["b", "a", "b", "c"], [1, 5, 2, 1], true)).toMatchObject({ labels: ["b", "a", "c"], values: [3, 5, 1] });
    expect(paretoSeries(["b", "a", "b", "c"], [1, 5, 2, 1]).labels).toEqual(["a", "b", "c"]);
  });

  it("a centred cut-off is where the drawn line first reaches it", () => {
    const cum = paretoSeries(BASE.request.labels, BASE.request.data, true).cumulative;
    for (const p of [10, 33, 40, 69, 80, 99]) {
      const { k, x } = cutoffCrossing(cum, p, true);
      const poly = paretoGeometry(paretoSeries(BASE.request.labels, BASE.request.data, true), false, undefined, undefined, { centred: true }).line;
      if (p <= poly[0][1]) expect([k, x]).toEqual([0, 0]);
      else {
        const j = poly.findIndex(([, y]) => y >= p - 1e-9);
        const [[x0, y0], [x1, y1]] = [poly[j - 1], poly[j]];
        expect(x).toBeCloseTo(x0 + ((p - y0) / (y1 - y0)) * (x1 - x0), 12);
      }
    }
  });

  it("the right axis top accepts 100 to 1000 only", () => {
    expect([99, 1001, NaN, -1].every((v) => paretoRightMaxRefusal(v) !== null)).toBe(true);
    expect([100, 110, 1000].map(paretoRightMaxRefusal)).toEqual([null, null, null]);
  });
});

// One row per category with its count in the value column, in the sheet's order.
function load() {
  const levels = BASE.request.labels;
  const ds: Dataset = {
    id: "p", name: "p.csv",
    data: { time: levels.map((_, i) => i), values: levels.map((_, i) => [BASE.request.data[i], i]), labels: ["Count", "A"], units: ["", ""], metadata: {}, cat_levels: { 1: levels } },
  };
  const init = useApp.getInitialState();
  useApp.setState({ datasets: [ds], activeId: "p", statMode: true, statPicks: {}, plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [] });
}
function useWiredStage() {
  return useStatStage({ active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null, onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks });
}
async function pareto() {
  load();
  const hook = renderHook(() => useWiredStage());
  act(() => hook.result.current.setMode("pareto"));
  act(() => hook.result.current.setDist2({ paretoSum: true }));
  act(() => hook.result.current.setValueCol(0));
  act(() => hook.result.current.setGroupCol(1));
  await waitFor(() => expect(hook.result.current.draw?.mode).toBe("pareto"));
  return hook;
}

describe("pareto ParetoBin layout: the stage", () => {
  it("is off by default: sorted, nothing in the draw, the request or the saved picks", async () => {
    const hook = await pareto();
    const d = hook.result.current.draw;
    if (d?.mode !== "pareto") throw new Error("not a pareto draw");
    expect(d.series.labels[d.series.labels.length - 1]).not.toBe("Other"); // the default sorts: 8 sits before 6, 5, 3
    expect(["keepOrder", "centred", "rightMax"].some((k) => k in d)).toBe(false);
    await act(async () => { await hook.result.current.exportFigure("svg"); });
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    for (const k of ["keep_order", "centred", "right_max"]) expect(spec.dist3).not.toHaveProperty(k);
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
  });

  it("draws and exports the layout the fixture pins", async () => {
    const hook = await pareto();
    act(() => hook.result.current.setDist2Extra({ paretoKeepOrder: true, paretoCentreLine: true, paretoRightMax: 110 }));
    await waitFor(() => {
      const d = hook.result.current.draw;
      expect(d?.mode === "pareto" && d.centred === true).toBe(true);
    });
    const d = hook.result.current.draw;
    if (d?.mode !== "pareto") throw new Error("not a pareto draw");
    closeTo(d.series, BASE.response);
    await act(async () => { await hook.result.current.exportFigure("svg"); });
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec.dist3).toMatchObject({ type: "pareto", keep_order: true, centred: true, right_max: 110 });
    expect(spec.labels).toEqual(BASE.request.labels); // the server re-sorts or not from the same rows

    // the canvas: the line's markers sit on the bar centres, the right axis runs to 110 (its ticks stop at 100 %)
    const arcs: number[][] = [];
    const texts: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get(_t, k: string) {
        if (k === "arc") return (...a: number[]) => arcs.push(a);
        if (k === "fillText") return (t: string) => texts.push(t);
        return () => ({ width: 10 });
      },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400 } as HTMLElement, d);
    expect(arcs.length).toBe(BASE.geometry.line.length); // 8 markers, no leading one at 0
    const dx = arcs[1][0] - arcs[0][0];
    expect(arcs[arcs.length - 1][0] - arcs[0][0]).toBeCloseTo(dx * (arcs.length - 1), 6); // evenly spaced: one per bar centre
    expect(texts).toContain("100%");
    expect(texts).not.toContain("110%");
  });

  it("is saved with the graph (nested keys of dist2Extra) and reopens", async () => {
    const hook = await pareto();
    act(() => hook.result.current.setDist2Extra({ paretoKeepOrder: true, paretoCentreLine: true, paretoRightMax: 110 }));
    const want = { paretoKeepOrder: true, paretoCentreLine: true, paretoRightMax: 110 };
    expect(useApp.getState().statPicks.dist2Extra).toEqual(want);
    const st = useApp.getState();
    const text = serializeWorkspace({ ...st, plotWindows: st.windowsForSave() });
    useApp.setState({ statPicks: {}, datasets: [] });
    useApp.getState().loadWorkspace(parseWorkspace(text));
    expect(useApp.getState().statPicks.dist2Extra).toEqual(want);
  });

  it("drops a malformed saved value to its default, never drawing it", () => {
    expect(cleanDist2Extra({ paretoKeepOrder: "yes", paretoCentreLine: 1, paretoRightMax: 99 })).toEqual({});
    expect(cleanDist2Extra({ paretoRightMax: 5000 })).toEqual({});
    expect(cleanDist2Extra({ paretoKeepOrder: false })).toEqual({});
    expect(cleanDist2Extra({ paretoRightMax: 100 })).toEqual({ paretoRightMax: 100 });
  });
});
