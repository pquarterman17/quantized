import { describe, expect, it } from "vitest";

import { unusedVariableMessage } from "./equationUnusedVariable";

describe("unusedVariableMessage", () => {
  it("says the variable is unused and names the parameters it was mistaken for", () => {
    const m = unusedVariableMessage("x", ["a", "t", "tau", "c"]);
    expect(m).toMatch(/does not use x/);
    expect(m).toContain("a, t, tau, c");
    expect(m).toMatch(/write it as x/);
  });
});
