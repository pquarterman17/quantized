import { describe, expect, it } from "vitest";

import { setSetFree } from "../../../lib/reflWsSetSharing";
import type { Dataset } from "../../../lib/types";
import { xrrDataset } from "../reflectivity/reflFit.testkit";
import { fromLegacy } from "./reflWsFromLegacy";
import { applyFitted } from "./reflWsModelOps";
import { OFFSET_FROM_MAP_NOTE, offsetFromMap, reconcileOffset } from "./reflWsOffsetSeed";
import { patchSetValue } from "./reflWsSetValues";
import type { WsModel } from "./reflWsTypes";

const file = (id: string, err?: unknown): Dataset => {
  const base = xrrDataset(id);
  const metadata = err === undefined ? base.data.metadata : { ...base.data.metadata, theta_offset_uncertainty_deg: err };
  return { ...base, data: { ...base.data, metadata } } as Dataset;
};
const bound = (m: WsModel, ...ids: string[]): WsModel => ({
  ...m,
  data: ids.map((id) => ({ sample: "S1" as const, channel: { datasetId: id, rCol: 0, drCol: 1, dqCol: 2, dqIsFwhm: false, spin: "none" as const } })),
});
const fresh = (): WsModel => fromLegacy({ layers: [], presets: [], radiation: "xray" });
const seeded = (): WsModel => reconcileOffset(bound(fresh(), "a"), [file("a", 0.0004)]);

describe("the angle offset of a detector-map curve", () => {
  it("starts free around 0, bounded by five stated errors", () => {
    const m = seeded();
    expect(m.globals.thetaOffset).toEqual({ value: 0, vary: true, min: -0.002, max: 0.002 });
    expect(offsetFromMap(m)).toBe(OFFSET_FROM_MAP_NOTE);
    // a tiny error still leaves the fit room
    expect(reconcileOffset(bound(fresh(), "a"), [file("a", 1e-5)]).globals.thetaOffset?.max).toBe(0.001);
    expect(reconcileOffset(m, [file("a", 0.0004)])).toBe(m);
  });

  it("is absent for data that state no error, and goes again when such data are bound", () => {
    for (const bad of [undefined, 0, -1, "0.001", null]) expect(reconcileOffset(bound(fresh(), "a"), [file("a", bad)]).globals.thetaOffset).toBeUndefined();
    const other = reconcileOffset(bound(seeded(), "b"), [file("b")]);
    expect(other.globals.thetaOffset).toBeUndefined();
    expect(offsetFromMap(other)).toBeNull();
  });

  it("is never written again once the user turns it off, types it or a fit has set it", () => {
    const files = [file("a", 0.0004), file("b", 0.002)];
    const off = setSetFree(seeded(), "theta_offset", false);
    expect(off.globals.thetaOffset?.vary).toBe(false);
    const typed = patchSetValue(seeded(), "S1", "theta_offset", { value: 0.01 });
    const fitted = applyFitted(seeded(), { theta_offset: 0.0003 });
    for (const m of [off, typed, fitted]) {
      expect(offsetFromMap(m)).toBeNull();
      const again = bound(m, "b");
      expect(reconcileOffset(again, files)).toBe(again);
    }
  });

  it("leaves a model that was not built with its defaults alone", () => {
    const m = bound(fresh(), "a");
    const restored = { ...m, globals: { scale: m.globals.scale, background: m.globals.background } };
    expect(reconcileOffset(restored, [file("a", 0.0004)])).toBe(restored);
  });
});
