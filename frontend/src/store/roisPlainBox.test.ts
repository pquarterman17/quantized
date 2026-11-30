// A box drawn on a plain map (not an RSM pair) is saved with its two channel names, applied back exactly, and
// round-trips through the .dwk as a v10 file (v0.46.0-rc2 skips such an entry, see SAVED_ROI_PLAIN_BOX).

import { beforeEach, describe, expect, it } from "vitest";

import { featuresV046WouldDrop } from "../lib/workspaceForwardCompat";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { deserializeRois } from "./roisCodec";
import { useApp } from "./useApp";

const box = { space: "map" as const, axes: ["Field", "Temp"] as [string, string], x0: 1.25, x1: 8.75, y0: 2.5, y1: 9.0625 };
const ds = { id: "a", name: "a", data: { time: [0], values: [[1]], labels: ["y"], units: [""], metadata: {} } };
const save = () => JSON.parse(serializeWorkspace({ datasets: [ds], savedRois: useApp.getState().savedRois }));

beforeEach(() => useApp.setState({ mapRoi: null, mapRuler: null, mapPolygon: null, savedRois: [], history: [], future: [] }));

describe("a saved plain-map box", () => {
  it("saves, applies back with its exact bounds and axes, and is one undo step", () => {
    useApp.getState().setMapRoi(box);
    const id = useApp.getState().saveRoi("domain")!;
    expect(useApp.getState().savedRois[0]).toMatchObject({ id, name: "domain", kind: "rect", rect: box });
    useApp.getState().setMapRoi(null);
    useApp.getState().applySavedRoi(id);
    expect(useApp.getState().mapRoi).toEqual(box);
    useApp.getState().undo();
    expect(useApp.getState().savedRois).toHaveLength(0);
  });

  it("survives a .dwk round trip exactly, as a v10 file that v0.46.0-rc2 (reads v9) refuses", () => {
    useApp.getState().setMapRoi(box);
    useApp.getState().saveRoi("domain");
    const doc = save();
    expect(doc.version).toBe(10);
    expect(featuresV046WouldDrop(doc)).toEqual(["RoiDef.rect.space=map"]);
    const back = parseWorkspace(JSON.stringify(doc)).savedRois;
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ kind: "rect", name: "domain", rect: box });
  });

  it("an RSM box, or a polygon on a plain map, still writes a v9 file (no new gate)", () => {
    useApp.getState().setMapRoi({ space: "angular", x0: 0, x1: 1, y0: 0, y1: 1 });
    useApp.getState().saveRoi("rsm");
    useApp.getState().setMapPolygon({ space: "map", axes: ["Field", "Temp"], points: [[1, 2], [4, 2], [3, 5]] });
    useApp.getState().saveRoi("poly");
    expect(save().version).toBe(9);
  });

  it("drops a plain-map box that does not name two channels, with a warning", () => {
    const warnings: string[] = [];
    const back = deserializeRois([
      { id: "ok", name: "ok", kind: "rect", rect: box },
      { id: "no-axes", name: "bare", kind: "rect", rect: { space: "map", x0: 0, x1: 1, y0: 0, y1: 1 } },
      { id: "one-axis", name: "one", kind: "rect", rect: { space: "map", axes: ["A"], x0: 0, x1: 1, y0: 0, y1: 1 } },
    ], warnings);
    expect(back.map((r) => r.id)).toEqual(["ok"]);
    expect(warnings).toHaveLength(2);
  });
});
