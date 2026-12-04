// Where the violin, strip and paired looks reach the stage's draws (plan item 53): the paired plot is stamped with its look, a facet panel keeps
// the plain plot, and the export request carries the looks and the kernel (and nothing when none is set).

import { describe, expect, it } from "vitest";

import { resolveStatMarks } from "../../lib/statMarks";
import { boxStatsClient } from "../../lib/statstage";
import { dist3ExportSpec } from "./statDist3Draw";
import { comparisonWire } from "./statExportDomain";
import { facetMarks, withMarks } from "./statStageMarks";
import type { StatDrawData } from "./statRender";

const series = { before: [1, 2], after: [2, 1], ids: [0, 1] };
const paired = { mode: "paired", series, ci: false, direction: true, labels: ["b", "a"], valueLabel: "v" } as unknown as StatDrawData;
const looks = { seriesLooks: { "*": { lines: false, lineWidth: 2, increase: "#112233" } } };

describe("the paired plot's look", () => {
  it("is stamped on the flat draw and not on a facet panel", () => {
    const r = resolveStatMarks("paired", looks);
    const out = withMarks(paired, [{ label: "f", draw: paired }], r);
    expect((out.draw as { looks?: unknown }).looks).toEqual({ lines: false, width: 2, colors: ["#112233", null, null] });
    expect((out.drawFacets![0].draw as { looks?: unknown }).looks).toBeUndefined();
    expect(facetMarks(r).modeLooks).toBeUndefined();
  });
  it("a plot with no look is not touched", () => {
    const r = resolveStatMarks("paired", null);
    expect(withMarks(paired, null, r).draw).toBe(paired);
  });
  it("reaches the export: lines off, the width, the colour over the theme's", () => {
    const d = withMarks(paired, null, resolveStatMarks("paired", looks)).draw!;
    const spec = dist3ExportSpec(d, "png");
    expect(spec?.dist3).toMatchObject({ type: "paired", lines: false, line_width: 2 });
    expect(dist3ExportSpec(paired, "png")?.dist3).not.toHaveProperty("lines");
  });
});

describe("the violin and strip looks on the export request", () => {
  const boxes = [boxStatsClient([1, 2, 3, 4], 1.5, "A")];
  const violin = (seriesLooks?: unknown): StatDrawData => ({
    mode: "violin", valueLabel: "v", groupLabel: "g", boxes, marks: resolveStatMarks("violin", seriesLooks ? { seriesLooks } : null),
    violins: [{ label: "A", x: [1, 4], density: [1, 1], quartiles: [2, 2.5, 3], n: 4 }],
  }) as StatDrawData;
  const strip = (seriesLooks?: unknown): StatDrawData => ({
    mode: "strip", valueLabel: "v", groupLabel: "g", boxes, marks: resolveStatMarks("strip", seriesLooks ? { seriesLooks } : null),
    points: [{ label: "A", points: [{ rowIndex: 0, value: 1 }] }],
  }) as StatDrawData;
  it("carries the violin's look and kernel, as a number for a factor", () => {
    const wire = comparisonWire(violin({ "*": { inner: "median", bandwidth: "0.3" } })).box_layout!;
    expect(wire.bandwidth).toBe(0.3);
    expect(wire.violins?.[0]).toMatchObject({ inner: "median", width: 0.6 });
    expect(comparisonWire(violin({ "*": { bandwidth: "scott" } })).box_layout?.violins).toBeUndefined();
  });
  it("carries the strip's points look, and nothing for an untouched plot", () => {
    expect(comparisonWire(strip({ "*": { points: { size: 6 } } })).box_layout?.strips?.[0]).toMatchObject({ size: 6, where: "over", shape: "circle" });
    expect(comparisonWire(strip()).box_layout).toBeUndefined();
    expect(comparisonWire(violin()).box_layout).toBeUndefined();
  });
});
