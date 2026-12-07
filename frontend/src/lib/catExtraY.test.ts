// A category axis on Y3 and further axes (item 54, P6): the payload stage, the Axis popup's Category choice, the request's `y_axes[].cat`, and
// that Y2's category keeps working beside a Y3 axis (the screen used to turn it off).

import { describe, expect, it } from "vitest";

import { extraCatSpec, withAxisCategories } from "./catExtraY";
import { exportExtraYAxes } from "./multiYWire";
import { extraAxisPatch } from "./multiYCommands";
import { newExtraYAxis } from "./multiY";
import type { PlotPayload } from "./plotdata";
import type { Dataset, DataStruct } from "./types";

const N = Number.NaN;
const auto = { mode: "auto" as const, digits: 2 };
// 0: left numbers, 1: Y2 numbers, 2: Y3 text (codes), 3: Y3-less numbers picked as Category on Y4
const d = (): DataStruct => ({
  time: [1, 2, 3, 4],
  values: [[10, 5, 0, 100], [20, 7, 1, 300], [30, 5, 2, N], [40, 9, 0, 100]],
  labels: ["L", "Y2", "Word", "Num"],
  units: ["", "", "", ""],
  metadata: {},
  cat_levels: { 2: ["b", "a", "10"] },
  level_order: { 2: [1, 0, 2] },
});
const col = (c: number) => d().values.map((r) => r[c]);
const raw = (): PlotPayload =>
  ({
    data: [d().time, col(0), col(1), col(2), col(3)],
    series: [0, 1, 2, 3].map((i) => ({ label: `s${i}`, unit: "", axis: i === 1 ? 1 : 0 })),
    xLabel: "x", xUnit: "",
  }) as unknown as PlotPayload;
const rows = (p: PlotPayload) => p.data as unknown as (number | null)[][];
const channels = [0, 1, 2, 3];

describe("category Y3 on the screen payload", () => {
  const yAxes = [{ ...newExtraYAxis() }, { ...newExtraYAxis(), fmt: { ...auto, category: true as const } }];
  const extra = extraCatSpec(yAxes, { 2: 3, 3: 4 });

  it("a text column on Y3 names its levels, a picked numeric Y4 names its own, and Y1 keeps its numbers", () => {
    const out = withAxisCategories(raw(), d(), null, "continuous" as never, channels, { y2Keys: [1], y: false, y2: false, extra });
    expect(out.extraCategories).toEqual({ 3: ["a", "b", "10"], 4: ["100", "300"] });
    expect(rows(out)[3]).toEqual([1, 0, 2, 1]); // codes 0, 1, 2, 0 at the levels' positions
    expect(rows(out)[4]).toEqual([0, 1, null, 0]);
    expect(rows(out)[1]).toEqual(col(0)); // Y1
    expect(rows(out)[2]).toEqual(col(1)); // Y2: numbers
    expect(out.series.map((s) => s.axis)).toEqual([0, 1, 2, 3]); // tagged by channel, as the canvas tags them later
    expect(out.yCategories).toBeUndefined();
  });

  it("Y2's category survives a Y3 axis, and the left axis' levels are its own columns'", () => {
    const out = withAxisCategories(raw(), d(), null, "continuous" as never, channels, { y2Keys: [1], y: true, y2: true, extra });
    expect(out.y2Categories).toEqual(["5", "7", "9"]);
    expect(rows(out)[2]).toEqual([0, 1, 0, 2]);
    expect(out.yCategories).toEqual(["10", "20", "30", "40"]); // Y3 and Y4 columns are not Y1's
    expect(rows(out)[1]).toEqual([0, 1, 2, 3]);
    expect(rows(out)[3]).toEqual([1, 0, 2, 1]);
  });

  it("an axis that does not exist (an orphan) stays on Y1, and no Y3+ axis changes nothing", () => {
    expect(extraCatSpec(yAxes, { 2: 5 })).toBeNull();
    const p = raw();
    expect(withAxisCategories(p, d(), null, "continuous" as never, channels, { y2Keys: [1], y: false, y2: false, extra: null })).toBe(p);
  });

  it("an axis that follows Y1's format is never a category axis on its own (a numeric column)", () => {
    const e = extraCatSpec([newExtraYAxis()], { 3: 3 });
    expect(withAxisCategories(raw(), d(), null, "continuous" as never, channels, { y2Keys: [1], y: false, y2: false, extra: e }).extraCategories).toBeUndefined();
  });
});

describe("the Axis popup's Category choice for Y3+", () => {
  it("sets and clears fmt.category", () => {
    const a = newExtraYAxis();
    const patch = extraAxisPatch(a, { label: "", scale: "Category", min: "", max: "", step: "", format: "Same as Y1", digits: 2, color: "" });
    expect(patch).toMatchObject({ scale: "linear", fmt: { category: true } });
    const back = extraAxisPatch({ ...a, ...(patch as object) }, { label: "", scale: "Linear", min: "", max: "", step: "", format: "Same as Y1", digits: 2, color: "" });
    expect(back).toMatchObject({ scale: "linear", fmt: null });
  });
});

describe("category Y3 on the export request", () => {
  const live = { id: "d", name: "d", data: d() } as Dataset;
  const view = (category: boolean) => ({
    yAxes: [{ ...newExtraYAxis(), fmt: category ? { ...auto, category: true as const } : null }],
    yAxisOf: { 2: 3 }, yScale: "linear" as const, yFmt: auto, seriesLabels: {},
  });

  it("y_axes[].cat carries the levels of a text or picked column, none for a plain numeric one", () => {
    const out = exportExtraYAxes(view(false), [0, 2], d(), false, live);
    expect(out.wire?.[0].cat).toEqual({ values: [1, 0, 2], labels: ["a", "b", "10"] }); // a text column
    const num = exportExtraYAxes({ ...view(false), yAxisOf: { 3: 3 } }, [0, 3], d(), false, live);
    expect(num.wire?.[0].cat).toBeUndefined();
    const picked = exportExtraYAxes({ ...view(true), yAxisOf: { 3: 3 } }, [0, 3], d(), false, live);
    expect(picked.wire?.[0].cat).toEqual({ values: [100, 300], labels: ["100", "300"] });
  });
});
