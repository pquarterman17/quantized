// The curve a results table was made for is recorded when the table is added (store/fitTableAdd), so a stacked or paneled view can put
// it on the panel that holds that curve: only for a single fit whose Curve Fit curve is showing, and only for the session.
import { afterEach, describe, expect, it } from "vitest";

import { resetTableOwners, tableOwnerOf } from "../lib/tableOwners";
import { rememberCurveFitOverlay } from "./curveFitOverlay";
import { noteTableOwner } from "./fitTableAdd";
import { useApp } from "./useApp";

afterEach(() => {
  resetTableOwners();
  rememberCurveFitOverlay(null);
  useApp.setState({ fitOverlay: null });
});

describe("noteTableOwner", () => {
  it("records the dataset and Y channel of the Curve Fit curve showing, for a single fit", () => {
    const o = { datasetId: "d1", binding: { yKey: 3, xKey: null }, y: [1, 2], curveFit: true as const };
    rememberCurveFitOverlay(o);
    useApp.setState({ fitOverlay: o });
    noteTableOwner("single:d1", "L1");
    expect(tableOwnerOf("L1")).toEqual({ datasetId: "d1", yKey: 3 });
  });

  it("takes the owner the fit panel names, even when its curve is not drawn yet", () => {
    noteTableOwner("single:d1", "L0", { datasetId: "d1", yKey: 2 });
    expect(tableOwnerOf("L0")).toEqual({ datasetId: "d1", yKey: 2 });
  });

  it("records nothing for a global or batch table, or when no Curve Fit curve of that dataset shows", () => {
    const o = { datasetId: "d1", binding: { yKey: 3, xKey: null }, y: [1], curveFit: true as const };
    rememberCurveFitOverlay(o);
    useApp.setState({ fitOverlay: o });
    noteTableOwner("global:d1:0,d1:1", "L2");
    noteTableOwner("single:other", "L3");
    expect(tableOwnerOf("L2")).toBeUndefined();
    expect(tableOwnerOf("L3")).toBeUndefined();
  });

  it("clears an owner a newer fit no longer backs (Update table after the curve was removed)", () => {
    const o = { datasetId: "d1", binding: { yKey: 3, xKey: null }, y: [1], curveFit: true as const };
    rememberCurveFitOverlay(o);
    useApp.setState({ fitOverlay: o });
    noteTableOwner("single:d1", "L4");
    useApp.setState({ fitOverlay: null });
    noteTableOwner("single:d1", "L4");
    expect(tableOwnerOf("L4")).toBeUndefined();
  });
});
