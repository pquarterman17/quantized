import { describe, expect, it } from "vitest";

import { normalityNote } from "./useDistributionByLevels";

describe("normalityNote", () => {
  it("says why the test is undefined for constant data", () => {
    expect(normalityNote([3, 3, 3, 3])).toBe("undefined, every value is the same");
    expect(normalityNote([3, 4])).toBe("need ≥ 3 values");
    expect(normalityNote([1, 2, 3])).toBe("normality test unavailable");
  });
});
