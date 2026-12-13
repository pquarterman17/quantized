// A cell too small for its frame, numbers and titles leaves out the titles first, then the numbers; a cell that holds everything is untouched.
import { describe, expect, it } from "vitest";

import { cellDrops, cellFitStepped, withCellFit } from "./cellBandFit";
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

describe("a tight Y band", () => {
  it("keeps room for uPlot's tick marks and gap (15 px) and 2 more beside the widest number, at any small font", () => {
    const ctx = { font: "", measureText: () => ({ width: 30 }) };
    const size = measuredYAxisSize(9, "9px mono", 1, true) as (u: unknown, v: string[]) => number;
    expect(size({ ctx }, ["0.00", "2.00"])).toBe(30 + 17);
  });
});
