// The Show formulas registry: what is registered under a key is gone when its pane unmounts.

import { describe, expect, it } from "vitest";

import { DATA_PANE_KEY, formulaView, registerFormulaToggle, STAGE_SHEET_KEY } from "./worksheetTarget";

describe("formula view registrations", () => {
  it("forgets a view with its toggle, and falls back to the surviving pane's", () => {
    const on = { on: true, why: null };
    const off = { on: false, why: null };
    const a = registerFormulaToggle(STAGE_SHEET_KEY, () => null, () => off);
    const b = registerFormulaToggle(STAGE_SHEET_KEY, () => null, () => on);
    expect(formulaView(STAGE_SHEET_KEY)).toEqual(on);
    b();
    expect(formulaView(STAGE_SHEET_KEY)).toEqual(off);
    a();
    expect(formulaView(STAGE_SHEET_KEY)).toBeUndefined();
    expect(formulaView(DATA_PANE_KEY)).toBeUndefined();
  });
});
