// How a peak / integration batch binds its recorded channels to another sheet: name AND unit, a doubled name on
// another sheet is refused even when the recorded index would hit, the sheet's own X is checked, position mode skips
// names (not units), and channels recorded without units compare names only and say so.
import { describe, expect, it } from "vitest";

import { batchSegment } from "../components/workshops/peakwizard/peakBatchPrep";
import { seriesFor } from "../components/workshops/peaks/batchIntegrate";
import { bindChannels } from "./channelBind";
import { ownXChannels, type OwnXChannels } from "./ownXChannels";
import type { Dataset } from "./types";

const N = 6;
function sheet(id: string, labels: string[], units: string[], meta: Record<string, unknown> = {}): Dataset {
  return {
    id, name: id,
    data: {
      time: Array.from({ length: N }, (_, i) => i),
      values: Array.from({ length: N }, (_, i) => labels.map((_, c) => i + c)),
      labels, units, metadata: meta,
    },
  };
}
const own = (extra: Record<string, unknown> = {}) => sheet("a", ["tth", "signal"], ["deg", "cts"], { x_column_name: "angle", x_column_unit: "deg", ...extra });
const active = own();
const CH = ownXChannels(active, 0, [1], null)!;
const CH_OWN_X = ownXChannels(active, null, [1], null)!;

describe("channels record the units", () => {
  it("Y and X unit, and the source sheet", () => {
    expect(CH).toMatchObject({ yUnit: "cts", xUnit: "deg", sourceId: "a" });
    expect(CH_OWN_X).toMatchObject({ xLabel: null, xName: "angle", xUnit: "deg" });
  });
});

describe("bindChannels", () => {
  it("refuses a kcts sheet with the plain reason, and takes a cts sheet in another order", () => {
    const k = sheet("k", ["tth", "signal"], ["deg", "kcts"]);
    expect(bindChannels(k.data, "k", CH)).toEqual({ refusal: "needs signal (cts); this sheet has signal (kcts)" });
    const moved = sheet("m", ["signal", "tth"], ["cts", "deg"]);
    expect(bindChannels(moved.data, "m", CH)).toMatchObject({ yi: 0, xi: 1, notes: [] });
  });

  it("a doubled name on ANOTHER sheet is refused even when the recorded index hits it", () => {
    const dup = sheet("d", ["tth", "signal", "signal"], ["deg", "cts", "cts"]);
    expect(dup.data.labels[CH.yIndex]).toBe("signal"); // the index would have matched
    expect(bindChannels(dup.data, "d", CH)).toEqual({ refusal: expect.stringContaining("has \u201Csignal\u201D 2 times") });
    // The sheet the channels came from keeps its own pick.
    const mine = sheet("a", ["tth", "signal", "signal"], ["deg", "cts", "cts"]);
    expect(bindChannels(mine.data, "a", CH)).toMatchObject({ yi: 1 });
  });

  it("the X column's unit is compared too", () => {
    const rad = sheet("r", ["tth", "signal"], ["rad", "cts"]);
    expect(bindChannels(rad.data, "r", CH)).toEqual({ refusal: "X: needs tth (deg); this sheet has tth (rad)" });
  });

  it("the sheet's own X must have the same name and unit (name mode); position mode compares the unit only", () => {
    const same = sheet("s", ["pad", "signal"], ["", "cts"], { x_column_name: "angle", x_column_unit: "deg" });
    expect(bindChannels(same.data, "s", CH_OWN_X)).toMatchObject({ yi: 1, xi: null });
    const time = sheet("t", ["pad", "signal"], ["", "cts"], { x_column_name: "time", x_column_unit: "s" });
    expect(bindChannels(time.data, "t", CH_OWN_X)).toEqual({ refusal: "needs X column angle (deg); this sheet has X column time (s)" });
    const renamed = sheet("n", ["pad", "signal"], ["", "cts"], { x_column_name: "2theta", x_column_unit: "deg" });
    expect(bindChannels(renamed.data, "n", CH_OWN_X)).toHaveProperty("refusal");
    expect(bindChannels(renamed.data, "n", CH_OWN_X, "position")).toMatchObject({ xi: null });
    expect(bindChannels(time.data, "t", CH_OWN_X, "position")).toHaveProperty("refusal"); // unit still compared
  });

  it("position mode takes the recorded positions whatever the names, but still compares units", () => {
    const other = sheet("o", ["a", "b"], ["deg", "cts"]);
    expect(bindChannels(other.data, "o", CH, "position")).toMatchObject({ yi: 1, xi: 0 });
    const kcts = sheet("o2", ["a", "b"], ["deg", "kcts"]);
    expect(bindChannels(kcts.data, "o2", CH, "position")).toHaveProperty("refusal");
    const short = sheet("o3", ["a"], ["deg"]);
    expect(bindChannels(short.data, "o3", CH, "position")).toEqual({ refusal: expect.stringContaining("needs at least 2 columns") });
  });

  it("channels recorded without units compare names only and say so", () => {
    const old: OwnXChannels = { xLabel: "tth", yLabel: "signal", xIndex: 0, yIndex: 1 };
    const k = sheet("k", ["tth", "signal"], ["rad", "kcts"]);
    const out = bindChannels(k.data, "k", old);
    expect(out).toMatchObject({ yi: 1, xi: 0 });
    expect(out).toHaveProperty("notes", ["unit not compared (the batch's columns were recorded without units)"]);
  });
});

describe("the batches use it", () => {
  const kcts = sheet("k", ["tth", "signal"], ["deg", "kcts"]);
  it("peak batch segment: refuses the kcts sheet, reads the cts one", () => {
    expect(() => batchSegment(kcts, CH, { lo: null, hi: null })).toThrow("needs signal (cts); this sheet has");
    expect(batchSegment(sheet("c", ["tth", "signal"], ["deg", "cts"]), CH, { lo: null, hi: null }).y).toHaveLength(N);
  });
  it("integration series: refuses the kcts sheet; position mode still refuses on the unit", () => {
    expect(() => seriesFor(kcts, CH)).toThrow("needs signal (cts); this sheet has");
    expect(() => seriesFor(kcts, CH, "position")).toThrow("needs signal (cts)");
    expect(seriesFor(sheet("c", ["tth", "signal"], ["deg", "cts"]), CH).y).toHaveLength(N);
  });
});
