// Item 51: the Y-axis breaks on the half violin, paired and vertical lollipop plots. Screen <-> export
// parity pinned to `tests/fixtures/wire/stat_value_breaks.json` (Python half:
// `tests/test_stat_value_breaks.py`, which draws the same requests with matplotlib and reads every
// vertex back through `ax.transData`). The real hook is driven on the fixture columns with the plot's
// `yBreaks`; the export request it posts must be the fixture request, and the canvas must put every
// vertex at the fixture's fraction of the broken axis.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { statsRidgeline } from "../../lib/api/statsDist2";
import { breaksApply, valueAxis, valuePosition, valueTicks } from "../../lib/statBreaks";
import { lollipopGeometry, pairedGeometry, sideViolinGeometry, type LollipopGeometry, type PairedGeometry, type SideViolinGeometry } from "../../lib/statDist3";
import type { RidgelineWire } from "../../lib/statRidgeline";
import type { DataStruct, Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { variantNotes } from "./StatDist3Controls";
import { draw, plotRect } from "./statRender";
import { withValueBreaks } from "./statBreakStamp";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));
vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

const here = dirname(fileURLToPath(import.meta.url));
type Axis = { domain: [number, number]; gap: number; lo: number; hi: number; breaks: [number, number][] };
type Req = Record<string, unknown> & { data: number[][]; labels: string[]; dist3: Record<string, unknown> & { breaks: [number, number][] } };
const CASES = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_value_breaks.json"), "utf-8")).cases as {
  lollipopBroken: { request: Req; response: LollipopGeometry extends never ? never : Parameters<typeof lollipopGeometry>[0]; geometry: LollipopGeometry; axis: Axis; ticks: number[]; dots: number[]; whiskers: number[][] };
  pairedBroken: { request: Req; response: Parameters<typeof pairedGeometry>[0]; geometry: PairedGeometry; axis: Axis; ticks: number[]; before: number[]; after: number[]; means: number[][] };
  halfBroken: { request: Req; response: RidgelineWire; geometry: SideViolinGeometry; axis: Axis; ticks: number[]; lines: number[][] };
};
const BREAKS = CASES.lollipopBroken.request.dist3.breaks;

const channels = (labels: string[], cols: number[][]): DataStruct => {
  const rows = Math.max(...cols.map((c) => c.length));
  return {
    time: Array.from({ length: rows }, (_, i) => i),
    values: Array.from({ length: rows }, (_, i) => cols.map((c) => c[i] ?? Number.NaN)),
    labels, units: labels.map(() => ""), metadata: {},
  };
};
const dataset = (id: string, data: DataStruct): Dataset => ({ id, name: `${id}.csv`, data });
const load = (id: string, data: DataStruct) => {
  const init = useApp.getInitialState();
  useApp.setState({ datasets: [dataset(id, data)], activeId: id, statMode: true, statPicks: {}, plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [] });
};
function useWiredStage(yBreaks: readonly (readonly [number, number])[] | null) {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks, yBreaks,
  });
}
const stripPalette = (r: unknown) => {
  const { palette: _p, ...rest } = r as Record<string, unknown>;
  return rest;
};
const exported = async (hook: { result: { current: { exportFigure: (f: string) => Promise<unknown> } } }) => {
  await act(async () => {
    await hook.result.current.exportFigure("svg");
  });
  return vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
};

// ── the canvas painter, recorded ───────────────────────────────────────────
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
      if (k === "stroke" || k === "fill") return () => paths.push(cur);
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
const RECT = plotRect(600, 400, null);
const rowAt = (f: number) => RECT.y + RECT.h - f * RECT.h; // a fraction of the axis -> a canvas row
const closeTo = (a: number[], b: number[]) => {
  expect(a).toHaveLength(b.length);
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9));
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
});

describe("the broken value axis equals the fixture", () => {
  it.each(["lollipopBroken", "pairedBroken", "halfBroken"] as const)("%s: gap, ends, ticks and every vertex's fraction", (name) => {
    const c = CASES[name];
    const ax = valueAxis(c.request.dist3.breaks, c.geometry.y_domain as [number, number])!;
    expect(ax.gap).toBeCloseTo(c.axis.gap, 12);
    expect(ax.lo).toBeCloseTo(c.axis.lo, 12);
    expect(ax.hi).toBeCloseTo(c.axis.hi, 12);
    closeTo(valueTicks(ax), c.ticks);
    expect(valuePosition(ax, c.geometry.y_domain[0])).toBeCloseTo(0, 12);
    expect(valuePosition(ax, c.geometry.y_domain[1])).toBeCloseTo(1, 12);
  });

  it("the TS geometry equals the Python one, so the fractions are of the same vertices", () => {
    const l = CASES.lollipopBroken;
    expect(lollipopGeometry(l.response, false, false).y_domain).toEqual(l.geometry.y_domain);
    const p = CASES.pairedBroken;
    expect(pairedGeometry(p.response, true, false).y_domain).toEqual(p.geometry.y_domain);
    const h = CASES.halfBroken;
    const d = h.request.dist3 as unknown as { slots: number[]; sides: ("left" | "right")[] };
    expect(sideViolinGeometry(h.response, d.slots, d.sides, "half", h.request.data).y_domain).toEqual(h.geometry.y_domain);
  });
});

describe("the stage draws and exports the broken axis", () => {
  async function lollipop(breaks = BREAKS, horizontal = false) {
    const c = CASES.lollipopBroken;
    load("l", channels(c.request.labels, c.request.data));
    const hook = renderHook(() => useWiredStage(breaks));
    act(() => hook.result.current.setMode("lollipop"));
    act(() => hook.result.current.setGroupCol(null));
    act(() => hook.result.current.setDist2({ lollipopWhisker: "sd", lollipopHoriz: horizontal }));
    await waitFor(() => expect(hook.result.current.draw?.mode === "lollipop" && hook.result.current.draw.series.whisker).toBe("sd"));
    return hook;
  }

  it("lollipop: the export request is the fixture request and the dots and whiskers sit at the fixture fractions", async () => {
    const hook = await lollipop();
    expect(stripPalette(await exported(hook))).toEqual(stripPalette(CASES.lollipopBroken.request));
    const { ctx, arcs, paths } = recorder();
    draw(canvas(ctx), host, hook.result.current.draw);
    const c = CASES.lollipopBroken;
    closeTo(arcs.map((a) => a[1]), c.dots.map(rowAt));
    c.whiskers.forEach((w) => {
      const seg = paths.find((p) => p.length === 2 && Math.abs(p[0][1] - rowAt(w[0])) < 1e-6 && Math.abs(p[1][1] - rowAt(w[1])) < 1e-6);
      expect(seg, "whisker").toBeDefined();
    });
  });

  it("paired: the export request is the fixture request and the points sit at the fixture fractions", async () => {
    const c = CASES.pairedBroken;
    load("p", channels(c.request.labels, c.request.data));
    const hook = renderHook(() => useWiredStage(BREAKS));
    act(() => hook.result.current.setMode("paired"));
    act(() => hook.result.current.setValueCol(0));
    act(() => hook.result.current.setHistCols([1]));
    act(() => hook.result.current.setDist2({ pairedCi: true }));
    await waitFor(() => expect(hook.result.current.draw?.mode === "paired" && hook.result.current.draw.ci).toBe(true));
    expect(stripPalette(await exported(hook))).toEqual(stripPalette(c.request));
    const { ctx, arcs } = recorder();
    draw(canvas(ctx), host, hook.result.current.draw);
    closeTo(arcs.map((a) => a[1]), [...c.before, ...c.after].map(rowAt));
  });

  it("half violin: the export request is the fixture request and the outline sits at the fixture fractions", async () => {
    const c = CASES.halfBroken;
    load("h", channels(c.request.labels, c.request.data));
    vi.mocked(statsRidgeline).mockResolvedValue(c.response);
    const hook = renderHook(() => useWiredStage(BREAKS));
    act(() => hook.result.current.setMode("sideviolin"));
    act(() => hook.result.current.setGroupCol(null));
    await waitFor(() => expect(hook.result.current.draw?.mode).toBe("sideviolin"));
    expect(stripPalette(await exported(hook))).toEqual(stripPalette(c.request));
    const { ctx, paths } = recorder();
    draw(canvas(ctx), host, hook.result.current.draw);
    c.lines.forEach((f) => {
      const line = paths.find((p) => p.length === f.length && p.every((pt, i) => Math.abs(pt[1] - rowAt(f[i])) < 1e-6));
      expect(line, "violin outline").toBeDefined();
    });
  });

  it("no breaks: the request carries none and the axis is the plain one", async () => {
    const hook = await lollipop([] as unknown as [number, number][]);
    const spec = (await exported(hook)) as { dist3: Record<string, unknown> };
    expect("breaks" in spec.dist3).toBe(false);
    const { ctx, arcs } = recorder();
    draw(canvas(ctx), host, hook.result.current.draw);
    const g = CASES.lollipopBroken.geometry;
    const lin = (v: number) => RECT.y + RECT.h - ((v - g.y_domain[0]) / (g.y_domain[1] - g.y_domain[0])) * RECT.h;
    closeTo(arcs.map((a) => a[1]), g.dots.map((d) => lin(d[1])));
  });

  it("a horizontal lollipop refuses the break on screen and in the request, by the one predicate", async () => {
    const hook = await lollipop(BREAKS, true);
    await waitFor(() => expect(hook.result.current.draw?.mode === "lollipop" && hook.result.current.draw.horizontal).toBe(true));
    const d = hook.result.current.draw!;
    expect("yBreaks" in d).toBe(false);
    const spec = (await exported(hook)) as { dist3: Record<string, unknown> };
    expect("breaks" in spec.dist3).toBe(false);
    expect(breaksApply("lollipop", true)).toBe(false);
    expect(withValueBreaks(d, BREAKS)).toBe(d); // identity kept
    const st = { mode: "lollipop", facetCol: null, dist2: { lollipopHoriz: true, violinSide: "half", lollipopStat: "mean", lollipopWhisker: "none" }, groupCol: null, rug: undefined, fit: null } as never;
    expect(variantNotes(st, { breaks: false, inset: false, yBreaks: true }).join(" ")).toMatch(/horizontal lollipop/);
    const vertical = { ...(st as object), dist2: { lollipopHoriz: false, lollipopStat: "mean", lollipopWhisker: "none" } } as never;
    expect(variantNotes(vertical, { breaks: false, inset: false, yBreaks: true })).toEqual([]);
  });
});
