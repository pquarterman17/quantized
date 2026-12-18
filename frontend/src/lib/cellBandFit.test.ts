// A cell too small for its frame, numbers and titles leaves out the titles first, then the numbers; a cell that holds everything is untouched.
import { afterEach, describe, expect, it } from "vitest";

import { setTitleMeasurer } from "./axisTitleFit";

import { cellDrops, cellFitStepped, cellTitleEm, withCellFit } from "./cellBandFit";
import { DROP_TICKS, DROP_TITLE } from "./panelBandScale";
import { measuredYAxisSize } from "./uplotAxisSize";

const axes = () => [{ size: 30, labelSize: 30, label: "Field (T)", gap: 5 }, { size: () => 40, labelSize: 30, label: "Moment", gap: 5 }];

describe("cell band fit", () => {
  it("a cell that holds frame, numbers and titles drops nothing and returns the very same options", () => {
    expect(cellDrops(400, 300, 16)).toEqual({ x: 0, y: 0 });
    const o = { axes: axes() };
    expect(withCellFit(true, 400, 300, 16, o)).toBe(o);
    expect(o.axes[0].label).toBe("Field (T)");
  });

  it("titles go first, then the numbers, on each side by its own size", () => {
    const mid = cellDrops(110, 300, 16);
    expect(mid.y).toBe(DROP_TITLE);
    expect(mid.x).toBe(0);
    expect(cellDrops(60, 300, 16).y).toBe(DROP_TITLE | DROP_TICKS);
    expect(cellDrops(400, 70, 16).x & DROP_TICKS).toBe(DROP_TICKS);
  });

  it("applies the drops to the built axes: no title, no numbers, a dropped band takes almost no room", () => {
    const o = withCellFit(true, 60, 70, 16, { axes: axes() });
    const [x, y] = o.axes as { label?: string; size: unknown; values?: unknown }[];
    expect(x.label).toBeUndefined();
    expect(y.label).toBeUndefined();
    expect(x.size).toBe(4);
    expect(y.size).toBe(4);
    expect(typeof y.values).toBe("function");
  });

  it("a title is kept at 400 px when it wraps (3 lines at 70 %), left out only past that; without the option nothing changes", () => {
    expect(cellDrops(400, 300, 16, { x: 60, y: 0 }).x & DROP_TITLE).toBe(0); // #1416: a ~400 px statistics page lost its titles
    expect(cellDrops(400, 300, 16, { x: 250, y: 0 }).x & DROP_TITLE).toBe(DROP_TITLE);
    expect(cellDrops(400, 300, 16, { x: 0, y: 60 }).y & DROP_TITLE).toBe(0);
    expect(cellDrops(400, 300, 16, { x: 0, y: 300 }).y & DROP_TITLE).toBe(DROP_TITLE);
    const o = { axes: axes() };
    expect(withCellFit(false, 60, 60, 16, o)).toBe(o);
  });

  it("a resize rebuilds only when what is dropped changes", () => {
    expect(cellFitStepped(true, 420, 300, 400, 300, 16)).toBe(false);
    expect(cellFitStepped(true, 70, 300, 400, 300, 16)).toBe(true);
    expect(cellFitStepped(false, 70, 300, 400, 300, 16)).toBe(false);
  });
});

describe("a title judged by its measured width, not the glyph estimate", () => {
  afterEach(() => setTitleMeasurer(undefined));
  const long = "x".repeat(100);
  const wide = (em: number) => (_font: string, text: string): number => text.length * 14 * em;

  it("cellTitleEm reads the canvas measurer, and falls back to the estimate where there is no canvas", () => {
    setTitleMeasurer(wide(0.9));
    expect(cellTitleEm(long)).toBeCloseTo(0.9, 6);
    setTitleMeasurer(null);
    expect(cellTitleEm(long)).toBe(0.58);
    expect(cellTitleEm("")).toBe(0.58);
  });

  it("a Y title of wide glyphs is left out of a 300 px cell that the estimate would have kept; narrow glyphs keep a title the estimate dropped", () => {
    const o = () => ({ axes: [{ size: 30, labelSize: 30, label: "t", gap: 5 }, { size: () => 40, labelSize: 30, label: long, gap: 5 }] });
    setTitleMeasurer(null);
    const estimated = withCellFit(true, 400, 300, 16, o()).axes?.[1] as { label?: string };
    expect(estimated.label).toBe(long); // 100 chars x 0.58 estimate: holds
    setTitleMeasurer(wide(1.0));
    const measured = withCellFit(true, 400, 300, 16, o()).axes?.[1] as { label?: string };
    expect(measured.label).toBeUndefined(); // really 1400 px wide: three 70 % lines of a 292 px side cannot hold it
    expect(cellDrops(400, 300, 16, { x: 0, y: 200 }).y & DROP_TITLE).toBe(DROP_TITLE); // the estimate drops 200 chars
    expect(cellDrops(400, 300, 16, { x: 0, y: 200, yEm: 0.3 }).y & DROP_TITLE).toBe(0); // measured narrow: held
  });

  it("the resize test and the build agree: both read the measured width", () => {
    setTitleMeasurer(wide(1.0));
    const t = { x: 0, y: 100, yEm: cellTitleEm(long) };
    expect(cellFitStepped(true, 400, 300, 400, 600, 16, t)).toBe(true); // 300 px drops the title, 600 px keeps it
  });
});

describe("a title that wraps into the cell's narrow frame", () => {
  const yLong = 66; // "Out-of-plane magnetization normalized to saturation value (emu/cm3)"
  const xLong = 63; // "Temperature of the sample stage measured at the cold finger (K)"

  it("a Y title that would wrap into 3 lines is left out of a 151 px cell: its lines would squeeze the frame under MIN_FRAME_PX", () => {
    expect(cellDrops(151, 326, 16, { x: 0, y: yLong }).y & DROP_TITLE).toBe(DROP_TITLE);
    expect(cellDrops(151, 326, 16, { x: 0, y: 8 }).y & DROP_TITLE).toBe(0); // a short one still fits on one line
    expect(cellDrops(400, 326, 16, { x: 0, y: yLong }).y & DROP_TITLE).toBe(0); // and a wide cell keeps the long one
  });

  it("an X title is judged by the frame it runs along, not by the cell: 151 px of cell leave about 60 px of frame", () => {
    expect(cellDrops(151, 326, 16, { x: xLong, y: 0 }).x & DROP_TITLE).toBe(DROP_TITLE);
    expect(cellDrops(400, 326, 16, { x: xLong, y: 0 }).x & DROP_TITLE).toBe(0);
  });

  it("the extra lines of a wrapped X title are taken from the frame's height, so a short cell drops its numbers before it overlaps", () => {
    const tall = cellDrops(400, 300, 16, { x: xLong, y: 0 }).x;
    const short = cellDrops(400, 110, 16, { x: xLong, y: 0 }).x;
    expect(tall).toBe(0);
    expect(short & DROP_TITLE).toBe(DROP_TITLE);
  });
});

describe("a tight Y band", () => {
  it("keeps room for uPlot's tick marks and gap (15 px) and 2 more beside the widest number, at any small font", () => {
    const ctx = { font: "", measureText: () => ({ width: 30 }) };
    const size = measuredYAxisSize(9, "9px mono", 1, true) as (u: unknown, v: string[]) => number;
    expect(size({ ctx }, ["0.00", "2.00"])).toBe(30 + 17);
  });
});

describe("a cell's auto ticks read in full", () => {
  it("swaps the ×10ⁿ formatter for the plain one, so the factor never stands at the X title", async () => {
    const { autoPlainValues, autoTickValues } = await import("./autoTickValues");
    const o = withCellFit(true, 400, 300, 16, { axes: [{ values: autoTickValues }, { values: autoTickValues }] as never[] });
    expect((o.axes as { values: unknown }[]).map((a) => a.values)).toEqual([autoPlainValues, autoPlainValues]);
    const off = withCellFit(false, 400, 300, 16, { axes: [{ values: autoTickValues }] as never[] });
    expect((off.axes as { values: unknown }[])[0].values).toBe(autoTickValues); // NEG: not a cell
  });
});
