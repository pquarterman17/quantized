import { describe, expect, it } from "vitest";

import { errorBoundChannels, fitCandidateChannels } from "./fitChannels";
import { channelMembers } from "../components/workshops/curvefit/globalFitData";
import { fitChannelOf, selectedFitData } from "./fitselection";
import { plottedYKey } from "./fitselectionActions";
import { gadgetCurve } from "./quickfit";
import type { Dataset } from "./types";

// The S6 sweep file: X on the time axis, then X_err, Y, Y_err as value channels 0, 1, 2.
const york: Dataset = {
  id: "y",
  name: "york.csv",
  data: {
    time: [0, 0.9, 1.8, 2.7, 3.6],
    values: [[0.03, 5.9, 1], [0.03, 5.4, 0.7], [0.04, 4.4, 0.5], [0.05, 3.8, 0.4], [0.06, 2.4, 0.3]],
    labels: ["X_err", "Y", "Y_err"],
    units: ["", "", ""],
    metadata: {},
  },
};

describe("fit channels never default to an error column", () => {
  it("names the X and Y error columns", () => {
    expect([...errorBoundChannels(york)].sort()).toEqual([0, 2]);
  });

  it("fitCandidateChannels drops them from the default", () => {
    expect(fitCandidateChannels(york, null, null, null)).toEqual([1]);
  });

  it("every fit input reads the same Y", () => {
    expect(fitChannelOf(york, null, null, null).yKey).toBe(1);
    expect(plottedYKey(york, null, null, null)).toBe(1);
    expect(selectedFitData(york, null, null, null)?.yKey).toBe(1);
    expect(gadgetCurve(york, { xKey: null, yKeys: null, seriesOrder: null, hiddenChannels: [] })?.yKey).toBe(1);
  });

  it("Global fit offers only curves", () => {
    expect(channelMembers(york, null).map((m) => m.yKey)).toEqual([1]);
  });

  it("an error column the user picks deliberately stays selectable", () => {
    expect(fitCandidateChannels(york, null, [2], null)).toEqual([2]);
    expect(fitChannelOf(york, null, [0, 1], null).yKey).toBe(0);
  });

  it("a dataset without error columns is unchanged", () => {
    const plain: Dataset = { ...york, data: { ...york.data, labels: ["a", "b", "c"] } };
    expect(fitCandidateChannels(plain, null, null, null)).toEqual([0, 1, 2]);
  });

  it("an Origin Y-error designation counts too", () => {
    const d: Dataset = { ...york, data: { ...york.data, labels: ["a", "b", "c"] }, columnDesignations: { 2: "Y-error" } as Dataset["columnDesignations"] };
    expect(fitCandidateChannels(d, null, null, null)).toEqual([0, 1]);
  });
});
