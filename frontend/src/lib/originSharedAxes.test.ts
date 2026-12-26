// F-1661: layers on one frame with the same X and Y range are one plot in Origin's picture.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { OriginFigureEntry } from "./originFigures";
import { JOINS, joinSharedAxes, ownsYAxis, sharedAxesPage } from "./originSharedAxes";
import type { OriginCurve, OriginFigure } from "./types";

const FRAME = { left: 100, top: 100, right: 900, bottom: 500 };
const curve = (y: string, extra: Partial<OriginCurve> = {}): OriginCurve => ({ book: "B1", x: "A", y, xRecorded: true, ...extra });
const layer = (n: number, ys: string[], extra: Partial<OriginFigure> & Record<string, unknown> = {}): OriginFigureEntry => ({
  id: `L${n}`, stem: "P", datasetId: "d1", siblingIds: ["d1"],
  figure: {
    name: "G", layer: n, frame: FRAME, x_from: 0, x_to: 30, x_log: false, y_from: 0, y_to: 10, y_log: false,
    n_curves: ys.length, annotations: [], curves: ys.map((y) => curve(y)), ...extra,
  } as OriginFigure,
});
const ys = (e: OriginFigureEntry) => e.figure.curves!.map((c) => c.y);

describe("joinSharedAxes", () => {
  it("joins layers with percent or typed tick labels, the labels from the layer that draws the axis", () => {
    const own = { tick_number_format: { y: "percent" }, typed_ticks: { y: { at: [5], labels: ["mid"] } } };
    const [one, ...rest] = joinSharedAxes([layer(1, ["C"], own), layer(2, ["D"], { tick_labels_hidden: ["x", "y"], number_format_not_drawn: ["y"] })]);
    expect(rest).toEqual([]);
    expect(one.figure).toMatchObject(own);
    // the table on a layer that draws no numbers is not lost
    const [other] = joinSharedAxes([layer(1, ["C"]), layer(2, ["D"], { typed_ticks: own.typed_ticks })]);
    expect(other.figure.typed_ticks).toEqual(own.typed_ticks);
  });

  it("reads two layers on the same axes as one, the curves in Origin's layer order with their bars", () => {
    const up = layer(2, ["G"]);
    up.figure.curves![0].yErr = "H";
    const [one, ...rest] = joinSharedAxes([layer(1, ["C", "D"]), up]);
    expect(rest).toEqual([]);
    expect(one.id).toBe("L1");
    expect(ys(one)).toEqual(["C", "D", "G"]);
    expect(one.figure.curves![2].yErr).toBe("H");
    expect(one.figure.n_curves).toBe(3);
  });

  it("joins three layers and leaves a panel elsewhere alone", () => {
    const far = layer(3, ["X"], { frame: { left: 100, top: 600, right: 900, bottom: 900 } });
    const got = joinSharedAxes([layer(1, ["C"]), layer(2, ["D"]), far, layer(4, ["E"])]);
    expect(got.map(ys)).toEqual([["C", "D", "E"], ["X"]]);
  });

  it("says which curve names an automatic X title: the first of the layer that shows one", () => {
    const hides = { x_title: "", x_title_hidden: true };
    const at = (...p: OriginFigureEntry[]) => joinSharedAxes(p)[0].figure.x_title_curve;
    expect(at(layer(1, ["C", "D"], hides), layer(2, ["E"], { x_title: "" }))).toBe(2);
    expect(at(layer(1, ["C"], { x_title: "" }), layer(2, ["E"], hides))).toBeUndefined();
    expect(at(layer(1, ["C"], hides), layer(2, ["E"], { x_title: "Time" }))).toBeUndefined(); // typed
  });

  it("takes titles and tick labels from the layer that draws them", () => {
    const hidden = { tick_labels_hidden: ["x", "y"], axis_sides: [], x_title: "", y_title: "", x_title_hidden: true, y_title_hidden: true };
    const shows: Partial<OriginFigure> = { axis_sides: ["bottom", "left"], x_title: "Time (s)", y_title: "Risk", x_step: 5 };
    const [f] = joinSharedAxes([layer(1, ["C"], hidden), layer(2, ["D"], shows), layer(3, ["E"], hidden)]).map((e) => e.figure);
    expect(f).toMatchObject({ x_title: "Time (s)", y_title: "Risk", x_step: 5, axis_sides: ["bottom", "left"] });
    expect((f as { tick_labels_hidden?: string[] }).tick_labels_hidden).toBeUndefined();
  });

  it.each([1, 2])("carries the title over the frame with its size, held by layer %i (F-1614)", (holder) => {
    const at = (n: number) => layer(n, [`C${n}`], n === holder ? { plot_title: "MB 1", text_pt: { plot_title: 72 } } : { text_pt: { tick: 20 } });
    const got = joinSharedAxes([at(1), at(2)]);
    expect(got).toHaveLength(1);
    expect(got[0].figure).toMatchObject({ plot_title: "MB 1", text_pt: { plot_title: 72 } });
  });

  it("knows every member of OriginFigure: joined, or a reason to keep the layer apart", () => {
    // a new member that is in neither list would silently split a page that is drawn as one: say here which it is
    const APART = [
      "row_range", "second_y_pair", "bars_beneath_lines", "coordinates", "map", "ternary", "bar_layout", "bar_categories", "pie", "map_scale", "map_colorbar_of", "map_colorbar_title",
      "stat_layer", "stat_right_y", "stat_right_y_range", "stat_label_row", "stat_label_prefix", "tick_names", "stat_group_row", "stat_header_band", "stat_boxes_at_k",
      "stat_group_pitch", "box_look", "hist_stacked", "hist_side", "stat_box", "stat_brackets", "pair_line", "qq", "bin_x", "bin_y", "marginal_strip", "marginal_strip_right",
      "hist_bins", "ridge", "pareto_table", "pareto_right_title", "pareto_bar_color", "pareto_line_color", "pareto_line_dash", "pareto_text_pt", "pareto_centre_line",
      "pareto_keep_order", "pareto_right_max", "off_page",
      "layers_joined", "x_title_curve", // written by the join itself
    ];
    const src = readFileSync(join(__dirname, "originFigureTypes.ts"), "utf8");
    const body = src.slice(src.indexOf("export interface OriginFigure {")).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    let depth = 0;
    const flat = [...body.slice(body.indexOf("{") + 1, body.indexOf("\n}"))].filter((c) => { const top = depth === 0 && c !== "{"; if (c === "{") depth++; if (c === "}") depth--; return top; }).join("");
    const members = flat.split(";").map((m) => /^\s*(\w+)\??:/.exec(m)?.[1]).filter((m) => m !== undefined);
    expect(members.length).toBeGreaterThan(90);
    expect(members.filter((m) => JOINS.has(m) === APART.includes(m))).toEqual([]);
  });

  it("lists in the one legend what each layer's own legend lists, by the page's plot numbers", () => {
    const [f] = joinSharedAxes([
      layer(1, ["C", "D"], { legend_labels: ["raw", "%(2)"], legend_title: "Run", legend_pos: { x: 0.1, y: 0.2 } }),
      layer(2, ["E", "F"], { legend_labels: ["%(1)", "fit"], legend_unlisted: [1] }),
      layer(3, ["G"], { show_legend: false }),
    ]).map((e) => e.figure);
    expect(f.legend_labels).toEqual(["raw", "%(2)", "%(3)", "fit", ""]);
    expect(f.legend_unlisted).toEqual([3, 4]);
    expect(f).toMatchObject({ show_legend: true, legend_title: "Run", legend_pos: { x: 0.1, y: 0.2 } });
  });

  it("a page none of whose layers has a legend has none", () => {
    const [f] = joinSharedAxes([layer(1, ["C"], { show_legend: false }), layer(2, ["D"], { show_legend: false })]).map((e) => e.figure);
    expect(f.show_legend).toBe(false);
  });

  it("keeps the notes, bands and left-out lines of every layer", () => {
    const left = (y: string) => [{ book: "B1", x: "A", y, recorded: "B1", reason: "sheet_unknown" }];
    const [f] = joinSharedAxes([
      layer(1, ["C"], { annotations: ["a"], region_shades: [{ x1: 0, x2: 1, y1: 0, y2: 1 }], curve_sheet_omitted: left("P") }),
      layer(2, ["D"], { annotations: ["b"], region_shades: [{ x1: 2, x2: 3, y1: 0, y2: 1 }], curve_sheet_omitted: left("Q") }),
    ]).map((e) => e.figure);
    expect(f.annotations).toEqual(["a", "b"]);
    expect(f.region_shades?.map((s) => s.x1)).toEqual([0, 2]);
    expect(f.curve_sheet_omitted?.map((o) => o.y)).toEqual(["P", "Q"]);
  });

  it.each([
    ["another Y range", { y_to: 12 }],
    ["another X range", { x_to: 31 }],
    ["a log axis", { y_log: true, y_from: 1 }],
    ["another frame", { frame: { ...FRAME, bottom: 300 } }],
    ["no decoded frame", { frame: null }],
    ["a right axis of its own", { y2_title: "Laser spot" }],
    ["its axes on the right", { axis_sides: ["top", "right"] }],
    ["a plot range", { row_range: { from: 0, to: 5 } }],
    ["a map", { map: { kind: "heat" } }],
    ["exchanged axes", { axes_exchanged: true }],
    ["something this file does not know", { new_thing: 1 }],
    ["no curve", { curves: [] }],
    ["a statistics plot", { curves: [curve("D", { plotType: "box" })] }],
  ])("keeps a layer with %s a layer of its own", (_why, extra) => {
    const family = [layer(1, ["C"]), layer(2, ["D"], extra as Partial<OriginFigure>)];
    expect(joinSharedAxes(family)).toBe(family);
  });

  it("keeps bars of two layers apart (each layer has its own bar slots), but joins bars and a line", () => {
    const bars = (n: number) => layer(n, [], { curves: [curve("C", { plotType: "column" })] });
    const two = [bars(1), bars(2)];
    expect(joinSharedAxes(two)).toBe(two);
    expect(joinSharedAxes([bars(1), layer(2, ["D"])])).toHaveLength(1);
  });

  it("two shown Y titles are two axes, on one range too", () => {
    const pair = [layer(1, ["C"], { y_title: "Load" }), layer(2, ["D"], { y_title: "Forecast" })];
    expect(ownsYAxis(pair[0].figure, pair[1].figure)).toBe(true);
    expect(joinSharedAxes(pair)).toBe(pair);
  });
});

describe("sharedAxesPage", () => {
  it("opens the joined layer whichever layer is clicked, and leaves other pages alone", () => {
    const other = { ...layer(1, ["Z"]), id: "other" };
    other.figure = { ...other.figure, name: "H" };
    const [a, b] = [layer(1, ["C"]), layer(2, ["D"])];
    for (const e of [a, b]) {
      const got = sharedAxesPage(e as OriginFigureEntry & { datasetId: string }, [a, b, other], (m) => m);
      expect(got.entry.id).toBe("L1");
      expect(ys(got.entry)).toEqual(["C", "D"]);
      expect(got.all.map((m) => m.id)).toEqual(["L1", "other"]);
    }
  });
});
