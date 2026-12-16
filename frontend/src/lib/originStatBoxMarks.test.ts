import { describe, expect, it } from "vitest";
import { boxStatsClient } from "./statstage";
import { figureStatState } from "./originFigureSelection";
import { boxLookSeed, boxMarksSeed, boxRuleSeed, violinInnerSeed } from "./originStatMarks";
import { boxLooksWire, lookOf } from "./boxLook";
import type { Dataset, OriginFigure } from "./types";

// A box layer's own outliers and mean marker, and a violin layer's inner box and mean, as the Stat Stage's existing options (F-604).
const book: Dataset = {
  id: "b1",
  name: "Book1",
  data: {
    time: [0, 1, 2],
    values: [[1, 4], [2, 5], [3, 6]],
    labels: ["Height", "Width"],
    units: ["", ""],
    metadata: { origin_book: "Book1", origin_column_names: ["B", "C"], x_column_name: "A" },
  },
};
type Box = NonNullable<OriginFigure["stat_box"]>;
const box = (over: Partial<Box> = {}): Box => ({ whisker: 6, box_range: 2, whisker_coeff: 1.5, outliers: true, box_type: 0, box_style: 1, mean: false, ...over });
const page = (kind: "box" | "violin", stat_box?: Box): OriginFigure => ({
  name: "Graph1", x_from: 0.5, x_to: 2.5, x_log: false, y_from: 0, y_to: 10, y_log: false, n_curves: 2, annotations: [],
  curves: [{ book: "Book1", x: "A", y: "B", plotType: kind }, { book: "Book1", x: "A", y: "C", plotType: kind }],
  ...(stat_box ? { stat_box } : {}),
});

describe("boxMarksSeed", () => {
  it("hides the outliers Origin hides and shows the ones it shows", () => {
    expect(boxMarksSeed(box({ outliers: false }))).toEqual({ box: { points: "none" } });
    expect(boxMarksSeed(box({ outliers: true }))).toEqual({ box: { points: "outliers" } });
  });
  it("hidden outliers stay hidden whatever the whisker rule: the rule is now the author's", () => {
    for (const w of [{ whisker: 7 }, { whisker: 4 }, { whisker: 5 }, { whisker: 1 }, { whisker: 6, whisker_coeff: 3 }]) {
      expect(boxMarksSeed(box({ outliers: false, ...w }))?.box?.points).toBe("none");
    }
  });
  it("the mean marker is the mean summary with no bars", () => {
    expect(boxMarksSeed(box({ mean: true }))).toEqual({ box: { points: "outliers", summary: "mean", errorBars: "none" } });
  });
  it("seeds nothing without a read; an unread quantile rule and the default whiskers seed no rule", () => {
    expect(boxMarksSeed(undefined)).toBeUndefined();
    expect(Object.keys(boxMarksSeed(box())?.box ?? {})).toEqual(["points"]);
    expect(Object.keys(boxMarksSeed(box({ box_type: 2 }))?.box ?? {})).toEqual(["points"]);
  });
});

describe("boxRuleSeed", () => {
  it("reads Origin's whisker setting as the stage's whisker rule", () => {
    expect(boxRuleSeed(box({ whisker: 7 }))).toEqual({ whisker: "range" });
    expect(boxRuleSeed(box({ whisker: 0 }))).toEqual({ whisker: "none" });
    expect(boxRuleSeed(box({ whisker: 6, whisker_coeff: 3 }))).toEqual({ k: 3 });
    expect(boxRuleSeed(box({ whisker: 4, whisker_coeff: 1 }))).toEqual({ whisker: "sd" });
    expect(boxRuleSeed(box({ whisker: 5, whisker_coeff: 1.5 }))).toEqual({ whisker: "se", k: 1.5 });
    expect(boxRuleSeed(box({ whisker: 1 }))).toEqual({ whisker: "pct", lo: 10, hi: 90 });
    expect(boxRuleSeed(box({ whisker: 2 }))).toEqual({ whisker: "pct" });
    expect(boxRuleSeed(box({ whisker: 3 }))).toEqual({ whisker: "pct", lo: 1, hi: 99 });
  });
  it("an SD or SE page drawn at its coefficient: 1 stays 1 x SD, 1.5 stays 1.5 x SD", () => {
    const A = [1, 2, 3, 4, 5, 6, 7, 20]; // mean 6, SD 6
    const SD = Math.sqrt(A.reduce((t, x) => t + (x - 6) ** 2, 0) / (A.length - 1));
    for (const [whisker, sd] of [[4, SD], [5, SD / Math.sqrt(A.length)]] as const) {
      for (const k of [1, 1.5]) {
        const b = boxStatsClient(A, 1.5, "", boxRuleSeed(box({ whisker, whisker_coeff: k })));
        expect(b.whislo).toBeCloseTo(6 - k * sd, 9);
        expect(b.whishi).toBeCloseTo(6 + k * sd, 9);
      }
    }
  });
  it("Origin's own quantile rule is the averaged-rank one; an unread one stays linear", () => {
    expect(boxRuleSeed(box({ quantile: "default" }))).toEqual({ quantile: "avg" });
    expect(boxRuleSeed(box({ quantile: "default", whisker: 7 }))).toEqual({ quantile: "avg", whisker: "range" });
    expect(boxRuleSeed(box())).toBeUndefined();
  });
  it("rides on the page's box marks and nowhere else", () => {
    const got = figureStatState(page("box", box({ whisker: 7, quantile: "default" })), book);
    expect(got.statMarks).toEqual({ box: { points: "outliers", boxRule: { quantile: "avg", whisker: "range" } } });
    // a violin takes none of the box's marks (no `box` bucket): only its own inner look
    expect(figureStatState(page("violin", box({ whisker: 7 })), book).statMarks).toEqual({ violin: { seriesLooks: { "*": { inner: "both" } } } });
  });
});

describe("violinInnerSeed", () => {
  it("a drawn inner box is the median and quartile lines, none is none, the mean marker is violinMean", () => {
    expect(violinInnerSeed(box({ box_style: 1, mean: true }))).toEqual({ violinMarks: "both", violinMean: true });
    expect(violinInnerSeed(box({ box_style: 0 }))).toEqual({ violinMarks: "none", violinMean: false });
    expect(violinInnerSeed(undefined)).toEqual({});
  });
});

describe("a box or violin layer's Stat Stage state", () => {
  it("carries the page's marks for the box mode through the page apply", () => {
    const got = figureStatState(page("box", box({ outliers: false, mean: true })), book);
    expect(got.statMode).toBe(true);
    expect(got.statMarks).toEqual({ box: { points: "none", summary: "mean", errorBars: "none" } });
  });
  it("a layer without a read leaves the stage's marks alone", () => {
    expect(figureStatState(page("box"), book)).not.toHaveProperty("statMarks");
  });
  it("a violin takes its inner box and mean as picks (the half violin's) and as its own look (the plain violin's), never as box marks", () => {
    const got = figureStatState(page("violin", box({ mean: true })), book);
    expect(got.statPicks).toMatchObject({ mode: "violin", violinMarks: "both", violinMean: true });
    expect(got.statMarks).toEqual({ violin: { seriesLooks: { "*": { inner: "both", mean: { on: true } } } } });
    expect(figureStatState(page("violin", box({ box_style: 0 })), book).statMarks).toEqual({ violin: { seriesLooks: { "*": { inner: "none" } } } });
  });
});

// The page look the importer proves (`box_look`, F-865) is the look of "all groups"; no look leaves the page's marks as they were.
const all = (m: { box?: { seriesLooks?: unknown } } | undefined): Record<string, unknown> | undefined => (m?.box?.seriesLooks as Record<string, Record<string, unknown>> | undefined)?.["*"];

describe("boxLookSeed", () => {
  const look = { fill: "#669999", alpha: 1, edge: "#000000", whisker: "#000000", median: "#112233", outliers: "#000000", mean: { shape: "fivestar", edge: "#ff0000", fill: "#ff0000" } };
  it("seeds one look for every box and moves the mean into it", () => {
    const base = boxMarksSeed(box({ mean: true }));
    expect(base?.box?.summary).toBe("mean");
    const got = boxLookSeed(look, base)?.box;
    expect(got?.summary).toBe("none");
    expect(got?.errorBars).toBe("none");
    expect(got?.points).toBe("outliers");
    expect(all(boxLookSeed(look, base))).toMatchObject({ fillColor: "#669999", fillAlpha: 1, edgeColor: "#000000", medianColor: "#112233", mean: { on: true, shape: "fivestar", edge: "#ff0000" }, outliers: { on: true, edge: "#000000" } });
  });
  it("seeds the further percentile symbols the layer shows (F-884)", () => {
    const got = all(boxLookSeed({ ...look, percentiles: [{ p: "max", shape: "hbar", edge: "#ff0000", fill: "#ff0000" }] }, undefined));
    expect(got?.percentiles).toEqual([{ p: "max", on: true, shape: "hbar", edge: "#ff0000", fill: "#ff0000" }]);
    expect(all(boxLookSeed(look, undefined))?.percentiles).toBeUndefined();
  });
  it("leaves the marks alone without a look, and draws no mean mark where the layer shows none", () => {
    const base = boxMarksSeed(box());
    expect(boxLookSeed(undefined, base)).toBe(base);
    const { mean: _m, ...noMean } = look;
    expect(all(boxLookSeed(noMean, base))?.mean).toBeUndefined();
  });
  it("reaches the stage through the figure", () => {
    const fig = { ...page("box", box({ mean: true })), box_look: look };
    expect(all(figureStatState(fig, book).statMarks)?.fillColor).toBe("#669999");
    expect(figureStatState(page("box", box({ mean: true })), book).statMarks?.box?.seriesLooks).toBeUndefined();
  });
});

// Boxes of different colours (F-955): each box's own colours ride under its column's name; the stage and the export read them by that name.
describe("boxLookSeed with boxes of different colours", () => {
  const look = { fill: "#ff0000", alpha: 1, edge: "#404040", whisker: "#404040", median: "#404040", outliers: "#404040" };
  const boxes = [{}, { fill: "#00ff00", edge: "#000000", whisker: "#000000", median: "#000000", outliers: "#000000" }];
  const each = (m: ReturnType<typeof boxLookSeed>) => m?.box?.seriesLooks as Record<string, Record<string, unknown>>;
  it("keys each box's own colours by its column's name and leaves the first box to the look of all groups", () => {
    const got = each(boxLookSeed({ ...look, boxes }, boxMarksSeed(box()), ["Height", "Width"]));
    expect(got["*"]).toMatchObject({ fillColor: "#ff0000", edgeColor: "#404040" });
    expect(got.Height).toBeUndefined();
    expect(got.Width).toMatchObject({ fillColor: "#00ff00", edgeColor: "#000000", whiskerColor: "#000000", medianColor: "#000000", outliers: { on: true, edge: "#000000" } });
  });
  it("what the stage and the export draw is each box's own fill and border", () => {
    const looks = each(boxLookSeed({ ...look, boxes }, undefined, ["Height", "Width"]));
    const wire = boxLooksWire(looks as never, ["Height", "Width"], ["#111111", "#222222"], true);
    expect(wire?.map((w) => [w?.fill, w?.edge, w?.whisker])).toEqual([["#ff0000", "#404040", "#404040"], ["#00ff00", "#000000", "#000000"]]);
    expect(lookOf(looks as never, "Width")?.fillColor).toBe("#00ff00");
  });
  it("refuses the whole look where the boxes cannot be told apart (a name missing, shared or not a column): the palette stands", () => {
    const base = boxMarksSeed(box());
    for (const names of [undefined, ["Height"], ["Height", null], ["Height", ""], ["Height", "Height"]]) {
      expect(boxLookSeed({ ...look, boxes }, base, names)).toBe(base);
    }
  });
  it("a name made of stars is stored with one more star, so it never reads as all groups", () => {
    const got = each(boxLookSeed({ ...look, boxes }, undefined, ["Height", "*"]));
    expect(got["**"]).toMatchObject({ fillColor: "#00ff00" });
    expect(got["*"]).toMatchObject({ fillColor: "#ff0000" });
  });
  it("a mean the importer could not read stays the stage's own (summary mean); one it read moves into the look", () => {
    const base = boxMarksSeed(box({ mean: true }));
    expect(boxLookSeed({ ...look, boxes }, base, ["Height", "Width"])?.box).toMatchObject({ summary: "mean", errorBars: "none" });
    expect(boxLookSeed({ ...look, boxes, mean: { shape: "cross", edge: "#000000", fill: "#000000" } }, base, ["Height", "Width"])?.box?.summary).toBe("none");
  });
  it("reaches the stage through the figure, keyed by the dataset's own column labels", () => {
    const fig = { ...page("box", box()), box_look: { ...look, boxes } };
    const looks = each(figureStatState(fig, book).statMarks);
    expect(Object.keys(looks).sort()).toEqual(["*", "Width"]);
    // a page whose curve is the sheet's X column (a box of its own) is keyed by the X column's own name (F-1307)
    const withX = { ...fig, curves: [{ ...fig.curves![0], y: "A" }, fig.curves![1]] };
    expect(Object.keys(each(figureStatState(withX, book).statMarks)).sort()).toEqual(["*", "Width"]);
  });
});
