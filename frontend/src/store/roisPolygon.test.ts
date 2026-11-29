// The polygon beside the box and ruler in the ROI slice: exclusivity, the saved form
// and the .dwk round trip (the forward-compat gate itself is in workspaceForwardCompat.test.ts).

import { beforeEach, describe, expect, it } from "vitest";

import type { RoiPolygon } from "../lib/roiPolygon";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { deserializeRois, serializeRois } from "./roisCodec";
import { useApp } from "./useApp";

const poly: RoiPolygon = { space: "angular", points: [[30, 15], [34, 15], [32, 18]] };
const rect = { space: "angular" as const, x0: 0, x1: 1, y0: 0, y1: 1 };
const ruler = { space: "angular" as const, cx: 1, cy: 1, angle: 0, length: 2, width: 1 };

beforeEach(() => useApp.setState({ mapRoi: null, mapRuler: null, mapPolygon: null, savedRois: [], history: [], future: [] }));

describe("the polygon working shape", () => {
  it("is exclusive with the box and the ruler, whichever is set last", () => {
    const s = useApp.getState();
    s.setMapRoi(rect);
    s.setMapPolygon(poly);
    expect(useApp.getState().mapRoi).toBeNull();
    useApp.getState().setMapRuler(ruler);
    expect(useApp.getState().mapPolygon).toBeNull();
    useApp.getState().setMapPolygon(poly);
    expect(useApp.getState().mapRuler).toBeNull();
    useApp.getState().setMapRoi(rect);
    expect(useApp.getState().mapPolygon).toBeNull();
    useApp.getState().setMapRoi(null); // clearing one leaves the others alone
    expect(useApp.getState().mapRoi).toBeNull();
  });

  it("is not part of undo (a working shape, like the box)", () => {
    useApp.getState().setMapPolygon(poly);
    expect(useApp.getState().history).toHaveLength(0);
  });
});

describe("a saved polygon", () => {
  it("saves, applies back over another shape, and is one undo step", () => {
    useApp.getState().setMapPolygon(poly);
    const id = useApp.getState().saveRoi("region")!;
    expect(useApp.getState().savedRois[0]).toMatchObject({ id, name: "region", kind: "polygon", polygon: poly });
    useApp.getState().setMapRoi(rect);
    useApp.getState().applySavedRoi(id);
    expect(useApp.getState().mapPolygon).toEqual(poly);
    expect(useApp.getState().mapRoi).toBeNull();
    useApp.getState().undo();
    expect(useApp.getState().savedRois).toHaveLength(0);
  });

  it("a box on a plain map is still not saved, but a polygon on one is, with its two channel names", () => {
    useApp.getState().setMapRoi({ space: "map", axes: ["A", "B"], x0: 0, x1: 1, y0: 0, y1: 1 });
    expect(useApp.getState().saveRoi("box")).toBeNull();
    const mapPoly: RoiPolygon = { space: "map", axes: ["Field", "Temp"], points: [[1.25, 2.5], [8.75, 3.125], [5.5, 9.0625]] };
    useApp.getState().setMapPolygon(mapPoly);
    const id = useApp.getState().saveRoi("domain")!;
    expect(useApp.getState().savedRois).toHaveLength(1);
    useApp.getState().setMapPolygon(null);
    useApp.getState().applySavedRoi(id);
    expect(useApp.getState().mapPolygon).toEqual(mapPoly); // exact coordinates, axes kept
  });

  it("a plain-map polygon survives a .dwk round trip exactly, as a v9 file", () => {
    const mapPoly: RoiPolygon = { space: "map", axes: ["Field", "Temp"], points: [[1.25, 2.5], [8.75, 3.125], [5.5, 9.0625]] };
    useApp.getState().setMapPolygon(mapPoly);
    useApp.getState().saveRoi("domain");
    const ds = { id: "a", name: "a", data: { time: [0], values: [[1]], labels: ["y"], units: [""], metadata: {} } };
    const text = serializeWorkspace({ datasets: [ds], savedRois: useApp.getState().savedRois });
    expect(JSON.parse(text).version).toBe(9);
    const back = parseWorkspace(text).savedRois;
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ kind: "polygon", name: "domain", polygon: mapPoly });
  });

  it("round-trips through the .dwk codec and drops a malformed entry with a warning", () => {
    useApp.getState().setMapPolygon(poly);
    useApp.getState().saveRoi("region");
    const json = JSON.parse(JSON.stringify(serializeRois(useApp.getState().savedRois)));
    const warnings: string[] = [];
    const back = deserializeRois(
      [...json,
        { id: "bad1", name: "two", kind: "polygon", polygon: { space: "angular", points: [[0, 0], [1, 1]] } },
        { id: "bad2", name: "map", kind: "polygon", polygon: { space: "map", points: poly.points } }, // a plain map must name its channels
        { id: "bad3", name: "nan", kind: "polygon", polygon: { space: "q", points: [[0, 0], [1, null], [2, 2]] } }],
      warnings,
    );
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ kind: "polygon", polygon: poly });
    expect(warnings).toHaveLength(3);
  });
});
