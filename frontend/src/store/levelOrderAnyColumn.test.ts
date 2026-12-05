// W17: a level order can be set on a number column with few distinct values and on a text column (Set as category), and every
// reader that lists levels obeys it.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { categoryLevels } from "../lib/categorical";
import { catLevels } from "../lib/catLevels";
import { categoryFromText } from "../lib/categoryFromText";
import { applyGroupSplit } from "../lib/plotGroupSplit";
import { canOrderLevels, ORDERABLE_MAX } from "../lib/levelOrderEligible";
import { categoryLevels as barLevels } from "../lib/barlayout";
import type { Dataset } from "../lib/types";
import { useLevelOrder } from "./levelOrder";
import { convertTextColumnToCategory } from "./textColumnToCategory";
import { useApp } from "./useApp";

vi.mock("./toasts", () => ({ toast: vi.fn() }));

const doses = [10, 1, 100, 10, 1, 100];
function dataset(over: Partial<Dataset["data"]> = {}): Dataset {
  return {
    id: "d1",
    name: "doses.csv",
    data: { time: [0, 1, 2, 3, 4, 5], values: doses.map((v, r) => [v, r]), labels: ["Dose", "Signal"], units: ["", ""], metadata: {}, ...over },
  };
}
const active = () => useApp.getState().datasets[0];

beforeEach(() => {
  useApp.setState({ datasets: [dataset()], activeId: "d1", history: [] });
  useLevelOrder.setState({ open: false, datasetId: null, channel: null, openLabel: null, draft: [] });
});

describe("a number column with few distinct values", () => {
  it("is orderable; a measurement column and a constant column are not", () => {
    const d = dataset().data;
    expect(canOrderLevels(d, 0)).toBe(true);
    expect(canOrderLevels(d, 1)).toBe(true); // 6 distinct values
    const many = Array.from({ length: ORDERABLE_MAX + 1 }, (_, i) => [i]);
    expect(canOrderLevels({ ...d, time: many.map((_, i) => i), values: many, labels: ["m"], units: [""] }, 0)).toBe(false);
    expect(canOrderLevels({ ...d, values: doses.map(() => [5, 1]) }, 0)).toBe(false);
  });

  it("the committed order is one undo step and every reader obeys it", () => {
    useLevelOrder.getState().openLevelOrder("d1", 0);
    expect(useLevelOrder.getState().open).toBe(true);
    expect(useLevelOrder.getState().draft).toEqual([1, 10, 100]);
    useLevelOrder.getState().moveDown(1);
    useLevelOrder.getState().moveDown(1); // 10, 100, 1
    expect(useLevelOrder.getState().commit()).toBe(true);
    expect(useApp.getState().history).toHaveLength(1);
    const d = active().data;
    expect(d.level_order).toEqual({ 0: [10, 100, 1] });
    // the readers that list levels
    expect(categoryLevels(d, 0)).toEqual([10, 100, 1]); // statistics, filters, tables, Fit Y by X, facets
    expect(barLevels(d, 0)).toEqual([10, 100, 1]); // bar, box, violin slots
    expect(catLevels(d, [0], true)?.levels).toEqual([10, 100, 1]); // a category axis (screen and export request)
    expect(catLevels(d, [0], true)?.labels).toEqual(["10", "100", "1"]);
    // grouped curves: the live plot's series order
    const payload = { data: [[0, 1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6]], series: [{ label: "Signal" }] } as never;
    const split = applyGroupSplit(payload, doses, "Dose", (c) => String(c), d.level_order?.[0]);
    expect((split as { series: { label: string }[] }).series.map((s) => s.label)).toEqual(["Signal (Dose=10)", "Signal (Dose=100)", "Signal (Dose=1)"]);
    useApp.getState().undo();
    expect(active().data.level_order).toBeUndefined();
  });

  it("an order back to ascending is deleted, not stored", () => {
    useLevelOrder.getState().openLevelOrder("d1", 0);
    useLevelOrder.getState().moveDown(1);
    useLevelOrder.getState().moveUp(1);
    expect(useLevelOrder.getState().commit()).toBe(true);
    expect(active().data.level_order).toBeUndefined();
  });
});

describe("categoryFromText", () => {
  const cells = ["b10", "a", "b2", "", "a", null];
  it("alphabetical reads numbers as numbers, blanks are missing", () => {
    const r = categoryFromText(cells, "alphabetical");
    expect(r.levels).toEqual(["a", "b2", "b10"]);
    expect(r.codes).toEqual([2, 0, 1, NaN, 0, NaN]);
  });
  it("appearance keeps the row order", () => {
    expect(categoryFromText(cells, "appearance").levels).toEqual(["b10", "a", "b2"]);
  });
});

describe("Set as category on a text column", () => {
  const withText = (): Dataset => dataset({ metadata: { text_columns: { Group: ["low", "high", "mid", "low", "high", "mid"], Note: ["x", "y", "z", "x", "y", "z"] } } });
  beforeEach(() => useApp.setState({ datasets: [withText()], history: [] }));

  it("makes a category channel of the same name in one undo step, and the text goes with it", () => {
    expect(convertTextColumnToCategory("d1", "Group", "appearance")).toBe(2);
    const d = active().data;
    expect(d.labels).toEqual(["Dose", "Signal", "Group"]);
    expect(d.cat_levels).toEqual({ 2: ["low", "high", "mid"] });
    expect(d.values.map((r) => r[2])).toEqual([0, 1, 2, 0, 1, 2]);
    expect(Object.keys(d.metadata?.["text_columns"] as object)).toEqual(["Note"]);
    expect(useApp.getState().history).toHaveLength(1);
    // it can be ordered at once
    expect(canOrderLevels(d, 2)).toBe(true);
    useLevelOrder.getState().openLevelOrder("d1", 2);
    useLevelOrder.getState().sortByLabel();
    expect(useLevelOrder.getState().commit()).toBe(true);
    expect(categoryLevels(active().data, 2).map((c) => active().data.cat_levels?.[2]?.[c])).toEqual(["high", "low", "mid"]);
    useApp.getState().undo();
    useApp.getState().undo();
    expect(active().data.labels).toEqual(["Dose", "Signal"]);
    expect((active().data.metadata?.["text_columns"] as Record<string, string[]>)["Group"]).toHaveLength(6);
    expect(active().data.cat_levels).toBeUndefined();
  });

  it("refuses a text column that is gone or empty, writing nothing", () => {
    expect(convertTextColumnToCategory("d1", "Nope", "alphabetical")).toBeNull();
    useApp.setState({ datasets: [dataset({ metadata: { text_columns: { Blank: ["", "", "", "", "", ""] } } })], history: [] });
    expect(convertTextColumnToCategory("d1", "Blank", "alphabetical")).toBeNull();
    expect(useApp.getState().history).toHaveLength(0);
  });
});
