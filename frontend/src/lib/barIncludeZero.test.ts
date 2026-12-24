// "Include zero" on a bar axis (owner decision 2026-12-13): the stored shape (only the `false` deviation), the Axis popup's round trip, the
// export request, and which axes show the row. The ranges themselves are `barZeroFixture.test.ts` (screen) and `tests/test_export_bar_zero.py`.

import { describe, expect, it } from "vitest";

import { axisDraft, axisPatch } from "./axisDialogModel";
import { axisFmtParam, hasAxisExtras, inheritedAxisFormat } from "./axisFormat";
import { sanitizeAxisExtras } from "./axisFormatRead";
import { axisHasPlainBars, zeroOptional } from "./barZeroOff";
import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { defaultPlotView } from "./plotview";
import type { Dataset } from "./types";

const AUTO = { mode: "auto" as const, digits: 2 };
const ds = (): Dataset => ({ id: "d1", name: "A", data: { time: [0, 1, 2], values: [[9.9], [10.4], [10.1]], labels: ["S"], units: [""], metadata: {} } });

describe("Include zero is stored only as its deviation", () => {
  it("sanitize keeps `false` and nothing else; a true or junk value is the default", () => {
    expect(sanitizeAxisExtras({ ...AUTO, includeZero: false })).toEqual({ ...AUTO, includeZero: false });
    for (const v of [true, 0, "false", null, undefined]) expect(sanitizeAxisExtras({ ...AUTO, includeZero: v as never })).not.toHaveProperty("includeZero");
  });

  it("an axis holding it travels in the export request, a default one stays lean", () => {
    expect(hasAxisExtras({ ...AUTO, includeZero: false })).toBe(true);
    expect(axisFmtParam({ ...AUTO, includeZero: false })).toEqual({ ...AUTO, includeZero: false });
    expect(axisFmtParam(AUTO)).toBeUndefined();
  });

  it("Y2 does not inherit it from Y", () => {
    expect(inheritedAxisFormat({ ...AUTO, includeZero: false })).toEqual(AUTO);
    expect(inheritedAxisFormat({ ...AUTO, minor: 2, includeZero: false })).toEqual({ ...AUTO, minor: 2 });
  });
});

describe("the Axis popup", () => {
  it("opens ON, turning it off stores false, turning it on again drops the key (a file keeps its bytes)", () => {
    const view = defaultPlotView();
    const d = axisDraft(view, "y");
    expect(d.includeZero).toBe(true);
    expect(axisPatch(view, "y", d).yFmt).not.toHaveProperty("includeZero");
    const off = axisPatch(view, "y", { ...d, includeZero: false });
    expect(off.yFmt).toMatchObject({ includeZero: false });
    const reopened = axisDraft({ ...view, ...off }, "y");
    expect(reopened.includeZero).toBe(false);
    expect(axisPatch({ ...view, ...off }, "y", { ...reopened, includeZero: true }).yFmt).not.toHaveProperty("includeZero");
  });

  it("is each Y axis' own, and X has none", () => {
    const view = defaultPlotView();
    const y2 = axisPatch(view, "y2", { ...axisDraft(view, "y2"), includeZero: false, inheritFmt: false });
    expect(y2.y2Fmt).toMatchObject({ includeZero: false });
    expect(axisPatch(view, "x", { ...axisDraft(view, "x"), includeZero: false }).xFmt).not.toHaveProperty("includeZero");
  });

  it("a request carries y_fmt.includeZero only when the axis turned it off", () => {
    const build = (yFmt: object) => buildFigureSpecFromDocument(createFigureDocument({ id: "w1", name: "A", datasetId: "d1", view: { ...defaultPlotView(), yFmt: yFmt as never } }), ds(), "bars", { fmt: "svg" }) as { y_fmt?: { includeZero?: boolean } };
    expect(build({ ...AUTO, includeZero: false }).y_fmt?.includeZero).toBe(false);
    expect(build(AUTO).y_fmt?.includeZero).toBeUndefined();
  });
});

describe("which axes show the row", () => {
  const bars = { bars: true as const };
  it("a plain bar curve on the axis; not a stack, a floating column, a histogram or a line", () => {
    expect(zeroOptional(bars)).toBe(true);
    expect(zeroOptional({ bars: true, stack: true })).toBe(false);
    expect(zeroOptional({ bars: true, float: "low" })).toBe(false);
    expect(zeroOptional({ bars: true, hist: { begin: 0, end: 1, width: 1, closed: "left", lastBin: "full" } })).toBe(false);
    expect(zeroOptional({})).toBe(false);
    expect(zeroOptional(undefined)).toBe(false);
  });

  it("Y1, Y2 and Y3 are told apart by where the channel is plotted", () => {
    const styles = { 1: bars, 2: {} };
    expect(axisHasPlainBars(1, [1, 2], null, undefined, styles)).toBe(true);
    expect(axisHasPlainBars(2, [1, 2], null, undefined, styles)).toBe(false);
    expect(axisHasPlainBars(2, [1, 2], [1], undefined, styles)).toBe(true);
    expect(axisHasPlainBars(1, [1, 2], [1], undefined, styles)).toBe(false);
    expect(axisHasPlainBars(3, [1, 2], null, { 1: 3 }, styles)).toBe(true);
    expect(axisHasPlainBars(1, null, null, undefined, styles)).toBe(true); // no explicit pick: every styled channel
  });
});
