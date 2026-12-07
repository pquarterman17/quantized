// The log value axis rule of the violin, histogram, CDF and Q-Q plots: what is left out and how it is said.
// Twin of `calc/statplots_log.py`; the sentences are pinned by `tests/fixtures/wire/stat_log_values.json`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { isLogValueAxis, logDroppedNote, logKindAxis, maskNonPositive, valueColumns } from "./statLogMask";
import { statAxisView, type StatAxisFields } from "./statAxisView";
import { statGridOn, withStatGrid } from "./statGridSwitch";
import type { StatMode } from "./statstage";
import type { DataStruct } from "./types";

const WIRE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/stat_log_values.json"), "utf-8")) as {
  notes: { kind: StatMode; n: number; note: string | null }[];
};
const data = (): DataStruct => ({
  time: [0, 1, 2, 3], values: [[5, -1], [0, 2], [3, 0], [NaN, 4]], labels: ["a", "b"], units: ["", ""], metadata: {},
});
const NEUTRAL: StatAxisFields = {
  xLim: null, yLim: null, xScale: "linear", yScale: "linear", xStep: null, yStep: null, xFmt: { mode: "auto", digits: 2 }, yFmt: { mode: "auto", digits: 2 },
  xReversed: false, xAxisLabel: "", yAxisLabel: "", axisLabelStyles: {}, showAxisBox: true,
};

describe("the left-out values", () => {
  it("the footnote sentences are the server's", () => {
    for (const c of WIRE.notes) expect(logDroppedNote(c.kind, c.n)).toBe(c.note);
  });
  it("a value at or below zero of a picked column becomes NaN and is counted; the source is untouched", () => {
    const src = data();
    const { data: out, dropped } = maskNonPositive(src, [0, 1]);
    expect(dropped).toBe(3); // the cells b=-1, a=0 and b=0; a NaN is a missing value, not a dropped one
    expect(out.values.map((r) => r.map((v) => (Number.isNaN(v) ? "nan" : v)))).toEqual([[5, "nan"], ["nan", 2], [3, "nan"], ["nan", 4]]);
    expect(src.values[1][0]).toBe(0);
  });
  it("the X column (-1) is a value column too, and a column that does not exist is skipped", () => {
    const { data: out, dropped } = maskNonPositive(data(), [-1]);
    expect(dropped).toBe(1);
    expect(Number.isNaN(out.time[0])).toBe(true);
    expect(maskNonPositive(data(), [99])).toMatchObject({ dropped: 0 });
  });
  it("nothing to leave out returns the very same data", () => {
    const clean: DataStruct = { ...data(), time: [1, 2], values: [[1, 2], [3, 4]] };
    expect(maskNonPositive(clean, [0, 1]).data).toBe(clean);
  });
  it("which columns a plot reads", () => {
    expect(valueColumns("qq", 2, [0, 1], [3])).toEqual([2]);
    expect(valueColumns("violin", 2, [0, 1], [3])).toEqual([2, 0, 1]);
    expect(valueColumns("histogram", 2, [0, 1], [3])).toEqual([2, 3]);
  });
});

describe("which axis is the value axis", () => {
  it("by plot kind, and a Q-Q sample on X when turned", () => {
    expect(logKindAxis("violin")).toBe("y");
    expect(logKindAxis("histogram")).toBe("x");
    expect(logKindAxis("qq")).toBe("y");
    expect(logKindAxis("qq", true)).toBe("x");
    expect(logKindAxis("box")).toBeNull();
  });
  it("true only when the page set a log scale there", () => {
    expect(isLogValueAxis("violin", statAxisView({ ...NEUTRAL, yScale: "log" }, "violin"))).toBe(true);
    expect(isLogValueAxis("violin", statAxisView({ ...NEUTRAL, xScale: "log" }, "violin"))).toBe(false);
    expect(isLogValueAxis("violin", null)).toBe(false);
    expect(isLogValueAxis("cdf", statAxisView({ ...NEUTRAL, xScale: "log" }, "cdf"))).toBe(true);
  });
});

describe("the Axes card's grid switch on a statistics plot", () => {
  const fmt = { mode: "auto" as const, digits: 2 };
  it("turns the major grid of both axes on and off, and leaves nothing behind", () => {
    const on = withStatGrid(fmt, true);
    expect(on.grid).toEqual({ major: true, minor: false });
    expect(statGridOn(on, fmt)).toBe(true);
    expect(withStatGrid(on, false)).toEqual(fmt);
    expect(statGridOn(fmt, fmt)).toBe(false);
  });
  it("keeps the minor grid, colour and dash the popup set", () => {
    const own = { ...fmt, grid: { major: true, minor: true, color: "#ff0000", dash: "dash" as const } };
    expect(withStatGrid(own, false).grid).toEqual({ major: false, minor: true, color: "#ff0000", dash: "dash" });
    expect(withStatGrid({ ...fmt, grid: { major: false, minor: true } }, true).grid).toMatchObject({ major: true, minor: true });
  });
  it("is the grid the canvas and the export already draw", () => {
    const view = statAxisView({ ...NEUTRAL, yFmt: withStatGrid(NEUTRAL.yFmt, true) }, "violin")!;
    expect(view.y.grid).toEqual({ major: true, minor: false });
    expect(statAxisView({ ...NEUTRAL, xFmt: withStatGrid(NEUTRAL.xFmt, true) }, "violin")).toBeNull(); // a group axis has no grid lines
  });
});
