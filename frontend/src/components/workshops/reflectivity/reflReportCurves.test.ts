import { beforeAll, describe, expect, it } from "vitest";

import { reportCurves } from "./reflReportCurves";
import type { SavedCurves } from "./reflFitRecord";

const ch = (set: string, spin: "+" | "-"): SavedCurves["channels"][number] => ({ label: "file · R", spin, set, q: [0.01], r: [1], model: [1], total: 1 });

describe("the curves a report draws", () => {
  beforeAll(() => {
    document.documentElement.style.setProperty("--series-1", "#8b5cf6");
    document.documentElement.style.setProperty("--series-2", "#14b8a6");
  });
  const stored: SavedCurves = { frame: "substrate", channels: [ch("S1", "+"), ch("S1", "-"), ch("S2", "+")], sld: [] };
  it("gives a data set's cross sections one colour and each its own mark, and another data set another colour", () => {
    const out = reportCurves(stored).channels.map((c) => c.look);
    expect(out[0].color).toBe(out[1].color);
    expect(out[2].color).not.toBe(out[0].color);
    expect(out[0]).toMatchObject({ shape: "circle", hollow: false });
    expect(out[1]).toMatchObject({ shape: "circle", hollow: true });
    expect(out[1].width).toBeLessThan(out[0].width);
  });
  it("reads an older record from the substrate, and leaves a new one as it is", () => {
    const fresh = { ...stored, sld: [{ spin: null, z: [-50, 0, 100], sld: [2, 5, 0], total: 3 }] };
    expect(reportCurves(fresh).sld[0].z).toEqual([-50, 0, 100]);
    const old: SavedCurves = { channels: stored.channels, sld: [{ spin: null, z: [-50, 0, 100, 150], sld: [0, 0, 5, 2], total: 4 }] };
    expect(reportCurves(old).frame).toBe("substrate");
    expect(reportCurves(old).sld[0].sld).toEqual([2, 5, 0, 0]);
  });
});
