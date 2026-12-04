import { describe, expect, it } from "vitest";

import wire from "../../../tests/fixtures/wire/picture_view.json";
import { niceTicks, tickText } from "./pictureTicks";

// The same file `tests/test_export_picture.py` asserts against `calc.figure_picture`: the numbers on the axes agree on screen and in the figure.
describe("picture ticks (wire fixture picture_view.json)", () => {
  for (const c of wire.cases) {
    it(`${c.lo} .. ${c.hi}`, () => {
      const t = niceTicks(c.lo ?? Number.NaN, c.hi);
      expect(t).toEqual(c.ticks);
      expect(tickText(t)).toEqual(c.text);
    });
  }
  it("never prints a negative zero", () => {
    expect(tickText(niceTicks(-0.3, 0.3))).toContain("0.0");
    expect(tickText(niceTicks(-0.3, 0.3)).some((s) => s.startsWith("-0.0") || s === "-0")).toBe(false);
  });
});
