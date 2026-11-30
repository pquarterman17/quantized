import { describe, expect, it } from "vitest";

import type { Dataset } from "./types";
import { analysisSelectionSnapshot, captureAnalysisSelection } from "./analysisSelection";
import type { RoiPolygon } from "./roiPolygon";

const ds = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [0, 1, 2], values: [[1, 2], [3, 4], [5, 6]], labels: ["A", "B"], units: ["", ""], metadata: { is2D: true } },
});
const poly: RoiPolygon = { space: "map", axes: ["Field", "Temp"], points: [[1.25, 2.5], [8.75, 3.125], [5.5, 9.0625], [2, 7]] };
const sector = { qMin: 1, qMax: 2, phiMin: 0, phiMax: 90 };
const cap = (extra: object) => captureAnalysisSelection({
  datasets: [ds("a"), ds("b")], activeId: "a", selectedIds: ["a", "b"], xKey: null, yKeys: [0], seriesOrder: null,
  errKeys: {}, selection: null, range: null, ...extra,
}, "library", "2026-01-01T00:00:00.000Z");

describe("a polygon in a captured selection", () => {
  it("is captured whole on the primary item only, as a copy", () => {
    const selection = cap({ mapPolygon: poly });
    expect(selection.items[0]!.roi).toEqual({ kind: "polygon", value: poly });
    expect(selection.items[1]!.roi).toBeNull();
    const value = (selection.items[0]!.roi as { value: RoiPolygon }).value;
    expect(value).not.toBe(poly);
    expect(value.points[0]).not.toBe(poly.points[0]);
  });

  it("is not hidden by the per-map sector default, and a box still wins over it", () => {
    expect(cap({ mapPolygon: poly, mapSector: sector }).items[0]!.roi).toMatchObject({ kind: "polygon" });
    expect(cap({ mapSector: sector }).items[0]!.roi).toMatchObject({ kind: "sector" });
    const rect = { space: "map" as const, axes: ["Field", "Temp"] as [string, string], x0: 0, x1: 1, y0: 0, y1: 1 };
    expect(cap({ mapRoi: rect, mapPolygon: poly }).items[0]!.roi).toMatchObject({ kind: "rect" });
  });

  it("is recorded in a result's selection snapshot with every vertex, JSON-safe", () => {
    const snap = analysisSelectionSnapshot(cap({ mapPolygon: poly }));
    const back = JSON.parse(JSON.stringify(snap));
    expect(back.items[0].roi).toEqual({ kind: "polygon", value: poly });
  });
});
