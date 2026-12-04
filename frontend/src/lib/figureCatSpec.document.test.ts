// A Library figure exported WITHOUT being opened: the spec is built from the saved document and its dataset alone (no window, no
// plot payload), so the category axes and the label-column ticks must come from them: `x_cat` / `y_cat` and the resolved `x_fmt`.

import { describe, expect, it } from "vitest";

import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { defaultPlotView } from "./plotview";
import type { Dataset } from "./types";

const ds: Dataset = {
  id: "d1",
  name: "cat",
  data: {
    time: [1, 2, 3, 4],
    values: [[10, 5, 0], [20, 1, 1], [30, 3, 0], [40, 5, 1]],
    labels: ["Val", "Size", "Word"],
    units: ["", "", ""],
    metadata: {},
    cat_levels: { 2: ["b", "a"] },
    level_order: { 2: [1, 0] },
  },
};
const spec = (view: ReturnType<typeof defaultPlotView>) => buildFigureSpecFromDocument(createFigureDocument({ id: "f", name: "F", datasetId: "d1", view }), ds, "f", { fmt: "svg" });

describe("a saved Library figure's export request", () => {
  it("carries the category axes: a picked numeric X, a text Y", () => {
    const s = spec({ ...defaultPlotView(), xKey: 1, yKeys: [2], xFmt: { mode: "auto", digits: 2, category: true } });
    expect(s.x_cat).toEqual({ values: [1, 3, 5], labels: ["1", "3", "5"] });
    expect(s.y_cat).toEqual({ values: [1, 0], labels: ["a", "b"] });
  });

  it("a plot with no category axis sends none (it is byte-for-byte what it was)", () => {
    const s = spec({ ...defaultPlotView(), xKey: 1, yKeys: [0] });
    expect(s.x_cat).toBeUndefined();
    expect(s.y_cat).toBeUndefined();
  });

  it("resolves the tick labels taken from a column into the typed-ticks form", () => {
    const s = spec({ ...defaultPlotView(), xKey: 1, yKeys: [0], xFmt: { mode: "auto", digits: 2, labelFrom: "Word" } });
    expect(s.x_fmt?.custom).toEqual({ at: [5, 1, 3], labels: ["b", "a", "b"] });
  });
});
