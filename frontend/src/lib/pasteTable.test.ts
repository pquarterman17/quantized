import { describe, expect, it } from "vitest";

import { hasNumericCell, indexSingleColumn } from "./pasteTable";

describe("hasNumericCell", () => {
  it.each([
    ["a fully quoted CSV", '"x","y"\n"1","2"\n"3","4"'],
    ["Fortran D exponents", "x\ty\n1.5D-3\t2.5D-3"],
    ["percentages", "a\tb\n5%\t6%"],
    ["nan only", "x\nnan\nnan"],
  ])("lets %s through to the parser", (_name, text) => expect(hasNumericCell(text)).toBe(true));

  it("refuses text with no number in it", () => {
    expect(hasNumericCell("Meeting notes: call Bob, then Alice.")).toBe(false);
  });
});

describe("indexSingleColumn", () => {
  it("numbers rows by their place in the block, so a gap stays a gap", () => {
    expect(indexSingleColumn("1\n\n3\n")).toBe("Row\tValue\n1\t1\n3\t3");
    expect(indexSingleColumn("\nI\n4\n\n6")).toBe("Row\tI\n1\t4\n3\t6");
  });

  it("takes a quoted column and D exponents", () => {
    expect(indexSingleColumn('"I"\n"4"\n"1.5D-3"')).toBe('Row\t"I"\n1\t4\n2\t1.5D-3');
  });
});
