import { describe, expect, it } from "vitest";

import { fromSavedCurves } from "../reflworkspace/reflWsPlots";
import { decodeCurves } from "./reflFitCurvesCodec";
import { savedCurves } from "./reflFitCurves";
import type { SavedChannelCurve, SavedCurves } from "./reflFitRecord";

const channel: SavedChannelCurve = { label: "R", spin: null, q: [0.01, 0.02], r: [1, 0.5], model: [1, 0.5], total: 2 };
// 100 A of film, profile from the substrate: substrate (2) on the left, ambient (0) at the far end.
const z = [-50, 0, 100, 150];
const sld = [2, 2, 0, 0];

describe("a stored fit's depth frame", () => {
  it("a new record says it is measured from the substrate, and the stamp survives the stored form", () => {
    const rec = savedCurves({ curves: [{ ...channel, set: "S1", dr: null, residual: [] }], sld_profiles: [{ spin: null, z, sld }] } as never);
    expect(rec.frame).toBe("substrate");
    expect(decodeCurves(JSON.parse(JSON.stringify(rec)))?.frame).toBe("substrate");
  });
  it("a new record is drawn as stored; an old one (from the top) is read the other way round, not rewritten", () => {
    const fresh: SavedCurves = { frame: "substrate", channels: [{ ...channel }], sld: [{ spin: null, z, sld, total: 4 }] };
    expect(fromSavedCurves(fresh, "dr").sld[0].z).toEqual(z);
    // the same stack as an older record held it: depth from the top, the ambient first (a 100 A film of 5, then the substrate, 2)
    const old: SavedCurves = { channels: [{ ...channel }], sld: [{ spin: null, z: [-50, 0, 100, 150], sld: [0, 0, 5, 2], total: 4 }] };
    const before = JSON.stringify(old);
    const shown = fromSavedCurves(old, "dr").sld[0];
    expect(shown.z).toEqual([-50, 0, 100, 150]);
    expect(shown.sld).toEqual([2, 5, 0, 0]);
    expect(JSON.stringify(old)).toBe(before);
  });
});
