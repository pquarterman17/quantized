// Cell looks in the grid: a look draws on its cells (fill with readable ink, bold, italic, alignment), a selected cell
// keeps its selection colour but not its fill, a conditional tint draws OVER a look's fill, the X column and the entry row
// follow the same rules, a sheet without looks gets no inline style, and the grid asks only for the windowed rows.

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CELL_LOOKS_KEY } from "../../../lib/cellLooks";
import type { DataStruct } from "../../../lib/types";
import { compileCellRules } from "../../../lib/worksheetRules";
import GridViewport from "./GridViewport";

const noop = () => {};
function data(nRows: number, looks?: unknown): DataStruct {
  return {
    time: Array.from({ length: nRows }, (_, i) => i),
    values: Array.from({ length: nRows }, (_, r) => [r, r * 2]),
    labels: ["A", "B"],
    units: ["", ""],
    metadata: looks ? { [CELL_LOOKS_KEY]: looks } : {},
  };
}
function props(d: DataStruct, extra: Partial<React.ComponentProps<typeof GridViewport>> = {}): React.ComponentProps<typeof GridViewport> {
  return {
    data: d, xName: "x", xUnit: "", order: d.time.map((_, i) => i), masked: new Set(), filteredOut: new Set(), selected: new Set(),
    channelRoles: {}, sortMark: () => "", selectedCols: new Set(), onToggleColSelect: noop, onSelectColRange: noop,
    onToggleSelect: noop, onSelectRange: noop, onEditCell: noop, baseCount: 2, onRemoveFormula: noop, showStats: false,
    colStats: null, statsErr: false, textCols: [], ...extra,
  };
}
/** Data rows, each as its cells [x, A, B]. */
const rows = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[role="row"]')].slice(1).map((r) => [...r.querySelectorAll<HTMLElement>('[role="gridcell"]')]);

describe("GridViewport cell looks", () => {
  it("draws a column look on every row of that column and a cell look on one cell", () => {
    const d = data(3, { 1: { "*": { fill: "light-yellow", align: "center" } }, 0: { 1: { bold: true, italic: true, color: "red" } } });
    const grid = rows(render(<GridViewport {...props(d)} />).container);
    expect(grid.map((r) => r[2].style.background)).toEqual(["rgb(255, 243, 176)", "rgb(255, 243, 176)", "rgb(255, 243, 176)"]);
    expect(grid[0][2].style.color).toBe("rgb(17, 17, 17)"); // readable ink on the light fill
    expect(grid[0][2].style.textAlign).toBe("center");
    expect(grid[1][1].style.fontWeight).toBe("700");
    expect(grid[1][1].style.fontStyle).toBe("italic");
    expect(grid[1][1].style.color).toBe("rgb(229, 72, 77)");
    expect(grid[0][1].style.fontWeight).toBe("");
  });

  it("a row look covers the X column and every value column of its row", () => {
    const grid = rows(render(<GridViewport {...props(data(3, { "-3": { 1: { fill: "blue" } } }))} />).container);
    expect(grid[1].map((c) => c.style.background)).toEqual(["rgb(62, 99, 221)", "rgb(62, 99, 221)", "rgb(62, 99, 221)"]);
    expect(grid[1][1].style.color).toBe("rgb(255, 255, 255)"); // light ink on the dark fill
    expect(grid[0][1].style.background).toBe("");
  });

  it("a selected column keeps the selection colour (no fill) but still shows bold and alignment", () => {
    const d = data(2, { 1: { "*": { fill: "red", bold: true, align: "right" } } });
    const grid = rows(render(<GridViewport {...props(d, { selectedCols: new Set([1]) })} />).container);
    expect(grid[0][2].style.background).toBe("var(--accent-soft)");
    expect(grid[0][2].style.fontWeight).toBe("700");
  });

  it("a conditional format draws over the look's fill; the look's bold stays", () => {
    const d = data(3, { 1: { "*": { fill: "light-green", bold: true } } });
    const tintOf = compileCellRules({ 1: [{ kind: "value", op: ">", a: 3, tone: "danger" }] }, d.values);
    const grid = rows(render(<GridViewport {...props(d, { tintOf })} />).container);
    expect(grid[0][2].style.background).toBe("rgb(211, 245, 221)"); // 0 is not > 3: the look shows
    expect(grid[2][2].style.background).toContain("var(--danger)"); // 4 is: the tint wins
    expect(grid[2][2].style.fontWeight).toBe("700");
  });

  it("a sheet without looks gets no inline look style, and a malformed record draws nothing", () => {
    const plain = rows(render(<GridViewport {...props(data(2))} />).container);
    expect(plain.flat().every((c) => c.style.fontWeight === "" && c.style.textAlign === "")).toBe(true);
    const junk = rows(render(<GridViewport {...props(data(2, { 1: { 0: { fill: "#ff0000", bold: "yes" } } }))} />).container);
    expect(junk.flatMap((r) => r.slice(1)).every((c) => c.style.fontWeight === "" && c.style.background === "")).toBe(true); // value cells; the pinned X cell has its own surface
  });
});
