// Item 51 (stat-brk2): the Y-axis break of a split histogram. Screen <-> export parity pinned to
// `tests/fixtures/wire/stat_hist_breaks.json` (Python half: `tests/test_stat_hist_breaks.py`, which
// draws the same requests with matplotlib and reads every bar top back through `ax.transData`).
// The real hook is driven on the fixture's group columns with the plot's `yBreaks`; the export
// request it posts must be the fixture request, and the canvas must put every bar top at the
// fraction of the broken axis the DEFINITION gives (the kept coordinate plus the gap).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsHistogram, statsHistogramMulti } from "../../lib/api";
import { exportStatplotFigure } from "../../lib/api/figures";
import { breaksApply, histogramTops, valueAxis } from "../../lib/statBreaks";
import { stackGeometry } from "../../lib/statDist3";
import type { DataStruct, Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { variantNotes } from "./StatDist3Controls";
import { withValueBreaks } from "./statBreakStamp";
import { draw, plotRect } from "./statRender";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  statsHistogramMulti: vi.fn(),
  statsHistogram: vi.fn(),
}));
vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

const here = dirname(fileURLToPath(import.meta.url));
type Case = {
  request: { data: number[][]; labels: string[]; dist3: { type: string; stack: boolean; percent?: boolean; breaks: [number, number][] } };
  response: { edges: number[]; series: { counts: number[] }[] };
  domain: [number, number];
  count: number;
  note: string;
  tops: number[];
};
const CASES = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_hist_breaks.json"), "utf-8")).cases as Record<"histOverlay" | "histStack" | "histPercent", Case>;
const NAMES = ["histOverlay", "histStack", "histPercent"] as const;

const nan = Number.NaN;
const stripPalette = (r: unknown) => {
  const { palette: _p, ...rest } = r as Record<string, unknown>;
  return rest;
};
function channels(labels: string[], cols: number[][]): DataStruct {
  const rows = Math.max(...cols.map((c) => c.length));
  return { time: Array.from({ length: rows }, (_, i) => i), values: Array.from({ length: rows }, (_, i) => cols.map((c) => c[i] ?? nan)), labels, units: labels.map(() => ""), metadata: {} };
}
const dataset = (id: string, data: DataStruct): Dataset => ({ id, name: `${id}.csv`, data });

function useWiredStage(yBreaks: readonly (readonly [number, number])[] | null) {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks, yBreaks,
  });
}
async function split(name: (typeof NAMES)[number], yBreaks: readonly (readonly [number, number])[] | null) {
  const c = CASES[name];
  const code = c.request.data.flatMap((g, i) => g.map(() => i + 1));
  const val = c.request.data.flat();
  const init = useApp.getInitialState();
  useApp.setState({ datasets: [dataset("h", channels(["lot", "value"], [code, val]))], activeId: "h", statMode: true, statPicks: {}, plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [] });
  vi.mocked(statsHistogramMulti).mockResolvedValue({ ...c.response, n_bins: 0 } as never);
  const hook = renderHook(() => useWiredStage(yBreaks));
  act(() => hook.result.current.setMode("histogram"));
  act(() => hook.result.current.setValueCol(1));
  act(() => hook.result.current.setGroupCol(0));
  act(() => hook.result.current.setBins("sturges"));
  act(() => hook.result.current.setDist2({ histSplit: true, histStack: c.request.dist3.stack, histPercent: !!c.request.dist3.percent }));
  await waitFor(() => expect(hook.result.current.draw?.mode === "histogram" && !!hook.result.current.draw.values).toBe(true));
  return hook;
}
const exported = async (hook: { result: { current: { exportFigure: (f: string) => Promise<unknown> } } }) => {
  await act(async () => {
    await hook.result.current.exportFigure("svg");
  });
  return vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
};

function recorder() {
  const bars: [number, number, number, number][] = [];
  const texts: string[] = [];
  const noop = () => {};
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, k: string) {
      if (k === "fillRect") return (x: number, y: number, w: number, h: number) => { if (w > 12) bars.push([x, y, w, h]); };
      if (k === "fillText") return (t: string) => texts.push(t);
      return noop;
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, bars, texts };
}
const paint = (data: Parameters<typeof draw>[2]) => {
  const r = recorder();
  draw({ getContext: () => r.ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400 } as HTMLElement, data);
  return r;
};
const RECT = plotRect(600, 400, null);
const rowAt = (f: number) => RECT.y + RECT.h - f * RECT.h;

/** The definition: slide every value down by the stretches elided below it, add the gap for each
 *  break passed (linearly across a break), take the fraction of the whole axis. */
function fraction(v: number, breaks: [number, number][], gap: number, d0: number, d1: number) {
  const pos = (x: number) => breaks.reduce((o, [lo, hi]) => o - Math.min(Math.max(x - lo, 0), hi - lo) + gap * Math.min(Math.max((x - lo) / (hi - lo), 0), 1), x);
  return (pos(v) - pos(d0)) / (pos(d1) - pos(d0));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
});

describe.each(NAMES)("%s", (name) => {
  const c = CASES[name];
  const [d0, d1] = c.domain;
  const breaks = c.request.dist3.breaks;

  it("exports the fixture request", async () => {
    const hook = await split(name, breaks);
    expect(stripPalette(await exported(hook))).toEqual(stripPalette(c.request));
  });

  it("the canvas puts every bar top at the definition's fraction and names the cut values", async () => {
    const hook = await split(name, breaks);
    const { bars, texts } = paint(hook.result.current.draw);
    const kept = d1 - d0 - breaks.reduce((s, [lo, hi]) => s + hi - lo, 0);
    const want = c.tops.map((t) => rowAt(fraction(t, breaks, 0.04 * kept, d0, d1)));
    expect(bars).toHaveLength(want.length);
    bars.forEach((b, i) => expect(b[1]).toBeCloseTo(want[i], 6));
    expect(texts).toContain(c.note);
    expect(texts).toContain(name === "histPercent" ? "percent" : "count");
  });

  it("the TS tops and axis equal the fixture", async () => {
    const hook = await split(name, breaks);
    const d = hook.result.current.draw;
    if (d?.mode !== "histogram" || !d.series) throw new Error("no draw");
    const sets = d.series;
    const tops = histogramTops(sets, d.stack ? stackGeometry(d.edges, sets.map((s) => s.counts), !!d.percent).bars : null);
    tops.forEach((t, i) => expect(t).toBeCloseTo(c.tops[i], 9));
    expect(tops.filter((t) => breaks.some(([lo, hi]) => lo < t && t < hi))).toHaveLength(c.count);
    expect(valueAxis(breaks, c.domain)!.domain).toEqual(c.domain);
  });

  it("without breaks the request carries none, the axis is plain and nothing is noted", async () => {
    const hook = await split(name, null);
    const spec = (await exported(hook)) as { dist3?: Record<string, unknown> };
    expect(spec.dist3 && "breaks" in spec.dist3).toBeFalsy();
    const { texts } = paint(hook.result.current.draw);
    expect(texts.some((t) => t.includes("elided stretch"))).toBe(false);
  });
});

describe("the refusal is one predicate", () => {
  it("a lone histogram breaks unless a fit makes its axis a density: no stamp then, no request breaks", () => {
    expect(breaksApply("histogram", false, 1)).toBe(true);
    expect(breaksApply("histogram", false, 1, true)).toBe(false);
    expect(breaksApply("histogram", false, 2, true)).toBe(true);
    expect(breaksApply("histogram", false, 0)).toBe(false);
    vi.mocked(statsHistogram).mockResolvedValue({ edges: [0, 1, 2], counts: [1, 2], density: false } as never);
    const lone = { mode: "histogram" as const, edges: [0, 1, 2], counts: [1, 2], density: false, valueLabel: "v" };
    expect(withValueBreaks(lone, [[0.5, 1.5]])).toHaveProperty("yBreaks", [[0.5, 1.5]]);
    const fitted = { ...lone, density: true, fit: { x: [0, 1], pdf: [1, 1], dist: "norm" } };
    expect(withValueBreaks(fitted, [[0.5, 1.5]])).toBe(fitted); // identity kept
    const two = { ...lone, series: [{ label: "a", counts: [1, 2] }, { label: "b", counts: [2, 1] }] };
    expect(withValueBreaks(two, [[0.5, 1.5]])).toHaveProperty("yBreaks", [[0.5, 1.5]]);
  });

  it("the controls say nothing for a drawn split histogram and name a facet grid", () => {
    const st = (facetCol: number | null) => ({ mode: "histogram", facetCol, dist2: { histSplit: true, histStack: false, histPercent: false }, groupCol: 0, rug: undefined, fit: null }) as never;
    expect(variantNotes(st(null), { breaks: false, inset: false, yBreaks: true })).toEqual([]);
    expect(variantNotes(st(1), { breaks: false, inset: false, yBreaks: true }).join(" ")).toMatch(/facet grid/);
  });
});
