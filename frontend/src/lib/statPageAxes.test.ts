import { describe, expect, it } from "vitest";

import { titledLabels } from "../components/Stage/statAxisLabels";
import { defaultPlotView } from "./plotview";
import { pageSeededView, seededTitleAxes } from "./statPageAxes";
import { BLANK_TITLE } from "./sharedAxisTitle";

const MODES = ["box", "violin", "strip", "bar", "sideviolin", "paired", "histogram", "ridgeline", "qq", "cdf", "pareto", "marginal", "lollipop"];

describe("pageSeededView", () => {
  it("seeds exactly the titles the draw takes (titledLabels)", () => {
    for (const mode of MODES) {
      const t = titledLabels(mode, { xTitle: "X!", yTitle: "Y!" }, "v", "g");
      const drawn = [t.groupLabel === "X!" || t.valueLabel === "X!" ? "x" : "", t.valueLabel === "Y!" ? "y" : ""].filter(Boolean);
      expect([...seededTitleAxes(mode)]).toEqual(drawn);
    }
  });
  it("returns the same object when nothing is seeded, and marks a hidden ridgeline x title", () => {
    const s = { ...defaultPlotView(), statMode: true, statPicks: { mode: "histogram" as const } };
    expect(pageSeededView(s)).toBe(s);
    const r = { ...s, statPicks: { mode: "ridgeline" as const, dist2Extra: { xTitle: "" } } };
    expect(pageSeededView(r).xAxisLabel).toBe(BLANK_TITLE);
  });
});
