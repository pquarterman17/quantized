// F-255..F-264 histogram series (wave 36 hist-series): the shared binning rule, pinned to
// `tests/fixtures/wire/hist_series.json` (its Python half: tests/test_hist_series.py), the payload it makes
// for uPlot and the bar paths it draws. Heights in the fixture are hand-counted.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { histBars, histCounts, histEdges, histNote, histPaths, histReasons, histSpec, withHistograms } from "./histSeries";
import { blocksDecimation, usesMarks } from "./marksLoader";
import type { PlotPayload } from "./plotdata";
import type { HistBins, SeriesStyle } from "./seriesStyleTypes";

interface Case {
  name: string;
  spec: Record<string, unknown>;
  values?: (number | null)[];
  edges?: number[];
  refused?: string;
  invalid?: string;
  count?: number[];
  probability?: number[];
  density?: number[];
}
const here = dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/hist_series.json"), "utf-8")) as {
  values: (number | null)[];
  cases: Case[];
  notes: Record<string, string>;
  plots: { name: string; series: { hist: unknown; values: number[] }[]; reasons: (string | null)[] }[];
  clip: { case: string; edges: number[]; count: number[]; axes: { name: string; x_lim: number[]; visible: number[][]; heights: number[] }[] };
};
const near = (got: number[], want: number[]) => {
  expect(got).toHaveLength(want.length);
  got.forEach((g, i) => expect(g).toBeCloseTo(want[i], 12));
};

describe.each(fx.cases)("the rule: $name", (c) => {
  const values = c.values ?? fx.values;
  it("matches the fixture", () => {
    const spec = histSpec(c.spec);
    if (c.invalid) return expect(spec).toBe(c.invalid);
    expect(typeof spec).toBe("object");
    near(histEdges(spec as HistBins) as number[], c.edges!);
    if (c.refused) return expect(histCounts(values, spec as HistBins)).toBe(c.refused);
    for (const norm of ["count", "probability", "density"] as const) {
      const got = histCounts(values, { ...(spec as HistBins), norm }) as { edges: number[]; heights: number[] };
      near(got.edges, c.edges!);
      near(got.heights, c[norm]!);
    }
  });
});

describe("the plot rule and the note", () => {
  it.each(fx.plots)("$name", (p) => {
    expect(histReasons(p.series.map((s) => s.values), p.series.map((s) => s.hist))).toEqual(p.reasons);
  });
  it("says one sentence per refused series", () => {
    for (const [reason, note] of Object.entries(fx.notes)) expect(histNote("A", reason)).toBe(note);
  });
});

const spec: HistBins = { begin: -30, end: 80, width: 20, closed: "left", lastBin: "full" };
const style = (h: HistBins | undefined): SeriesStyle => ({ hist: h });
const payload = (cols: (number | null)[][]): PlotPayload =>
  ({
    data: [cols[0].map((_, r) => r), ...cols],
    series: cols.map((_, i) => ({ label: "ABC"[i], unit: "" })),
    xLabel: "x",
    xUnit: "",
    rowIds: [0],
    decimated: true,
  }) as unknown as PlotPayload;

describe("withHistograms: the payload uPlot draws", () => {
  it("makes X the bin edges and each series its heights, with a 0 on the last edge", () => {
    const out = withHistograms(payload([[-30, 10, 85], [0, 0, 50]]), [0, 1], { 0: style(spec), 1: style({ ...spec, closed: "right" }) });
    near(out.data[0] as number[], [-30, -10, 10, 30, 50, 70, 90]);
    expect(out.data[1]).toEqual([1, 0, 1, 0, 0, 1, 0]);
    expect(out.data[2]).toEqual([0, 2, 0, 1, 0, 0, 0]);
    expect(out.rowIds).toBeUndefined();
    expect(out.decimated).toBe(false);
  });
  it("is the same object when no series is a histogram", () => {
    const p = payload([[1, 2]]);
    expect(withHistograms(p, [0], { 0: {} })).toBe(p);
  });
  it("draws nothing for a refused column (a value outside the edges) and keeps the rows", () => {
    const p = payload([[1, 200]]);
    const out = withHistograms(p, [0], { 0: style(spec) });
    expect(out.data[1]).toEqual([null, null]);
    expect(out.data[0]).toBe(p.data[0]);
  });
  it("refuses a histogram beside a line series", () => {
    const out = withHistograms(payload([[1, 2], [3, 4]]), [0, 1], { 0: style(spec), 1: {} });
    expect(out.data[1]).toEqual([null, null]);
    expect(out.data[2]).toEqual([3, 4]);
  });
  it("blanks series after the plotted ones (overlays are rows of the old X)", () => {
    const out = withHistograms(payload([[1, 2], [9, 9]]), [0], { 0: style(spec) });
    expect(out.data[2]).toEqual(Array.from({ length: 7 }, () => null));
  });
});

describe("histPaths and the style plumbing", () => {
  class FakePath {
    rects: number[][] = [];
    rect(...r: number[]) {
      this.rects.push(r);
    }
  }
  it("draws edge-to-edge bars from zero, one per bin, and none for a missing height", () => {
    const g = globalThis as unknown as { Path2D: unknown };
    const saved = g.Path2D;
    g.Path2D = FakePath;
    try {
      const u = {
        data: [[0, 10, 20, 30], [3, null, 5, 0]],
        series: [{}, { scale: "y" }],
        scales: { y: { min: -1 } },
        valToPos: (v: number, s: string) => (s === "x" ? v : 100 - v),
      };
      const out = (histPaths as unknown as (...a: unknown[]) => { stroke: FakePath })(u, 1, 0, 3);
      expect(out.stroke.rects).toEqual([[0, 97, 10, 3], [20, 95, 10, 5]]);
    } finally {
      g.Path2D = saved;
    }
  });
  it("loads the marks chunk, blocks decimation, and says bars", () => {
    expect(usesMarks({ hist: spec })).toBe(true);
    expect(blocksDecimation([{ hist: spec }], 10)).toBe(true);
    expect(histBars([{ hist: spec }, undefined])[0]).toMatchObject({ bars: true, hist: spec });
    const plain = [undefined];
    expect(histBars(plain)).toBe(plain);
  });
});

describe("the series builder", () => {
  it("gives a histogram series the edge-to-edge path builder, not the gap-based bar paths", async () => {
    const { loadMarks, marks } = await import("./marksLoader");
    const { buildOpts } = await import("./uplotOpts");
    await loadMarks();
    const p = withHistograms(payload([[-30, 10, 50]]), [0], { 0: style(spec) });
    const styles = histBars([style(spec)]) as SeriesStyle[];
    const opts = buildOpts(p, { width: 600, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: () => undefined, seriesStyles: styles } as never);
    expect((opts.series?.[1] as { paths?: unknown }).paths).toBe(marks()!.histPaths);
  });
});

describe("the refusal is said, not silent", () => {
  it("puts the one sentence on the status line", async () => {
    const { useApp } = await import("../store/useApp");
    withHistograms(payload([[1, 200]]), [0], { 0: style(spec) });
    await Promise.resolve();
    expect(useApp.getState().status).toBe("Histogram of A: 1 value outside the bins (-30 to 90); not drawn");
  });
});

describe.each(fx.clip.axes)("a layer axis clips the full bins (F-266): $name", (axis) => {
  class RectPath {
    rects: number[][] = [];
    rect(...r: number[]) {
      this.rects.push(r);
    }
  }
  it("draws the fixture's visible spans and heights, the last bar cut at the axis or not at all", () => {
    const c = fx.cases.find((k) => k.name === fx.clip.case)!;
    const got = histCounts(c.values ?? fx.values, histSpec(c.spec) as HistBins) as { edges: number[]; heights: number[] };
    near(got.edges, fx.clip.edges);
    near(got.heights, fx.clip.count);
    const g = globalThis as unknown as { Path2D: unknown };
    const saved = g.Path2D;
    g.Path2D = RectPath;
    try {
      // 1 px per unit, x axis from x_lim[0] to x_lim[1] at px 0..(range); heights drawn 1 px per count
      const [lo, hi] = axis.x_lim;
      const u = {
        data: [got.edges, [...got.heights, 0]],
        series: [{}, { scale: "y" }],
        scales: { x: { min: lo, max: hi }, y: { min: 0 } },
        valToPos: (v: number, s: string) => (s === "x" ? v - lo : 100 - v),
      };
      const out = (histPaths as unknown as (...a: unknown[]) => { stroke: RectPath })(u, 1, 0, got.edges.length - 1);
      const spans = out.stroke.rects.map(([x, , w]) => [x + lo, x + lo + w]);
      expect(spans).toEqual(axis.visible);
      expect(out.stroke.rects.map(([, , , h]) => h)).toEqual(axis.heights);
    } finally {
      g.Path2D = saved;
    }
  });
});
