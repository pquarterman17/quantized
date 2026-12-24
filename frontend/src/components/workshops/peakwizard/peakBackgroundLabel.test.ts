import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { backgroundLabel } from "./peakModelParams";

describe("peak wizard wording (UX-014)", () => {
  it("says 'no background', not 'none background'", () => {
    expect(backgroundLabel("none")).toBe("no background");
    expect(backgroundLabel("linear")).toBe("linear background");
  });

  it("never hides an inactive step's name", () => {
    const css = readFileSync("src/styles/shell.css", "utf8");
    expect(css).not.toMatch(/\.qzk-wizard-step:not\(\.qzk-active\)[^{]*\{[^}]*font-size:\s*0/);
  });
});
