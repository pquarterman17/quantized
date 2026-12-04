// The automatic axis titles of an all-histogram plot (tests/fixtures/wire/hist_titles.json, asserted by tests/test_hist_titles.py):
// `histSeries.withHistograms` carries them on the payload the canvas titles from; a typed title still wins in `uplotOpts`, and
// taking the histograms away gives the old titles back (nothing is stored).
import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/hist_titles.json";
import type { PlotPayload } from "./plotdata";
import { withHistograms } from "./histSeries";
import type { SeriesStyle } from "./seriesStyleTypes";

interface Case { name: string; series: { label: string; unit: string; hist: string | null }[]; x: string | null; y: string | null }

const payloadOf = (c: Case): { payload: PlotPayload; styles: Record<number, SeriesStyle> } => {
  const styles: Record<number, SeriesStyle> = {};
  c.series.forEach((s, i) => { if (s.hist) styles[i] = { hist: { begin: 0, end: 10, width: 1, closed: "left", lastBin: "full", norm: s.hist as "count" } }; });
  const n = 5;
  return {
    payload: {
      data: [Array.from({ length: n }, (_, i) => i), ...c.series.map(() => Array.from({ length: n }, (_, i) => i + 1))] as unknown as PlotPayload["data"],
      series: c.series.map((s) => ({ label: s.label, unit: s.unit })),
      xLabel: "x", xUnit: "s",
    },
    styles,
  };
};

describe.each(fixture.cases as Case[])("titles: $name", (c) => {
  it("matches the fixture", () => {
    const { payload, styles } = payloadOf(c);
    const out = withHistograms(payload, c.series.map((_, i) => i), styles);
    if (c.x === null) {
      expect(out.yTitle).toBeUndefined();
      expect(out.xLabel).toBe("x"); // a plot with a line keeps its old automatic titles
      return;
    }
    expect(out.yTitle).toBe(c.y);
    expect(out.xUnit === "" ? out.xLabel : `${out.xLabel} (${out.xUnit})`).toBe(c.x);
  });
});

it("gives the old titles back when the histograms are taken away", () => {
  const c = (fixture.cases as Case[])[0];
  const { payload } = payloadOf(c);
  const out = withHistograms(payload, [0], {});
  expect(out).toBe(payload); // untouched: no title field, nothing stored
  expect(out.yTitle).toBeUndefined();
});
