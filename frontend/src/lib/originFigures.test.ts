import { describe, expect, it } from "vitest";

// Covers the whole originFigures MODULE FAMILY, kept as one spec after the
// bundle-headroom slice-1 split (`plans/BUNDLE_HEADROOM.md`) so the cases and
// their shared fixtures stay verbatim — the split moved code between modules,
// not behaviour, and a test file that moved at the same time would have hidden
// that. Eager half: `./originFigures`. Lazy apply half:
// `./originFigureSelection` + `./originSpatialPanels` + `./originCurveText`
// (slice 18). Import-time entry building: `./originFigureEntries`.
import { curveDisplayName, legendCaption, originCurveSeriesStyle, resolveLegendTemplate } from "./originCurveText";
import { buildOriginFigureEntries, resolveFigureDataset } from "./originFigureEntries";
import {
  figureLabel,
  figureLayerFamily,
  type OriginFigureEntry,
} from "./originFigures";
import {
  doubleYPartner,
  figureChannelSelection,
  figureSelectionState,
  figureStatState,
  clampIntoAxis,
  originFigureAnnotations,
  originLegendFrameXY,
  originLegendPos,
  originLegendState,
  originRegionShades,
} from "./originFigureSelection";
import {
  coincidentOverlayGroups,
  resolveFigurePanels,
  resolveSpatialPanels,
  spatialApplyNotices,
} from "./originSpatialPanels";
import { NO_RESOLVED_CURVES_REASON } from "./linkedCurvesLite";
import { spatialPlottedChannels } from "./multipanel";
import { pageValidRects } from "./panelLayout";
import type { Dataset, OriginCurve, OriginFigure } from "./types";

const figure = (overrides: Partial<OriginFigure> = {}): OriginFigure => ({
  name: "Graph1",
  x_from: 18,
  x_to: 100,
  x_log: false,
  y_from: 1,
  y_to: 1e6,
  y_log: true,
  n_curves: 3,
  annotations: [],
  ...overrides,
});

const book = (id: string, name: string, meta: Record<string, unknown> = {}): Dataset => ({
  id,
  name,
  data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: meta },
});

describe("resolveFigureDataset", () => {
  it("resolves unambiguously when there is only one candidate", () => {
    const only = book("d1", "XRD.opj");
    expect(resolveFigureDataset(figure({ source_hint: "anything" }), [only])).toBe("d1");
    expect(resolveFigureDataset(figure({ source_hint: undefined }), [only])).toBe("d1");
  });

  it("returns null with no candidates", () => {
    expect(resolveFigureDataset(figure(), [])).toBeNull();
  });

  it("matches a multi-candidate figure by origin_book short name", () => {
    const candidates = [
      book("b1", "XRD:Book1", { origin_book: "Book1" }),
      book("b2", "XRD:Book2", { origin_book: "Book2" }),
    ];
    expect(resolveFigureDataset(figure({ source_hint: "Book2" }), candidates)).toBe("b2");
  });

  it("matches by origin_book_long when the short name doesn't hit", () => {
    const candidates = [
      book("b1", "XRD:Book1", { origin_book: "Book1", origin_book_long: "30 nm MnN" }),
      book("b2", "XRD:Book2", { origin_book: "Book2" }),
    ];
    expect(resolveFigureDataset(figure({ source_hint: "30 nm MnN" }), candidates)).toBe("b1");
  });

  it("returns null when no candidate's name/metadata matches the hint (never guesses)", () => {
    const candidates = [
      book("b1", "XRD:Book1", { origin_book: "Book1" }),
      book("b2", "XRD:Book2", { origin_book: "Book2" }),
    ];
    expect(resolveFigureDataset(figure({ source_hint: "Nonexistent" }), candidates)).toBeNull();
  });

  it("returns null for a blank hint among multiple candidates", () => {
    const candidates = [
      book("b1", "XRD:Book1", { origin_book: "Book1" }),
      book("b2", "XRD:Book2", { origin_book: "Book2" }),
    ];
    expect(resolveFigureDataset(figure({ source_hint: "" }), candidates)).toBeNull();
  });

  it("resolves by decoded curve book exactly, beating the hint heuristic", () => {
    const candidates = [
      book("b1", "XAS:Co", { origin_book: "Co" }),
      book("b2", "XAS:bl11YIGPy032", { origin_book: "bl11YIGPy032" }),
    ];
    const fig = figure({
      source_hint: "Co", // would heuristically hit b1...
      curves: [{ book: "bl11YIGPy032", x: "A", y: "C" }], // ...but the binding is exact
    });
    expect(resolveFigureDataset(fig, candidates)).toBe("b2");
  });

  it("falls back to the hint when no curve book matches a candidate", () => {
    const candidates = [
      book("b1", "XRD:Book1", { origin_book: "Book1" }),
      book("b2", "XRD:Book2", { origin_book: "Book2" }),
    ];
    const fig = figure({ source_hint: "Book2", curves: [{ book: "Elsewhere", x: "A", y: "B" }] });
    expect(resolveFigureDataset(fig, candidates)).toBe("b2");
  });
});

describe("originCurveSeriesStyle", () => {
  it("maps scatter/line as before (no color/symbol decoded)", () => {
    expect(originCurveSeriesStyle({ style: "scatter" })).toEqual({ marker: true, width: 0, markerSize: 5 });
    expect(originCurveSeriesStyle({ style: "line" })).toEqual({ width: 1.5 });
    expect(originCurveSeriesStyle({})).toBeNull();
    expect(originCurveSeriesStyle(undefined)).toBeNull();
  });

  it("applies the decoded Origin color on top of the trace style", () => {
    expect(originCurveSeriesStyle({ style: "scatter", color: "#F14040" })).toEqual({
      marker: true,
      width: 0,
      markerSize: 5, // no decoded size: the preferred size is STATED, so the dense-plot default never shrinks it
      color: "#F14040",
    });
    expect(originCurveSeriesStyle({ style: "line", color: "#1A6FDF" })).toEqual({
      width: 1.5,
      color: "#1A6FDF",
    });
  });

  it("applies a decoded symbol shape as the marker glyph", () => {
    expect(
      originCurveSeriesStyle({ style: "scatter", color: "#515151", symbol: "circle" }),
    ).toEqual({ marker: true, width: 0, color: "#515151", markerShape: "circle", markerSize: 5 });
  });

  it("styles a curve with color/symbol when its plot type is unknown", () => {
    // The e7/e9 plot families remain unmapped, but independently decoded
    // color and symbol fields still apply without forcing a trace shape.
    expect(originCurveSeriesStyle({ color: "#FF8000", symbol: "square" })).toEqual({
      color: "#FF8000",
      marker: true,
      markerShape: "square",
      markerSize: 5,
    });
    expect(originCurveSeriesStyle({ color: "#FF8000" })).toEqual({ color: "#FF8000" });
  });

  it("rejects malformed colors and unknown symbol names (fail closed)", () => {
    expect(originCurveSeriesStyle({ color: "red" })).toBeNull();
    expect(originCurveSeriesStyle({ color: "#12345" })).toBeNull();
    expect(originCurveSeriesStyle({ symbol: "blob" })).toBeNull();
  });

  it("applies decoded lineWidth/symbolSize (u16@21/25, shipped 2026-07-06)", () => {
    expect(
      originCurveSeriesStyle({ style: "line", lineWidth: 3 }),
    ).toEqual({ width: 3, originPt: { width: 3 } });
    expect(
      originCurveSeriesStyle({ style: "scatter", symbol: "circle", symbolSize: 9 }),
    ).toEqual({ marker: true, width: 0, markerShape: "circle", markerSize: 10.8, originPt: { markerSize: 10.8, symbolSize: 9 } }); // Origin's circle is 1.2 times its square (F-785)
    // symbolSize without any marker means nothing to size — ignored
    expect(originCurveSeriesStyle({ style: "line", symbolSize: 9 })).toEqual({ width: 1.5 });
    expect(
      originCurveSeriesStyle({
        style: "line_symbol",
        symbol: "triangle",
        lineWidth: 2,
        symbolSize: 7,
      }),
    ).toEqual({ marker: true, width: 2, markerShape: "triangle", markerSize: 8.75, originPt: { width: 2, markerSize: 8.75, symbolSize: 7 } });
  });

  it("never lets the latent stored lineWidth draw a line on a scatter plot", () => {
    // Origin stores a line width even on symbol-only plots; a scatter curve
    // must keep width 0 or the restored figure grows lines Origin never drew.
    expect(
      originCurveSeriesStyle({ style: "scatter", lineWidth: 0.5, symbolSize: 9, symbol: "square" }),
    ).toEqual({ marker: true, width: 0, markerShape: "square", markerSize: 9, originPt: { markerSize: 9, symbolSize: 9 } });
    // undetermined plot family: decoded width still applies
    expect(
      originCurveSeriesStyle({ lineWidth: 2, symbol: "circle", symbolSize: 6 }),
    ).toEqual({ width: 2, marker: true, markerShape: "circle", markerSize: 7.2, originPt: { width: 2, markerSize: 7.2, symbolSize: 6 } });
  });
});

describe("figureChannelSelection", () => {
  const ds = book("b1", "XAS:Co", {
    origin_book: "Co",
    x_column_name: "A",
    origin_column_names: ["B", "C"], // value channels 0, 1
  });

  it("maps curve y letters onto value-channel indices", () => {
    const fig = figure({ curves: [{ book: "Co", x: "A", y: "C" }] });
    expect(figureChannelSelection(fig, ds)).toEqual({
      xKey: null,
      yKeys: [1],
      styles: {},
      labels: {},
      errKeys: {},
      hiddenChannels: [],
    });
  });

  it("selects a non-default x channel when the curve's x is not the dataset x", () => {
    const fig = figure({ curves: [{ book: "Co", x: "B", y: "C" }] });
    expect(figureChannelSelection(fig, ds)).toEqual({
      xKey: 0,
      yKeys: [1],
      styles: {},
      labels: {},
      errKeys: {},
      hiddenChannels: [],
    });
  });

  it("binds a text (category) X column to the row-index X instead of dropping the curves", () => {
    // Origin plots a category X at index 1..n; the book's X never became
    // numeric (`x_column_name` empty, `.time` = the row index). Before, the
    // curves' x "A" matched nothing and the figure fell back to every channel.
    const cat = book("b2", "Moke:Book3", {
      origin_book: "Book3",
      x_column_name: "",
      origin_column_names: ["B", "C", "D", "E"],
      column_designations: { A: "X", B: "Y", C: "Y", D: "Y", E: "Y" },
      origin_text_columns: { A: ["As deposited", "325 °C", "525 °C"] },
    });
    const fig = figure({
      curves: [
        { book: "Book3", x: "A", y: "C" },
        { book: "Book3", x: "A", y: "E" },
      ],
    });
    expect(figureChannelSelection(fig, cat)).toMatchObject({ xKey: null, yKeys: [1, 3] });
    // A text column that is NOT a designated X is never taken for the X.
    const notX = book("b3", "Moke:Book3", {
      ...cat.data.metadata,
      column_designations: { A: "L", B: "Y", C: "Y", D: "Y", E: "Y" },
    });
    expect(figureChannelSelection(fig, notX)).toBeNull();
  });

  it("collects multiple curves, deduplicated", () => {
    const fig = figure({
      curves: [
        { book: "Co", x: "A", y: "B" },
        { book: "Co", x: "A", y: "C" },
        { book: "Co", x: "A", y: "C" },
      ],
    });
    expect(figureChannelSelection(fig, ds)).toEqual({
      xKey: null,
      yKeys: [0, 1],
      styles: {},
      labels: {},
      errKeys: {},
      hiddenChannels: [],
    });
  });

  it("maps decoded line/scatter styles onto the plotted channels", () => {
    const fig = figure({
      curves: [
        { book: "Co", x: "A", y: "B", style: "scatter" }, // ch 0 → markers, no line
        { book: "Co", x: "A", y: "C", style: "line" }, // ch 1 → line at default width
      ],
    });
    expect(figureChannelSelection(fig, ds)).toEqual({
      xKey: null,
      yKeys: [0, 1],
      styles: { 0: { marker: true, width: 0, markerSize: 5 }, 1: { width: 1.5 } },
      labels: {},
      errKeys: {},
      hiddenChannels: [],
    });
  });

  it("carries decoded color + symbol into the channel styles", () => {
    const fig = figure({
      curves: [
        { book: "Co", x: "A", y: "B", style: "scatter", color: "#F14040", symbol: "triangle" },
      ],
    });
    expect(figureChannelSelection(fig, ds)).toEqual({
      xKey: null,
      yKeys: [0],
      styles: { 0: { marker: true, width: 0, color: "#F14040", markerShape: "triangle", markerSize: 5 } },
      labels: {},
      errKeys: {},
      hiddenChannels: [],
    });
  });

  it("returns null when no curve targets this book (default view stands)", () => {
    const fig = figure({ curves: [{ book: "Other", x: "A", y: "B" }] });
    expect(figureChannelSelection(fig, ds)).toBeNull();
  });

  it("returns null instead of selecting a decoded but entirely empty curve", () => {
    const empty = {
      ...ds,
      data: { ...ds.data, values: ds.data.values.map(() => [1, Number.NaN]) },
    };
    const fig = figure({ curves: [{ book: "Co", x: "A", y: "C" }] });
    expect(figureChannelSelection(fig, empty)).toBeNull();
  });

  it("returns null with no curves or no origin_column_names metadata", () => {
    expect(figureChannelSelection(figure(), ds)).toBeNull();
    const bare = book("b2", "bare", { origin_book: "Co" });
    expect(figureChannelSelection(figure({ curves: [{ book: "Co", x: "A", y: "B" }] }), bare)).toBeNull();
  });

  it("skips letters that aren't decodable channels (e.g. text columns)", () => {
    const fig = figure({
      curves: [
        { book: "Co", x: "A", y: "Z" }, // dropped column — no channel
        { book: "Co", x: "A", y: "B" },
      ],
    });
    expect(figureChannelSelection(fig, ds)).toEqual({
      xKey: null,
      yKeys: [0],
      styles: {},
      labels: {},
      errKeys: {},
      hiddenChannels: [],
    });
  });

  // Fix #4: decoded legend_labels wired into per-channel seriesLabels.
  it("maps decoded legend labels onto the bound curves, in curve-binding order", () => {
    const fig = figure({
      legend_labels: ["Nb", "Nb/Al"],
      curves: [
        { book: "Co", x: "A", y: "B" },
        { book: "Co", x: "A", y: "C" },
      ],
    });
    expect(figureChannelSelection(fig, ds)).toEqual({
      xKey: null,
      yKeys: [0, 1],
      styles: {},
      labels: { 0: "Nb", 1: "Nb/Al" },
      errKeys: {},
      hiddenChannels: [],
    });
  });

  it("applies only the matching prefix when the legend list is shorter than the bound curves (never crashes)", () => {
    const fig = figure({
      legend_labels: ["Nb"], // only the first curve's caption decoded
      curves: [
        { book: "Co", x: "A", y: "B" },
        { book: "Co", x: "A", y: "C" },
      ],
    });
    expect(figureChannelSelection(fig, ds)).toEqual({
      xKey: null,
      yKeys: [0, 1],
      styles: {},
      labels: { 0: "Nb" }, // channel 1 (curve 2) keeps its default label
      errKeys: {},
      hiddenChannels: [],
    });
  });

  it("skips a blank legend slot (a gap in Origin's \\l(n) numbering) without an empty-string override", () => {
    const fig = figure({
      legend_labels: ["", "Nb/Au"], // slot 1 undecoded
      curves: [
        { book: "Co", x: "A", y: "B" },
        { book: "Co", x: "A", y: "C" },
      ],
    });
    expect(figureChannelSelection(fig, ds)).toEqual({
      xKey: null,
      yKeys: [0, 1],
      styles: {},
      labels: { 1: "Nb/Au" },
      errKeys: {},
      hiddenChannels: [],
    });
  });

  it("ignores an absent/empty legend_labels list entirely (no override)", () => {
    const fig = figure({ curves: [{ book: "Co", x: "A", y: "B" }] });
    expect(figureChannelSelection(fig, ds)).toEqual({
      xKey: null,
      yKeys: [0],
      styles: {},
      labels: {},
      errKeys: {},
      hiddenChannels: [],
    });
  });

  // Owner repro (PNR.opj live import): untouched auto-template legend text
  // ("%(1)"/"%(2)") must resolve to the bound column's own display name, not
  // show the raw Origin code.
  it("resolves an auto-template legend_labels entry (%(n)) to the bound curve's column long name", () => {
    const dsNamed: Dataset = {
      id: "b9",
      name: "XAS:Co",
      data: {
        time: [0],
        values: [[1, 2]],
        labels: ["Temperature (K)", "Resistance (Ohm)"],
        units: ["K", "Ohm"],
        metadata: { origin_book: "Co", x_column_name: "A", origin_column_names: ["B", "C"] },
      },
    };
    const fig = figure({
      legend_labels: ["%(1)", "%(2)"],
      curves: [
        { book: "Co", x: "A", y: "B" },
        { book: "Co", x: "A", y: "C" },
      ],
    });
    expect(figureChannelSelection(fig, dsNamed)).toEqual({
      xKey: null,
      yKeys: [0, 1],
      styles: {},
      labels: { 0: "Temperature (K)", 1: "Resistance (Ohm)" },
      errKeys: {},
      hiddenChannels: [],
    });
  });

  it("falls back to the column short name for %(n) when the dataset has no long name for that channel", () => {
    const dsNoLongNames: Dataset = {
      id: "b10",
      name: "XAS:Co",
      data: {
        time: [0],
        values: [[1, 2]],
        labels: ["", ""], // no long name decoded for either column
        units: ["", ""],
        metadata: { origin_book: "Co", x_column_name: "A", origin_column_names: ["B", "C"] },
      },
    };
    const fig = figure({
      legend_labels: ["%(1)", "%(2)"],
      curves: [
        { book: "Co", x: "A", y: "B" },
        { book: "Co", x: "A", y: "C" },
      ],
    });
    expect(figureChannelSelection(fig, dsNoLongNames)).toEqual({
      xKey: null,
      yKeys: [0, 1],
      styles: {},
      labels: { 0: "B", 1: "C" }, // short (column-letter) fallback
      errKeys: {},
      hiddenChannels: [],
    });
  });

  it("never shows an unresolvable legend code: the series keeps its own name", () => {
    const ds: Dataset = {
      id: "b12",
      name: "Hc2:Co",
      data: {
        time: [0],
        values: [[1, 2]],
        labels: ["Hc2", "Tc"],
        units: ["", ""],
        metadata: { origin_book: "Co", x_column_name: "A", origin_column_names: ["B", "C"] },
      },
    };
    // `%(7,@LG)`: an @-modifier this reader does not interpret; `%(9)`: no 9th curve.
    const fig = figure({
      legend_labels: ["\\l(1) %(7,@LG)", "%(9)"],
      curves: [
        { book: "Co", x: "A", y: "B" },
        { book: "Co", x: "A", y: "C" },
      ],
    });
    expect(figureChannelSelection(fig, ds)?.labels).toEqual({});
    expect(legendCaption("%(1) up", ["Hc2"])).toBe("Hc2 up");
    expect(legendCaption("$(page.name)", ["Hc2"])).toBeUndefined();
  });

  // Item A (PNR.opj Book14 Graph11 repro): the multi-panel path never
  // applied error pairing / hidden-channel suppression at all — this is the
  // chokepoint that now threads a book's Origin worksheet designations
  // (errorbars.originErrKeys/originHiddenChannels) into the resolved
  // selection, so `resolveFigurePanels` can build whiskers instead of a
  // spurious series for a "Y-error" column.
  it("threads a book's Origin Y-error pairing + hidden channels into the resolved selection", () => {
    const dsErr: Dataset = {
      id: "b11",
      name: "PNR:Book14",
      data: {
        time: [0],
        values: [[1, 2]], // SA, dSA
        labels: ["SA", "dSA"],
        units: ["", ""],
        metadata: {
          origin_book: "Book14",
          x_column_name: "A",
          origin_column_names: ["B", "C"], // B=SA (value ch 0), C=dSA (value ch 1)
          column_designations: { B: "Y", C: "Y-error" },
        },
      },
    };
    const fig = figure({ curves: [{ book: "Book14", x: "A", y: "B" }] });
    expect(figureChannelSelection(fig, dsErr)).toEqual({
      xKey: null,
      yKeys: [0],
      styles: {},
      labels: {},
      errKeys: { 0: 1 }, // SA (channel 0) <- dSA (channel 1)
      hiddenChannels: [1], // dSA never plots as its own series
    });
  });
});

describe("resolveLegendTemplate", () => {
  // curveNames[n - 1] = the nth curve's display name; index 2 (curve 3) is
  // deliberately undefined — an unresolved/unbound curve.
  const names = ["Temperature (K)", "Resistance (Ohm)", undefined, "Field (Oe)"];

  it("resolves a plain %(n) template to the nth curve's name", () => {
    expect(resolveLegendTemplate("%(1)", names)).toBe("Temperature (K)");
    expect(resolveLegendTemplate("%(2)", names)).toBe("Resistance (Ohm)");
    expect(resolveLegendTemplate("%(4)", names)).toBe("Field (Oe)");
  });

  it("resolves multiple %(n) codes within one string", () => {
    expect(resolveLegendTemplate("%(1) vs %(2)", names)).toBe("Temperature (K) vs Resistance (Ohm)");
  });

  it("strips a leading \\l(n) swatch marker (and its trailing whitespace) before resolving", () => {
    expect(resolveLegendTemplate("\\l(1) %(1)", names)).toBe("Temperature (K)");
    expect(resolveLegendTemplate("\\l(2)%(2)", names)).toBe("Resistance (Ohm)"); // no space either
  });

  it("passes through hand-typed literal legend text unchanged", () => {
    expect(resolveLegendTemplate("Nb/Al", names)).toBe("Nb/Al");
    expect(resolveLegendTemplate("R↑↑", names)).toBe("R↑↑"); // "R↑↑", hc2/PNR corpus form
    expect(resolveLegendTemplate("", names)).toBe("");
  });

  it("leaves a %(n) code unresolved (raw) when that curve's name is unavailable", () => {
    expect(resolveLegendTemplate("%(3)", names)).toBe("%(3)"); // names[2] is undefined
    expect(resolveLegendTemplate("%(11)", names)).toBe("%(11)"); // out of range entirely
  });

  it("leaves an @-modifier template unresolved rather than guessing its meaning (seen live in Hc2 data.opju Graph40)", () => {
    expect(resolveLegendTemplate("%(7,@LG)", names)).toBe("%(7,@LG)");
    expect(resolveLegendTemplate("\\l(7) %(7,@LG)", names)).toBe("%(7,@LG)"); // swatch still stripped
  });
});

describe("buildOriginFigureEntries", () => {
  it("tags each figure with the stem and its resolved (or null) dataset id", () => {
    const candidates = [
      book("b1", "XRD:Book1", { origin_book: "Book1" }),
      book("b2", "XRD:Book2", { origin_book: "Book2" }),
    ];
    const figures = [figure({ name: "Graph1", source_hint: "Book1" }), figure({ name: "Graph2", source_hint: "gone" })];
    const entries = buildOriginFigureEntries("XRD", figures, candidates);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ stem: "XRD", datasetId: "b1" });
    expect(entries[1]).toMatchObject({ stem: "XRD", datasetId: null });
    expect(new Set(entries.map((e) => e.id)).size).toBe(2); // stable, unique ids
    // Each entry carries the import's sibling dataset ids (for overlay scoping).
    expect(entries[0].siblingIds).toEqual(["b1", "b2"]);
    expect(entries[1].siblingIds).toEqual(["b1", "b2"]);
  });

  it("gives two imports of a SAME-named file disjoint ids (no cross-import collision)", () => {
    const figs = [figure({ name: "Graph1" })];
    // Two separate imports of XRD.opj -> different dataset ids each time.
    const a = buildOriginFigureEntries("XRD", figs, [book("a1", "XRD:Book1", { origin_book: "Book1" })]);
    const b = buildOriginFigureEntries("XRD", figs, [book("b9", "XRD:Book1", { origin_book: "Book1" })]);
    expect(a[0].id).not.toBe(b[0].id); // keyed on the import-unique sibling id
    expect(a[0].siblingIds).toEqual(["a1"]);
    expect(b[0].siblingIds).toEqual(["b9"]);
  });
});

describe("figureLabel", () => {
  it("suffixes layers >= 2 with the layer number", () => {
    const entry = { id: "f1", stem: "M", datasetId: "b1", siblingIds: [], figure: figure({ name: "Graph4", layer: 2 }) };
    expect(figureLabel(entry)).toBe("Graph4 · layer 2");
    const l1 = { id: "f2", stem: "M", datasetId: "b1", siblingIds: [], figure: figure({ name: "Graph4", layer: 1 }) };
    expect(figureLabel(l1)).toBe("Graph4");
  });


  it("puts the window name first and a readable annotation after it", () => {
    const entry = { id: "f1", stem: "XRD", datasetId: "b1", siblingIds: [], figure: figure({ name: "Graph1", annotations: ["Si (004)"] }) };
    expect(figureLabel(entry)).toBe("Graph1 — Si (004)");
    // The annotation alone only when the window has no name.
    const nameless = { ...entry, figure: figure({ name: "", annotations: ["Si (004)"] }) };
    expect(figureLabel(nameless)).toBe("Si (004)");
  });

  it("rejects junk annotations, so two graphs never share an unreadable label", () => {
    // Re-audit #3: Graph1 and Graph2 both read "?iiiiii".
    const label = (name: string, note: string) =>
      figureLabel({ id: name, stem: "B", datasetId: "b1", siblingIds: [], figure: figure({ name, annotations: [note] }) });
    expect(label("Graph1", "?iiiiii")).toBe("Graph1");
    expect(label("Graph2", "?iiiiii")).toBe("Graph2");
    for (const junk of ["\\b(", "ab\ufffdcd", "x\u0001y", "a??b", "---", "Graph2"]) {
      expect(label("Graph2", junk)).toBe("Graph2");
    }
    expect(label("Graph5", "A".repeat(60))).toBe(`Graph5 — ${"A".repeat(39)}…`);
  });

  it("never shows a raw Origin substitution code as the title", () => {
    // CYCLING.opj's first annotation is the auto X title `%(?X)`; with no
    // decoded X title it is no title, and the window name stands in.
    const raw = figure({ name: "Graph3", annotations: ["%(?X)", "Capacity (mAh/g)"] });
    expect(figureLabel({ id: "f1", stem: "C", datasetId: "b1", siblingIds: [], figure: raw })).toBe("Graph3");
    for (const code of ["%(1)", "rM%(", "$(page.name)", "%(?Y) vs %(?X)"]) {
      const f = figure({ name: "Graph7", annotations: [code] });
      expect(figureLabel({ id: "f2", stem: "C", datasetId: "b1", siblingIds: [], figure: f })).toBe("Graph7");
    }
    // Resolved where the referenced title is known.
    const known = figure({ name: "Graph3", annotations: ["%(?Y) vs %(?X)"], x_title: "Cycle", y_title: "Capacity" });
    expect(figureLabel({ id: "f3", stem: "C", datasetId: "b1", siblingIds: [], figure: known })).toBe("Graph3 — Capacity vs Cycle");
  });

  it("falls back to the window name with no annotations", () => {
    const entry = { id: "f1", stem: "XRD", datasetId: "b1", siblingIds: [], figure: figure({ name: "Graph3", annotations: [] }) };
    expect(figureLabel(entry)).toBe("Graph3");
  });
});

describe("doubleYPartner", () => {
  const curve = (y: string): OriginCurve => ({ book: "B1", x: "A", y });

  const layerEntry = (
    id: string,
    layer: number,
    datasetId: string | null,
    curves: OriginCurve[] | undefined,
    siblingIds: string[] = ["imp1"], // same import unless a test overrides
  ): OriginFigureEntry => ({
    id,
    stem: "Moke",
    datasetId,
    siblingIds,
    figure: figure({ name: "Graph7", layer, curves }),
  });

  it("finds the other layer's entry for a genuine double-Y pair, symmetrically", () => {
    const l1 = layerEntry("f1", 1, "d1", [curve("B")]);
    const l2 = layerEntry("f2", 2, "d1", [curve("C")]);
    expect(doubleYPartner(l1, [l1, l2])).toBe(l2);
    expect(doubleYPartner(l2, [l1, l2])).toBe(l1);
  });

  it("returns null when more than 2 layers share the window name (composite/panel window)", () => {
    const l1 = layerEntry("f1", 1, "d1", [curve("B")]);
    const l2 = layerEntry("f2", 2, "d1", [curve("C")]);
    const l3 = layerEntry("f3", 3, "d1", [curve("D")]);
    expect(doubleYPartner(l1, [l1, l2, l3])).toBeNull();
  });

  it("returns null when the two layers resolved to different datasets", () => {
    const l1 = layerEntry("f1", 1, "d1", [curve("B")]);
    const l2 = layerEntry("f2", 2, "d2", [curve("C")]);
    expect(doubleYPartner(l1, [l1, l2])).toBeNull();
  });

  it("returns null when either datasetId is unresolved (null)", () => {
    const l1 = layerEntry("f1", 1, null, [curve("B")]);
    const l2 = layerEntry("f2", 2, "d1", [curve("C")]);
    expect(doubleYPartner(l1, [l1, l2])).toBeNull();
  });

  it("returns null when either layer has no decoded curves", () => {
    const l1 = layerEntry("f1", 1, "d1", []);
    const l2 = layerEntry("f2", 2, "d1", [curve("C")]);
    expect(doubleYPartner(l1, [l1, l2])).toBeNull();
    const l1b = layerEntry("f1", 1, "d1", undefined);
    expect(doubleYPartner(l1b, [l1b, l2])).toBeNull();
  });

  it("returns null for a single-layer figure (no partner shares the name)", () => {
    const l1 = layerEntry("f1", 1, "d1", [curve("B")]);
    expect(doubleYPartner(l1, [l1])).toBeNull();
  });

  // falcon fig_data: two layers of one book on STACKED frames (decoded) are two
  // panels, not a right axis; a coincident frame is Origin's y2 idiom.
  const framed = (e: OriginFigureEntry, frame: { left: number; top: number; right: number; bottom: number }): OriginFigureEntry =>
    ({ ...e, figure: { ...e.figure, frame } });

  it("returns null for two decoded STACKED frames, and pairs two COINCIDENT ones", () => {
    const l1 = framed(layerEntry("f1", 1, "d1", [curve("B")]), { left: 548, top: 96, right: 6572, bottom: 2081 });
    const stacked = framed(layerEntry("f2", 2, "d1", [curve("C")]), { left: 548, top: 2320, right: 6572, bottom: 4305 });
    expect(doubleYPartner(l1, [l1, stacked])).toBeNull();
    expect(doubleYPartner(stacked, [l1, stacked])).toBeNull();
    const same = framed(layerEntry("f2", 2, "d1", [curve("C")]), { ...l1.figure.frame! });
    expect(doubleYPartner(l1, [l1, same])).toBe(same);
  });

  it("keeps the idiom when a frame is not decoded (nothing proves two panels)", () => {
    const l1 = framed(layerEntry("f1", 1, "d1", [curve("B")]), { left: 548, top: 96, right: 6572, bottom: 2081 });
    const l2 = layerEntry("f2", 2, "d1", [curve("C")]);
    expect(doubleYPartner(l1, [l1, l2])).toBe(l2);
  });
});

describe("figureLayerFamily", () => {
  const layerEntry = (
    id: string,
    layer: number,
    datasetId: string | null,
    curves: OriginCurve[] | undefined,
    overrides: Partial<Pick<OriginFigureEntry, "stem" | "siblingIds">> = {},
  ): OriginFigureEntry => ({
    id,
    stem: overrides.stem ?? "Moke",
    datasetId,
    siblingIds: overrides.siblingIds ?? ["imp1"],
    figure: figure({ name: "Graph7", layer, curves }),
  });

  it("collects every same-window layer, sorted by layer number ascending", () => {
    const l3 = layerEntry("f3", 3, "d1", []);
    const l1 = layerEntry("f1", 1, "d1", []);
    const l2 = layerEntry("f2", 2, "d1", []);
    // Deliberately out-of-order input — the family must come back sorted.
    expect(figureLayerFamily(l1, [l3, l1, l2]).map((e) => e.id)).toEqual(["f1", "f2", "f3"]);
  });

  it("scopes to the SAME import (siblingIds[0]) so a same-named window from a different import doesn't join", () => {
    const l1 = layerEntry("f1", 1, "d1", [], { siblingIds: ["impA"] });
    const l2 = layerEntry("f2", 2, "d1", [], { siblingIds: ["impA"] });
    const other = layerEntry("f9", 1, "d9", [], { siblingIds: ["impB"] });
    expect(figureLayerFamily(l1, [l1, l2, other]).map((e) => e.id)).toEqual(["f1", "f2"]);
  });

  it("leaves a layer wholly off its page out of the family, and opens it alone (F-370)", () => {
    const l1 = layerEntry("f1", 1, "d1", []);
    const l2 = layerEntry("f2", 2, "d1", []);
    const off: OriginFigureEntry = { ...layerEntry("f3", 3, "d1", []), figure: { ...figure({ name: "Graph7", layer: 3 }), off_page: true } };
    expect(figureLayerFamily(l1, [l1, l2, off]).map((e) => e.id)).toEqual(["f1", "f2"]);
    expect(figureLayerFamily(l2, [l1, l2, off]).map((e) => e.id)).toEqual(["f1", "f2"]);
    expect(figureLayerFamily(off, [l1, l2, off]).map((e) => e.id)).toEqual(["f3"]);
  });

  it("returns just itself for a nameless figure or one with no same-window siblings", () => {
    const l1 = layerEntry("f1", 1, "d1", []);
    expect(figureLayerFamily(l1, [l1]).map((e) => e.id)).toEqual(["f1"]);
    const nameless: OriginFigureEntry = { ...l1, figure: { ...l1.figure, name: "" } };
    expect(figureLayerFamily(nameless, [nameless, l1])).toEqual([nameless]);
  });
});

describe("resolveFigurePanels", () => {
  const ds1 = book("d1", "M:Book1", {
    origin_book: "Book1",
    x_column_name: "A",
    origin_column_names: ["B", "C"],
  });
  const ds2 = book("d2", "M:Book2", {
    origin_book: "Book2",
    x_column_name: "A",
    origin_column_names: ["B"],
  });

  const entry = (
    id: string,
    layer: number,
    datasetId: string | null,
    figOverrides: Partial<OriginFigure>,
  ): OriginFigureEntry => ({
    id,
    stem: "M",
    datasetId,
    siblingIds: [datasetId ?? "none"],
    figure: figure({ name: "Graph9", layer, ...figOverrides }),
  });

  it("resolves every family member's dataset + channel selection + axis state", () => {
    const l1 = entry("f1", 1, "d1", {
      x_from: 0, x_to: 10, y_from: 0, y_to: 50, x_title: "Time", y_title: "V",
      curves: [{ book: "Book1", x: "A", y: "B" }],
    });
    const l2 = entry("f2", 2, "d2", {
      x_from: 0, x_to: 20, y_from: -1, y_to: 1, y_log: false,
      curves: [{ book: "Book2", x: "A", y: "B" }],
    });
    const panels = resolveFigurePanels([l1, l2], [ds1, ds2]);
    expect(panels).toEqual([
      { sourceFigureIds: ["f1"], datasetId: "d1", xKey: null, yKeys: [0], xLim: [0, 10], yLim: [0, 50], xLog: false, yLog: true, xAxisLabel: "Time", yAxisLabel: "V", seriesStyles: {}, seriesLabels: {}, errKeys: {}, hiddenChannels: [], xStep: null, yStep: null, annotations: [], regionShades: [] },
      { sourceFigureIds: ["f2"], datasetId: "d2", xKey: null, yKeys: [0], xLim: [0, 20], yLim: [-1, 1], xLog: false, yLog: false, xAxisLabel: undefined, yAxisLabel: undefined, seriesStyles: {}, seriesLabels: {}, errKeys: {}, hiddenChannels: [], xStep: null, yStep: null, annotations: [], regionShades: [] },
    ]);
  });

  it("carries each layer's decoded steps, annotations, and region shades", () => {
    const l1 = entry("f1", 1, "d1", {
      x_from: 0, x_to: 10, y_from: 0, y_to: 50, x_step: 2, y_step: 10,
      curves: [{ book: "Book1", x: "A", y: "B" }],
      annotation_marks: [{ text: "panel 1 label", x: 5, y: 25 }],
      region_shades: [{ x1: 2, x2: 4, y1: 10, y2: 20, fill: "#99AABB" }],
    });
    const l2 = entry("f2", 2, "d2", {
      x_from: 0, x_to: 20, y_from: -1, y_to: 1,
      curves: [{ book: "Book2", x: "A", y: "B" }],
      // no x_step/y_step/marks decoded on this layer
    });
    const panels = resolveFigurePanels([l1, l2], [ds1, ds2]);
    expect(panels?.[0].xStep).toBe(2);
    expect(panels?.[0].yStep).toBe(10);
    expect(panels?.[0].annotations).toEqual([
      { id: "figann-f1-0-0", x: 5, y: 25, text: "panel 1 label", corner: true },
    ]);
    expect(panels?.[0].regionShades).toEqual([
      { id: "figshade-f1-0-0", x1: 2, x2: 4, y1: 10, y2: 20, fill: "#99AABB" },
    ]);
    expect(panels?.[1].xStep).toBeNull();
    expect(panels?.[1].yStep).toBeNull();
    expect(panels?.[1].annotations).toEqual([]);
    expect(panels?.[1].regionShades).toEqual([]);
  });

  it("carries each layer's decoded legend_labels into its own seriesLabels", () => {
    const l1 = entry("f1", 1, "d1", {
      legend_labels: ["Field-cooled"],
      legend_title: "Cooling sweep",
      legend_pos: { x: 2, y: 40 },
      x_from: 0, x_to: 10, y_from: 0, y_to: 50, x_log: false, y_log: false,
      curves: [{ book: "Book1", x: "A", y: "B" }],
    });
    const panels = resolveFigurePanels([l1, entry("f2", 2, "d2", { curves: [{ book: "Book2", x: "A", y: "B" }] })], [ds1, ds2]);
    expect(panels?.[0].seriesLabels).toEqual({ 0: "Field-cooled" });
    expect(panels?.[0].legendTitle).toBe("Cooling sweep");
    expect(panels?.[0].legendFrameXY?.[0]).toBeCloseTo(0.2);
    expect(panels?.[0].legendFrameXY?.[1]).toBeCloseTo(0.2);
  });

  // Ledger R-36 (#787 / #791): a layer whose recorded curves are all left out
  // (or none resolves) used to return null for the WHOLE page, which then
  // collapsed to one panel. It keeps its cell, plots nothing, and says why
  // (the single-layer fail-closed rule, B-04) -- never a phantom curve.
  it("keeps the page when one layer is a color map, whose cell says how to open it (F-1665)", () => {
    const l1 = entry("f1", 1, "d1", { curves: [{ book: "Book1", x: "A", y: "B" }] });
    const map = entry("f2", 2, "d2", { x_from: 0, x_to: 5, curves: [], map: { kind: "heatmap" } as never });
    const panels = resolveFigurePanels([l1, map], [ds1, ds2]);
    expect(panels?.map((p) => p.yKeys)).toEqual([[0], []]);
    expect(panels?.[1].emptyNote).toContain("Layer 2 is a color map");
    expect(resolveFigurePanels([map, { ...map, id: "f3" }], [ds1, ds2])).toBeNull(); // NEG: no curve panel at all
  });

  it("keeps a layer whose curves were all LEFT OUT as an empty panel with its note", () => {
    const l1 = entry("f1", 1, "d1", { curves: [{ book: "Book1", x: "A", y: "B" }] });
    const l2 = entry("f2", 2, "d2", {
      x_from: 0, x_to: 5, y_from: 0, y_to: 9,
      curves: [],
      curve_sheet_omitted: [{ book: "Book2", x: "A", y: "B", recorded: "Book2", reason: "plot_type_not_drawn" }],
    });
    const panels = resolveFigurePanels([l1, l2], [ds1, ds2]);
    expect(panels?.map((p) => [p.datasetId, p.yKeys, p.emptyNote])).toEqual([
      ["d1", [0], undefined],
      ["d2", [], "Left out of this page: Book2 column B (X A): Origin draws it as a plot type not rebuilt here (e.g. a pie in a page of several graphs)"], // the layer's own omission, worded
    ]);
    expect(panels?.[1].xLim).toEqual([0, 5]); // its own axes: the cell keeps Origin's frame
    expect(panels?.[1].yLim).toEqual([0, 9]);
    expect(spatialPlottedChannels(panels![1])).toEqual([]); // nothing reaches the plot
  });

  it("keeps a layer with no dataset of its own as an empty panel on a page book", () => {
    const l1 = entry("f1", 1, "d1", { curves: [{ book: "Book1", x: "A", y: "B" }] });
    const l2 = entry("f2", 2, null, { curves: [{ book: "Book2", x: "A", y: "B" }] });
    const panels = resolveFigurePanels([l1, l2], [ds1, ds2]);
    expect(panels?.map((p) => [p.datasetId, p.yKeys, p.emptyNote])).toEqual([
      ["d1", [0], undefined],
      ["d1", [], NO_RESOLVED_CURVES_REASON],
    ]);
  });

  it("keeps a layer whose recorded curves map to nothing as an empty panel, never every channel", () => {
    const l1 = entry("f1", 1, "d1", { curves: [{ book: "Book1", x: "A", y: "B" }] });
    const l2 = entry("f2", 2, "d2", { curves: [{ book: "Elsewhere", x: "A", y: "B" }] }); // wrong book -> no selection
    const panels = resolveFigurePanels([l1, l2], [ds1, ds2]);
    expect(panels?.[1].yKeys).toEqual([]);
    expect(panels?.[1].emptyNote).toBe(NO_RESOLVED_CURVES_REASON);
  });

  it("returns null (all-or-nothing) for a layer with NO curve evidence that does not resolve, or a page that draws nothing", () => {
    const l1 = entry("f1", 1, "d1", { curves: [{ book: "Book1", x: "A", y: "B" }] });
    expect(resolveFigurePanels([l1, entry("f2", 2, null, { curves: [] })], [ds1, ds2])).toBeNull();
    const gone = { curves: [], curve_sheet_omitted: [{ book: "Book1", x: "A", y: "B", recorded: "Book1", reason: "plot_type_not_drawn" }] };
    expect(resolveFigurePanels([entry("f1", 1, "d1", gone), entry("f2", 2, "d2", gone)], [ds1, ds2])).toBeNull();
  });

  // Item A (PNR.opj Book14 Graph11 repro): each panel carries its OWN book's
  // errKeys/hiddenChannels through from `figureChannelSelection`.
  it("carries each panel's own book errKeys/hiddenChannels through", () => {
    const dsErr = book("d3", "PNR:Book14", {
      origin_book: "Book14",
      x_column_name: "A",
      origin_column_names: ["B", "C"], // B=SA (ch 0), C=dSA (ch 1)
      column_designations: { B: "Y", C: "Y-error" },
    });
    const l1 = entry("f1", 1, "d3", { curves: [{ book: "Book14", x: "A", y: "B" }] });
    const l2 = entry("f2", 2, "d2", { curves: [{ book: "Book2", x: "A", y: "B" }] });
    const panels = resolveFigurePanels([l1, l2], [dsErr, ds2]);
    expect(panels?.[0].errKeys).toEqual({ 0: 1 });
    expect(panels?.[0].hiddenChannels).toEqual([1]);
    // ds2 has no column_designations metadata — no error pairing to carry.
    expect(panels?.[1].errKeys).toEqual({});
    expect(panels?.[1].hiddenChannels).toEqual([]);
  });

  // Item B (decode-plan #36 residual, PNR.opj Graph11): an EXPLICITLY blank
  // decoded x_title ("" — the owner hand-deleted a redundant per-panel
  // label) must come through as `null` (force blank), distinct from an
  // UNDECODED one (undefined — auto-derive stays the fallback). yAxisLabel
  // keeps the pre-existing `|| undefined` behaviour (item B scopes the
  // title-fidelity fix to x only).
  it("maps an explicitly blank decoded x_title to null, distinct from an undecoded one", () => {
    const l1 = entry("f1", 1, "d1", { x_title: "", curves: [{ book: "Book1", x: "A", y: "B" }] });
    const l2 = entry("f2", 2, "d2", { curves: [{ book: "Book2", x: "A", y: "B" }] }); // x_title never set
    const l3 = entry("f3", 3, "d1", { x_title: "Q (nm-1)", curves: [{ book: "Book1", x: "A", y: "B" }] });
    const panels = resolveFigurePanels([l1, l2, l3], [ds1, ds2, ds1]);
    expect(panels?.[0].xAxisLabel).toBeNull(); // explicit blank -> force nothing
    expect(panels?.[1].xAxisLabel).toBeUndefined(); // undecoded -> auto-derive stands
    expect(panels?.[2].xAxisLabel).toBe("Q (nm-1)"); // real text passes through
  });
});

describe("coincidentOverlayGroups / resolveSpatialPanels (decode-plan #36/#54 residuals — PNR/S7/Book33 repro)", () => {
  // Same dataset for every entry in these tests: a real double-Y pair always
  // shares a book (`doubleYPartner`'s own check, reused here).
  const ds = book("d1", "PNR:Book33", {
    origin_book: "Book33",
    x_column_name: "A",
    origin_column_names: ["B", "C", "D"],
  });

  const entry = (
    id: string,
    layer: number,
    figOverrides: Partial<OriginFigure>,
    datasetId: string | null = "d1",
  ): OriginFigureEntry => ({
    id,
    stem: "PNR",
    datasetId,
    siblingIds: [datasetId ?? "none"],
    figure: figure({ name: "Graph24", layer, curves: [{ book: "Book33", x: "A", y: "B" }], ...figOverrides }),
  });

  // Exact frame quads from the real repro (PNR.opj Graph24, 2026-07-09):
  // layer 1 (Reflectivity) sits in its own top frame; layers 2 (Nuclear SLD,
  // host) and 3 (Magnetic SLD, y2) decode BYTE-IDENTICAL frames.
  const topFrame = { left: 867, top: 667, right: 6686, bottom: 2222 };
  const bottomFrame = { left: 867, top: 2701, right: 6686, bottom: 4256 };
  const page = { width: 7582, height: 5127 };

  const reflectivity = entry("f1", 1, {
    frame: topFrame,
    page,
    x_from: 0.008, x_to: 0.075, x_log: false,
    y_from: 8e-6, y_to: 2.0, y_log: true,
  });
  const nuclearSld = entry("f2", 2, {
    frame: bottomFrame,
    page,
    x_from: 2950, x_to: 3550, x_log: false,
    y_from: -1, y_to: 10, y_log: false,
    y_title: "Nuclear SLD",
    curves: [{ book: "Book33", x: "A", y: "C" }], // channel index 1
  });
  const magneticSld = entry("f3", 3, {
    frame: bottomFrame,
    page,
    x_from: 2950, x_to: 3550, x_log: false, // SAME x-range as the host — shares its x axis
    y_from: -0.5, y_to: 2.5, y_log: false, // DIFFERENT y-range — a distinct scale
    y_title: "",
    y2_title: "Magnetic SLD",
    curves: [{ book: "Book33", x: "A", y: "D" }], // channel index 2 — distinct from the host's
  });

  describe("coincidentOverlayGroups", () => {
    it("groups the frame-coincident host/y2 layers, host = lower layer number; the rest stay singleton", () => {
      const groups = coincidentOverlayGroups([reflectivity, nuclearSld, magneticSld]);
      expect(groups).toEqual([{ indices: [0] }, { indices: [1, 2] }]);
    });

    it("does not group when the y-ranges are the same (two real panels, not a double-Y)", () => {
      const sameY = entry("f3", 3, { frame: bottomFrame, page, x_from: 2950, x_to: 3550, y_from: -1, y_to: 10, y_log: false });
      expect(coincidentOverlayGroups([nuclearSld, sameY])).toEqual([{ indices: [0] }, { indices: [1] }]);
    });

    it("does not group when the x-ranges differ (not sharing the host's x axis)", () => {
      const differentX = entry("f3", 3, {
        frame: bottomFrame, page, x_from: 0, x_to: 100, y_from: -0.5, y_to: 2.5,
      });
      expect(coincidentOverlayGroups([nuclearSld, differentX])).toEqual([{ indices: [0] }, { indices: [1] }]);
    });

    it("does not group across different datasets", () => {
      const otherDs = entry("f3", 3, { frame: bottomFrame, page, x_from: 2950, x_to: 3550, y_from: -0.5, y_to: 2.5 }, "d2");
      expect(coincidentOverlayGroups([nuclearSld, otherDs])).toEqual([{ indices: [0] }, { indices: [1] }]);
    });

    it("does not group when either layer has no decoded curves", () => {
      const noCurves = { ...magneticSld, figure: { ...magneticSld.figure, curves: [] } };
      expect(coincidentOverlayGroups([nuclearSld, noCurves])).toEqual([{ indices: [0] }, { indices: [1] }]);
    });

    it("does not group frames that merely overlap, rather than coincide (a real geometry conflict)", () => {
      const partiallyOverlapping = entry("f3", 3, {
        frame: { left: 867, top: 3000, right: 6686, bottom: 4500 }, // shifted down — partial overlap only
        page, x_from: 2950, x_to: 3550, y_from: -0.5, y_to: 2.5,
      });
      expect(coincidentOverlayGroups([nuclearSld, partiallyOverlapping])).toEqual([{ indices: [0] }, { indices: [1] }]);
    });

    it("returns every layer as its own singleton group for a fully spatially-distinct family", () => {
      const third = entry("f3", 3, {
        frame: { left: 867, top: 4300, right: 6686, bottom: 5000 },
        page, x_from: 0, x_to: 1, y_from: 0, y_to: 1,
      });
      expect(coincidentOverlayGroups([reflectivity, nuclearSld, third])).toEqual([
        { indices: [0] },
        { indices: [1] },
        { indices: [2] },
      ]);
    });

    it("generalizes past 2: THREE frame-coincident layers form ONE group, host first then family order", () => {
      const thirdOverlay = entry("f4", 4, {
        frame: bottomFrame, page, x_from: 2950, x_to: 3550, x_log: false,
        y_from: -10, y_to: 10, y_log: false, // distinct from both host and magneticSld's y-range
        curves: [{ book: "Book33", x: "A", y: "B" }],
      });
      const groups = coincidentOverlayGroups([reflectivity, nuclearSld, magneticSld, thirdOverlay]);
      expect(groups).toEqual([{ indices: [0] }, { indices: [1, 2, 3] }]);
    });
  });

  describe("resolveSpatialPanels", () => {
    it("merges a frame-coincident y2 layer's region shades onto the y2 scale", () => {
      const host = {
        ...nuclearSld,
        figure: {
          ...nuclearSld.figure,
          region_shades: [{ x1: 3000, x2: 3100, y1: 1, y2: 2, fill: "#112233" }],
        },
      };
      const y2 = {
        ...magneticSld,
        figure: {
          ...magneticSld.figure,
          region_shades: [{ x1: 3200, x2: 3300, y1: 0, y2: 1, fill: "#445566" }],
        },
      };
      const result = resolveSpatialPanels([reflectivity, host, y2], [ds]);
      expect(result?.panels[1].regionShades).toEqual([
        { id: "figshade-f2-0-0", x1: 3000, x2: 3100, y1: 1, y2: 2, fill: "#112233" },
        { id: "figshade-f3-0-0", x1: 3200, x2: 3300, y1: 0, y2: 1, fill: "#445566", axis: 1 },
      ]);
    });

    it("collapses the PNR/S7/Book33 repro to 2 SPATIAL panels, the second carrying a y2 overlay", () => {
      const result = resolveSpatialPanels([reflectivity, nuclearSld, magneticSld], [ds]);
      expect(result).not.toBeNull();
      expect(result!.spatial).toBe(true);
      expect(result!.layout).toBe("tiled");
      expect(result!.panels).toHaveLength(2); // NOT 3 — layer 3 merged into layer 2's panel
      const [top, bottom] = result!.panels;
      expect(top.row).toBe(0);
      expect(bottom.row).toBe(1); // still a top/bottom 2-stack, not a 1x3 ordinal column
      // The bottom panel carries BOTH layers' channels (Nuclear SLD = C =
      // channel 1, Magnetic SLD = D = channel 2); y2Keys tags layer 3's.
      expect(bottom.yKeys).toEqual([1, 2]);
      expect(bottom.y2Keys).toEqual([2]);
      expect(bottom.y2Lim).toEqual([-0.5, 2.5]);
      expect(bottom.y2Log).toBe(false);
      // Prefers the y2 layer's own y2_title over its (blank) y_title.
      expect(bottom.y2AxisLabel).toBe("Magnetic SLD");
      expect(top.sourceFigureIds).toEqual(["f1"]);
      expect(bottom.sourceFigureIds).toEqual(["f2", "f3"]);
      expect(top.y2Keys ?? null).toBeNull();
      expect(result!.droppedOverlays).toBe(0); // only a 2-group here — nothing dropped
    });

    it("gives a merged panel the box sides of both layers (F-1527: PNR Graph24 lost its top line)", () => {
      const sided = (e: OriginFigureEntry, axis_sides: OriginFigure["axis_sides"]) => ({ ...e, figure: { ...e.figure, axis_sides } });
      const merged = (upper: OriginFigure["axis_sides"]) =>
        resolveSpatialPanels([sided(reflectivity, ["bottom", "left"]), sided(nuclearSld, ["bottom", "left"]), sided(magneticSld, upper)], [ds])!.panels;
      const off = { lines: { opposite: { line: false, ticks: false } } };
      expect(merged(["top", "right"])[1].fmt).toBeUndefined();
      expect(merged(["right"])[1].fmt).toEqual({ x: off });
      expect(merged([])[1].fmt).toMatchObject({ x: off, y2: { lines: { line: { show: false } } } });
      expect(merged(["right"])[0].fmt).toEqual({ x: off, y: off, y2: {} }); // a panel of one layer: its own sides
    });

    it("leaves a fully spatially-distinct ≥2-layer family as one panel per layer (unmerged, unaffected)", () => {
      const l1 = entry("f1", 1, { frame: { left: 0, top: 0, right: 100, bottom: 45 }, page: { width: 100, height: 100 } });
      const l2 = entry("f2", 2, { frame: { left: 0, top: 55, right: 100, bottom: 100 }, page: { width: 100, height: 100 } });
      const result = resolveSpatialPanels([l1, l2], [ds]);
      expect(result).not.toBeNull();
      expect(result!.panels).toHaveLength(2);
      expect(result!.spatial).toBe(true);
      expect(result!.layout).toBe("tiled");
      expect(result!.panels.every((p) => (p.y2Keys ?? null) === null)).toBe(true);
      expect(result!.droppedOverlays).toBe(0);
    });

    it("a layer standing partly off its page keeps the tiled grid, and the page fit cuts it at the edge (F-370, F-373)", () => {
      // SOP_meas Graph30: the right-hand layers pass the page edge by 10.6 percent. The page now decodes,
      // and a frame past it by more than 10 percent must not stack every panel in one column.
      const page110 = { width: 100, height: 100 };
      const l1 = entry("f1", 1, { frame: { left: 5, top: 0, right: 55, bottom: 45 }, page: page110 });
      const l2 = entry("f2", 2, { frame: { left: 60, top: 0, right: 110.6, bottom: 45 }, page: page110 });
      const l3 = entry("f3", 3, { frame: { left: 5, top: 55, right: 55, bottom: 100 }, page: page110 });
      const result = resolveSpatialPanels([l1, l2, l3], [ds]);
      expect(result!.spatial).toBe(true);
      expect(result!.layout).toBe("tiled");
      expect(result!.panels.map((p) => [p.row, p.col])).toEqual([[0, 0], [0, 1], [1, 0]]);
      // F-373: it keeps its true page position, past the edge; the stage and the export cut it there
      expect(result!.panels[1].pageRect!.left + result!.panels[1].pageRect!.width).toBeCloseTo(1.106, 6);
      expect(pageValidRects(result!.panels)).not.toBeNull();
    });

    it("generalizes past 2: THREE frame-coincident layers merge host+first-partner and DROP the third, counted", () => {
      const thirdOverlay = entry("f4", 4, {
        frame: bottomFrame, page, x_from: 2950, x_to: 3550, x_log: false,
        y_from: -10, y_to: 10, y_log: false,
        curves: [{ book: "Book33", x: "A", y: "B" }],
      });
      const result = resolveSpatialPanels([reflectivity, nuclearSld, magneticSld, thirdOverlay], [ds]);
      expect(result).not.toBeNull();
      expect(result!.panels).toHaveLength(2); // reflectivity + ONE merged bottom panel — f4 absent
      const [top, bottom] = result!.panels;
      expect(top.sourceFigureIds).toEqual(["f1"]);
      // Merge is host(f2) + FIRST partner(f3) only — same as the 2-group case —
      // with the dropped third (f4) folded into provenance, not rendered.
      expect(bottom.yKeys).toEqual([1, 2]);
      expect(bottom.y2Keys).toEqual([2]);
      expect(bottom.sourceFigureIds).toEqual(["f2", "f3", "f4"]); // dropped layer still traceable
      expect(result!.droppedOverlays).toBe(1);
      expect(result!.layout).toBe("tiled"); // NOT polluted to ordinal by the 3rd coincident layer
    });

    it("mixed family: 3 coincident + 1 spatially-separate layer — the separate layer tiles cleanly, no ordinal pollution", () => {
      // reflectivity sits in its OWN frame (topFrame) — spatially separate
      // from the coincident trio (nuclearSld/magneticSld/thirdOverlay, all
      // bottomFrame). Same input as the merge-detail test above; this one
      // asserts the layout/dropped-count contract on its own, since that's
      // the actual regression this task fixes (a 3rd coincident layer used
      // to pollute the WHOLE figure's layout classification into "ordinal").
      const thirdOverlay = entry("f4", 4, {
        frame: bottomFrame, page, x_from: 2950, x_to: 3550, x_log: false,
        y_from: -10, y_to: 10, y_log: false,
        curves: [{ book: "Book33", x: "A", y: "B" }],
      });
      const result = resolveSpatialPanels([reflectivity, nuclearSld, magneticSld, thirdOverlay], [ds]);
      expect(result).not.toBeNull();
      expect(result!.layout).not.toBe("ordinal"); // the dropped 3rd overlay never reaches the layout classifier
      expect(result!.spatial).toBe(true);
      expect(result!.panels).toHaveLength(2);
      expect(result!.panels[0].row).toBe(0);
      expect(result!.panels[1].row).toBe(1); // still a clean top/bottom 2-stack
      expect(result!.droppedOverlays).toBe(1);
    });

    it("collapses to a SINGLE panel when the whole family is one coincident group (host+partner+dropped, nothing else)", () => {
      const thirdOverlay = entry("f4", 4, {
        frame: bottomFrame, page, x_from: 2950, x_to: 3550, x_log: false,
        y_from: -10, y_to: 10, y_log: false,
        curves: [{ book: "Book33", x: "A", y: "B" }],
      });
      const result = resolveSpatialPanels([nuclearSld, magneticSld, thirdOverlay], [ds]);
      expect(result).not.toBeNull();
      expect(result!.panels).toHaveLength(1); // 1-panel spatial apply — renders fine (spatialGridSize -> 1x1)
      expect(result!.spatial).toBe(true);
      expect(result!.layout).toBe("tiled");
      expect(result!.panels[0].row).toBe(0);
      expect(result!.panels[0].col).toBe(0);
      expect(result!.panels[0].sourceFigureIds).toEqual(["f2", "f3", "f4"]);
      expect(result!.droppedOverlays).toBe(1);
    });

    it("does not group/drop anything when coincident frames have mismatched X ranges", () => {
      const differentX = entry("f3", 3, {
        frame: bottomFrame, page, x_from: 0, x_to: 100, y_from: -0.5, y_to: 2.5,
      });
      const result = resolveSpatialPanels([nuclearSld, differentX], [ds]);
      expect(result).not.toBeNull();
      expect(result!.panels).toHaveLength(2); // no merge — both layers stay their own panel
      expect(result!.panels.every((p) => (p.y2Keys ?? null) === null)).toBe(true);
      expect(result!.droppedOverlays).toBe(0);
    });

    it("carries unequal decoded frame proportions into the spatial panel contract", () => {
      const l1 = entry("f1", 1, {
        frame: { left: 0, top: 0, right: 30, bottom: 25 },
        page: { width: 100, height: 100 },
      });
      const l2 = entry("f2", 2, {
        frame: { left: 0, top: 35, right: 30, bottom: 100 },
        page: { width: 100, height: 100 },
      });
      const result = resolveSpatialPanels([l1, l2], [ds]);
      expect(result?.spatial).toBe(true);
      expect(result?.panels.map((p) => p.frameRect)).toEqual([
        { left: 0, top: 0, width: 1, height: 0.25 },
        { left: 0, top: 0.35, width: 1, height: 0.65 },
      ]);
      expect(result?.panels.map((p) => p.layoutAspect)).toEqual([0.3, 0.3]);
    });

    it("falls back to the ordinal stack (unchanged) when frames are missing/degenerate — no merge applies", () => {
      const l1 = entry("f1", 1, { frame: null });
      const l2 = entry("f2", 2, { frame: null });
      const l3 = entry("f3", 3, { frame: null });
      const result = resolveSpatialPanels([l1, l2, l3], [ds]);
      expect(result).not.toBeNull();
      expect(result!.spatial).toBe(false);
      expect(result!.layout).toBe("ordinal");
      expect(result!.panels).toHaveLength(3); // nothing to merge — degenerate geometry, not a real y2 pair
      expect(result!.droppedOverlays).toBe(0);
    });

    it("keeps a genuine non-double-Y frame overlap as a trusted page composition", () => {
      // layer 2/3 coincide in frame but have the SAME y-range (two real panels
      // that happen to decode identically) — not a valid y2 pair, so the
      // reduced set still hands computePanelLayout a coincident pair, which
      // rejects a tiled-grid interpretation; the full-page rectangles remain
      // trustworthy and preserve the overlap instead of flattening it.
      const conflictingPair = entry("f3", 3, { frame: bottomFrame, page, x_from: 2950, x_to: 3550, y_from: -1, y_to: 10, y_log: false });
      const result = resolveSpatialPanels([reflectivity, nuclearSld, conflictingPair], [ds]);
      expect(result).not.toBeNull();
      expect(result!.panels).toHaveLength(3); // no merge -> nothing removed from the layout input
      expect(result!.spatial).toBe(false); // not a tiled grid
      expect(result!.layout).toBe("page"); // trusted overlap remains native page geometry
      expect(result!.panels.every((panel) => panel.pageRect != null)).toBe(true);
      expect(result!.panels[1].pageRect).toEqual(result!.panels[2].pageRect);
    });

    // Ledger R-36: a layer that records curves but draws none no longer sinks
    // the page (it used to return null, collapsing the page to one panel).
    it("folds an EMPTY layer drawn in another layer's frame into that panel (an overlay, not a cell)", () => {
      const unresolved = entry("f3", 3, { frame: bottomFrame, page, x_from: 2950, x_to: 3550, y_from: -0.5, y_to: 2.5 }, null);
      const result = resolveSpatialPanels([reflectivity, nuclearSld, unresolved], [ds]);
      expect(result?.layout).toBe("tiled");
      expect(result?.panels.map((p) => [p.sourceFigureIds, p.yKeys, p.emptyNote])).toEqual([
        [["f1"], [0], undefined],
        [["f2", "f3"], [1], undefined], // the host draws; the empty overlay is provenance only
      ]);
    });

    it("keeps an EMPTY layer with its own frame as an empty cell with its note, on the decoded layout", () => {
      const gone = entry("f2", 2, {
        frame: bottomFrame, page, x_from: 2950, x_to: 3550, y_from: -1, y_to: 10,
        curves: [],
        curve_sheet_omitted: [{ book: "Book33", x: "A", y: "C", recorded: "Book33", reason: "plot_type_not_drawn" }],
      });
      const result = resolveSpatialPanels([reflectivity, gone], [ds]);
      expect(result?.layout).toBe("tiled");
      expect(result?.panels.map((p) => [p.row, p.col, p.yKeys, p.emptyNote ?? null])).toEqual([
        [0, 0, [0], null],
        [1, 0, [], "Left out of this page: Book33 column C (X A): Origin draws it as a plot type not rebuilt here (e.g. a pie in a page of several graphs)"],
      ]);
      expect(result?.panels[1].yLim).toEqual([-1, 10]); // the cell keeps its own Origin axes
    });

    it("returns null when an empty cell would land in the ORDINAL fallback (no decoded layout to keep)", () => {
      const gone = entry("f2", 2, { frame: null, curves: [], curve_sheet_omitted: [{ book: "Book33", x: "A", y: "C", recorded: "Book33", reason: "plot_type_not_drawn" }] });
      expect(resolveSpatialPanels([{ ...reflectivity, figure: { ...reflectivity.figure, frame: null } }, gone], [ds])).toBeNull();
    });
  });

  describe("spatialApplyNotices", () => {
    it("returns [] for a clean tiled apply (nothing to report)", () => {
      expect(spatialApplyNotices("tiled", 2, null)).toEqual([]);
    });

    it("reports the ordinal fallback alone (unchanged wording)", () => {
      expect(spatialApplyNotices("ordinal", 3, null)).toEqual([
        "applied 3 panels stacked in layer order — page geometry not decoded",
      ]);
    });

    it("reports dropped overlays alone", () => {
      expect(spatialApplyNotices("tiled", 2, "Graph1: layer 3 is not drawn.")).toEqual(["Graph1: layer 3 is not drawn."]);
    });

    it("reports BOTH when a family is simultaneously ordinal and has dropped overlays", () => {
      expect(spatialApplyNotices("ordinal", 1, "Graph1: layers 3 and 4 are not drawn.")).toEqual([
        "applied 1 panels stacked in layer order — page geometry not decoded",
        "Graph1: layers 3 and 4 are not drawn.",
      ]);
    });
  });
});

describe("originFigureAnnotations", () => {
  it("maps annotation_marks to plot Annotations with generated ids", () => {
    const f = figure({
      x_from: -10, x_to: 10, x_log: false, y_from: 0, y_to: 1, y_log: false,
      annotation_marks: [
        { text: "Field applied in-plane\nT = 1.3 K", x: -5.311, y: 0.4915 },
        { text: "Peak label", x: 2.5, y: 0.5 },
      ],
    });
    const anns = originFigureAnnotations([f], "fig-key");
    expect(anns).toHaveLength(2);
    expect(anns[0]).toEqual({
      id: "figann-fig-key-0-0",
      x: -5.311,
      y: 0.4915,
      text: "Field applied in-plane\nT = 1.3 K",
      corner: true,
    });
    expect(anns[1].id).toBe("figann-fig-key-0-1");
    expect(new Set(anns.map((a) => a.id)).size).toBe(2); // ids unique
  });

  it("clamps a mark that hangs above/outside the frame inside it, keeping x", () => {
    const f = figure({
      x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 100, y_log: false,
      annotation_marks: [
        { text: "above", x: 3, y: 112 }, // y above the frame top
        { text: "inside", x: 4, y: 50 },
        { text: "left-below", x: -2, y: -9 },
      ],
    });
    const [above, inside, outside] = originFigureAnnotations([f], "k");
    expect(above.x).toBe(3); // relative x untouched
    expect(above.y).toBeCloseTo(98, 9); // 2% below the top edge: the text hangs down from the corner
    expect(inside).toMatchObject({ x: 4, y: 50 }); // in-frame marks never move
    expect(outside.x).toBeCloseTo(0.2, 9);
    expect(outside.y).toBeCloseTo(8, 9); // 8% above the bottom: room for the lines below the corner
  });

  it("clampIntoAxis: log axes clamp in log10 space; unknown ranges pass through", () => {
    const inset = { lo: 0.04, hi: 0.08 };
    // log10 range [0, 4]: top inset 8% -> 10^(4 - 0.32)
    expect(clampIntoAxis(1e6, 1, 1e4, true, inset)).toBeCloseTo(10 ** 3.68, 6);
    expect(clampIntoAxis(100, 1, 1e4, true, inset)).toBe(100);
    expect(clampIntoAxis(5, undefined, 10, false, inset)).toBe(5);
    expect(clampIntoAxis(5, 3, 3, false, inset)).toBe(5);
    // reversed axis (from > to) still clamps to the frame
    expect(clampIntoAxis(120, 100, 0, false, inset)).toBeCloseTo(92, 9);
  });

  it("returns [] when the figure carries no marks (field absent or empty)", () => {
    expect(originFigureAnnotations([figure()], "k")).toEqual([]);
    expect(originFigureAnnotations([figure({ annotation_marks: [] })], "k")).toEqual([]);
    expect(originFigureAnnotations([], "k")).toEqual([]);
  });

  it("concatenates marks across figure layers (double-Y apply)", () => {
    const l1 = figure({ annotation_marks: [{ text: "on layer 1", x: 1, y: 2 }] });
    const l2 = figure({ annotation_marks: [{ text: "on layer 2", x: 3, y: 4 }] });
    const anns = originFigureAnnotations([l1, l2], "fig-0");
    expect(anns.map((a) => a.text)).toEqual(["on layer 1", "on layer 2"]);
    expect(anns.map((a) => a.id)).toEqual(["figann-fig-0-0-0", "figann-fig-0-1-0"]);
  });

  // Fix #3: the double-Y apply tags the UPPER layer's marks so they plot on
  // y2 rather than the primary axis.
  it("tags the upper layer's marks axis:1 when an axes array is given", () => {
    const l1 = figure({ annotation_marks: [{ text: "lower", x: 1, y: 2 }] });
    const l2 = figure({ annotation_marks: [{ text: "upper", x: 3, y: 4 }] });
    const anns = originFigureAnnotations([l1, l2], "fig-0", [0, 1]);
    expect(anns[0].axis).toBeUndefined(); // lower layer: primary axis, untagged
    expect(anns[1].axis).toBe(1);
  });

  it("leaves every mark untagged (primary) when no axes array is given", () => {
    const l1 = figure({ annotation_marks: [{ text: "lower", x: 1, y: 2 }] });
    const l2 = figure({ annotation_marks: [{ text: "upper", x: 3, y: 4 }] });
    const anns = originFigureAnnotations([l1, l2], "fig-0");
    expect(anns.every((a) => a.axis === undefined)).toBe(true);
  });
});

describe("originLegendPos", () => {
  const base = { x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 100, y_log: false };

  it("maps the decoded legend box corner to the nearest corner preset", () => {
    expect(originLegendPos({ ...base, legend_pos: { x: 8, y: 90 } })).toBe("ne");
    expect(originLegendPos({ ...base, legend_pos: { x: 1, y: 90 } })).toBe("nw");
    expect(originLegendPos({ ...base, legend_pos: { x: 8, y: 10 } })).toBe("se");
    expect(originLegendPos({ ...base, legend_pos: { x: 1, y: 10 } })).toBe("sw");
  });

  it("computes the fraction in log10 space on log axes", () => {
    // y 1..1e5 (log): 7.3e4 sits at ~0.97 of the DECADE span (top) even
    // though it is 0.73 linearly; x 1..100 (log): 5 is below the midpoint.
    expect(
      originLegendPos({
        x_from: 1, x_to: 100, x_log: true,
        y_from: 1, y_to: 1e5, y_log: true,
        legend_pos: { x: 5, y: 7.3e4 },
      }),
    ).toBe("nw");
  });

  it("returns null when absent or the range is degenerate", () => {
    expect(originLegendPos({ ...base, legend_pos: null })).toBeNull();
    expect(originLegendPos({ ...base })).toBeNull();
    expect(
      originLegendPos({ ...base, x_from: 5, x_to: 5, legend_pos: { x: 5, y: 50 } }),
    ).toBeNull();
  });
});

describe("originLegendFrameXY (decode #52 — faithful in-frame anchor)", () => {
  const base = { x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 100, y_log: false };

  it("recovers the box top-left frame fraction (fx from left, fy DOWN from top)", () => {
    // A high box: x=8 -> fx 0.8; y=75 -> 0.75 up from bottom -> 0.25 down from top.
    expect(originLegendFrameXY({ ...base, legend_pos: { x: 8, y: 75 } })).toEqual([0.8, 0.25]);
    // A low box: y=25 -> 0.25 up -> 0.75 down from top.
    expect(originLegendFrameXY({ ...base, legend_pos: { x: 1, y: 25 } })).toEqual([0.1, 0.75]);
  });

  it("interpolates in log10 space on a log axis (matches the decode's model)", () => {
    // y in [1, 1e6] log: y=1e3 -> half up -> 0.5 down from top; x in [18,100].
    expect(
      originLegendFrameXY({
        x_from: 18, x_to: 100, x_log: false, y_from: 1, y_to: 1e6, y_log: true,
        legend_pos: { x: 59, y: 1e3 },
      }),
    ).toEqual([0.5, 0.5]);
  });

  it("returns null OUTSIDE the frame rather than clamp-guessing (corner-snap takes over)", () => {
    expect(originLegendFrameXY({ ...base, legend_pos: { x: 12, y: 50 } })).toBeNull(); // fx 1.2
    expect(originLegendFrameXY({ ...base, legend_pos: { x: 5, y: 120 } })).toBeNull(); // above top
    expect(originLegendFrameXY({ ...base, legend_pos: { x: 5, y: -5 } })).toBeNull(); // below bottom
  });

  it("returns null when no position decoded or the range is degenerate/non-finite", () => {
    expect(originLegendFrameXY({ ...base, legend_pos: null })).toBeNull();
    expect(originLegendFrameXY({ ...base })).toBeNull();
    expect(
      originLegendFrameXY({ ...base, x_from: 5, x_to: 5, legend_pos: { x: 5, y: 50 } }),
    ).toBeNull();
  });
});

describe("originLegendState (decode #52)", () => {
  const base = { x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 100, y_log: false };

  it("carries the decoded corner, the legend title AND the frame anchor together", () => {
    expect(originLegendState({ ...base, legend_pos: { x: 8, y: 75 }, legend_title: "Nb/Au" })).toEqual({
      plotTitle: "",
      showLegend: true,
      legendPos: "ne",
      legendTitle: "Nb/Au",
      legendFrameXY: [0.8, 0.25],
      legendSize: null,
    });
  });

  it("always sets legendTitle + legendFrameXY (null when absent) so stale state is cleared on re-apply", () => {
    expect(originLegendState({ ...base, legend_pos: { x: 1, y: 25 } })).toEqual({
      plotTitle: "",
      showLegend: true,
      legendPos: "sw",
      legendTitle: null,
      legendFrameXY: [0.1, 0.75],
      legendSize: null,
    });
    // No decoded position -> legendPos omitted (never guessed), title + anchor null.
    expect(originLegendState({ ...base, legend_title: "S" })).toEqual({
      plotTitle: "",
      showLegend: true,
      legendTitle: "S",
      legendFrameXY: null,
      legendSize: null,
    });
    expect(originLegendState({ ...base })).toEqual({ plotTitle: "", showLegend: true, legendTitle: null, legendFrameXY: null, legendSize: null });
    // Out-of-frame position (x=8 in a [0,4] frame -> fx 2.0) -> corner-snap only.
    expect(originLegendState({ ...base, legend_pos: { x: 8, y: 75 }, x_to: 4 })).toEqual({
      plotTitle: "",
      showLegend: true,
      legendPos: "ne",
      legendTitle: null,
      legendFrameXY: null,
      legendSize: null,
    });
  });

  it("hides the legend only where the file says Origin draws none (F-149), else shows it again", () => {
    expect(originLegendState({ ...base, show_legend: false }).showLegend).toBe(false);
    expect(originLegendState({ ...base, show_legend: true }).showLegend).toBe(true);
    expect(originLegendState({ ...base }).showLegend).toBe(true);
  });
});


describe("figureSelectionState (decode #52 — store-ratchet extraction)", () => {
  it("spreads the channel selection when present, or {} to leave the default view", () => {
    const sel = { xKey: 0, yKeys: [1, 2], styles: { 1: { color: "#111" } }, labels: { 1: "L" }, errKeys: {}, hiddenChannels: [] };
    expect(figureSelectionState(sel)).toEqual({
      xKey: 0,
      yKeys: [1, 2],
      seriesStyles: { 1: { color: "#111" } },
      seriesLabels: { 1: "L" },
    });
    expect(figureSelectionState(null)).toEqual({
      xKey: null, yKeys: null, seriesStyles: {}, seriesLabels: {},
    });
  });
});

describe("originRegionShades (decode-plan #41)", () => {
  const shades = [
    { x1: 2950, x2: 3000, y1: -1, y2: 10, fill: "#C0C0C0" },
    { x1: 3000, x2: 3090, y1: -1, y2: 10, fill: "#FF8000" },
  ];

  it("maps decoded region_shades to store RegionShades with generated ids", () => {
    const got = originRegionShades([figure({ region_shades: shades })], "fig-key");
    expect(got).toHaveLength(2);
    expect(got[0]).toEqual({
      id: "figshade-fig-key-0-0",
      x1: 2950, x2: 3000, y1: -1, y2: 10, fill: "#C0C0C0",
    });
    expect(new Set(got.map((s2) => s2.id)).size).toBe(2);
  });

  it("skips a shade whose fill never decoded (never guessed) or with a non-finite extent", () => {
    const got = originRegionShades(
      [figure({ region_shades: [
        { x1: 0, x2: 1, y1: 0, y2: 1, fill: null },
        { x1: 0, x2: NaN, y1: 0, y2: 1, fill: "#FF0000" },
        { x1: 0, x2: 1, y1: 0, y2: 1, fill: "#0000FF" },
      ] })],
      "k",
    );
    expect(got).toHaveLength(1);
    expect(got[0].fill).toBe("#0000FF");
  });

  it("returns [] for figures without shades (clears the plot on apply)", () => {
    expect(originRegionShades([figure()], "k")).toEqual([]);
    expect(originRegionShades([figure({ region_shades: [] })], "k")).toEqual([]);
  });

  it("tags the upper layer's shades axis:1 in a double-Y apply", () => {
    const l1 = figure({ region_shades: [shades[0]] });
    const l2 = figure({ region_shades: [shades[1]] });
    const got = originRegionShades([l1, l2], "fig-0", [0, 1]);
    expect(got[0].axis).toBeUndefined();
    expect(got[1].axis).toBe(1);
  });
});

describe("curveDisplayName (Origin %(n) resolution — comment first)", () => {
  // Validated on PNR.opj Graph1 (live-COM PNG oracle): Origin's auto legend
  // shows the bound column's COMMENT ("Nuclear SLD"/"1.5 mT from 700mT"),
  // not its long name ("rho"/"rhoM") — see curveDisplayName's doc.
  const ds = book("b1", "PNR:Book4", {
    origin_book: "Book4",
    x_column_name: "A",
    origin_column_names: ["B", "C", "D"],
    column_comments: { B: "Nuclear SLD", D: "1.5 mT from 700mT" },
  });
  ds.data.labels = ["rho", "drho", "rhoM"];

  it("prefers the column comment, falls back to the long name, then the letter", () => {
    expect(curveDisplayName(ds, "B", 0)).toBe("Nuclear SLD");
    expect(curveDisplayName(ds, "C", 1)).toBe("drho"); // no comment -> long name
    expect(curveDisplayName(ds, "D", 2)).toBe("1.5 mT from 700mT");
  });

  it("falls back to the column letter when neither comment nor label exists", () => {
    const bare = book("b2", "X", { origin_column_names: ["B"] });
    bare.data.labels = [""];
    expect(curveDisplayName(bare, "B", 0)).toBe("B");
  });

  it("threads comments into figureChannelSelection's %(n) resolution", () => {
    const fig = figure({
      curves: [{ book: "Book4", x: "A", y: "D" }],
      legend_labels: ["%(1)"],
    });
    const sel = figureChannelSelection(fig, ds);
    expect(sel?.labels).toEqual({ 2: "1.5 mT from 700mT" });
  });
});

describe("Origin column / bar / histogram graphs (re-audit #2: a bar graph restores as bars)", () => {
  const book: Dataset = {
    id: "b1",
    name: "bar:Book1",
    data: {
      time: [1, 2, 3],
      values: [[5], [6], [7]],
      labels: ["Height"],
      units: [""],
      metadata: { origin_book: "Book1", x_column_name: "A", origin_column_names: ["B"] },
    },
  };
  const curve = (plotType?: OriginCurve["plotType"]): OriginCurve =>
    ({ book: "Book1", x: "A", y: "B", symbol: "square", symbolSize: 8, lineWidth: 1, color: "#ff0000", ...(plotType ? { plotType } : {}) });

  it("a column curve draws as bars and a bar curve as horizontal bars, without the latent symbol", () => {
    expect(originCurveSeriesStyle(curve("column"))).toEqual({ color: "#ff0000", bars: true });
    expect(originCurveSeriesStyle(curve("bar"))).toEqual({ color: "#ff0000", bars: "horizontal" });
    expect(originCurveSeriesStyle(curve())).toMatchObject({ marker: true, markerShape: "square" });
    const sel = figureChannelSelection(figure({ curves: [curve("column")] }), book);
    expect(sel?.styles[0]).toEqual({ color: "#ff0000", bars: true });
    expect(figureStatState(figure({ curves: [curve("column")] }), book)).toEqual({});
  });

  it("an area curve fills down to zero and a step curve steps, both lines without the latent symbol", () => {
    expect(originCurveSeriesStyle(curve("area"))).toEqual({ color: "#ff0000", width: 1, fill: "under", originPt: { width: 1 } });
    expect(originCurveSeriesStyle(curve("step"))).toEqual({ color: "#ff0000", width: 1, step: "post", originPt: { width: 1 } });
    expect(originCurveSeriesStyle({ plotType: "step" })).toEqual({ width: 1.5, step: "post" });
    expect(originCurveSeriesStyle(curve("step_pre"))).toEqual({ color: "#ff0000", width: 1, step: "pre", originPt: { width: 1 } });
    expect(originCurveSeriesStyle(curve("step_mid"))).toEqual({ color: "#ff0000", width: 1, step: "mid", originPt: { width: 1 } });
    // a centred step on a line+symbol plot keeps its symbols (ledger F-220); a plain one has none
    expect(originCurveSeriesStyle({ ...curve("step_mid"), style: "line_symbol", symbol: "circle", symbolSize: 7 })).toEqual({ color: "#ff0000", width: 1, step: "mid", marker: true, markerShape: "circle", markerSize: 8.4, originPt: { width: 1, markerSize: 8.4, symbolSize: 7 } });
  });

  it("stacked area / stacked bar curves are the gallery's stacked series styles", () => {
    expect(originCurveSeriesStyle(curve("stacked_area"))).toEqual({ color: "#ff0000", width: 1, fill: "under", stack: true });
    expect(originCurveSeriesStyle(curve("stacked_bar"))).toEqual({ color: "#ff0000", bars: "horizontal", stack: true, stackSigned: true });
    // F-1100: a bar of a STACKED sideways layer over text categories (the tornado) is the same signed stack
    expect(originCurveSeriesStyle({ ...curve("bar"), barStack: true })).toMatchObject({ bars: "horizontal", stack: true, stackSigned: true });
    const two: Dataset = {
      ...book,
      data: { ...book.data, values: [[5, 1], [6, 2], [7, 3]], labels: ["Height", "Width"], metadata: { ...book.data.metadata, origin_column_names: ["B", "C"] } },
    };
    const fig = figure({ curves: [curve("stacked_area"), { ...curve("stacked_area"), y: "C" }] });
    const sel = figureChannelSelection(fig, two);
    expect(sel?.yKeys).toEqual([0, 1]);
    expect(sel?.styles[0]).toMatchObject({ fill: "under", stack: true });
    expect(sel?.styles[1]).toMatchObject({ fill: "under", stack: true });
    expect(figureStatState(fig, two)).toEqual({});
  });

  it("a histogram of several columns opens the Stat Stage histogram with the others as + columns", () => {
    const two: Dataset = {
      ...book,
      data: { ...book.data, values: [[5, 1], [6, 2], [7, 3]], labels: ["Height", "Width"], metadata: { ...book.data.metadata, origin_column_names: ["B", "C"] } },
    };
    const hist = (y: string, bk = "Book1"): OriginCurve => ({ book: bk, x: "", y, plotType: "histogram" });
    const got = figureStatState(figure({ curves: [hist("B"), hist("C")] }), two);
    expect(got.statPicks?.cols?.value).toEqual([0, "Height"]);
    expect(got.statPicks?.histCols).toEqual([1]);
    expect(figureStatState(figure({ curves: [hist("B"), hist("Z")] }), two)).toEqual({}); // an unknown column
    expect(figureStatState(figure({ curves: [hist("B"), hist("C", "Other")] }), two)).toEqual({});
    expect(figureStatState(figure({ curves: [hist("B")] }), two).statPicks).not.toHaveProperty("histCols");
    expect(got.statPicks).not.toHaveProperty("histStack"); // overlaid unless the layer says stacked
    // a layer whose record says Stack/Offset 1 (F-824) opens the stage stacked; one column has nothing to stack
    const stacked = figureStatState(figure({ curves: [hist("B"), hist("C")], hist_stacked: true }), two);
    expect(stacked.statPicks).toMatchObject({ histCols: [1], histStack: true });
    expect(figureStatState(figure({ curves: [hist("B")], hist_stacked: true }), two).statPicks).not.toHaveProperty("histStack");
    // a grouped layer whose page record says clustered (F-1130) opens the stage side by side; never beside the stack flag
    const side = figureStatState(figure({ curves: [hist("B"), hist("C")], hist_side: true }), two);
    expect(side.statPicks).toMatchObject({ histCols: [1], histSide: true });
    expect(side.statPicks).not.toHaveProperty("histStack");
    expect(figureStatState(figure({ curves: [hist("B"), hist("C")], hist_side: true, hist_stacked: true }), two).statPicks).not.toHaveProperty("histSide");
    expect(figureStatState(figure({ curves: [hist("B")], hist_side: true }), two).statPicks).not.toHaveProperty("histSide");
  });

  it("a histogram of the X column opens the Stat Stage's histogram of that column", () => {
    const hist = figure({ curves: [{ book: "Book1", x: "A", y: "A", plotType: "histogram" }] });
    expect(figureStatState(hist, book)).toEqual({
      statMode: true,
      statPicks: {
        mode: "histogram",
        cols: { group: null, group2: null, value: [-1, ""], facet: null, color: null },
      },
    });
    const ofB = figure({ curves: [{ book: "Book1", x: "A", y: "B", plotType: "histogram" }] });
    expect(figureStatState(ofB, book).statPicks?.cols?.value).toEqual([0, "Height"]);
  });

  it("an all-box / violin / strip figure opens that Stat Stage mode with no group column", () => {
    for (const mode of ["box", "violin", "strip"] as const) {
      const fig = figure({
        curves: [
          { book: "Book1", x: "", y: "B", plotType: mode },
          { book: "Book1", x: "", y: "A", plotType: mode },
        ],
      });
      expect(figureStatState(fig, book)).toEqual({
        statMode: true,
        statShowGroupN: false,
        statPicks: {
          mode,
          cols: { group: null, group2: null, value: [0, "Height"], facet: null, color: null },
          // the second curve is the book's X column "A": Origin draws it as a box, in its place (F-425)
          dist2Extra: { xBox: { ds: book.id, x: "A", at: 1, left: "B", right: null } },
        },
      });
    }
    const mixed = figure({
      curves: [
        { book: "Book1", x: "", y: "B", plotType: "box" },
        { book: "Book1", x: "", y: "B", plotType: "violin" },
      ],
    });
    expect(figureStatState(mixed, book)).toEqual({});
  });

  it("a grouped / stacked / 100 % stacked column layer opens the Stat Stage bar chart grouped by its X", () => {
    const two: Dataset = {
      ...book,
      data: { ...book.data, values: [[5, 1], [6, 2], [7, 3]], labels: ["Height", "Width"], metadata: { ...book.data.metadata, origin_column_names: ["B", "C"] } },
    };
    const cols = (x: string) => [curve("column"), { ...curve("column"), y: "C" }].map((c) => ({ ...c, x }));
    const picks = (barStack: boolean, group: [number, string], barPercent = false, valueRange?: [number, number]) => ({
      statMode: true,
      statShowGroupN: false,
      statPicks: { mode: "bar", pageTitles: true, barStack, barPercent, valueRange, cols: { group, group2: null, value: [0, "Height"], facet: null, color: null } },
    });
    expect(figureStatState(figure({ bar_layout: "grouped", curves: cols("A") }), two)).toEqual(picks(false, [-1, ""]));
    expect(figureStatState(figure({ bar_layout: "stacked", curves: cols("A") }), two)).toEqual(picks(true, [-1, ""]));
    // Origin's 100 % stack, and the layer's linear Y range as the value axis
    const pct = figure({ bar_layout: "percent", curves: cols("A"), y_log: false, y_from: 0, y_to: 100 });
    expect(figureStatState(pct, two)).toEqual(picks(true, [-1, ""], true, [0, 100]));
    const zoom = figure({ bar_layout: "grouped", curves: cols("A"), y_log: false, y_from: 65, y_to: 75 });
    expect(figureStatState(zoom, two)).toEqual(picks(false, [-1, ""], false, [65, 75]));
    // a log or reversed Y is not a bar value axis: autoscale
    expect(figureStatState({ ...zoom, y_from: 75, y_to: 65 }, two)).toEqual(picks(false, [-1, ""]));
    // another column as X: not the stage (it offers no numeric column as a group)
    expect(figureStatState(figure({ bar_layout: "grouped", curves: cols("C") }), two)).toEqual({});
    // a text X that never became numeric (no x_column_name) is the row index
    const textX: Dataset = { ...two, data: { ...two.data, metadata: { ...two.data.metadata, x_column_name: "" } } };
    expect(figureStatState(figure({ bar_layout: "grouped", curves: cols("A") }), textX)).toEqual(picks(false, [-1, ""]));
    // fail closed: an unknown X, curves on two X columns, or no layout at all
    expect(figureStatState(figure({ bar_layout: "grouped", curves: cols("Q") }), two)).toEqual({});
    const split = [curve("column"), { ...curve("column"), y: "C", x: "C" }];
    expect(figureStatState(figure({ bar_layout: "grouped", curves: split }), two)).toEqual({});
    expect(figureStatState(figure({ curves: cols("A") }), two)).toEqual({});
  });

  it("line figures, mixed figures and unbound columns stay as they are", () => {
    expect(figureStatState(figure({ curves: [curve()] }), book)).toEqual({});
    const mixed = figure({ curves: [{ book: "Book1", x: "A", y: "A", plotType: "histogram" }, curve()] });
    expect(figureStatState(mixed, book)).toEqual({});
    const missing = figure({ curves: [{ book: "Book1", x: "A", y: "Z", plotType: "histogram" }] });
    expect(figureStatState(missing, book)).toEqual({});
    expect(figureStatState(figure({ curves: [curve("column")] }), undefined)).toEqual({});
  });
});
