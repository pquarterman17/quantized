// statTextX lets ONLY a Stat fold's curve take a text X (bug hunt 31): any other tagged curve (area, bar, step, ...)
// keeps owner decision B-03, so its undecoded text X is still refused as "x_column_not_decoded".
import { describe, expect, it } from "vitest";

import { statTextX } from "./originSources";
import type { Dataset, OriginCurve } from "./types";

const ds: Dataset = {
  id: "b", name: "Book1",
  data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["B"], units: [""], metadata: { origin_text_columns: { A: ["x", "y", "z"] } } },
};
const curve = (plotType?: OriginCurve["plotType"] | "qq"): OriginCurve => ({ book: "Book1", x: "A", y: "B", ...(plotType ? { plotType: plotType as OriginCurve["plotType"] } : {}) });

describe("statTextX", () => {
  it.each(["pareto", "box", "violin", "strip", "histogram", "half_violin", "paired", "ridgeline", "marginal", "qq"] as const)("a %s fold's text X needs no value channel", (kind) => {
    expect(statTextX(ds, curve(kind))).toBe(true);
  });

  it.each(["area", "step", "bar", "column", "pie", "stacked_bar"] as const)("a %s curve's text X keeps B-03", (kind) => {
    expect(statTextX(ds, curve(kind))).toBe(false);
  });

  it("an untagged curve keeps B-03", () => {
    expect(statTextX(ds, curve())).toBe(false);
  });
});
