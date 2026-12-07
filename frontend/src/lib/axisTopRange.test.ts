// A typed From / To for the top X axis (item 54): solved into factor and shift from the bottom limits (lib/axisTopDraft.ts); nothing new is saved.

import { describe, expect, it } from "vitest";

import { axisDraft, axisDraftErrors, axisPatch } from "./axisDialogModel";
import type { AxisFormat } from "./axisFormat";
import { topTicks } from "./axisTop";
import { topRangeFit } from "./axisTopDraft";
import { defaultPlotView } from "./plotview";

describe("a typed top range", () => {
  const typed = { topFrom: "100", topTo: "300", from: "0", to: "10", scale: "linear" };

  it("is solved into factor and shift from the bottom limits, and nothing else is saved", () => {
    expect(topRangeFit(typed)).toEqual([20, 100]);
    const view = { ...defaultPlotView(), xLim: [0, 10] as [number, number] };
    const d = { ...axisDraft(view, "x"), topKind: "linear" as const, topFrom: "100", topTo: "300" };
    const top = (axisPatch(view, "x", d).xFmt as AxisFormat).top;
    expect(top).toMatchObject({ kind: "linear", factor: 20, shift: 100 });
    expect(top).not.toHaveProperty("from");
    const values = topTicks(top!, 0, 10).map((t) => t.value);
    expect([values[0], values[values.length - 1]]).toEqual([100, 300]); // the axis runs From to To
  });

  it("needs both ends, the bottom limits and a linear map (or a log one spanning the same ratio)", () => {
    expect(topRangeFit({ ...typed, topTo: "" })).toMatch(/both From and To/);
    expect(topRangeFit({ ...typed, from: "" })).toEqual({ from: 100, to: 300 }); // an autoscaled bottom axis keeps the range (axisTopRangeAuto.test.ts)
    expect(topRangeFit({ ...typed, scale: "other" })).toMatch(/linear or log/);
    expect(topRangeFit({ ...typed, topFrom: "", topTo: "" })).toBeNull();
    const log = { topFrom: "1", topTo: "100", from: "10", to: "1000", scale: "log" };
    expect(topRangeFit(log)).toEqual([0.1, 0]);
    expect(topRangeFit({ ...log, topTo: "50" })).toMatch(/same ratio/);
    const draft = { ...axisDraft(defaultPlotView(), "x"), topKind: "reciprocal" as const, topFrom: "1", topTo: "2", from: "1", to: "5" };
    expect(axisDraftErrors(draft, "x").join(" ")).toMatch(/Linear top axis/);
  });
});
