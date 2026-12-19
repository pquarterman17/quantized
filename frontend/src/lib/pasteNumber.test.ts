import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { pasteEdits } from "./clipboardGrid";
import { formsNote, skippedNotice } from "./pasteNotice";
import { blockConvention, isUsGrouped, readNumber, type CommaConvention } from "./pasteNumber";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/paste_numbers/us_grouped.json"), "utf-8")) as {
  cases: { text: string; grouped: boolean }[];
};

/** A one-cell block: the cell proves (or fails to prove) its own convention. */
const lone = (t: string): number | null => readNumber(t, blockConvention([t]))?.value ?? null;

describe("US-grouped pattern is the importer's (shared fixture)", () => {
  for (const c of fixture.cases) it(`${JSON.stringify(c.text)} -> ${c.grouped}`, () => expect(isUsGrouped(c.text)).toBe(c.grouped));
});

describe("forms with one meaning", () => {
  const cases: [string, number][] = [
    ["12%", 0.12], ["-12.5%", -0.125], ["$1,000.5", 1000.5], ["\u20ac 7.5", 7.5], ["7.5\u20ac", 7.5], ["-$3", -3], ["$-3", -3],
    ["(1,234)", -1234], ["($1,234.50)", -1234.5], ["1 000.5", 1000.5], ["1\u00a0000.5", 1000.5], ["1\u202f000", 1000], ["1'000.5", 1000.5],
    ["\u22123.2", -3.2], ["1,000.5%", 10.005], ["1.0D+00", 1],
    ["1,5", 1.5], ["3,14", 3.14], ["1.234,56", 1234.56], ["1 000,5", 1000.5], ["0,500", 0.5], ["12,5%", 0.125],
    ["1,500", 1500], ["12,345.6", 12345.6], ["1,234,567", 1234567],
  ];
  for (const [text, want] of cases) it(`${JSON.stringify(text)} -> ${want}`, () => expect(lone(text)).toBeCloseTo(want, 10));

  it("refuses what has no single meaning", () => {
    for (const t of ["abc", "12 apples", "1,2,3", "1,000,5", "--5", "%", "$", "()", "1 00", "1..5", "1,5,5"]) expect(lone(t), t).toBeNull();
  });
  it("a blank is a missing value", () => expect(lone("  ")).toBeNaN());
});

describe("the comma is decided on the whole block", () => {
  const conv = (cells: string[]): CommaConvention => blockConvention(cells);
  it("a decimal comma anywhere makes the bare grouped-looking cells decimal too", () => {
    expect(conv(["1,5", "1,234"])).toBe("decimal-comma");
    expect(readNumber("1,234", "decimal-comma")?.value).toBeCloseTo(1.234);
  });
  it("a US proof keeps bare cells as thousands", () => {
    expect(conv(["1,000.5", "1,234"])).toBe("us");
    expect(readNumber("1,234", "us")?.value).toBe(1234);
  });
  it("proof of both is a conflict and every comma cell is skipped", () => {
    expect(conv(["1,000.5", "3,14"])).toBe("conflict");
    expect(readNumber("1,000.5", "conflict")).toBeNull();
    expect(readNumber("3,14", "conflict")).toBeNull();
    expect(readNumber("2.5", "conflict")?.value).toBe(2.5); // no comma: still a number
  });
  it("bare 1,234 alone keeps the worksheet's thousands reading", () => expect(conv(["1,234", "5,678"])).toBe("none"));
});

describe("pasteEdits", () => {
  const bounds = { rows: 20, writableCols: 3 };
  const rows = [...Array(20).keys()];

  it("reads a European block and says what it did", () => {
    const r = pasteEdits([["1,5", "3,14"], ["1.234,56", "12%"]], rows, 0, bounds);
    expect(r.edits.map((e) => e.value)).toEqual([1.5, 3.14, 1234.56, 0.12]);
    expect(r.comma).toBe("decimal-comma");
    expect(formsNote(r).join(" ")).toMatch(/percent.*12% = 0\.12.*decimal mark/);
  });

  it("skips a point-grouped cell in a European block: 1.234 there is 1234 or 1.234, never guessed", () => {
    const r = pasteEdits([["1.234,56"], ["1.234"], ["12.345"], ["0.5"], ["2.5"]], rows, 0, bounds);
    expect(r.edits.map((e) => e.value)).toEqual([1234.56, 0.5, 2.5]);
    expect(r.skipped.map((k) => k.text)).toEqual(["1.234", "12.345"]);
    expect(pasteEdits([["1.234"], ["2.5"]], rows, 0, bounds).edits.map((e) => e.value)).toEqual([1.234, 2.5]);
  });

  it("a mixed block skips the comma cells, lists them and leaves the old values", () => {
    const r = pasteEdits([["2.5", "1,000.5"], ["3,14", "7"]], rows, 1, bounds);
    expect(r.edits.map((e) => [e.row, e.col, e.value])).toEqual([[0, 1, 2.5], [1, 2, 7]]);
    expect(r.skipped).toEqual([{ row: 0, col: 2, text: "1,000.5" }, { row: 1, col: 1, text: "3,14" }]);
    const note = skippedNotice(r, (c) => `col${c}`)!;
    expect(note).toMatch(/skipped 2 cells/);
    expect(note).toMatch(/row 1 \(col2\) "1,000\.5"/);
    expect(note).toMatch(/mixes US grouping/);
    expect(note).toMatch(/Click to dismiss/);
  });

  it("names every row of a half-pasted column", () => {
    const r = pasteEdits([["1"], ["x"], ["3"], ["y"]], rows, 0, bounds);
    expect(skippedNotice(r, () => "A")).toMatch(/those rows keep the old value: row 2 \(A\) "x", row 4 \(A\) "y"/);
  });
});
