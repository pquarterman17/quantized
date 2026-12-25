// The plot's right-click menus, one per object (GUI_REDESIGN_PLAN section 5):
// what each lists, the 14-row cap, and what each row dispatches.

import { describe, expect, it, vi } from "vitest";

import { deep, find, fullCtx, makeCtx, name, names, rows, series, sub } from "../test/plotMenuCtx";
import type { ContextMenuItem } from "../components/overlays/ContextMenu";
import { buildPlotMenu } from "./plotMenu";
import { legendBoxMenu } from "../components/Stage/plotmenu/legendMenu";

const SERIES = series({ style: { color: "--series-3" } });
/** Commands of the graph as a whole: none may sit on a curve's or an axis' menu. */
const PLOT_LEVEL = [
  "Copy figure", "Copy as", "Export figure…", "Add to report…", "Autoscale", "Previous view", "Grid lines", "Legend",
  "Add text here…", "Insert", "Format", "Graph data…", "Analyze",
];

describe("row cap", () => {
  it.each([
    ["empty area", fullCtx()],
    ["empty area, bare", makeCtx()],
    ["curve", fullCtx({ series: series({ style: { color: "--series-1" } }) })],
    ["curve without picked points", fullCtx({ series: SERIES, pointMask: undefined, sliceItems: undefined, peakRange: null })],
    ["x axis", fullCtx({ zone: "x" })],
    ["y axis", fullCtx({ zone: "y" })],
    ["right axis", fullCtx({ zone: "y2" })],
  ])("%s has at most 14 rows", (_n, ctx) => {
    expect(rows(buildPlotMenu(ctx))).toBeLessThanOrEqual(14);
  });
});

describe("empty area", () => {
  it("lists the graph's commands in order, with the shortcuts that work", () => {
    const items = buildPlotMenu(fullCtx({ pointMask: undefined, sliceItems: undefined }));
    expect(names(items)).toEqual([
      "Copy figure", "Copy as", "Export figure…", "Add to report…", "—",
      "Autoscale", "Previous view", "Grid lines", "Legend", "—",
      "Add text here…", "Insert", "Format", "Graph data…", "—", "Analyze",
    ]);
    expect(find(items, "Autoscale").shortcutLabel).toBe("A");
    expect(names(sub(items, "Copy as"))).toEqual(["Vector", "Image", "Screen image", "Data, tab-separated"]);
    expect(names(sub(items, "Insert"))).toEqual(["Title", "Reference line here", "Shaded region", "Arrow", "Inset graph…"]);
    expect(names(sub(items, "Format"))).toEqual([
      "Format axes…", "Format legend…", "Color gradient…", "Exchange X and Y axes", "Paste format, choose parts…",
    ]);
    expect(names(sub(items, "Analyze"))).toEqual([
      "Curve fit…", "Find peaks…", "Baseline…", "Integrate range", "Region statistics", "Fit peaks in this range",
    ]);
  });

  it("hides what cannot apply: no vector copy, earlier view or report handler", () => {
    const items = buildPlotMenu(makeCtx());
    expect(names(items)).not.toContain("Previous view");
    expect(names(items)).not.toContain("Add to report…");
    expect(names(sub(items, "Copy as"))).toEqual(["Image", "Screen image", "Data, tab-separated"]);
    expect(names(items)).not.toContain("Points");
  });

  it("shows grid and legend as checks named for the thing", () => {
    const ctx = makeCtx({ showGrid: true, showLegend: false });
    const items = buildPlotMenu(ctx);
    expect(find(items, "Grid lines").checked).toBe(true);
    expect(find(items, "Legend").checked).toBe(false);
    find(items, "Grid lines").run();
    find(items, "Legend").run();
    expect(ctx.setShowGrid).toHaveBeenCalledWith(false);
    expect(ctx.setShowLegend).toHaveBeenCalledWith(true);
  });

  it("dispatches the analyze rows", () => {
    const ctx = makeCtx();
    const analyze = sub(buildPlotMenu(ctx), "Analyze");
    find(analyze, "Integrate range").run();
    find(analyze, "Curve fit…").run();
    expect(ctx.analyze.integrate).toHaveBeenCalledOnce();
    expect(ctx.analyze.curveFit).toHaveBeenCalledOnce();
  });

  it("disables Fit peaks in this range with a reason, and names a selected range", () => {
    const off = find(sub(buildPlotMenu(makeCtx()), "Analyze"), "Fit peaks in this range");
    expect(off.disabled).toBe(true);
    expect(off.title).toMatch(/x-range/);
    const on = find(sub(buildPlotMenu(makeCtx({ peakRange: { lo: 35, hi: 45, source: "gadget region" } })), "Analyze"), "Fit peaks in this range");
    expect(on.disabled).toBe(false);
    expect(on.title).toMatch(/35.*45.*gadget region/);
  });

  it("puts brushed and masked points in one Points submenu", () => {
    const exclude = vi.fn();
    const includeAll = vi.fn();
    const items = buildPlotMenu(makeCtx({
      pointMask: { selected: 2, excludedSelected: 0, excluded: 5, exclude, include: vi.fn(), includeAll },
    }));
    const points = sub(items, "Points");
    expect(names(points)).toEqual(["Exclude selected points (2)", "Include selected points", "Include all points (5)"]);
    expect(find(points, "Include selected points").disabled).toBe(true);
    find(points, "Exclude selected points (2)").run();
    find(points, "Include all points (5)").run();
    expect(exclude).toHaveBeenCalledOnce();
    expect(includeAll).toHaveBeenCalledOnce();
  });

  it("lists no point rows with nothing picked", () => {
    const items = buildPlotMenu(makeCtx({
      pointMask: { selected: 0, excludedSelected: 0, excluded: 0, exclude: vi.fn(), include: vi.fn(), includeAll: vi.fn() },
    }));
    expect(deep(items).filter((l) => /points/i.test(l))).toEqual([]);
  });
});

describe("curve", () => {
  it("holds only the curve's commands: nothing of the graph or its axes", () => {
    for (const ctx of [fullCtx({ series: SERIES }), makeCtx({ series: SERIES })]) {
      const all = deep(buildPlotMenu(ctx));
      for (const l of PLOT_LEVEL) expect(all, l).not.toContain(l);
      expect(all.filter((l) => /axis settings|Set limits|Autoscale|Legend|Grid|scale$/i.test(l) && l !== "Right Y axis")).toEqual([]);
    }
  });

  it("lists the rows of one curve", () => {
    const items = buildPlotMenu(fullCtx({ series: SERIES, pointMask: undefined, sliceItems: undefined, peakRange: null }));
    expect(names(items)).toEqual([
      "#Moment (emu)", "@swatches", "Style", "Rename…", "Hide", "Hide others", "Show all", "Right Y axis", "Order", "Change data", "—",
      "Fit this curve…", "—", "Mask this point (row 5)", "Format this point…", "—", "Format curve…", "Remove from graph",
    ]);
    expect(names(sub(items, "Change data"))).toEqual(["Y", "X", "Worksheet"]);
    expect(names(sub(items, "Order"))).toEqual(["Bring to front", "Send to back", "Forward", "Backward"]);
  });

  it("folds the point rows into Points when points are picked", () => {
    const items = buildPlotMenu(fullCtx({ series: SERIES }));
    expect(names(items)).not.toContain("Mask this point (row 5)");
    expect(names(sub(items, "Points"))).toEqual(expect.arrayContaining(["Mask this point (row 5)", "Keep only selected points (3)", "Fit peaks in this range"]));
  });

  it("says why a point cannot be masked", () => {
    const items = buildPlotMenu(makeCtx({ series: SERIES, pointUnder: { row: -1, excluded: false, toggle: vi.fn(), refused: "the plot is decimated" } }));
    expect(find(items, "Mask this point")).toMatchObject({ disabled: true, title: "the plot is decimated" });
  });

  it("a colour swatch sets that curve's colour and marks the current one", () => {
    const ctx = makeCtx({ series: SERIES });
    const sw = find(buildPlotMenu(ctx), "@swatches") as unknown as { swatches: { title: string; active?: boolean; run: () => void }[] };
    expect(sw.swatches.find((s) => s.title === "Series 3")!.active).toBe(true);
    sw.swatches.find((s) => s.title === "Black")!.run();
    expect(ctx.setColor).toHaveBeenCalledWith(2, "#000000");
  });

  it.each([
    ["an unstyled curve", {}, "Line"],
    ["symbols with no line", { marker: true, width: 0 }, "Scatter"],
    ["symbols on a line", { marker: true }, "Line + symbol"],
  ])("checks the drawing kind of %s", (_n, style, on) => {
    const style_ = sub(buildPlotMenu(makeCtx({ series: series({ style }) })), "Style");
    for (const l of ["Line", "Scatter", "Line + symbol"]) {
      expect(find(style_, l), l).toMatchObject({ radio: true, checked: l === on });
    }
  });

  it("follows the Preferences default trace for an unstyled curve", () => {
    const style = sub(buildPlotMenu(makeCtx({ series: series(), defaultTrace: "Scatter" })), "Style");
    expect(find(style, "Scatter").checked).toBe(true);
  });

  it("sets the drawing kind, dash and symbol", () => {
    const ctx = makeCtx({ series: series({ style: { width: 0, marker: true } }) });
    const style = sub(buildPlotMenu(ctx), "Style");
    find(style, "Line").run();
    expect(ctx.setStyle).toHaveBeenLastCalledWith(2, { marker: false, explicit: true, width: undefined });
    find(style, "Line + symbol").run();
    expect(ctx.setStyle).toHaveBeenLastCalledWith(2, { marker: true, explicit: true, width: undefined });
    find(style, "Dashed ╌╌").run();
    expect(ctx.setLine).toHaveBeenCalledWith(2, "dashed");
    // None stores `explicit`, so a Scatter default trace cannot draw the symbols again.
    find(sub(style, "Marker"), "None").run();
    expect(ctx.setStyle).toHaveBeenLastCalledWith(2, { marker: false, explicit: true, width: undefined });
  });

  it("checks the dash kind, and offers Reset to defaults only when overridden", () => {
    const style = sub(buildPlotMenu(makeCtx({ series: series({ style: { line: "dotted" } }) })), "Style");
    expect(find(style, "Dotted ···").checked).toBe(true);
    expect(names(style)).toContain("Reset to defaults");
    expect(names(sub(buildPlotMenu(makeCtx({ series: series() })), "Style"))).not.toContain("Reset to defaults");
  });

  it("disables what cannot act, with a reason", () => {
    const items = buildPlotMenu(makeCtx({ series: series(), canHide: false, canMoveSeries: () => false }));
    expect(find(items, "Hide")).toMatchObject({ disabled: true, title: "It is the only visible curve." });
    expect(find(items, "Remove from graph")).toMatchObject({ disabled: true, title: "No other curve would be left visible." });
    for (const move of sub(items, "Order")) expect(move).toMatchObject({ disabled: true });
  });

  it("dispatches order, axis side, fit, format and remove with the curve's channel", () => {
    const ctx = fullCtx({ series: series({ onY2: true }), pointMask: undefined, sliceItems: undefined, peakRange: null });
    const items = buildPlotMenu(ctx);
    expect(find(items, "Right Y axis").checked).toBe(true);
    find(items, "Right Y axis").run();
    find(sub(items, "Order"), "Send to back").run();
    find(items, "Fit this curve…").run();
    find(items, "Format curve…").run();
    find(items, "Remove from graph").run();
    expect(ctx.toggleY2).toHaveBeenCalledWith(2);
    expect(ctx.order).toHaveBeenCalledWith(2, "back");
    expect(ctx.fitCurve).toHaveBeenCalledWith(2);
    expect(ctx.openDetails).toHaveBeenCalledWith(2);
    expect(ctx.removeCurve).toHaveBeenCalledWith(2);
  });
});

describe("axis", () => {
  it.each(["x", "y"] as const)("lists only the %s axis' commands, even beside a curve", (zone) => {
    const items = buildPlotMenu(fullCtx({ zone, series: SERIES }));
    expect(names(items)).toEqual([
      `#${zone.toUpperCase()} axis`, "Linear", "Log", "Reciprocal", "—",
      "Autoscale this axis", "Set limits…", "Reverse", "Tick format", "Link with…", "Break…", "—", "Format axis…",
    ]);
    expect(rows(items)).toBe(10);
    expect(names(sub(items, "Tick format"))).toEqual(["Auto", "Fixed", "Scientific", "Engineering"]);
  });

  it("the right axis has no link or break", () => {
    const items = buildPlotMenu(fullCtx({ zone: "y2" }));
    expect(names(items)).not.toContain("Link with…");
    expect(names(items)).not.toContain("Break…");
  });

  it("disables Link with… when there is one graph window", () => {
    const item = find(buildPlotMenu(makeCtx({ zone: "x" })), "Link with…");
    expect(item).toMatchObject({ disabled: true, title: "Open a second graph window first." });
  });

  it("checks and sets scale and tick format, and dispatches with the axis", () => {
    const ctx = fullCtx({ zone: "y", scale: { x: "linear", y: "log", y2: "linear" }, tickMode: { x: "auto", y: "sci", y2: "auto" } });
    const items = buildPlotMenu(ctx);
    expect(find(items, "Log")).toMatchObject({ radio: true, checked: true });
    expect(find(sub(items, "Tick format"), "Scientific").checked).toBe(true);
    find(items, "Reciprocal").run();
    find(sub(items, "Tick format"), "Fixed").run();
    for (const l of ["Autoscale this axis", "Set limits…", "Reverse", "Link with…", "Break…", "Format axis…"]) find(items, l).run();
    expect(ctx.setScale).toHaveBeenCalledWith("y", "reciprocal");
    expect(ctx.setTickMode).toHaveBeenCalledWith("y", "fixed");
    for (const spy of [ctx.autoscaleAxis, ctx.setLimits, ctx.toggleReverse, ctx.linkAxis, ctx.breakAxis, ctx.axisSettings]) {
      expect(spy).toHaveBeenCalledWith("y");
    }
  });
});

describe("a tick format only the Axis dialog sets", () => {
  it.each([["date", "Date (UTC)"], ["time", "Time (UTC)"], ["datetime", "Date + time (UTC)"], ["clock", "Time of day"]] as const)("%s is named by a checked, disabled row", (mode, label) => {
    const ticks = sub(buildPlotMenu(fullCtx({ zone: "x", tickMode: { x: mode, y: "auto", y2: "auto" } })), "Tick format");
    expect(ticks.filter((i) => "checked" in i && i.checked)).toMatchObject([{ label, radio: true, disabled: true }]);
  });
});

describe("the row of a choice that is already checked", () => {
  // The setters record an undo step, and drop the redo history, even for no change.
  const checkedRadios = (items: ContextMenuItem[]): (() => void)[] =>
    items.flatMap((i) => ("submenu" in i ? checkedRadios(i.submenu) : "radio" in i && i.radio && i.checked ? [i.run] : []));

  it("does nothing on the axis, curve and legend menus", () => {
    const axis = fullCtx({ zone: "x" });
    const curve = fullCtx({ series: SERIES });
    const legend = { legendPos: "nw" as const, legendStatic: false, setLegendPos: vi.fn(), setLegendStatic: vi.fn(), hide: vi.fn() };
    const runs = [...checkedRadios(buildPlotMenu(axis)), ...checkedRadios(buildPlotMenu(curve)), ...checkedRadios(legendBoxMenu(legend))];
    expect(runs).toHaveLength(5); // scale, tick format, draw as, line style, position
    for (const run of runs) run();
    for (const spy of [axis.setScale, axis.setTickMode, curve.setStyle, curve.setLine, legend.setLegendPos]) expect(spy).not.toHaveBeenCalled();
  });

  it("still keeps a dash the auto cycle drew when that row is picked", () => {
    const ctx = makeCtx({ series: series({ drawn: { style: { line: "dashed" }, autoLine: true, autoMarkerShape: false } }) });
    find(sub(buildPlotMenu(ctx), "Style"), "Dashed ╌╌ (auto)").run();
    expect(ctx.setLine).toHaveBeenCalledWith(2, "dashed");
  });
});

describe("legend box", () => {
  const ctx = () => ({ legendPos: "nw" as const, legendStatic: false, setLegendPos: vi.fn(), setLegendStatic: vi.fn(), hide: vi.fn(), format: vi.fn() });

  it("lists position, hide, static and format", () => {
    const c = ctx();
    const items = legendBoxMenu(c);
    expect(names(items)).toEqual(["#Legend", "Position", "Hide legend", "Leave out hidden curves", "—", "Format legend…"]);
    expect(find(sub(items, "Position"), "Top-left")).toMatchObject({ radio: true, checked: true });
    find(sub(items, "Position"), "Bottom-right").run();
    find(items, "Hide legend").run();
    find(items, "Leave out hidden curves").run();
    find(items, "Format legend…").run();
    expect(c.setLegendPos).toHaveBeenCalledWith("se");
    expect(c.setLegendStatic).toHaveBeenCalledWith(true);
    expect(c.hide).toHaveBeenCalledOnce();
    expect(c.format).toHaveBeenCalledOnce();
  });

  it("has no Format legend… without a dataset", () => {
    expect(legendBoxMenu({ ...ctx(), format: undefined }).map(name)).not.toContain("Format legend…");
  });
});
