import { describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { defaultChannels } from "./combineModel";

const set = (metadata: Record<string, unknown>, errorOn: number[] = []): Dataset =>
  ({
    id: "a", name: "a",
    data: { time: [1], labels: ["R", "dR", "Theta"], units: ["", "", "deg"], values: [[1, 0.1, 0.2]], metadata },
    errorRoles: errorOn.map((target) => ({ channel: 1, target, axis: "y", side: "both" })),
  }) as unknown as Dataset;

describe("the columns ticked when Combine scans opens", () => {
  it("leaves out a column with neither error bars nor a count time", () => {
    expect(defaultChannels([set({}, [0])], ["R", "Theta"])).toEqual(["R"]);
  });

  it("keeps every column of counted scans, and every column when none can be told apart", () => {
    expect(defaultChannels([set({ counting_time: 1 }, [0])], ["R", "Theta"])).toEqual(["R", "Theta"]);
    expect(defaultChannels([set({})], ["R", "Theta"])).toEqual(["R", "Theta"]);
  });
});
