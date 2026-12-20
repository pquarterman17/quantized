// Which panel of a multi-panel view each graph layer belongs to (lib/layerPanels): the table follows its recorded fit curve, never its
// place in the list; the other kinds follow the rectangle; what has no panel is left out with a reason.
import { afterEach, describe, expect, it } from "vitest";

import type { GraphLayer, LayerAt, TableOwner } from "./graphLayers";
import type { LinkedCurve } from "./types";
import { leftOutNote, planLayers, type ViewPanels } from "./layerPanels";

/** Test stand-in for a table layer's saved `owner`: remember it by id, and the builders below put it on the layer. */
const owned = new Map<string, TableOwner>();
const rememberTableOwner = (id: string, o: TableOwner): void => void owned.set(id, o);
const resetTableOwners = (): void => owned.clear();
const ownerOf = (id: string): { curves?: LinkedCurve[] } => {
  const o = owned.get(id);
  return o ? { curves: [{ datasetId: o.datasetId, xKey: null, yKey: o.yKey, label: "" }] } : {};
};

const table = (id: string, at: LayerAt = [0.6, 0.1, 0.3, 0.2], auto = true): GraphLayer => ({ id, kind: "table", at, rows: [["a", "b"]], header: true, ...(auto ? { auto: true as const } : {}), ...ownerOf(id) });
const inset = (id: string, at: LayerAt): GraphLayer => ({
  id, kind: "inset", at, curves: [], mark: "line",
  x: { lim: null, scale: "linear", label: "", step: null }, y: { lim: null, scale: "linear", label: "", step: null },
});
const image = (id: string, at: LayerAt): GraphLayer => ({ id, kind: "image", at, src: "data:image/png;base64,iVBORw0KGgo=", name: "i" });

afterEach(resetTableOwners);

const stack: ViewPanels = { kind: "stack", datasetId: "d1", channels: [4, 7, 9] };

describe("a results table", () => {
  it("belongs to the stack panel of the channel its fit curve was made for, wherever it is in the list", () => {
    rememberTableOwner("t1", { datasetId: "d1", yKey: 9 });
    rememberTableOwner("t2", { datasetId: "d1", yKey: 4 });
    const plan = planLayers([table("t1"), inset("i", [0.08, 0.04, 0.2, 0.2]), table("t2")], stack);
    expect(plan.placed.map((p) => [p.layer.id, p.panel])).toEqual([["t1", 2], ["i", 0], ["t2", 0]]);
    expect(plan.leftOut).toEqual([]);
  });

  it("keeps its own place in its panel: the plan never rewrites a table's `at`", () => {
    rememberTableOwner("t1", { datasetId: "d1", yKey: 7 });
    const at: LayerAt = [0.31, 0.12, 0.4, 0.3];
    expect(planLayers([table("t1", at, false)], stack).placed[0]!.layer.at).toEqual(at);
  });

  it("with no recorded owner is left out of a stack, never put on the first or last panel", () => {
    const plan = planLayers([table("t1")], stack);
    expect(plan.placed).toEqual([]);
    expect(plan.leftOut[0]!.why).toMatch(/fit is not recorded/);
  });

  it("whose curve is of another dataset or a channel the stack does not plot is left out", () => {
    rememberTableOwner("a", { datasetId: "other", yKey: 4 });
    rememberTableOwner("b", { datasetId: "d1", yKey: 5 });
    const plan = planLayers([table("a"), table("b")], stack);
    expect(plan.placed).toEqual([]);
    expect(plan.leftOut).toHaveLength(2);
  });

  it("stands on the LAST segment of an x-break row, owner or not", () => {
    expect(planLayers([table("t1")], { kind: "break", count: 3 }).placed.map((p) => p.panel)).toEqual([2]);
  });

  it("is left out of a facet grid: no panel holds the fitted curve", () => {
    rememberTableOwner("t1", { datasetId: "d1", yKey: 4 });
    const plan = planLayers([table("t1")], { kind: "facet", count: 4 });
    expect(plan.leftOut[0]!.why).toMatch(/facet grid/);
  });

  it("belongs to the one page panel that plots its dataset and channel, and to none when two do", () => {
    const panels = [
      { datasetId: "d1", yKeys: [1], row: 0, col: 0 },
      { datasetId: "d1", yKeys: [2], row: 0, col: 1 },
      { datasetId: "d2", yKeys: [2], row: 1, col: 0 },
    ];
    rememberTableOwner("t1", { datasetId: "d1", yKey: 2 });
    expect(planLayers([table("t1")], { kind: "grid", panels, free: true }).placed.map((p) => p.panel)).toEqual([1]);
    const twice = [...panels, { datasetId: "d1", yKeys: [2], row: 1, col: 1 }];
    expect(planLayers([table("t1")], { kind: "grid", panels: twice, free: true }).leftOut[0]!.why).toMatch(/more than one/);
  });
});

describe("an inset graph or an image", () => {
  it("goes to the panel that holds its whole rectangle, re-expressed in that panel", () => {
    const plan = planLayers([image("i", [0.1, 0.4, 0.2, 0.2])], stack); // the middle band: 1/3 .. 2/3
    expect(plan.placed[0]!.panel).toBe(1);
    const [l, t, w, h] = plan.placed[0]!.layer.at;
    expect([l, t, w, h].map((v) => Number(v.toFixed(4)))).toEqual([0.1, 0.2, 0.2, 0.6]);
  });

  it("across two panels is left out and says so", () => {
    const plan = planLayers([image("i", [0.1, 0.25, 0.2, 0.2])], stack);
    expect(plan.placed).toEqual([]);
    expect(plan.leftOut[0]!.why).toBe("it spans more than one panel");
  });

  it("on an x-break row is cut into the segments: one inside a segment is drawn, one over the seam is left out", () => {
    const row: ViewPanels = { kind: "break", count: 2 };
    expect(planLayers([image("a", [0.1, 0.1, 0.3, 0.3])], row).placed.map((p) => p.panel)).toEqual([0]);
    expect(planLayers([image("b", [0.4, 0.1, 0.3, 0.3])], row).leftOut).toHaveLength(1);
  });

  it("on a row shared out by the segments' x spans follows them: a narrow segment holds less", () => {
    const row: ViewPanels = { kind: "break", count: 2, spans: [1, 4] }; // 20 % | 80 %
    expect(planLayers([image("a", [0.1, 0.1, 0.3, 0.3])], row).leftOut[0]!.why).toBe("it spans more than one panel");
    const b = planLayers([image("b", [0.3, 0.1, 0.3, 0.3])], row);
    expect(b.placed.map((p) => p.panel)).toEqual([1]);
    expect(b.placed[0]!.layer.at[0]).toBeCloseTo(0.125, 6);
  });

  it("in a facet grid goes to its cell (columns = ceil(sqrt(n)))", () => {
    const grid: ViewPanels = { kind: "facet", count: 5 }; // 3 columns x 2 rows
    expect(planLayers([image("a", [0.4, 0.55, 0.2, 0.2])], grid).placed.map((p) => p.panel)).toEqual([4]);
  });

  it("needs room for its tick labels inside the panel: too near the panel's left or bottom edge is left out", () => {
    const row: ViewPanels = { kind: "break", count: 2 };
    expect(planLayers([inset("a", [0.01, 0.1, 0.3, 0.3])], row).leftOut[0]!.why).toMatch(/tick labels/);
    expect(planLayers([inset("b", [0.08, 0.1, 0.3, 0.3])], row).placed).toHaveLength(1);
    expect(planLayers([inset("s", [0.08, 0.1, 0.1, 0.3])], row).leftOut[0]!.why).toBe("it is too small to draw in this view");
    expect(planLayers([inset("c", [0.08, 0.66, 0.3, 0.3])], row).leftOut[0]!.why).toMatch(/tick labels/);
    expect(planLayers([image("d", [0.01, 0.66, 0.2, 0.3])], row).placed).toHaveLength(1); // an image has none
  });

  it("on a page whose panels sit at free positions is left out; a table still has its panel", () => {
    rememberTableOwner("t", { datasetId: "d1", yKey: 1 });
    const free: ViewPanels = { kind: "grid", free: true, panels: [{ datasetId: "d1", yKeys: [1], row: 0, col: 0 }] };
    const plan = planLayers([image("i", [0.1, 0.1, 0.2, 0.2]), table("t")], free);
    expect(plan.placed.map((p) => p.layer.id)).toEqual(["t"]);
    expect(plan.leftOut[0]!.why).toMatch(/free page positions/);
  });
});

describe("leftOutNote", () => {
  it("is null when nothing is left out, so a plot without layers says nothing", () => {
    expect(leftOutNote({ placed: [], leftOut: [] })).toBeNull();
    expect(leftOutNote({ placed: [], leftOut: [] }, [[0, "note"], [0, "shape"]])).toBeNull();
  });

  it("names each layer's kind and reason, and counts the notes and shapes the view cannot place", () => {
    const plan = planLayers([table("t"), image("i", [0.1, 0.25, 0.2, 0.2])], stack);
    const note = leftOutNote(plan, [[2, "note"], [1, "shape"]])!;
    expect(note).toMatch(/^Not drawn in this view: results table \(.*\); image \(it spans more than one panel\); 2 notes \(.*\); 1 shape \(/);
  });
});
