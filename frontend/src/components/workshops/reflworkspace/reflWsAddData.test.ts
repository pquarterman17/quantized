import { describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import type { WsData } from "./reflWsTypes";
import { defaultChannels } from "../reflectivity/reflFitData";
import { addedData } from "./reflWsAddData";

const file = (id: string, polarization?: string): Dataset =>
  ({ id, name: id, data: { time: [0.01, 0.02], values: [[1e-4, 1, 0.1], [1e-4, 0.5, 0.1]], labels: ["dQ", "R", "dR"], units: ["", "", ""], metadata: polarization ? { polarization } : {} } }) as unknown as Dataset;
const bind = (ds: Dataset): WsData[] => [{ sample: "S1", channel: defaultChannels(ds)[0] }];

describe("addedData", () => {
  it("adds the four one-section files of a scan one after the other, each with the spin it states", () => {
    const sets = [file("other"), file("A", "--"), file("B", "spin flip"), file("C", "spin flip"), file("D", "++")];
    let data = bind(sets[4]);
    for (let i = 0; i < 3; i++) data = addedData(data, sets);
    // B and C do not say which flip they are, so they are not given one: the pane asks.
    expect(data.map((d) => [d.channel.datasetId, d.channel.spin])).toEqual([["D", "+"], ["A", "-"], ["B", "none"], ["C", "none"]]);
  });

  it("an undeclared file: the same columns again, with the other spin", () => {
    const sets = [file("x"), file("y")];
    expect(addedData(bind(sets[0]), sets).map((d) => [d.channel.datasetId, d.channel.spin])).toEqual([["x", "+"], ["x", "-"]]);
  });

  it("nothing left to add, or files of another shape: the last file again", () => {
    const other = { ...file("z", "--"), data: { ...file("z", "--").data, labels: ["a", "b", "c"] } } as Dataset;
    const sets = [file("A", "++"), other];
    expect(addedData(bind(sets[0]), sets)[1].channel.datasetId).toBe("A");
  });
});
