// An imported Origin heat-map page in the map window (lib/mapPageView.ts): which page a matrix book belongs to, what it
// decided about the picture, and the two rules the export shares (tick positions and colour interpolation) through the
// wire fixture tests/fixtures/wire/map_page_view.json, which calc/figure_map_page.py reads as well.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { sampleColormap, type RGB } from "./colormap";
import { mapPageView, pageTicks } from "./mapPageView";
import type { OriginFigureEntry } from "./originFigures";
import type { OriginFigure } from "./types";

const FIXTURE = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "map_page_view.json"), "utf8"),
) as {
  ticks: { name: string; lo: number; hi: number; step: number | null; ticks: number[] | null }[];
  palette: { colors: string[]; samples: { t: number; rgb: number[] }[]; tolerance: number };
};

describe("page ticks (shared wire fixture)", () => {
  it.each(FIXTURE.ticks.map((c) => [c.name, c] as const))("%s", (_n, c) => {
    const got = pageTicks(c.lo, c.hi, c.step);
    if (c.ticks === null) expect(got).toBeNull();
    else expect(got).toEqual(c.ticks);
  });
});

describe("the colour scale interpolates as the export's does (shared wire fixture)", () => {
  it("samples within the fixture tolerance", () => {
    const stops = FIXTURE.palette.colors.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB);
    for (const s of FIXTURE.palette.samples) {
      const got = sampleColormap(stops, s.t);
      got.forEach((v, i) => expect(Math.abs(v - s.rgb[i])).toBeLessThanOrEqual(FIXTURE.palette.tolerance));
    }
  });
});

const fig = (over: Partial<OriginFigure> & { layer: number }): OriginFigure =>
  ({
    name: "Figure", x_from: 0.5, x_to: 10.5, x_log: false, y_from: 10.5, y_to: 0.5, y_log: false, n_curves: 0, annotations: [],
    curves: [], x_step: 1, y_step: -1, x_title: "Predicted class", y_title: "True class",
    annotation_marks: [{ text: "0.97", x: 0.6, y: 0.76 }], map: { book: "Matrix01", kind: "heatmap" },
    map_scale: { range: [0, 1], colors: ["#f7fbff", "#08306b"] }, ...over,
  }) as OriginFigure;
const entry = (id: string, datasetId: string, figure: OriginFigure): OriginFigureEntry => ({ id, stem: "P", datasetId, siblingIds: ["d1", "d2"], figure });
const PAGE = [
  entry("L1", "d1", fig({ layer: 1, map_colorbar_title: "Proportion" })),
  entry("L2", "d2", fig({ layer: 2, map: { book: "Matrix02", kind: "heatmap" }, map_colorbar_of: 1, annotation_marks: [] })),
];

describe("mapPageView", () => {
  it("reads the page's frame, steps, titles, notes and colour scale", () => {
    const v = mapPageView(PAGE, "d1");
    expect(v?.frame).toEqual([0.5, 10.5, 10.5, 0.5]);
    expect(v?.steps).toEqual([1, 1]);
    expect([v?.xLabel, v?.yLabel, v?.zLabel]).toEqual(["Predicted class", "True class", "Proportion"]);
    expect(v?.notes).toEqual([{ text: "0.97", x: 0.6, y: 0.76 }]);
    expect(v?.palette?.range).toEqual([0, 1]);
    expect(v?.palette?.stops).toEqual([[247, 251, 255], [8, 48, 107]]);
    expect(v?.native).toBe(true);
  });
  it("gives the colour-bar layer's own matrix no page of its own", () => {
    expect(mapPageView(PAGE, "d2")).toBeNull();
  });
  it("fails closed for a matrix two pages plot, and for a dataset no page maps", () => {
    expect(mapPageView([...PAGE, entry("L9", "d1", fig({ layer: 1, name: "Other" }))], "d1")).toBeNull();
    expect(mapPageView(PAGE, "nope")).toBeNull();
    expect(mapPageView(PAGE, null)).toBeNull();
  });
  it("shows the page the window names when two pages plot the matrix, and the single page when it names none", () => {
    const two = [...PAGE, entry("L9", "d1", fig({ layer: 1, name: "Other", x_title: "Second", map_scale: { range: [2, 3], colors: ["#000000", "#ffffff"] } }))];
    expect(mapPageView(two, "d1", "L1")?.xLabel).toBe("Predicted class");
    expect(mapPageView(two, "d1", "L9")?.xLabel).toBe("Second");
    expect(mapPageView(two, "d1", "L9")?.palette?.range).toEqual([2, 3]);
    expect(mapPageView(two, "d1")).toBeNull(); // no key, two pages: the default map (today's rule)
    expect(mapPageView(two, "d1", "gone")).toBeNull(); // a stale key falls back to the same rule
    expect(mapPageView(PAGE, "d1", "gone")?.xLabel).toBe("Predicted class"); // ... which still finds a single page
    expect(mapPageView(two, "d2", "L9")).toBeNull(); // a page that does not map this dataset is never borrowed
  });
  it("keeps a contour on the data's own axes and the default colours, but still reads its titles and notes", () => {
    const v = mapPageView([entry("L1", "d1", fig({ layer: 1, map: { book: "Matrix01", kind: "contour" } }))], "d1");
    expect(v).toMatchObject({ frame: null, steps: [null, null], palette: null, native: false, xLabel: "Predicted class" });
  });
  it("keeps the default colours when the scale was not decoded, and drops a hidden title and a log axis's frame", () => {
    const f = fig({ layer: 1, x_title_hidden: true, x_log: true });
    delete f.map_scale;
    const v = mapPageView([entry("L1", "d1", f)], "d1");
    expect(v).toMatchObject({ palette: null, xLabel: "", frame: null });
  });
});
