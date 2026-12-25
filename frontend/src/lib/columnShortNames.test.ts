import { beforeAll, describe, expect, it } from "vitest";

import { columnShown, shortNameRefusal, shortNames } from "./columnShortNames";
import { loadFormulaExtension } from "./formulaExt";
import { resolveColumnNames } from "./formulaColumnNames";

const data = { labels: ["Moment", "Field", "Temp (raw)"] };
const props = { 0: { short: "mom" }, 1: { short: "Bfield" } };

beforeAll(async () => {
  await loadFormulaExtension();
});

describe("short names", () => {
  it("the letter is the default, and a short name replaces it where a column is shown", () => {
    expect([columnShown(props, 0, 3), columnShown(props, 1, 3), columnShown(props, 2, 3)]).toEqual(["mom", "Bfield", "C"]);
  });

  it("a name two columns hold goes to the first one", () => {
    expect([...shortNames({ 0: { short: "T" }, 1: { short: "t" }, 2: { short: "u" } }, 3)]).toEqual([[0, "T"], [2, "u"]]);
  });

  it.each([
    ["1abc", /starts with a letter/],
    ["has space", /starts with a letter/],
    ["B", /column letter/],
    ["b", /column letter/], // case does not make a letter another word
    ["AB", /column letter/],
    ["TEMP", /column letter/],
    ["A1", /column letter or a cell reference/],
    ["x", /word of the formula language/],
    ["pi", /word of the formula language/],
    ["sin", /word of the formula language/],
    ["mean", /word of the formula language/],
    ["rowmean", /word of the formula language/],
    ["and", /word of the formula language/],
    ["Mom", /short name of column A/], // unique without regard to case
    ["field", /long name of column B/], // another column's long name would be ambiguous in a formula
    ["a".repeat(32), /at most 31/],
  ])("refuses %s", (name, why) => {
    expect(shortNameRefusal(data, props, 2, name)).toMatch(why);
  });

  it("accepts a good name, the column's own long name, and a blank (which clears)", () => {
    expect(shortNameRefusal(data, props, 2, "Tmp_2")).toBeNull();
    expect(shortNameRefusal(data, props, 1, "Field")).toBeNull();
    expect(shortNameRefusal(data, props, 0, "mom")).toBeNull(); // its own name again
    expect(shortNameRefusal(data, props, 2, "  ")).toBeNull();
  });
});

describe("formulas accept the letter and the short name", () => {
  it("resolves a short name to the column's letter, exactly or without regard to case, and leaves letters alone", () => {
    expect(resolveColumnNames("mom * 2 + B", data.labels, props)).toBe("A * 2 + B");
    expect(resolveColumnNames("MOM + bfield", data.labels, props)).toBe("MOM + B"); // an all-capital word is letter-shaped and never a name
    expect(resolveColumnNames('col("Bfield") + A', data.labels, props)).toBe("B + A");
  });

  it("a short name wins over a long name that spells the same, and without short names nothing changes", () => {
    expect(resolveColumnNames("Field", data.labels, { 2: { short: "Field" } })).toBe("C");
    expect(resolveColumnNames("Field + Moment", data.labels)).toBe("B + A");
  });
});
