// A picture of a graph in the grid (W41), as a merged block is: it reserves its cells, a view that separates them hides it and says so, a
// window that starts inside it still draws it, a block cut at the sheet's end is cut, and a hidden column inside it hides it.

import { render, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CELL_GRAPHS_KEY } from "../../../lib/cellGraphs";
import type { DataStruct } from "../../../lib/types";
import GridViewport from "./GridViewport";
import { useCellMerges } from "./useCellMerges";

const noop = () => {};
function data(nRows: number, spec: string): DataStruct {
  return {
    time: Array.from({ length: nRows }, (_, i) => i),
    values: Array.from({ length: nRows }, (_, r) => [r + 100, r * 7 + 0.25]),
    labels: ["A", "B"],
    units: ["", ""],
    metadata: { [CELL_GRAPHS_KEY]: { 0: { 1: spec } } },
  };
}
function props(d: DataStruct, extra: Partial<React.ComponentProps<typeof GridViewport>> = {}): React.ComponentProps<typeof GridViewport> {
  return {
    data: d, datasetId: "d", xName: "x", xUnit: "", order: d.time.map((_, i) => i), masked: new Set(), filteredOut: new Set(), selected: new Set(),
    channelRoles: {}, sortMark: () => "", selectedCols: new Set(), onToggleColSelect: noop, onSelectColRange: noop,
    onToggleSelect: noop, onSelectRange: noop, onEditCell: noop, baseCount: 2, onRemoveFormula: noop, showStats: false,
    colStats: null, statsErr: false, textCols: [], ...extra,
  };
}
const pictures = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>(".qzk-cellgraph")];

describe("GridViewport graph pictures", () => {
  it("a view sort that separates the block's rows hides the picture, shows every value, and says so", () => {
    const d = data(6, "3x2:w:win-a");
    const { container } = render(<GridViewport {...props(d, { order: [0, 1, 3, 2, 4, 5] })} />);
    expect(pictures(container)).toHaveLength(0);
    expect(container.textContent).toContain("102.0000");
    expect(container.querySelector(".qzk-merge-note")?.textContent).toMatch(/1 graph picture is hidden/);
  });
  it("a hidden column inside the block hides it", () => {
    const { container } = render(<GridViewport {...props(data(6, "2x2:w:win-a"), { hiddenCols: new Set([1]) })} />);
    expect(pictures(container)).toHaveLength(0);
    expect(container.querySelector(".qzk-merge-note")?.textContent).toMatch(/graph picture/);
  });
  it("a block taller than the rest of the sheet is cut at the last row, and a sheet without the key draws nothing", () => {
    const { container } = render(<GridViewport {...props(data(4, "9x1:w:win-a"))} />);
    const rowH = parseFloat(container.querySelectorAll<HTMLElement>('[role="row"]')[1].style.height);
    expect(parseFloat(pictures(container)[0].style.height)).toBe(3 * rowH); // rows 1..3
    const none = render(<GridViewport {...props({ ...data(4, "9x1:w:win-a"), metadata: {} })} />);
    expect(pictures(none.container)).toHaveLength(0);
  });
  it("a window that starts inside a tall block is drawn by its first rendered row, with the rest of the height", () => {
    const d = data(400, "200x2:w:win-a");
    const order = d.time.map((_, i) => i);
    const base = { metadata: d.metadata, order, hiddenRows: new Set<number>(), hiddenCols: new Set<number>(), textBetween: () => false, renderedCols: [-1, 0, 1], pinned: new Set<number>(), widthOf: () => 100, rowHeight: 20, sheetRows: 400, sheetCols: 2 };
    const { result } = renderHook(() => useCellMerges({ ...base, firstPos: 100 }));
    expect(result.current.of(50, 50, 0)).toEqual({ covered: true });
    expect(result.current.of(100, 100, 0)?.box).toMatchObject({ row: 1, col: 0, picture: { row: 1, col: 0 }, height: (200 - 100 + 1) * 20, width: 200 });
    expect(result.current.of(101, 101, 0)?.box).toBeUndefined();
    expect(result.current.of(0, 0, 0)).toBeUndefined(); // above the block
    expect(result.current.hiddenPictures).toBe(0);
  });
});
