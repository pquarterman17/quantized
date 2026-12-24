// Keys read from a file only ever name the app's own records, and a formula
// only ever reads the row's own names.
import { describe, expect, it } from "vitest";

import { notesOf } from "./cellNotes";
import { compileFormula } from "./formulaParser";
import { CELL_NOTES_KEY } from "./rowSidecars";
import { concatRowSidecars } from "./rowSidecarsConcat";

const metadata = JSON.parse(`{"${CELL_NOTES_KEY}": {"__proto__": {"qzKey": "x"}, "0": {"__proto__": "y", "1": "note"}}}`) as Record<string, unknown>;

describe("imported keys", () => {
  it("cell notes keep index keys only and leave built-in objects alone", () => {
    expect(notesOf(metadata)).toEqual({ "0": { "1": "note" } });
    concatRowSidecars([{ metadata, rowCount: 3 }]);
    expect(Object.hasOwn(Object.prototype, "qzKey")).toBe(false);
    expect(Object.hasOwn(Object.prototype, "0")).toBe(false);
  });

  it("a formula does not read inherited members", () => {
    for (const name of ["constructor", "__proto__", "toString", "valueOf"]) {
      expect(() => compileFormula(name)({ x: 1 })).toThrow(/unknown variable/);
    }
    expect(compileFormula("x + 1")({ x: 1 })).toBe(2);
  });
});
