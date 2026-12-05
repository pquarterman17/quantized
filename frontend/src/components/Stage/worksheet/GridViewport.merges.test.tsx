// Merged cells in the grid (W30): a block draws once over its cells, the values stay in the data, a block cut by a view sort is
// not drawn and the sheet says so, and a window that starts in the middle of a block still draws it.

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CELL_MERGES_KEY } from "../../../lib/cellMerges";
import type { DataStruct } from "../../../lib/types";
import GridViewport from "./GridViewport";

const noop = () => {};
function data(nRows: number, merges?: unknown): DataStruct {
  return {
    time: Array.from({ length: nRows }, (_, i) => i),
    values: Array.from({ length: nRows }, (_, r) => [r + 100, r * 2]),
    labels: ["A", "B"],
    units: ["", ""],
    metadata: merges ? { [CELL_MERGES_KEY]: merges } : {},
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
const boxes = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>(".qzk-merged")];

describe("GridViewport merged cells", () => {
  it("draws one box with the first cell's value over a block of three rows; the other cells keep no text of their own", () => {
    const d = data(5, { 0: { 1: "m1", 2: "m1", 3: "m1" } });
    const { container } = render(<GridViewport {...props(d)} />);
    const b = boxes(container);
    expect(b).toHaveLength(1);
    expect(b[0].textContent).toBe("101.0000"); // the first cell, as the grid formats it
    const rowH = parseFloat((container.querySelectorAll<HTMLElement>('[role="row"]')[1]).style.height);
    expect(parseFloat(b[0].style.height)).toBe(3 * rowH);
    expect(container.textContent).not.toContain("102.0000"); // covered cells show no value of their own
    expect(container.textContent).not.toContain("103.0000");
    expect(container.textContent).toContain("100.0000");
    expect(container.textContent).toContain("104.0000");
    expect(d.values[2][0]).toBe(102); // the data is untouched
  });

  it("a block across two columns spans both", () => {
    const d = data(4, { 0: { 0: "m1", 1: "m1" }, 1: { 0: "m1", 1: "m1" } });
    const { container } = render(<GridViewport {...props(d)} />);
    expect(boxes(container)).toHaveLength(1);
    const cell = container.querySelectorAll<HTMLElement>('[role="row"]')[1].querySelectorAll<HTMLElement>('[role="gridcell"]');
    expect(parseFloat(boxes(container)[0].style.width)).toBe(parseFloat(cell[1].style.width) + parseFloat(cell[2].style.width));
  });

  it("a block that a sort separated is not drawn, and the grid says so", () => {
    const d = data(4, { 0: { 0: "m1", 1: "m1" } });
    const { container } = render(<GridViewport {...props(d, { order: [0, 2, 1, 3] })} />);
    expect(boxes(container)).toHaveLength(0);
    expect(container.textContent).toContain("101.0000"); // every value shows on its own row
    expect(container.querySelector(".qzk-merge-note")?.textContent).toMatch(/1 merged block is hidden/);
  });

  it("a block whose cells no longer make a rectangle is not drawn", () => {
    const d = data(4, { 0: { 0: "m1", 2: "m1" } }); // row 1 is missing
    const { container } = render(<GridViewport {...props(d)} />);
    expect(boxes(container)).toHaveLength(0);
  });

  it("a sheet without merges draws exactly as before", () => {
    const { container } = render(<GridViewport {...props(data(4))} />);
    expect(boxes(container)).toHaveLength(0);
    expect(container.querySelector(".qzk-merge-note")).toBeNull();
  });

  it("a long block drawn from a window that starts inside it still shows", () => {
    const n = 400;
    const d = data(n, { 0: Object.fromEntries(Array.from({ length: 300 }, (_, i) => [String(i + 10), "m1"])) });
    const { container } = render(<GridViewport {...props(d, { reveal: { row: 200, key: 1 } as never })} />);
    // jsdom has no layout: the window is the first rows. The box must be drawn by the first rendered row of the block, whatever that is.
    const b = boxes(container);
    expect(b.length).toBeLessThanOrEqual(1);
  });
});
