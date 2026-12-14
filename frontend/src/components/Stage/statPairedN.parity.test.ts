// Paired before-after of three or more columns: screen <-> export parity, pinned to the shared wire
// fixture `tests/fixtures/wire/stat_paired_n.json` (its Python half is `tests/test_stat_paired_n.py`).
//
// The real hook is driven on four columns (a NaN row and an excluded row drop out), the export request
// it posts must be the fixture request, the TS builders must equal the Python geometry, the canvas must
// draw one polyline per subject through every column, and the pick must survive a real save and reopen.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { pairedGeometry, pairedSeries, type PairedGeometry, type PairedSeries } from "../../lib/statDist3";
import type { DataStruct, Dataset } from "../../lib/types";
import { parseWorkspace } from "../../lib/workspace";
import { serializeWorkspace } from "../../lib/workspaceSerialize";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { pairedColumns } from "./statDist3Draw";
import { draw, plotRect } from "./statRender";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

const here = dirname(fileURLToPath(import.meta.url));
const wire = (name: string) => JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire", name), "utf-8"));
type Req = Record<string, unknown> & { data: number[][]; labels: string[] };
const FOUR = wire("stat_paired_n.json") as { request: Req; response: PairedSeries; geometry: PairedGeometry };
const TWO = wire("stat_paired.json") as { request: Req; response: PairedSeries; geometry: PairedGeometry };
const nan = Number.NaN;
const stripPalette = (r: unknown) => {
  const { palette: _p, ...rest } = r as Record<string, unknown>;
  return rest;
};

/** The columns plus a last row that is EXCLUDED. */
function channels(labels: string[], cols: number[][]): DataStruct {
  const rows = Math.max(...cols.map((c) => c.length));
  return {
    time: [...Array.from({ length: rows }, (_, i) => i), rows],
    values: [...Array.from({ length: rows }, (_, i) => cols.map((c) => c[i] ?? nan)), cols.map(() => 500)],
    labels,
    units: labels.map(() => ""),
    metadata: {},
  };
}
const dataset = (id: string, data: DataStruct): Dataset => ({ id, name: `${id}.csv`, data, excludedRows: [data.time.length - 1] });

function useWiredStage() {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
  });
}
function load(id: string, data: DataStruct) {
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [dataset(id, data)], activeId: id, statMode: true, statPicks: {},
    plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [],
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
});

async function four(more: number[] | null = [2, 3]) {
  const [a, b, c, d] = FOUR.request.data;
  // row 6 is incomplete (NaN in the third column): it must leave lines, points and means together
  load("p", channels(FOUR.request.labels, [[...a, 1], [...b, 2], [...c, nan], [...d, 4]]));
  const hook = renderHook(() => useWiredStage());
  act(() => hook.result.current.setMode("paired"));
  act(() => hook.result.current.setValueCol(0));
  act(() => hook.result.current.setHistCols([1]));
  act(() => hook.result.current.setDist2({ pairedCi: true, pairedMore: more ?? undefined }));
  await waitFor(() => expect(hook.result.current.draw?.mode).toBe("paired"));
  return hook;
}

const exported = async (hook: { result: { current: { exportFigure: (f: string) => Promise<unknown> } } }) => {
  await act(async () => {
    await hook.result.current.exportFigure("svg");
  });
  return vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
};

type Path = [number, number][];
function recorder() {
  const paths: Path[] = [];
  const arcs: [number, number][] = [];
  const texts: string[] = [];
  let cur: Path = [];
  const noop = () => {};
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, k: string) {
      if (k === "beginPath") return () => { cur = []; };
      if (k === "moveTo" || k === "lineTo") return (x: number, y: number) => cur.push([x, y]);
      if (k === "stroke" || k === "fill") return () => { paths.push(cur); };
      if (k === "fillText") return (t: string) => texts.push(t);
      if (k === "arc") return (x: number, y: number) => arcs.push([x, y]);
      return noop;
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, paths, arcs, texts };
}
const canvas = (ctx: CanvasRenderingContext2D) => ({ getContext: () => ctx, width: 0, height: 0 }) as unknown as HTMLCanvasElement;
const host = { clientWidth: 600, clientHeight: 400 } as HTMLElement;
const RECT = plotRect(600, 400);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const mapper = (xd: [number, number], yd: [number, number]) => ({
  sx: (v: number) => RECT.x + ((v - xd[0]) / (xd[1] - xd[0])) * RECT.w,
  sy: (v: number) => RECT.y + RECT.h - ((v - yd[0]) / (yd[1] - yd[0])) * RECT.h,
});

describe("paired before-after of four columns: the stage and the fixture agree", () => {
  it("the TS series and geometry equal the Python ones", () => {
    const [a, b, ...rest] = FOUR.request.data;
    const s = pairedSeries(a, b, ...rest);
    expect(s.columns).toEqual(FOUR.response.columns);
    expect(s.before).toEqual(FOUR.response.before);
    expect(s.after).toEqual(FOUR.response.after);
    s.sides.forEach((side, i) => {
      for (const k of ["mean", "lo", "hi"] as const) expect(side[k]).toBeCloseTo(FOUR.response.sides[i][k], 9);
    });
    const g = pairedGeometry(FOUR.response, true);
    expect(g.lines).toEqual(FOUR.geometry.lines);
    expect(g.points).toEqual(FOUR.geometry.points);
    expect(g.after).toEqual(FOUR.geometry.after);
    expect(g.x_domain).toEqual(FOUR.geometry.x_domain);
    expect(g.y_domain[0]).toBeCloseTo(FOUR.geometry.y_domain[0], 9);
    expect(g.y_domain[1]).toBeCloseTo(FOUR.geometry.y_domain[1], 9);
    expect(g.means.map((m) => m.x)).toEqual([0, 1, 2, 3]);
  });

  it("two columns keep the exact two-column series and geometry (no columns, no points)", () => {
    const s = pairedSeries(TWO.request.data[0], TWO.request.data[1]);
    expect(Object.keys(s).sort()).toEqual(["after", "before", "n", "sides"]);
    const g = pairedGeometry(TWO.response, true);
    expect(g.points).toBeUndefined();
    expect(g.lines).toEqual(TWO.geometry.lines);
    expect(g.x_domain).toEqual([-0.5, 1.5]);
  });

  it("drops incomplete rows and exports the fixture request", async () => {
    const hook = await four();
    const spec = await exported(hook);
    expect(stripPalette(spec)).toEqual(stripPalette(FOUR.request));
  });

  it("the canvas draws a four-vertex line per subject, a point set per column and a CI marker on each", async () => {
    const hook = await four();
    const { ctx, paths, arcs, texts } = recorder();
    draw(canvas(ctx), host, hook.result.current.draw);
    const geo = FOUR.geometry;
    const { sx, sy } = mapper(geo.x_domain, geo.y_domain);
    for (const line of geo.lines) {
      const poly = line.map(([x, y]): [number, number] => [sx(x), sy(y)]);
      expect(paths.some((p) => p.length === 4 && p.every((v, i) => near(v[0], poly[i][0]) && near(v[1], poly[i][1]))), "subject line").toBe(true);
    }
    for (const [x, y] of geo.points!.flat()) expect(arcs.some((q) => near(q[0], sx(x)) && near(q[1], sy(y))), "point").toBe(true);
    for (const m of geo.means) expect(paths.some((p) => p.some((v) => near(v[0], sx(m.x)) && near(v[1], sy(m.hi)))), "CI bar").toBe(true);
    for (const name of FOUR.request.labels) expect(texts).toContain(name); // every column named under its position
  });

  it("without the further columns it is the pair it was; a stale, repeated or out-of-range pick is skipped", async () => {
    const hook = await four(null);
    const d = hook.result.current.draw;
    expect(d?.mode === "paired" && d.labels).toEqual(["t0", "t1"]);
    expect(pairedColumns([1], 0, 4, [1, 0, 9, 3, 3, -1, 2])).toEqual([0, 1, 3, 2]);
    expect(pairedColumns([], 0, 1)).toEqual([0]); // one column: nothing to join (the draw refuses it)
  });

  it("the pick survives a real save and reopen", async () => {
    await four();
    const s = useApp.getState();
    const text = serializeWorkspace({ ...s, plotWindows: s.windowsForSave() });
    expect(JSON.parse(text).version).toBe(13); // v0.50.0 would drop it and draw two columns
    expect(JSON.stringify(parseWorkspace(text))).toContain('"pairedMore":[2,3]');
  });

  it("direction compares the last column with the first, and the legend counts them", async () => {
    const hook = await four();
    act(() => hook.result.current.setDist2({ pairedDirection: true }));
    await waitFor(() => expect(hook.result.current.draw?.mode === "paired" && hook.result.current.draw.direction).toBe(true));
    const d = hook.result.current.draw;
    const g = d?.mode === "paired" ? pairedGeometry(d.series, d.ci, true, 0) : null;
    expect(g?.directions).toEqual(FOUR.request.data[0].map((u, i) => (FOUR.request.data[3][i] > u ? "up" : FOUR.request.data[3][i] < u ? "down" : "same")));
  });
});
