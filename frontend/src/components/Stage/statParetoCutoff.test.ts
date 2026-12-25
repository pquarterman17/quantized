// The Pareto cut-off reference and right axis title (F-195, F-197), screen <-> export, pinned to
// `tests/fixtures/wire/stat_pareto_cutoff.json` (its Python half is `tests/test_stat_pareto_cutoff.py`).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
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
type Case = { request: { data: number[]; labels: string[]; dist3: { cutoff: number; right_label?: string } }; response: ParetoSeries; geometry: ParetoGeometry };
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_pareto_cutoff.json"), "utf-8")).cases as Record<string, Case>;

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

describe("pareto cut-off: the TS math equals the Python one", () => {
  it.each(Object.keys(FIX))("%s: series and geometry equal the fixture", (name) => {
    const c = FIX[name];
    const res = paretoSeries(c.request.labels, c.request.data.length ? c.request.data : null);
    closeTo(res, c.response);
    closeTo(paretoGeometry(res, false, undefined, c.request.dist3.cutoff), c.geometry);
  });

  it("the crossing is the first category reaching the cut-off, on the drawn line", () => {
    const res = paretoSeries(FIX.specimen_80.request.labels, null);
    const poly = paretoGeometry(res).line;
    for (const p of [1, 25, 43, 50, 71.5, 80, 90, 99, 99.999]) {
      const { k, x } = cutoffCrossing(res.cumulative, p);
      expect(k).toBe(res.cumulative.findIndex((c) => c >= p)); // independent of the interpolation
      const j = poly.findIndex(([, y]) => y >= p); // the first polyline vertex at or past it
      const [[x0, y0], [x1, y1]] = [poly[j - 1], poly[j]];
      expect(x).toBeCloseTo(x0 + ((p - y0) / (y1 - y0)) * (x1 - x0), 12);
    }
  });

  it.each([0, 100, -3, 120, NaN, Infinity])("refuses %s", (bad) => {
    expect(() => cutoffCrossing([50, 100], bad)).toThrow(/above 0 and below 100/);
  });
});

// A category column of text levels over the specimen's 97 rows, and a dummy value column.
function load() {
  const labels = FIX.specimen_80.request.labels;
  const levels = ["alpha", "beta", "gamma", "delta", "eps"];
  const ds: Dataset = {
    id: "p", name: "p.csv",
    data: { time: labels.map((_, i) => i), values: labels.map((l) => [1, levels.indexOf(l)]), labels: ["value", "A"], units: ["", ""], metadata: {}, cat_levels: { 1: levels } },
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
  act(() => hook.result.current.setGroupCol(1));
  await waitFor(() => expect(hook.result.current.draw?.mode).toBe("pareto"));
  return hook;
}

describe("pareto cut-off: the stage", () => {
  it("is off by default: nothing in the draw, the request or the saved picks", async () => {
    const hook = await pareto();
    const d = hook.result.current.draw;
    expect(d && "cutoff" in d).toBe(false);
    await act(async () => { await hook.result.current.exportFigure("svg"); });
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec.dist3).not.toHaveProperty("cutoff");
    expect(spec.dist3).not.toHaveProperty("right_label");
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
  });

  it("the settled draw exports the fixture's cutoff and right title; the canvas draws the dashed segments", async () => {
    const hook = await pareto();
    act(() => hook.result.current.setDist2Extra({ paretoCutoff: 80, paretoRightTitle: "Cumulative Frequency" }));
    await waitFor(() => {
      const d = hook.result.current.draw;
      expect(d?.mode === "pareto" && d.cutoff === 80).toBe(true);
    });
    const d = hook.result.current.draw;
    if (d?.mode !== "pareto") throw new Error("not a pareto draw");
    closeTo(d.series, FIX.specimen_80.response);
    await act(async () => { await hook.result.current.exportFigure("svg"); });
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec.dist3).toMatchObject({ type: "pareto", cutoff: 80, right_label: "Cumulative Frequency" });

    const dashed: number[][][] = [];
    let cur: number[][] | null = null;
    const texts: string[] = [];
    const arcs: number[][] = [];
    let dash = false;
    const ctx = new Proxy({} as Record<string, unknown>, {
      get(_t, k: string) {
        if (k === "setLineDash") return (a: number[]) => { dash = a.length > 0; };
        if (k === "beginPath") return () => { cur = []; };
        if (k === "moveTo" || k === "lineTo") return (x: number, y: number) => cur?.push([x, y]);
        if (k === "stroke") return () => { if (dash && cur) dashed.push(cur); };
        if (k === "arc") return (...a: number[]) => arcs.push(a);
        if (k === "fillText") return (t: string) => texts.push(t);
        return () => ({ width: 10 });
      },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400 } as HTMLElement, d);
    const ref = FIX.specimen_80.geometry.cutoff!;
    expect(dashed.length).toBe(2);
    // the segments go through the same pixel maps as the line's markers: x and y read off the 0 % and 100 % ends
    const [m0, m1] = [arcs[0], arcs[arcs.length - 1]]; // (-0.5, 0 %) and the last vertex (4.5, 100 %)
    const px = (x: number) => m0[0] + ((x + 0.5) / 5) * (m1[0] - m0[0]);
    const py = (y: number) => m0[1] + (y / 100) * (m1[1] - m0[1]);
    ref.horizontal.forEach(([x, y], i) => { expect(dashed[0][i][0]).toBeCloseTo(px(x)); expect(dashed[0][i][1]).toBeCloseTo(py(y)); });
    ref.vertical.forEach(([x, y], i) => { expect(dashed[1][i][0]).toBeCloseTo(px(x)); expect(dashed[1][i][1]).toBeCloseTo(py(y)); });
    expect(texts).toContain("Cumulative Frequency");
    expect(texts).not.toContain("Cumulative %");
  });

  it("is saved with the graph, written above the v0.46.0-rc2 rung, and reopens", async () => {
    const hook = await pareto();
    act(() => hook.result.current.setDist2Extra({ paretoCutoff: 80, paretoRightTitle: "Cumulative Frequency" }));
    expect(useApp.getState().statPicks).toMatchObject({ mode: "pareto", dist2Extra: { paretoCutoff: 80, paretoRightTitle: "Cumulative Frequency" } });
    const st = useApp.getState();
    const text = serializeWorkspace({ ...st, plotWindows: st.windowsForSave() });
    expect(JSON.parse(text).version).toBeGreaterThanOrEqual(10); // rc2 reads 1-9 and would otherwise drop both fields
    useApp.setState({ statPicks: {}, datasets: [] });
    useApp.getState().loadWorkspace(parseWorkspace(text));
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ paretoCutoff: 80, paretoRightTitle: "Cumulative Frequency" });
  });

  it("drops a malformed saved value to its default, never drawing it", () => {
    expect(cleanDist2Extra({ paretoCutoff: 100, paretoRightTitle: "  " })).toEqual({});
    expect(cleanDist2Extra({ paretoCutoff: "80" })).toEqual({});
    expect(cleanDist2Extra({ paretoCutoff: 0 })).toEqual({});
    expect(cleanDist2Extra({ paretoCutoff: 80.5 })).toEqual({ paretoCutoff: 80.5 });
  });
});
