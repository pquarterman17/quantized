// `lib/statAxisView` and `lib/statAxisFields`: the page's axis fields as a statistics plot reads them. The shared wire
// fixture holds the fields and the object the painters and the export request both get (Python half:
// `tests/test_stat_axes_export.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { sizeOwner, statAxisKind, statAxisWhy } from "./statAxisFields";
import { statAxisView, type StatAxisFields } from "./statAxisView";
import type { StatMode } from "./statstage";

const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/stat_axes.json"), "utf-8")) as { mode: StatMode; fields: StatAxisFields; view: unknown };
const NEUTRAL: StatAxisFields = {
  xLim: null, yLim: null, xScale: "linear", yScale: "linear", xStep: null, yStep: null, xFmt: { mode: "auto", digits: 2 }, yFmt: { mode: "auto", digits: 2 },
  xReversed: false, xAxisLabel: "", yAxisLabel: "", axisLabelStyles: {}, showAxisBox: true,
};
const MODES: StatMode[] = ["box", "strip", "violin", "qq", "histogram", "cdf", "marginal", "ridgeline", "sideviolin", "paired", "lollipop", "pareto", "bar"];

describe("statAxisView", () => {
  it("builds the wire fixture's object from its fields", () => {
    expect(statAxisView(FIX.fields, FIX.mode)).toEqual(FIX.view);
  });
  it("gives null for a plot nobody touched, on every plot type (its pixels and its bytes stay)", () => {
    for (const m of MODES) expect(statAxisView(NEUTRAL, m)).toBeNull();
  });
  it("ignores a stale value of a field the plot type cannot draw", () => {
    const stale = { ...NEUTRAL, xLim: [0, 5] as [number, number], yLim: [0, 9] as [number, number], xStep: 2 };
    expect(statAxisView(stale, "box")?.x.lim).toBeNull(); // a group axis: no range, no step
    expect(statAxisView(stale, "box")?.y.lim).toEqual([0, 9]);
    expect(statAxisView(stale, "box")?.x.step).toBeNull();
    expect(statAxisView(stale, "histogram")?.x.lim).toEqual([0, 5]);
    expect(statAxisView(stale, "marginal")?.y.lim).toEqual([0, 9]); // a marginal plot takes a typed range now
    expect(statAxisView({ ...NEUTRAL, yLim: [0, 9] }, "pareto")?.y.lim).toEqual([0, 9]); // a Pareto chart takes a typed range now
    expect(statAxisView({ ...NEUTRAL, yLim: [0, 9] }, "lollipop")?.y.lim).toEqual([0, 9]); // and so does a lollipop plot
  });
  it("reads a reversed axis (X from xReversed, Y from its format) and the open frame", () => {
    expect(statAxisView({ ...NEUTRAL, yFmt: { mode: "auto", digits: 2, reverse: true } }, "box")?.y.reversed).toBe(true);
    expect(statAxisView({ ...NEUTRAL, xReversed: true }, "histogram")?.x.reversed).toBe(true);
    expect(statAxisView({ ...NEUTRAL, xReversed: true }, "box")).toBeNull(); // a group axis is not reversed
    expect(statAxisView({ ...NEUTRAL, showAxisBox: false }, "box")?.frame).toBe(false);
  });
  it("draws the frame on the sides an imported page names (F-1260), and the open frame wins", () => {
    expect(statAxisView({ ...NEUTRAL, frameSides: ["left"] }, "box")?.frame).toEqual(["left"]);
    expect(statAxisView({ ...NEUTRAL, frameSides: ["bottom", "left"], showAxisBox: false }, "box")?.frame).toBe(false);
    expect(statAxisView({ ...NEUTRAL }, "box")).toBeNull(); // no sides: the full frame, nothing stamped
  });
  it("prints an imported page's decimals (F-1262): n places, or -1 as many as the step needs", () => {
    const view = statAxisView({ ...NEUTRAL, axisDecimals: { y: 2, x: -1 } }, "histogram");
    expect(view?.y.fmt).toEqual({ mode: "fixed", digits: 2, prefix: "", suffix: "" });
    expect(view?.x.fmt).toEqual({ mode: "fixed", digits: 0, prefix: "", suffix: "" });
    expect(statAxisView({ ...NEUTRAL, axisDecimals: { x: 1 } }, "box")).toBeNull(); // a group axis takes no number format
    const typed = { ...NEUTRAL, yFmt: { mode: "sci" as const, digits: 1 }, axisDecimals: { y: 2 } };
    expect(statAxisView(typed, "histogram")?.y.fmt).toMatchObject({ mode: "sci" }); // the user's own format wins
  });
  it("takes the tick and title sizes from the axis that carries the value", () => {
    const f = { ...NEUTRAL, xFmt: { mode: "auto" as const, digits: 2, size: 9 }, yFmt: { mode: "auto" as const, digits: 2, size: 12 }, axisLabelStyles: { x: { size: 11 }, y: { size: 20 } } };
    expect(statAxisView(f, "box")).toMatchObject({ tickPx: 16, titlePx: 20 });
    expect(statAxisView(f, "histogram")).toMatchObject({ tickPx: 12, titlePx: 11 });
  });
  it("keeps a half-open range half open and drops a non-finite end", () => {
    expect(statAxisView({ ...NEUTRAL, yLim: [null, 9] }, "bar")?.y.lim).toEqual([null, 9]);
    expect(statAxisView({ ...NEUTRAL, yLim: [Number.NaN, null] }, "bar")).toBeNull();
  });
});

describe("statAxisFields", () => {
  it("names what each axis shows on every plot type", () => {
    expect(MODES.map((m) => [statAxisKind(m, "x"), statAxisKind(m, "y")].join("/"))).toEqual([
      "category/value", "category/value", "category/value", "value/value", "value/count", "value/count", "value/value",
      "value/category", "category/value", "category/value", "category/value", "category/value", "category/value",
    ]);
    expect(statAxisKind("box", "y2")).toBeNull();
    expect(sizeOwner("histogram")).toBe("x");
    expect(sizeOwner("box")).toBe("y");
  });
  it("gives a reason for every field that does not apply and none for one that does", () => {
    expect(statAxisWhy("box", "y", "from")).toBeNull();
    expect(statAxisWhy("box", "y", "title")).toBeNull();
    expect(statAxisWhy("box", "x", "from")).toMatch(/names, not numbers/);
    expect(statAxisWhy("box", "x", "gridLines")).toMatch(/group axis/);
    expect(statAxisWhy("box", "y", "scale")).toBeNull(); // box, strip and bar draw on a log scale
    expect(statAxisWhy("bar", "y", "scale")).toBeNull();
    expect(statAxisWhy("violin", "y", "scale")).toBeNull(); // so do the violin (density on ln), histogram X (log bins), CDF X and Q-Q sample
    expect(statAxisWhy("histogram", "x", "scale")).toBeNull();
    expect(statAxisWhy("histogram", "y", "scale")).toMatch(/count axis/);
    expect(statAxisWhy("cdf", "x", "scale")).toBeNull();
    expect(statAxisWhy("qq", "y", "scale")).toBeNull();
    expect(statAxisWhy("qq", "x", "scale")).toMatch(/theoretical quantiles/);
    expect(statAxisWhy("qq", "x", "scale", "linear", true)).toBeNull(); // the sample on X
    expect(statAxisWhy("pareto", "y", "scale")).toMatch(/log scale/);
    expect(statAxisWhy("box", "x", "scale")).toMatch(/names, not numbers/);
    expect(statAxisWhy("box", "y", "increment", "log")).toMatch(/every power/);
    expect(statAxisWhy("box", "y", "increment")).toBeNull();
    expect(statAxisWhy("pareto", "y", "from")).toBeNull();
    expect(statAxisWhy("ridgeline", "x", "from")).toBeNull();
    expect(statAxisWhy("marginal", "x", "from")).toBeNull();
    expect(statAxisWhy("lollipop", "y", "from")).toBeNull();
    expect(statAxisWhy("lollipop", "x", "from")).toMatch(/names, not numbers/);
    expect(statAxisWhy("lollipop", "x", "from", "linear", true)).toBeNull(); // lying down: the values are on X
    expect(statAxisWhy("histogram", "x", "from")).toBeNull();
    expect(statAxisWhy("box", "y", "anchor")).toMatch(/Not drawn/);
    expect(statAxisWhy("box", "x", "rotate")).toMatch(/Marks card/);
    expect(statAxisWhy("box", "x", "size")).toMatch(/set it on the Y axis/);
    expect(statAxisWhy("histogram", "y", "titleSize")).toMatch(/set it on the X axis/);
    expect(statAxisWhy("box", "y", "breakRows")).toMatch(/Y break is drawn on/);
    expect(statAxisWhy("sideviolin", "y", "breakRows")).toBeNull();
    expect(statAxisWhy("box", "y2", "title")).toMatch(/no right-hand axis/);
  });
  it("every plot type has a verdict for every popup field (none is silently ignored)", () => {
    const keys = ["title", "scale", "from", "to", "reverse", "equal", "breakRows", "breakOne", "increment", "anchor", "minor", "ticks", "tickAt", "tickLabels", "mode", "digits", "divide", "prefix", "suffix", "size", "rotate", "titleSize", "offset", "cross", "gridLines", "gridColor", "gridDash", "topKind"];
    for (const m of MODES) for (const axis of ["x", "y"] as const) for (const k of keys) expect(["string", "object"]).toContain(typeof statAxisWhy(m, axis, k));
  });
});
