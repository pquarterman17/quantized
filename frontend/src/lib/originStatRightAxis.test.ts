// An Origin violin / box page with plots on the layer's right Y becomes the Stat Stage's right axis picks (F-967): the shape of
// ZPL_16violins (four columns left, the rest right on -0.1 to 0.9 step 0.1, a right title, a left range), and every way it must NOT.
import { describe, expect, it } from "vitest";

import { figureStatState } from "./originFigureSelection";
import { rightAxisSeed } from "./originStatRightAxis";
import { sanitizeStatPicks } from "./plotviewSanitize";
import { cleanDist2Extra } from "./statDist2Extra";
import type { Dataset, OriginFigure } from "./types";

const LETTERS = ["B", "C", "D", "E", "F", "G"];
const book: Dataset = {
  id: "b1", name: "ZPL16",
  data: {
    time: [0, 1], values: [LETTERS.map(() => 1), LETTERS.map(() => 2)], labels: LETTERS.map((l) => `col${l}`), units: LETTERS.map(() => ""),
    metadata: { origin_book: "ZPL16", origin_column_names: LETTERS, x_column_name: "A" },
  },
};
const fig = (over: Partial<OriginFigure> = {}): OriginFigure => ({
  name: "ZPL_16violins", x_from: 0.5, x_to: 6.5, x_log: false, y_from: 0.01, y_to: 0.07, y_log: false, n_curves: 6, annotations: [],
  y_title: "NV DWF", y2_title: "SiV-GeV-SnV DWF",
  curves: LETTERS.map((y) => ({ book: "ZPL16", x: "", y, plotType: "violin" as const })),
  stat_right_y: { left: ["B", "C"], right: ["D", "E", "F", "G"] },
  stat_right_y_range: { from: -0.1, to: 0.9, step: 0.1 },
  ...over,
});

describe("rightAxisSeed", () => {
  it("names the right-hand channels, the span, the step and the layer's right title", () => {
    expect(rightAxisSeed(fig(), "violin", LETTERS)).toEqual({ rightCols: [2, 3, 4, 5], rightRange: [-0.1, 0.9], rightStep: 0.1, rightTitle: "SiV-GeV-SnV DWF" });
    expect(rightAxisSeed(fig(), "box", LETTERS).rightCols).toEqual([2, 3, 4, 5]);
  });
  it("seeds nothing when either fact is missing, the kind is another, or a column is not the dataset's", () => {
    expect(rightAxisSeed(fig({ stat_right_y_range: undefined }), "violin", LETTERS)).toEqual({});
    expect(rightAxisSeed(fig({ stat_right_y: undefined }), "violin", LETTERS)).toEqual({});
    expect(rightAxisSeed(fig({ stat_right_y: { left: ["B"], right: [] } }), "violin", LETTERS)).toEqual({});
    expect(rightAxisSeed(fig(), "strip", LETTERS)).toEqual({});
    expect(rightAxisSeed(fig({ stat_right_y: { left: [], right: ["Q"] } }), "violin", LETTERS)).toEqual({}); // never half drawn
  });
  it("leaves the title out when the page hides it or has none", () => {
    expect(rightAxisSeed(fig({ y2_title_hidden: true }), "violin", LETTERS).rightTitle).toBeUndefined();
    expect(rightAxisSeed(fig({ y2_title: "" }), "violin", LETTERS).rightTitle).toBeUndefined();
  });
});

describe("figureStatState on the page", () => {
  it("opens the violin plot with the left range, the right picks and both titles, and they survive a save", () => {
    const state = figureStatState(fig(), book);
    const p = state.statPicks!;
    expect(p.mode).toBe("violin");
    expect(p.valueRange).toEqual([0.01, 0.07]); // the left axis: the layer's own range
    expect(p.dist2Extra).toMatchObject({ yTitle: "NV DWF", rightCols: [2, 3, 4, 5], rightRange: [-0.1, 0.9], rightStep: 0.1, rightTitle: "SiV-GeV-SnV DWF" });
    // the .dwk round trip: sparse keys in dist2Extra, kept through the eager sanitizer and the lazy cleaner
    const saved = JSON.parse(JSON.stringify(p));
    expect(cleanDist2Extra(sanitizeStatPicks(saved).dist2Extra)).toEqual(cleanDist2Extra(p.dist2Extra));
    expect(sanitizeStatPicks(saved).dist2Extra).toMatchObject({ rightCols: [2, 3, 4, 5] });
  });
  it("a page with no right-hand plots carries no right key (defaults unchanged)", () => {
    const plain = figureStatState(fig({ stat_right_y: undefined, stat_right_y_range: undefined, y2_title: undefined }), book).statPicks!;
    expect(Object.keys(plain.dist2Extra ?? {}).filter((k) => k.startsWith("right"))).toEqual([]);
  });
});
