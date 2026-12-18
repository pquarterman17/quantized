import { describe, expect, it, vi } from "vitest";

import {
  applyWaterfall,
  buildColumns,
  categoricalXPayload,
  clampPlottedRange,
  composeDisplayPayload,
  defaultDenseChannels,
  dropTrailingEmptyRows,
  effectiveChannels,
  fetchPlot,
  highlightSelectedPayload,
  maskExcludedPayload,
  rowsInXRange,
  withBaselineOverlay,
  withDerivOverlay,
  withFitOverlay,
  withPeakOverlay,
  type PlotPayload,
} from "./plotdata";
import { makeDemoDataset } from "./demo";
import { peakOverlayArray, primaryChannel } from "./plotdataExtras";
import type { DataStruct } from "./types";
import { SINGLE_X } from "../test/overlayBinding";

const plotSeriesMock = vi.fn();
vi.mock("./api", () => ({
  plotSeries: (req: unknown, signal?: AbortSignal) => plotSeriesMock(req, signal),
}));

describe("buildColumns", () => {
  it("packs x + each channel as aligned columns", () => {
    const ds: DataStruct = {
      time: [0, 1, 2],
      values: [
        [10, 100],
        [20, 200],
        [30, 300],
      ],
      labels: ["A", "B"],
      units: ["V", "A"],
      metadata: { x_column_name: "T", x_column_unit: "s" },
    };
    const p = buildColumns(ds);
    expect(p.data).toEqual([
      [0, 1, 2],
      [10, 20, 30],
      [100, 200, 300],
    ]);
    expect(p.series).toEqual([
      { label: "A", unit: "V", axis: 0 },
      { label: "B", unit: "A", axis: 0 },
    ]);
    expect(p.xLabel).toBe("T");
    expect(p.xUnit).toBe("s");
  });

  it("prefers the Origin long name over the column letter for the x-axis", () => {
    const ds: DataStruct = {
      time: [10, 20, 30],
      values: [[1], [2], [3]],
      labels: ["Intensity"],
      units: ["arb. units"],
      metadata: { x_column_long: "Theta", x_column_name: "A", x_column_unit: "Degrees" },
    };
    const p = buildColumns(ds);
    expect(p.xLabel).toBe("Theta"); // Origin shows the long name, not the letter "A"
    expect(p.xUnit).toBe("Degrees");
  });

  it("falls back to the column letter when no long name is present", () => {
    const ds: DataStruct = {
      time: [10, 20, 30],
      values: [[1], [2], [3]],
      labels: ["Intensity"],
      units: ["arb. units"],
      metadata: { x_column_name: "A", x_column_unit: "Degrees" },
    };
    expect(buildColumns(ds).xLabel).toBe("A");
  });

  it("tags y2Keys channels with axis 1 (offline dual-Y)", () => {
    const ds: DataStruct = {
      time: [0, 1],
      values: [
        [10, 100],
        [20, 200],
      ],
      labels: ["A", "B"],
      units: ["V", "A"],
      metadata: {},
    };
    const p = buildColumns(ds, [1]);
    expect(p.series.map((s) => s.axis)).toEqual([0, 1]);
  });

  // BUG-001 automated-test checklist item 2: the composed payload itself --
  // what PlotViewport actually draws -- must carry only the measured series;
  // uncertainty/resolution must never surface as ordinary plotted series with
  // their own legend entries. `yChannels` is left `null` (the untouched,
  // freshly-imported default) so this exercises the exact path a real import
  // takes: `buildColumns` -> `defaultDenseChannels` -> the parser's
  // `default_value_channels` hint.
  it("BUG-001: uncertainty and resolution never appear as their own series in the default payload", () => {
    const refl: DataStruct = {
      time: [0.01, 0.02, 0.03],
      values: [
        [100, 5, 0.001],
        [90, 4.5, 0.001],
        [80, 4, 0.001],
      ],
      labels: ["Intensity", "uncertainty", "resolution"],
      units: ["counts", "counts", "1/Ang"],
      metadata: { default_value_channels: [0] },
    };
    const p = buildColumns(refl);
    expect(p.series).toEqual([{ label: "Intensity", unit: "counts", axis: 0 }]);
    expect(p.series.map((s) => s.label)).not.toContain("uncertainty");
    expect(p.series.map((s) => s.label)).not.toContain("resolution");
    // The x + one Y column, nothing else -- no stray uncertainty/resolution
    // columns snuck into the aligned data either.
    expect(p.data).toHaveLength(2);
  });

  it("maps non-finite values to null", () => {
    const ds: DataStruct = {
      time: [0, NaN, 2],
      values: [[1], [2], [Infinity]],
      labels: ["y"],
      units: [""],
      metadata: {},
    };
    const p = buildColumns(ds);
    expect(p.data[0]).toEqual([0, null, 2]);
    expect(p.data[1]).toEqual([1, 2, null]);
  });

  // LIBRARY_WORKBOOK_UX_PLAN "never hide an automatic correction inside
  // display-only plot state": the non-finite -> null mapping above is a
  // PRESENTATION decision (uPlot can't draw a NaN/Infinity point, so it's
  // left as a gap) — not a correction to the user's data. The dividing line
  // is whether the DATA layer's own DataStruct is touched. It must not be:
  // this locks that the source `ds` a caller hands in survives buildColumns
  // byte-identical (still NaN/Infinity), so a reader of `ds.time`/`ds.values`
  // anywhere else (the worksheet grid, an export, a formula) sees the real
  // value — only the PLOT's own derived payload gets the null gap.
  it("never mutates the source DataStruct — the null gap lives only in the plot's OWN payload", () => {
    const ds: DataStruct = {
      time: [0, NaN, 2],
      values: [[1], [2], [Infinity]],
      labels: ["y"],
      units: [""],
      metadata: {},
    };
    const before = structuredClone(ds);
    buildColumns(ds);
    expect(ds).toEqual(before); // byte-identical: NaN/Infinity survive untouched
    expect(Number.isNaN(ds.time[1])).toBe(true);
    expect(ds.values[2][0]).toBe(Infinity);
  });

  it("handles the demo dataset", () => {
    const p = buildColumns(makeDemoDataset());
    expect(p.data).toHaveLength(2); // x + 1 channel
    expect(p.data[0]).toHaveLength(201);
    expect(p.series[0].label).toBe("Moment");
  });

  // LIBRARY_WORKBOOK_UX_PLAN "Required column-role inference" — "Preserved
  // acquisition order and non-monotonic X data": Quick Plot and the Quick
  // Figure Builder both render through this SAME function (see
  // `usePlotPayload.errorRoles.test.ts`'s `fetchPlot` mock, which delegates
  // to this exact `buildColumns`), so a hysteresis-loop-style, non-ascending
  // X column must come out in its original row order, never sorted —
  // sorting would silently redraw a loop as a monotonic line.
  it("preserves original row order for a non-monotonic (hysteresis-style) X column — never sorts", () => {
    const ds: DataStruct = {
      time: [0, 1, 2, 3, 4], // ignored once xKey selects channel 0
      values: [
        [1, 10],
        [3, 11],
        [-2, 12], // acquisition order, deliberately non-ascending
        [5, 13],
        [0, 14],
      ],
      labels: ["Field", "Moment"],
      units: ["Oe", "emu"],
      metadata: {},
    };
    const p = buildColumns(ds, null, 0, [1]); // x = the non-monotonic "Field" column
    expect(p.data[0]).toEqual([1, 3, -2, 5, 0]); // untouched acquisition order, not ascending
    expect(p.data[1]).toEqual([10, 11, 12, 13, 14]); // Moment stays paired to its own row
  });

  it("uses a value channel as the x-axis when xKey is set (M-vs-H)", () => {
    const ds: DataStruct = {
      time: [0, 1, 2], // time, ignored when xKey is set
      values: [
        [10, 100],
        [20, 200],
        [30, 300],
      ],
      labels: ["M", "H"],
      units: ["emu", "Oe"],
      metadata: { x_column_name: "T", x_column_unit: "s" },
    };
    const p = buildColumns(ds, null, 1); // x = channel 1 (H)
    expect(p.data[0]).toEqual([100, 200, 300]); // x is the H column
    expect(p.xLabel).toBe("H");
    expect(p.xUnit).toBe("Oe");
    // The x channel is excluded from the plotted series (no H-vs-H line).
    expect(p.series).toEqual([{ label: "M", unit: "emu", axis: 0 }]);
    expect(p.data[1]).toEqual([10, 20, 30]);
  });

  it("honors an explicit yChannels list alongside xKey", () => {
    const ds: DataStruct = {
      time: [0, 1],
      values: [
        [1, 2, 3],
        [4, 5, 6],
      ],
      labels: ["A", "B", "C"],
      units: ["", "", ""],
      metadata: {},
    };
    const p = buildColumns(ds, null, 0, [2]); // x = A, plot only C
    expect(p.series.map((s) => s.label)).toEqual(["C"]);
    expect(p.data[0]).toEqual([1, 4]); // A as x
    expect(p.data[1]).toEqual([3, 6]); // C as y
  });
});

describe("effectiveChannels", () => {
  const ds: DataStruct = {
    time: [0, 1],
    values: [
      [1, 2, 3],
      [4, 5, 6],
    ],
    labels: ["A", "B", "C"],
    units: ["", "", ""],
    metadata: {},
  };

  it("returns all channels when nothing is selected and x = time", () => {
    expect(effectiveChannels(ds, null, null)).toEqual([0, 1, 2]);
  });

  it("excludes the x-axis channel (can't plot a channel against itself)", () => {
    expect(effectiveChannels(ds, null, 1)).toEqual([0, 2]);
  });

  it("intersects the y selection with the x exclusion", () => {
    expect(effectiveChannels(ds, [1, 2], 2)).toEqual([1]);
  });

  it("excludes channels carrying a non-data role (label/ignore)", () => {
    expect(effectiveChannels(ds, null, null, { 1: "label" })).toEqual([0, 2]);
    expect(effectiveChannels(ds, null, null, { 0: "ignore", 2: "label" })).toEqual([1]);
  });

  it("combines the x exclusion and role exclusion", () => {
    expect(effectiveChannels(ds, null, 0, { 1: "ignore" })).toEqual([2]);
  });

  it("applies an explicit draw order over the filtered channels", () => {
    expect(effectiveChannels(ds, null, null, undefined, [2, 0, 1])).toEqual([2, 0, 1]);
  });

  it("appends channels missing from the order in their natural position", () => {
    // only channel 2 listed → it leads, then 0,1 keep their natural order.
    expect(effectiveChannels(ds, null, null, undefined, [2])).toEqual([2, 0, 1]);
  });

  it("ignores order entries that are not currently plotted (x-excluded)", () => {
    // x = channel 0; order names it but it's excluded → 2 then 1.
    expect(effectiveChannels(ds, null, 0, undefined, [0, 2, 1])).toEqual([2, 1]);
  });
});

describe("defaultDenseChannels / primaryChannel (NaN-sparse default selection)", () => {
  // Shaped like a Quantum Design magnetometry file: field (x) sweeps densely,
  // "Moment" is populated on every row, but an auxiliary column (e.g. an
  // AC-susceptibility or std-err channel only meaningful during a different
  // measurement sub-mode) is NaN on all but one row. Bug: the main plot used
  // to default to "every channel" (yKeys=null), so this single stray point
  // entered uPlot's shared y-axis autoscale and squashed the real Moment
  // curve down to invisibility — "mostly empty, one point visible" — even
  // though the Library thumbnail (hardcoded to channel 0) rendered fine.
  const N = 200;
  const field = Array.from({ length: N }, (_, i) => -1000 + (2000 * i) / (N - 1));
  const sparseCol = Array.from({ length: N }, (_, i) => (i === 100 ? 42 : NaN));
  const momentCol = Array.from({ length: N }, (_, i) => Math.sin(i / 10) * 1e-3);
  const ds: DataStruct = {
    time: field,
    values: sparseCol.map((s, i) => [s, momentCol[i]]),
    labels: ["M. Std. Err.", "Moment"],
    units: ["emu", "emu"],
    metadata: { x_column_name: "Magnetic Field", x_column_unit: "Oe" },
  };

  it("excludes the NaN-sparse channel from the default (yKeys=null) set", () => {
    expect(defaultDenseChannels(ds)).toEqual([1]);
    expect(effectiveChannels(ds, null, null)).toEqual([1]);
  });

  it("primaryChannel picks the dense channel even though it isn't index 0", () => {
    expect(primaryChannel(ds)).toBe(1);
  });

  it("buildColumns' offline default matches the dense-only selection", () => {
    const p = buildColumns(ds);
    expect(p.series).toEqual([{ label: "Moment", unit: "emu", axis: 0 }]);
    expect(p.data).toHaveLength(2); // x + the one dense channel
    expect(p.data[1]).toEqual(momentCol);
  });

  it("still honors an explicit yKeys that names the sparse channel", () => {
    // A deliberate user choice is never second-guessed by the density filter.
    expect(effectiveChannels(ds, [0, 1], null)).toEqual([0, 1]);
  });

  it("falls back to every candidate when none are meaningfully denser than the rest", () => {
    const flat: DataStruct = {
      time: [0, 1, 2, 3],
      values: [
        [1, NaN],
        [NaN, 2],
        [3, NaN],
        [NaN, 4],
      ],
      labels: ["A", "B"],
      units: ["", ""],
      metadata: {},
    };
    // Both channels are equally (50%) sparse — no channel is "the densest by
    // a wide margin", so nothing is hidden (better a cluttered plot than an
    // arbitrarily empty one).
    expect(defaultDenseChannels(flat)).toEqual([0, 1]);
  });

  it("honors a parser default_value_channels hint over the density heuristic", () => {
    // Reflectometry .dat: every column is dense, but the parser hints that only
    // R (1) and theory (3) should plot by default (dQ/dR/fresnel stay off).
    const row = [1, 1, 1, 1, 1];
    const refl: DataStruct = {
      time: [0.01, 0.02, 0.03],
      values: [row, row, row],
      labels: ["dQ", "R", "dR", "theory", "fresnel"],
      units: ["1/A", "", "", "", ""],
      metadata: { default_value_channels: [1, 3] },
    };
    expect(defaultDenseChannels(refl)).toEqual([1, 3]);
  });

  // BUGS_AND_ISSUES BUG-001, automated-test checklist items 1 & 2: an NCNR
  // reductus `.refl` import declares its own `default_value_channels`
  // (`quantized.io.ncnr._refl_role_metadata`), and honoring it is what keeps
  // the uncertainty/resolution columns from being drawn as their own curves.
  // Every channel here is EQUALLY dense (no NaN-sparsity to exclude anything
  // on its own), so this pins that the hint -- not the density heuristic --
  // is what selects only the measured channel.
  it("BUG-001: an NCNR .refl import selects only the measured channel by default", () => {
    const refl: DataStruct = {
      time: [0.01, 0.02, 0.03],
      values: [
        [100, 5, 0.001],
        [90, 4.5, 0.001],
        [80, 4, 0.001],
      ],
      labels: ["Intensity", "uncertainty", "resolution"],
      units: ["counts", "counts", "1/Ang"],
      metadata: { default_value_channels: [0] },
    };
    expect(defaultDenseChannels(refl)).toEqual([0]);
  });

  it("ignores an out-of-range hint and falls back to the heuristic", () => {
    const ds2: DataStruct = {
      time: [0, 1, 2],
      values: [
        [1, 2],
        [1, 2],
        [1, 2],
      ],
      labels: ["A", "B"],
      units: ["", ""],
      metadata: { default_value_channels: [9, 9] },
    };
    expect(defaultDenseChannels(ds2)).toEqual([0, 1]);
  });

  // P3.4 (docs/performance_envelope.md finding 11): defaultDenseChannels now
  // caches its density scan per `(ds.values, xKey)` (ChannelsCard called it
  // unmemoized on every Inspector render; at 1M rows that O(channels x rows)
  // scan measured several hundred ms per call). These tests pin correctness,
  // not just speed.
  it("repeated calls with the same (values, xKey) return the same, correct result", () => {
    expect(defaultDenseChannels(ds)).toEqual([1]);
    expect(defaultDenseChannels(ds)).toEqual([1]); // cache hit, not stale
  });

  it("caches xKey=null and a real xKey independently on the same dataset", () => {
    const withXKey: DataStruct = {
      ...ds,
      values: ds.values.map((row) => [...row, row[1]]), // channel 2 mirrors Moment
      labels: [...ds.labels, "Moment2"],
      units: [...ds.units, "emu"],
    };
    const byTime = defaultDenseChannels(withXKey, null);
    const byChannel1 = defaultDenseChannels(withXKey, 1);
    expect(byTime).toEqual([1, 2]); // sparse col excluded either way
    expect(byChannel1).toEqual([2]); // channel 1 itself is now the x-axis, excluded from candidates
    // Re-fetch both — neither cache entry clobbered the other.
    expect(defaultDenseChannels(withXKey, null)).toEqual(byTime);
    expect(defaultDenseChannels(withXKey, 1)).toEqual(byChannel1);
  });

  it("two DataStructs with different values arrays never cross-contaminate the cache", () => {
    const other: DataStruct = {
      time: [0, 1, 2, 3],
      values: [
        [1, 10],
        [2, 20],
        [3, 30],
        [4, 40],
      ],
      labels: ["A", "B"],
      units: ["", ""],
      metadata: {},
    };
    expect(defaultDenseChannels(ds)).toEqual([1]); // primes ds's own cache entry
    expect(defaultDenseChannels(other)).toEqual([0, 1]); // unrelated dataset, both dense
    expect(defaultDenseChannels(ds)).toEqual([1]); // ds's answer is unaffected
  });
});

describe("withFitOverlay", () => {
  it("names a Curve Fit curve in the legend", () => {
    const b = { data: [[1, 2, 3], [10, 20, 30]], series: [{ label: "y", unit: "" }], xLabel: "x", xUnit: "" } as never;
    const p = withFitOverlay(b, { datasetId: "d1", binding: SINGLE_X, y: [11, 21, 31], curveFit: true, name: "fit: ExpDec1" }, "d1");
    expect(p.series[1]).toMatchObject({ label: "fit", legend: "fit: ExpDec1", fit: true });
  });
  const base: PlotPayload = {
    data: [
      [0, 1, 2],
      [10, 20, 30],
    ],
    series: [{ label: "y", unit: "V" }],
    xLabel: "x",
    xUnit: "s",
  };

  it("appends the fit series when datasetId + length match", () => {
    const p = withFitOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [11, 21, 31] }, "d1");
    expect(p.data).toHaveLength(3);
    expect(p.data[2]).toEqual([11, 21, 31]);
    expect(p.series[1]).toEqual({ label: "fit", unit: "", overlay: true });
  });

  it("is a no-op when the overlay belongs to another dataset", () => {
    const p = withFitOverlay(base, { datasetId: "other", binding: SINGLE_X, y: [11, 21, 31] }, "d1");
    expect(p).toBe(base);
  });

  it("is a no-op when the point count mismatches", () => {
    const p = withFitOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [11, 21] }, "d1");
    expect(p).toBe(base);
  });

  it("is a no-op when there is no overlay", () => {
    expect(withFitOverlay(base, null, "d1")).toBe(base);
  });

  // Audit #9: the Curve Fit band rides on the overlay and is drawn with it.
  it("appends the band edges after the curve, each pointing back at it", () => {
    const band = [
      { label: "95% CI low", y: [10, 20, 30] },
      { label: "95% CI high", y: [12, 22, 32] },
      { label: "95% PI low", y: [9, 19, 29] },
      { label: "95% PI high", y: [13, 23, 33] },
    ];
    const p = withFitOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [11, 21, 31], band }, "d1");
    expect(p.data.slice(2)).toEqual([[11, 21, 31], ...band.map((e) => e.y)]);
    expect(p.series.slice(1)).toEqual([
      { label: "fit", unit: "", overlay: true },
      { label: "95% CI low", unit: "", band: 1 },
      { label: "95% CI high", unit: "", band: 2 },
      { label: "95% PI low", unit: "", band: 3 },
      { label: "95% PI high", unit: "", band: 4 },
    ]);
    const ci = withFitOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [11, 21, 31], band: band.slice(0, 2).map((e) => ({ ...e, label: e.label.replace("95", "90") })) }, "d1");
    expect(ci.series.map((x) => x.label)).toEqual(["y", "fit", "90% CI low", "90% CI high"]);
  });

  it("draws the curve without its band when a band edge cannot align", () => {
    const p = withFitOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [11, 21, 31], band: [{ label: "lo", y: [1] }, { label: "hi", y: [1, 2, 3] }] }, "d1");
    expect(p.series.map((x) => x.label)).toEqual(["y", "fit"]);
  });
});

describe("withDerivOverlay (gap #34 differentiate mode)", () => {
  const base: PlotPayload = {
    data: [
      [0, 1, 2],
      [10, 20, 30],
    ],
    series: [{ label: "y", unit: "V" }],
    xLabel: "x",
    xUnit: "s",
  };

  it("appends the dy/dx series on the secondary axis when datasetId + length match", () => {
    const p = withDerivOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [1, 2, 3] }, "d1");
    expect(p.data).toHaveLength(3);
    expect(p.data[2]).toEqual([1, 2, 3]);
    expect(p.series[1]).toEqual({ label: "dy/dx", unit: "", axis: 1, overlay: true });
  });

  it("is a no-op when the overlay belongs to another dataset", () => {
    expect(withDerivOverlay(base, { datasetId: "other", binding: SINGLE_X, y: [1, 2, 3] }, "d1")).toBe(base);
  });

  it("is a no-op when there is no overlay", () => {
    expect(withDerivOverlay(base, null, "d1")).toBe(base);
  });
});

describe("applyWaterfall", () => {
  // Two series over the combined range [10, 40] → span 30.
  const base: PlotPayload = {
    data: [
      [0, 1, 2],
      [10, 20, 30],
      [20, 30, 40],
    ],
    series: [
      { label: "A", unit: "" },
      { label: "B", unit: "" },
    ],
    xLabel: "x",
    xUnit: "",
  };

  it("leaves channel 0 put and offsets later channels by (s-1)·frac·span", () => {
    const p = applyWaterfall(base, 0.5); // step = 0.5·30 = 15
    expect(p.data[0]).toEqual([0, 1, 2]); // x unchanged
    expect(p.data[1]).toEqual([10, 20, 30]); // first series unchanged
    expect(p.data[2]).toEqual([35, 45, 55]); // +15
  });

  it("is a no-op when off, or with fewer than 2 series", () => {
    expect(applyWaterfall(base, 0)).toBe(base);
    const one: PlotPayload = { ...base, data: [base.data[0], base.data[1]] as PlotPayload["data"] };
    expect(applyWaterfall(one, 0.5)).toBe(one);
  });

  it("preserves nulls (gaps) while offsetting finite points", () => {
    const withGap: PlotPayload = {
      ...base,
      data: [
        [0, 1, 2],
        [10, 20, 30],
        [20, null, 40],
      ],
    };
    const p = applyWaterfall(withGap, 1); // step = span 30
    expect(p.data[2]).toEqual([50, null, 70]);
  });
});

describe("withBaselineOverlay", () => {
  const base: PlotPayload = {
    data: [
      [0, 1, 2],
      [10, 20, 30],
    ],
    series: [{ label: "y", unit: "V" }],
    xLabel: "x",
    xUnit: "s",
  };

  it("appends the baseline as a line series when id + length match", () => {
    const p = withBaselineOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [1, 2, 3] }, "d1");
    expect(p.data).toHaveLength(3);
    expect(p.data[2]).toEqual([1, 2, 3]);
    expect(p.series[1]).toEqual({ label: "baseline", unit: "", overlay: true });
  });

  it("is a no-op on mismatch / wrong dataset / null", () => {
    expect(withBaselineOverlay(base, { datasetId: "x", binding: SINGLE_X, y: [1, 2, 3] }, "d1")).toBe(base);
    expect(withBaselineOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [1, 2] }, "d1")).toBe(base);
    expect(withBaselineOverlay(base, null, "d1")).toBe(base);
  });
});

describe("overlay alignment to a trailing-trimmed payload (Hc2 sparse worksheet)", () => {
  // dropTrailingEmptyRows shrinks the plotted payload to the drawable rows, but
  // fit/baseline/peak overlays are built at the dataset's FULL length. A longer
  // overlay is a prefix of the plotted rows, so it must be TRUNCATED — not
  // silently dropped, which used to make overlays vanish on sparse datasets.
  const trimmed: PlotPayload = {
    data: [
      [0, 0.13, 0.23],
      [1.3, 1.9, 7.8],
    ],
    series: [{ label: "y", unit: "" }],
    xLabel: "x",
    xUnit: "",
  };

  it("truncates a full-length fit overlay instead of dropping it", () => {
    const p = withFitOverlay(trimmed, { datasetId: "d1", binding: SINGLE_X, y: [1.2, 2, 7.5, null, null, null] }, "d1");
    expect(p.data).toHaveLength(3);
    expect(p.data[2]).toEqual([1.2, 2, 7.5]);
    expect(p.series[1]).toEqual({ label: "fit", unit: "", overlay: true });
  });

  it("truncates a full-length baseline overlay", () => {
    const p = withBaselineOverlay(trimmed, { datasetId: "d1", binding: SINGLE_X, y: [0.1, 0.2, 0.3, 0, 0, 0] }, "d1");
    expect(p.data[2]).toEqual([0.1, 0.2, 0.3]);
  });

  it("truncates a full-length peak overlay", () => {
    const p = withPeakOverlay(trimmed, { datasetId: "d1", binding: SINGLE_X, y: [null, 5, null, null, null, null] }, "d1");
    expect(p.data[2]).toEqual([null, 5, null]);
  });

  it("still drops an overlay strictly shorter than the plotted x", () => {
    expect(withFitOverlay(trimmed, { datasetId: "d1", binding: SINGLE_X, y: [1.2, 2] }, "d1")).toBe(trimmed);
  });
});

describe("overlay alignment refuses a decimated (server-reduced) base (P3.4)", () => {
  // A server-decimated payload's row set is a SPARSE subset, not a prefix —
  // the trailing-trim truncation above would silently mis-slice a full-length
  // overlay onto the wrong rows, so `decimated: true` must disable it.
  const decimated: PlotPayload = {
    data: [
      [0, 5, 9],
      [1.3, 1.9, 7.8],
    ],
    series: [{ label: "y", unit: "" }],
    xLabel: "x",
    xUnit: "",
    decimated: true,
  };

  it("drops (rather than mis-slices) a full-length fit overlay onto a decimated base", () => {
    const full = { datasetId: "d1", binding: SINGLE_X, y: Array.from({ length: 10 }, (_, i) => i) };
    expect(withFitOverlay(decimated, full, "d1")).toBe(decimated);
  });

  it("drops a full-length baseline/peak/deriv overlay the same way", () => {
    const full = { datasetId: "d1", binding: SINGLE_X, y: Array.from({ length: 10 }, (_, i) => i) };
    expect(withBaselineOverlay(decimated, full, "d1")).toBe(decimated);
    expect(withPeakOverlay(decimated, full, "d1")).toBe(decimated);
    expect(withDerivOverlay(decimated, full, "d1")).toBe(decimated);
  });

  it("still appends when the overlay already matches the decimated length exactly", () => {
    const p = withFitOverlay(decimated, { datasetId: "d1", binding: SINGLE_X, y: [1.2, 2, 7.5] }, "d1");
    expect(p.data).toHaveLength(3);
    expect(p.data[2]).toEqual([1.2, 2, 7.5]);
  });

  it("a non-decimated payload keeps the existing prefix-truncation behavior", () => {
    // Sanity check that the new `decimated` param defaults to false/undefined
    // and doesn't change any pre-existing (non-decimated) call site.
    const notDecimated: PlotPayload = { ...decimated, decimated: undefined };
    expect(notDecimated.decimated).toBeUndefined();
    const p = withFitOverlay(notDecimated, { datasetId: "d1", binding: SINGLE_X, y: [1.2, 2, 7.5, 0, 0, 0] }, "d1");
    expect(p.data[2]).toEqual([1.2, 2, 7.5]);
  });
});

describe("peakOverlayArray", () => {
  it("marks the nearest data point to each peak center with its height", () => {
    const time = [0, 1, 2, 3, 4];
    const y = peakOverlayArray(time, [
      { center: 1.1, height: 9 },
      { center: 3.8, height: 5 },
    ]);
    expect(y).toEqual([null, 9, null, null, 5]); // nearest indices: 1 and 4
  });

  it("skips non-finite centers", () => {
    const y = peakOverlayArray([0, 1, 2], [{ center: NaN, height: 9 }]);
    expect(y).toEqual([null, null, null]);
  });
});

describe("withPeakOverlay", () => {
  const base: PlotPayload = {
    data: [
      [0, 1, 2],
      [10, 20, 30],
    ],
    series: [{ label: "y", unit: "V" }],
    xLabel: "x",
    xUnit: "s",
  };

  it("appends a points-kind series when datasetId + length match", () => {
    const p = withPeakOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [null, 20, null] }, "d1");
    expect(p.data).toHaveLength(3);
    expect(p.series[1]).toEqual({ label: "peaks", unit: "", kind: "points", overlay: true });
  });

  it("adds no legend row or series while the overlay holds no peaks", () => {
    expect(withPeakOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [null, null, null] }, "d1")).toBe(base);
    expect(withPeakOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [null, NaN, null] }, "d1")).toBe(base);
  });

  it("is a no-op for a mismatched dataset or length", () => {
    expect(withPeakOverlay(base, { datasetId: "x", binding: SINGLE_X, y: [null, 1, null] }, "d1")).toBe(base);
    expect(withPeakOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [1] }, "d1")).toBe(base);
    expect(withPeakOverlay(base, null, "d1")).toBe(base);
  });
});

describe("maskExcludedPayload", () => {
  const payload: PlotPayload = {
    data: [
      [0, 1, 2, 3],
      [10, 20, 30, 40],
    ],
    series: [{ label: "y", unit: "emu" }],
    xLabel: "x",
    xUnit: "",
  };

  it("returns the same payload when nothing is dropped (identity)", () => {
    expect(maskExcludedPayload(payload, new Set(), "hide")).toBe(payload);
    expect(maskExcludedPayload(payload, new Set(), "grey")).toBe(payload);
  });

  it("hide: nulls the dropped rows in the data series, x + series count intact", () => {
    const out = maskExcludedPayload(payload, new Set([1, 3]), "hide");
    expect(out.data[0]).toEqual([0, 1, 2, 3]); // x untouched
    expect(out.data[1]).toEqual([10, undefined, 30, undefined]); // `undefined`: the line joins across a dropped row, as the export does
    expect(out.series).toHaveLength(1);
  });

  it("grey: nulls the main series AND appends a muted points-companion of the dropped points", () => {
    const out = maskExcludedPayload(payload, new Set([1]), "grey");
    expect(out.data[1]).toEqual([10, undefined, 30, 40]); // main: kept only (a dropped row is `undefined`: the line joins across it)
    expect(out.data[2]).toEqual([null, 20, null, null]); // ghost: dropped only
    expect(out.series).toHaveLength(2);
    expect(out.series[1]).toMatchObject({ kind: "points", muted: true });
    expect(out.series[1].label).toContain("excluded");
  });

  it("does not mutate the input payload", () => {
    maskExcludedPayload(payload, new Set([0]), "grey");
    expect(payload.data[1]).toEqual([10, 20, 30, 40]);
    expect(payload.series).toHaveLength(1);
  });
});

describe("xCategories (gap #20 contract — additive, untouched numeric path)", () => {
  // The regression this guards: every existing transform must leave a
  // numeric-only payload (xCategories undefined) completely alone, and must
  // PRESERVE xCategories when a producer sets it (they all spread `...payload`).
  const numeric: PlotPayload = {
    data: [
      [0, 1, 2, 3],
      [10, 20, 30, 40],
    ],
    series: [{ label: "y", unit: "emu" }],
    xLabel: "x",
    xUnit: "",
  };
  const categorical: PlotPayload = { ...numeric, xCategories: ["Low", "Mid", "High", "Extreme"] };

  it("is absent by default on every plain-numeric payload", () => {
    expect(numeric.xCategories).toBeUndefined();
    expect(buildColumns({ time: [0, 1], values: [[1], [2]], labels: ["A"], units: [""], metadata: {} }).xCategories).toBeUndefined();
  });

  it("maskExcludedPayload preserves xCategories when present, omits it when absent", () => {
    expect(maskExcludedPayload(numeric, new Set([1]), "hide").xCategories).toBeUndefined();
    expect(maskExcludedPayload(categorical, new Set([1]), "hide").xCategories).toEqual(categorical.xCategories);
  });

  it("applyWaterfall / withFitOverlay / highlightSelectedPayload all preserve xCategories", () => {
    expect(applyWaterfall({ ...categorical, series: [{ label: "a", unit: "" }, { label: "b", unit: "" }], data: [categorical.data[0], categorical.data[1], categorical.data[1]] as PlotPayload["data"] }, 0.5).xCategories).toEqual(categorical.xCategories);
    expect(withFitOverlay(categorical, { datasetId: "d1", binding: SINGLE_X, y: [1, 2, 3, 4] }, "d1").xCategories).toEqual(categorical.xCategories);
    expect(highlightSelectedPayload(categorical, new Set([0])).xCategories).toEqual(categorical.xCategories);
  });

  it("composeDisplayPayload preserves xCategories through the full layer stack", () => {
    const out = composeDisplayPayload(categorical, {
      id: "d1",
      waterfall: 0,
      dropped: new Set([0]),
      excludedDisplay: "hide",
      fitOverlay: null,
      baselineOverlay: null,
      peakOverlay: null,
      derivOverlay: null,
      selection: null,
    });
    expect(out.xCategories).toEqual(categorical.xCategories);
  });

  it("dropTrailingEmptyRows preserves xCategories (per-level labels, not per-row)", () => {
    const withTail: PlotPayload = { ...categorical, data: [[0, 1, 2, 3, null], [10, 20, 30, 40, null]] as PlotPayload["data"] };
    expect(dropTrailingEmptyRows(withTail).xCategories).toEqual(categorical.xCategories);
  });
});

describe("categoricalXPayload (gap #20 producer — wires a categorical x channel into xCategories)", () => {
  // x channel (index 0) is a repeated few-level "batch" column; y channel
  // (index 1) is the measurement. Six rows over three levels satisfies
  // lib/modeling.ts's inference floor, but here the caller passes the
  // modeling type explicitly (as the Stage layer does via
  // channelModelingType, which also honors the dataset's own override).
  const ds: DataStruct = {
    time: [0, 1, 2, 3, 4, 5],
    values: [
      [10, 1],
      [20, 2],
      [10, 3],
      [30, 4],
      [20, 5],
      [30, 6],
    ],
    labels: ["Batch", "Signal"],
    units: ["", "V"],
    metadata: {},
  };
  const base = buildColumns(ds, null, 0, [1]); // x = channel 0, y = channel 1

  it("is a passthrough no-op for a continuous modeling type", () => {
    const out = categoricalXPayload(base, ds, 0, "continuous");
    expect(out).toBe(base); // same reference — no transform applied
    expect(out.xCategories).toBeUndefined();
  });

  it("is a passthrough no-op when xKey is null and the user picked no Category (the time axis is not categorical)", () => {
    expect(categoricalXPayload(base, ds, null, "continuous")).toBe(base);
  });

  it("is a passthrough no-op when the channel has no finite levels", () => {
    const empty: DataStruct = { ...ds, values: ds.values.map((row) => [NaN, row[1]]) };
    const p = buildColumns(empty, null, 0, [1]);
    expect(categoricalXPayload(p, empty, 0, "nominal").xCategories).toBeUndefined();
  });

  it("remaps data[0] to ordinal level positions and sets xCategories to formatted levels", () => {
    const out = categoricalXPayload(base, ds, 0, "nominal");
    // levels ascending: 10 -> 0, 20 -> 1, 30 -> 2
    expect(out.data[0]).toEqual([0, 1, 0, 2, 1, 2]);
    expect(out.xCategories).toEqual(["10", "20", "30"]);
    // y column (and every other column) is untouched
    expect(out.data[1]).toEqual(base.data[1]);
  });

  it("also honors an ordinal modeling type (not just nominal)", () => {
    expect(categoricalXPayload(base, ds, 0, "ordinal").xCategories).toEqual(["10", "20", "30"]);
  });

  it("prefers a consistent Origin text-label column over formatted numeric levels", () => {
    const labeled: DataStruct = {
      ...ds,
      metadata: { origin_text_columns: { C: ["Low", "Mid", "Low", "High", "Mid", "High"] } },
    };
    const p = buildColumns(labeled, null, 0, [1]);
    const out = categoricalXPayload(p, labeled, 0, "nominal");
    expect(out.xCategories).toEqual(["Low", "Mid", "High"]);
    expect(out.data[0]).toEqual([0, 1, 0, 2, 1, 2]); // same ordinal positions, nicer labels
  });

  it("maps a null/non-finite row to a null ordinal position, not a crash", () => {
    const withGap: DataStruct = { ...ds, values: [...ds.values, [NaN, 7]] };
    const p = buildColumns(withGap, null, 0, [1]);
    const out = categoricalXPayload(p, withGap, 0, "nominal");
    expect(out.data[0][6]).toBeNull();
  });
});

describe("rowsInXRange (#50 plot-brush)", () => {
  const xs = [0, 1, 2, 3, 4];
  it("returns original indices whose x falls within the band (endpoints in any order)", () => {
    expect(rowsInXRange(xs, 1, 3)).toEqual([1, 2, 3]);
    expect(rowsInXRange(xs, 3, 1)).toEqual([1, 2, 3]); // order-independent
  });
  it("is inclusive of the endpoints and empty for an out-of-range band", () => {
    expect(rowsInXRange(xs, 4, 4)).toEqual([4]);
    expect(rowsInXRange(xs, 10, 20)).toEqual([]);
  });
  it("skips null / non-finite x", () => {
    expect(rowsInXRange([0, null, 2, NaN, 4], 0, 4)).toEqual([0, 2, 4]);
  });
});

describe("highlightSelectedPayload (#50 plot-brush)", () => {
  const payload: PlotPayload = {
    data: [
      [0, 1, 2, 3],
      [10, 20, 30, 40],
    ],
    series: [{ label: "y", unit: "emu" }],
    xLabel: "x",
    xUnit: "",
  };
  it("is the identity when nothing is selected", () => {
    expect(highlightSelectedPayload(payload, new Set())).toBe(payload);
  });
  it("appends an accent points-companion carrying only the selected rows", () => {
    const out = highlightSelectedPayload(payload, new Set([1, 3]));
    expect(out.data[1]).toEqual([10, 20, 30, 40]); // main series untouched
    expect(out.data[2]).toEqual([null, 20, null, 40]); // marks: selected only
    expect(out.series).toHaveLength(2);
    expect(out.series[1]).toMatchObject({ kind: "points", selected: true });
    expect(out.series[1].label).toContain("selected");
  });
  it("does not mutate the input payload", () => {
    highlightSelectedPayload(payload, new Set([0]));
    expect(payload.series).toHaveLength(1);
  });
});

describe("clampPlottedRange (#50)", () => {
  const xs = [0, 1, 2, 3, 4];
  it("clamps to the data extent and orders low→high", () => {
    expect(clampPlottedRange(xs, 1, 3)).toEqual([1, 3]);
    expect(clampPlottedRange(xs, -5, 99)).toEqual([0, 4]); // clamped to extent
    expect(clampPlottedRange(xs, 3, 1)).toEqual([1, 3]); // reordered
  });
  it("returns null for a degenerate (zero-width / no-finite-x) drag", () => {
    expect(clampPlottedRange(xs, 2, 2)).toBeNull();
    expect(clampPlottedRange([null, NaN], 0, 1)).toBeNull();
  });
});

describe("composeDisplayPayload (#50 layer order)", () => {
  const base: PlotPayload = {
    data: [
      [0, 1, 2, 3],
      [10, 20, 30, 40],
    ],
    series: [{ label: "y", unit: "emu" }],
    xLabel: "x",
    xUnit: "",
  };
  const empty = {
    id: "d1",
    waterfall: 0,
    dropped: new Set<number>(),
    excludedDisplay: "hide" as const,
    fitOverlay: null,
    baselineOverlay: null,
    peakOverlay: null,
    derivOverlay: null,
    selection: null,
  };

  it("is a near-identity when no masking / overlays / selection apply", () => {
    const out = composeDisplayPayload(base, empty);
    expect(out.data[1]).toEqual([10, 20, 30, 40]);
    expect(out.series).toHaveLength(1);
  });

  it("masks dropped rows AND appends the selection highlight (both honored)", () => {
    const out = composeDisplayPayload(base, {
      ...empty,
      dropped: new Set([0]),
      selection: { datasetId: "d1", rows: [2] },
    });
    expect(out.data[1]).toEqual([undefined, 20, 30, 40]); // row 0 hidden
    // last series is the accent selection companion with only row 2 set
    const marks = out.data[out.data.length - 1] as (number | null)[];
    expect(marks).toEqual([null, null, 30, null]);
    expect(out.series[out.series.length - 1]).toMatchObject({ selected: true });
  });

  it("ignores a selection that targets a different dataset", () => {
    const out = composeDisplayPayload(base, {
      ...empty,
      selection: { datasetId: "other", rows: [2] },
    });
    expect(out.series).toHaveLength(1); // no highlight companion added
  });
});

describe("dropTrailingEmptyRows", () => {
  const mk = (x: (number | null)[]): PlotPayload => ({
    data: [x, x.map((_, i) => i)] as PlotPayload["data"],
    series: [{ label: "y", unit: "", axis: 0 }],
    xLabel: "x",
    xUnit: "",
  });
  // x + two y-series; a row is empty only when BOTH y are null.
  const mkXY = (x: (number | null)[], y1: (number | null)[], y2: (number | null)[]): PlotPayload => ({
    data: [x, y1, y2] as PlotPayload["data"],
    series: [
      { label: "y1", unit: "", axis: 0 },
      { label: "y2", unit: "", axis: 0 },
    ],
    xLabel: "x",
    xUnit: "",
  });

  it("trims trailing null x (the Origin allocated-but-unfilled artifact)", () => {
    // Regression: uPlot reads the LAST x as the axis max (sorted-x optimization),
    // so a trailing null collapsed autoscale to ~[min, 0] and hid the data.
    const out = dropTrailingEmptyRows(mk([-10, -9, 0, 500, 1255, null, null]));
    expect(out.data[0]).toEqual([-10, -9, 0, 500, 1255]);
    expect(out.data[1]).toEqual([0, 1, 2, 3, 4]); // y stays aligned
  });

  it("also trims trailing NaN/Infinity x", () => {
    const out = dropTrailingEmptyRows(mk([0, 1, 2, NaN, Infinity]));
    expect(out.data[0]).toEqual([0, 1, 2]);
  });

  it("trims trailing rows where x is filled but every y is null (Hc2 sparse worksheet)", () => {
    // The real Hc2 case: a formula-filled x column (0..10) with measured y only
    // in the first few rows. x is never null, so the old null-x-only trim missed
    // it and the 3 real points collapsed against the left edge.
    const out = dropTrailingEmptyRows(
      mkXY([0, 0.13, 0.23, 0.5, 1, 10], [1.3, 1.9, 7.8, null, null, null], [5, 13, 95, null, null, null]),
    );
    expect(out.data[0]).toEqual([0, 0.13, 0.23]); // x-axis now fits the data
    expect(out.data[1]).toEqual([1.3, 1.9, 7.8]);
    expect(out.data[2]).toEqual([5, 13, 95]);
  });

  it("keeps a trailing row where x is filled and at least one y has data", () => {
    const out = dropTrailingEmptyRows(mkXY([0, 1, 2], [1, null, 3], [null, null, null]));
    expect(out.data[0]).toEqual([0, 1, 2]); // last row has y1=3 → drawable
  });

  it("returns the same payload object when there is no trailing empty tail", () => {
    const p = mk([0, 1, 2, 3]);
    expect(dropTrailingEmptyRows(p)).toBe(p); // fast path, no realloc
  });

  it("leaves interior nulls in place (uPlot draws them as gaps)", () => {
    const out = dropTrailingEmptyRows(mk([0, null, 2, 3]));
    expect(out.data[0]).toEqual([0, null, 2, 3]);
  });

  // Fix #1: over-allocated Origin worksheet storage (Book6 rows 160-179 of
  // 180, and ~10 sibling books) — trailing rows where x AND every y read
  // exactly 0.0 SIMULTANEOUSLY. Unlike a null/NaN tail, these are "points",
  // so the plottable() check above doesn't catch them; left in, they break
  // x-ascending (a swept quantity resetting to 0) and draw a wrap-around line
  // back to the origin.
  it("trims a trailing run where x and every y are simultaneously an exact 0 (over-allocated storage)", () => {
    const out = dropTrailingEmptyRows(
      mkXY([0.01, 0.02, 0.03, 0, 0], [1.1, 2.2, 3.3, 0, 0], [5, 6, 7, 0, 0]),
    );
    expect(out.data[0]).toEqual([0.01, 0.02, 0.03]);
    expect(out.data[1]).toEqual([1.1, 2.2, 3.3]);
    expect(out.data[2]).toEqual([5, 6, 7]);
  });

  it("prunes a series that legitimately ends on a single real (0,0) point (documented trade-off)", () => {
    // Indistinguishable from the padding artifact above — accepted, since a
    // genuine (0,0) tail sample is rare and the padding case is common.
    const p: PlotPayload = {
      data: [
        [1, 2, 0],
        [5, 6, 0],
      ] as PlotPayload["data"],
      series: [{ label: "y", unit: "", axis: 0 }],
      xLabel: "x",
      xUnit: "",
    };
    const out = dropTrailingEmptyRows(p);
    expect(out.data[0]).toEqual([1, 2]);
    expect(out.data[1]).toEqual([5, 6]);
  });

  it("leaves an INTERIOR all-zero row in place — only a trailing run is pruned", () => {
    const p: PlotPayload = {
      data: [
        [1, 0, 3, 4],
        [5, 0, 7, 8],
      ] as PlotPayload["data"],
      series: [{ label: "y", unit: "", axis: 0 }],
      xLabel: "x",
      xUnit: "",
    };
    const out = dropTrailingEmptyRows(p);
    expect(out.data[0]).toEqual([1, 0, 3, 4]);
    expect(out.data[1]).toEqual([5, 0, 7, 8]);
  });

  it("does not newly-prune a mixed NaN+zero trailing row (follows the existing null-tail rule only)", () => {
    // y1 is NaN at the last row (disqualifies the strict all-finite-zero
    // rule); y2 is a finite 0 there, so the OLD null-tail rule already keeps
    // the row (some finite y present) — the new rule must not override that.
    const out = dropTrailingEmptyRows(mkXY([1, 2, 0], [1.1, 2.2, NaN], [5, 6, 0]));
    expect(out.data[0]).toEqual([1, 2, 0]);
  });

  it("does not prune a trailing x=0 row in an x-only payload (no y series to be 'all zero')", () => {
    const p: PlotPayload = { data: [[1, 2, 0]] as PlotPayload["data"], series: [], xLabel: "x", xUnit: "" };
    const out = dropTrailingEmptyRows(p);
    expect(out.data[0]).toEqual([1, 2, 0]);
  });
});

describe("fetchPlot — decimation hint threading (P3.4)", () => {
  const ds: DataStruct = {
    time: [0, 1, 2],
    values: [[10], [20], [30]],
    labels: ["A"],
    units: ["V"],
    metadata: {},
  };

  it("forwards decimate_width on the request when provided", async () => {
    plotSeriesMock.mockResolvedValueOnce({
      data: [[0, 2], [10, 30]],
      series: [{ label: "A", unit: "V", axis: 0 }],
      x: { label: "x", unit: "s", log: false },
      y: { log: false },
      decimated: true,
    });
    const p = await fetchPlot(ds, false, false, null, null, null, 800);
    expect(plotSeriesMock).toHaveBeenCalledWith(
      expect.objectContaining({ decimate_width: 800 }),
      undefined,
    );
    expect(p.decimated).toBe(true);
  });

  it("omits decimate_width (sends undefined) when null/absent", async () => {
    plotSeriesMock.mockResolvedValueOnce({
      data: [[0, 1, 2], [10, 20, 30]],
      series: [{ label: "A", unit: "V", axis: 0 }],
      x: { label: "x", unit: "s", log: false },
      y: { log: false },
    });
    const p = await fetchPlot(ds, false, false, null, null, null);
    expect(plotSeriesMock).toHaveBeenCalledWith(
      expect.objectContaining({ decimate_width: undefined }),
      undefined,
    );
    expect(p.decimated).toBe(false); // response omitted `decimated` -> defaults false
  });

  it("the offline fallback (network failure) never marks the payload decimated", async () => {
    plotSeriesMock.mockRejectedValueOnce(new Error("offline"));
    const p = await fetchPlot(ds, false, false, null, null, null, 800);
    expect(p.decimated).toBeUndefined();
    expect(p.data[0]).toEqual([0, 1, 2]); // full client-packed columns, not decimated
  });
});

describe("fetchPlot — windowed re-fetch threading (P3.4 zoom-refetch residual)", () => {
  const ds: DataStruct = {
    time: [0, 1, 2],
    values: [[10], [20], [30]],
    labels: ["A"],
    units: ["V"],
    metadata: {},
  };

  it("forwards x_min/x_max and the signal on the request", async () => {
    plotSeriesMock.mockResolvedValueOnce({
      data: [[1, 2], [20, 30]],
      series: [{ label: "A", unit: "V", axis: 0 }],
      x: { label: "x", unit: "s", log: false },
      y: { log: false },
      decimated: true,
      window: { x_min: 1, x_max: 2 },
    });
    const controller = new AbortController();
    const p = await fetchPlot(ds, false, false, null, null, null, 800, 1, 2, controller.signal);
    expect(plotSeriesMock).toHaveBeenCalledWith(
      expect.objectContaining({ x_min: 1, x_max: 2 }),
      controller.signal,
    );
    expect(p.window).toEqual([1, 2]);
  });

  it("omits x_min/x_max (sends undefined) when null/absent", async () => {
    plotSeriesMock.mockResolvedValueOnce({
      data: [[0, 1, 2], [10, 20, 30]],
      series: [{ label: "A", unit: "V", axis: 0 }],
      x: { label: "x", unit: "s", log: false },
      y: { log: false },
    });
    const p = await fetchPlot(ds, false, false, null, null, null, 800);
    expect(plotSeriesMock).toHaveBeenCalledWith(
      expect.objectContaining({ x_min: undefined, x_max: undefined }),
      undefined,
    );
    expect(p.window).toBeNull();
  });

  it("a NaN window bound (server echoes null) round-trips to a null window, not a crash", async () => {
    plotSeriesMock.mockResolvedValueOnce({
      data: [[], []],
      series: [{ label: "A", unit: "V", axis: 0 }],
      x: { label: "x", unit: "s", log: false },
      y: { log: false },
      decimated: false,
      window: { x_min: null, x_max: 2 },
    });
    const p = await fetchPlot(ds, false, false, null, null, null, 800, NaN, 2);
    expect(p.window).toBeNull(); // one side null -> not a usable [number, number] window
  });

  it("propagates an abort rather than silently falling back to the full offline dataset", async () => {
    const controller = new AbortController();
    controller.abort();
    const abortError = new DOMException("aborted", "AbortError");
    plotSeriesMock.mockRejectedValueOnce(abortError);
    await expect(
      fetchPlot(ds, false, false, null, null, null, 800, 1, 2, controller.signal),
    ).rejects.toBe(abortError);
  });

  it("a genuine (non-abort) network error while windowing still falls back to the full offline dataset", async () => {
    plotSeriesMock.mockRejectedValueOnce(new Error("network down"));
    const p = await fetchPlot(ds, false, false, null, null, null, 800, 1, 2);
    expect(p.data[0]).toEqual([0, 1, 2]); // offline fallback: full, un-windowed columns
  });
});

// R4: the binary column transport hands out a Float64Array for a gap-free
// column (lib/api/plotColumns.ts). A typed array's own `.map` turns a returned
// null into 0, so every layer that writes a gap must still produce null.
describe("typed (Float64Array) gap-free columns", () => {
  const typed = (): PlotPayload => ({
    data: [Float64Array.from([0, 1, 2, 3]), Float64Array.from([10, 20, 30, 40])],
    series: [{ label: "y", unit: "emu" }],
    xLabel: "x",
    xUnit: "",
  });
  const plain = (col: ArrayLike<number | null | undefined>) => {
    expect(Array.isArray(col)).toBe(true);
    return col;
  };

  it("maskExcludedPayload writes `undefined` (join), not zeros, in both modes", () => {
    const hide = maskExcludedPayload(typed(), new Set([1, 3]), "hide");
    expect(plain(hide.data[1])).toEqual([10, undefined, 30, undefined]);
    const grey = maskExcludedPayload(typed(), new Set([1]), "grey");
    expect(plain(grey.data[1])).toEqual([10, undefined, 30, 40]);
    expect(plain(grey.data[2])).toEqual([null, 20, null, null]);
  });

  it("highlightSelectedPayload's companion is null outside the selection", () => {
    const out = highlightSelectedPayload(typed(), new Set([2]));
    expect(out.data[1]).toEqual(Float64Array.from([10, 20, 30, 40])); // the series itself is untouched
    expect(plain(out.data[2])).toEqual([null, null, 30, null]);
  });

  it("categoricalXPayload maps an unmatched level to null, not position 0", () => {
    const ds: DataStruct = {
      time: [0, 1, 2, 3],
      values: [[10, 1], [20, 2], [10, 3], [20, 4]],
      labels: ["Batch", "Signal"],
      units: ["", ""],
      metadata: {},
    };
    const p: PlotPayload = { ...typed(), data: [Float64Array.from([10, 20, 99, 20]), Float64Array.from([1, 2, 3, 4])] };
    expect(plain(categoricalXPayload(p, ds, 0, "nominal").data[0])).toEqual([0, 1, null, 1]);
  });

  it("composeDisplayPayload over typed columns equals the same compose over plain ones", () => {
    const opts = {
      id: "d",
      waterfall: 0.25,
      dropped: new Set([0]),
      excludedDisplay: "grey" as const,
      fitOverlay: null,
      baselineOverlay: null,
      peakOverlay: null,
      derivOverlay: null,
      selection: { datasetId: "d", rows: [1, 3] },
    };
    const two = (p: PlotPayload): PlotPayload => ({
      ...p,
      data: [p.data[0], p.data[1], p.data[1]] as PlotPayload["data"],
      series: [p.series[0], p.series[0]],
    });
    const viaTyped = composeDisplayPayload(two(typed()), opts);
    const viaPlain = composeDisplayPayload(two({ ...typed(), data: [[0, 1, 2, 3], [10, 20, 30, 40]] }), opts);
    const values = (p: PlotPayload) => p.data.map((c: ArrayLike<number | null | undefined>) => Array.from(c));
    expect(values(viaTyped)).toEqual(values(viaPlain));
    for (const col of viaTyped.data.slice(1)) plain(col); // the masked series and both companions
  });
});

describe("withFitOverlay: a peak fit's components", () => {
  it("appends each part after the fit curve, tagged with its distance back", () => {
    const base: PlotPayload = { data: [[1, 2, 3], [5, 6, 7]], series: [{ label: "I", unit: "" }], xLabel: "x", xUnit: "" };
    const parts = [{ label: "peak 1", y: [1, 2, 3], legend: "peak components", part: "peak" as const }, { label: "b", y: [0, 0, 0], legend: "fit baseline", part: "base" as const }];
    const p = withFitOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [5, 6, 7], band: parts }, "d1");
    expect(p.data).toHaveLength(5);
    expect(p.series.slice(2).map((s) => [s.label, s.part, s.legend])).toEqual([
      ["peak 1", { back: 1, base: false }, "peak components"], ["b", { back: 2, base: true }, "fit baseline"],
    ]);
    expect(withFitOverlay(base, { datasetId: "d1", binding: SINGLE_X, y: [5, 6, 7] }, "d1").data).toHaveLength(3);
  });
});
