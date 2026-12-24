import { describe, expect, it } from "vitest";

import { redundancyTexts } from "./fitRedundancy";

describe("redundancyTexts", () => {
  const note = "x0 and A1 cannot be determined separately from these data: hold one of them";
  it("keeps the redundancy warnings once and drops the rest", () => {
    expect(redundancyTexts({ warnings: [note, "other", 3] }, { warnings: [note] }, null, {})).toEqual([note]);
  });
});
