// A single-panel Origin page exports at Origin's sizes (F-530): the numbers an apply found live on the series styles
// (`originPt.page`, the pattern `originPt` already uses), the figure export sends them, and a reopened project sends the same.

import { describe, expect, it } from "vitest";

import type { FigureSpec } from "./api/figures";
import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { originPageInfo, withOriginPage } from "./originPageInfo";
import { originPageFromFields, originPageOf, originSeedPage, withOriginFigure } from "./originPageScale";
import { defaultPlotView, type PlotWindow } from "./plotview";
import type { Dataset, SeriesStyle } from "./types";
import { parseWorkspace } from "./workspace";
import { serializeWorkspace } from "./workspaceSerialize";

const FIG = {
  page: { width: 6432, height: 4923, resx: 600, resy: 600 },
  frame: { left: 1152, top: 570, right: 5536, bottom: 4106 },
  text_pt: { x_title: 22, y_title: 22, legend: 20 },
};
const dataset: Dataset = {
  id: "d1",
  name: "book",
  data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["y"], units: [""], metadata: {} },
};
const imported = (): Record<number, SeriesStyle> => ({
  0: withOriginPage({ color: "#008000", width: 1.5, marker: true, markerSize: 9, originPt: { width: 1.5, markerSize: 9 } }, FIG),
});
const specOf = (seriesStyles: Record<number, SeriesStyle>, pageSetup: ReturnType<typeof defaultPlotView>["pageSetup"] = null, pinned?: Record<string, unknown>[]): FigureSpec => {
  const document = createFigureDocument({
    id: "f", name: "f", datasetId: "d1",
    view: { ...defaultPlotView(), xKey: null, yKeys: [0], seriesStyles, pageSetup },
    ...(pinned ? { publication: { overrides: null, seriesStyles: pinned as never } } : {}),
  });
  return buildFigureSpecFromDocument(document, dataset, "f", { fmt: "svg", style: "default", dpi: 100 });
};

describe("single-panel Origin page figure export", () => {
  it("reads the page's true size, frame and text sizes from the import", () => {
    const info = originPageInfo(FIG)!;
    expect(info.w).toBeCloseTo(10.72, 6);
    expect(info.h).toBeCloseTo(8.205, 6);
    expect(info.frame![0]).toBeCloseTo(0.1791, 3);
    expect(info.text).toEqual(FIG.text_pt);
    expect(originPageInfo({ page: { width: 100, height: 100 }, text_pt: undefined, frame: undefined })).toBeNull(); // no resolution: no size
  });

  it("sends Origin's page, the sizes that are still Origin's, and the true size as the default", () => {
    const spec = specOf(imported());
    expect(spec.origin_page).toEqual({ ref_width_in: 10.72, ref_frac: 1, text: FIG.text_pt, frame: expect.any(Array) });
    expect(spec.series_styles?.[0]).toMatchObject({ origin_sized: ["width", "marker_size"] });
    expect(spec.width_in).toBeCloseTo(10.72, 6);
    expect(spec.height_in).toBeCloseTo(8.205, 6);
  });

  it("a graph that is not Origin's is byte for byte as before", () => {
    const plain = { 0: { color: "#008000", width: 1.5, marker: true, markerSize: 9 } };
    const spec = specOf(plain);
    expect(spec.origin_page).toBeUndefined();
    expect(JSON.stringify(spec.series_styles)).not.toContain("origin_sized");
    expect(spec.width_in).toBeUndefined();
    expect(withOriginFigure(spec, plain, [0])).toBe(spec);
  });

  it("a width the user set on the graph or in a pinned entry is drawn as typed", () => {
    const edited = imported();
    edited[0] = { ...edited[0], width: 3 };
    expect(specOf(edited).series_styles?.[0]).toMatchObject({ origin_sized: ["marker_size"] });
    const pinned = specOf(imported(), null, [{ color: "#008000", width: 4, marker: true, marker_size: 9, colorDerived: false }]);
    expect(pinned.series_styles?.[0]).toMatchObject({ width: 4, origin_sized: ["marker_size"] });
  });

  it("the user's own page setup wins over Origin's size", () => {
    const own = { width: 6, height: 4, unit: "in" as const, margins: { left: 0, right: 0, top: 0, bottom: 0 }, aspectDerived: false };
    const spec = specOf(imported(), own);
    expect(spec.width_in).toBe(6);
    expect(spec.origin_page?.ref_width_in).toBeCloseTo(10.72, 6); // still scaled: 6 / 10.72
  });

  it("is the same after saving and reopening the project", () => {
    const win: PlotWindow = {
      id: "w1", kind: "plot", title: "g", datasetId: "d1", geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 1, winState: "normal",
      view: { ...defaultPlotView(), xKey: null, yKeys: [0], seriesStyles: imported() }, bg: "theme", linkGroup: null, pinned: false,
    };
    const loaded = parseWorkspace(serializeWorkspace({ datasets: [dataset], plotWindows: [win], focusedWindowId: "w1" }));
    const back = loaded.plotWindows[0].view.seriesStyles;
    expect(specOf(back)).toEqual(specOf(imported()));
    expect(specOf(back).origin_page).toBeDefined();
  });

  it("a double-Y page's text sizes are every layer's (the first to state one wins)", () => {
    const left = withOriginPage({ width: 1, originPt: { width: 1 } }, { ...FIG, text_pt: { x_title: 22, y_title: 22 } });
    const right = withOriginPage({ width: 1, originPt: { width: 1 } }, { ...FIG, text_pt: { y2_title: 20, y_title: 99 } });
    expect(originPageOf({ 0: left, 1: right })?.text).toEqual({ x_title: 22, y_title: 22, y2_title: 20 });
  });

  it("an imported note goes at Origin's size; a note the user sized is drawn as typed", () => {
    const document = createFigureDocument({
      id: "f", name: "f", datasetId: "d1",
      view: {
        ...defaultPlotView(), xKey: null, yKeys: [0], seriesStyles: imported(),
        annotations: [
          { id: "a", x: 1, y: 2, text: "Delay", look: { pt: 14 } },
          { id: "b", x: 2, y: 2, text: "mine", look: { pt: 14 }, size: 20 },
          { id: "c", x: 3, y: 2, text: "plain" },
        ],
      },
    });
    const spec = buildFigureSpecFromDocument(document, dataset, "f", { fmt: "svg", style: "default", dpi: 100 });
    const [a, b, c] = (spec.overrides?.annotations ?? []) as { size?: number; origin_pt?: boolean }[];
    expect(a).toMatchObject({ size: 14, origin_pt: true });
    expect(b.origin_pt).toBeUndefined();
    expect(b.size).toBe(15); // 20 canvas px = 15 pt, as typed
    expect(c.origin_pt).toBeUndefined();
  });

  it("the size dialog: Origin's size untouched is no page of the window; a typed width keeps Origin's shape", () => {
    const seed = originSeedPage(imported())!;
    expect(seed.width).toBeCloseTo(10.72, 6);
    const r3 = (v: number): number => Math.round(v * 1000) / 1000;
    expect(originPageFromFields({ width: r3(seed.width), height: r3(seed.height), unit: "in" }, seed)).toBeNull();
    const typed = originPageFromFields({ width: 6, height: r3(seed.height), unit: "in" }, seed)!;
    expect(typed.width).toBe(6);
    expect(typed.height).toBeCloseTo(6 * (8.205 / 10.72), 6);
    expect(typed.aspectDerived).toBe(false);
    expect(originSeedPage({ 0: { color: "#000" } })).toBeNull();
  });

  it("sends an imported note in its own colour and a drawn line as Origin's, the user's own as they are", () => {
    const view = {
      ...defaultPlotView(), xKey: null, yKeys: [0], seriesStyles: imported(),
      annotations: [
        { id: "figann-f-0", x: 1, y: 2, text: "Delay", look: { pt: 18, color: "#ff0000" } },
        { id: "a1", x: 1, y: 3, text: "mine" },
      ],
      shapes: [
        { id: "figmark-f-0", kind: "line" as const, x1: 0, y1: 1, x2: 2, y2: 3, anchor: "data" as const, width: 3, originWidth: 3 },
        { id: "figmark-f-1", kind: "line" as const, x1: 0, y1: 1, x2: 1, y2: 1, anchor: "data" as const, width: 5, originWidth: 3 }, // edited
        { id: "s1", kind: "line" as const, x1: 0, y1: 0, x2: 1, y2: 1, anchor: "data" as const, width: 3 },
      ],
    };
    const spec = buildFigureSpecFromDocument(createFigureDocument({ id: "f", name: "f", datasetId: "d1", view }), dataset, "f", { fmt: "svg", style: "default", dpi: 100 });
    expect(spec.overrides?.annotations?.[0]).toMatchObject({ text: "Delay", color: "#ff0000", size: 18, origin_pt: true });
    expect(spec.overrides?.annotations?.[1]).toEqual({ x: 1, y: 3, text: "mine" });
    expect(spec.overrides?.shapes?.map((x) => (x as { origin_pt?: boolean }).origin_pt ?? false)).toEqual([true, false, false]);
    // a page whose size did not decode scales nothing, and its note keeps its colour
    const plain = buildFigureSpecFromDocument(createFigureDocument({ id: "g", name: "g", datasetId: "d1", view: { ...view, seriesStyles: {} } }), dataset, "g", { fmt: "svg", style: "default", dpi: 100 });
    expect(plain.origin_page).toBeUndefined();
    expect(plain.overrides?.annotations?.[0]).toEqual({ x: 1, y: 2, text: "Delay", color: "#ff0000" });
    expect(JSON.stringify(plain.overrides?.shapes)).not.toContain("origin_pt");
  });

  it("keeps Origin's frame at a typed page size, and the user's own margins when they set some", () => {
    const seed = originSeedPage(imported())!;
    const typed = originPageFromFields({ width: 3.5, height: seed.height, unit: "in" }, seed)!;
    const spec = specOf(imported(), typed);
    expect(spec.width_in).toBeCloseTo(3.5, 9);
    expect(spec.overrides ?? {}).not.toHaveProperty("page_pad"); // the default margins of a typed page are not the user's
    expect(spec.origin_page?.frame).toBeDefined();
    const cm = { ...typed, width: 8.89, height: 6.8, unit: "cm" as const, margins: { left: typed.margins.left * 2.54, right: typed.margins.right * 2.54, top: typed.margins.top * 2.54, bottom: typed.margins.bottom * 2.54 } };
    expect(specOf(imported(), cm).overrides ?? {}).not.toHaveProperty("page_pad");
    const own = specOf(imported(), { ...typed, margins: { ...typed.margins, left: typed.margins.left + 0.4 } });
    expect(own.overrides).toHaveProperty("page_pad");
    // a plot that is not Origin's keeps the padding of its page, default or not
    expect(specOf({ 0: { width: 1 } }, typed).overrides).toHaveProperty("page_pad");
  });
});
