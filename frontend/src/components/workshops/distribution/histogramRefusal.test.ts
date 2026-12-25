// The Distribution histogram says why it was refused instead of blaming the number of values.

import { describe, expect, it } from "vitest";

import { histogramRefusal } from "./useDistributionByLevels";

describe("histogramRefusal", () => {
  it("passes on a bin rule's refusal", () => {
    const why = "the fd bin rule needs 5.8e+06 bins here (at most 100000): a value far from the rest stretches the range";
    expect(histogramRefusal(new Error(why), "too few finite values to bin")).toBe(why);
  });

  it("keeps the plain line for any other failure", () => {
    expect(histogramRefusal(new Error("histogram needs at least 1 finite value"), "not enough data (n=0)")).toBe("not enough data (n=0)");
    expect(histogramRefusal(undefined, "too few finite values to bin")).toBe("too few finite values to bin");
  });
});
