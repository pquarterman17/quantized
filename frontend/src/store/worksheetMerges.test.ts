// The merged-cells commands through the real store: one undo step each, the data untouched, refusals say why.

import { beforeEach, describe, expect, it } from "vitest";

import { CELL_MERGES_KEY, blocksOf, mergesOf } from "../lib/cellMerges";
import { sortWorksheetRows } from "./sortRows";
import { useApp } from "./useApp";
import { mergeCells, mergeEqualNeighbours, unmergeCells } from "./worksheetMerges";

const grp = [1, 1, 1, 2, 2, 3];
beforeEach(() => {
  useApp.setState({
    datasets: [{ id: "d1", name: "s.csv", data: { time: [0, 1, 2, 3, 4, 5], values: grp.map((g, r) => [g, r]), labels: ["G", "V"], units: ["", ""], metadata: {} } }],
    activeId: "d1",
    history: [],
  });
});
const ds = () => useApp.getState().datasets[0];
const blocks = () => blocksOf(mergesOf(ds().data.metadata)).map((b) => [b.c0, b.c1, b.r0, b.r1, b.whole]);

describe("worksheet merges", () => {
  it("merge, unmerge: one undo step each; the values never change", () => {
    const values = JSON.stringify(ds().data.values);
    expect(mergeCells("d1", [0, 1], [1, 2])).toBe(1);
    expect(blocks()).toEqual([[0, 1, 1, 2, true]]);
    expect(useApp.getState().history).toHaveLength(1);
    expect(unmergeCells("d1", [1], [2])).toBe(1);
    expect(ds().data.metadata?.[CELL_MERGES_KEY]).toBeUndefined();
    useApp.getState().undo();
    expect(blocks()).toEqual([[0, 1, 1, 2, true]]);
    useApp.getState().undo();
    expect(ds().data.metadata?.[CELL_MERGES_KEY]).toBeUndefined();
    expect(JSON.stringify(ds().data.values)).toBe(values);
  });
  it("merge equal neighbours makes a block per run of 2 or more", () => {
    expect(mergeEqualNeighbours("d1", 0)).toBe(2);
    expect(blocks()).toEqual([[0, 0, 0, 2, true], [0, 0, 3, 4, true]]);
    expect(useApp.getState().history).toHaveLength(1);
  });
  it("a data sort carries the cells with their rows, and a block it separates is broken, not moved", () => {
    mergeCells("d1", [0], [0, 1]);
    sortWorksheetRows("d1", 1, -1); // V descending: rows reverse
    expect(blocks().every((b) => b[4] === true)).toBe(true); // rows 4,5 are still next to each other
    expect(blocks()[0].slice(2, 4)).toEqual([4, 5]);
    useApp.setState((st) => ({ datasets: st.datasets.map((d) => ({ ...d, data: { ...d.data, metadata: {} } })) }));
    mergeCells("d1", [0], [1, 2]);
    sortWorksheetRows("d1", 1, -1); // rows 1 and 2 land at positions 4 and 3: still adjacent, reversed
    expect(blocks().every((b) => b[4] === true)).toBe(true);
    mergeCells("d1", [0], [0, 1]);
    sortWorksheetRows("d1", 0, 1); // G ascending separates what had been rows 0 and 1 (G 3 and 2): the block is broken, never moved
    expect(blocks().filter((b) => b[4] === true)).toHaveLength(0);
  });
  it("refuses on a one-cell selection with a status and no history entry", () => {
    expect(mergeCells("d1", [0], [1])).toBe(0);
    expect(useApp.getState().history).toHaveLength(0);
    expect(useApp.getState().status).toMatch(/not merged/);
  });
});
