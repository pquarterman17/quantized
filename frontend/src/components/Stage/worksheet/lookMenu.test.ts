// The Look entries: what they offer, what they act on, and when they refuse.

import { beforeEach, describe, expect, it } from "vitest";

import { looksOf, resolveLook } from "../../../lib/cellLooks";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import type { ContextMenuItem } from "../../overlays/ContextMenu";
import { lookItems } from "./lookMenu";
import { lookTargetOf } from "./lookScope";

const sheet = (extra: Partial<Dataset> = {}): Dataset => ({
  id: "s",
  name: "s",
  data: { time: [1, 2, 3], values: [[1, 2], [3, 4], [5, 6]], labels: ["A", "B"], units: ["", ""], metadata: {} },
  ...extra,
});
const body = (items: ContextMenuItem[]): ContextMenuItem[] => {
  const top = items[0];
  if (!top || !("submenu" in top)) throw new Error("no Look submenu");
  return top.submenu;
};
const named = (items: ContextMenuItem[], label: string) => items.find((i) => "label" in i && i.label === label) as Extract<ContextMenuItem, { run: () => void }>;
const ds = () => useApp.getState().datasets[0];

beforeEach(() => useApp.setState({ datasets: [sheet()], activeId: "s", history: [], future: [], status: "" }));

describe("lookItems", () => {
  it("offers nothing without a selection", () => expect(lookItems(sheet(), null, {})).toEqual([]));

  it("a swatch fills the target's columns, Bold toggles on then off, and Clear look removes it", () => {
    const target = { kind: "cols", cols: [0, 1] } as const;
    const swatches = body(lookItems(ds(), target, {})).find((i) => "swatches" in i) as { swatches: { key: string; run: () => void }[] };
    swatches.swatches.find((s) => s.key === "fill-light-red")!.run();
    expect(resolveLook(looksOf(ds().data.metadata), 2, 1)).toEqual({ fill: "light-red" });
    named(body(lookItems(ds(), target, looksOf(ds().data.metadata))), "Bold").run();
    expect(resolveLook(looksOf(ds().data.metadata), 0, 0)).toEqual({ fill: "light-red", bold: true });
    const again = named(body(lookItems(ds(), target, looksOf(ds().data.metadata))), "Bold");
    expect(again.checked).toBe(true);
    again.run();
    expect(resolveLook(looksOf(ds().data.metadata), 0, 0)).toEqual({ fill: "light-red" });
    named(body(lookItems(ds(), target, looksOf(ds().data.metadata))), "Clear look").run();
    expect(useApp.getState().history).toHaveLength(4);
    expect(looksOf(ds().data.metadata)).toEqual({});
  });

  it("alignment acts on rows when the target is rows", () => {
    named(body(lookItems(ds(), { kind: "rows", rows: [1] }, {})), "Align centre").run();
    expect(resolveLook(looksOf(ds().data.metadata), 1, 0)).toEqual({ align: "center" });
    expect(resolveLook(looksOf(ds().data.metadata), 0, 0)).toBeUndefined();
  });

  it("is disabled on a re-derived sheet, with the reason", () => {
    const top = lookItems(sheet({ derivedFrom: { sourceId: "x", steps: [] } as never }), { kind: "cols", cols: [0] }, {})[0];
    expect("disabled" in top && top.disabled).toBe(true);
    expect("title" in top && top.title).toBeTruthy();
  });
});

describe("lookTargetOf: what a click acts on", () => {
  const base = { order: [0, 1, 2], hidden: new Set<number>(), selectedRows: new Set<number>(), selectedCols: new Set<number>(), rowCount: 3, colCount: 2 };
  const range = (r0: number, c0: number, r1: number, c1: number) => ({ anchor: { pos: r0, col: c0 }, focus: { pos: r1, col: c1 } });

  it("a block is cells; a block spanning every row is columns, and every column is rows", () => {
    expect(lookTargetOf({ ...base, range: range(0, 0, 1, 1) })).toEqual({ kind: "cells", cols: [0, 1], rows: [0, 1] });
    expect(lookTargetOf({ ...base, range: range(0, 0, 2, 1) })).toEqual({ kind: "cols", cols: [0, 1] });
    expect(lookTargetOf({ ...base, range: range(1, -1, 1, 1) })).toEqual({ kind: "rows", rows: [1] });
  });

  it("selected rows or columns without a cursor block; nothing selected is no target", () => {
    expect(lookTargetOf({ ...base, range: null, selectedRows: new Set([2]) })).toEqual({ kind: "rows", rows: [2] });
    expect(lookTargetOf({ ...base, range: null, selectedCols: new Set([1]) })).toEqual({ kind: "cols", cols: [1] });
    expect(lookTargetOf({ ...base, range: null })).toBeNull();
  });
});
