import { describe, expect, it } from "vitest";

import { joinSentences } from "./joinSentences";

describe("joinSentences (pass 30 C1)", () => {
  it("never runs two sentences together", () => {
    expect(joinSentences(["Origin's significance marks are not drawn: the columns changed", "The page's colour legend is not drawn: x"])).toBe(
      "Origin's significance marks are not drawn: the columns changed. The page's colour legend is not drawn: x",
    );
  });
  it("keeps existing end punctuation, drops empties, and is null when nothing is left", () => {
    expect(joinSentences(["A.", null, "  ", "B?", false])).toBe("A. B?");
    expect(joinSentences(["only one"])).toBe("only one");
    expect(joinSentences([null, ""])).toBeNull();
  });
});
