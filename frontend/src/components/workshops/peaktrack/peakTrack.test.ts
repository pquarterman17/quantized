import { describe, expect, it } from "vitest";

import { autoWindow, defaultSeed, orderScans, trackStruct, baselineNote } from "./peakTrack";

const scan = (name: string, t: string | undefined) => ({ id: name, name, x: [1, 2, 3], y: [0, 5, 0], meta: t === undefined ? {} : { T: t } });

describe("peak tracking rules", () => {
  it("sorts by a metadata field and names a scan without it", () => {
    const out = orderScans([scan("b", "300 K"), scan("a", "100 K"), scan("c", undefined)], ["T"]);
    expect(out.ordered.map((s) => [s.name, s.at])).toEqual([["a", 100], ["b", 300]]);
    expect(out.unit).toBe("K");
    expect(out.left).toEqual(["c: no numeric T"]);
  });

  it("keeps the picked order without a field", () => {
    expect(orderScans([scan("b", "1"), scan("a", "0")], null).ordered.map((s) => s.at)).toEqual([1, 2]);
  });

  it("seeds on the point highest above the end-to-end line, not the largest Y", () => {
    expect(defaultSeed([0, 1, 2, 3, 4], [0, 10, 26, 30, 40])).toBe(2);
    expect(autoWindow([10, 30])).toBe(1);
    expect(defaultSeed([], [])).toBeNull();
  });

  it("writes NaN where no peak was found and records why", () => {
    const scans = orderScans([scan("a", "1"), scan("b", "2")], ["T"]).ordered;
    const data = trackStruct(scans, {
      center: [2, null], centerErr: [0.1, null], height: [5, null], fwhm: [1, null], area: [5, null], R2: [0.99, null],
      found: [true, false], reason: ["", "the fit failed"], nDatasets: 2,
    }, { xLabel: "2θ", xUnit: "deg", yUnit: "cps", seriesLabel: "T", seriesUnit: "K", settings: {} });
    expect(data.time).toEqual([1, 2]);
    expect(data.values[1]!.every(Number.isNaN)).toBe(true);
    expect(data.units).toEqual(["deg", "deg", "cps", "deg", "", ""]);
    expect(data.metadata.peakTrack).toMatchObject({ notFound: ["b: the fit failed"] });
  });
});

describe("baselineNote", () => {
  const scans = [{ id: "a", name: "a", x: Array.from({ length: 101 }, (_, i) => i), y: [], meta: {} }];
  const res = (fwhm: number) => ({ fwhm: [fwhm] }) as never;

  it("warns when a linear baseline's window is narrow for the peak", () => {
    expect(baselineNote(scans, res(5.2), { baseline: "linear", window: 0 })).toMatch(/narrow/);
    expect(baselineNote(scans, res(2), { baseline: "linear", window: 0 })).not.toMatch(/narrow/);
    expect(baselineNote(scans, res(5.2), { baseline: "none", window: 0 })).toMatch(/^No baseline/);
  });
});
