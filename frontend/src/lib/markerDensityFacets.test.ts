// A facet panel's default marker shrinks with the PANEL's own row count, on its canvas and in the export request.

import { describe, expect, it } from "vitest";

import type { FigureSpec } from "./api/figures";
import { withDefaultTrace } from "./exportDefaultTrace";
import { facetPayloads } from "./facet";
import { buildFacetSpecs } from "./figureSpecFacets";
import { denseMarkerSize } from "./markerDensity";
import type { DataStruct } from "./types";
import { buildSeriesDefs } from "./uplotSeries";

const COLORS = { accentColor: "#00f", inkColor: "#fff", inkDimColor: "#888", isDarkBg: true };
/** `a` rows in batch 1, `b` rows in batch 2. */
const data = (a: number, b: number): DataStruct => {
  const rows = [...Array.from({ length: a }, (_, i) => [1, i]), ...Array.from({ length: b }, (_, i) => [2, i])];
  return { time: rows.map((_, i) => i), values: rows, labels: ["batch", "Signal"], units: ["", "au"], metadata: {} };
};

describe("facet panels: export marker size equals the canvas'", () => {
  for (const trace of ["Scatter", "Line + markers"] as const) {
    it(`${trace}: each panel by its own row count (50 / 401 / 2000)`, () => {
      const d = data(50, 2000);
      const canvas = facetPayloads(d, 0, null, [1]).map((p) => {
        const pts = buildSeriesDefs(p.payload, { defaultTrace: trace, baseLineWidth: 1.5, seriesStyles: [] } as never, ["y"], true, COLORS).series[1]!.points as { size?: number; qzSize?: number };
        return pts.qzSize ?? pts.size;
      });
      const facets = buildFacetSpecs(d, 0, null, [1], null, {})!;
      const sent = withDefaultTrace({ dataset: {}, facets } as unknown as FigureSpec, trace, {}).facets!.map((f) => f.series[0].style?.marker_size);
      expect(canvas).toEqual([5, 2]);
      expect(sent).toEqual(canvas);
      const mid = buildFacetSpecs(data(401, 401), 0, null, [1], null, {})!;
      const midSent = withDefaultTrace({ dataset: {}, facets: mid } as unknown as FigureSpec, trace, {}).facets![0].series[0].style?.marker_size;
      expect(midSent).toBeCloseTo(denseMarkerSize(5, 401), 10);
    });
  }
});
