import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { bracketNames, cutName, stripTierPrefix, tierBracketSpans } from "./tierBrackets";

const FIX = JSON.parse(readFileSync(join(__dirname, "../../../tests/fixtures/wire/tier_brackets.json"), "utf-8")) as {
  cases: { centers: number[]; runs: [number, number][]; pitch: number; spans: [number, number][] }[];
  names: { texts: string[]; widths: number[]; lineH: number; lines: string[][]; turned: boolean }[];
  cuts: { text: string; width: number; out: string }[];
  strip: { texts: string[]; out: string[] }[];
};

describe("tier brackets (wire fixture tier_brackets.json)", () => {
  it.each(FIX.cases)("spans for $centers.length slots", (c) => {
    const got = tierBracketSpans(c.centers, c.runs.map(([first, last]) => ({ first, last })), c.pitch);
    got.forEach(([lo, hi], i) => {
      expect(lo).toBeCloseTo(c.spans[i][0], 9);
      expect(hi).toBeCloseTo(c.spans[i][1], 9);
    });
  });
  it.each(FIX.strip)("strip $texts", (c) => {
    expect(stripTierPrefix(c.texts)).toEqual(c.out);
  });
  it.each(FIX.names)("names $texts at $widths", (n) => {
    expect(bracketNames(n.texts, n.widths, (t) => t.length, n.lineH)).toEqual({ lines: n.lines, turned: n.turned });
  });
  it.each(FIX.cuts)("cut $text at $width", (c) => {
    expect(cutName(c.text, c.width, (t) => t.length)).toBe(c.out);
  });
});
