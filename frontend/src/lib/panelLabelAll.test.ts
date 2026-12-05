import { describe, expect, it } from "vitest";

import type { SpatialPanel } from "./multipanel";
import { labelText, labelUV, looksLikeLabel, planLabels, readingOrder } from "./panelLabelAll";

const P = (fig: string, r: [number, number, number, number], extra: Partial<SpatialPanel> = {}): SpatialPanel => ({
  datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0, sourceFigureIds: [fig],
  pageRect: { left: r[0], top: r[1], width: r[2], height: r[3] }, ...extra,
});

describe("label texts", () => {
  it("runs through every style, past z and into roman numerals", () => {
    expect([0, 1, 25, 26, 27].map((n) => labelText("(a)", n))).toEqual(["(a)", "(b)", "(z)", "(aa)", "(ab)"]);
    expect(labelText("A)", 2)).toBe("C)");
    expect(labelText("A.", 0)).toBe("A.");
    expect([0, 1, 2, 3, 8].map((n) => labelText("(i)", n))).toEqual(["(i)", "(ii)", "(iii)", "(iv)", "(ix)"]);
    expect(labelText("(1)", 4)).toBe("(5)");
    expect(labelText("1.", 0)).toBe("1.");
    expect(labelText("a)", 3)).toBe("d)");
  });
  it("tells a panel label from a note of the user's", () => {
    for (const t of ["(a)", "b)", "C.", "(iv)", "3.", " (B) "]) expect(looksLikeLabel(t), t).toBe(true);
    for (const t of ["TaN", "30 nm MnN", "Delay = 6 h", "Hc", "(abc)", ""]) expect(looksLikeLabel(t), t).toBe(false);
  });
});

describe("reading order", () => {
  it("top to bottom, then left to right, frames within 3 % of the page being one row; insets are left out", () => {
    const panels = [
      P("d", [0.55, 0.52, 0.4, 0.4]), P("b", [0.55, 0.1, 0.4, 0.4]), P("c", [0.1, 0.5, 0.4, 0.4]),
      P("a", [0.1, 0.11, 0.4, 0.4]), P("i", [0.2, 0.2, 0.1, 0.1], { inset: { parent: 3 } }),
    ];
    expect(readingOrder(panels)).toEqual([3, 1, 2, 0]); // a (top left), b (top right, 0.01 higher), c, d
  });
});

describe("the plan", () => {
  const panels = [
    P("b", [0.55, 0.1, 0.4, 0.4], { pageLabels: [{ text: "(x)", u: 0.02, v: 0.02, figureId: "b", index: 0 }, { text: "TaN", u: 0.5, v: 0.5, figureId: "b", index: 1 }] }),
    P("a", [0.1, 0.1, 0.4, 0.4]),
  ];
  const size = () => ({ w: 2.4, h: 1.2 });
  it("keep: a panel that has a label gets no second one", () => {
    const plan = planLabels(panels, "(a)", "inside top left", "keep", size);
    expect(plan.add.map((a) => [a.figureId, a.text])).toEqual([["a", "(a)"]]);
    expect(plan.kept).toEqual([0]);
    expect(plan.remove).toEqual([]);
  });
  it("replace: its label goes (never a word note) and the new one takes its number", () => {
    const plan = planLabels(panels, "(A)", "inside top left", "replace", size);
    expect(plan.add.map((a) => [a.figureId, a.text])).toEqual([["a", "(A)"], ["b", "(B)"]]);
    expect(plan.remove).toEqual([{ figureId: "b", index: 0, text: "(x)" }]);
  });
});

describe("places", () => {
  it("inside stays in the frame, outside stands clear above it", () => {
    const f = { w: 3, h: 2 };
    for (const p of ["inside top left", "inside top right", "inside bottom left", "inside bottom right"] as const) {
      const { u, v } = labelUV(p, f);
      expect(u).toBeGreaterThan(0);
      expect(u).toBeLessThan(1);
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1);
    }
    expect(labelUV("outside top left", f).v).toBeLessThan(0);
    expect(labelUV("outside top left", f).u).toBe(0);
    expect(labelUV("outside top right", f).u).toBeGreaterThan(0.5);
  });
});
